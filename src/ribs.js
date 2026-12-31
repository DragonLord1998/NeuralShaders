// The ribs of knitted fabric: columns of stitches that run up a jumper and down its sleeves. A body, a sleeve and a leg are each a tube with a straight line in its
// middle, and as many ribs stand round it at one end as at the other. So they are narrow at the waist and wide over the chest, as in real knitting.
//
// Each point gets a direction on a circle, once around for ROUND ribs, so that the shader knows between any two points how many ribs lie there. They belong to the
// fabric as it was cut: where it is stretched, they stand apart.
export const ROUND = 8;
const SLEEVE = 0.27; // metres from the middle: whatever reaches further, and not lower than ARM below the top of the garment, is a sleeve
const ARM = 0.55;
const SHOULDER = 0.19; // where it begins
const LEG = 0.1; // so far does a garment reach below where its middle ends, at least, if it has legs
const SLICES = 72; // directions round a tube

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => a.map((v) => v / (Math.hypot(...a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// the straight line through points along one of the axes: [a point on it, its direction]
function lineOf(points, along) {
  const n = points.length,
    mean = [0, 1, 2].map((q) => points.reduce((s, p) => s + p[q], 0) / n);
  let own = 1e-9;
  const way = [0, 0, 0];
  for (const p of points) {
    const far = p[along] - mean[along];
    own += far * far;
    for (let q = 0; q < 3; q++) way[q] += far * (p[q] - mean[q]);
  }
  return [mean, unit(way.map((v, q) => (q === along ? 1 : v / own)))];
}

// points: x y z of each; faces; from, to: the triangles of this part; wide: metres from rib to rib -> writes two numbers for each of its points
export function ribs({ points, faces }, from, to, wide, out) {
  const own = [...new Set(faces.subarray(3 * from, 3 * to))],
    x = own.map((i) => [...points.subarray(3 * i, 3 * i + 3)]);
  let [top, low, middle, far] = [-9, 9, 9, 0];
  for (const [a, b] of x) {
    top = Math.max(top, b);
    low = Math.min(low, b);
    if (Math.abs(a) < 0.02) middle = Math.min(middle, b);
  }
  for (const [a, b] of x) if (b > top - ARM) far = Math.max(far, Math.abs(a));
  const legs = middle - low > LEG,
    sleeves = far > SLEEVE,
    side = (a) => (a > 0 ? 1 : 0);
  // the body, two sleeves, two legs
  const tubes = [[], [], [], [], []];
  x.forEach(([a, b], o) => tubes[sleeves && Math.abs(a) > SHOULDER && b > top - ARM ? 1 + side(a) : legs && b < middle ? 3 + side(a) : 0].push(o));
  for (const [t, mine] of tubes.entries()) {
    if (!mine.length) continue;
    const list = mine.map((o) => x[o]),
      [at, axis] = t ? lineOf(list, t < 3 ? 0 : 1) : [lineOf(list, 1)[0], [0, 1, 0]];
    if (!t) at[0] = 0;
    // round the line: from which side, and how far away the fabric is there
    const beside = unit(cross(axis, [0, 0, 1])),
      ahead = cross(beside, axis),
      turned = [],
      wideAt = new Float64Array(SLICES),
      many = new Float64Array(SLICES);
    for (const p of list) {
      const d = p.map((v, q) => v - at[q]),
        [u, v] = [dot(d, ahead), dot(d, beside)],
        turn = (Math.atan2(v, u) / (2 * Math.PI) + 1) % 1,
        k = Math.floor(turn * SLICES) % SLICES;
      turned.push(turn);
      wideAt[k] += Math.hypot(u, v);
      many[k]++;
    }
    // how long the way is from slice to slice: then the ribs lie equally far apart at the front and at the sides of a flat tube
    const mean = wideAt.reduce((s, v) => s + v, 0) / list.length,
      far = Array.from(wideAt, (v, k) => {
        let [sum, count] = [0, 0];
        for (let q = -3; q <= 3; q++) (sum += wideAt[(k + q + SLICES) % SLICES]), (count += many[(k + q + SLICES) % SLICES]);
        return count ? sum / count : mean;
      }),
      way = [0];
    for (let k = 0; k < SLICES; k++) {
      const [a, b] = [far[k], far[(k + 1) % SLICES]];
      way.push(way[k] + Math.sqrt(a * a + b * b - 2 * a * b * Math.cos((2 * Math.PI) / SLICES)));
    }
    const circles = Math.max(1, Math.round(way[SLICES] / (ROUND * wide)));
    mine.forEach((o, h) => {
      const k = Math.min(SLICES - 1, Math.floor(turned[h] * SLICES)),
        s = (way[k] + (turned[h] * SLICES - k) * (way[k + 1] - way[k])) / way[SLICES];
      out[2 * own[o]] = Math.cos(2 * Math.PI * circles * s);
      out[2 * own[o] + 1] = Math.sin(2 * Math.PI * circles * s);
    });
  }
}
