// Where a garment is sewn: for every point of the fabric how far it is from the nearest seam and from the nearest edge, and how far along them. The shader draws the
// creases, the thread and the turned edges from that, so they stay sharp however coarse the fabric is.
//
// Lines lie on the fabric as it was cut: [kind, x, y, z, x, y, z, ...] in tenths of a millimetre; kind 0: a seam, 1: only thread.
const REACH = 0.026; // metres from a line that are of interest
const FAR = 1; // what stands for "nowhere near": its jump to the next point is so steep that the shader leaves it out
const SMALL = 0.14; // the edge of something as small as a belt loop is no hem
const SHUT = 0.0025; // edges that lie so close to another one are the two sides of a zip or a row of buttons

// how each fabric is sewn, millimetres: how deep an edge is turned in, how far apart two rows of thread are there (0: one row), how thick the edge is, length of a
// stitch, width of the thread, and how far from a seam the rows of thread run: 0 means none. Judged by eye from clothes, not measured
const SEWN = {
  denim: [15, 0, 2.8, 3.4, 1.0, 1.8, 7.6],
  canvas: [14, 0, 2.4, 3.2, 0.9, 1.8, 7.4],
  leather: [8, 0, 2.2, 3.6, 0.8, 3, 0],
  cotton: [11, 0, 1.4, 2.4, 0.5, 4, 0],
  linen: [13, 0, 1.5, 2.6, 0.5, 4, 0],
  flannel: [13, 0, 1.8, 2.6, 0.5, 4, 0],
  nylon: [12, 0, 1.2, 2.6, 0.5, 3, 0],
  jersey: [18, 5, 1.5, 2.8, 0.5, 0, 0],
  fleece: [20, 6, 2.8, 3, 0.6, 0, 0],
  neoprene: [12, 5, 2.4, 3, 0.6, 3, 0],
  wool: [0, 0, 2.2, 0, 0, 0, 0],
  felt: [8, 0, 2.6, 3, 0.6, 0, 0],
  velvet: [0, 0, 1.8, 0, 0, 0, 0],
  silk: [5, 0, 0.9, 2, 0.35, 0, 0],
  satin: [5, 0, 0.9, 2, 0.35, 0, 0],
  rib: [0, 0, 2.4, 0, 0, 0, 0],
  knit: [0, 0, 3.2, 0, 0, 0, 0],
};
export const howSewn = (fabric) => (SEWN[fabric] || SEWN.cotton).map((v) => v / 1000);

// every edge of these triangles that has a triangle on one side only, in rows: [[point, point, ...], ...]; a ring ends with its first point
export function bordersOf(faces, from, to) {
  const n = 2 ** 26,
    sides = new Set();
  for (let k = 3 * from; k < 3 * to; k += 3) for (let q = 0; q < 3; q++) sides.add(faces[k + q] * n + faces[k + ((q + 1) % 3)]);
  const next = new Map(),
    ends = new Set();
  for (const s of sides) {
    const a = Math.floor(s / n),
      b = s % n;
    if (!sides.has(b * n + a)) next.set(a, b), ends.add(b);
  }
  const rows = [],
    follow = (a) => {
      const row = [a];
      while (next.has(a)) {
        const b = next.get(a);
        next.delete(a);
        row.push((a = b));
      }
      rows.push(row);
    };
  for (const a of [...next.keys()]) if (!ends.has(a)) follow(a);
  for (const a of [...next.keys()]) if (next.has(a)) follow(a);
  return rows;
}

