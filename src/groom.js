// Hair as it grows. The strands in a file are combed: all alike, side by side, cut in one line, and too few of them, so each is drawn as thick as three. Here there are
// more and finer ones between them, which gather in locks, wave a little, end where they like, and stand off here and there; and short fine ones along the hairline.
// The guides stay as they are, so it moves as before.

// A number from 0 to 1 for each call, the same ones every time.
export function dice(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (from, to, v) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const CELL = 0.006; // metres; roots are looked up in boxes of this size

/* hair: as createHair wants it, with guides. Gives the same form, with more strands; `fine`: from this one on they are half as thick.
   times: so many strands for each one of the file; lock: 0 to 1, how much they gather; wave: metres to the side at the tips; stray: the share that stands off;
   uneven: by how much of their length some are shorter; baby: how many short ones along the hairline */
export function groom(hair, { times = 3, lock = 0.6, wave = 0.0055, stray = 0.018, uneven = 0.24, baby = 700, seed = 7 } = {}) {
  const { count: N, points: K, at: from, ledBy, share } = hair,
    chance = dice(seed),
    either = () => 2 * chance() - 1;
  const cells = new Map(),
    // numbers instead of text as keys: this is asked for some hundred thousand times
    cellOf = (x, y, z) => (Math.floor(x / CELL) + 512) * 1048576 + (Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
  let mx = 0,
    top = -Infinity,
    mz = 0;
  for (let s = 0; s < N; s++) {
    const o = 3 * s * K,
      key = cellOf(from[o], from[o + 1], from[o + 2]);
    cells.has(key) ? cells.get(key).push(s) : cells.set(key, [s]);
    mx += from[o] / N;
    mz += from[o + 2] / N;
    top = Math.max(top, from[o + 1]);
  }
  const middle = [mx, top - 0.09, mz]; // of the head
  const beside = new Map(), // for each box what lies in it and in those around it
    around = (s) => {
      const o = 3 * s * K,
        key = cellOf(from[o], from[o + 1], from[o + 2]);
      if (!beside.has(key)) {
        const all = [];
        for (let c = 0; c < 27; c++) all.push(...(cells.get(key + ((c % 3) - 1) * 1048576 + ((((c / 3) | 0) % 3) - 1) * 1024 + ((c / 9) | 0) - 1) || []));
        beside.set(key, all);
      }
      return beside.get(key);
    };
  const apart = (a, b, k) => {
    const o = 3 * (a * K + k),
      p = 3 * (b * K + k);
    return Math.sqrt((from[o] - from[p]) ** 2 + (from[o + 1] - from[p + 1]) ** 2 + (from[o + 2] - from[p + 2]) ** 2);
  };
  const half = K >> 1,
    last = K - 1;

  // Locks: every strand belongs to the nearest of some that were picked at random, if it is combed the same way.
  const lead = new Int32Array(N).fill(-1),
    near = new Int32Array(N), // roots close by
    heads = new Uint8Array(N);
  for (let s = 0; s < N; s++) heads[s] = chance() < 0.045 ? 1 : 0;
  for (let s = 0; s < N; s++) {
    let best = Infinity;
    for (const t of around(s)) {
      near[s]++;
      if (!heads[t]) continue;
      const off = apart(s, t, 0) + 0.25 * apart(s, t, half) + 0.1 * apart(s, t, last);
      if (off < best && apart(s, t, half) < 0.03) [best, lead[s]] = [off, t];
    }
    if (lead[s] < 0) lead[s] = s;
  }

  const more = Math.round(N * (times - 1)),
    usual = Array.from(near).sort((a, b) => a - b)[N >> 1],
    edge = [];
  for (let s = 0; s < N; s++) if (near[s] < 0.62 * usual && from[3 * s * K + 2] > middle[2] - 0.02) edge.push(s); // the hairline, but not the neck
  const short = edge.length ? baby : 0,
    count = N + more + short,
    at = new Float32Array(3 * count * K),
    by = new Uint16Array(3 * count),
    shares = new Float32Array(3 * count),
    whole = new Float64Array(3 * K);

  const strand = (i, s, mate, mix, small) => {
    const o = 3 * i * K,
      l = lead[s],
      own = small ? 0.05 + 0.1 * chance() : 1 - uneven * chance() ** 2.2, // of its length
      wild = !small && chance() < stray,
      pull = small || wild ? 0 : lock * (0.45 + 0.75 * chance()),
      // the same for a whole lock, and a little of its own
      wl = (l * 0.61803399) % 1,
      vl = (l * 0.75487766) % 1,
      phase = 6.2832 * wl + 0.5 * either(),
      long = 0.12 + 0.08 * vl, // metres from wave to wave
      high = wave * (0.4 + 1.2 * wl),
      drift = [either(), either(), either()].map((v) => v * (small ? 0.005 : wild ? 0.009 : 0.0026)),
      lift = small ? 0.002 + 0.004 * chance() : wild ? 0.006 * chance() : 0;
    let gone = 0;
    for (let k = 0; k < K; k++) {
      const u = (k / last) * own * last,
        j = Math.min(last - 1, Math.floor(u)),
        f = u - j;
      for (let a = 0; a < 3; a++) {
        const v = (t) => from[3 * (t * K + j) + a] * (1 - f) + from[3 * (t * K + j + 1) + a] * f,
          here = v(s);
        whole[3 * k + a] = mate < 0 ? here : here + (v(mate) - here) * mix;
        if (pull && l !== s) whole[3 * k + a] += (v(l) - whole[3 * k + a]) * pull * smooth(0.12, 0.75, k / last);
      }
    }
    for (let k = 0; k < K; k++) {
      const p = 3 * k,
        q = 3 * Math.max(0, k - 1),
        r = 3 * Math.min(last, k + 1);
      if (k) gone += Math.hypot(whole[p] - whole[q], whole[p + 1] - whole[q + 1], whole[p + 2] - whole[q + 2]);
      let tx = whole[r] - whole[q],
        ty = whole[r + 1] - whole[q + 1],
        tz = whole[r + 2] - whole[q + 2],
        t = 1 / (Math.sqrt(tx * tx + ty * ty + tz * tz) || 1);
      tx *= t;
      ty *= t;
      tz *= t;
      // away from the head, and across the strand
      let ox = whole[p] - middle[0],
        oy = Math.max(0, whole[p + 1] - middle[1]),
        oz = whole[p + 2] - middle[2];
      const d = ox * tx + oy * ty + oz * tz;
      ox -= d * tx;
      oy -= d * ty;
      oz -= d * tz;
      t = 1 / (Math.sqrt(ox * ox + oy * oy + oz * oz) || 1);
      ox *= t;
      oy *= t;
      oz *= t;
      const sx = oy * tz - oz * ty,
        sy = oz * tx - ox * tz,
        sz = ox * ty - oy * tx;
      const e = smooth(0, small ? 0.02 : 0.16, gone),
        turn = (6.2832 * gone) / long + phase,
        side = high * e * Math.sin(turn) + drift[0] * e * e;
      let out = 0.6 * high * e * Math.cos(turn) + drift[1] * e * e + lift * e;
      if (out < 0) out *= 0.25; // there is the head
      at[o + p] = whole[p] + sx * side + ox * out;
      at[o + p + 1] = whole[p + 1] + sy * side + oy * out + (wild || small ? 0 : 0.3 * drift[2] * e);
      at[o + p + 2] = whole[p + 2] + sz * side + oz * out;
    }
    for (let a = 0; a < 3; a++) {
      by[3 * i + a] = ledBy[3 * s + a];
      shares[3 * i + a] = share[3 * s + a];
    }
  };
  for (let s = 0; s < N; s++) strand(s, s, -1, 0, false);
  for (let i = N; i < N + more; i++) {
    // Between a strand and one that grows next to it and is combed alike: so it starts on the head, and stays out of it.
    const s = (i * 7919) % N,
      list = around(s);
    let mate = -1;
    for (let k = 0; k < 24 && mate < 0; k++) {
      const t = list[Math.floor(chance() * list.length)];
      if (t !== s && apart(s, t, 0) < 0.006 && apart(s, t, half) < 0.02 && apart(s, t, last) < 0.05) mate = t;
    }
    strand(i, s, mate, 0.15 + 0.7 * chance(), false);
  }
  for (let i = N + more; i < count; i++) strand(i, edge[Math.floor(chance() * edge.length)], -1, 0, true);
  return { ...hair, count, at, ledBy: by, share: shares, fine: N + more };
}
