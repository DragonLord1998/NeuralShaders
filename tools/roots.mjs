// Works out where each hair of a character should grow, see src/roots.js: in the file some 14,000 strands spring from 900 spots, and the hairline is painted.
//
//   node tools/roots.mjs           for Alex: shapes/alex.roots. Needs NeuralCharacterEngine beside this folder, and playwright, whose browser unpacks the picture
//   node tools/roots.mjs --check   does shapes/alex.roots belong to alex.glb? It changes nothing
//
// The scalp is where the picture of the skin in the file is painted dark. Every spot gets the part of it that lies nearest to it, on its own side of the parting, and
// its strands are spread over that: who hangs further to one side is rooted further to that side, so that they do not cross. Short fine hairs grow along the painted
// edge, shorter the further out (some 5 to 60 mm), and others of every length everywhere, as hair that fell out grows again.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readCharacter } from '../src/glb.js';
import { dice, groom } from '../src/groom.js';
import { lifted, rooted, rootsFile, rootsIn } from '../src/roots.js';

const here = path.resolve(import.meta.dirname, '..'),
  glb = path.join(here, '../NeuralCharacterEngine/examples/alex.glb'),
  to = path.join(here, 'shapes/alex.roots'),
  TIMES = 3, // strands for each one of the file
  PHONE = 2, // and on phones: fine hairs go along with one that is there too
  GAP = 0.0003, // metres on each side of the parting without hair
  EDGE = 3200, // fine hairs along the edge
  YOUNG = 900; // and everywhere else
const smooth = (from, to, v) => {
    const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
    return t * t * (3 - 2 * t);
  },
  off = (a, b) => a.map((v, i) => v - b[i]),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// What lies near a place: boxes of 8 mm.
class Near {
  constructor(places, at = (p) => p) {
    Object.assign(this, { boxes: new Map(), at, places });
    for (const p of places) this.add(p);
  }
  key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + k + 512;
  add(p) {
    const k = this.key(...this.at(p).map((v) => Math.floor(v / 0.008)));
    this.boxes.has(k) ? this.boxes.get(k).push(p) : this.boxes.set(k, [p]);
  }
  move(p, to) {
    const all = this.boxes.get(this.key(...this.at(p).map((v) => Math.floor(v / 0.008))));
    all.splice(all.indexOf(p), 1);
    p.at = to;
    this.add(p);
  }
  each(p, wide, f) {
    const n = Math.ceil(wide / 0.008),
      [i, j, k] = p.map((v) => Math.floor(v / 0.008));
    for (let a = -n; a <= n; a++)
      for (let b = -n; b <= n; b++)
        for (let c = -n; c <= n; c++)
          for (const q of this.boxes.get(this.key(i + a, j + b, k + c)) || []) {
            const d = apart(this.at(q), p);
            if (d < wide) f(q, d);
          }
  }
}

if (!existsSync(glb)) {
  console.log('left out: NeuralCharacterEngine is not beside this folder');
  process.exit(process.argv[2] === '--check' ? 0 : 1);
}
const { buffer, byteOffset, length } = readFileSync(glb),
  file = buffer.slice(byteOffset, byteOffset + length),
  mesh = readCharacter(file);
if (process.argv[2] === '--check') {
  const fits = existsSync(to) && rootsIn(readFileSync(to), file);
  console.log(`${fits ? 'ok  ' : 'FAIL'} shapes/alex.roots belongs to alex.glb${fits ? '' : ': run npm run roots'}`);
  process.exit(fits ? 0 : 1);
}

const ink = await inkOf(mesh.pictures.skin),
  chance = dice(11),
  { points: P, faces, uv } = mesh,
  { count: N, points: K, at: F } = mesh.hair,
  rootOf = (at, s) => [at[3 * s * K], at[3 * s * K + 1], at[3 * s * K + 2]],
  way = (at, s, k) => [0, 1, 2].map((a) => at[3 * (s * K + k) + a] - at[3 * s * K + a]);

