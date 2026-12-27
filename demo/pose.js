// Moves the bones of a character for the demo. A real app takes its poses from an engine; the shaders only want the matrices.

const times = (a, b) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j]));
const turned = (m, v) => [0, 1, 2].map((i) => m[3 * i] * v[0] + m[3 * i + 1] * v[1] + m[3 * i + 2] * v[2]);
// a turn by an axis whose length is the angle
function turnOf([x, y, z]) {
  const l = Math.hypot(x, y, z);
  if (l < 1e-9) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const c = Math.cos(l),
    s = Math.sin(l) / l,
    k = (1 - c) / (l * l);
  return [
    c + k * x * x,
    k * x * y - s * z,
    k * x * z + s * y,
    k * x * y + s * z,
    c + k * y * y,
    k * y * z - s * x,
    k * x * z - s * y,
    k * y * z + s * x,
    c + k * z * z,
  ];
}

// turns: { role: [x, y, z] }, each about the place where the bone begins, seen from the bone it hangs on. Gives J x 12 numbers for character.pose().
export function poseOf({ places, up, joints, extras }, turns) {
  const roles = extras.neural_character?.roles || {},
    many = joints.length,
    turn = new Array(many),
    at = new Array(many),
    out = new Float32Array(12 * many),
    own = new Map(Object.entries(turns).map(([role, v]) => [joints.indexOf(roles[role] ?? role), v]));
  const place = (j) => [places[3 * j], places[3 * j + 1], places[3 * j + 2]];
  const settle = (j) => {
    if (turn[j]) return;
    const a = up[j],
      me = turnOf(own.get(j) || [0, 0, 0]);
    if (a < 0) [turn[j], at[j]] = [me, place(j)];
    else {
      settle(a);
      const d = turned(
        turn[a],
        place(j).map((v, k) => v - place(a)[k]),
      );
      turn[j] = times(turn[a], me);
      at[j] = at[a].map((v, k) => v + d[k]);
    }
    const back = turned(turn[j], place(j));
    for (let r = 0; r < 3; r++) out.set([...turn[j].slice(3 * r, 3 * r + 3), at[j][r] - back[r]], 12 * j + 4 * r);
  };
  for (let j = 0; j < many; j++) settle(j);
  return out;
}

// The points where the bones have them.
export function posed({ points: x, bones, weights }, m) {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i += 3)
    for (let k = 0; k < 4; k++) {
      const w = weights[(4 * i) / 3 + k],
        o = 12 * bones[(4 * i) / 3 + k];
      if (w)
        for (let a = 0; a < 3; a++)
          out[i + a] += w * (m[o + 4 * a] * x[i] + m[o + 4 * a + 1] * x[i + 1] + m[o + 4 * a + 2] * x[i + 2] + m[o + 4 * a + 3]);
    }
  return out;
}

// What the character does, as seconds -> how far it turns the head (right and left, up and down) and bends its back.
const swell = (t, long) => Math.sin(Math.PI * Math.min(1, Math.max(0, t / long)));
export const MOVES = {
  'Look round': [5, (t) => ({ turn: 0.95 * Math.sin((2 * Math.PI * t) / 5) * Math.min(1, 4 * swell(t, 5)) })],
  Shake: [2.6, (t) => ({ turn: 0.55 * Math.sin(8.5 * t) * swell(t, 2.6) })],
  Nod: [2.6, (t) => ({ nod: 0.4 * Math.sin(7 * t) * swell(t, 2.6) })],
  'Bend down': [6, (t) => ({ nod: 0.35 * swell(t, 6) ** 0.6, bend: 0.9 * swell(t, 6) ** 0.6 })],
};
// The turns of the bones for that. gaze: where each eye looks, as [right and left, up and down], seen from the head.
export function standing({ turn = 0, nod = 0, bend = 0 }, time, { eye_l = [0, 0], eye_r = [0, 0] } = {}) {
  const breath = 0.006 * Math.sin(1.5 * time);
  return {
    upper_arm_l: [0, 0, -1.22],
    upper_arm_r: [0, 0, 1.22],
    forearm_l: [0, -0.2, 0],
    forearm_r: [0, 0.2, 0],
    hips: [bend * 0.45, 0, 0],
    thigh_l: [-bend * 0.45, 0, 0],
    thigh_r: [-bend * 0.45, 0, 0],
    spine: [bend * 0.3 + breath, 0, 0],
    chest: [bend * 0.25 - breath, 0.12 * turn, 0],
    neck: [nod * 0.4, turn * 0.38, 0],
    head: [nod * 0.6, turn * 0.5, 0],
    eye_l: [eye_l[1], eye_l[0], 0],
    eye_r: [eye_r[1], eye_r[0], 0],
  };
}
