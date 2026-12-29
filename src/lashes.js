// Lashes, and other fine hairs that are part of a mesh: each is a thin piece of its own, a tube or a sliver. Drawn as they are they look like fabric from
// nearby and flicker from afar. Here each piece becomes a line with a thickness, which the shader draws as a ribbon that is never thinner than a pixel.
import { piecesOf } from './mesh.js';

const PLACES = 7; // along each lash

// Which points form each piece, ring by ring from the root to the tip; null if the pieces are not thin, as with lashes painted on a card.
function ringsOf({ points: x, faces }, from, to) {
  const pieces = piecesOf({ points: x, faces }, from, to),
    near = new Map();
  if (!pieces.length || pieces.some((p) => p.length > 80)) return null;
  // Points in the same place hang together even if the file lists them twice.
  const same = new Map(),
    place = (i) => {
      const key = `${Math.round(x[3 * i] * 1e6)},${Math.round(x[3 * i + 1] * 1e6)},${Math.round(x[3 * i + 2] * 1e6)}`;
      if (!same.has(key)) same.set(key, i);
      return same.get(key);
    };
  for (let f = 3 * from; f < 3 * to; f += 3)
    for (let k = 0; k < 3; k++) {
      const a = place(faces[f + k]),
        b = place(faces[f + ((k + 1) % 3)]);
      near.has(a) ? near.get(a).add(b) : near.set(a, new Set([b]));
      near.has(b) ? near.get(b).add(a) : near.set(b, new Set([a]));
    }
  const far = (a, b) => Math.hypot(x[3 * a] - x[3 * b], x[3 * a + 1] - x[3 * b + 1], x[3 * a + 2] - x[3 * b + 2]);
  const furthest = (list, a) => list.reduce((best, b) => (far(a, b) > far(a, best) ? b : best), a);
  // Ring after ring, from one end: the points one edge further each time.
  const walk = (start) => {
    const seen = new Set([start]),
      rings = [[start]];
    for (;;) {
      const next = new Set();
      for (const a of rings.at(-1)) for (const b of near.get(a)) if (!seen.has(b)) next.add(b);
      if (!next.size) return rings;
      for (const b of next) seen.add(b);
      rings.push([...next]);
    }
  };
  const wide = (ring) => ring.reduce((most, a) => Math.max(most, far(a, furthest(ring, a))), 0);
  let thin = 0;
  const out = pieces.map((piece) => {
    const list = [...new Set(piece.map(place))],
      one = furthest(list, list[0]),
      other = furthest(list, one);
    // the tip is where it is finer
    const a = walk(one),
      b = walk(other),
      fine = (rings) => wide(rings[Math.min(1, rings.length - 1)]);
    const rings = (fine(a) <= fine(b) ? a : b).reverse(),
      most = Math.max(...rings.map(wide));
    if (far(one, other) > 5 * most) thin++;
    return rings;
  });
  return thin > 0.8 * pieces.length ? out : null;
}

/* Lashes as they were made are too much alike: as thick, as long and as far apart as each other. In life they differ, thin out, lean on one another in
   small locks, and shorter ones grow in between. So each line runs from one lash (a) over to another beside it (b): from, to: how far over it is at the
   root and at the tip; long: how much of the lash it is; thin: how thick beside it. As shares of the lashes there are, they follow the lids as those do. */
