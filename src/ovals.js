// The larger parts of a body as ovals, balls that are stretched. They tell cheaply where one part stands in the way of another: the lamp behind somebody
// has no shadow map, and without this it would shine through the neck on the edge of the jaw. Skin mirrors most there, too: seen along the surface.

export const OVALS = 14;

// Fits an oval to the skin of each bone and gives the largest: [{ bone, mid, axes: three directions, half: how far it reaches along each }].
// hang: 4 bones and 4 weights for each point; parts: { from, count } in faces; bones from `last` on are left out
export function ovalsOf({ points, faces, parts }, hang, last, most = OVALS) {
  const sums = new Map();
  for (const { from, count } of parts)
    for (let f = from; f < from + count; f += 3) {
      const [a, b, c] = [faces[f], faces[f + 1], faces[f + 2]].map((i) => points.subarray(3 * i, 3 * i + 3)),
        u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
        area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]), // so that a finely made face does not count more
        p = [0, 1, 2].map((j) => (a[j] + b[j] + c[j]) / 3);
      // Where two bones share the skin it counts for both: so the ovals overlap at the joints, and no light comes through between them.
      for (let k = 8 * faces[f]; k < 8 * faces[f] + 4; k++) {
        const bone = hang[k],
          much = area * hang[k + 4];
        if (!much || bone >= last) continue;
        if (!sums.has(bone)) sums.set(bone, { area: 0, mid: [0, 0, 0], spread: Array(9).fill(0) });
        const s = sums.get(bone);
        s.area += much;
        for (let j = 0; j < 3; j++) {
          s.mid[j] += much * p[j];
          for (let q = 0; q < 3; q++) s.spread[3 * j + q] += much * p[j] * p[q];
        }
      }
    }
  const ovals = [];
  for (const [bone, s] of sums) {
    if (!s.area) continue;
    const mid = s.mid.map((v) => v / s.area),
      { axes, sizes } = axesOf(s.spread.map((v, k) => v / s.area - mid[Math.floor(k / 3)] * mid[k % 3]));
    // the skin of a ball spreads by a third of its radius squared in every direction
    ovals.push({ bone, mid, axes, half: sizes.map((v) => Math.sqrt(3 * Math.max(v, 1e-6))) });
  }
  const width = (o) => [...o.half].sort((a, b) => a - b)[1]; // what stands in the way is wide; a long, thin arm hides little
  return ovals.sort((a, b) => width(b) - width(a)).slice(0, most);
}

// The three directions of a symmetric 3 x 3 matrix and its sizes along them (Jacobi: one pair after the other is turned until nothing is left beside).
function axesOf(m) {
  const axes = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let round = 0; round < 12; round++)
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      // prettier-ignore
      const turn = 0.5 * Math.atan2(2 * m[3 * p + q], m[3 * q + q] - m[3 * p + p]),
        [c, s] = [Math.cos(turn), Math.sin(turn)];
      for (let k = 0; k < 3; k++) [m[3 * k + p], m[3 * k + q]] = [c * m[3 * k + p] - s * m[3 * k + q], s * m[3 * k + p] + c * m[3 * k + q]];
      for (let k = 0; k < 3; k++) [m[3 * p + k], m[3 * q + k]] = [c * m[3 * p + k] - s * m[3 * q + k], s * m[3 * p + k] + c * m[3 * q + k]];
      for (let k = 0; k < 3; k++)
        [axes[3 * p + k], axes[3 * q + k]] = [c * axes[3 * p + k] - s * axes[3 * q + k], s * axes[3 * p + k] + c * axes[3 * q + k]];
    }
  return { axes: [0, 1, 2].map((k) => axes.slice(3 * k, 3 * k + 3)), sizes: [m[0], m[4], m[8]] };
}

// Where they are now, 16 numbers for each: three rows of 3 x 4 that make a ball of radius 1 of it, then its bone, its width in metres and how much it counts.
// skeleton: three rows of four for each bone, which turn and move but do not stretch. pixel: metres that a pixel covers one metre away. What they do is seen
// close up only and takes half a millisecond: once a pixel covers 0.8 mm they fade, and from 1.4 mm on they cost nothing
export function moveOvals(ovals, skeleton, { eye, pixel }, out) {
  const places = ovals.map(({ bone, mid }) => {
      const m = skeleton.subarray(12 * bone, 12 * bone + 12);
      return [0, 1, 2].map((a) => m[4 * a] * mid[0] + m[4 * a + 1] * mid[1] + m[4 * a + 2] * mid[2] + m[4 * a + 3]);
    }),
    foot = pixel * Math.min(...places.map((p) => Math.hypot(...p.map((v, a) => v - eye[a])))),
    much = Math.max(0, Math.min(1, (0.0014 - foot) / 0.0006));
  ovals.forEach(({ bone, axes, half }, k) => {
    const m = skeleton.subarray(12 * bone, 12 * bone + 12),
      turned = (v) => [0, 1, 2].map((a) => m[4 * a] * v[0] + m[4 * a + 1] * v[1] + m[4 * a + 2] * v[2]),
      at = places[k];
    axes.forEach((axis, a) => {
      const way = turned(axis).map((v) => v / half[a]);
      out.set([...way, -(way[0] * at[0] + way[1] * at[1] + way[2] * at[2])], 16 * k + 4 * a);
    });
    out.set([bone, Math.cbrt(half[0] * half[1] * half[2]), much, 0], 16 * k + 12);
  });
  return out;
}

// How freely light comes to p from the direction d past other parts of the body, 0 to 1. They are look.ovals; k, w: the bones p hangs on.
// The part it belongs to does not count, nor one that p lies on, which light only touches where p is.
export const freeWay = /* wgsl */ `
fn freeWay(p: vec3f, d: vec3f, k: vec4u, w: vec4f) -> f32 {
  var free = 1.0;
  for (var j = 0u; j < ${4 * OVALS}u; j += 4u) {
    let about = look.ovals[j + 3u]; if (about.z <= 0) { break; }
    let a = look.ovals[j]; let b = look.ovals[j + 1u]; let c = look.ovals[j + 2u];
    let start = vec3f(dot(a, vec4f(p, 1)), dot(b, vec4f(p, 1)), dot(c, vec4f(p, 1))); let way = vec3f(dot(a.xyz, d), dot(b.xyz, d), dot(c.xyz, d));
    let fast = dot(way, way); let far = -dot(start, way) / fast;   // where the light passes closest, in metres
    let deep = far * sqrt(fast); if (deep < 0.4) { continue; }    // behind p, or p lies on it
    let gap = (length(start + far * way) - 1) * about.y; let own = dot(w, vec4f(k == vec4u(u32(about.x))));
    free = min(free, 1 - about.z * (1 - own) * smoothstep(0.4, 1.0, deep) * smoothstep(0.35, -0.35, gap / far));
  }
  return free;
}
// x: of the lamp behind, y: of what is mirrored. Only where it can be seen: on the side of the eye, or just round the edge, and mirrored only where skin is seen
// from the side, for elsewhere it mirrors hardly anything.
fn freeWays(p: vec3f, n: vec3f, k: vec4u, w: vec4f) -> vec2f {
  let away = normalize(p - scene.eye.xyz); let c = dot(n, away); var free = vec2f(1);
  if (c > 0.25) { return free; }
  if (dot(n, scene.back.xyz) > -0.2) { free.x = freeWay(p, scene.back.xyz, k, w); }
  if (c > -0.5) { free.y = mix(1, freeWay(p, away - 2 * min(c, 0) * n, k, w), smoothstep(-0.5, -0.3, c)); }
  return free;
}
`;
