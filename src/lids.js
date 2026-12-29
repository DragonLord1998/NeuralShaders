// Eyelids, for characters whose face has none that move. The shape of the face says where each eye is open; to close it, the rims turn
// round the middle of the eyeball until they meet, and the skin above follows; they also go along with an eye that looks up or down. Five bones for each eye do that: the upper lid, the upper lid half
// way, so that skin which hangs between it and the head does not cut through the ball, the lower lid, and the backs of both, which lie on the ball and only
// give way when an eye opens wider. They cost nothing while drawing.
import { frontOf } from './brows.js';
import { piecesOf } from './mesh.js';

const STEP = Math.PI / 90, // of the map of what covers an eye: two degrees
  SIDE = 40, // steps to each side,
  HIGH = 35, // and upwards and downwards
  ABOVE = 0.6, // radians over the upper rim that still move with it,
  BELOW = 0.35, // and under the lower one
  MEET = 0.14, // so much of the way is done by the lower lid
  OVER = 0.05, // radians that the upper one comes to lie over it
  FREE = 0.0004, // metres between the ball and a lid
  BEHIND = 0.0003, // skin that is not further from the ball than this belongs to the socket behind it
  LID = 0.0055, // up to here from the ball it is all lid, and none any more at twice of it
  FACE = 0.045, // metres round the middle of an eye
  LEAST = 0.12; // radians: an eye that is less open has no lids to close
// An eye that looks up or down takes its lids along: so much of its turn, the upper and the lower one, and so many radians at most, upwards and downwards
const ALONG = [0.8, 0.35],
  AT_MOST = [
    [0.25, 0.4],
    [0.1, 0.15],
  ];

const BONES = ['half', 'upper', 'lower', 'back_upper', 'back_lower'];

const [SHUT, STAY, OPEN] = [0.08, 0.04, 0.16], // seconds of a blink
  BETWEEN = [2, 8], // seconds from one to the next
  DROP = 2.2, // seconds until eyes are closed that fall shut,
  WAKE = 0.7; // and open again

const smooth = (t) => ((t = Math.max(0, Math.min(1, t))), t * t * (3 - 2 * t)),
  unsmooth = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : 0.5 - Math.sin(Math.asin(1 - 2 * v) / 3));
const MOVED = /eye_?lid|(upper|lower)_?lid|(^|[^a-z])lid/i; // names of bones that move lids already
// parts of a mesh are [name, first face, face after the last one]
const pointsOf = (mesh, parts) => [...new Set(parts.flatMap(([, from, to]) => [...mesh.faces.subarray(3 * from, 3 * to)]))];

// each lash as a list of points
function lashesOf(mesh, [, from, to]) {
  const faces = mesh.faces.subarray(3 * from, 3 * to),
    own = [...new Set(faces)],
    at = new Map(own.map((i, k) => [i, k])),
    points = Float32Array.from({ length: 3 * own.length }, (_, k) => mesh.points[3 * own[(k / 3) | 0] + (k % 3)]);
  return piecesOf({ points, faces: faces.map((i) => at.get(i)) }).map((piece) => piece.map((k) => own[k]));
}

// The lids of this mesh, or null if it has no eyes, or eyes with lids of their own. lids.mesh is the mesh with five more bones for each eye; the given one
// stays as it is.
export function lidsOf(mesh) {
  if (!mesh.joints?.length || !mesh.bones || !mesh.weights || !mesh.places || mesh.joints.some((name) => MOVED.test(name))) return null;
  const lids = new Lids(mesh);
  return lids.eyes.length ? lids : null;
}

