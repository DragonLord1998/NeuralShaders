// Fuller hair and eyebrows, worked out for Alex: node tests/brows.mjs. Needs NeuralCharacterEngine beside this folder.
import { readFile } from 'node:fs/promises';
import { browsOf, withoutBrows } from '../src/brows.js';
import { readCharacter } from '../src/glb.js';
import { groom } from '../src/groom.js';
import { rooted, rootsIn } from '../src/roots.js';

let ok = true;
const check = (fine, text) => {
  ok &&= fine;
  console.log(`${fine ? 'ok  ' : 'BAD '} ${text}`);
};
const file = await readFile(new URL('../../NeuralCharacterEngine/examples/alex.glb', import.meta.url)).catch(() => null);
if (!file) {
  console.log('left out: NeuralCharacterEngine is not beside this folder');
  process.exit(0);
}
const mesh = readCharacter(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)),
  far = (a, i, b, j) => Math.hypot(a[3 * i] - b[3 * j], a[3 * i + 1] - b[3 * j + 1], a[3 * i + 2] - b[3 * j + 2]);

// ---- hair ----
const { hair } = mesh,
  K = hair.points,
  full = groom(hair, { times: 3, baby: 700 });
check(full.count === 3 * hair.count + 700 && full.fine === 3 * hair.count && full.at.every(Number.isFinite), `${hair.count} strands of the file become ${full.count}`);
check(
  groom(hair, { times: 3, baby: 700 }).at.every((v, i) => v === full.at[i]),
  'and the same ones every time',
);
{
  // roots stay on the head: next to a root of the file
  const cells = new Set(),
    key = (a, i, d = [0, 0, 0]) => [0, 1, 2].map((k) => Math.floor(a[3 * i * K + k] / 0.004) + d[k]).join();
  for (let s = 0; s < hair.count; s++) cells.add(key(hair.at, s));
  let lost = 0;
  for (let s = 0; s < full.count; s++) {
    let near = false;
    for (let c = 0; c < 27 && !near; c++) near = cells.has(key(full.at, s, [(c % 3) - 1, (((c / 3) | 0) % 3) - 1, ((c / 9) | 0) - 1]));
    if (!near) lost++;
  }
  check(lost === 0, `every strand grows where hair grows in the file (${lost} do not)`);
  let most = 0;
  for (let i = 0; i < hair.count * K; i++) most = Math.max(most, far(full.at, i, hair.at, i));
  check(most > 0.005 && most < 0.2, `and is not combed anew: ${(100 * most).toFixed(1)} cm away at most`);
}

// ---- a root for every strand ----
{
  const bytes = await readFile(new URL('../shapes/alex.roots', import.meta.url)),
    own = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
    roots = rootsIn(bytes, own),
    spots = (at, count, wide) => new Set(Array.from({ length: count }, (_, s) => [0, 1, 2].map((a) => Math.round(at[3 * s * K + a] / wide)).join())).size;
  check(roots, 'the file of the roots belongs to alex.glb');
  const other = own.slice(0);
  new Uint8Array(other)[2000] ^= 1;
  check(rootsIn(bytes, other) === null, 'and is refused for another one');
  for (const times of [3, 2]) {
    const combed = groom(hair, { times, baby: 0 }),
      even = rooted(combed, roots),
      M = combed.count;
    check(even.at.every(Number.isFinite) && even.count > M + 2000 && even.fine === M, `${times} times: ${M} strands and ${even.count - M} fine ones`);
    const [was, is] = [combed, even].map((h) => spots(h.at, M, 0.002));
    check(is > 2.5 * was, `they begin at ${is} places on the scalp instead of ${was}`);
    let most = 0,
      long = 0;
    for (let s = 0; s < M; s++) most = Math.max(most, far(even.at, s * K + K - 1, combed.at, s * K + K - 1));
    for (let s = M; s < even.count; s++) for (let k = 1; k < K; k++) long = Math.max(long, far(even.at, s * K + k, even.at, s * K + k - 1));
    check(most < 0.05 && long < 0.04, `the tips stay where they were combed to, within ${(100 * most).toFixed(1)} cm`);
  }
}

// ---- eyebrows ----
const part = (name) => {
    const [, from, to] = mesh.parts.find((p) => p[0] === name);
    return { name, from: 3 * from, count: 3 * (to - from) };
  },
  eyes = [...new Set(mesh.faces.subarray(part('eyes').from, part('eyes').from + part('eyes').count))],
  middle = (side) => {
    const own = eyes.filter((i) => mesh.points[3 * i] * side > 0);
    return [0, 1, 2].map((a) => own.reduce((s, i) => s + mesh.points[3 * i + a] / own.length, 0));
  },
  [l, r] = [middle(1), middle(-1)],
  face = { at: l.map((v, a) => (v + r[a]) / 2), apart: Math.hypot(...l.map((v, a) => v - r[a])) };
const hang = new Uint16Array((8 * mesh.points.length) / 3);
for (let i = 0; i < mesh.points.length / 3; i++)
  for (let k = 0; k < 4; k++) {
    hang[8 * i + k] = mesh.bones[4 * i + k];
    hang[8 * i + 4 + k] = Math.round(65535 * mesh.weights[4 * i + k]);
  }
