// Reads a character from an ordinary .glb (glTF 2.0) file into the form that createCharacter wants. All skinned meshes of the file become one.
// Not read: pictures, morph targets, compressed meshes.

const KINDS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const TOP = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export async function loadCharacter(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw Error(`${url}: ${answer.status} ${answer.statusText}`);
  return readCharacter(await answer.arrayBuffer());
}

// mesh = { points, normals, uv, faces, bones, weights, parts: [[material, from, to]], colours: {material: [r, g, b]}, joints: names, extras }
export function readCharacter(file) {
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
  const got = { points: [], normals: [], uv: [], bones: [], weights: [], faces: [] },
    parts = [],
    colours = {};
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
      colours[name] = (material?.pbrMetallicRoughness?.baseColorFactor || [0.6, 0.6, 0.6]).slice(0, 3);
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
  return {
    points: joined(got.points),
    normals: joined(got.normals),
    uv: joined(got.uv),
    faces: joined(got.faces, Uint32Array),
    bones: joined(got.bones, Uint16Array),
    weights: joined(got.weights),
    parts,
    colours,
    joints: (json.skins?.[skin]?.joints || []).map((j) => json.nodes[j].name),
    extras: json.extras || {},
  };
}
