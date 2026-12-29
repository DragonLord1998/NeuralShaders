// The scene that every part of the kit draws in: camera, one main light with shadows, a cool one from the front, one from behind, and light from everywhere.
// Replace it by your own: the other files only need aroundSoft, aroundMirror and, for finished pictures, finish.
export const REACH = 6; // metres towards the light from where others still throw their shadow on a part, see stage.js
export const room = /* wgsl */ `
struct Scene {
  view: mat4x4f, shadow: mat4x4f,
  eye: vec4f,                       // w: seconds
  sun: vec4f, sunColour: vec4f,     // towards the light; sun.w: width of the lit field in metres; sunColour.w: 1 when there is a shadow map
  fill: vec4f, fillColour: vec4f,   // fill.w: metres that a pixel covers one metre away
  back: vec4f, backColour: vec4f,
  around: vec4f,                    // w: 1 leaves the colour linear, 0 makes it ready for the screen
}
const LAMP_WIDE = 0.10;   // how wide the main lamp is, seen from the skin, as a share of how far away it is
fn finish(colour: vec3f) -> vec3f {
  if (scene.around.w > 0.5) { return colour; }
  // Bright skin rolls off gently, as on film, mostly all three colours together, so that it stays the colour of skin.
  let most = max(colour.r, max(colour.g, colour.b)); let over = max(most - 0.6, 0.0); let each = max(colour - 0.6, vec3f(0));
  let c = mix(min(colour, vec3f(0.6)) + each / (1 + 2.2 * each), colour * (min(most, 0.6) + over / (1 + 2.2 * over)) / max(most, 1e-4), 0.6);
  return select(1.055 * pow(max(c, vec3f(1e-5)), vec3f(1 / 2.4)) - 0.055, 12.92 * c, c < vec3f(0.0031308));
}

// Light from everywhere: brighter and cooler from above, warmer from the floor; two wide, dim lamps give wet things something to mirror.
fn aroundSoft(n: vec3f) -> vec3f { return scene.around.rgb * mix(vec3f(0.62, 0.55, 0.50), vec3f(1.05, 1.10, 1.15), n.y * 0.5 + 0.5); }
fn lampIn(r: vec3f, to: vec3f, wide: f32, soft: f32) -> f32 { return smoothstep(cos(min(wide + soft, 3.1)), cos(max(wide - soft, 0.0)), dot(r, to)); }
fn aroundMirror(r: vec3f, rough: f32) -> vec3f {
  let soft = 0.05 + rough * 1.1; let less = 1 / (1 + 3 * rough);
  let up = smoothstep(-0.6 - rough, 0.7 + rough, r.y);
  // the two weak lamps in their own colour: as bright as they light what is matt
  return scene.around.rgb * (mix(vec3f(0.55, 0.49, 0.45), vec3f(0.95, 1.02, 1.08), up)
    + lampIn(r, normalize(vec3f(0, 1, 0) + scene.sun.xyz * 0.3), 0.55, soft) * vec3f(3.0, 3.05, 3.1) * less)
    + (lampIn(r, scene.fill.xyz, 0.38, soft) * vec3f(5.24, 5.2, 5.0) * scene.fillColour.rgb
     + lampIn(r, scene.back.xyz, 0.42, soft) * vec3f(3.23, 3.14, 3.07) * scene.backColour.rgb) * less;
}

// Shadows with a soft edge, as wide as a lamp and skin make it: a few millimetres, however near the camera is.
fn shadowAt(at: vec3f, pixel: vec2f, soft: f32) -> f32 { return shadowSpread(at, pixel, soft, vec3f(0)).x; }
// The same for three colours of which some spread further than others. wider: 0 as far as soft says, 1 further, -1 less far. Each loses on the bright side of an
// edge what it wins on the dark one, so an even half shadow, as under loose hair, keeps its colour.
fn shadowSpread(at: vec3f, pixel: vec2f, soft: f32, wider: vec3f) -> vec3f {
  if (scene.sunColour.w < 0.5) { return vec3f(1); }
  let p = scene.shadow * vec4f(at, 1);
  if (any(abs(p.xy) > vec2f(0.985)) || p.z > 1) { return vec3f(1); }
  let uv = p.xy * vec2f(0.5, -0.5) + 0.5; let size = f32(textureDimensions(shadowMap).x);
  let reach = max(soft / scene.sun.w, 1.5 / size); let sparse = soft > 0.005 && any(wider != vec3f(0));   // a wide edge on skin, perhaps under single hairs
  let turn = 6.2832 * fract(52.9829 * fract(dot(pixel, vec2f(0.06711056, 0.00583715))));
  // Fully lit or fully dark all around, as most places are: five looks tell. Only the edge of a shadow gets more, and a wide one on skin, where five looks may all hit or all miss single hairs.
  var sum = textureSampleCompareLevel(shadowMap, nearer, uv, p.z);
  for (var i = 0; i < 4; i++) { sum += textureSampleCompareLevel(shadowMap, nearer, uv + reach * vec2f(f32(i & 1) * 2 - 1, f32(i >> 1) * 2 - 1), p.z); }
  if (sum < 0.001 && !sparse) { return vec3f(0); }
  if (sum > 4.999 && !sparse) { return vec3f(1); }
  var all = vec3f(0); var way = vec2f(cos(turn), sin(turn));
  let many = select(16, 28, sparse);
  for (var i = 0; i < many; i++) {
    let far = (f32(i) + 0.5) / f32(many);
    all += (1 + wider * (2 * far - 1)) * textureSampleCompareLevel(shadowMap, nearer, uv + sqrt(far) * reach * way, p.z);
    way = vec2f(-0.737368 * way.x - 0.675491 * way.y, 0.675491 * way.x - 0.737368 * way.y);   // on by the golden angle
  }
  return all / f32(many);
}
// A lamp is no point: what stands far from the skin throws a wider edge than what touches it. How wide it is here, in metres, no less than soft. So the shadow of
// loose hair on the neck is an even veil, and that of the lower lip stays crisp.
fn shadowWidth(at: vec3f, pixel: vec2f, soft: f32) -> f32 {
  if (scene.sunColour.w < 0.5) { return soft; }
  let p = scene.shadow * vec4f(at, 1); if (any(abs(p.xy) > vec2f(0.97)) || p.z > 1) { return soft; }
  let size = vec2f(textureDimensions(shadowMap)); let uv = p.xy * vec2f(0.5, -0.5) + 0.5; let reach = 0.010 / scene.sun.w;
  let turn = 6.2832 * fract(52.9829 * fract(dot(pixel, vec2f(0.06711056, 0.00583715)))); var way = vec2f(cos(turn), sin(turn)); var off = 0.0; var hits = 0.0;
  for (var i = 0; i < 10; i++) {
    let before = p.z - textureLoad(shadowMap, vec2i((uv + sqrt((f32(i) + 0.5) / 10) * reach * way) * size), 0);
    if (before > 0) { off += before; hits += 1; }
    way = vec2f(-0.737368 * way.x - 0.675491 * way.y, 0.675491 * way.x - 0.737368 * way.y);
  }
  return clamp(LAMP_WIDE * off / max(hits, 1) * (scene.sun.w + ${REACH}), soft, 0.012);
}
// For skin: on the side away from the light, what counts is whether the light reaches the other side of the flesh.
fn shadowThrough(at: vec3f, n: vec3f, thick: f32, pixel: vec2f) -> f32 {
  let c = dot(n, scene.sun.xyz); let front = smoothstep(-0.12, 0.05, c); var sum = 0.0;
  if (front > 0) { sum += front * shadowAt(at + n * 0.0025, pixel, 0.0024); }
  if (front < 1 && thick < 0.05) { sum += (1 - front) * shadowAt(at - n * (thick + 0.004), pixel, 0.0024); }
  return sum;
}
// The same in three colours. In skin red light spreads further than green, so it reaches into a shadow, and light that creeps round an edge of the body is red.
fn shadowInSkin(at: vec3f, n: vec3f, thick: f32, pixel: vec2f) -> vec3f {
  let wider = vec3f(0.7, 0, -0.1); let lit = at + n * 0.0025; let c = dot(n, scene.sun.xyz); let front = smoothstep(-0.12, 0.05, c); var sum = vec3f(0);
  if (front > 0) { sum += pow(vec3f(front), vec3f(0.80, 0.97, 1.03)) * shadowSpread(lit, pixel, shadowWidth(lit, pixel, 0.0024), wider); }
  if (front < 1 && thick < 0.05) { sum += (1 - front) * shadowSpread(at - n * (thick + 0.004), pixel, 0.0024, wider); }
  return min(sum, vec3f(1));
}
`;

// The bindings the room needs, in group 0.
export const roomBindings = /* wgsl */ `
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var nearer: sampler_comparison;
`;