class Lids {
  constructor(mesh) {
    this.eyes = []; // { c: middle of the eyeball, bone: that turns it, up: radians the upper lid turns, low: and the lower one, grow: how much larger they get }
    this.first = mesh.joints.length; // the number of the first new bone
    const x = mesh.points,
      balls = pointsOf(
        mesh,
        mesh.parts.filter(([name]) => /^(?!.*(lid|lash|brow)).*eye/i.test(name)),
      ),
      lashes = mesh.parts.filter(([name]) => /lash/i.test(name)).flatMap((p) => lashesOf(mesh, p)),
      skin = mesh.parts.filter(([name]) => !/eye(?!lid)|lash|cornea|iris|sclera|hair|brow/i.test(name));
    if (!balls.length) return;
    this.weights = Float32Array.from(mesh.weights);
    this.bones = Uint16Array.from(mesh.bones);
    const across = balls.reduce((s, i) => s + x[3 * i], 0) / balls.length;
    for (const side of [1, -1]) {
      const own = balls.filter((i) => (x[3 * i] - across) * side > 0);
      if (own.length < 8) return;
      const c = [0, 1, 2].map((k) => (Math.min(...own.map((i) => x[3 * i + k])) + Math.max(...own.map((i) => x[3 * i + k]))) / 2),
        far = own.map((i) => Math.hypot(...c.map((v, k) => x[3 * i + k] - v))).sort((a, b) => a - b),
        ball = far[far.length >> 1];
      if (!this.eye(mesh, skin, lashes, c, ball)) return void (this.eyes = []); // one eye alone is not closed
      const by = new Map();
      for (const i of own) for (let k = 0; k < 4; k++) by.set(mesh.bones[4 * i + k], (by.get(mesh.bones[4 * i + k]) || 0) + mesh.weights[4 * i + k]);
      this.eyes.at(-1).bone = [...by].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    }
    const { eyes, first } = this;
    this.mesh = {
      ...mesh,
      weights: this.weights,
      bones: this.bones,
      joints: [...mesh.joints, ...eyes.flatMap((_, k) => BONES.map((lid) => `lid_${lid}_${k}`))],
      places: Float32Array.from([...mesh.places, ...eyes.flatMap(({ c }) => BONES.flatMap(() => c))]),
      up: mesh.up && [...mesh.up, ...eyes.flatMap(() => BONES.map(() => this.head))],
    };
  }