// the nearest of many short pieces of lines
class Near {
  constructor() {
    Object.assign(this, { boxes: new Map(), pieces: [] });
  }
  key = (x, y, z) => (x + 512) * 2 ** 20 + (y + 512) * 1024 + z + 512;
  // line: [x, y, z, ...], metres
  add(line, mark) {
    let along = 0;
    const last = line.length - 6;
    for (let k = 0; k <= last; k += 3) {
      const p = line.slice(k, k + 6),
        long = Math.hypot(p[3] - p[0], p[4] - p[1], p[5] - p[2]);
      if (!long) continue;
      const i = this.pieces.push({ p, long, along, mark, first: k === 0, last: k === last }) - 1,
        box = this.key(...[0, 1, 2].map((q) => Math.floor((p[q] + p[q + 3]) / 2 / REACH)));
      if (this.boxes.has(box)) this.boxes.get(box).push(i);
      else this.boxes.set(box, [i]);
      along += long;
    }
  }
  // -> [how far, which piece, how much of it, whether it is beyond an open end]
  to(x, y, z) {
    let best = REACH,
      got = null;
    const [u, v, w] = [Math.floor(x / REACH), Math.floor(y / REACH), Math.floor(z / REACH)];
    for (let q = 0; q < 27; q++)
      for (const i of this.boxes.get(this.key(u + (q % 3) - 1, v + (((q / 3) | 0) % 3) - 1, w + ((q / 9) | 0) - 1)) || []) {
        const s = this.pieces[i],
          p = s.p,
          [a, b, c] = [p[3] - p[0], p[4] - p[1], p[5] - p[2]],
          t = ((x - p[0]) * a + (y - p[1]) * b + (z - p[2]) * c) / (s.long * s.long),
          m = Math.min(1, Math.max(0, t)),
          far = Math.hypot(x - p[0] - m * a, y - p[1] - m * b, z - p[2] - m * c);
        if (far < best) {
          best = far;
          got = [far, s, m, (s.first && t * s.long < -0.002) || (s.last && (t - 1) * s.long > 0.002)];
        }
      }
    return got;
  }
}

// mesh: { points, normals, faces }; from, to: the triangles of one garment; lines: its seams -> writes six numbers for each of its points into `out`: how far from the
// seam, with a sign for the side, how far along it, 1 for a seam and 0 for thread alone; how far from the edge, how far along that, 1 for a zip or a row of buttons.
// Gives the edges: four points for each piece of them, the one before, its two ends, and the one after
export function seams({ points, normals, faces }, from, to, lines, out) {
  const sewn = new Near(),
    edge = new Near(),
    rim = [],
    spot = (i) => [points[3 * i], points[3 * i + 1], points[3 * i + 2]],
    far = (a, b) => Math.hypot(points[3 * a] - points[3 * b], points[3 * a + 1] - points[3 * b + 1], points[3 * a + 2] - points[3 * b + 2]),
    rows = bordersOf(faces, from, to).filter((row) => row.reduce((sum, i, k) => sum + (k && far(i, row[k - 1])), 0) > SMALL);
  for (const [kind, ...line] of lines) sewn.add(line.map((v) => v / 1e4), kind === 0 ? 1 : 0);
  const spots = new Map(),
    cell = (p) => p.map((v) => Math.round(v / SHUT)).join();
  rows.forEach((row) => row.forEach((i) => spots.set(cell(spot(i)), (spots.get(cell(spot(i))) || new Set()).add(i))));
  for (const row of rows) {
    const ring = row.length > 3 && row[0] === row.at(-1),
      shut = row.map((i) => [...spots.get(cell(spot(i)))].some((j) => j !== i && !row.slice(Math.max(0, row.indexOf(i) - 2), row.indexOf(i) + 3).includes(j)));
    // pieces that are a zip and pieces that are not, each a line of its own
    for (let a = 0; a < row.length - 1; ) {
      let b = a + 1;
      const zip = shut[a] && shut[b];
      while (b < row.length - 1 && (shut[b] && shut[b + 1]) === zip) b++;
      edge.add(row.slice(a, b + 1).flatMap(spot), zip ? 1 : 0);
      a = b;
    }
    for (let k = 0; k < row.length - 1; k++) {
      const before = k ? row[k - 1] : ring ? row.at(-2) : row[0],
        after = k < row.length - 2 ? row[k + 2] : ring ? row[1] : row.at(-1);
      rim.push(before, row[k], row[k + 1], after);
    }
  }
  const done = new Uint8Array(points.length / 3);
  for (let k = 3 * from; k < 3 * to; k++) {
    const i = faces[k];
    if (done[i]) continue;
    done[i] = 1;
    const p = spot(i),
      near = sewn.to(...p),
      rand = edge.to(...p);
    if (near && !near[3]) {
      const [far, { p: s, long, along, mark }, t] = near,
        [a, b, c] = [s[3] - s[0], s[4] - s[1], s[5] - s[2]],
        [x, y, z] = [0, 1, 2].map((q) => p[q] - s[q]),
        [u, v, w] = normals.subarray(3 * i, 3 * i + 3),
        side = (b * w - c * v) * x + (c * u - a * w) * y + (a * v - b * u) * z;
      out.set([side < 0 ? -far : far, along + t * long, mark], 6 * i);
    } else out.set([FAR, 0, 0], 6 * i);
    if (rand) out.set([rand[0], rand[1].along + rand[2] * rand[1].long, rand[1].mark], 6 * i + 3);
    else out.set([FAR, 0, 0], 6 * i + 3);
  }
  return rim;
}