// ---- the spots that hair springs from, and the parting ----
const spots = new Map();
for (let s = 0; s < N; s++) {
  const at = rootOf(F, s),
    key = at.map((v) => Math.round(v * 20000)).join();
  if (!spots.has(key)) spots.set(key, { at, all: [] });
  spots.get(key).all.push(s);
}
const middle = [0, 1, 2].map((a) => Array.from({ length: N }, (_, s) => F[3 * s * K + a] / N).reduce((x, y) => x + y)),
  top = Math.max(...[...spots.values()].map((t) => t.at[1]));
middle[1] = top - 0.09;
// to which side a strand falls, seen 5 cm from its root
const sideOf = (at, s) => {
  let gone = 0,
    k = 0;
  while (k < K - 1 && gone < 0.05) {
    k++;
    gone += apart(way(at, s, k), way(at, s, k - 1));
  }
  return way(at, s, k)[0] > 0 ? 1 : -1;
};
for (const t of spots.values()) t.side = Math.sign(t.all.reduce((sum, s) => sum + sideOf(F, s), 0.5));
const onTop = [...spots.values()].filter((t) => t.at[1] > top - 0.05 && Math.abs(t.at[0] - middle[0]) < 0.05),
  [back, front] = [Math.min, Math.max].map((f) => f(...onTop.map((t) => t.at[2])));
// for each slice from back to front the place that divides best; through them a smooth line
const sums = [0, 1, 2].map(() => [0, 0, 0, 0]);
for (let b = 0; b < 12; b++) {
  const z = back + ((b + 0.5) / 12) * (front - back),
    slice = onTop.filter((t) => Math.abs(t.at[2] - z) < 0.008).sort((p, q) => p.at[0] - q.at[0]);
  let wrong = slice.filter((t) => t.side < 0).length,
    [least, x] = [slice.length, middle[0]];
  for (const t of slice) {
    wrong += t.side;
    if (wrong < least) [least, x] = [wrong, t.at[0]];
  }
  if (slice.length < 6) continue;
  const clear = (1 - (2 * least) / slice.length) ** 4,
    u = (z - middle[2]) / 0.1,
    v = [1, u, u * u, x];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) sums[i][j] += clear * v[i] * v[j];
}
const det = (m) => dot(m[0], cross(m[1], m[2])),
  square = (k) => sums.map((l) => [0, 1, 2].map((j) => (j === k ? l[3] : l[j]))),
  line = [0, 1, 2].map((k) => det(square(k)) / det(square(-1))),
  parting = (z) => {
    const u = (z - middle[2]) / 0.1;
    return line[0] + line[1] * u + line[2] * u * u;
  },
  // how far beside the parting, or null where there is none
  beside = (p) => (p[1] > top - 0.035 && p[2] > back + 0.25 * (front - back) ? p[0] - parting(p[2]) : null);

// ---- the scalp ----
const near = new Near([...spots.values()], (t) => t.at),
  scalp = [],
  [, skinFrom, skinTo] = mesh.parts.find((p) => p[0] === 'skin');
let area = 0;
for (let t = skinFrom; t < skinTo; t++) {
  const on = [0, 1, 2].map((k) => faces[3 * t + k]),
    [a, b, c] = on.map((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]),
    at = a.map((v, i) => (v + b[i] + c[i]) / 3);
  let close = false;
  if (at[1] > middle[1] - 0.14) near.each(at, 0.03, () => (close = true));
  if (!close) continue;
  const n = cross(off(b, a), off(c, a)),
    size = Math.hypot(...n);
  area += size / 2;
  scalp.push({ at, corners: [a, b, c], uv: on.map((i) => [uv[2 * i], uv[2 * i + 1]]), out: n.map((v) => v / size), upTo: area });
}
const skinNear = new Near(scalp, (t) => t.at);
// any place on it, all equally likely: { at, out, ink, deep }, deep: as ink, but the edge lies 4 mm further in
const anywhere = () => {
  const w = chance() * area;
  let [lo, hi] = [0, scalp.length - 1];
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    scalp[m].upTo < w ? (lo = m + 1) : (hi = m);
  }
  const t = scalp[lo];
  let [u, v] = [chance(), chance()];
  if (u + v > 1) [u, v] = [1 - u, 1 - v];
  const mixed = (c) => c[0].map((x, i) => x + (c[1][i] - x) * u + (c[2][i] - x) * v),
    at = mixed(t.corners);
  // the edge is no clean line
  const uneven = Math.sin(at[0] * 510 + 1.3 * Math.sin(at[2] * 330)) * 0.5 + Math.sin(at[1] * 820 + at[0] * 260) * 0.5;
  const [thin, deep, high, higher] = ink(...mixed(t.uv)),
    brow = smooth(0.02, 0.06, at[2] - middle[2]); // above the forehead it was painted too low
  return { at, out: t.out, ink: thin + (high - thin) * brow + 0.08 * uneven, deep: deep + (higher - deep) * brow + 0.08 * uneven };
};

