// Reads a character from an ordinary .glb (glTF 2.0) file into the form that createCharacter wants. All skinned meshes of the file become one.
// Not read: morph targets, compressed meshes, pictures other than those of colour.
import { makeHumanMarks } from './makehuman.js';
import { rootsIn } from './roots.js';
import { shapeIn } from './shape_file.js';

const KINDS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const TOP = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

const WAITS = [0.5, 1.5, 4]; // seconds before each new try

// The bytes of a file. A server that is busy for a moment (429, 5xx) or gives no answer is asked again; a file that is not there (404) is not.
async function bytesOf(url) {
  for (let turn = 0; ; turn++) {
    let status = 0, // 0: no answer, or it broke off
      why;
    try {
      const answer = await fetch(url);
      if (answer.ok) return await answer.arrayBuffer();
      status = answer.status;
      why = `${status} ${answer.statusText}`;
    } catch (error) {
      why = error.message;
    }
    if (turn === WAITS.length || (status && status !== 429 && status < 500)) throw Error(`${url}: ${why}`);
    await new Promise((done) => setTimeout(done, 1000 * WAITS[turn]));
  }
}

// shape: the address of the file with the shape of its skin, made by tools/shapes.mjs. Without it createCharacter works that out, for a second or more
// maps: the address of a picture with height, roughness and shine of its skin, see skin_maps.js
// pictures: { material: address }, pictures of colour in place of those in the file
// fine: { url, at: [left, top, wide, high] }, a picture with smaller dots for that part of the uv, see skin_maps.js
// hair: '#rrggbb', the colour of its hair in place of that in the file
// tone: 0 to 1, how dark its skin is, if that should not be read from the picture
// roots: the address of the file that says where each hair grows, made by tools/roots.mjs. Without it hair springs from the spots it has in the file
export async function loadCharacter(url, { shape, maps, pictures, fine, hair, roots, tone } = {}) {
  const [file, made, drawn, near, grown, ...others] = await Promise.all([
    bytesOf(url),
    shape &&
      bytesOf(shape).catch((error) => {
        console.warn(`${error.message}; the shape of the skin is worked out here`);
        return null;
      }),
    maps &&
      bytesOf(maps).catch((error) => {
        console.warn(`${error.message}; the skin is drawn without its maps`);
        return null;
      }),
    fine &&
      bytesOf(fine.url).catch((error) => {
        console.warn(`${error.message}; the skin is drawn without its finer part`);
        return null;
      }),
    roots &&
      bytesOf(roots).catch((error) => {
        console.warn(`${error.message}; hair springs from fewer spots`);
        return null;
      }),
    ...Object.entries(pictures || {}).map(([name, at]) =>
      bytesOf(at).then(
        (bytes) => [name, bytes],
        (error) => (console.warn(`${error.message}; the picture in the file is taken`), null),
      ),
    ),
  ]);
  return readCharacter(file, { shape: made, maps: drawn, fine: near && { bytes: near, at: fine.at }, pictures: Object.fromEntries(others.filter(Boolean)), hair, roots: grown, tone });
}

/* mesh = {
     points, normals, uv, faces, bones, weights,
     parts: [[material, from, to]], colours: {material: [r, g, b]},
     pictures: {material: {bytes, type}}   pictures of its colour, still packed as JPEG, PNG or WebP
     marks (n x 4, if the file has _MARKS, or was made with MakeHuman): lip, nail, moist, 0
     shape (n x 4, if it was given and belongs to this file): see shape_file.js
     maps ({ bytes }, if they were given): height, roughness and shine of the skin, still packed, see skin_maps.js
     fine ({ bytes, at }, if it was given): a part of the skin with smaller dots, still packed, see skin_maps.js
     hair (if there is any): { count, points, at, guides, guidePoints, ledBy, share, colour, stiffness, bone, roots (if they were given and belong to this file, see roots.js) }, see createHair
     joints: names, places: where each bone begins (J x 3), up: the bone that each one hangs on, or -1
     extras } */
