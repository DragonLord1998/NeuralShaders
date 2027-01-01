// Hair with a root of its own for every strand. In many files hair springs from a few hundred spots, as on a doll, and the scalp shows between them; and where it ends,
// at the forehead, it is painted. tools/roots.mjs works out beforehand where each strand should grow, and which fine short ones grow at the edge; that takes seconds.
// Here they are put there, which takes a moment. How the hair is combed stays: a strand that begins elsewhere comes back to its way within some centimetres.
//
// 48 bytes: "ROT1", how many strands, how many fine ones, two sums over the .glb it belongs to, then six numbers: the corner and the size of a box around all roots. Then
// for each strand, in the order of groom(), four numbers of 16 bits: where in the box it grows, and how far it has to be lifted to stay out of the head (0 to 8 mm).
// For each fine one eight: where it grows, which strand it goes along with, its length (0 to 0.7 m), how far it bends aside (-30 to 30 mm) and stands off (0 to 30 mm), and a chance.
import { sumOf } from './shape_file.js';

const MARK = 0x31544f52, // ROT1
  HEAD = 48,
  REACH = 0.09, // metres, within which a strand comes back to its way
  LEFT = 0.2, // the share of the way that it stays beside it
  LIFT = 0.008,
  LONG = 0.7,
  WIDE = 0.03;

const smooth = (from, to, v) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
// how much of the lift a strand has so far from its root
export const lifted = (gone) => smooth(0, 0.006, gone) * (1 - 0.9 * smooth(0.03, 0.13, gone));
const beside = (gone) => 1 - (1 - LEFT) * smooth(0, REACH, gone);

// roots: 3 for each strand, lifts: one for each, both as groom() orders them; fine: [{ at, along, long, aside, off, chance }]. Gives the bytes of the file
export function rootsFile(file, { roots, lifts, fine }) {
  const n = lifts.length,
    lo = [9, 9, 9],
    hi = [-9, -9, -9],
    take = (p) => p.forEach((v, a) => ((lo[a] = Math.min(lo[a], v)), (hi[a] = Math.max(hi[a], v))));
  for (let i = 0; i < n; i++) take([roots[3 * i], roots[3 * i + 1], roots[3 * i + 2]]);
  for (const f of fine) take(f.at);
  const out = new Uint8Array(HEAD + 8 * n + 16 * fine.length),
    small = new Uint16Array(out.buffer, HEAD),
    part = (v) => Math.round(65535 * Math.min(1, Math.max(0, v))),
    place = (o, p) => p.forEach((v, a) => (small[o + a] = part((v - lo[a]) / (hi[a] - lo[a]))));
  new Uint32Array(out.buffer, 0, 5).set([MARK, n, fine.length, ...sumOf(file)]);
  new Float32Array(out.buffer, 20, 6).set([...lo, ...hi.map((v, a) => v - lo[a])]);
  for (let i = 0; i < n; i++) {
    place(4 * i, [roots[3 * i], roots[3 * i + 1], roots[3 * i + 2]]);
    small[4 * i + 3] = part(lifts[i] / LIFT);
  }
  fine.forEach((f, i) => {
    const o = 4 * n + 8 * i;
    place(o, f.at);
    small.set([f.along, part(f.long / LONG), part(0.5 + (0.5 * f.aside) / WIDE), part(f.off / WIDE), part(f.chance)], o + 3);
  });
  return out;
}

// The other way round: { roots, lifts, fine } as above, fine as numbers, eight for each; null if they belong to another file
export function rootsIn(data, file) {
  const bytes = Uint8Array.from(new Uint8Array(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength));
  if (bytes.length < HEAD) return null;
  const [mark, n, m, ...sums] = new Uint32Array(bytes.buffer, 0, 5),
    sum = sumOf(file);
  if (mark !== MARK || bytes.length !== HEAD + 8 * n + 16 * m || sums.some((v, i) => v !== sum[i])) return null;
  const box = new Float32Array(bytes.buffer, 20, 6),
    small = new Uint16Array(bytes.buffer, HEAD),
    roots = new Float32Array(3 * n),
    lifts = new Float32Array(n),
    fine = new Float32Array(8 * m),
    place = (to, t, o) => {
      for (let a = 0; a < 3; a++) to[t + a] = box[a] + (small[o + a] / 65535) * box[3 + a];
    };
  for (let i = 0; i < n; i++) {
    place(roots, 3 * i, 4 * i);
    lifts[i] = (small[4 * i + 3] / 65535) * LIFT;
  }
  for (let i = 0; i < m; i++) {
    const o = 4 * n + 8 * i,
      q = (k) => small[o + k] / 65535;
    place(fine, 8 * i, o);
    fine.set([small[o + 3], q(4) * LONG, (2 * q(5) - 1) * WIDE, q(6) * WIDE, q(7)], 8 * i + 3);
  }
  return { roots, lifts, fine };
}