// ---- a place for every strand ----
const full = groom(mesh.hair, { times: TIMES, baby: 0 }),
  M = full.count,
  // Spots less than 5 mm apart share theirs; what falls to the left and what falls to the right of the parting is kept apart.
  groups = [];
{
  const taken = new Map();
  for (let i = 0; i < M; i++) {
    const s = i < N ? i : (i * 7919) % N, // as groom() takes them
      at = rootOf(F, s),
      side = beside(at) === null ? 0 : sideOf(full.at, i),
      key = [...at.map((v) => Math.round(v * 20000)), side].join();
    let g = taken.get(key);
    if (!g) {
      g = groups.find((q) => q.side === side && apart(q.at, at) < 0.005);
      if (!g) groups.push((g = { at, side, strands: [], places: [] }));
      taken.set(key, g);
    }
    g.strands.push(i);
  }
}
const groupNear = new Near(groups, (g) => g.at),
  crowd = groups.map((g) => g.strands.length).sort((a, b) => a - b)[groups.length >> 1];
const nape = (g) => g.at[1] < middle[1] - 0.03 && g.strands.length > 12 * crowd,
  spread = groups.filter((g) => !nape(g)),
  places = [];
for (let n = 0; n < 150000; n++) {
  const p = anywhere(),
    x = beside(p.at);
  if (chance() > smooth(0.3, 0.85, p.deep) || (x !== null && Math.abs(x) < GAP * (0.6 + 0.6 * chance()))) continue;
  // who may have it: spots on its side of the parting, others only if there is none
  for (const any of [false, true]) {
    p.near = [];
    groupNear.each(p.at, 0.036, (g, d) => !nape(g) && (any || x === null || !g.side || g.side === Math.sign(x)) && p.near.push([d, g]));
    if (p.near.length) break;
  }
  places.push(p);
  // The long hair at the back springs from a few spots at the nape: it is spread over the scalp above them, under the hair that grows there.
  groupNear.each(p.at, 0.05, (g) => nape(g) && p.ink > 0.6 && p.at[2] < middle[2] && g.places.push(p));
}
// Every place goes to the nearest spot, but one with many strands reaches further than one with few, so that hair grows evenly.
const each = places.length / spread.reduce((sum, g) => sum + g.strands.length, 0);
for (const g of spread) g.reach = 0;
for (let turn = 0; turn < 40; turn++) {
  for (const g of spread) g.places = [];
  for (const p of places) {
    let [best, to] = [Infinity, null];
    for (const [d, g] of p.near) if (d - g.reach < best) [best, to] = [d - g.reach, g];
    to?.places.push(p);
  }
  if (turn < 39) for (const g of spread) g.reach = Math.min(0.006, Math.max(-0.006, g.reach + 0.0012 * Math.log((each * g.strands.length + 1) / (g.places.length + 1))));
}
const roots = new Float32Array(3 * M),
  lifts = new Float32Array(M);
let still = 0;
for (const g of groups) {
  // a spot without any, as those on the wrong side of the parting: the nearest ones on its own side
  if (!g.places.length && !nape(g))
    g.places = places
      .map((p) => [apart(p.at, g.at), p, beside(p.at)])
      .filter(([d, , x]) => d < 0.036 && (x === null || !g.side || g.side === Math.sign(x)))
      .sort((a, b) => a[0] - b[0])
      .slice(0, 3 * g.strands.length)
      .map((l) => l[1]);
  const { places: own } = g;
  if (!own.length) {
    still += g.strands.length;
    for (const i of g.strands) roots.set(rootOf(full.at, i), 3 * i);
    continue;
  }
  const ahead = g.strands.map((i) => way(full.at, i, 3)).reduce((a, b) => a.map((v, k) => v + b[k])),
    across = cross(ahead, own[0].out),
    many = g.strands.length,
    sorted = (list, of) => list.map((v) => [dot(of(v), across), v]).sort((a, b) => a[0] - b[0]).map((v) => v[1]),
    picked = sorted(g.strands.map((_, k) => own[Math.floor(((k + chance()) / many) * own.length)]), (p) => p.at);
  sorted(g.strands, (i) => way(full.at, i, K >> 1)).forEach((i, k) => roots.set(picked[k].at, 3 * i));
}