// file: the whole .glb as an ArrayBuffer; shape: the bytes of its shape file, maps: those of the picture with its maps, fine: { bytes, at }, pictures: { material: bytes } in place of its own, hair: '#rrggbb' in place of its own, roots: the bytes of the file of its roots, if there are any
export function readCharacter(file, { shape, maps, fine, pictures: instead = {}, hair, roots, tone } = {}) {
  const head = new DataView(file);
  if (head.byteLength < 20 || head.getUint32(0, true) !== 0x46546c67) throw Error('not a .glb file');
  const long = head.getUint32(12, true),
    json = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, long))),
    start = 20 + long + 8;
  const read = (i) => {
    const a = json.accessors[i],
      w = WIDTH[a.type],
      Kind = KINDS[a.componentType],
      out = new Float32Array(a.count * w);
    if (a.sparse || a.bufferView === undefined) throw Error('this .glb keeps its numbers in a form that is not read here (sparse or compressed)');
    const v = json.bufferViews[a.bufferView],
      size = Kind.BYTES_PER_ELEMENT,
      stride = v.byteStride || w * size,
      from = start + (v.byteOffset || 0) + (a.byteOffset || 0);
    const all = new Kind(file.slice(from, from + (a.count - 1) * stride + w * size)),
      scale = a.normalized ? 1 / TOP[a.componentType] : 1;
    for (let k = 0; k < a.count; k++) for (let c = 0; c < w; c++) out[k * w + c] = all[(k * stride) / size + c] * scale;
    return out;
  };
  const picture = (texture) => {
    const image = json.images?.[json.textures?.[texture]?.extensions?.EXT_texture_webp?.source ?? json.textures?.[texture]?.source],
      v = json.bufferViews[image?.bufferView];
    return v && { bytes: new Uint8Array(file, start + (v.byteOffset || 0), v.byteLength), type: image.mimeType };
  };
  const got = { points: [], normals: [], uv: [], bones: [], weights: [], marks: [], faces: [] },
    parts = [],
    colours = {},
    pictures = {};
  let marked = false;
  let n = 0,
    m = 0,
    skin = null;
  const known = new Map(); // primitives often share their points
  for (const node of json.nodes || []) {
    if (node.mesh === undefined || (node.skin === undefined && json.skins?.length)) continue;
    skin ??= node.skin;
    if (node.skin !== skin) continue;
    for (const p of json.meshes[node.mesh].primitives) {
      const key = JSON.stringify(p.attributes);
      if (!known.has(key)) {
        const x = read(p.attributes.POSITION),
          count = x.length / 3,
          or = (name, w) => (p.attributes[name] === undefined ? new Float32Array(count * w) : read(p.attributes[name]));
        const weights = or('WEIGHTS_0', 4);
        if (p.attributes.WEIGHTS_0 === undefined) for (let i = 0; i < count; i++) weights[4 * i] = 1;
        got.points.push(x);
        got.normals.push(or('NORMAL', 3));
        got.uv.push(or('TEXCOORD_0', 2));
        got.bones.push(or('JOINTS_0', 4));
        got.weights.push(weights);
        const marks = or('_MARKS', 4);
        if (p.attributes._MARKS !== undefined) marked = true;
        got.marks.push(marks);
        known.set(key, n);
        n += count;
      }
      const first = known.get(key),
        index = p.indices === undefined ? Float32Array.from({ length: got.points.at(-1).length / 3 }, (_, i) => i) : read(p.indices);
      got.faces.push(Uint32Array.from(index, (i) => i + first));
      const material = json.materials?.[p.material],
        name = material?.name || `part ${parts.length + 1}`;
      parts.push([name, m, m + index.length / 3]);
      m += index.length / 3;
      const look = material?.pbrMetallicRoughness;
      colours[name] = (look?.baseColorFactor || [0.6, 0.6, 0.6]).slice(0, 3);
      const drawn = look?.baseColorTexture && picture(look.baseColorTexture.index);
      if (instead[name]) pictures[name] = { bytes: instead[name], type: '' };
      else if (drawn) pictures[name] = drawn;
    }
  }
  if (!n) throw Error('no mesh in this .glb');
  const joined = (list, Kind = Float32Array) => {
    const out = new Kind(list.reduce((s, a) => s + a.length, 0));
    let at = 0;
    for (const a of list) {
      out.set(a, at);
      at += a.length;
    }
    return out;
  };
  const joints = json.skins?.[skin]?.joints || [],
    names = joints.map((j) => json.nodes[j].name),
    above = new Map((json.nodes || []).flatMap((node, i) => (node.children || []).map((c) => [c, i])));
  const up = joints.map((j) => {
    let a = above.get(j);
    while (a !== undefined && !joints.includes(a)) a = above.get(a);
    return a === undefined ? -1 : joints.indexOf(a);
  });
  const made = shape && shapeIn(shape, file, n);
  if (shape && !made) console.warn('this shape file belongs to another .glb; the shape of the skin is worked out here');
  const uv = joined(got.uv),
    human = /makehuman/i.test(`${json.asset?.generator} ${json.asset?.copyright}`);
  return {
    points: joined(got.points),
    normals: joined(got.normals),
    uv,
    faces: joined(got.faces, Uint32Array),
    bones: joined(got.bones, Uint16Array),
    weights: joined(got.weights),
    parts,
    colours,
    pictures,
    ...(marked ? { marks: joined(got.marks) } : human ? { marks: makeHumanMarks({ uv }) } : {}),
    ...(made ? { shape: made } : {}),
    ...(tone === undefined ? {} : { tone }),
    ...(maps ? { maps: { bytes: maps, type: '' } } : {}),
    ...(fine ? { fine: { type: '', ...fine } } : {}),
    ...hairIn(json, read, names, hair, roots && rootsIn(roots, file)),
    joints: names,
    places: beginnings(json.skins?.[skin], read, joints.length),
    up,
    extras: json.extras || {},
  };
}

// Where the bones begin in the pose of the file, from the matrices that lead from the mesh to each bone.
function beginnings(skin, read, many) {
  const out = new Float32Array(3 * many);
  if (skin?.inverseBindMatrices === undefined) return out;
  const m = read(skin.inverseBindMatrices);
  for (let j = 0; j < many; j++) {
    const o = 16 * j,
      [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m.subarray(o, o + 16),
      whole = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e);
    // the point that such a matrix takes to 0
    const by = (p, q, r) => -(x * p + y * q + z * r) / whole;
    out[3 * j] = by(e * i - f * h, g * f - d * i, d * h - g * e);
    out[3 * j + 1] = by(c * h - b * i, a * i - c * g, b * g - a * h);
    out[3 * j + 2] = by(b * f - c * e, c * d - a * f, a * e - b * d);
  }
  return out;
}

function hairIn(json, read, names, colour, roots) {
  const own = json.extras?.neural_character,
    h = own?.hair;
  if (!h) return {};
  const at = read(h.strands).map((v) => v * (h.size ?? 1));
  const more =
    h.guides === undefined
      ? {}
      : { guides: read(h.guides), guidePoints: h.guide_points, ledBy: Uint16Array.from(read(h.led_by)), share: read(h.share) };
  const bone = names.indexOf(own.roles?.[h.role || 'head'] ?? h.role);
  return { hair: { count: h.count, points: h.points, at, ...more, colour: colour || h.colour, stiffness: h.stiffness ?? 0.3, bone: Math.max(0, bone), ...(roots ? { roots } : {}) } };
}
