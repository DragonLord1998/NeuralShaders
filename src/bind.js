// Lets fine points hold on to the triangles of a coarser fabric: each keeps its place beside the triangle it lies nearest to.

const CELL = 0.015,
  WIDE = 0.06, // for points that lie far off
  INWARDS = 0.003, // metres
  CLOSE = 0.01, // as far as the fine fabric may lie from the simulated one, folds not counted
  UNDER = 0.003, // and towards the skin, or the skin comes through
  OVER = 0.02, // and as far over its edge: a hem that hangs free stands off like a spike when the edge folds
  FOLD = 0.006; // folds of its own that are higher than this are left out

// mesh: { points (n x 3), faces (m x 3) }, both as the clothes lie at rest; use: the numbers of the faces that may be held on to
// -> bind({ points, normals, faces?, ways? }): 16 numbers for each point, as tailored.wgsl.js reads them: three point numbers and the share of the second; where the
// point lies beside that place in the frame of the cloth there, and the share of the third; its normal in that frame. ways: one more direction for each, in `.ways`.
export function bindTo({ points: x, faces }, use) {
  const normal = new Float32Array(3 * use.length),
    smooth = new Map(), // mean normal at each point
    cells = new Map(),
    wide = new Map(),
    cell = (a, b, c) => ((a + 512) << 20) | ((b + 512) << 10) | (c + 512);
  use.forEach((f, k) => {
    const [a, b, c] = [3 * faces[3 * f], 3 * faces[3 * f + 1], 3 * faces[3 * f + 2]];
    const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2];
    const vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
    const m = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx],
      l = Math.hypot(...m) || 1;
    for (let j = 0; j < 3; j++) {
      normal[3 * k + j] = m[j] / l;
      const key = faces[3 * f + j],
        s = smooth.get(key) || smooth.set(key, [0, 0, 0]).get(key);
      for (let q = 0; q < 3; q++) s[q] += m[q];
    }
    for (const [grid, size] of [[cells, CELL], [wide, WIDE]]) {
      const lo = [0, 1, 2].map((j) => Math.floor(Math.min(x[a + j], x[b + j], x[c + j]) / size)),
        hi = [0, 1, 2].map((j) => Math.floor(Math.max(x[a + j], x[b + j], x[c + j]) / size));
      for (let i = lo[0]; i <= hi[0]; i++)
        for (let j = lo[1]; j <= hi[1]; j++)
          for (let q = lo[2]; q <= hi[2]; q++) {
            const key = cell(i, j, q);
            if (!grid.has(key)) grid.set(key, []);
            grid.get(key).push(k);
          }
    }
  });
  // the open edges of the simulated fabric, also those of a closed zip
  const edges = new Map(),
    rim = new Uint8Array(x.length / 3);
  for (const f of use)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [faces[3 * f + k], faces[3 * f + ((k + 1) % 3)]].sort((p, q) => p - q);
      edges.set(a * rim.length + b, (edges.get(a * rim.length + b) || 0) + 1);
    }
  for (const [key, many] of edges) if (many === 1) rim[Math.floor(key / rim.length)] = rim[key % rim.length] = 1;
  const seen = new Int32Array(use.length).fill(-1),
    best = { k: -1, u: 0, v: 0, far: 0 };
  let turn = 0;

  // nearest place on triangle k: shares of its second and third point, and how far off, squared
  const near = [0, 0, 0],
    one = (q) => (q < 0 ? 0 : q > 1 ? 1 : q);
  function on(k, px, py, pz) {
    const f = 3 * use[k],
      a = 3 * faces[f], b = 3 * faces[f + 1], c = 3 * faces[f + 2];
    const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2];
    const vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
    const wx = px - x[a], wy = py - x[a + 1], wz = pz - x[a + 2];
    const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz,
      wu = wx * ux + wy * uy + wz * uz, wv = wx * vx + wy * vy + wz * vz, d = uu * vv - uv * uv || 1e-20;
    let s = (vv * wu - uv * wv) / d, t = (uu * wv - uv * wu) / d;
    if (s < 0 || t < 0 || s + t > 1) {
      // the nearest place on one of its edges
      const e = one((wv - wu - uv + uu) / (uu - 2 * uv + vv || 1e-20));
      let least = Infinity;
      for (let way = 0; way < 3; way++) {
        const p = way === 0 ? one(wu / (uu || 1e-20)) : way === 1 ? 0 : 1 - e,
          q = way === 0 ? 0 : way === 1 ? one(wv / (vv || 1e-20)) : e,
          dx = wx - p * ux - q * vx, dy = wy - p * uy - q * vy, dz = wz - p * uz - q * vz,
          far = dx * dx + dy * dy + dz * dz;
        if (far < least) {
          least = far;
          s = p;
          t = q;
        }
      }
    }
    near[0] = s;
    near[1] = t;
    near[2] = (wx - s * ux - t * vx) ** 2 + (wy - s * uy - t * vy) ** 2 + (wz - s * uz - t * vz) ** 2;
    return near;
  }
  function find(px, py, pz, nx, ny, nz) {
    turn++;
    best.k = -1;
    best.far = Infinity;
    for (const [grid, size, rounds] of [[cells, CELL, 3], [wide, WIDE, 6]]) {
      const [a, b, c] = [Math.floor(px / size), Math.floor(py / size), Math.floor(pz / size)];
      for (let r = 0; r < rounds; r++) {
        for (let i = -r; i <= r; i++)
          for (let j = -r; j <= r; j++)
            for (let q = -r; q <= r; q += Math.abs(i) === r || Math.abs(j) === r ? 1 : 2 * r || 1)
              for (const k of grid.get(cell(a + i, b + j, c + q)) || []) {
                if (seen[k] === turn) continue;
                seen[k] = turn;
                const at = on(k, px, py, pz),
                  // not the other side of a sleeve, or the shirt beside it
                  other = 1 - (nx * normal[3 * k] + ny * normal[3 * k + 1] + nz * normal[3 * k + 2]),
                  far = at[2] + 0.0004 * other * other;
                if (far < best.far) {
                  best.k = k;
                  best.far = far;
                  best.u = at[0];
                  best.v = at[1];
                }
              }
        if (best.far < (r * size) ** 2) return best;
      }
    }
    return best;
  }
  // Where the point nearest to a place is, of all points of the fabric itself so far
  const sheets = new Map();
  const note = (points, off, turned, gone) => {
    for (let i = 0; i < points.length; i += 3) {
      const key = cell(Math.floor(points[i] / CELL), Math.floor(points[i + 1] / CELL), Math.floor(points[i + 2] / CELL));
      if (!sheets.has(key)) sheets.set(key, []);
      sheets.get(key).push([points[i], points[i + 1], points[i + 2], off[i], off[i + 1], off[i + 2], turned[i], turned[i + 1], turned[i + 2], gone[i], gone[i + 1], gone[i + 2]]);
    }
  };
  const beside = (p) => {
    const [a, b, c] = p.map((v) => Math.floor(v / CELL));
    let least = Infinity,
      found = null;
    for (let r = 1; r < 4 && !found; r++)
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++)
          for (let q = -r; q <= r; q++)
            for (const o of sheets.get(cell(a + i, b + j, c + q)) || []) {
              const far = (o[0] - p[0]) ** 2 + (o[1] - p[1]) ** 2 + (o[2] - p[2]) ** 2;
              if (far < least) [least, found] = [far, o];
            }
    return found;
  };
  // sheet: this is the fabric itself. Its own folds are smoothed away before it looks for its triangle, or neighbours on both sides of a fold would hold on to
  // places far apart; everything on it looks where the fabric under it does
  return ({ points, normals, faces: own, ways }, sheet = '') => {
    const n = points.length / 3,
      out = new Float32Array(16 * n),
      ids = new Uint32Array(out.buffer),
      second = ways && new Float32Array(16 * n),
      { at: even, normals: turned, keeps } = sheet ? smoothed(points, own, sheet === 'loose' ? 0 : 30, sheet === 'pleated') : { at: points, normals };
    const gone = new Float32Array(3 * n);
    const mid = sheet && new Float32Array(4 * n);
    // where two panels meet at an edge that can open, each looks for a triangle on its own side: a little inwards, where its neighbours are
    if (mid)
      for (let f = 0; f < own.length; f += 3)
        for (let k = 0; k < 3; k++)
          for (const j of [own[f + ((k + 1) % 3)], own[f + ((k + 2) % 3)]]) {
            const o = 4 * own[f + k];
            for (let q = 0; q < 3; q++) mid[o + q] += even[3 * j + q];
            mid[o + 3]++;
          }
    for (let i = 0; i < n; i++) {
      const p = [points[3 * i], points[3 * i + 1], points[3 * i + 2]],
        m = [normals[3 * i], normals[3 * i + 1], normals[3 * i + 2]];
      let looks = [even[3 * i], even[3 * i + 1], even[3 * i + 2]],
        faced = [turned[3 * i], turned[3 * i + 1], turned[3 * i + 2]];
      let hit = null;
      if (mid && (hit = find(...looks, ...faced)).k >= 0 && [0, 1, 2].some((q) => rim[faces[3 * use[hit.k] + q]])) {
        hit = null;
        const to = [0, 1, 2].map((q) => (mid[4 * i + 3] ? mid[4 * i + q] / mid[4 * i + 3] - looks[q] : 0)),
          off = to[0] * faced[0] + to[1] * faced[1] + to[2] * faced[2];
        for (let q = 0; q < 3; q++) to[q] -= off * faced[q];
        const l = Math.hypot(...to);
        for (let q = 0; q < 3; q++) looks[q] += to[q] * Math.min(2, INWARDS / (l || 1));
      } else if (!mid) {
        const o = beside(p);
        if (o) {
          [looks, faced] = [p.map((v, q) => v + o[3 + q]), o.slice(6, 9)];
          for (let q = 0; q < 3; q++) p[q] += o[9 + q];
        }
      }
      const { k, u, v } = hit || find(...looks, ...faced);
      if (k < 0) throw new Error('a garment lies nowhere near the simulated one');
      const f = 3 * use[k],
        three = [faces[f], faces[f + 1], faces[f + 2]],
        share = [1 - u - v, u, v],
        at = [0, 0, 0],
        up = [0, 0, 0];
      three.forEach((j, c) => {
        const s = smooth.get(j),
          l = Math.hypot(...s) || 1;
        for (let q = 0; q < 3; q++) {
          at[q] += share[c] * x[3 * j + q];
          up[q] += (share[c] * s[q]) / l;
        }
      });
      const l = Math.hypot(...up) || 1;
      for (let q = 0; q < 3; q++) up[q] /= l;
      if (sheet) {
        // The simulated fabric makes the large folds itself: those the fine one was draped with are left out, and it stays close, or it would cross itself in a fold
        const e = 3 * i,
          much = keeps[i],
          off = [0, 1, 2].reduce((sum, q) => sum + (even[e + q] - at[q]) * up[q], 0),
          most = off < 0 ? UNDER : CLOSE,
          less = most * Math.tanh(off / most) - off,
          aside = [0, 1, 2].map((q) => even[e + q] - at[q] - off * up[q]),
          over = Math.hypot(...aside),
          back = over > 1e-6 ? (OVER * Math.tanh(over / OVER)) / over - 1 : 0;
        for (let q = 0; q < 3; q++) {
          p[q] = even[e + q] + much * (points[e + q] - even[e + q]) + less * up[q] + back * aside[q];
          m[q] = turned[e + q] + much * (m[q] - turned[e + q]);
          gone[e + q] = p[q] - points[e + q];
        }
      }
      const e = [0, 1, 2].map((q) => x[3 * three[1] + q] - x[3 * three[0] + q]),
        lean = e[0] * up[0] + e[1] * up[1] + e[2] * up[2],
        t = e.map((a, q) => a - lean * up[q]),
        tl = Math.hypot(...t) || 1;
      for (let q = 0; q < 3; q++) t[q] /= tl;
      const s = [up[1] * t[2] - up[2] * t[1], up[2] * t[0] - up[0] * t[2], up[0] * t[1] - up[1] * t[0]],
        frame = [t, s, up],
        local = (w) => frame.map((a) => a[0] * w[0] + a[1] * w[1] + a[2] * w[2]),
        o = 16 * i;
      ids.set(three, o);
      out[o + 3] = u;
      out.set(local(p.map((a, q) => a - at[q])), o + 4);
      out[o + 7] = v;
      out.set(local(m), o + 8);
      if (second) {
        second.set(out.subarray(o, o + 8), o);
        new Uint32Array(second.buffer).set(three, o);
        second.set(local([ways[3 * i], ways[3 * i + 1], ways[3 * i + 2]]), o + 8);
        second[o + 11] = 1; // as long as it is
      }
    }
    if (sheet) note(points, even.map((v, i) => v - points[i]), turned, gone);
    if (second) out.ways = second;
    return out;
  };
}

