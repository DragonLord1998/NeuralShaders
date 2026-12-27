// Where a ray meets somebody, and where it only just misses: needs no browser.
import { existsSync, readFileSync } from 'node:fs';
import { ball } from '../demo/shapes.js';
import { readCharacter } from '../src/glb.js';
import { rayComesNear, rayMeets } from '../src/touch.js';

let ok = true;
const check = (good, text) => {
  ok &&= !!good;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${text}`);
};
const unit = (v) => v.map((a) => a / Math.hypot(...v)),
  // every point hangs on one bone: left of the middle on 1, right of it on 2
  hung = (x) => {
    const out = new Uint16Array((8 * x.length) / 3);
    for (let i = 0; i < x.length / 3; i++) out.set([x[3 * i] < 0 ? 1 : 2, 0, 0, 0, 65535, 0, 0, 0], 8 * i);
    return out;
  };

// a ball of 5 cm, a metre away
const { points, faces } = ball(0.05),
  x = Float32Array.from(points),
  hang = hung(x),
  eye = [0, 0, 1],
  to = (across, up) => unit([across, up, -1]),
  near = (way, beside, shown) => rayComesNear(x, faces, hang, eye, way, beside, shown);
const straight = near(to(0.02, 0.01), 0.02),
  plain = rayMeets(x, faces, hang, eye, to(0.02, 0.01));
check(JSON.stringify(straight) === JSON.stringify(plain) && plain.bone === 2, 'a ray that meets the ball gives the same with a margin and without');
check(
  !near(to(0.06, 0), 0) && !near(to(0.06, 0), 0.005) && near(to(0.06, 0), 0.02),
  'one that passes 10 mm beside it counts within 20 mm, not within 5',
);
let furthest = 0;
for (let k = 0; k < 40; k++) {
  const a = 0.05 + (2 * Math.PI * k) / 40,
    { at } = near(to(0.06 * Math.cos(a), 0.06 * Math.sin(a)), 0.02);
  furthest = Math.max(furthest, Math.hypot(at[0] - 0.05 * Math.cos(a), at[1] - 0.05 * Math.sin(a), at[2] - 0.0025));
}
check(furthest < 0.004, `all round it is the rim beside the ray that is meant, within ${(1000 * furthest).toFixed(1)} mm`);
const above = rayComesNear(x, faces, hang, [0, 1, 0], unit([0.06, -1, 0]), 0.02);
check(above?.bone === 2 && above.at[0] > 0.045, 'and also from straight above');
const seen = [],
  left = near(to(0, 0.055), 0.03, ({ at }) => (seen.push(at), at[0] < -0.005));
check(left?.bone === 1 && left.at[0] < -0.005 && seen.length > 1, 'if something stands before the nearest place, the next one is taken');
check(near(to(0, 0), 0.02, () => false) === null, 'and none if all of them are hidden');

const file = new URL('../../NeuralCharacterEngine/examples/alex.glb', import.meta.url);
if (existsSync(file)) {
  const { buffer, byteOffset, length } = readFileSync(file),
    alex = readCharacter(buffer.slice(byteOffset, byteOffset + length)),
    skin = Float32Array.from(alex.points),
    on = hung(skin),
    from = [0, 1.2, 2.6],
    beside = 0.024; // 22 pixels on a phone
  let met = 0,
    found = 0,
    far = 0,
    time = 0;
  for (let k = 0; k < 60; k++) {
    // along both sides of the body, up to 4 cm away from it
    const up = -0.25 + 0.01 * Math.floor(k / 2),
      side = k % 2 ? 1 : -1;
    let across = 0.45;
    const way = (w) => unit([side * w, up, -1]);
    while (across > 0 && !rayMeets(skin, alex.faces, on, from, way(across))) across -= 0.02;
    if (across <= 0) continue;
    met++;
    const start = performance.now(),
      hit = rayComesNear(skin, alex.faces, on, from, way(across + 0.02), beside);
    time += performance.now() - start;
    if (!hit) continue;
    found++;
    const d = hit.at.map((v, i) => v - from[i]);
    far = Math.max(far, Math.hypot(-d[0] / d[2] - side * (across + 0.02), -d[1] / d[2] - up));
  }
  check(
    met > 50 && found === met && far <= beside,
    `beside Alex a finger finds the skin in ${found} of ${met} places, in ${(time / met).toFixed(0)} ms each`,
  );
}
process.exit(ok ? 0 : 1);
