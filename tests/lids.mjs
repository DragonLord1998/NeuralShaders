// Eyelids, without a browser: do they cover the eyes when they are closed, stay out of the eyeballs on the way, and leave an open face as it was? For a
// face made from numbers, and for the example characters if NeuralCharacterEngine lies beside this folder. npm test runs it.
import { existsSync, readFileSync } from 'node:fs';
import { readCharacter } from '../src/glb.js';
import { lashesOf } from '../src/lashes.js';
import { Blink, leanOf, lidsOf } from '../src/lids.js';
import { normalMaker } from '../src/mesh.js';
import { pointsOf, rayMeets } from '../src/touch.js';
import { face } from './face.js';

let ok = true;
const check = (good, text) => {
  ok &&= !!good;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${text}`);
};

const whole = (n) => Float32Array.from({ length: 12 * n }, (_, i) => (i % 12 === 0 || i % 12 === 5 || i % 12 === 10 ? 1 : 0));
const hangOf = ({ bones, weights }) => {
  const out = new Uint16Array(2 * bones.length);
  for (let i = 0; i < bones.length; i += 4) {
    out.set(bones.subarray(i, i + 4), 2 * i);
    out.set(
      weights.subarray(i, i + 4).map((w) => Math.round(65535 * w)),
      2 * i + 4,
    );
  }
  return out;
};

// a point turned about the axis from side to side: positive looks down
const tilted = ([x, y, z], a) => [x, Math.cos(a) * y - Math.sin(a) * z, Math.sin(a) * y + Math.cos(a) * z];
// a bone that turns by a round c, which itself is carried to another place
const tilt = (a, c = [0, 0, 0], to = c) => {
  const by = tilted(c, a),
    [cos, sin] = [Math.cos(a), Math.sin(a)];
  return [1, 0, 0, to[0] - by[0], 0, cos, -sin, to[1] - by[1], 0, sin, cos, to[2] - by[2]];
};

function test(name, mesh) {
  const before = [mesh.weights, mesh.bones].map((v) => v.slice()),
    lids = lidsOf(mesh);
  if (!lids) return check(false, `${name}: no lids`);
  const { joints, weights } = lids.mesh,
    hang = hangOf(lids.mesh),
    // down: radians that the eyes look down; nod: that the whole head does
    at = (closed, down = 0, nod = 0) => {
      const m = whole(joints.length);
      for (let j = 0; j < lids.first; j++) {
        const eye = lids.eyes.find(({ bone }) => bone === j);
        m.set(eye ? tilt(nod + down, eye.c, tilted(eye.c, nod)) : tilt(nod), 12 * j);
      }
      lids.turn(m, closed);
      return pointsOf(mesh.points, hang, m);
    };
  const skin = Uint32Array.from(mesh.parts.filter(([p]) => !/eye|lash|brow/i.test(p)).flatMap(([, a, b]) => [...mesh.faces.subarray(3 * a, 3 * b)])),
    balls = [
      ...new Set(
        mesh.parts.filter(([p]) => /eye/i.test(p) && !/lash|brow|lid/i.test(p)).flatMap(([, a, b]) => [...mesh.faces.subarray(3 * a, 3 * b)]),
      ),
    ];
  // the balls of the eyes, and what is in front of them
  const sizes = lids.eyes.map(({ c }) => {
    const far = balls.map((i) => Math.hypot(...c.map((v, k) => mesh.points[3 * i + k] - v))).filter((r) => r < 0.02);
    return far.sort((a, b) => a - b)[far.length >> 1];
  });
  const close = lids.eyes.map(({ c }) =>
    skin.filter((_, k) => {
      const f = 3 * Math.floor(k / 3);
      return [0, 1, 2].some((q) => Math.hypot(...c.map((v, a) => mesh.points[3 * skin[f + q] + a] - v)) < 0.03);
    }),
  );
  // is there no skin in front of the ball of eye e, s radians to the side and a upwards? nod: how the head is turned
  const free = (x, e, s, a, nod = 0) => {
    const way = tilted([Math.sin(s), Math.cos(s) * Math.sin(a), Math.cos(s) * Math.cos(a)], nod),
      from = tilted(lids.eyes[e].c, nod).map((v, k) => v + 0.04 * way[k]),
      hit = rayMeets(
        x,
        close[e],
        hang,
        from,
        way.map((v) => -v),
      );
    return !hit || 0.04 - hit.far < sizes[e];
  };
  // from how many directions, all of them in the opening or close to it, does one see the eyeball?
  const open = (x) =>
    lids.eyes.map((_, e) => {
      let many = 0;
      for (let s = -0.5; s <= 0.501; s += 0.1) for (let a = -0.3; a <= 0.301; a += 0.05) many += free(x, e, s, a);
      return many;
    });
  // where the lower and the upper rim stand in the middle of each eye, in radians above straight ahead
  const rims = (x, nod = 0) =>
    lids.eyes.map((_, e) => {
      // the longest piece that ends on both sides: above the brow a ray meets nothing either
      let [best, from] = [[0, 0], null];
      for (let a = -0.8, was = true; a <= 0.8; a += 0.01) {
        const now = free(x, e, 0, a, nod);
        if (now && !was) from = a;
        if (!now && was && from !== null && a - from > best[1] - best[0]) best = [from, a];
        was = now;
      }
      return best;
    });
  const now = at(0),
    off = now.reduce((most, v, i) => Math.max(most, Math.abs(v - mesh.points[i])), 0),
    [wide, half, shut] = [0, 0.5, 1].map((c) => open(at(c)));
  check(
    off < 5e-5 && joints.length === mesh.joints.length + 12 && lids.mesh.places.length === 3 * joints.length,
    `${name}: open eyes leave the face as it was (${(1000 * off).toFixed(3)} mm)`,
  );
  check(
    wide.every((v) => v > 20) && half.every((v, k) => v < wide[k]) && shut.every((v) => v === 0),
    `${name}: the eyeballs are free in ${wide.join(' and ')} directions, half way in ${half.join(' and ')}, closed in ${shut.join(' and ')}`,
  );
  // eyes that look up and down
  const rest = rims(at(0)),
    way = (down, nod = 0) => rims(at(0, down, nod), nod).map((e, k) => e.map((v, l) => rest[k][l] - v)), // how far the rims have gone down
    [below, above, bowed] = [way(0.35), way(-0.35), way(0.35, 0.6)],
    text = (list) => list[0].map((v) => ((180 / Math.PI) * v).toFixed(0)).join(' and ');
  check(
    below.every(([l, u]) => l > 0.07 && l < 0.17 && u > 0.2 && u < 0.36) && above.every(([l, u]) => l < -0.05 && l > -0.14 && u < -0.14 && u > -0.33),
    `${name}: when the eyes look 20 degrees down, the lower and the upper rim go ${text(below)} degrees along, and ${text(above)} when they look up`,
  );
  check(
    bowed.every((e, k) => e.every((v, l) => Math.abs(v - below[k][l]) < 0.021)) &&
      [-0.35, 0.35].every((down) => open(at(1, down)).every((v) => v === 0)),
    `${name}: a bowed head changes nothing about that, and closed lids cover them wherever they look`,
  );
  // A closed lid is as round as the ball: from its rim up to the crease no skin stands off it. And light falls on it as on the shape it has, not as the bones say
  const closed = at(1),
    off_ = lids.eyes.flatMap((_, e) =>
      [-0.2, 0, 0.2].flatMap((s) =>
        Array.from({ length: 8 }, (_, k) => rest[e][0] + 0.14 * (rest[e][1] - rest[e][0]) + 0.05 * k)
          .filter((a) => a < rest[e][1])
          .map((a) => {
            const way = [Math.sin(s), Math.cos(s) * Math.sin(a), Math.cos(s) * Math.cos(a)],
              hit = rayMeets(closed, close[e], hang, lids.eyes[e].c.map((v, k) => v + 0.04 * way[k]), way.map((v) => -v));
            return 0.04 - hit.far - sizes[e];
          }),
      ),
    );
  check(
    Math.max(...off_) < 0.0035 && Math.min(...off_) > 0,
    `${name}: a closed lid lies on the ball up to the crease, ${(1000 * Math.min(...off_)).toFixed(1)} to ${(1000 * Math.max(...off_)).toFixed(1)} mm over it`,
  );
  const light = leanOf(lids, mesh, hang),
    lean = light.lean(1, [0, 0], mesh.points).slice(), // it writes to the same place every time
    normals = normalMaker(mesh),
    [flat, real] = [normals(mesh.points), normals(closed)],
    turn = whole(joints.length);
  lids.turn(turn, 1);
  const wrong = (more) => {
    const all = [...lids.moving].map((i) => {
      const n = [0, 1, 2].map((a) => flat[3 * i + a] + (more ? lean[3 * (i - light.from) + a] : 0)),
        out = [0, 0, 0];
      for (let b = 0; b < 4; b++)
        for (let r = 0; r < 3; r++) for (let a = 0; a < 3; a++) out[r] += (hang[8 * i + 4 + b] / 65535) * turn[12 * hang[8 * i + b] + 4 * r + a] * n[a];
      return Math.acos(Math.max(-1, Math.min(1, out.reduce((s, v, a) => s + v * real[3 * i + a], 0) / (Math.hypot(...out) || 1))));
    });
    return (180 / Math.PI) * (all.reduce((s, v) => s + v, 0) / all.length);
  };
  check(
    wrong(true) < 2 && light.lean(0, [0, 0], mesh.points).every((v) => v === 0),
    `${name}: light falls on closed lids as on their shape, ${wrong(true).toFixed(1)} degrees off instead of ${wrong(false).toFixed(1)}; on open ones nothing changes`,
  );
  let sum = 0;
  for (let i = 0; i < weights.length; i += 4) sum = Math.max(sum, Math.abs(1 - weights[i] - weights[i + 1] - weights[i + 2] - weights[i + 3]));
  check(
    sum < 1e-4 && before.every((v, k) => v.every((w, i) => w === [mesh.weights, mesh.bones][k][i])),
    `${name}: the weights are still 1 in all, and the mesh that was given is untouched`,
  );
}
test('a face of numbers', face());
for (const name of ['alex', 'sam']) {
  const file = new URL(`../../NeuralCharacterEngine/examples/${name}.glb`, import.meta.url);
  if (!existsSync(file)) {
    console.log(`skip ${name}: NeuralCharacterEngine is not beside this folder`);
    continue;
  }
  const { buffer, byteOffset, length } = readFileSync(file);
  test(name, readCharacter(buffer.slice(byteOffset, byteOffset + length)));
}
const own = face();
check(!lidsOf({ ...own, joints: ['neck', 'eyelid_upper_l'] }), 'a face whose lids have bones of their own is left alone');
check(!lidsOf({ ...own, parts: [['skin', 0, own.faces.length / 3]] }), 'and one without eyes, too');

// ---- when they close ----
const run = (blink, seconds, dt = 1 / 60) => Array.from({ length: Math.round(seconds / dt) }, () => blink.step(dt));
const steps = (list) => list.slice(1).reduce((most, v, i) => Math.max(most, Math.abs(v - list[i])), 0);
const plain = new Blink(() => 0.5);
check(
  run(plain, 20).every((v) => v === 0),
  'eyes stay open and still, if nothing else is asked for',
);
plain.set({ blink: true });
const minute = run(plain, 60),
  times = minute.flatMap((v, i) => (v > 0 && !minute[i - 1] ? [i / 60] : [])),
  longest =
    Math.max(
      ...minute
        .join()
        .split(/(?:^|,)0(?=,|$)/)
        .map((part) => part.split(',').filter((v) => v).length),
    ) / 60;
check(
  times.length > 12 && times.length < 20 && Math.max(...minute) === 1 && longest < 0.32,
  `they blink ${times.length} times in a minute, each time shut for a moment, ${longest.toFixed(2)} s at most`,
);
plain.set({ closed: 1 });
const falls = run(plain, 3),
  sleeps = run(plain, 30);
plain.set({ closed: 0 });
const wakes = run(plain, 1);
check(
  falls.findIndex((v) => v === 1) > 120 && steps(falls) < 0.02 && sleeps.every((v) => v === 1) && wakes[41] < 0.01 && wakes.at(-1) === 0,
  'they fall shut in two seconds, stay so, and open in 0.7 s',
);
plain.set({ closed: 0.4 });
const tired = run(plain, 30);
plain.set({ closed: 0.7, within: 0 });
check(
  Math.min(...tired.slice(200)) > 0.399 && Math.max(...tired.slice(200)) === 1 && Math.abs(plain.step(0) - 0.7) < 1e-9,
  'half closed they still blink, and with `within: 0` they are where they should be at once',
);

// ---- lashes ----
// one that is bent: a tube of three corners, 8 mm long and 0.1 mm thick, that gets finer to its tip
const tube = [],
  sides = [];
for (let r = 0; r < 6; r++)
  for (let k = 0; k < 3; k++) {
    const thin = (0.00005 * (6 - r)) / 6,
      turn = (2 * Math.PI * k) / 3;
    tube.push(thin * Math.cos(turn), 0.0002 * r * r + thin * Math.sin(turn), 0.0016 * r);
    if (r < 5) sides.push(...[0, 1, 3, 1, 4, 3].map((v) => 3 * r + (v < 3 ? (k + v) % 3 : 3 + ((k + v) % 3))));
  }
const lash = lashesOf({ points: Float32Array.from(tube), faces: Uint32Array.from(sides) }, 0, sides.length / 3),
  before = lash.lines.slice(),
  rests = lash.follow(Float32Array.from(tube)),
  lifts = lash.follow(Float32Array.from(tube, (v, i) => v + (i % 3 === 1 ? 0.01 : 0))),
  off = Math.max(...lash.lines.map((v, i) => Math.abs(v - before[i] - (i % 6 === 1 ? 0.01 : 0)))),
  ends = [2, 12 * 6 + 2].map((i) => before[i]);
check(
  lash.count === 14 && Math.abs(Math.abs(ends[0] - ends[1]) - 0.008) < 1e-6 && !rests && lifts && off < 1e-6,
  'a lash is a line from root to tip; it is worked out anew only when the face there has moved, and then moves along',
);
// ten of them in a row, 0.6 mm apart, made uneven
const row = Array.from({ length: 10 }, (_, k) => tube.map((v, i) => v + (i % 3 ? 0 : 0.0006 * k))).flat(),
  all = Array.from({ length: 10 }, (_, k) => sides.map((v) => v + 18 * k)).flat(),
  made = (move) => lashesOf({ points: Float32Array.from(row, (v, i) => v + (i % 3 === 1 ? move : 0)), faces: Uint32Array.from(all) }, 0, all.length / 3, true),
  uneven = made(0),
  tall = Array.from({ length: uneven.lashes }, (_, l) => Math.abs(uneven.lines[12 * (7 * l + 6) + 2] - uneven.lines[12 * 7 * l + 2])),
  roots = Array.from({ length: uneven.lashes }, (_, l) => uneven.lines[12 * 7 * l]),
  same = made(0).lines.every((v, i) => v === uneven.lines[i]);
uneven.follow(Float32Array.from(row, (v, i) => v + (i % 3 === 1 ? 0.01 : 0)));
check(
  uneven.lashes === 20 &&
    same &&
    Math.max(...tall) < 0.0081 &&
    Math.min(...tall) > 0.0026 &&
    new Set(tall.map((v) => Math.round(v * 1e5))).size > 12 &&
    roots.every((v) => v > -1e-6 && v < 0.0054 + 1e-6) &&
    made(0.01).lines.every((v, i) => Math.abs(v - uneven.lines[i]) < 1e-5),
  'made uneven there are twice as many, none longer than those of the file, all of other lengths, the same every time, and they go along with the lid',
);
process.exit(ok ? 0 : 1);