// Where still nobody grows within 1.6 mm, one comes over from the most crowded place around. Along the parting it is 1 mm: there hair leaves to both sides and nothing lies over it.
{
  const over = groups.filter((g) => !nape(g)).flatMap((g) => g.strands.map((i) => ({ i, side: g.side, at: [0, 1, 2].map((a) => roots[3 * i + a]) }))),
    there = new Near(over, (q) => q.at);
  let came = 0;
  // where a strand goes within its first centimetres
  for (const q of over) {
    const w = way(full.at, q.i, 5),
      l = Math.hypot(...w) || 1;
    q.to = w.map((v) => v / l);
  }
  for (const p of places) {
    const x = beside(p.at),
      edge = x !== null && Math.abs(x) < 0.012,
      close = [];
    let bare = true;
    there.each(p.at, edge ? (Math.abs(x) < 0.004 ? 0.0007 : 0.001) : 0.0016, () => (bare = false));
    if (!bare) continue;
    there.each(p.at, 0.025, (q, d) => (x === null || !q.side || q.side === Math.sign(x)) && close.push([d, q]));
    // only who goes the same way as those who grow there, so that they do not cross; beside the parting who leaves it
    const flow = [0, 0, 0];
    for (const [d, q] of close) if (d < 0.008) q.to.forEach((v, a) => (flow[a] += v));
    const strong = Math.hypot(...flow);
    let [most, one] = [1, null];
    for (let k = 0; k < Math.min(60, close.length); k++) {
      const [d, q] = close[Math.floor(chance() * close.length)];
      if (edge ? q.to[0] * Math.sign(x) < 0.5 : strong && dot(q.to, flow) < 0.8 * strong) continue;
      let crowded = 0;
      there.each(q.at, 0.0025, () => crowded++);
      if (crowded - 300 * d > most) [most, one] = [crowded - 300 * d, q];
    }
    if (!one) continue;
    there.move(one, p.at);
    roots.set(p.at, 3 * one.i);
    came++;
  }
  console.log(`${came} came over to bare places`);
}

// ---- out of the head ----
// How much deeper than `least` a place lies in the scalp; negative above it
const deep = (p, least) => {
  let [best, t] = [0.014, null];
  skinNear.each(p, 0.014, (q, d) => d < best && ([best, t] = [d, q]));
  return t ? least - dot(off(p, t.at), t.out) : -1;
};
const deepest = (at, i, f) => {
  let gone = 0;
  for (let k = 1; k < K; k++) {
    const p = way(at, i, k).map((v, a) => v + at[3 * i * K + a]);
    gone += apart(way(at, i, k), way(at, i, k - 1));
    if (gone > 0.13) return;
    f(deep(p, 0.0016 * smooth(0, 0.01, gone)), gone);
  }
};
for (let turn = 0; turn < 3; turn++) {
  const at = rooted(full, { roots, lifts, fine: [] }).at;
  for (let i = 0; i < M; i++) {
    let more = 0;
    deepest(at, i, (d, gone) => d > 0 && (more = Math.max(more, d / Math.max(0.25, lifted(gone)))));
    lifts[i] = Math.min(0.008, lifts[i] + more);
  }
}

// ---- the fine ones ----
const at = rooted(full, { roots, lifts, fine: [] }).at,
  leaders = new Near(
    Array.from({ length: N * PHONE }, (_, i) => ({ i, at: rootOf(at, i) })),
    (q) => q.at,
  ),
  used = new Near([]),
  fine = [];
