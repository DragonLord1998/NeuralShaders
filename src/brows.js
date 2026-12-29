// Eyebrows as hairs. A face with two eyes gets them above the eyes, some 900 on each side, each rooted in the skin; one side is not the mirror of the other. Brows that
// are painted on the skin are taken out of its picture. They are drawn as lashes are, see lashes.js.
import { dice } from './groom.js';

const PLACES = 7, // along each hair
  HAIRS = 840, // on each side
  LOOSE = 70; // finer ones around them
// The middle line of a brow from the nose outwards: metres from the middle of the face, metres above the eye, half its height. For eyes 56.4 mm apart.
const LINE = [
  [0.0066, 0.0078, 0.003],
  [0.011, 0.0109, 0.0037],
  [0.0165, 0.0133, 0.0036],
  [0.0231, 0.0149, 0.0035],
  [0.0297, 0.0166, 0.0032],
  [0.0363, 0.0175, 0.0029],
  [0.0429, 0.0166, 0.0023],
  [0.0484, 0.0143, 0.0015],
  [0.0523, 0.0113, 0.0007],
];
// What makes the two sides differ, left and right: higher, further out, fuller, a longer tail, a higher arch.
const SIDES = [
  { side: 1, up: 0.0005, out: 0, full: 1, tail: 1, arch: 0.0004, seed: 101 },
  { side: -1, up: -0.0003, out: 0.0005, full: 0.93, tail: 0.965, arch: -0.0004, seed: 907 },
];
const STEP = 0.0004; // metres between two looks at the height of the face

