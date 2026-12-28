// A suit that is part of the model can give way to skin when somebody wears clothes over it, all but a zone that always stays covered. There is no skin under it
// in the file, so what is drawn there is plain skin that goes on from the skin at the old hem.
// The file says where the zone is, in the fourth number of the marks of the suit: how many centimetres a point is outside it, below 0 inside. It is kept as a
// byte, tenths of a centimetre from this one on, and read as 0 to 1.
import { places } from './mesh.js';

const EDGE = 55;
export const outside = (mark) => (255 * mark - EDGE) / 10;
export const outsideCode = /* wgsl */ `
fn outside(mark: f32) -> f32 { return (255 * mark - ${EDGE}) / 10; }   // centimetres
`;

export const mayBeBare = ({ from, count }, faces, marks) => faces.subarray(from, from + count).some((i) => outside(marks[4 * i + 3]) > 0);

// What somebody chose for the part that stays: { colour, grow }, both may be missing. Gives the colour (linear), 1 if there is one, and by how many centimetres the
// zone is larger than in the file. Never smaller: whatever is not a number above 0 counts as 0.
export function underwearOf(given, colourOf) {
  const colour = given?.colour ? Array.from(colourOf(given.colour)) : [],
    chosen = colour.length === 3 && colour.every((v) => v >= 0 && v <= 1),
    grow = typeof given?.grow === 'number' && given.grow > 0 ? Math.min(given.grow, 100) : 0;
  return { colour: chosen ? colour : [0, 0, 0], chosen: chosen ? 1 : 0, grow };
}

// suit: a part as { from, count }, skin: those with a picture; colourAt(part, corners, shares): the colour of the skin, three numbers, at a place in a triangle.
// Gives four numbers for each point: the colour of the skin, and how much it is like a picture there: 1 at the hem, less further in, where the spots that the
// picture would have are made up instead. null if no skin touches the suit.
export function skinUnder({ points: x, faces, marks }, suit, skin, colourAt) {
  const { to: place } = places(x), // the same place has the same number, whichever part a point belongs to
    spots = new Map(); // by place: { points, near: other spots and how far they are, hem, far, colour }
  const trianglesOf = function* ({ from, count }) {
    for (let f = from; f < from + count; f += 3) yield [faces[f], faces[f + 1], faces[f + 2]];
  };
  for (const corners of trianglesOf(suit)) {
    if (!corners.some((i) => outside(marks[4 * i + 3]) > 0)) continue;
    const three = corners.map((i) => {
      const p = place[i];
      if (!spots.has(p)) spots.set(p, { points: new Set(), near: new Map(), hem: 0, far: Infinity, colour: [0, 0, 0] });
      spots.get(p).points.add(i);
      return spots.get(p);
    });
    three.forEach((spot, k) => {
      for (const m of [(k + 1) % 3, (k + 2) % 3])
        spot.near.set(three[m], Math.hypot(...[0, 1, 2].map((a) => x[3 * corners[k] + a] - x[3 * corners[m] + a])));
    });
  }

  // The colour at the hem is that of the skin just beside it.
  for (const part of skin)
    for (const corners of trianglesOf(part))
      corners.forEach((i, k) => {
        const spot = spots.get(place[i]);
        if (!spot) return;
        const shares = [0.1, 0.1, 0.1];
        shares[k] = 0.8;
        colourAt(part, corners, shares).forEach((v, c) => (spot.colour[c] += v));
        spot.hem++;
        spot.far = 0;
      });
  const all = [...spots.values()];
  for (const spot of all) if (spot.hem) spot.colour = spot.colour.map((v) => v / spot.hem);

  // From there each place first takes the colour of the nearest one, and then all come to rest between their neighbours.
  for (let changed = true; changed;) {
    changed = false;
    for (const spot of all)
      for (const [other, long] of spot.near)
        if (other.far + long < spot.far - 1e-9) {
          spot.far = other.far + long;
          spot.colour = other.colour;
          changed = true;
        }
  }
  const reached = all.filter((spot) => spot.far < Infinity);
  if (!reached.length) return null;
  reached.forEach((spot, k) => (spot.number = k));
  const colours = Float64Array.from(reached.flatMap((spot) => spot.colour)),
    round = reached.map((spot) => (spot.hem ? [] : Array.from(spot.near.keys(), (other) => 3 * other.number)));
  // Each step goes further than the mean, then a third of the turns is enough.
  for (let turn = 0; turn < 50; turn++)
    for (let k = 0; k < round.length; k++)
      for (let c = 0; c < 3 && round[k].length; c++) {
        let sum = 0;
        for (const other of round[k]) sum += colours[other + c];
        colours[3 * k + c] += 1.7 * (sum / round[k].length - colours[3 * k + c]);
      }
  const out = new Float32Array((4 * x.length) / 3);
  reached.forEach((spot, k) => {
    for (const i of spot.points) out.set([...colours.subarray(3 * k, 3 * k + 3), Math.exp(-spot.far / 0.03)], 4 * i);
  });
  return out;
}