// A sheet without its folds: every point moves to the middle of its neighbours again and again; an open edge only along itself.
function smoothed(points, faces, times, pressed) {
  const same = new Map(),
    to = new Uint32Array(points.length / 3),
    at = [];
  for (let i = 0; i < to.length; i++) {
    const key = `${Math.round(points[3 * i] * 5e3)},${Math.round(points[3 * i + 1] * 5e3)},${Math.round(points[3 * i + 2] * 5e3)}`;
    if (!same.has(key)) {
      same.set(key, same.size);
      at.push(points[3 * i], points[3 * i + 1], points[3 * i + 2]);
    }
    to[i] = same.get(key);
  }
  const n = same.size,
    edges = new Map();
  for (let f = 0; f < faces.length; f += 3)
    for (let k = 0; k < 3; k++) {
      const a = to[faces[f + k]],
        b = to[faces[f + ((k + 1) % 3)]],
        key = a < b ? a * n + b : b * n + a;
      if (a !== b) edges.set(key, (edges.get(key) || 0) + 1);
    }
  const rim = new Uint8Array(n);
  for (const [key, many] of edges) if (many === 1) rim[Math.floor(key / n)] = rim[key % n] = 1;
  const pairs = [];
  for (const [key, many] of edges) pairs.push([Math.floor(key / n), key % n, many === 1]);
  let x = Float64Array.from(at);
  for (let t = 0; t < times; t++) {
    const sum = new Float64Array(3 * n),
      count = new Float64Array(n);
    for (const [a, b, open] of pairs)
      for (const [i, j] of [[a, b], [b, a]]) {
        if (rim[i] && !open) continue;
        sum[3 * i] += x[3 * j];
        sum[3 * i + 1] += x[3 * j + 1];
        sum[3 * i + 2] += x[3 * j + 2];
        count[i]++;
      }
    for (let i = 0; i < n; i++) if (count[i]) for (let q = 0; q < 3; q++) x[3 * i + q] += 0.6 * (sum[3 * i + q] / count[i] - x[3 * i + q]);
  }
  // how much of its own folds each place keeps: an even share, or the folds would turn into steps
  let high = new Float64Array(n);
  for (let i = 0; i < n; i++) high[i] = Math.hypot(x[3 * i] - at[3 * i], x[3 * i + 1] - at[3 * i + 1], x[3 * i + 2] - at[3 * i + 2]);
  for (let t = 0; t < 12; t++) {
    const sum = new Float64Array(n),
      count = new Float64Array(n);
    for (const [a, b] of pairs) {
      sum[a] += high[b];
      sum[b] += high[a];
      count[a]++;
      count[b]++;
    }
    high = high.map((v, i) => (v + sum[i]) / (1 + count[i]));
  }
  const up = new Float64Array(3 * n);
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * to[faces[f + k]]);
    const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2];
    const vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2];
    for (const o of [a, b, c]) {
      up[o] += uy * vz - uz * vy;
      up[o + 1] += uz * vx - ux * vz;
      up[o + 2] += ux * vy - uy * vx;
    }
  }
  const out = new Float32Array(points.length),
    normals = new Float32Array(points.length),
    keeps = new Float32Array(to.length);
  for (let i = 0; i < to.length; i++) {
    keeps[i] = pressed ? 1 : Math.min(1, FOLD / Math.max(high[to[i]], 1e-6)) ** 2;
    const o = 3 * to[i],
      l = Math.hypot(up[o], up[o + 1], up[o + 2]) || 1;
    for (let q = 0; q < 3; q++) {
      out[3 * i + q] = x[o + q];
      normals[3 * i + q] = up[o + q] / l;
    }
  }
  return { at: out, normals, keeps };
}

// A whole garment: jobs is a list of [what bind takes, sheet], in the order in which they need each other -> [{ holds, ways }]
export function bindAll(mesh, use, jobs) {
  const bind = bindTo(mesh, use);
  return jobs.map(([what, sheet]) => {
    const holds = bind(what, sheet);
    return { holds, ways: holds.ways };
  });
}

// The same beside the page, which would stand still for seconds otherwise; on the page itself if it has no workers
export function bindApart(mesh, use, jobs) {
  return new Promise((done, failed) => {
    const here = () => {
      try {
        done(bindAll(mesh, use, jobs));
      } catch (e) {
        failed(e);
      }
    };
    let worker;
    try {
      worker = new Worker(new URL('./bind_worker.js', import.meta.url), { type: 'module' });
    } catch {
      return here();
    }
    const end = (next) => (e) => {
      worker.terminate();
      next(e);
    };
    worker.onmessage = end(({ data }) => (data.wrong ? failed(new Error(data.wrong)) : done(data.made)));
    worker.onerror = end(here);
    worker.postMessage({ mesh, use, jobs });
  });
}