const skin = [part('skin')],
  brows = browsOf(mesh, skin, face, hang),
  each = brows.count / brows.lashes, // corners of one hair
  roots = Array.from({ length: brows.lashes }, (_, n) => Array.from(brows.lines.subarray(6 * n * each, 6 * n * each + 3))),
  left = roots.filter((p) => p[0] > 0),
  right = roots.filter((p) => p[0] < 0);
check(left.length > 400 && right.length > 400, `eyebrows of ${left.length} and ${right.length} hairs`);
{
  const off = left.map((p) => Math.min(...right.map((q) => Math.hypot(p[0] + q[0], p[1] - q[1]))));
  const twins = off.filter((d) => d < 0.00005).length;
  check(twins < 0.05 * left.length, `the two are not each other's mirror: ${twins} hairs have a twin on the other side`);
  const top = (list) => Math.max(...list.map((p) => p[1]));
  check(Math.abs(top(left) - top(right)) > 0.0003, `one is ${(1000 * Math.abs(top(left) - top(right))).toFixed(1)} mm higher`);
}
{
  let deep = 0,
    long = 0;
  const near = [...new Set(mesh.faces.subarray(skin[0].from, skin[0].from + skin[0].count))].filter(
    (i) => mesh.points[3 * i + 1] > face.at[1] && mesh.points[3 * i + 1] < face.at[1] + 0.03 && mesh.points[3 * i + 2] > face.at[2] - 0.03,
  );
  for (let n = 0; n < brows.lashes; n++) {
    let whole = 0;
    for (let k = 1; k < each / 2; k++) {
      const c = 6 * (n * each + 2 * k),
        p = brows.lines.subarray(c, c + 3);
      whole += Math.hypot(...[0, 1, 2].map((a) => p[a] - brows.lines[c - 12 + a]));
      let best = Infinity,
        height = 0;
      for (const i of near) {
        const d = [0, 1, 2].map((a) => p[a] - mesh.points[3 * i + a]),
          q = Math.hypot(...d);
        if (q < best) [best, height] = [q, d.reduce((s, v, a) => s + v * mesh.normals[3 * i + a], 0)];
      }
      if (height < -0.0008) deep++;
    }
    long = Math.max(long, whole);
  }
  check(deep < 0.01 * brows.count, `they lie on the skin (${deep} places below it)`);
  check(long > 0.007 && long < 0.014, `the longest is ${(1000 * long).toFixed(1)} mm`);
}
{
  const before = brows.lines.slice(),
    still = brows.follow(mesh.points),
    moved = brows.follow(mesh.points.map((v, i) => (i % 3 === 1 ? v + 0.002 : v)));
  check(!still && moved && Math.abs(brows.lines[1] - before[1] - 0.002) < 1e-6, 'and go where the skin goes');
}

// ---- the painted ones ----
{
  // An even skin with everything within the brows dark; a canvas that can do just what is needed.
  const W = 1024,
    paint = new Uint8ClampedArray(4 * W * W).fill(200);
  globalThis.OffscreenCanvas = class {
    constructor(width, height) {
      Object.assign(this, { width, height, data: new Uint8ClampedArray(4 * width * height) });
    }
    getContext() {
      return {
        drawImage: (image) => this.data.set(image.data),
        getImageData: (x, y, w, h) => {
          const data = new Uint8ClampedArray(4 * w * h);
          for (let j = 0; j < h; j++) data.set(this.data.subarray(4 * (x + W * (y + j)), 4 * (x + w + W * (y + j))), 4 * w * j);
          return { data, width: w, height: h };
        },
        putImageData: ({ data, width: w, height: h }, x, y) => {
          for (let j = 0; j < h; j++) this.data.set(data.subarray(4 * w * j, 4 * w * (j + 1)), 4 * (x + W * (y + j)));
        },
      };
    }
  };
  const dark = [];
  for (const i of new Set(mesh.faces.subarray(skin[0].from, skin[0].from + skin[0].count))) {
    if (!roots.some((p) => Math.hypot(p[0] - mesh.points[3 * i], p[1] - mesh.points[3 * i + 1], p[2] - mesh.points[3 * i + 2]) < 0.0008)) continue;
    const at = Math.floor(mesh.uv[2 * i] * W) + W * Math.floor(mesh.uv[2 * i + 1] * W);
    dark.push(at);
    paint.fill(40, 4 * at, 4 * at + 3);
  }
  const clean = withoutBrows({ width: W, height: W, data: paint }, mesh, skin, face),
    changed = clean.data.reduce((s, v, i) => s + (v !== paint[i] ? 0.25 : 0), 0);
  check(dark.length > 50 && dark.every((at) => clean.data[4 * at] > 150), `painted brows are gone (${dark.length} dark places)`);
  check(changed < 0.04 * W * W, `and the rest of the picture stays as it is: ${((100 * changed) / W / W).toFixed(1)} % of it changed`);
  // A picture whose brows were left out by its maker has light skin there: nothing to take away.
  for (let i = 0; i < 4 * W * W; i++) if (clean.data[i] !== paint[i]) clean.data[i] = 1;
  for (let i = 0; i < 4 * W * W; i++) paint[i] = clean.data[i] === 1 ? 250 : 200;
  const own = { width: W, height: W, data: paint };
  check(withoutBrows(own, mesh, skin, face) === own, 'a skin without painted brows is left alone');
}
process.exit(ok ? 0 : 1);
