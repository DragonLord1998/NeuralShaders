// Simple shapes for the demo, made from numbers: each is a mesh as createCharacter wants it. Metres.

// A closed or open sheet of points: f(u, v) gives [x, y, z, marks...] for u and v from 0 to 1.
function sheet(across, along, f, { round = false } = {}) {
  const points = [],
    marks = [],
    faces = [];
  for (let j = 0; j <= along; j++)
    for (let i = 0; i <= across; i++) {
      const [x, y, z, lip = 0, nail = 0, up = 0] = f(round && i === across ? 0 : i / across, j / along);
      points.push(x, y, z);
      marks.push(lip, nail, up, 0);
    }
  const w = across + 1;
  for (let j = 0; j < along; j++)
    for (let i = 0; i < across; i++) {
      const a = j * w + i,
        b = a + 1,
        c = a + w,
        d = c + 1;
      faces.push(a, b, d, a, d, c);
    }
  if (round) {
    // closed shapes face outwards
    let volume = 0;
    for (let f = 0; f < faces.length; f += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => points.slice(3 * faces[f + k], 3 * faces[f + k] + 3));
      volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    if (volume < 0) for (let f = 0; f < faces.length; f += 3) [faces[f + 1], faces[f + 2]] = [faces[f + 2], faces[f + 1]];
  }
  return { points: new Float32Array(points), marks: new Float32Array(marks), faces: new Uint32Array(faces) };
}
const same = (mesh, name) => ({ ...mesh, parts: [[name, 0, mesh.faces.length / 3]] });
const alike = (n, curve, thick, open = 1) => {
  const s = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) s.set([curve, thick, open, 0], 4 * i);
  return s;
};
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function ball(radius = 0.045, name = 'skin', [x, y, z] = [0, 0, 0], detail = 96) {
  const m = sheet(
    2 * detail,
    detail,
    (u, v) => {
      const t = Math.PI * v,
        p = 2 * Math.PI * u;
      return [x + radius * Math.sin(t) * Math.sin(p), y - radius * Math.cos(t), z + radius * Math.sin(t) * Math.cos(p)];
    },
    { round: true },
  );
  return same({ ...m, shape: alike(m.points.length / 3, 1 / radius, Math.min(0.1, 2 * radius)) }, name);
}

// An ear stand-in: a thin oval bowl, 2.4 mm in the middle, with a thicker, rolled edge.
export function ear() {
  const long = 0.036,
    thick = 0.0024,
    edge = 0.0036;
  // the outline of a cut through the bowl: outside from the middle to the edge, round it, and back inside
  const cut = (v) => {
    const at = (s) => [long * s, 0.013 * s * s - 0.004 * smooth(0.7, 1, s)];
    if (v < 0.42) {
      const s = v / 0.42,
        [r, z] = at(s);
      return [r, z - (thick / 2) * (1 - s) - edge * smooth(0.55, 1, s) - (thick / 2) * s * (1 - smooth(0.55, 1, s))];
    }
    if (v > 0.58) {
      const s = (1 - v) / 0.42,
        [r, z] = at(s);
      return [r, z + (thick / 2) * (1 - s) + edge * smooth(0.55, 1, s) + (thick / 2) * s * (1 - smooth(0.55, 1, s))];
    }
    const a = ((v - 0.42) / 0.16) * Math.PI,
      [r, z] = at(1);
    return [r + edge * 1.1 * Math.sin(a), z - edge * Math.cos(a)];
  };
  return same(
    sheet(
      120,
      150,
      (u, v) => {
        const [r, z] = cut(v),
          p = 2 * Math.PI * u;
        return [0.62 * r * Math.sin(p), r * Math.cos(p) * (1 + 0.12 * Math.cos(p)), z - 0.004];
      },
      { round: true },
    ),
    'skin',
  );
}

