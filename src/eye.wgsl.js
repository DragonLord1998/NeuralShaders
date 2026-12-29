// An eye on any ball: a white with fine veins, a clear bulge in front, and the iris a few millimetres behind it, so that it shifts and swells as one looks
// round it. A film of tears lies over everything. Needs common, aroundSoft and aroundMirror. The ball itself may be round: the bulge is worked out here.
export const eye = /* wgsl */ `
struct EyeSurface {
  toEye: vec3f, normal: vec3f,   // in the room, length 1
  place: vec3f,                  // from the middle of the ball to the point, in the eye's own axes (z: where it looks), length 1
  turn: mat3x3f,                 // from the eye's axes to the room
  iris: vec3f,                   // its colour, linear
  pupil: f32,                    // 0 narrow .. 1 wide; 0.4 indoors
  veins: f32,                    // 0 clear .. 1 tired, red
  tears: f32,                    // 0 dry .. 1 wet; 0.6 is usual
  open: f32,                     // how much of the room it sees; small under the lids
  ball: f32,                     // radius in metres, 0.012 in life; whatever it is, the iris keeps its size
  lids: vec4f,                   // metres to the upper lid and to the lower one; how near the inner corner and the outer one are, 0 to 1. All 0 but the first two 1: no lids
  shade: f32,                    // how much light lids and lashes keep from the ball: 0 none, 1 as in life
}
struct EyeReady { s: EyeSurface, n: vec3f, white: vec3f, iris: vec3f, clear: f32, flat: vec2f, deep: f32, shine: f32, wide: f32, under: vec3f, flesh: f32 }   // wide: of the iris, as a share of the ball; under: light the lids leave; flesh: how much of the little red flesh in the inner corner lies here

// In metres: the iris is 5.9 mm wide from its middle, the bulge 7.8 mm round, and the iris lies 2.4 mm behind its front.
const IRIS = 0.0059; const BULGE = 0.0078; const BEHIND = 0.0024;
const LAMP = 0.14;   // radians from the middle of a lamp to its edge: an eye mirrors it as a disc, not as a point

// The vessels of the white, each a line that comes from the corner, winds, forks twice and thins out before the iris.
// at: angles from the middle of the iris, outwards and up; edge: where the iris ends
fn vessels(at: vec2f, side: f32, edge: f32) -> f32 {
  var sum = 0.0;
  for (var k = 0; k < 13; k++) {
    let own = chance3(vec3f(f32(k) * 7.3 + 1, side, 5)); let two = chance3(vec3f(f32(k) * 3.1 + 2, side, 9));
    let x = at.x - edge; let end = 0.03 + 0.17 * own.x;              // from the edge of the iris to where it ends
    if (x < end) { continue; }
    let wind = 0.026 * sin(x * (8 + 6 * two.x) + own.y * 6.3) + 0.0055 * sin(x * (27 + 14 * two.y) + own.z * 6.3) + 0.0012 * sin(x * 83 + two.z * 6.3);
    let middle = (f32(k) - 6) * 0.080 + 0.07 * (own.y - 0.5) + wind; let thick = (0.0012 + 0.0032 * own.z * own.z) * smoothstep(end, end + 0.30, x) + 0.0012;
    let fork = end + 0.06 + 0.15 * two.x; let apart = max(fork - x, 0.0); let to = select(-1.0, 1.0, two.y > 0.5);
    let high = at.y - middle;
    let first = high - to * (0.75 * apart * apart / (apart + 0.05) + 0.003 * sin(apart * 60)); let second = high + to * (0.40 * max(apart - 0.05, 0.0) + 0.0025 * sin(max(apart - 0.05, 0.0) * 85));
    let fades = smoothstep(end, end + 0.09, x) * (0.35 + 0.65 * own.z);
    let near = min(abs(high), min(select(1.0, abs(first), apart > 0), select(1.0, abs(second), apart > 0.05)));
    sum = max(sum, fades * smoothstep(thick * 1.9, thick * 0.3, near));
  }
  return sum * 2.1;
}

fn eyeReady(s: EyeSurface) -> EyeReady {
  var r: EyeReady; r.s = s; let q = s.place; let out = length(q.xy);
  // From here on all lengths are shares of the ball's radius.
  let wide = clamp(IRIS / s.ball, 0.3, 0.5); let size = wide / IRIS; r.wide = wide;
  r.clear = smoothstep(wide * 1.10, wide * 0.90, out) * step(0, q.z);
  let bulge = normalize(q - vec3f(0, 0, 1 - BULGE * size)); let n = normalize(mix(q, bulge, r.clear));
  r.n = normalize(s.normal + s.turn * (n - q));
  // Through the clear front to the iris.
  let v = s.toEye * s.turn;
  let into = refract(-v, n, 1 / 1.336); let hit = q + into * max((q.z - 1 + BEHIND * size) / max(-into.z, 0.2), 0);
  r.flat = hit.xy / wide;
  let far = length(r.flat); let pupil = mix(0.22, 0.62, clamp(s.pupil, 0, 1)); let t = clamp((far - pupil) / (1 - pupil), 0, 1);
  let angle = atan2(r.flat.y, r.flat.x) / (2 * PI) + 0.5;
  let bent = angle + 0.012 * (noiseRound(vec2f(angle * 24, t * 4), 24) - 0.5);   // no thread runs quite straight
  let fibre = 0.42 * noiseRound(vec2f(bent * 70, t * 2.6), 70) + 0.33 * noiseRound(vec2f(bent * 160, t * 4.5 + 3), 160) + 0.25 * noiseRound(vec2f(angle * 30, t * 7 + 11), 30);
  let cloud = noiseRound(vec2f(angle * 9, t * 2.5 + 7), 9);
  var iris = s.iris * mix(0.40, 1.30, smoothstep(0.22, 0.80, fibre)) * mix(0.70, 1.15, cloud);
  iris *= 1 + 0.55 * smoothstep(0.18, 0.05, abs(t - 0.24));               // the ring round the pupil
  iris = mix(iris, iris * vec3f(1.15, 1.0, 0.85), smoothstep(0.45, 0.1, t));
  iris *= mix(1.0, 0.16, smoothstep(0.72, 1.0, t));                       // dark rim
  r.iris = iris * smoothstep(pupil - 0.02, pupil + 0.035, far); r.deep = t;
  // The white: a little yellow, red in the corners where the vessels come in. They run towards the iris, wind, fork, thin out and end before it.
  let corner = clamp(max(s.lids.z, s.lids.w), 0, 1); let far_ = smoothstep(wide * 1.04, wide * 1.5, out);
  let patchy = smoothstep(0.35, 0.7, noise(q.xy * 6 + 40)); let net = abs(noise(q.xy * vec2f(9, 27) + 0.8 * noise(q.yx * 11)) - 0.5) * 2;
  var vein = smoothstep(0.10, 0.0, net) * 0.5 * patchy * far_;
  if (far_ > 0) { vein += vessels(vec2f(atan2(abs(q.x), q.z), asin(clamp(q.y, -1, 1))), select(0.0, 50.0, q.x < 0), asin(wide)) * far_; }
  r.white = mix(vec3f(0.56, 0.52, 0.485), vec3f(0.53, 0.42, 0.355), smoothstep(0.6, 1.0, out) * 0.5);
  r.white *= exp(-(vein * (0.55 + 1.6 * s.veins) + 0.22 * s.veins + 0.55 * corner * corner) * vec3f(0.10, 0.95, 0.85));
  // In the inner corner lies a small lump of red flesh, wet and uneven, and beside it a thin fold of the white, which is red as well.
  let across = s.lids.z + 0.05 * (noise(q.yx * 13 + 4) - 0.5) + 0.05 * sin(q.y * 16);
  r.flesh = smoothstep(0.44, 0.62, across); let fold = smoothstep(0.06, 0.30, across) * (1 - r.flesh);
  let lumps = 0.6 * noise(q.xy * 30) + 0.4 * noise(q.xy * 71);
  r.white = mix(r.white, vec3f(0.60, 0.33, 0.29), 0.65 * fold) * (1 - 0.14 * smoothstep(0.07, 0.0, abs(across - 0.48)));
  r.white = mix(r.white, mix(vec3f(0.74, 0.34, 0.29), vec3f(0.80, 0.46, 0.40), lumps), r.flesh);
  if (r.flesh > 0) {
    let up = vec2f(noise(q.xy * 42 + vec2f(0.12, 0)) - noise(q.xy * 42 - vec2f(0.12, 0)), noise(q.xy * 42 + vec2f(0, 0.12)) - noise(q.xy * 42 - vec2f(0, 0.12)));
    let rim = smoothstep(0.66, 0.38, across) * -sign(q.x);   // it stands up from the ball where it begins
    r.n = normalize(r.n - s.turn * vec3f(up * 1.1 + vec2f(0.35 * rim, 0), 0) * r.flesh);
  }
  // Lids stand over the ball like walls, the upper one higher and with lashes: a place d beside a wall of height h sees the share d / sqrt(d2 + h2) of what
  // lay behind it, and what the wall gives back is red.
  let d = max(s.lids.xy - vec2f(0.0010, 0.0002), vec2f(0)) + vec2f(0.0005, 0.0003); let wall = d / sqrt(d * d + vec2f(0.0040 * 0.0040, 0.0016 * 0.0016));
  let sees = wall.x * mix(0.35, 1.0, wall.y) * (1 - 0.60 * corner * corner * (1 - 0.6 * r.flesh));
  r.under = mix(vec3f(1), pow(vec3f(clamp(sees, 0.02, 1)), vec3f(0.88, 1.06, 1.12)), s.shade);
  r.shine = smoothstep(0.04, 0.30, s.open) * mix(0.5, 1.0, s.tears);
  return r;
}

fn eyeMix(r: EyeReady, white: vec3f, coloured: vec3f) -> vec3f { return mix(white, coloured, smoothstep(r.wide * 1.07, r.wide * 0.93, length(r.s.place.xy)) * step(0, r.s.place.z)); }

// The lids and their lashes take light away long before they cover the eye.
fn eyeUnderLid(open: f32) -> f32 { return mix(0.25, 1.0, smoothstep(0.08, 0.85, open)); }
fn eyeLit(r: EyeReady, l: Light) -> vec3f {
  let s = r.s; let to = l.to * s.turn; let glance = mirrored(clamp(dot(r.n, s.toEye), 0, 1), 0.1, 0.022);
  // Light goes deep into the white, so its edge is soft.
  let c = dot(s.normal, l.to); let w = vec3f(0.42, 0.30, 0.26); let lid = eyeUnderLid(s.open) * r.under; let white = r.white * 0.5 * (c + sqrt(c * c + w * w)) * lid;
  // The front gathers light on the side of the iris away from the lamp.
  let gather = 0.55 + 0.75 * smoothstep(-0.8, 1.0, -dot(r.flat, to.xy) * 1.6) * r.deep;
  let coloured = r.iris * max(to.z, 0.0) * gather * lid;
  var colour = eyeMix(r, white, coloured) * (1 - glance);
  // The picture of the lamp in the tears: as bright as a lamp of this size must be to light a white wall as it does.
  let blur = mix(0.08, 0.02, s.tears); let disc = 1 - smoothstep(LAMP - blur, LAMP + blur, acos(clamp(dot(reflect(-s.toEye, r.n), l.to), -1, 1)));
  colour += disc / (LAMP * LAMP) * mirrored(clamp(dot(r.n, s.toEye), 0, 1), 0.05, 0.022) * r.shine;
  colour += r.flesh * 0.30 * pow(max(dot(normalize(l.to + s.toEye), r.n), 0), 60.0) * s.tears;
  return colour * l.colour * l.shown;
}

fn eyeAround(r: EyeReady) -> vec3f {
  let s = r.s; let glance = mirrored(clamp(dot(r.n, s.toEye), 0, 1), 0.08, 0.022); let dim = eyeUnderLid(s.open) * r.under;
  return eyeMix(r, r.white, r.iris) * aroundSoft(s.normal) * dim * (1 - glance) + aroundMirror(reflect(-s.toEye, r.n), 0.06) * glance * r.shine;
}
`;
