// Where sweat gathers to beads first: on brow, nose, upper lip, neck and chest. For each point of the skin 1 there and less elsewhere.
const ELSEWHERE = 0.35;
const ramp = (x, a, b) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// 1 between a and b, and down to 0 over `soft` on both sides
const within = (x, a, b, soft) => ramp(x, a - soft, a) * (1 - ramp(x, b, b + soft));

// x, normals: of the mesh as it was made, looking along z; marks: its lips; face: { at, apart } of the eyes, neck: where its bone begins, both if known
export function sweatPlaces({ x, normals, marks }, { face, neck }) {
  const n = x.length / 3,
    out = new Float32Array(n).fill(1);
  if (!face && !neck) return out; // not known where it is
  let lips = 0,
    mouth = 0;
  for (let i = 0; i < n; i++)
    if (marks[4 * i] > 0.5) {
      lips++;
      mouth += x[3 * i + 1];
    }
  const eyes = face?.at,
    a = face?.apart || 0.06; // the measure of a face, metres
  mouth = lips ? mouth / lips : eyes && eyes[1] - 1.1 * a;
  for (let i = 0; i < n; i++) {
    const [px, py, pz] = [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
    let much = 0;
    if (eyes) {
      const side = Math.abs(px - eyes[0]) / a,
        up = (py - eyes[1]) / a,
        front = ramp((pz - eyes[2]) / a, -0.7, -0.2),
        nose = (py - mouth) / Math.max(eyes[1] - mouth, 1e-6); // 0 at the mouth, 1 at the eyes
      much = front * Math.max(within(up, 0.45, 1.25, 0.2) * (1 - ramp(side, 0.7, 1.1)), within(nose, 0.12, 0.85, 0.1) * (1 - ramp(side, 0.22, 0.42)));
    }
    if (neck) {
      // up to the chin, and down over the part of the chest that shows above most clothes
      const high = within(py, neck[1] - 2 * a, eyes ? mouth - 0.6 * a : neck[1] + a, 0.03) * (1 - ramp(Math.abs(px - neck[0]), 0.09, 0.14));
      much = Math.max(much, high * ramp(normals[3 * i + 2], -0.6, 0.1));
    }
    out[i] = ELSEWHERE + (1 - ELSEWHERE) * much;
  }
  return out;
}
