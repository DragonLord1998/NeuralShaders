// The skin under a suit that gives way, without a graphics card: node tests/bare.mjs
// The example characters are looked at as well, if NeuralCharacterEngine lies beside this folder.
import { existsSync, readFileSync } from 'node:fs';
import { mayBeBare, outside, skinUnder, underwearOf } from '../src/bare.js';
import { readCharacter } from '../src/glb.js';
import { partsOf } from '../src/parts.js';

let ok = true;
const check = (good, what) => {
  ok &&= good;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${what}`);
};

// A sleeve: a tube of 12 rings, 2 cm apart, with 16 points each. The lowest four rings are skin, light in front and dark behind; above that is the suit, with
// points of its own, and it may give way up to the ninth: the tenth is the edge of what stays.
const RINGS = 12,
  ROUND = 16,
  HEM = 3,
  points = [],
  marks = [];
const ring = (r, mark) => {
  for (let k = 0; k < ROUND; k++) {
    const turn = (2 * Math.PI * k) / ROUND;
    points.push(0.05 * Math.sin(turn), 0.02 * r, 0.05 * Math.cos(turn));
    marks.push(0, 0, 0, mark);
  }
};
for (let r = 0; r <= HEM; r++) ring(r, 0);
for (let r = HEM; r < RINGS; r++) ring(r, Math.max(0, 55 + 20 * (9 - r)) / 255);
const tube = (first, rings) =>
  Array.from({ length: (rings - 1) * ROUND }, (_, q) => {
    const a = first + q,
      b = first + ROUND * Math.floor(q / ROUND) + ((q + 1) % ROUND);
    return [a, b, a + ROUND, a + ROUND, b, b + ROUND];
  }).flat();
const below = tube(0, HEM + 1),
  above = tube((HEM + 1) * ROUND, RINGS - HEM),
  faces = Uint32Array.from([...below, ...above]),
  skin = { from: 0, count: below.length },
  suit = { from: below.length, count: above.length },
  shade = (z) => 0.3 + 2 * z;
const under = skinUnder({ points, faces, marks }, suit, [skin], (_, corners, shares) => {
  const z = corners.reduce((sum, i, k) => sum + shares[k] * points[3 * i + 2], 0);
  return [shade(z), 0.5 * shade(z), 0.25 * shade(z)];
});
const at = (r, k) => 4 * ((HEM + 1 + r - HEM) * ROUND + k),
  whole = (r) => Array.from({ length: ROUND }, (_, k) => under[at(r, k)]);
check(mayBeBare(suit, faces, marks) && !mayBeBare(skin, faces, marks), 'a part gives way if one of its points is outside what always stays covered');
const off = Math.max(...whole(HEM).map((v, k) => Math.abs(v - shade(points[3 * k + 2]))));
check(off < 0.012, `at the hem the skin has the colour of the skin beside it, front and back: ${off.toFixed(4)} off at most, of 0.2 to 0.4`);
const spread = (r) => Math.max(...whole(r)) - Math.min(...whole(r));
check(
  spread(4) < spread(3) && spread(6) < spread(4) && spread(8) > 0 && Math.min(...whole(8)) > 0.2 && Math.max(...whole(8)) < 0.4,
  `and further in it evens out: from front to back ${[3, 4, 6, 8].map((r) => spread(r).toFixed(3)).join(', ')}`,
);
check(
  under[at(3, 0) + 3] === 1 && Math.abs(under[at(5, 0) + 3] - Math.exp(-0.04 / 0.03)) < 1e-4,
  'the spots of a picture give way to others with the distance',
);
check(
  under.subarray(0, 4 * (HEM + 1) * ROUND).every((v) => v === 0) && whole(11).every((v) => v === 0),
  'the skin itself, and what never gives way, get nothing',
);
check(skinUnder({ points, faces, marks }, suit, [], () => [1, 1, 1]) === null, 'without skin beside it there is no colour');

const rest = (given) => underwearOf(given, (c) => (c === 'red' ? [1, 0, 0] : [NaN, 0, 0]));
check(
  [undefined, null, {}, { grow: 0 }, { grow: -4 }, { grow: -Infinity }, { grow: NaN }, { grow: '3' }, { grow: null }].every(
    (g) => rest(g).grow === 0,
  ) &&
    rest({ grow: 2.5 }).grow === 2.5 &&
    rest({ colour: 'red' }).chosen === 1 &&
    [null, {}, { colour: 'nonsense' }].every((g) => rest(g).chosen === 0),
  'more of the suit can stay, never less, and without a colour that can be read it keeps its own',
);

for (const name of ['alex', 'sam']) {
  const file = new URL(`../../NeuralCharacterEngine/examples/${name}.glb`, import.meta.url);
  if (!existsSync(file)) {
    console.log(`skip ${name}: NeuralCharacterEngine is not beside this folder`);
    continue;
  }
  const { buffer, byteOffset, length } = readFileSync(file),
    mesh = readCharacter(buffer.slice(byteOffset, byteOffset + length)),
    parts = partsOf(mesh),
    worn = parts.find((p) => p.name === 'suit');
  if (!mesh.marks || !mayBeBare(worn, mesh.faces, mesh.marks)) {
    console.log(`skip ${name}: its suit does not give way in this version of the file`);
    continue;
  }
  const own = [...new Set(mesh.faces.subarray(worn.from, worn.from + worn.count))],
    far = (i) => outside(mesh.marks[4 * i + 3]),
    colours = skinUnder(mesh, worn, parts.filter((p) => p.kind === 'skin'), () => [1, 1, 1]), // prettier-ignore
    open = own.filter((i) => far(i) > 0);
  check(
    open.every((i) => colours[4 * i + 3] > 0),
    `${name}: ${open.length} of ${own.length} points of the suit give way to skin, and skin leads to all of them`,
  );
  // Whatever a new file says: hips, seat and lap, and the bust, are found here from the shape alone, and must lie inside what stays covered.
  const [x, y, z] = [0, 1, 2].map((k) => (i) => mesh.points[3 * i + k]),
    joint = (role) => mesh.places.subarray(3 * mesh.joints.indexOf(mesh.extras.neural_character.roles[role])),
    [hip, arm] = [joint('thigh_l'), joint('upper_arm_l')];
  let crotch = Infinity; // the lowest place where the suit crosses the middle
  for (let f = worn.from; f < worn.from + worn.count; f += 3)
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ].map((e) => e.map((k) => mesh.faces[f + k])))
      if (x(a) * x(b) <= 0 && x(a) !== x(b)) crotch = Math.min(crotch, y(a) + ((y(b) - y(a)) * x(a)) / (x(a) - x(b)));
  const lap = own.filter((i) => y(i) > crotch - 0.02 && y(i) < hip[1] + 0.05),
    front = own.filter((i) => y(i) > hip[1] + 0.18 && y(i) < arm[1] && Math.abs(x(i)) < Math.abs(arm[0])),
    // the fullest place on either side. Above it a neckline may come down as far as 3 cm from it, seen from the front; from there on down everything is covered
    full = [-1, 1].map((side) => front.filter((i) => x(i) * side > 0.02).reduce((a, b) => (z(b) > z(a) ? b : a))),
    bust = front.filter((i) => {
      const up = y(i) - y(full[0]);
      return z(i) > z(full[0]) - 0.08 && ((up <= 0 && up > -0.08) || full.some((k) => Math.hypot(x(i) - x(k), y(i) - y(k)) < 0.03));
    }),
    [least, less, fullest] = [lap, bust, full].map((zone) => -Math.max(...zone.map(far)));
  check(
    lap.length > 100 && bust.length > 100 && least > 0.5 && less > 0.5 && fullest > 3,
    `${name}: hips, seat and lap are covered, ${least.toFixed(1)} cm from the edge at least, and the bust, ${less.toFixed(1)} cm, ${fullest.toFixed(1)} where it is fullest`,
  );
}
process.exit(ok ? 0 : 1);