function wildOf(lashes, middles) {
  let seed = 77;
  const chance = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 16777216,
    ends = middles.map((c) => {
      const way = c.at(-1).map((v, a) => v - c[0][a]),
        long = Math.hypot(...way) || 1;
      return { root: c[0], way: way.map((v) => v / long) };
    }),
    leads = lashes.map(() => chance() < 0.32),
    // the nearest one of the same lid, no further than 1.8 mm
    beside = (l, may) => {
      let best = l,
        least = 0.0018;
      ends.forEach(({ root, way }, k) => {
        if (k === l || !may(k)) return;
        const far = Math.hypot(...root.map((v, a) => v - ends[l].root[a]));
        if (far < least && way.reduce((sum, v, a) => sum + v * ends[l].way[a], 0) > 0.6) [best, least] = [k, far];
      });
      return best;
    };
  // Two eyes: towards the inner corner lashes get rarer and shorter, and beside it nothing grows. inside: 0 there, 1 from 5 mm on
  const xs = ends.map((e) => e.root[0]),
    centre = (Math.min(...xs) + Math.max(...xs)) / 2,
    first = Math.min(...xs.map((v) => Math.abs(v - centre))),
    inside = xs.map((v) => (first > 0.008 ? Math.min(1, (Math.abs(v - centre) - first) / 0.005) : 1));
  // The stumps that files have there go as well.
  const long = middles.map((c) => Math.hypot(...c.at(-1).map((v, a) => v - c[0][a]))),
    stump = long.map((v, l) => {
      let most = 0;
      ends.forEach(({ root, way }, k) => {
        if (Math.hypot(...root.map((r, a) => r - ends[l].root[a])) < 0.02 && way.reduce((sum, w, a) => sum + w * ends[l].way[a], 0) > 0) most = Math.max(most, long[k]);
      });
      return v < 0.3 * most;
    });
  return lashes.flatMap((_, l) => {
    if (stump[l] || chance() > 0.1 + 1.2 * inside[l]) return [];
    const lock = leads[l] ? l : beside(l, (k) => leads[k]);
    return [
      { a: l, b: lock, from: 0, to: 0.45 + 0.5 * chance(), long: (0.66 + 0.34 * chance() ** 0.7) * (0.45 + 0.55 * inside[l]), thin: 0.44 + 0.2 * chance() },
      { a: l, b: beside(l, () => true), from: 0.5, to: 0.1 + 0.8 * chance(), long: (0.42 + 0.4 * chance()) * (0.45 + 0.55 * inside[l]), thin: 0.36 + 0.2 * chance() },
    ];
  });
}

/* What the pipeline of the lashes needs, or null: two corners at each place along each lash.
   wild: makes them uneven, with finer ones in between, see wildOf; else they are as in the mesh
   lines: (place, direction) for every corner
   follow(x): brings lines up to date with the points x (n x 3) of the whole mesh; false if the lashes have not moved since the last time
   like: for every corner, the point of the mesh whose bones it follows
   more: for every corner side (-1 or 1), thickness in metres, how far along (0 root, 1 tip), a number of its own */