  eye(mesh, skin, lashes, c, ball) {
    const { points: x, faces } = mesh,
      wide = 2 * SIDE + 1,
      tall = 2 * HIGH + 1,
      cover = new Float32Array(wide * tall); // how far the skin is from the middle of the eye in each direction
    const from = (i) => {
      const p = [x[3 * i] - c[0], x[3 * i + 1] - c[1], x[3 * i + 2] - c[2]],
        r = Math.hypot(...p);
      return { i, x: p[0], r, s: Math.asin(Math.max(-1, Math.min(1, p[0] / (r || 1)))), a: Math.atan2(p[1], p[2]), front: p[2] > 0.1 * r };
    };
    const away = (i) => Math.abs(x[3 * i] - c[0]) > FACE || Math.abs(x[3 * i + 1] - c[1]) > FACE || Math.abs(x[3 * i + 2] - c[2]) > FACE;
    const near = new Map(),
      at = (i) => (near.has(i) ? near.get(i) : (near.set(i, from(i)), near.get(i)));
    for (const [, first, last] of skin)
      for (let f = 3 * first; f < 3 * last; f += 3) {
        if (away(faces[f]) || away(faces[f + 1]) || away(faces[f + 2])) continue;
        const t = [at(faces[f]), at(faces[f + 1]), at(faces[f + 2])];
        if (t.some((p) => !p.front || p.r > FACE)) continue;
        // drawn into the map like a triangle of a picture
        const u = t.map((p) => p.s / STEP + SIDE),
          v = t.map((p) => p.a / STEP + HIGH),
          area = (u[1] - u[0]) * (v[2] - v[0]) - (u[2] - u[0]) * (v[1] - v[0]);
        if (Math.abs(area) < 1e-9) continue;
        for (let j = Math.max(0, Math.ceil(Math.min(...v))); j <= Math.min(tall - 1, Math.max(...v)); j++)
          for (let k = Math.max(0, Math.ceil(Math.min(...u))); k <= Math.min(wide - 1, Math.max(...u)); k++) {
            const q = ((k - u[0]) * (v[2] - v[0]) - (u[2] - u[0]) * (j - v[0])) / area,
              w = ((u[1] - u[0]) * (j - v[0]) - (k - u[0]) * (v[1] - v[0])) / area;
            if (q < -1e-6 || w < -1e-6 || q + w > 1 + 1e-6) continue;
            const r = t[0].r + q * (t[1].r - t[0].r) + w * (t[2].r - t[0].r);
            cover[j * wide + k] = Math.max(cover[j * wide + k], r);
          }
      }
    // the opening: in each column the longest piece in which the ball is in front of the skin
    const gaps = Array.from({ length: wide }, (_, k) => {
      let best = null,
        begin = -1;
      for (let j = 0; j <= tall; j++) {
        const open = j < tall && cover[j * wide + k] < ball + BEHIND;
        if (open && begin < 0) begin = j;
        if (open || begin < 0) continue;
        if (begin > 0 && j < tall && (!best || j - begin > best[1] - best[0])) best = [begin, j];
        begin = -1;
      }
      return best && best.map((j) => (j - 0.5 - HIGH) * STEP);
    });
    // only the piece round the middle belongs to the eye
    let [l, r] = [SIDE, SIDE];
    if (!gaps[SIDE]) return false;
    while (l > 0 && gaps[l - 1]) l--;
    while (r < wide - 1 && gaps[r + 1]) r++;
    const raw = (k) => {
        if (k >= l && k <= r) return gaps[k];
        const edge = gaps[k < l ? l : r],
          mid = (edge[0] + edge[1]) / 2;
        return [mid, mid];
      },
      even = Array.from({ length: wide }, (_, k) => [0, 1].map((e) => [-2, -1, 0, 1, 2].reduce((s, d) => s + raw(k + d)[e] / 5, 0))),
      rims = (s) => {
        const k = Math.max(0, Math.min(wide - 1.001, s / STEP + SIDE)),
          i = Math.floor(k);
        return [0, 1].map((e) => even[i][e] + (even[i + 1][e] - even[i][e]) * (k - i));
      };
    if (even[SIDE][1] - even[SIDE][0] < LEAST) return false;

    // how far each point turns: above 0 downwards with the upper lid, below 0 upwards with the lower one
    const turn = (p) => {
      const [low, up] = rims(p.s),
        gap = up - low,
        meet = low + MEET * gap;
      if (gap < 0.02 || !p.front || p.r > FACE) return 0;
      const upper = p.a >= (low + up) / 2,
        // brow and nose stay where they are
        much = smooth(1 - (upper ? (p.a - up) / ABOVE : (low - p.a) / BELOW)) * smooth(1 - (p.r - ball - LID) / LID);
      return (upper ? up - meet + OVER : low - meet) * much;
    };
    const turned = [];
    for (const p of near.values()) if (p.r > ball + BEHIND) turned.push([[p], turn(p)]); // the socket stays where it is, under the lids that close
    for (const piece of lashes) {
      if (away(piece[0])) continue;
      const all = piece.map(from),
        root = all.reduce((a, b) => (b.r < a.r ? b : a));
      turned.push([all, turn(root)]);
    }
    const most = Math.max(...turned.map(([, a]) => a)),
      least = Math.min(...turned.map(([, a]) => a)),
      bone = this.first + BONES.length * this.eyes.length,
      close = Math.min(...turned.filter(([, a]) => a > 0.2 * most).map(([[p]]) => p.r));
    for (const [points, a] of turned) {
      const t = a > 0 ? a / most : a / least;
      for (const { i } of points) {
        if (a > 0)
          this.hang(
            i,
            t < 0.5
              ? [[bone, 2 * t]]
              : [
                  [bone, 2 - 2 * t],
                  [bone + 1, 2 * t - 1],
                ],
          );
        else if (a < 0) this.hang(i, [[bone + 2, t]]);
      }
    }
    for (const p of near.values()) {
      if (p.r > ball + BEHIND || !p.front) continue;
      const [low, up] = rims(p.s),
        upper = p.a >= (low + up) / 2,
        much = up - low < 0.02 ? 0 : smooth(1 - (upper ? (p.a - up) / ABOVE : (low - p.a) / BELOW));
      if (much) this.hang(p.i, [[bone + (upper ? 3 : 4), much]]);
    }
    // a point between two bones comes a little closer to the ball than on either of them
    this.eyes.push({ c, up: most, low: -least, grow: Math.max(1, (ball + FREE) / (close * Math.cos(most / 4))) });
    return true;
  }

