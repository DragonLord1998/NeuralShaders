// The crease beside the nose, worked out for Alex: node tests/nose.mjs. Needs NeuralCharacterEngine beside this folder.
import { readFile } from 'node:fs/promises';
import { readCharacter } from '../src/glb.js';
import { asideAt, creaseToFold } from '../src/nose.js';

let ok = true;
const check = (fine, text) => {
  ok &&= fine;
  console.log(`${fine ? 'ok  ' : 'BAD '} ${text}`);
};
{
  // From the middle of the face outwards, each place must look further out than the one before, or skin would be seen twice.
  let least = Infinity;
  for (let y = 20; y < 52; y += 0.5) for (let x = 0; x < 35; x += 0.1) least = Math.min(least, (x + 0.1 + asideAt(x + 0.1, y)[0] - x - asideAt(x, y)[0]) / 0.1);
  check(least > 0.2, `the skin is nowhere folded over (${least.toFixed(2)} of its width at least)`);
  check(asideAt(0, 38)[0] === 0 && asideAt(30, 38)[0] === 0, 'the tip of the nose and the cheek stay');
}
const file = await readFile(new URL('../../NeuralCharacterEngine/examples/alex.glb', import.meta.url)).catch(() => null);
if (!file) {
  console.log('left out: NeuralCharacterEngine is not beside this folder');
  process.exit(ok ? 0 : 1);
}
const mesh = readCharacter(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)),
  part = (name) => {
    const [, from, to] = mesh.parts.find((p) => p[0] === name);
    return { name, from: 3 * from, count: 3 * (to - from) };
  },
  { points: x, faces } = mesh,
  uv = Float32Array.from(mesh.uv),
  eyes = [...new Set(faces.subarray(part('eyes').from, part('eyes').from + part('eyes').count))],
  middle = (side) => {
    const own = eyes.filter((i) => x[3 * i] * side > 0);
    return [0, 1, 2].map((a) => own.reduce((s, i) => s + x[3 * i + a] / own.length, 0));
  },
  [l, r] = [middle(1), middle(-1)],
  face = { at: l.map((v, a) => (v + r[a]) / 2), apart: Math.hypot(...l.map((v, a) => v - r[a])) },
  skin = part('skin');
check(
  !creaseToFold({ points: x, faces, uv }, [skin], face, () => [0.5, 0.4, 0.3]) && uv.every((v, i) => v === Math.fround(mesh.uv[i])),
  'an even skin is left alone',
);
{
  // A dark line on the cheek, 16.4 mm from the middle, 36 mm below the eyes: where is it seen afterwards?
  const mm = face.apart / 56.4,
    near = [];
  for (let f = skin.from; f < skin.from + skin.count; f += 3) {
    const c = [0, 1, 2].map((k) => faces[f + k]);
    if (
      c.every(
        (i) => Math.abs(x[3 * i] - face.at[0]) < 0.03 && x[3 * i + 1] < face.at[1] - 0.015 && x[3 * i + 1] > face.at[1] - 0.055 && x[3 * i + 2] > face.at[2],
      )
    )
      near.push(c);
  }
  const placeOf = (map, u, v) => {
    for (const c of near) {
      const [a, b, d] = c.map((i) => [map[2 * i], map[2 * i + 1]]),
        all = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]),
        s = ((u - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (v - a[1])) / all,
        t = ((b[0] - a[0]) * (v - a[1]) - (u - a[0]) * (b[1] - a[1])) / all;
      if (s >= -1e-3 && t >= -1e-3 && s + t <= 1.001) return [0, 1].map((k) => (1 - s - t) * x[3 * c[0] + k] + s * x[3 * c[1] + k] + t * x[3 * c[2] + k]);
    }
    return null;
  };
  const colour = (u, v) => {
      const p = placeOf(mesh.uv, u, v);
      return Array(3).fill(p && Math.abs(Math.abs(p[0] - face.at[0]) / mm - 16.3) < 1.3 ? 0.3 : 0.6);
    },
    moved = creaseToFold({ points: x, faces, uv }, [skin], face, colour);
  check(moved, 'a painted crease is found');
  const seen = [];
  for (const c of near)
    for (let k = 0; k < 12; k++) {
      const s = [(k % 4) / 4, Math.floor(k / 4) / 4],
        w = [1 - s[0] - s[1], ...s];
      if (w[0] < 0) continue;
      const at = (from, n) => c.reduce((sum, i, q) => sum + w[q] * from[n * i], 0),
        [px, py] = [at(x, 3), c.reduce((sum, i, q) => sum + w[q] * x[3 * i + 1], 0)],
        down = (face.at[1] - py) / mm;
      if (px < face.at[0] || down < 35 || down > 38) continue;
      if (
        colour(
          at(uv, 2),
          c.reduce((sum, i, q) => sum + w[q] * uv[2 * i + 1], 0),
        )[0] < 0.4
      )
        seen.push((px - face.at[0]) / mm);
    }
  const mean = seen.reduce((s, v) => s + v / seen.length, 0);
  check(seen.length > 3 && Math.abs(mean - 14) < 0.8, `and is seen at the fold, 14 mm from the middle: ${mean.toFixed(1)} mm`);
}
process.exit(ok ? 0 : 1);
