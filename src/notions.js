// Thread, buttons and teeth, each once: { vertices: place, normal, how light, 7 numbers each; faces }. x runs along it, z away from the cloth.

// turned on a lathe: [how far out, how high] from the middle outwards
function lathe(line, round = 20) {
  const vertices = [],
    faces = [];
  for (let i = 0; i <= round; i++) {
    const a = (2 * Math.PI * i) / round;
    line.forEach(([r, z], k) => {
      const [p, q] = [line[Math.max(0, k - 1)], line[Math.min(line.length - 1, k + 1)]],
        [nr, nz] = [p[1] - q[1], q[0] - p[0]],
        l = Math.hypot(nr, nz) || 1;
      vertices.push(r * Math.cos(a), r * Math.sin(a), z, (nr / l) * Math.cos(a), (nr / l) * Math.sin(a), nz / l, 1);
      if (i < round && k < line.length - 1) {
        const o = i * line.length + k;
        faces.push(o, o + line.length, o + 1, o + 1, o + line.length, o + line.length + 1);
      }
    });
  }
  return { vertices, faces };
}
function box(x, y, z, at = [0, 0, 0]) {
  const vertices = [],
    faces = [];
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1]) {
      const o = vertices.length / 7;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0],
          n = [0, 0, 0];
        p[a] = s;
        n[a] = s;
        p[(a + 1) % 3] = u;
        p[(a + 2) % 3] = v;
        vertices.push((p[0] * x) / 2 + at[0], (p[1] * y) / 2 + at[1], (p[2] * z) / 2 + at[2], ...n, 1);
      }
      faces.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  return { vertices, faces };
}
// a stitch dips into the cloth at both ends
function stitch() {
  const vertices = [],
    faces = [],
    along = [-0.5, -0.2, 0.2, 0.5],
    round = 4;
  along.forEach((x, i) => {
    const e = (2 * Math.abs(x)) ** 3;
    for (let k = 0; k < round; k++) {
      const a = (Math.PI * k) / (round - 1);
      vertices.push(x, Math.cos(a) * (1 - 0.35 * e), Math.sin(a) * (1 - 0.35 * e) - 0.9 * e, 1.2 * Math.sign(x) * e, Math.cos(a), Math.sin(a), 1);
      if (i < along.length - 1 && k < round - 1) {
        const o = i * round + k;
        faces.push(o, o + round, o + 1, o + 1, o + round, o + round + 1);
      }
    }
  });
  return { vertices, faces };
}
function button() {
  const { vertices, faces } = lathe([[0.01, 0.15], [0.45, 0.16], [0.6, 0.21], [0.75, 0.26], [0.88, 0.25], [0.97, 0.17], [1, 0.06], [0.97, -0.05]], 24);
  // four holes
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) * Math.PI) / 2,
      o = vertices.length / 7;
    for (let k = 0; k < 8; k++) vertices.push(0.24 * Math.cos(a) + 0.09 * Math.cos((k * Math.PI) / 4), 0.24 * Math.sin(a) + 0.09 * Math.sin((k * Math.PI) / 4), 0.17, 0, 0, 1, 0.08);
    for (let k = 1; k < 7; k++) faces.push(o, o + k, o + k + 1);
  }
  return { vertices, faces };
}
export const SHAPES = {
  stitch,
  button,
  horn: button,
  shank: () => lathe([[0.01, 0.3], [0.14, 0.29], [0.28, 0.24], [0.35, 0.18], [0.55, 0.2], [0.66, 0.17], [0.8, 0.19], [0.84, 0.25], [0.93, 0.24], [1, 0.17], [1.03, 0.05], [1, -0.05]]),
  rivet: () => lathe([[0.01, 0.32], [0.25, 0.3], [0.5, 0.24], [0.62, 0.16], [0.9, 0.17], [1.02, 0.08], [1, -0.1]], 12),
  crystal: () => lathe([[0.01, 0.62], [0.55, 0.6], [1, 0.2], [0.9, 0]], 8),
  tooth: () => box(1.15, 3.3, 1.5),
  pull: () => box(18, 3.2, 1.2, [-10, 0, 1.2]),
};