export function lashesOf(mesh, from, to, wild = false) {
  const lashes = ringsOf(mesh, from, to);
  if (!lashes) return null;
  const middles = lashes.map((rings) =>
    rings.map((ring) => {
      const c = [0, 0, 0];
      for (const i of ring) for (let a = 0; a < 3; a++) c[a] += mesh.points[3 * i + a] / ring.length;
      return c;
    }),
  );
  const each = wild ? wildOf(lashes, middles) : lashes.map((_, l) => ({ a: l, b: l, from: 0, to: 0, long: 1, thin: 1 })),
    count = 2 * PLACES * each.length,
    like = new Uint32Array(count),
    more = new Float32Array(4 * count),
    faces = new Uint32Array(6 * (PLACES - 1) * each.length);
  // How far along the middle of each ring lies: 0 .. 1.
  const along = middles.map((c) => {
    const gone = [0];
    for (let r = 1; r < c.length; r++) gone.push(gone[r - 1] + Math.hypot(...c[r].map((v, a) => v - c[r - 1][a])));
    return gone.map((g) => g / (gone.at(-1) || 1));
  });
  const between = (list, u) => {
    let k = 0;
    while (k < list.length - 2 && list[k + 1] < u) k++;
    return [k, Math.min(1, Math.max(0, (u - list[k]) / (list[k + 1] - list[k] || 1)))];
  };
  const thicks = lashes.map((rings, l) =>
    rings.map(
      (ring, r) => (1.65 * ring.reduce((s, i) => s + Math.hypot(...[0, 1, 2].map((a) => mesh.points[3 * i + a] - middles[l][r][a])), 0)) / ring.length,
    ),
  );
  each.forEach(({ a, long, thin }, l) => {
    const rings = lashes[a],
      thick = thicks[a],
      own = ((l * 0.61803399) % 1) + 0;
    for (let p = 0; p < PLACES; p++) {
      const u = p / (PLACES - 1),
        [k, f] = between(along[a], u),
        [j, g] = between(along[a], u * long);
      for (let s = 0; s < 2; s++) {
        const v = 2 * (l * PLACES + p) + s;
        like[v] = rings[Math.min(rings.length - 1, Math.round(j + g))][0];
        more.set([2 * s - 1, thin * (thick[k] + ((thick[k + 1] ?? thick[k]) - thick[k]) * f), u, own], 4 * v);
      }
      if (p < PLACES - 1) {
        const v = 2 * (l * PLACES + p);
        faces.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], 6 * (l * (PLACES - 1) + p));
      }
    }
  });
  // This happens in every picture in which flesh moves, so all that does not change is laid out in a row: the points of ring after ring, and for each place
  // along a line, on either lash it lies between: the four rings round it, how far it is between the two in the middle, and the share of that lash.
  const rings = lashes.flat(),
    begin = new Uint32Array(rings.length + 1),
    first = new Uint32Array(lashes.length + 1),
    points = Uint32Array.from(rings.flat()),
    middle = new Float64Array(3 * rings.length).fill(NaN),
    round = new Uint32Array(8 * PLACES * each.length),
    share = new Float64Array(2 * PLACES * each.length),
    part = new Float64Array(2 * PLACES * each.length),
    lines = new Float32Array(6 * count);
  rings.forEach((ring, r) => (begin[r + 1] = begin[r] + ring.length));
  lashes.forEach((own, l) => (first[l + 1] = first[l] + own.length));
  each.forEach(({ a, b, from: root, to: tip, long }, l) => {
    for (let p = 0; p < PLACES; p++) {
      const u = p / (PLACES - 1),
        over = a === b ? 0 : root + (tip - root) * u ** 1.6;
      [a, b].forEach((lash, side) => {
        const [k, f] = between(along[lash], u * long),
          last = lashes[lash].length - 1,
          o = 2 * (l * PLACES + p) + side;
        round.set(
          [Math.max(k - 1, 0), k, Math.min(k + 1, last), Math.min(k + 2, last)].map((r) => 3 * (first[lash] + r)),
          4 * o,
        );
        share[o] = f;
        part[o] = side ? over : 1 - over;
      });
    }
  });
  const follow = (x) => {
    let moved = false;
    for (let r = 0; r < rings.length; r++) {
      const long = begin[r + 1] - begin[r];
      for (let a = 0; a < 3; a++) {
        let c = 0;
        for (let k = begin[r]; k < begin[r + 1]; k++) c += x[3 * points[k] + a] / long;
        if (c === middle[3 * r + a]) continue;
        middle[3 * r + a] = c;
        moved = true;
      }
    }
    if (!moved) return false;
    for (let o = 0; o < share.length; o++) {
      const f = share[o],
        g = f * f,
        w = part[o],
        other = o & 1;
      if (other && !w) continue;
      for (let a = 0; a < 3; a++) {
        // a smooth curve through the middles
        const b = middle[round[4 * o + 1] + a],
          d = middle[round[4 * o + 2] + a],
          m = (d - middle[round[4 * o] + a]) / 2,
          n = (middle[round[4 * o + 3] + a] - b) / 2,
          v = 12 * (o >> 1) + a,
          at = w * ((2 * g * f - 3 * g + 1) * b + (g * f - 2 * g + f) * m + (3 * g - 2 * g * f) * d + (g * f - g) * n),
          way = w * ((6 * g - 6 * f) * (b - d) + (3 * g - 4 * f + 1) * m + (3 * g - 2 * f) * n);
        lines[v] = lines[v + 6] = other ? lines[v] + at : at;
        lines[v + 3] = lines[v + 9] = other ? lines[v + 3] + way : way;
      }
    }
    return true;
  };
  follow(mesh.points);
  return { count, lashes: each.length, like, more, faces, lines, follow };
}