const mix = (a, b, t) => a + (b - a) * t;
const unit = (v) => {
  const l = 1 / (Math.hypot(...v) || 1);
  return v.map((a) => a * l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ramp = (from, to, v) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

function lineOf({ side, up, out, tail, arch, full }, { at, apart }) {
  const size = apart / 0.0564;
  return LINE.map(([x, y, h], k) => {
    const t = k / (LINE.length - 1);
    return [
      at[0] + side * size * (x * mix(1, tail, t) + out),
      at[1] + size * (y + up + arch * Math.sin(Math.PI * Math.min(1, t * 1.25))),
      h * size * (0.5 + 0.5 * full),
    ];
  });
}
// t: 0 at the nose, 1 at the end of the tail
function along(line, t) {
  const u = Math.min(0.9999, Math.max(0, t)) * (line.length - 1),
    k = Math.floor(u);
  return line[k].map((v, a) => mix(v, line[k + 1][a], u - k));
}

// The front of the face around the brows, or where told in distances between the eyes, seen from in front: for a place (x, y) the triangle that lies there, and how much each of its corners counts.
export function frontOf({ points: x, faces }, parts, { at, apart }, room = { wide: 1.15, low: -0.1, high: 0.65 }) {
  const wide = room.wide * apart,
    x0 = at[0] - wide,
    y0 = at[1] + room.low * apart,
    W = Math.ceil((2 * wide) / STEP),
    H = Math.ceil(((room.high - room.low) * apart) / STEP),
    deep = new Float32Array(W * H).fill(-Infinity),
    which = new Int32Array(W * H).fill(-1);
  const corners = (f) => [faces[f], faces[f + 1], faces[f + 2]],
    shares = (f, px, py) => {
      const [a, b, c] = corners(f).map((i) => 3 * i),
        d = (x[b] - x[a]) * (x[c + 1] - x[a + 1]) - (x[c] - x[a]) * (x[b + 1] - x[a + 1]);
      if (d < 1e-12) return null; // it looks away
      const v = ((px - x[a]) * (x[c + 1] - x[a + 1]) - (x[c] - x[a]) * (py - x[a + 1])) / d,
        w = ((x[b] - x[a]) * (py - x[a + 1]) - (px - x[a]) * (x[b + 1] - x[a + 1])) / d;
      return [1 - v - w, v, w];
    };
  const list = [];
  for (const p of parts)
    for (let f = p.from; f < p.from + p.count; f += 3) {
      const c = corners(f).map((i) => 3 * i),
        xs = c.map((i) => (x[i] - x0) / STEP),
        ys = c.map((i) => (x[i + 1] - y0) / STEP);
      if (Math.max(...c.map((i) => x[i + 2])) < at[2] - 0.8 * apart) continue; // the back of the head
      const [a, b] = [Math.max(0, Math.ceil(Math.min(...xs))), Math.min(W - 1, Math.floor(Math.max(...xs)))],
        [d, e] = [Math.max(0, Math.ceil(Math.min(...ys))), Math.min(H - 1, Math.floor(Math.max(...ys)))];
      if (Math.max(...xs) < 0 || Math.min(...xs) > W || Math.max(...ys) < 0 || Math.min(...ys) > H) continue;
      list.push([p, f]);
      for (let j = d; j <= e; j++)
        for (let i = a; i <= b; i++) {
          const s = shares(f, x0 + i * STEP, y0 + j * STEP);
          if (!s || s.some((v) => v < -1e-4)) continue;
          const z = s.reduce((sum, v, k) => sum + v * x[c[k] + 2], 0);
          if (z > deep[i + W * j]) {
            deep[i + W * j] = z;
            which[i + W * j] = f;
          }
        }
    }
  return {
    list, // [part, face] of what lies there
    find(px, py) {
      const i = Math.round((px - x0) / STEP),
        j = Math.round((py - y0) / STEP);
      if (i < 0 || j < 0 || i >= W || j >= H || which[i + W * j] < 0) return null;
      const f = which[i + W * j],
        s = shares(f, px, py);
      return s && { of: corners(f), shares: s };
    },
  };
}

/* What the pipeline of the lashes needs, as lashesOf gives it, or null if the skin above the eyes is not found.
   mesh: { points, normals, faces }, parts: those of skin, face: { at, apart } from the eyes, hang: bones and weights, 8 numbers for each point */
export function browsOf(mesh, parts, face, hang) {
  const { points: x, normals } = mesh,
    front = frontOf(mesh, parts, face),
    size = face.apart / 0.0564,
    made = [];
  const on = (px, py) => {
    const hit = front.find(px, py);
    if (!hit) return null;
    const sum = (v) => [0, 1, 2].map((a) => hit.of.reduce((s, i, k) => s + hit.shares[k] * v[3 * i + a], 0));
    return { ...hit, at: sum(x), normal: unit(sum(normals)) };
  };
  for (const own of SIDES) {
    const chance = dice(own.seed),
      either = () => 2 * chance() - 1,
      line = lineOf(own, face),
      many = Math.round(HAIRS * own.full) + LOOSE;
    // Hairs that stand together lean together.
    const lean = Array.from({ length: 24 }, either);
    let tries = 0;
    for (let n = 0; n < many && tries < 40 * many; tries++) {
      const loose = n >= many - LOOSE,
        t = chance(),
        v = loose ? 1.6 * either() : 0.56 * (either() + either()); // across, 1 at the upper edge
      // It begins thinly, is densest before the arch and thins out in the tail.
      if (!loose && (Math.abs(v) > 1.1 || chance() > (0.25 + 0.75 * ramp(0, 0.2, t)) * (1 - 0.35 * ramp(0.55, 1, t)))) continue;
      const [cx, cy, h] = along(line, t),
        [nx, ny] = along(line, t + 0.02),
        [bx, by] = along(line, t - 0.02),
        l = 1 / (Math.hypot(nx - bx, ny - by) || 1),
        fx = (nx - bx) * l, // along the brow, outwards
        fy = (ny - by) * l,
        root = on(cx - own.side * fy * v * h, cy + own.side * fx * v * h);
      if (!root) continue;
      n++;
      // At the nose hairs stand up; further out they lie along the brow, those of the lower edge upwards and those of the upper edge downwards, so that they meet.
      const tuft = lean[Math.floor(t * 23.99)],
        angle =
          mix(mix(1.35, 0.62, ramp(0, 0.24, t)), 0.12, ramp(0.2, 0.75, t)) - 0.42 * v * ramp(0.05, 0.4, t) + 0.16 * tuft + (loose ? 0.45 : 0.17) * either(),
        bend = -(0.35 + 0.35 * chance()) * mix(1, 0.45, t) + 0.12 * either(), // towards the tail while it grows
        long = size * mix(mix(0.0058, 0.0088, ramp(0, 0.3, t)), 0.0052, ramp(0.55, 1, t)) * (0.68 + 0.5 * chance()) * (loose ? 0.6 : 1),
        thick = size * (loose ? 0.00003 : 0.00004 + 0.000028 * chance());
      const start = unit([fx, fy, 0].map((d, a) => d - root.normal[a] * (fx * root.normal[0] + fy * root.normal[1]))); // along the brow, on the skin
      let up = cross(root.normal, start);
      if (up[1] < 0) up = up.map((d) => -d);
      const path = [root.at.map((p, a) => p - 0.0002 * root.normal[a])],
        lift = 0.00025 + 0.0007 * chance(); // metres above the skin at its highest
      let here = root.at;
      for (let k = 1; k < PLACES; k++) {
        const u = k / (PLACES - 1),
          w = angle + bend * u,
          next = here.map((p, a) => p + ((Math.cos(w) * start[a] + Math.sin(w) * up[a]) * long) / (PLACES - 1)),
          skin = on(next[0], next[1]);
        // It follows the skin, and stands off a little.
        if (skin) {
          const off = skin.at.map((p, a) => p - next[a]).reduce((s, d, a) => s + d * skin.normal[a], 0);
          here = next.map((p, a) => p + off * skin.normal[a]);
          path.push(here.map((p, a) => p + lift * Math.sin(Math.min(1, 1.5 * u) * 1.57) * skin.normal[a]));
        } else {
          here = next;
          path.push(next.map((p, a) => p + lift * root.normal[a]));
        }
      }
      made.push({ root, path, thick, own: chance() });
    }
  }
  if (made.length < HAIRS) return null;

  const count = 2 * PLACES * made.length,
    more = new Float32Array(4 * count),
    hung = new Uint16Array(8 * count),
    lines = new Float32Array(6 * count),
    rest = new Float32Array(6 * count),
    faces = new Uint32Array(6 * (PLACES - 1) * made.length);
  made.forEach(({ root, path, thick, own }, n) => {
    // the bones of the three points around the root, the four that count most
    const pull = new Map();
    root.of.forEach((i, k) => {
      for (let b = 0; b < 4; b++)
        if (hang[8 * i + 4 + b]) pull.set(hang[8 * i + b], (pull.get(hang[8 * i + b]) || 0) + Math.max(0, root.shares[k]) * hang[8 * i + 4 + b]);
    });
    const four = [...pull].sort((a, b) => b[1] - a[1]).slice(0, 4),
      all = four.reduce((s, [, w]) => s + w, 0) || 1;
    for (let k = 0; k < PLACES; k++) {
      const u = k / (PLACES - 1),
        way = path[Math.min(k + 1, PLACES - 1)].map((p, a) => p - path[Math.max(k - 1, 0)][a]);
      for (let s = 0; s < 2; s++) {
        const c = 2 * (n * PLACES + k) + s;
        rest.set([...path[k], ...way], 6 * c);
        more.set([2 * s - 1, thick * (1 - 0.8 * ramp(0.35, 1, u)), u, own], 4 * c);
        four.forEach(([bone, w], b) => {
          hung[8 * c + b] = bone;
          hung[8 * c + 4 + b] = Math.round((w / all) * 65535);
        });
      }
      if (k < PLACES - 1) {
        const c = 2 * (n * PLACES + k);
        faces.set([c, c + 1, c + 2, c + 2, c + 1, c + 3], 6 * (n * (PLACES - 1) + k));
      }
    }
  });
  lines.set(rest);
  const home = Float32Array.from(made.flatMap(({ root }) => root.at)),
    last = new Float32Array(home.length);
  return {
    count,
    lashes: made.length,
    hang: hung,
    more,
    faces,
    lines,
    // Each hair goes where the skin at its root goes. False if none has moved since the last time.
    follow(now) {
      let moved = false;
      made.forEach(({ root }, n) => {
        for (let a = 0; a < 3; a++) {
          const by = root.of.reduce((s, i, k) => s + root.shares[k] * now[3 * i + a], 0) - home[3 * n + a];
          if (Math.abs(by - last[3 * n + a]) < 1e-7) continue;
          last[3 * n + a] = by;
          moved = true;
          for (let c = 2 * n * PLACES; c < 2 * (n + 1) * PLACES; c++) lines[6 * c + a] = rest[6 * c + a] + by;
        }
      });
      return moved;
    },
  };
}

// Where on a picture of W x H the places of the face are that count: [i, j, how much], and the box around them. list: from frontOf, covers: (x, y) on the face -> 0 to 1
export function spotsOf(list, { points: x, uv, faces }, W, H, covers) {
  const spots = [];
  let [l, t, r, b] = [W, H, 0, 0];
  for (const [, f] of list) {
    const c = [faces[f], faces[f + 1], faces[f + 2]];
    if (!c.some((i) => covers(x[3 * i], x[3 * i + 1]) > 0)) continue;
    const px = c.map((i) => uv[2 * i] * W),
      py = c.map((i) => uv[2 * i + 1] * H),
      d = (px[1] - px[0]) * (py[2] - py[0]) - (px[2] - px[0]) * (py[1] - py[0]);
    if (Math.abs(d) < 1e-6) continue;
    for (let j = Math.floor(Math.min(...py)); j <= Math.max(...py); j++)
      for (let i = Math.floor(Math.min(...px)); i <= Math.max(...px); i++) {
        const v = ((i + 0.5 - px[0]) * (py[2] - py[0]) - (px[2] - px[0]) * (j + 0.5 - py[0])) / d,
          w = ((px[1] - px[0]) * (j + 0.5 - py[0]) - (i + 0.5 - px[0]) * (py[1] - py[0])) / d;
        if (v < -0.02 || w < -0.02 || v + w > 1.02) continue;
        const at = [0, 1].map((a) => (1 - v - w) * x[3 * c[0] + a] + v * x[3 * c[1] + a] + w * x[3 * c[2] + a]),
          much = covers(...at);
        if (much > 0) {
          spots.push([i, j, much]);
          [l, t, r, b] = [Math.min(l, i), Math.min(t, j), Math.max(r, i), Math.max(b, j)];
        }
      }
  }
  return { spots, box: [l, t, r, b] };
}

/* The picture of the skin without the brows that are painted on it: what lies around them is carried across, with the grain of the forehead above. Gives a canvas, or the
   image itself if this part of the skin is not on it. shade: how much darker the skin under the hairs stays */
export function withoutBrows(image, { points: x, uv, faces }, parts, face, shade = 0.1) {
  const { list } = frontOf({ points: x, faces }, parts, face),
    lines = SIDES.map((s) => lineOf(s, face)),
    size = face.apart / 0.0564,
    [W, H] = [image.width, image.height];
  // How much of a brow lies at a place of the face: 1 on it, 0 beside it.
  const covers = (px, py) => {
    let best = 0;
    for (const line of lines)
      for (let k = 0; k < line.length - 1; k++) {
        const [a, b] = [line[k], line[k + 1]],
          dx = b[0] - a[0],
          dy = b[1] - a[1],
          t = Math.min(1, Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy))),
          off = Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy) - mix(a[2], b[2], t),
          wide = mix(0.0022, 0.0052, ramp(3, 6, k + t)) * size; // painted hairs of the tail lie further apart
        best = Math.max(best, 1 - ramp(wide, 1.6 * wide, off));
      }
    return best;
  };
  const { spots, box } = spotsOf(list, { points: x, uv, faces }, W, H, covers);
  if (!spots.length) return image;
  let [l, t, r, b] = box;
  const rim = Math.round(W / 40);
  [l, t] = [Math.max(0, l - rim), Math.max(0, t - rim)];
  const w = Math.min(W, r + rim) - l,
    h = Math.min(H, b + rim) - t,
    paper = new OffscreenCanvas(W, H),
    pen = paper.getContext('2d', { willReadFrequently: true });
  pen.drawImage(image, 0, 0);
  const sheet = pen.getImageData(l, t, w, h),
    { data } = sheet,
    much = new Float32Array(w * h);
  for (const [i, j, m] of spots) if (i >= l && j >= t && i < l + w && j < t + h) much[i - l + w * (j - t)] = Math.max(much[i - l + w * (j - t)], m);
  // Without dark hairs on it the picture has no brows, and stays as it is.
  {
    const light = (at) => data[4 * at] + data[4 * at + 1] + data[4 * at + 2],
      mean = (list) => list.reduce((sum, at) => sum + light(at) / list.length, 0),
      on = [],
      beside = [];
    much.forEach((m, at) => (m > 0.95 ? on.push(at) : m > 0 && m < 0.3 && beside.push(at)));
    const even = mean(beside);
    if (on.filter((at) => light(at) < 0.72 * even).length < 0.002 * on.length) return image;
  }
  // Smaller and smaller pictures of what is left; from the smallest one back, each fills the gaps of the next larger one.
  const levels = [{ w, h, c: new Float32Array(4 * w * h) }];
  for (let i = 0; i < w * h; i++) if (much[i] === 0) levels[0].c.set([data[4 * i], data[4 * i + 1], data[4 * i + 2], 1], 4 * i);
  while (Math.min(levels.at(-1).w, levels.at(-1).h) > 2) {
    const a = levels.at(-1),
      n = { w: Math.ceil(a.w / 2), h: Math.ceil(a.h / 2) };
    n.c = new Float32Array(4 * n.w * n.h);
    for (let j = 0; j < a.h; j++)
      for (let i = 0; i < a.w; i++) for (let k = 0; k < 4; k++) n.c[4 * ((i >> 1) + n.w * (j >> 1)) + k] += a.c[4 * (i + a.w * j) + k];
    for (let i = 0; i < n.w * n.h; i++) {
      const s = n.c[4 * i + 3];
      if (s > 0) for (let k = 0; k < 4; k++) n.c[4 * i + k] /= s;
    }
    levels.push(n);
  }
  const look = (p, u, v, k) => {
    const i = Math.min(p.w - 1.001, Math.max(0, u)),
      j = Math.min(p.h - 1.001, Math.max(0, v)),
      a = Math.floor(i),
      c = Math.floor(j),
      q = (m, n) => p.c[4 * (Math.min(p.w - 1, m) + p.w * Math.min(p.h - 1, n)) + k];
    return mix(mix(q(a, c), q(a + 1, c), i - a), mix(q(a, c + 1), q(a + 1, c + 1), i - a), j - c);
  };
  for (let n = levels.length - 2; n >= 0; n--) {
    const a = levels[n],
      small = levels[n + 1];
    for (let j = 0; j < a.h; j++)
      for (let i = 0; i < a.w; i++)
        if (!a.c[4 * (i + a.w * j) + 3]) {
          for (let k = 0; k < 3; k++) a.c[4 * (i + a.w * j) + k] = look(small, i / 2 - 0.25, j / 2 - 0.25, k);
        }
  }
  // The grain of the skin: what a piece of the forehead has beyond its own even colour.
  const [gw, gh] = [Math.round(W / 24), Math.round(W / 40)],
    gx = Math.round(l + w / 2 - gw / 2),
    gy = Math.max(0, t - Math.round(gh * 0.6)),
    grain = pen.getImageData(gx, gy, gw, gh).data,
    even = [0, 1, 2].map((k) => {
      const out = new Float32Array(gw * gh),
        R = 5;
      for (let j = 0; j < gh; j++)
        for (let i = 0; i < gw; i++) {
          let sum = 0,
            n = 0;
          for (let q = -R; q <= R; q += 2)
            for (let p = -R; p <= R; p += 2) {
              const a = Math.min(gw - 1, Math.max(0, i + p)),
                c = Math.min(gh - 1, Math.max(0, j + q));
              sum += grain[4 * (a + gw * c) + k];
              n++;
            }
          out[i + gw * j] = grain[4 * (i + gw * j) + k] - sum / n;
        }
      return out;
    });
  // there and back again, so that it has no seams
  const fold = (i, n) => {
    const m = i % (2 * n - 2);
    return m < n ? m : 2 * n - 2 - m;
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const m = much[i + w * j];
      if (!m) continue;
      const o = 4 * (i + w * j),
        g = fold(i, gw) + gw * fold(j, gh);
      for (let k = 0; k < 3; k++) data[o + k] = mix(data[o + k], levels[0].c[o + k] * (1 - shade * m * [0.8, 1, 1.05][k]) + even[k][g], m);
    }
  pen.putImageData(sheet, l, t);
  return paper;
}