for (let n = 0; n < 600000 && fine.length < EDGE + YOUNG; n++) {
  const p = anywhere(),
    young = fine.length >= EDGE,
    x = beside(p.at),
    out = off(p.at, middle);
  if (x !== null && Math.abs(x) < GAP / 2) continue;
  if (young ? p.ink < 0.6 : p.ink > 0.62 || chance() > 1.9 * p.ink + 0.02) continue;
  if (dot(out, p.out) < 0.5 * Math.hypot(...out)) continue; // ears
  let [best, s, free] = [0.016, -1, true];
  used.each(p.at, 0.0006, () => (free = false));
  if (!free) continue;
  leaders.each(p.at, 0.016, (q, d) => d < best && (!x || beside(q.at) === null || beside(q.at) * x > 0) && chance() < 0.5 && ([best, s] = [d, q.i]));
  if (s < 0) continue;
  used.add(p.at);
  let whole = 0;
  for (let k = 1; k < K; k++) whole += apart(way(at, s, k), way(at, s, k - 1));
  const long = Math.min(whole, young ? 0.03 + 0.97 * chance() * whole : 0.005 + 0.055 * Math.max(0, p.ink / 0.62) ** 1.4 * (0.35 + 0.9 * chance()));
  fine.push({
    at: p.at,
    along: s,
    long,
    aside: (2 * chance() - 1) * (young ? 0.05 : 0.16) * Math.min(long, 0.12),
    off: young ? 0.002 + 0.01 * chance() ** 2 : 0.0005 + 0.05 * long * chance(),
    chance: chance(),
  });
}

const made = rootsFile(file, { roots, lifts, fine });
writeFileSync(to, made);
const now = rooted(full, rootsIn(made, file)).at;
let [inside, looked] = [0, 0];
for (let i = 0; i < M; i += 7) deepest(now, i, (d, gone) => (looked++, (inside += d > 0.0016 * smooth(0, 0.01, gone) + 0.0005)));
console.log(
  `shapes/alex.roots, ${Math.round(made.length / 1000)} kB: ${M} strands from ${spots.size} spots on ${Math.round(area * 1e4)} cm2, ${fine.length} fine ones, ${still} left where they were, ${((100 * inside) / looked).toFixed(2)} % of the points near the scalp lie in it`,
);

// How dark the skin is painted at a place of the uv: 1 scalp, 0 skin; there, 2, 6, 10 and 14 mm around at its lightest: so much further in the fine and the others begin, at the sides and above the forehead
async function inkOf({ bytes, type }) {
  const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT) : 'playwright').then((m) => m.default || m),
    browser = await chromium.launch({ executablePath: process.env.CHROME || undefined }),
    page = await browser.newPage(),
    [W, H] = [1024, 512];
  const grey = Uint8Array.from(
    await page.evaluate(
      async ([url, W, H]) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const pen = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d');
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(image, 0, 0, W, H);
        const { data } = pen.getImageData(0, 0, W, H);
        return Array.from({ length: W * H }, (_, i) => (data[4 * i] + data[4 * i + 1] + data[4 * i + 2]) / 3);
      },
      [`data:${type};base64,${Buffer.from(bytes).toString('base64')}`, W, H],
    ),
  );
  await browser.close();
  // Along the seam over the head the picture shows what lies beside the skin; that is scalp too. The head has the right half of the picture.
  for (let y = 0; y < 0.42 * H; y++) for (let x = W / 2; x < W; x++) if (y < 0.14 * H || Math.abs(x / W - 0.75) > 0.225) grey[y * W + x] = 0;
  // one dot is some 1.4 mm
  const shrunk = (dots) =>
    grey.map((_, i) => {
      let most = 0;
      for (let b = -dots; b <= dots; b++)
        for (let a = -dots; a <= dots; a++)
          if (a * a + b * b <= dots * dots + 1) most = Math.max(most, grey[Math.min(H - 1, Math.max(0, Math.floor(i / W) + b)) * W + Math.min(W - 1, Math.max(0, (i % W) + a))]);
      return most;
    });
  const maps = [1, 4, 7, 10].map(shrunk);
  return (u, v) => maps.map((m) => 1 - smooth(45, 135, m[Math.min(H - 1, Math.max(0, Math.floor(v * H))) * W + Math.min(W - 1, Math.max(0, Math.floor(u * W)))]));
}
