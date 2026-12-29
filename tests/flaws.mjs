// Moles, freckles and the like, worked out for Alex: node tests/flaws.mjs. Needs NeuralCharacterEngine beside this folder.
import { readFile } from 'node:fs/promises';
import { FLAW_KINDS, flawsLaid, flawsOf } from '../src/flaws.js';
import { underLids } from '../src/lids.js';
import { readCharacter } from '../src/glb.js';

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
  part = (name) => {
    const [, from, to] = mesh.parts.find((p) => p[0] === name);
    return { name, from: 3 * from, count: 3 * (to - from) };
  },
  eyes = [...new Set(mesh.faces.subarray(part('eyes').from, part('eyes').from + part('eyes').count))],
  middle = (side) => {
    const own = eyes.filter((i) => mesh.points[3 * i] * side > 0);
    return [0, 1, 2].map((a) => own.reduce((s, i) => s + mesh.points[3 * i + a] / own.length, 0));
  },
  [l, r] = [middle(1), middle(-1)],
  face = { at: l.map((v, a) => (v + r[a]) / 2), apart: Math.hypot(...l.map((v, a) => v - r[a])) },
  skin = [part('skin')],
  flaws = flawsOf(mesh, skin, face, mesh.marks),
  few = (list, kind) => list.filter((f) => f.kind === kind);
check(
  FLAW_KINDS.every((kind) => few(flaws, kind).length),
  FLAW_KINDS.map((kind) => `${few(flaws, kind).length} ${kind}`).join(', '),
);
check(few(flaws, 'mole').length === 8 && few(flaws, 'scar').length === 3, 'every mole and all of the scar lie on skin');
check(JSON.stringify(flawsOf(mesh, skin, face, mesh.marks)) === JSON.stringify(flaws), 'and the same ones every time');
{
  const spots = flaws.filter((f) => !['patch', 'vessel', 'pore', 'wrinkle', 'shade', 'vein'].includes(f.kind)),
    twins = spots.filter((f) =>
      spots.some((g) => f.a[0] * g.a[0] < 0 && Math.hypot(f.a[0] + g.a[0] - 2 * face.at[0], f.a[1] - g.a[1]) < 0.0005 && f.kind === g.kind),
    ).length;
  check(twins < 0.1 * spots.length, `left and right are not each other's mirror: ${twins} of ${spots.length} have a twin`);
  const eye = flaws.filter((f) => !['patch', 'shade'].includes(f.kind) && [l, r].some((e) => Math.hypot((f.a[0] - e[0]) / 0.01, (f.a[1] - e[1]) / 0.0045) < 1)).length;
  check(eye === 0, 'none on the eyes');
}
check(
  flawsOf(mesh, skin, face, mesh.marks, { freckles: 0, pores: 0, vessels: 0 }).every((f) => !['freckle', 'pore', 'vessel'].includes(f.kind)),
  'freckles, pores and vessels can be left out',
);
{
  const { corners, box } = flawsLaid(flaws, mesh, skin),
    reached = new Set();
  let inside = true;
  for (let i = 0; i < corners.length; i += 6) {
    reached.add(corners[i + 5]);
    inside &&= corners[i] >= box[0] && corners[i] <= box[0] + box[2] && corners[i + 1] >= box[1] && corners[i + 1] <= box[1] + box[3];
  }
  check(reached.size === flaws.length && inside, `each has skin to lie on, ${(corners.length / 18).toFixed()} triangles in all`);
  check(box[0] > 0.45, 'and they stay on the head, as the limbs of Alex share their places on the picture');
}
{
  // What the lids do to the white: it stays with the lids when the eyes turn.
  const marks = new Float32Array((4 * mesh.points.length) / 3),
    turns = underLids(mesh, skin, [part('eyes')], face, marks),
    first = marks.slice(),
    x = mesh.points,
    still = turns(() => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]),
    [c, s] = [Math.cos(0.4), Math.sin(0.4)],
    round = (i) => {
      const m = x[3 * i] > 0 ? l : r; // the middle of its eye
      return [c, 0, s, m[0] - c * m[0] - s * m[2], 0, 1, 0, 0, -s, 0, c, m[2] + s * m[0] - c * m[2]];
    },
    seen = eyes.filter((i) => x[3 * i] > 0 && x[3 * i + 2] > l[2] && first[4 * i] > 0.001 && first[4 * i + 1] > 0.001),
    nose = seen.reduce((a, b) => (x[3 * b] < x[3 * a] ? b : a));
  check(seen.length > 20 && first[4 * nose + 2] > 0 && first[4 * nose + 3] < 0, 'the inner corner of the eye is found, and it is not the outer one');
  const moved = turns(round),
    after = marks[4 * nose + 2],
    back = turns(() => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  check(
    !still && moved && after < first[4 * nose + 2] - 0.3 && back && first.every((v, i) => Math.abs(v - marks[i]) < 1e-5),
    'the red flesh and the shade there stay with the lids when the eyes turn, and all is as before when they turn back',
  );
}
process.exit(ok ? 0 : 1);
