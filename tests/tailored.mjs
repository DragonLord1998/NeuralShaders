// Fine fabric that holds on to a coarse one, without a graphics card: node tests/tailored.mjs
import { bindAll, bindApart, bindTo } from '../src/bind.js';
import { SHAPES } from '../src/notions.js';

let ok = true;
const check = (fine, text) => {
  ok &&= fine;
  console.log(`${fine ? 'ok  ' : 'BAD '} ${text}`);
};
// a sheet of w x h metres, n points a side, x from `from`
function sheet(from, w, h, n, z = () => 0) {
  const points = [],
    faces = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) points.push(from + (w * i) / n, (h * j) / n, z(from + (w * i) / n));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      faces.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1);
    }
  return { points: Float32Array.from(points), faces: Uint32Array.from(faces), normals: Float32Array.from(points, (_, i) => (i % 3 === 2 ? 1 : 0)) };
}
const sub = (a, b) => a.map((v, q) => v - b[q]),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = (a) => a.map((v) => v / (Math.hypot(...a) || 1));
// what tailored.wgsl.js does with one point
function at(holds, i, x, n) {
  const o = 16 * i,
    ids = new Uint32Array(holds.buffer, holds.byteOffset + 4 * o, 3),
    share = [1 - holds[o + 3] - holds[o + 7], holds[o + 3], holds[o + 7]],
    mix = (q) => [0, 1, 2].map((c) => share.reduce((sum, s, k) => sum + s * q[3 * ids[k] + c], 0)),
    up = unit(mix(n)),
    p = [...ids].map((k) => [x[3 * k], x[3 * k + 1], x[3 * k + 2]]),
    e = sub(p[1], p[0]),
    t = unit(sub(e, up.map((v) => v * dot(e, up)))),
    s = cross(up, t),
    b = holds.subarray(o + 4, o + 7);
  return mix(x).map((v, q) => v + t[q] * b[0] + s[q] * b[1] + up[q] * b[2]);
}
const turn = (x, a) => Float32Array.from(x, (_, i) => (i % 3 === 1 ? x[i] : i % 3 === 0 ? Math.cos(a) * x[i] + Math.sin(a) * x[i + 2] : -Math.sin(a) * x[i - 2] + Math.cos(a) * x[i]));
const worst = (holds, x, n, points) => {
  let most = 0;
  for (let i = 0; i < points.length / 3; i++) most = Math.max(most, Math.hypot(...sub(at(holds, i, x, n), [...points.subarray(3 * i, 3 * i + 3)])));
  return most;
};

const coarse = sheet(0, 0.3, 0.3, 10),
  all = [...Array(coarse.faces.length / 3).keys()],
  fine = sheet(0, 0.3, 0.3, 40, (x) => 0.002 + 0.002 * Math.sin(200 * x)),
  holds = bindTo(coarse, all)(fine, 'pleated');
check(worst(holds, coarse.points, coarse.normals, fine.points) < 2e-4, 'while nothing moves, pressed pleats lie where they were sewn');
const a = 1.1;
check(worst(holds, turn(coarse.points, a), turn(coarse.normals, a), turn(fine.points, a)) < 2e-4, 'and when the fabric turns they turn with it');

const high = sheet(0, 0.3, 0.3, 40, (x) => 0.03 * Math.sin(80 * x)),
  calm = bindTo(coarse, all)(high, 'sheet');
// Beside an open edge that runs across the folds up to half of them stays (15 of 30 mm here): an edge is evened out only along itself. So 5 cm from there
let most = 0;
for (let i = 0; i < high.points.length / 3; i++) if (i % 41 > 6 && i % 41 < 34) most = Math.max(most, Math.abs(at(calm, i, coarse.points, coarse.normals)[2]));
check(most < 0.012, `of folds of its own, 30 mm high, little is left: the simulated fabric makes those (${(1000 * most).toFixed(1)} mm)`);

// the two sides of a closed zip lie at the same place; each fine side has to go with its own
const [left, right] = [sheet(-0.15, 0.15, 0.3, 5), sheet(0, 0.15, 0.3, 5)],
  half = left.points.length / 3,
  zip = { points: Float32Array.from([...left.points, ...right.points]), faces: Uint32Array.from([...left.faces, ...[...right.faces].map((i) => i + half)]) },
  hold = bindTo(zip, [...Array(zip.faces.length / 3).keys()]);
for (const [name, side, mine] of [['left', sheet(-0.15, 0.15, 0.3, 20), (i) => i < half], ['right', sheet(0, 0.15, 0.3, 20), (i) => i >= half]]) {
  const held = hold(side, 'sheet'),
    ids = new Uint32Array(held.buffer);
  let wrong = 0;
  for (let i = 0; i < side.points.length / 3; i++) for (let q = 0; q < 3; q++) if (!mine(ids[16 * i + q])) wrong++;
  check(!wrong, `the ${name} side of a zip holds on to its own side only`);
}
const button = hold({ points: Float32Array.of(0.05, 0.1, 0.003), normals: Float32Array.of(0, 0, 1), ways: Float32Array.of(0.006, 0, 0) });
check(Math.abs(Math.hypot(...button.ways.subarray(8, 11)) - 0.006) < 1e-6, 'a button keeps its size');
const [there] = await bindApart(coarse, all, [[fine, 'pleated']]);
check(bindAll(coarse, all, [[fine, 'pleated']])[0].holds.every((v, i) => Object.is(v, there.holds[i])) && holds.every((v, i) => Object.is(v, there.holds[i])), 'a page without workers gets the same');
for (const [name, make] of Object.entries(SHAPES)) {
  const { vertices, faces } = make(),
    n = vertices.length / 7;
  if (!Number.isInteger(n) || !faces.every((i) => i < n) || !vertices.every(Number.isFinite)) check(false, `the shape of a ${name}`);
}
process.exit(ok ? 0 : 1);