  // a point follows these bones, and with what is left of it the ones it had
  hang(i, more) {
    const { bones, weights } = this,
      had = [0, 1, 2, 3].map((k) => [bones[4 * i + k], weights[4 * i + k]]).sort((a, b) => b[1] - a[1]),
      kept = had.slice(0, 4 - more.length),
      left = 1 - more.reduce((s, [, w]) => s + w, 0),
      sum = kept.reduce((s, [, w]) => s + w, 0) || 1;
    this.head ??= had[0][0];
    [...more, ...kept.map(([b, w]) => [b, (w / sum) * left])].forEach(([b, w], k) => ((bones[4 * i + k] = b), (weights[4 * i + k] = w)));
  }

  // How far this eye looks down, seen from the head, in radians; an eye without a bone of its own always looks straight ahead.
  down({ bone }, m) {
    if (bone === this.head) return 0;
    const h = 12 * this.head,
      e = 12 * bone,
      [x, y, z] = [0, 1, 2].map((a) => m[e + 2] * m[h + a] + m[e + 6] * m[h + 4 + a] + m[e + 10] * m[h + 8 + a]); // it was made looking along z
    return Math.atan2(-y, Math.hypot(x, z));
  }

  // matrices: 12 numbers for each bone, with room for the lids behind those of the file. closed: 0 open to 1
  turn(matrices, closed) {
    const h = 12 * this.head;
    this.eyes.forEach((eye, k) => {
      const { c, up, low, grow } = eye,
        down = this.down(eye, matrices),
        [upper, lower] = [0, 1].map(
          (l) => up * closed * (1 - l) - low * closed * l + (1 - closed) * Math.max(-AT_MOST[l][0], Math.min(AT_MOST[l][1], ALONG[l] * down)),
        ),
        far = Math.max(closed, Math.min(1, Math.max(0, upper / up)));
      [upper / 2, upper, lower, Math.min(0, upper), Math.max(0, lower)].forEach((angle, lid) => {
        const g = 1 + (grow - 1) * far,
          cos = g * Math.cos(angle),
          sin = g * Math.sin(angle),
          o = 12 * (this.first + BONES.length * k + lid);
        for (let q = 0; q < 12; q += 4) {
          const [x, y, z, w] = matrices.subarray(h + q, h + q + 4),
            ny = y * cos + z * sin, // first round the middle of the eye, from side to side, and then like the head
            nz = z * cos - y * sin;
          matrices.set([x, ny, nz, w + y * c[1] + z * c[2] - ny * c[1] - nz * c[2]], o + q);
        }
      });
    });
  }
}

// How far the eyes are closed: where they are told to be, and a blink now and then.
export class Blink {
  constructor(dice = Math.random) {
    Object.assign(this, { dice, on: false, goal: 0, within: undefined, far: 0, wait: BETWEEN[0], since: 9 });
  }

  // closed: 0 open to 1, blink: does it blink by itself, within: seconds from open to closed; without it eyes fall shut slowly and open sooner. 0: at once
  set({ closed, blink, within }) {
    if (closed !== undefined) this.goal = unsmooth(closed);
    if (blink !== undefined) this.on = blink;
    this.within = within;
  }

  // dt: seconds since the last picture. Gives 0 open to 1 closed
  step(dt) {
    const { far, goal, within } = this;
    if (far !== goal || goal === 1) {
      const by = within === 0 ? 1 : dt / (within ?? (goal > far ? DROP : WAKE));
      this.far = goal > far ? Math.min(goal, far + by) : Math.max(goal, far - by);
      this.since = 9; // nobody blinks meanwhile, nor right after it
      this.wait = BETWEEN[0];
      return smooth(this.far);
    }
    if (!this.on) return smooth(far);
    this.wait -= dt;
    this.since += dt;
    if (this.wait < 0) {
      this.wait = BETWEEN[0] + (BETWEEN[1] - BETWEEN[0]) * this.dice() ** 2;
      this.since = 0;
    }
    const t = this.since,
      shut = t < SHUT ? smooth(t / SHUT) : t < SHUT + STAY ? 1 : smooth(1 - (t - SHUT - STAY) / OPEN);
    return far ? smooth(far) + (1 - smooth(far)) * shut : shut;
  }
}

