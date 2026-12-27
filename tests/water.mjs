// Where sweat beads first, and drops that fall: needs no browser.
import { existsSync, readFileSync } from 'node:fs';
import { Drips } from '../src/drips.js';
import { readCharacter } from '../src/glb.js';
import { sweatPlaces } from '../src/sweat_places.js';

let ok = true;
const check = (good, text) => {
  ok &&= !!good;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${text}`);
};

// ---- places ----
const plain = sweatPlaces({ x: new Float32Array(9), normals: new Float32Array(9), marks: new Float32Array(12) }, {});
check(Math.min(...plain) === 1, 'on a body without a face sweat beads alike everywhere');
for (const name of ['alex', 'sam']) {
  const file = new URL(`../../NeuralCharacterEngine/examples/${name}.glb`, import.meta.url);
  if (!existsSync(file)) continue;
  const { buffer, byteOffset, length } = readFileSync(file),
    mesh = readCharacter(buffer.slice(byteOffset, byteOffset + length)),
    { points: x, normals } = mesh,
    { roles } = mesh.extras.neural_character,
    begin = (role) => mesh.places.subarray(3 * mesh.joints.indexOf(roles[role]), 3 * mesh.joints.indexOf(roles[role]) + 3),
    [l, r] = [begin('eye_l'), begin('eye_r')],
    face = { at: Array.from(l, (v, a) => (v + r[a]) / 2), apart: l[0] - r[0] },
    marks = mesh.marks || new Float32Array((4 * x.length) / 3),
    gathers = sweatPlaces({ x, normals, marks }, { face, neck: begin('neck') });
  // the foremost skin so many widths of the eyes beside and above the middle between them
  const at = (side, up) => {
    let best = -1;
    for (let i = 0; i < gathers.length; i++) {
      const near = Math.hypot(x[3 * i] - face.at[0] - side * face.apart, x[3 * i + 1] - face.at[1] - up * face.apart) < 0.008;
      if (near && normals[3 * i + 2] > 0.2 && (best < 0 || x[3 * i + 2] > x[3 * best + 2])) best = i;
    }
    return gathers[best];
  };
  const [brow, nose, cheek, chest, belly] = [at(0, 0.85), at(0, -0.65), at(0.8, -0.6), at(0, -3.6), at(0, -8)];
  check(
    brow > 0.95 && nose > 0.95 && chest > 0.95 && cheek < 0.5 && belly < 0.5,
    `${name}: first on brow, nose and the upper chest (${[brow, nose, chest].map((v) => v.toFixed(2)).join(', ')}), later on cheek and belly (${[cheek, belly].map((v) => v.toFixed(2)).join(', ')})`,
  );
}

// ---- drops ----
const drips = new Drips(null, { format: 'rgba8unorm' });
drips.give([{ at: 7, much: 0.1 }]);
let fallen = 0,
  longest = 0;
for (let k = 0; k < 60 * 30; k++) {
  const before = drips.drops.length;
  drips.step(1 / 60, (i) => [0.3, 0.8, 0.01 * i]);
  if (drips.drops.length > before) fallen++;
  longest = Math.max(longest, ...drips.drops.map((d) => d.speed));
}
check(Math.abs(fallen - 60) <= 1, `0.1 g a second make two drops of 0.05 g: ${fallen} in half a minute`);
check(Math.abs(longest - Math.sqrt(2 * 9.81 * 0.8)) < 0.2, `they reach the floor 80 cm below with ${longest.toFixed(1)} m/s`);
drips.give(Array.from({ length: 300 }, (_, at) => ({ at, much: 1 + at })));
for (let k = 0; k < 200; k++) drips.step(1 / 15, (i) => [i, 2, 0]);
check(
  drips.sites.length === 24 && drips.sites[0].at === 299 && drips.drops.length <= 128,
  'of many places the wettest count, and the drops in the air have a limit',
);
drips.give([]);
for (let k = 0; k < 60; k++) drips.step(1 / 30, () => [0, 1, 0]);
check(!drips.drops.length, 'when nothing drips any more, the last ones land');
process.exit(ok ? 0 : 1);
