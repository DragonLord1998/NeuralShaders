// Lips that a face has too thin. On Alex the red of the upper lip turns under right below its edge, so it looks at the floor: from in front it is a dark, flat band. Here,
// when a character is made, both lips come forward and the upper one gets a round front, and what is painted dark there gets lighter. The files stay as they are.
import { frontOf, spotsOf } from './brows.js';
import { places } from './mesh.js';
import { lifted } from './nose.js';

// For eyes 56.4 mm apart, in mm: outwards from the middle; down from the eyes to the edge of the upper lip, to where the lips meet, to the edge of the lower lip;
// how far the face stands out there, before the eyes' middle. Worked out for Alex.
const LINES = [
  [0, 54.0, 59.0, 67.2, 27.8],
  [6, 53.2, 58.7, 67.0, 26.8],
  [12, 54.6, 58.3, 64.8, 23.0],
  [18, 56.6, 58.1, 60.2, 18.6],
  [22, 57.8, 58.4, 59.4, 15.0],
];
const UPPER = 3.3, // mm forward, most where the lips meet
  LOWER = 2.0,
  CORNER = [21.5, 58.4], // mm outwards, mm down from the eyes: the corner of the mouth
  END = 20; // mm from the middle, there it is over

const mix = (a, b, t) => a + (b - a) * t;
const ramp = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function linesAt(out) {
  const k = Math.max(0, Math.min(LINES.length - 2, LINES.findIndex((l) => l[0] > out) - 1)),
    t = out > LINES.at(-1)[0] ? 1 : (out - LINES[k][0]) / (LINES[k + 1][0] - LINES[k][0]);
  return LINES[k].map((v, i) => mix(v, LINES[k + 1][i], t));
}
/* How far a place moves, [forward, down] in mm. out, down: where it is, before: how far it stands out before the eyes' middle, upper: which lip */
export function lipMoves(out, down, before, upper) {
  if (out >= END) return [0, 0];
  const [, top, line, low, front] = linesAt(out),
    much = (1 - ramp(0.35 * END, END, out)) * ramp(front - 10.2, front - 6.5, before);
  if (upper) {
    const t = (line - down) / (line - top); // 0 where the lips meet, 1 at the edge
    return [much * UPPER * (1 - ramp(0, 1.25, t)), much * 0.5 * (1 - ramp(0, 0.5, t))];
  }
  const t = (down - line) / (low - line);
  return [much * LOWER * (1 - ramp(0.55, 1.45, t)), 0];
}

// How much a place is hidden where the lips meet: no room is mirrored there, or it would be seen as a grey line between them.
function tuckedAt(out, down) {
  const [, top, line, low] = linesAt(out),
    t = down < line ? (line - down) / (line - top) : (down - line) / (low - line);
  return (1 - ramp(0.05, 0.3, t)) * (1 - ramp(19, 23, out));
}

/* Moves the points of thin lips forward, and turns normals and lets in light with them. Gives true, or false if this face has none and stays as it is.
   mesh: { points, normals, faces }, parts: those of skin, face: { at, apart } from the eyes, marks: for each point four numbers, the first how much it is lip,
   shapes: lists with for each point four numbers, the third how much of the room it sees, remake: from normalMaker */
export function fullerLips({ points: x, normals, faces }, parts, face, marks, shapes, remake) {
  const mm = face.apart / 56.4,
    front = frontOf({ points: x, faces }, parts, face, { wide: 0.5, low: -1.4, high: -0.8 }),
    at = (down) => {
      const hit = front.find(face.at[0] + 0.3 * mm, face.at[1] - down * mm);
      const of = (from, n, a) => hit.of.reduce((s, i, k) => s + hit.shares[k] * from[n * i + a], 0);
      return hit ? { before: (of(x, 3, 2) - face.at[2]) / mm, lip: of(marks, 4, 0) } : { before: 0, lip: -1 };
    },
    [skin, edge, red, chin] = [50, 54, 58.3, 70.5].map(at);
  // Is it such a lip? Red between here and there, and falling back by more than half of its height.
  if (skin.lip < 0 || skin.lip > 0.3 || red.lip < 0.8 || chin.lip < 0 || chin.lip > 0.3 || edge.before - red.before < 2.2) return false;
  const was = remake(x),
    moved = new Map();
  for (const [, f] of front.list)
    for (const i of [faces[f], faces[f + 1], faces[f + 2]]) {
      if (moved.has(i)) continue;
      const out = Math.abs(x[3 * i] - face.at[0]) / mm,
        down = (face.at[1] - x[3 * i + 1]) / mm,
        line = linesAt(out)[2],
        upper = down < line + 0.8 && was[3 * i + 1] < (down < line - 2 ? 1 : 0); // near the line the upper one looks down and the lower one up
      if (!upper && down < line - 1.5) moved.set(i, [0, 0, false, 0]); // inside the mouth, or the skin above it
      else moved.set(i, [...lipMoves(out, down, (x[3 * i + 2] - face.at[2]) / mm, upper), upper, tuckedAt(out, down)]);
    }
  for (const [i, [forward, down, upper, tucked]] of moved) {
    x[3 * i + 2] += forward * mm;
    x[3 * i + 1] -= down * mm;
    for (const s of shapes) s[4 * i + 2] = mix(s[4 * i + 2], upper ? 0.95 : s[4 * i + 2], (0.8 * forward) / UPPER) * (1 - 0.8 * tucked);
  }
  // What the file says of the normals stays, turned by as much as the faces have turned.
  const now = remake(x);
  for (let i = 0; i < x.length; i += 3) {
    const by = [0, 1, 2].map((a) => now[i + a] - was[i + a]);
    if (Math.hypot(...by) < 1e-4) continue;
    const n = by.map((v, a) => v + normals[i + a]),
      l = Math.hypot(...n) || 1;
    n.forEach((v, a) => (normals[i + a] = v / l));
  }
  evenNormals({ points: x, normals, faces }, front.list, moved);
  return true;
}