/* hair: what groom() gave. Gives the same form: each strand begins at its own root, and the fine ones come after them. Strands that `grown` says nothing of stay,
   and fine ones that go along with a strand which is not there are left out: on phones there are fewer */
export function rooted(hair, { roots, lifts, fine }) {
  const { count: N, points: K, at: from, ledBy, share } = hair,
    top = headOf(from, N, K),
    here = [];
  for (let i = 0; i < fine.length; i += 8) if (fine[i + 3] < N) here.push(i);
  const count = N + here.length,
    at = new Float32Array(3 * count * K),
    by = new Uint16Array(3 * count),
    shares = new Float32Array(3 * count),
    out = [0, 0, 0];
  at.set(from);
  by.set(ledBy);
  shares.set(share);
  const away = (x, y, z) => {
    const ax = x - top[0],
      ay = Math.max(0, y - top[1]),
      az = z - top[2],
      l = 1 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1);
    out[0] = ax * l;
    out[1] = ay * l;
    out[2] = az * l;
  };
  for (let i = 0; i < Math.min(N, lifts.length); i++) {
    const s = 3 * i * K,
      dx = roots[3 * i] - from[s],
      dy = roots[3 * i + 1] - from[s + 1],
      dz = roots[3 * i + 2] - from[s + 2];
    let gone = 0;
    for (let k = 0; k < K; k++) {
      const p = s + 3 * k;
      if (k) gone += Math.hypot(from[p] - from[p - 3], from[p + 1] - from[p - 2], from[p + 2] - from[p - 1]);
      const f = beside(gone),
        up = lifts[i] * lifted(gone);
      away(from[p], from[p + 1], from[p + 2]);
      at[p] = from[p] + dx * f + out[0] * up;
      at[p + 1] = from[p + 1] + dy * f + out[1] * up;
      at[p + 2] = from[p + 2] + dz * f + out[2] * up;
    }
  }
  here.forEach((f, j) => {
    const [x, y, z, s, long, aside, off, chance] = fine.subarray(f, f + 8),
      i = N + j,
      o = 3 * s * K,
      d = [x - at[o], y - at[o + 1], z - at[o + 2]];
    by.set(ledBy.subarray(3 * s, 3 * s + 3), 3 * i);
    shares.set(share.subarray(3 * s, 3 * s + 3), 3 * i);
    let k0 = 0, // the piece of the strand beside it that it has come to
      gone = 0,
      piece = 0;
    const length = (k) => Math.hypot(at[o + 3 * k + 3] - at[o + 3 * k], at[o + 3 * k + 4] - at[o + 3 * k + 1], at[o + 3 * k + 5] - at[o + 3 * k + 2]);
    piece = length(0);
    for (let k = 0; k < K; k++) {
      const u = (k / (K - 1)) * long;
      while (k0 < K - 2 && gone + piece < u) {
        gone += piece;
        piece = length(++k0);
      }
      const g = Math.min(1, (u - gone) / Math.max(1e-6, piece)),
        p = o + 3 * k0,
        q = [0, 1, 2].map((a) => at[p + a] + (at[p + 3 + a] - at[p + a]) * g),
        t = [0, 1, 2].map((a) => (at[p + 3 + a] - at[p + a]) / (piece || 1));
      away(...q);
      const h = k / (K - 1),
        side = aside * h * h + 0.0012 * Math.sin(60 * u + 6.2832 * chance) * smooth(0, 0.05, u),
        up = off * smooth(0, 0.06, u) * Math.min(1, long / 0.02),
        f = 1 - 0.5 * smooth(0, 0.1, u),
        c = [out[1] * t[2] - out[2] * t[1], out[2] * t[0] - out[0] * t[2], out[0] * t[1] - out[1] * t[0]];
      for (let a = 0; a < 3; a++) at[3 * (i * K + k) + a] = q[a] + d[a] * f + out[a] * up + c[a] * side;
    }
  });
  return { ...hair, count, at, ledBy: by, share: shares, fine: Math.min(hair.fine ?? N, N) };
}

// The middle of the head, from where hair grows.
function headOf(at, N, K) {
  let x = 0,
    z = 0,
    top = -Infinity;
  for (let s = 0; s < N; s++) {
    x += at[3 * s * K] / N;
    z += at[3 * s * K + 2] / N;
    top = Math.max(top, at[3 * s * K + 1]);
  }
  return [x, top - 0.09, z];
}
