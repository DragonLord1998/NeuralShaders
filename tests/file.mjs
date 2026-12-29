// Reading a .glb file: needs no browser. The file is put together here, with everything a character can carry. npm test runs it.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { loadCharacter, readCharacter } from '../src/glb.js';
import { thicknessOf } from '../src/hair_shape.js';
import { evenOut } from '../src/mesh.js';
import { shapeFile } from '../src/shape_file.js';

let ok = true;
const check = (good, text) => {
  ok &&= !!good;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${text}`);
};
const KINDS = { Float32Array: 5126, Uint8Array: 5121, Uint16Array: 5123, Int16Array: 5122 };
const bytes = [],
  bufferViews = [],
  accessors = [];
const view = (data) => {
  while (bytes.length % 4) bytes.push(0);
  bufferViews.push({ buffer: 0, byteOffset: bytes.length, byteLength: data.byteLength });
  bytes.push(...new Uint8Array(data.buffer));
  return bufferViews.length - 1;
};
const add = (data, type, normalized = false) => {
  const many = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
  accessors.push({ bufferView: view(data), componentType: KINDS[data.constructor.name], count: data.length / many, type, normalized });
  return accessors.length - 1;
};
const moved = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]; // from the mesh to a bone that begins there
const photo = Uint8Array.of(255, 216, 1, 2, 3);
const json = {
  asset: { version: '2.0' },
  nodes: [{ name: 'body', mesh: 0, skin: 0 }, { name: 'hips', children: [2] }, { name: 'between', children: [3] }, { name: 'skull' }],
  skins: [{ joints: [1, 3], inverseBindMatrices: add(Float32Array.from([...moved(0, 1, 0), ...moved(0, 1.5, 0.1)]), 'MAT4') }],
  images: [{ bufferView: view(photo), mimeType: 'image/jpeg' }],
  textures: [{ source: 0 }],
  materials: [{ name: 'skin', pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
  meshes: [
    {
      primitives: [
        {
          material: 0,
          indices: add(Uint16Array.of(0, 1, 2), 'SCALAR'),
          attributes: {
            POSITION: add(Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), 'VEC3'),
            TEXCOORD_0: add(Float32Array.of(0, 0, 1, 0, 0, 1), 'VEC2'),
            JOINTS_0: add(Uint8Array.of(0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0), 'VEC4'),
            WEIGHTS_0: add(Float32Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0), 'VEC4'),
            _MARKS: add(Uint8Array.of(255, 0, 0, 0, 0, 255, 0, 0, 0, 0, 255, 0), 'VEC4', true),
          },
        },
      ],
    },
  ],
  extras: {
    neural_character: {
      version: 1,
      roles: { hips: 'hips', head: 'skull' },
      hair: {
        ...{ strands: add(Int16Array.of(0, 32767, 0, 0, 0, 16384), 'VEC3', true), count: 1, points: 2, size: 2 },
        ...{ guides: add(Float32Array.of(0, 2, 0, 0, 0, 1), 'VEC3'), guide_points: 2, led_by: add(Uint16Array.of(0, 0, 0), 'VEC3') },
        ...{ share: add(Uint16Array.of(65535, 0, 0), 'VEC3', true), colour: [0.02, 0.01, 0.01], stiffness: 0.4, role: 'head' },
      },
    },
  },
};
Object.assign(json, { accessors, bufferViews, buffers: [{ byteLength: bytes.length }] });
while (bytes.length % 4) bytes.push(0);
const mesh = readCharacter(packed(json));
check(
  mesh.pictures.skin?.type === 'image/jpeg' && `${mesh.pictures.skin.bytes}` === `${photo}`,
  `the picture of the skin is found: ${mesh.pictures.skin?.bytes.length} bytes, ${mesh.pictures.skin?.type}`,
);
check(`${mesh.marks}` === '1,0,0,0,0,1,0,0,0,0,1,0', 'lip, nail and moist places are read from _MARKS');
check(
  `${mesh.joints}` === 'hips,skull' && `${mesh.up}` === '-1,0' && [0, 1.5, 0.1].every((v, k) => Math.abs(mesh.places[3 + k] - v) < 1e-6),
  'bones know where they begin and what they hang on, also over a node in between',
);
const { hair } = mesh;
check(
  hair.bone === 1 && hair.guidePoints === 2 && hair.ledBy.length === 3 && Math.abs(hair.share[0] - 1) < 1e-6,
  'hair knows its bone and its guides',
);
check(Math.abs(hair.at[1] - 2) < 1e-6 && Math.abs(hair.at[5] - 1) < 1e-3, 'and its strands are in metres');
const file = packed(json),
  shape = shapeFile(file, mesh),
  other = packed({ ...json, asset: { version: '2.0', copyright: 'CC0, made with MakeHuman' } });
const told = [],
  warn = console.warn;
console.warn = (text) => told.push(text);
const paired = readCharacter(file, { shape }),
  without = readCharacter(other, { shape }),
  broken = readCharacter(file, { shape: shape.slice(0, -2) });
console.warn = warn;
check(
  paired.shape?.length === 12 && Math.abs(paired.shape[2] - 1) < 1e-3 && Math.abs(paired.shape[1] - 0.1) < 1e-5,
  'a shape file gives roundness, thickness and openness of the skin',
);
check(!without.shape && !broken.shape && told.length === 2, `with another .glb it is left out, and that is said: ${told[0]}`);
// A server that stumbles. answers: what it says in turn for each address: a status, 'silent' (no connection) or 'breaks' (it stops halfway); then the file.
const asked = async (answers) => {
  const { fetch, setTimeout } = globalThis,
    waited = [],
    said = [],
    turns = {};
  globalThis.setTimeout = (go, ms) => (waited.push(ms / 1000), queueMicrotask(go));
  console.warn = (text) => said.push(text);
  globalThis.fetch = async (url) => {
    const turn = (turns[url] = (turns[url] || 0) + 1),
      now = answers[url][turn - 1] ?? 200;
    if (now === 'silent') throw TypeError('Failed to fetch');
    if (now === 'breaks') return { ok: true, status: 200, arrayBuffer: () => Promise.reject(TypeError('network error')) };
    return { ok: now === 200, status: now, statusText: 'told', arrayBuffer: async () => (url === 'a.glb' ? file : shape) };
  };
  const mesh = await loadCharacter('a.glb', { shape: 'a.shape', maps: answers['a.jpg'] && 'a.jpg', pictures: answers['skin.jpg'] && { skin: 'skin.jpg' }, fine: answers['near.jpg'] && { url: 'near.jpg', at: [0, 0, 0.5, 0.5] } }).catch((error) => error);
  Object.assign(globalThis, { fetch, setTimeout });
  console.warn = warn;
  return { mesh, turns, waited: `${waited}`, said };
};
{
  const busy = await asked({ 'a.glb': [503, 429, 'silent'], 'a.shape': [] }),
    shapeBusy = await asked({ 'a.glb': [], 'a.shape': ['breaks', 500] }),
    down = await asked({ 'a.glb': Array(9).fill(503), 'a.shape': [] }),
    gone = await asked({ 'a.glb': [404], 'a.shape': [] }),
    noShape = await asked({ 'a.glb': [], 'a.shape': [404] }),
    mapped = await asked({ 'a.glb': [], 'a.shape': [], 'a.jpg': [] }),
    noMaps = await asked({ 'a.glb': [], 'a.shape': [], 'a.jpg': [404] }),
    dyed = await asked({ 'a.glb': [], 'a.shape': [], 'skin.jpg': [] }),
    undyed = await asked({ 'a.glb': [], 'a.shape': [], 'skin.jpg': [404] }),
    near = await asked({ 'a.glb': [], 'a.shape': [], 'near.jpg': [] }),
    notNear = await asked({ 'a.glb': [], 'a.shape': [], 'near.jpg': [404] });
  check(
    busy.mesh.shape && busy.turns['a.glb'] === 4 && busy.waited === '0.5,1.5,4' && shapeBusy.mesh.shape && shapeBusy.waited === '0.5,1.5',
    `a busy server is asked again, for the character and for its shape: after ${busy.waited} s`,
  );
  check(
    mapped.mesh.maps?.bytes && !busy.mesh.maps && noMaps.mesh.points && !noMaps.mesh.maps && noMaps.said.length === 1,
    `the maps of the skin come along, and without them the character comes all the same: ${noMaps.said[0]}`,
  );
  check(
    dyed.mesh.pictures.skin.bytes.byteLength === shape.byteLength && `${undyed.mesh.pictures.skin.bytes}` === `${photo}` && undyed.said.length === 1,
    `another colour picture takes the place of the one in the file, and if it does not come, that one stays: ${undyed.said[0]}`,
  );
  check(
    near.mesh.fine?.at[2] === 0.5 && near.mesh.fine.bytes.byteLength === shape.byteLength && notNear.mesh.points && !notNear.mesh.fine && notNear.said.length === 1,
    `a finer part of the skin comes along with its place, and without it the character comes all the same: ${notNear.said[0]}`,
  );
  check(down.mesh.message === 'a.glb: 503 told' && down.turns['a.glb'] === 4, `after three more tries it is given up: ${down.mesh.message}`);
  check(
    gone.mesh.message === 'a.glb: 404 told' &&
      gone.turns['a.glb'] === 1 &&
      !gone.waited &&
      noShape.mesh.points &&
      !noShape.mesh.shape &&
      !noShape.waited,
    `a file that is not there is asked for once; without its shape the character comes all the same: ${noShape.said[0]}`,
  );
}
check(
  without.marks?.length === 12 && `${without.marks}` === '1,0,0,0,0,1,0,0,0,0,1,0',
  'marks of the file come before those found by the layout of MakeHuman',
);
delete json.meshes[0].primitives[0].attributes._MARKS;
check(
  !readCharacter(packed(json)).marks && readCharacter(packed({ ...json, asset: { generator: 'MakeHuman' } })).marks?.length === 12,
  'without them these are used, but only if the file says that it was made with MakeHuman',
);
delete json.extras;
check(!('hair' in readCharacter(packed(json))), 'a file without hair has none');
const list = JSON.parse(readFileSync(new URL('../browser.json', import.meta.url), 'utf8')),
  named = [...Object.values(list.modules), ...Object.values(list.files).flat()];
check(
  named.every((f) => existsSync(new URL(`../${f}`, import.meta.url))),
  `browser.json names files that are there: ${named.length}`,
);
// cloth over a narrow dark fold: 20 x 20 cm with a point every 5 mm, and a fold of 1 cm in the middle that sees a tenth of the room
{
  const side = 41,
    points = new Float32Array(3 * side * side).map((_, k) => [((k / 3) | 0) % side, 0, Math.floor(k / 3 / side)][k % 3] * 0.005),
    faces = [];
  for (let i = 0; i < side * (side - 1); i++) if (i % side < side - 1) faces.push(i, i + 1, i + side, i + 1, i + side + 1, i + side);
  const inFold = (i) => Math.abs((i % side) - 20) < 2,
    before = Float32Array.from({ length: side * side }, (_, i) => (inFold(i) ? 0.1 : 0.8)),
    after = evenOut({ points, faces }, Float32Array.from(before)),
    step = (v) => Math.max(...Array.from(v.slice(1), (x, i) => ((i + 1) % side ? Math.abs(x - v[i]) : 0))) * 2,
    middle = 20 * side + 20,
    even = evenOut({ points, faces }, new Float32Array(side * side).fill(0.7));
  check(
    after[middle] > 0.4 &&
      after[middle] < 0.75 &&
      Math.abs(after[20 * side] - 0.8) < 1e-3 &&
      step(after) < 0.25 * step(before) &&
      Math.abs(even[middle] - 0.7) < 1e-6,
    `cloth is shaded evenly over a narrow fold: ${after[middle].toFixed(2)} instead of 0.10, at most ${step(after).toFixed(2)} from one cm to the next instead of ${step(before).toFixed(2)}`,
  );
}
// hair shades the neck evenly: skin gets no blotches from it
const alex = new URL('../../NeuralCharacterEngine/examples/alex.glb', import.meta.url);
if (existsSync(alex)) {
  const { buffer, byteOffset, length } = readFileSync(alex),
    { points: x, normals, faces, parts, hair } = readCharacter(buffer.slice(byteOffset, byteOffset + length)),
    light = thicknessOf(hair, 0.00015).around(x, normals, 0.05, 0.4),
    [, from, to] = parts.find(([name]) => name === 'skin'),
    neck = (i) => x[3 * i + 1] > 1.385 && x[3 * i + 1] < 1.455 && Math.abs(x[3 * i]) < 0.075,
    jumps = [];
  for (let f = 3 * from; f < 3 * to; f++) {
    const [a, b] = [faces[f], faces[f % 3 === 2 ? f - 2 : f + 1]];
    if (neck(a) && neck(b)) jumps.push(Math.abs(light[a] - light[b]));
  }
  jumps.sort((a, b) => a - b);
  const usual = jumps[Math.floor(0.75 * jumps.length)],
    darkest = Array.from(light).reduce((least, v, i) => (neck(i) ? Math.min(least, v) : least), 1);
  check(
    jumps.length > 500 && usual < 0.08 && darkest > 0.05 && darkest < 0.5,
    `hair shades the neck of Alex evenly: from one point to the next by ${usual.toFixed(2)} in three of four places, ${darkest.toFixed(2)} at the darkest`,
  );
}
// names that WGSL keeps for itself: a browser would refuse them, but only when it is asked
const KEPT =
  /^(NULL|Self|abstract|active|alignas|alignof|as|asm|async|attribute|auto|await|become|cast|catch|class|common|compile|concept|constexpr|crate|debugger|decltype|delete|demote|do|dynamic_cast|enum|explicit|export|extends|extern|external|fallthrough|filter|final|finally|friend|from|get|goto|groupshared|highp|impl|implements|import|inline|instanceof|interface|layout|lowp|macro|match|mediump|meta|mod|module|move|mut|mutable|namespace|new|nil|noexcept|noinline|nointerpolation|non_coherent|noperspective|null|nullptr|of|operator|package|packoffset|pass|patch|pixelfragment|precise|precision|premerge|priv|protected|pub|public|readonly|ref|regardless|register|require|resource|restrict|self|set|shared|sizeof|smooth|snorm|static|static_assert|std|subroutine|super|target|template|this|thread_local|throw|trait|try|type|typedef|typeid|typename|typeof|union|unless|unorm|unsafe|unsized|use|using|varying|virtual|volatile|wgsl|where|with|writeonly|yield)$/;
const wrong = [];
for (const file of readdirSync(new URL('../src/', import.meta.url))) {
  const text = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  for (const [, code] of text.matchAll(/\/\* wgsl \*\/ `([^`]*)`/g))
    for (const [, made, told] of code
      .replace(/\/\/.*/g, '')
      .matchAll(/\b(?:let|var|const|fn|struct)(?:<[^>]*>)? +(\w+)|\b(\w+) ?: ?(?:vec|mat|f32|u32|i32|bool|array|ptr|[A-Z])/g))
      if (KEPT.test(made || told)) wrong.push(`${file}: ${made || told}`);
}
check(!wrong.length, `no name in the shaders is one that WGSL keeps for itself ${wrong.join(', ')}`);

// a slip of the pen shows here in a moment, not after the browser has started
const whole = await import('../src/index.js').catch((e) => e);
check(whole.createCharacter && whole.hexOf(whole.colourOf('#8a3f1f')) === '#8a3f1f', `every module can be loaded ${whole.message || ''}`);
process.exit(ok ? 0 : 1);

function packed(head) {
  let t = JSON.stringify(head);
  t += ' '.repeat(-t.length & 3);
  const f = new Uint8Array(28 + t.length + bytes.length);
  new Uint32Array(f.buffer, 0, 5).set([0x46546c67, 2, f.length, t.length, 0x4e4f534a]);
  f.set(new TextEncoder().encode(t), 20);
  f.set(new Uint8Array(Uint32Array.of(bytes.length, 0x004e4942).buffer), 20 + t.length);
  f.set(bytes, 28 + t.length);
  return f.buffer;
}
