// Fabric for clothes: threads, a soft glow of fibres at the edge, and water, which makes cloth darker and heavier in colour. Needs common, aroundSoft, aroundMirror.
export const fabric = /* wgsl */ `
struct FabricSurface {
  normal: vec3f, toEye: vec3f, rest: vec3f, restNormal: vec3f, atX: vec3f, atY: vec3f, restX: vec3f, restY: vec3f,
  colour: vec3f, rough: f32, fuzz: f32,   // fuzz: 0 smooth .. 1 wool
  thread: f32,                            // metres between threads
  wet: f32, open: f32,
}
struct FabricReady {
  s: FabricSurface, n: vec3f, base: vec3f, rough: f32, f0: f32,
  silk: f32, along: vec3f, across: vec3f, tint: vec3f,   // set by silky(); silk: 0 for everything else
}
// The two directions of the threads, laid on from the side that the cloth faces.
fn threadsOf(restNormal: vec3f) -> mat2x3f {
  let a = abs(restNormal);
  if (a.x > a.y && a.x > a.z) { return mat2x3f(vec3f(0, 0, 1), vec3f(0, 1, 0)); }
  if (a.y > a.z) { return mat2x3f(vec3f(1, 0, 0), vec3f(0, 0, 1)); }
  return mat2x3f(vec3f(1, 0, 0), vec3f(0, 1, 0));
}
fn fabricReady(given: FabricSurface) -> FabricReady {
  // Fabric that is seen from its inside: the triangle decides, not the smooth normal, which leans a little away from the eye at every outline.
  var r: FabricReady; var s = given; let facing = cross(s.atX, s.atY);
  if (dot(s.normal, facing) * dot(s.toEye, facing) < 0) { s.normal = -s.normal; s.restNormal = -s.restNormal; }
  // A plain weave, as long as each of its threads is several pixels wide. Its threads have sharp edges: at two or three pixels they already make slow rings.
  let foot = max(length(s.restX), length(s.restY)); let seen = 1 - smoothstep(0.12, 0.3, foot / s.thread);
  let threads = threadsOf(s.restNormal); let u = threads[0]; let w = threads[1];
  let p = vec2f(dot(s.rest, u), dot(s.rest, w)) / s.thread; let i = floor(p); let f = p - i - 0.5; let over = (i32(i.x + i.y) & 1) == 0;
  let slope = select(vec2f(-1.6 * f.x, 0.5 * f.y), vec2f(0.5 * f.x, -1.6 * f.y), over) * seen * (1 - 0.6 * s.wet);
  let bump = u * slope.x + w * slope.y;
  r.n = tilt(s.normal, s.atX, s.atY, vec2f(dot(bump, s.restX), dot(bump, s.restY)));
  let gap = mix(1.0, 1 - 1.1 * max(abs(f.x) * abs(f.y) * 4 - 0.25, 0.0), seen);
  // Water fills the gaps between the fibres: light that wants to leave is thrown back into the cloth (closed film on an open body: 0.47).
  let back = 0.47 * s.wet; let colour = min(s.colour, vec3f(0.9));   // no cloth is whiter
  r.base = colour * gap * (1 - back) / (1 - back * colour);
  // The water lies on every thread as a thin film. Where the threads are seen, each has its own small shine; from further away all of them together make
  // one that is broad and soft, as if the cloth itself were rougher.
  r.rough = mix(s.rough, max(mix(0.55, 0.4, seen), min(s.rough, 0.42)), s.wet);
  r.f0 = mix(0.035, 0.02, s.wet); r.s = s; return r;
}
// Silk and satin: long smooth threads that lie side by side. A thread throws light on in a wide fan across itself and hardly spreads it along itself, and
// what went through the thread comes back in its colour. So the shine is broad and soft, runs across the threads and moves with the folds.
// Call it after fabricReady; much: 0 not at all .. 1 satin.
fn silky(given: FabricReady, much: f32) -> FabricReady {
  var r = given; let s = r.s; r.silk = much * (1 - s.wet); if (r.silk <= 0) { return r; }
  // The threads run up the garment as it was cut: that direction, laid into the cloth and carried to where the cloth is now.
  let xx = dot(s.restX, s.restX); let xy = dot(s.restX, s.restY); let yy = dot(s.restY, s.restY);
  let t = s.atX * (s.restX.y * yy - s.restY.y * xy) + s.atY * (s.restY.y * xx - s.restX.y * xy); let flat = t - r.n * dot(t, r.n);
  let threads = flat / max(length(flat), 1e-30);
  // It jumps a little from triangle to triangle. On somebody upright the threads run up the room as well, and that direction is smooth: it is taken where both agree.
  let up = vec3f(0, 1, 0) - r.n * r.n.y; let same = dot(threads, up);
  let along = mix(threads * select(-1.0, 1.0, same > 0), up / max(length(up), 1e-3), smoothstep(0.3, 0.6, abs(same)));
  if (dot(along, along) < 0.1) { r.silk = 0; return r; }   // cloth that was cut lying down has no such direction
  r.along = normalize(along); r.across = cross(r.n, r.along);
  r.tint = mix(vec3f(1), r.base / max(max(r.base.r, max(r.base.g, r.base.b)), 0.02), 0.95 * r.silk);
  r.base *= 1 - 0.3 * r.silk;   // less is matt, more is shine
  r.f0 += 0.16 * r.silk; return r;
}
// ggx() with one roughness along the threads and another across them
fn threadShine(r: FabricReady, v: vec3f, l: vec3f) -> f32 {
  let h = normalize(v + l); let nl = clamp(dot(r.n, l), 0, 1); let nv = clamp(dot(r.n, v), 0.02, 1); let nh = clamp(dot(r.n, h), 0, 1); let vh = clamp(dot(v, h), 0, 1);
  let wide = mix(r.rough, 0.68, r.silk); let a = r.rough * r.rough; let b = wide * wide;
  let ta = dot(h, r.along) / a; let tb = dot(h, r.across) / b; let d = ta * ta + tb * tb + nh * nh;
  let see = 0.5 / max(nl * length(vec3f(a * dot(v, r.along), b * dot(v, r.across), nv)) + nv * length(vec3f(a * dot(l, r.along), b * dot(l, r.across), nl)), 1e-4);
  return see / (a * b * d * d) * (r.f0 + (1 - r.f0) * pow(1 - vh, 5)) * nl;
}
fn fabricLit(r: FabricReady, l: Light) -> vec3f {
  let s = r.s; let nl = clamp(dot(r.n, l.to), 0, 1); let nv = clamp(dot(r.n, s.toEye), 0, 1); let out = (1 - mirrored(nv, r.rough, r.f0)) * (1 - mirrored(nl, r.rough, r.f0));
  let much = 0.5 * s.fuzz * (1 - s.wet); let fuzz = (1 + much * pow(1 - nv, 3)) / (1 + 0.1 * much);   // more at the edge, and less elsewhere: 0.1 is its mean
  if (r.silk > 0) { return l.colour * l.shown * (r.base * nl * out * fuzz + r.tint * threadShine(r, s.toEye, l.to) * 0.8); }
  return l.colour * l.shown * (r.base * nl * out * fuzz + ggx(r.n, s.toEye, l.to, r.rough * r.rough, r.f0) * 0.8);
}
fn fabricAround(r: FabricReady) -> vec3f {
  let s = r.s; let nv = clamp(dot(r.n, s.toEye), 0, 1); let glance = 0.8 * mirrored(nv, r.rough, r.f0);
  if (r.silk > 0) {
    // the room, smeared across the threads: it is looked up from a normal that leans the way they spread it
    let side = cross(r.along, s.toEye); let lean = normalize(cross(side, r.along) + 1e-5 * r.n); let n = normalize(mix(r.n, lean, 0.6 * r.silk));
    return (r.base * aroundSoft(r.n) * (1 - glance) + glance * r.tint * aroundMirror(reflect(-s.toEye, n), mix(r.rough, 0.55, r.silk))) * s.open;
  }
  return (r.base * aroundSoft(r.n) * (1 - glance) + glance * aroundMirror(reflect(-s.toEye, r.n), r.rough)) * s.open;
}
// Cloth that is wetter than 0.85 holds no more: in some places small drops stand on it. This is how brightly they shine for one unit of light from a lamp there;
// it comes on top of what the cloth sends. Drops smaller than a pixel are left out, they would only glitter.
fn dropsShine(s: FabricSurface, lamp: vec3f) -> f32 {
  let foot = max(length(s.restX), length(s.restY)); if (s.wet <= 0.85 || foot > 0.001) { return 0; }
  let threads = threadsOf(s.restNormal); let at = s.rest * threads; let many = 0.5 * smoothstep(0.85, 1.0, s.wet);
  let place = at / 0.004; let cell = floor(place); let luck = chance3(vec3f(cell, 3)); let round = 0.12 + 0.2 * luck.y * luck.y;   // of 4 mm: 1 to 2.5 mm wide
  if (luck.x > many || foot > 0.0032 * round) { return 0; }
  if (luck.x > many * smoothstep(0.55, 0.8, noise(at / 0.03))) { return 0; }
  let away = (place - cell - 0.5 - 0.36 * (chance3(vec3f(cell, 5)).xy - 0.5)) / round; let step = foot / (0.004 * round);   // of its radius, from pixel to pixel
  let much = (1 - smoothstep(1 - clamp(step, 0.05, 0.6), 1.0, length(away))) * (1 - smoothstep(0.4, 0.8, step)); if (much <= 0) { return 0; }
  let rise = threads * (-0.8 * away); let n = tilt(s.normal, s.atX, s.atY, vec2f(dot(rise, s.restX), dot(rise, s.restY)));
  return much * ggx(n, s.toEye, lamp, 0.035 + 0.2 * step, 0.02);   // as smooth as glass, but its glint is at least as large as a pixel
}
`;