// Points lie 3 mm apart on a lip that turns by 90 degrees within 5: without this the light on it ends in teeth. moved: point -> [forward, down, whether it is the upper lip, how much it is hidden]
function evenNormals({ points, normals, faces }, list, moved) {
  const { to } = places(points),
    beside = new Map(); // place -> the places around it
  for (const [, f] of list)
    for (let k = 0; k < 3; k++) {
      const a = to[faces[f + k]];
      if (!beside.has(a)) beside.set(a, new Set());
      beside.get(a).add(to[faces[f + ((k + 1) % 3)]]).add(to[faces[f + ((k + 2) % 3)]]);
    }
  let now = new Map([...moved.keys()].map((i) => [to[i], [0, 1, 2].map((a) => normals[3 * i + a])]));
  const much = new Map([...moved].map(([i, [forward]]) => [to[i], Math.min(1, forward / 0.6)]));
  for (let round = 0; round < 8; round++)
    now = new Map(
      [...now].map(([at, n]) => {
        const around = [...beside.get(at)].map((b) => now.get(b)),
          sum = n.map((v, a) => mix(v, around.reduce((s, m) => s + m[a] / around.length, 0), 0.6 * much.get(at))),
          l = Math.hypot(...sum) || 1;
        return [at, sum.map((v) => v / l)];
      }),
    );
  for (const [i, [forward]] of moved) if (forward > 0) normals.set(now.get(to[i]), 3 * i);
}

/* The picture with a lighter upper lip and lighter corners of the mouth, and without most of the dark line where the lips meet; lines and pores of the lip stay. Gives a canvas.
   mesh as fullerLips leaves it */
export function lighterLips(image, mesh, parts, face, much = 0.9) {
  const mm = face.apart / 56.4,
    { list } = frontOf(mesh, parts, face, { wide: 0.5, low: -1.4, high: -0.8 }),
    place = (px, py) => [Math.abs(px - face.at[0]) / mm, (face.at[1] - py) / mm],
    red = (px, py) => {
      const [out, down] = place(px, py),
        [, top, line, low] = linesAt(out);
      return [out, (down - line) / (down < line ? line - top : low - line)]; // -1 at the edge above, 0 where they meet, 1 at the edge below
    },
    { spots, box } = spotsOf(list, mesh, image.width, image.height, (px, py) => {
      const [out, t] = red(px, py);
      return (1 - ramp(15, 21, out)) * ramp(-1.05, -0.6, t) * (1 - ramp(0.1, 0.45, t));
    }),
    lower = spotsOf(list, mesh, image.width, image.height, (px, py) => {
      const [out, t] = red(px, py);
      return +(out < 10 && t > 0.45 && t < 0.8);
    });
  if (!spots.length || !lower.spots.length) return image;
  const lips = lifted(image, spots, box, { much, like: lower, step: image.width / 1000 }),
    // The corners are painted nearly black. They become as light as the cheek beside them, not wholly, as there is a fold.
    far = (px, py) => {
      const [out, down] = place(px, py);
      return [Math.hypot(out - CORNER[0], down - CORNER[1]), out];
    },
    corner = spotsOf(list, mesh, image.width, image.height, (px, py) => 1 - ramp(2.2, 5.5, far(px, py)[0])),
    cheek = spotsOf(list, mesh, image.width, image.height, (px, py) => {
      const [away, out] = far(px, py);
      return +(out > CORNER[0] && away > 5 && away < 8);
    });
  return cheek.spots.length ? lifted(lips, corner.spots, corner.box, { much: 0.5, like: cheek, step: image.width / 1000 }) : lips;
}
