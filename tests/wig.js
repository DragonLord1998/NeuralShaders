// A round head with long hair, made from numbers, to test hair that moves. The head is a ball of `round` metres around 0.
// Hair leaves a gap from -12 to 67 degrees, plus `turn` (radians), to the left of +z.
import { ball } from '../demo/shapes.js';

export function wig({ round = 0.09, guides = 80, guidePoints = 16, count = 3000, points = 24, long = 0.25, turn = 0 } = {}) {
  let s = 11;
  const chance = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  // From a place on the upper half (a: around, b: down from the top) over the ball, then straight down.
  const strand = (a, b, whole, many, off) =>
    Array.from({ length: many }, (_, k) => {
      const gone = (whole * k) / (many - 1),
        r = round + off * Math.min(1, gone / 0.02),
        turn = Math.min(b + gone / r, Math.PI / 2),
        down = Math.max(0, gone - (Math.PI / 2 - b) * r);
      return [r * Math.sin(turn) * Math.sin(a), r * Math.cos(turn) - down, r * Math.sin(turn) * Math.cos(a)];
    }).flat();
  const place = () => [turn + 0.7 + (chance() * 2 - 0.45) * Math.PI * 0.78 + Math.PI / 2, Math.acos(1 - 0.85 * chance())];
  const roots = Array.from({ length: guides }, place),
    led = Array.from({ length: count }, place);
  const lines = roots.map(([a, b]) => strand(a, b, long, guidePoints, 0.006));
  const ledBy = new Uint16Array(3 * count),
    share = new Float32Array(3 * count);
  const at = led.flatMap(([a, b], i) => {
    const line = strand(a, b, long * (0.9 + 0.2 * chance()), points, 0.004 + 0.01 * chance());
    const near = lines.map((g, k) => [Math.hypot(g[0] - line[0], g[1] - line[1], g[2] - line[2]) + 1e-4, k]).sort((p, q) => p[0] - q[0]);
    const all = near.slice(0, 3).reduce((sum, n) => sum + 1 / n[0], 0);
    for (let j = 0; j < 3; j++) {
      ledBy[3 * i + j] = near[j][1];
      share[3 * i + j] = 1 / near[j][0] / all;
    }
    return line;
  });
  const hair = {
    count,
    points,
    at: Float32Array.from(at),
    guides: Float32Array.from(lines.flat()),
    guidePoints,
    ledBy,
    share,
    stiffness: 0.3,
    bone: 0,
    middle: [0, 0, 0],
  };
  return { ...ball(round), hair };
}