// The end of a finger that points up, its nail towards +z.
export function finger() {
  const long = 0.05,
    wide = 0.0085;
  return same(
    sheet(
      144,
      200,
      (u, v) => {
        const p = 2 * Math.PI * (u - 0.5),
          s = v * (long + wide * 1.35); // metres along it
        const end = Math.max(0, (s - long) / (wide * 1.35)),
          r = wide * Math.sqrt(Math.max(0, 1 - end * end)) * (1 + 0.09 * Math.exp(-(((s - 0.022) / 0.007) ** 2)) - 0.06 * smooth(0.02, 0.035, s));
        const y = s - 0.03;
        let x = r * Math.sin(p),
          z = r * Math.cos(p) * (Math.cos(p) > 0 ? 0.86 : 1.0);
        // the nail: a plate on the front, flat along the finger and round across it, with a round root and a round edge
        const up = (s - 0.0405) / 0.0185,
          half = 0.0063,
          t = x / half,
          root = 0.0405 + 0.0022 * t * t,
          tip = 0.0592 - 0.0026 * t ** 4,
          front = Math.cos(p) > 0 ? 1 : 0;
        const on =
          front * smooth(half + 0.0002, half - 0.0003, Math.abs(x)) * smooth(root - 0.0002, root + 0.0003, s) * smooth(tip + 0.0002, tip - 0.0002, s);
        const fold = front * smooth(0.041, 0.045, s) * smooth(0.058, 0.054, s) * Math.exp(-(((Math.abs(x) - half - 0.0007) / 0.0007) ** 2));
        z += on * (0.0003 + 0.0013 * Math.max(0, up - 0.6)) + fold * 0.0005;
        const bend = 0.9 * y * y;
        return [x, y, z - bend, 0, on, Math.max(0, Math.min(1, (s - root) / (tip - root)))];
      },
      { round: true },
    ),
    'skin',
  );
}

// A mouth on a rounded piece of face.
export function mouth() {
  const m = sheet(220, 180, (u, v) => {
    const x = (u - 0.5) * 0.1,
      y = (v - 0.5) * 0.08,
      t = Math.max(-1, Math.min(1, x / 0.0255)),
      left = Math.max(0, 1 - t * t);
    const line = 0.0011 * Math.cos(t * 5) * left - 0.0014 * t * t,
      upper = 0.0085 * left ** 0.75 * (1 - 0.2 * Math.exp(-((t / 0.13) ** 2))) + 1e-5,
      lower = 0.0108 * left ** 0.62 + 1e-5;
    const d = y - line,
      up = d > 0 ? d / upper : -d / lower,
      inside = Math.abs(x) < 0.0255 ? 1 : 0;
    const swell = up < 1.6 ? Math.sin(Math.PI * Math.min(1, (up / 1.6) ** 0.62)) : 0;
    let z = -5.5 * x * x - 3.2 * y * y;
    z += inside * swell * (d > 0 ? 0.0046 : 0.0058) * left ** 0.5;
    z -= inside * 0.0032 * Math.exp(-((d / 0.0009) ** 2)) * smooth(0, 0.12, left);
    z += d > 0 ? -0.0011 * Math.exp(-((x / 0.0042) ** 2)) * smooth(1.1, 2.2, up) : -0.0022 * Math.exp(-(((up - 1.75) / 0.45) ** 2)) * left; // the groove under the nose, and the one under the lip
    return [x, y, z, inside * smooth(1.06, 0.96, up) * smooth(0.0, 0.05, left)];
  });
  return same(m, 'skin');
}

// A character's mesh stays as it is; this one only finds what lies under a finger that points at it.
export function meet(mesh, from, way) {
  const { points: x, faces } = mesh;
  let best = Infinity;
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * faces[f + k]);
    const e = [0, 1, 2].map((k) => x[b + k] - x[a + k]),
      g = [0, 1, 2].map((k) => x[c + k] - x[a + k]);
    const p = [way[1] * g[2] - way[2] * g[1], way[2] * g[0] - way[0] * g[2], way[0] * g[1] - way[1] * g[0]],
      det = e[0] * p[0] + e[1] * p[1] + e[2] * p[2];
    if (det < 1e-13) continue;
    const t = [0, 1, 2].map((k) => from[k] - x[a + k]),
      u = (t[0] * p[0] + t[1] * p[1] + t[2] * p[2]) / det;
    if (u < 0 || u > 1) continue;
    const q = [t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]],
      v = (way[0] * q[0] + way[1] * q[1] + way[2] * q[2]) / det;
    if (v < 0 || u + v > 1) continue;
    const d = (g[0] * q[0] + g[1] * q[1] + g[2] * q[2]) / det;
    if (d > 0 && d < best) best = d;
  }
  return best < Infinity ? from.map((o, k) => o + best * way[k]) : null;
}
