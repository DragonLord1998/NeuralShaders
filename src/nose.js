// The crease beside the nose. Where it is painted on the skin away from the fold that the face has, it looks like a red ring on the cheek. Here what the pictures show
// there is brought to the fold: the places on the pictures move, so that colour, height, roughness and shine go together, and neither face nor files change. What is
// painted as shade is made weaker as well, since the light of the scene shades the fold itself.
import { frontOf, spotsOf } from './brows.js';

// For eyes 56.4 mm apart, in mm: the fold of the face, outwards from the middle and down from the eyes; from there to the painted crease, out and down;
// how far towards the tip of the nose the skin gives way. Worked out for Alex, from the lowest place upwards.
const FOLD = [
  [10.4, 43.0, 3.1, -0.4, 3.2],
  [11.6, 41.7, 2.9, 0, 3.6],
  [12.8, 40.6, 2.7, 0, 4.4],
  [13.5, 39.0, 2.7, 0, 5.4],
  [14.1, 36.6, 2.6, 0, 6.5],
  [14.0, 34.4, 2.5, 0, 7],
  [13.6, 32.2, 2.3, 0, 7],
  [12.9, 30.2, 1.9, 0, 7],
  [11.6, 28.0, 0.9, 0, 7],
];
const CHEEK = 13, // mm outwards over which it fades
  ENDS = 5; // and beyond the two ends

const ROOM = { wide: 0.7, low: -1, high: -0.2 }; // where the nose is, in distances between the eyes

const mix = (a, b, t) => a + (b - a) * t;
const fade = (t) => (t >= 1 ? 0 : t <= 0 ? 1 : 1 - t * t * (3 - 2 * t));