/* How the open lids lie over the eyeballs, written to marks (four numbers for each point of an eye): metres to the upper lid and to the lower one, below 0 under them, how near the inner
   corner and the outer one are: 1 in it, 0 where the white is free of it, and on beyond both, so that it can be read between two points. mesh: { points, faces }, skins and eyes: their parts,
   face: { at, apart }
   Gives follow(turns): the eyes turn, the lids do not. turns(i): 12 numbers, how the bone of point i stands to the head, or null. False if no eye has turned since. */
export function underLids({ points: x, faces }, skins, eyes, face, marks) {
  const front = frontOf({ points: x, faces }, skins, face, { wide: 1, low: -0.35, high: 0.35 }),
    step = 0.00025,
    far = 0.016,
    balls = [];
  const covered = (px, py, z) => {
    const hit = front.find(px, py);
    return hit && hit.of.reduce((s, i, k) => s + hit.shares[k] * x[3 * i + 2], 0) > z;
  };
  for (const p of eyes) {
    const own = [...new Set(faces.subarray(p.from, p.from + p.count))];
    for (const side of [1, -1]) {
      const ball = own.filter((i) => (x[3 * i] - face.at[0]) * side > 0);
      if (!ball.length) continue;
      const lo = [0, 1].map((a) => ball.reduce((s, i) => Math.min(s, x[3 * i + a]), Infinity)),
        hi = [0, 1, 2].map((a) => ball.reduce((s, i) => Math.max(s, x[3 * i + a]), -Infinity)),
        mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2],
        R = (hi[0] - lo[0]) / 2,
        behind = hi[2] - R;
      const z = (px, py) => behind + Math.sqrt(Math.max(0, R * R - (px - mid[0]) ** 2 - (py - mid[1]) ** 2)); // the front of the ball
      // The gap between the lids at each place across, and where it ends.
      const gapAt = (px) => {
        let best = null,
          from = null;
        for (let py = mid[1] - R; py <= mid[1] + R; py += step) {
          const free = !covered(px, py, z(px, py) - 0.0004);
          if (free && from === null) from = py;
          if ((!free || py + step > mid[1] + R) && from !== null) {
            if (!best || py - from > best[1] - best[0]) best = [from, py];
            from = null;
          }
        }
        return best && best[1] - best[0] > 0.0006 ? best : null;
      };
      const gaps = [[], []]; // inwards and outwards
      gaps.forEach((list, way) => {
        for (let k = 0; k * step < R; k++) {
          const g = gapAt(mid[0] + (way ? side : -side) * k * step);
          if (!g) break;
          list.push(g);
        }
      });
      const [inner, outer] = gaps.map((list) => Math.max(0, list.length - 1) * step);
      const mark = (i, px, py) => {
        const out = (px - mid[0]) * side,
          list = gaps[out < 0 ? 0 : 1],
          k = Math.min(Math.max(0, list.length - 1), Math.abs(out) / step),
          [a, b] = [list[Math.floor(k)], list[Math.ceil(k)]],
          g = a ? a.map((v, e) => v + (b[e] - v) * (k - Math.floor(k))) : [mid[1], mid[1]];
        marks[4 * i] = Math.min(far, Math.max(-far, g[1] - py));
        marks[4 * i + 1] = Math.min(far, Math.max(-far, py - g[0]));
        marks[4 * i + 2] = 1 - (inner + out) / 0.0055;
        marks[4 * i + 3] = 1 - (outer - out) / 0.0065;
      };
      for (const i of ball) mark(i, x[3 * i], x[3 * i + 1]);
      balls.push({ ball, mark, last: null });
    }
  }
  return (turns) => {
    let moved = false;
    for (const b of balls) {
      const m = turns(b.ball[0]);
      if (!m || (b.last || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]).every((v, k) => Math.abs(v - m[k]) < 1e-4)) continue;
      b.last = Array.from(m);
      moved = true;
      for (const i of b.ball) {
        const [px, py, pz] = [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
        b.mark(i, m[0] * px + m[1] * py + m[2] * pz + m[3], m[4] * px + m[5] * py + m[6] * pz + m[7]);
      }
    }
    return moved;
  };
}
