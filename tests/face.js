// A face made from numbers, to test eyelids: a ball with an almond shaped hole in front of each eye. Bones: 0 neck, 1 head, 2 and 3 the eyes.
import { ball } from '../demo/shapes.js';

const EYES = 0.031, // metres from the middle to each eye
  BALL = 0.012,
  WIDE = 0.95, // radians to each side that an eye is open,
  HIGH = 0.38; // and up and down in its middle

export function face() {
  const points = [],
    faces = [],
    parts = [];
  const add = (x, list, name) => {
    const first = points.length / 3,
      from = faces.length / 3;
    points.push(...x);
    for (const i of list) faces.push(i + first);
    parts.push([name, from, faces.length / 3]);
  };
  // the skin: for each eye a cap round its middle, 0.8 mm in front of the ball, which goes over into a flatter face further out
  const [U, V] = [48, 48],
    x = [],
    list = [];
  for (const side of [1, -1]) {
    const first = x.length / 3;
    for (let j = 0; j <= V; j++)
      for (let i = 0; i <= U; i++) {
        const s = (i / U - 0.5) * 2.6,
          a = (j / V - 0.5) * 2.8,
          r = BALL + 0.0008 + 0.02 * Math.max(0, Math.hypot(s, a) - 1.2) ** 2;
        x.push(side * EYES + r * Math.sin(s), r * Math.cos(s) * Math.sin(a), r * Math.cos(s) * Math.cos(a));
      }
    const open = (k) => {
      const s = ((k % (U + 1)) / U - 0.5) * 2.6,
        a = (Math.floor(k / (U + 1)) / V - 0.5) * 2.8;
      return Math.abs(s) < WIDE && Math.abs(a) < HIGH * (1 - (s / WIDE) ** 2);
    };
    for (let j = 0; j < V; j++)
      for (let i = 0; i < U; i++) {
        const k = i + (U + 1) * j;
        for (const t of [
          [k, k + 1, k + U + 2],
          [k, k + U + 2, k + U + 1],
        ])
          if (!t.some(open)) list.push(...t.map((v) => v + first));
      }
  }
  add(x, list, 'skin');
  for (const side of [1, -1]) {
    const one = ball(BALL, 'eyes', [side * EYES, 0, 0], 24);
    add(one.points, one.faces, 'eyes');
  }
  const n = points.length / 3,
    first = x.length / 3, // of the eyes
    boneOf = (i) => (i < first ? 1 : points[3 * i] > 0 ? 2 : 3);
  return {
    points: Float32Array.from(points),
    faces: Uint32Array.from(faces),
    parts: [parts[0], ['eyes', parts[1][1], parts[2][2]]],
    colours: {},
    joints: ['neck', 'head', 'eye_l', 'eye_r'],
    places: Float32Array.of(0, -0.1, 0, 0, -0.02, -0.02, EYES, 0, 0, -EYES, 0, 0),
    up: [-1, 0, 1, 1],
    bones: Uint16Array.from({ length: 4 * n }, (_, i) => (i % 4 ? 0 : boneOf(i / 4))),
    weights: Float32Array.from({ length: 4 * n }, (_, i) => (i % 4 ? 0 : 1)),
    extras: { neural_character: { version: 1, roles: { head: 'head', neck: 'neck' } } },
  };
}