// The numbers of FOLD so far down, and how far that is beyond its ends.
function foldAt(y) {
  const down = Math.min(FOLD[0][1], Math.max(FOLD.at(-1)[1], y)),
    k = Math.min(
      FOLD.length - 2,
      FOLD.findIndex((_, i) => i === FOLD.length - 1 || down >= FOLD[i + 1][1]),
    ),
    t = (FOLD[k][1] - down) / (FOLD[k][1] - FOLD[k + 1][1]);
  return { of: FOLD[k].map((v, i) => mix(v, FOLD[k + 1][i], t)), beyond: Math.abs(y - down) };
}
// How far a place (mm outwards, mm down) looks aside for its colour.
export function asideAt(x, y) {
  const { of, beyond } = foldAt(y),
    off = x - of[0],
    much = fade(off > 0 ? off / CHEEK : -off / of[4]) * fade(beyond / ENDS);
  return [of[2] * much, of[3] * much];
}
// mm to the fold
function away(x, y) {
  let least = Infinity;
  for (let k = 0; k < FOLD.length - 1; k++) {
    const [a, b] = [FOLD[k], FOLD[k + 1]],
      [dx, dy] = [b[0] - a[0], b[1] - a[1]],
      t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
    least = Math.min(least, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
  }
  return least;
}

/* Changes uv and gives true, or false if no such crease is painted there.
   mesh: { points, faces, uv }, parts: those of skin with this picture, face: { at, apart } from the eyes, colour: (u, v) -> [r, g, b] of the picture */
export function creaseToFold({ points: x, faces, uv }, parts, face, colour) {
  const mm = face.apart / 56.4,
    front = frontOf({ points: x, faces }, parts, face, ROOM),
    on = (out, down, side) => {
      const hit = front.find(face.at[0] + side * out * mm, face.at[1] - down * mm);
      return hit && [0, 1].map((a) => hit.of.reduce((s, i, k) => s + hit.shares[k] * uv[2 * i + a], 0));
    };
  // Is it there? A line darker than the skin on both sides of it.
  for (const side of [1, -1]) {
    let [line, beside] = [0, 0];
    for (const [fx, fy, dx, dy] of FOLD.slice(1, 6)) {
      const light = (out) => {
        const at = on(fx + dx + out, fy + dy, side);
        return at ? colour(...at).reduce((s, v) => s + v / 3, 0) : NaN;
      };
      line += light(0);
      beside += Math.min(light(4), light(-3));
    }
    if (!(line < 0.93 * beside)) return false;
  }
  const from = uv.slice(),
    told = new Set();
  for (const [, f] of front.list)
    for (const i of [faces[f], faces[f + 1], faces[f + 2]]) {
      if (told.has(i)) continue;
      told.add(i);
      const side = Math.sign(x[3 * i] - face.at[0]) || 1,
        out = Math.abs(x[3 * i] - face.at[0]) / mm,
        down = (face.at[1] - x[3 * i + 1]) / mm,
        [ax, ay] = asideAt(out, down);
      if (!ax && !ay) continue;
      const here = on(out, down, side),
        there = on(out + ax, down + ay, side);
      if (here && there) for (let a = 0; a < 2; a++) from[2 * i + a] = uv[2 * i + a] + there[a] - here[a];
    }
  uv.set(from);
  return true;
}

/* The picture with less of the painted shade along the fold, once uv is as creaseToFold leaves it. Pores and spots stay. Gives a canvas.
   much: how much of the shade goes, 0 to 1 */
export function withoutShade(image, mesh, parts, face, much = 0.5) {
  const mm = face.apart / 56.4,
    [W, H] = [image.width, image.height],
    { list } = frontOf(mesh, parts, face, ROOM),
    reach = 5, // mm
    where = (px, py) => [Math.abs(px - face.at[0]) / mm, (face.at[1] - py) / mm];
  const { spots, box } = spotsOf(list, mesh, W, H, (px, py) => fade(away(...where(px, py)) / reach));
  return spots.length ? lifted(image, spots, box, { much }) : image;
}

/* The picture with dark places made as light as the skin around them, or as the places of like: { spots, box }. What is finer than step pixels stays. Gives a canvas.
   spots, box: from spotsOf, much: how much of the shade goes, 0 to 1 */
export function lifted(image, spots, box, { much, like, step = image.width / 400 }) {
  const [W, H] = [image.width, image.height],
    around = like ? box.map((v, k) => (k < 2 ? Math.min : Math.max)(v, like.box[k])) : box;
  step = Math.max(1, Math.round(step));
  const [l, t] = [Math.max(0, around[0] - 2 * step), Math.max(0, around[1] - 2 * step)],
    [w, h] = [Math.min(W, around[2] + 2 * step + 1) - l, Math.min(H, around[3] + 2 * step + 1) - t],
    paper = new OffscreenCanvas(W, H),
    pen = paper.getContext('2d', { willReadFrequently: true });
  pen.drawImage(image, 0, 0);
  const sheet = pen.getImageData(l, t, w, h),
    { data } = sheet,
    [a, b] = [Math.ceil(w / step), Math.ceil(h / step)],
    sum = new Float32Array(4 * a * b);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const o = 4 * (Math.floor(i / step) + a * Math.floor(j / step));
      for (let k = 0; k < 3; k++) sum[o + k] += data[4 * (i + w * j) + k];
      sum[o + 3]++;
    }
  const cell = (i, j, k) => {
      const o = 4 * (Math.min(a - 1, Math.max(0, i)) + a * Math.min(b - 1, Math.max(0, j)));
      return sum[o + k] / sum[o + 3];
    },
    smooth = (i, j, k) => {
      const [u, v] = [(i + 0.5) / step - 0.5, (j + 0.5) / step - 0.5],
        [m, n] = [Math.floor(u), Math.floor(v)];
      return mix(mix(cell(m, n, k), cell(m + 1, n, k), u - m), mix(cell(m, n + 1, k), cell(m + 1, n + 1, k), u - m), v - n);
    };
  // The skin around it: what lies at the rim of the reach.
  const even = [0, 0, 0];
  let all = 0;
  const most = new Map();
  for (const [i, j, m] of spots) most.set(i + W * j, Math.max(m, most.get(i + W * j) || 0));
  for (const [i, j, m] of like ? like.spots : spots) {
    if (!like && m > 0.1) continue;
    for (let k = 0; k < 3; k++) even[k] += data[4 * (i - l + w * (j - t)) + k];
    all++;
  }
  if (!all) return image;
  for (const [at, m] of most) {
    const [i, j] = [(at % W) - l, Math.floor(at / W) - t];
    if (i < 0 || j < 0 || i >= w || j >= h) continue;
    for (let k = 0; k < 3; k++) {
      const more = even[k] / all / Math.max(1, smooth(i, j, k)); // only shade goes, light places stay
      data[4 * (i + w * j) + k] *= 1 + much * m * (Math.min(2, Math.max(1, more)) - 1);
    }
  }
  pen.putImageData(sheet, l, t);
  return paper;
}
