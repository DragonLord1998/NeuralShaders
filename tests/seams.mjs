// Where a garment is sewn, on a tube of fabric and a belt loop: node tests/seams.mjs
import { bordersOf, howSewn, seams } from '../src/seams.js';

let ok = true;
const check = (fine, text) => {
  ok &&= fine;
  console.log(`${fine ? 'ok  ' : 'BAD '} ${text}`);
};
const AROUND = 48,
  UP = 21,
  R = 0.1,
  points = [],
  normals = [],
  faces = [];
for (let j = 0; j < UP; j++)
  for (let i = 0; i < AROUND; i++) {
    const a = (2 * Math.PI * i) / AROUND;
    points.push(R * Math.cos(a), 0.02 * j, R * Math.sin(a));
    normals.push(Math.cos(a), 0, Math.sin(a));
  }
for (let j = 0; j < UP - 1; j++)
  for (let i = 0; i < AROUND; i++) {
    const [a, b] = [j * AROUND + i, j * AROUND + ((i + 1) % AROUND)];
    faces.push(a, a + AROUND, b, b, a + AROUND, b + AROUND);
  }
const tube = faces.length / 3,
  first = points.length / 3;
// one small square in front of the tube, a belt loop
for (const [y, z] of [
  [0.19, -0.005],
  [0.19, 0.005],
  [0.21, 0.005],
  [0.21, -0.005],
])
  points.push(R + 0.002, y, z), normals.push(1, 0, 0);
faces.push(first, first + 2, first + 1, first, first + 3, first + 2);
const mesh = { points: Float32Array.from(points), normals: Float32Array.from(normals), faces: Uint32Array.from(faces) },
  rows = bordersOf(mesh.faces, 0, tube);
check(rows.length === 2 && rows.every((r) => r.length === AROUND + 1 && r[0] === r.at(-1)), 'a tube has two edges, each a ring');

// a seam up the tube at z = 0, and a row of thread round its middle that ends half way
const seam = [0, ...Array.from({ length: 41 }, (_, k) => [1000, 100 * k, 0]).flat()],
  half = [1, ...Array.from({ length: 25 }, (_, k) => [1000 * Math.cos((Math.PI * k) / 24), 2100, 1000 * Math.sin((Math.PI * k) / 24)]).flat()],
  out = new Float32Array(2 * points.length),
  rim = seams(mesh, 0, faces.length / 3, [seam, half], out),
  at = (i, j) => out.subarray(6 * (j * AROUND + i), 6 * (j * AROUND + i) + 6),
  step = 2 * R * Math.sin(Math.PI / AROUND);
check(rim.length === 4 * 2 * AROUND, `each piece of the two edges gets its round hem, the belt loop gets none: ${rim.length / 4}`);
check(rim.every((v) => v < first), 'and none of them belongs to the loop');
check(Math.abs(at(0, 5)[0]) < 1e-6 && Math.abs(at(0, 5)[1] - 0.1) < 1e-4 && at(0, 5)[2] === 1, 'on the seam it is 0 away, and the way along it is right');
check(Math.abs(Math.abs(at(1, 5)[0]) - step) < 1e-4 && at(1, 5)[0] * at(AROUND - 1, 5)[0] < 0, `beside it: ${(1000 * step).toFixed(1)} mm, with another sign on the other side`);
check(at(12, 10)[2] === 0 && Math.abs(Math.abs(at(12, 10)[0]) - 0.01) < 2e-4, 'a row of thread is no seam');
check(at(30, 10)[0] > 0.5 && at(36, 10)[0] > 0.5, 'and beyond its end there is nothing');
check(at(20, 0)[3] === 0 && Math.abs(at(20, 1)[3] - 0.02) < 1e-6 && at(20, 10)[3] > 0.5, 'how far from the edge, as long as it is near');
check(howSewn('denim')[2] > howSewn('silk')[2] && howSewn('something else').every((v, i) => v === howSewn('cotton')[i]), 'denim has thicker edges than silk; unknown fabric is sewn like cotton');
process.exit(ok ? 0 : 1);
