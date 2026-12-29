// Skin, with lips and nails, under any number of lights. Needs common, skin_colour, light_spread and moisture, and from the page:
//   grain, grainSampler                     the small tile of tile.js (texture_2d<f32>, repeating sampler)
//   aroundSoft(n) and aroundMirror(r, rough)  light from everywhere, as a matt and as a shiny surface sees it (room.wgsl.js has both)
//
//   let ready = skinReady(surface);  colour = skinAround(ready) + skinLit(ready, lamp) + ...
export const skin = /* wgsl */ `
struct SkinSurface {
  at: vec3f, normal: vec3f, toEye: vec3f,          // in the room, metres; both directions of length 1
  rest: vec3f, restNormal: vec3f, down: vec3f,     // the same point on the body as it was made, and where gravity points there: pores and drops keep to it
  atX: vec3f, atY: vec3f, restX: vec3f, restY: vec3f,   // dpdx and dpdy of at and rest
  curve: f32,      // 1 / radius, per metre; 0 flat
  thick: f32,      // metres of flesh behind it; 0.1 and more: nothing shines through
  open: f32,       // how much of the room it sees past other skin, 0 to 1
  melanin: f32,    // 0 very light .. 1 very dark
  blood: f32,      // -1 pale .. 0 at rest .. 1 flushed
  oil: f32, sweat: f32, wet: f32, cold: f32,       // 0 to 1; cold: goosebumps, and less blood
  pores: f32,      // depth of pores and lines, 1 is usual
  lip: f32, nail: f32, nailUp: f32,                // which part of it is lip or nail; nailUp: 0 at the root .. 1 at the tip
  moist: f32,      // always wet: the inside of the mouth, the rims of the lids
  tint: vec3f,     // from a map, if there is one; else 1
  painted: f32,    // 1: the map is a picture of this very skin, which has its own lips, nails and freckles
  learned: f32,    // 1: light spreads by the network, 0: the cheap way
  time: f32,       // seconds, for drops that run
  shade: f32,      // how much of the light of the room comes through hair or whatever else is no skin, 0 to 1
  flow: f32,       // how much water runs over it, 0 to 1; below 0: not known, then drops run where there is much sweat or water
  gathers: f32,    // how easily sweat gathers to beads, 0 to 1: 1 on brow and nose
  clear: f32,      // 0: where it mirrors the room, another part of the body stands in the way, 1: nothing does
  rise: vec2f,     // from a map of its height, see skin_maps.js: metres that it rises from this pixel to the next, to the right and down
  lost: f32,       // slopes of that map too fine to be seen, squared
  rough: f32,      // from a map: 1 ordinary skin, 0.5 half as rough
  shine: f32,      // from a map: 1 ordinary skin, 0 no shine, 2 twice as much
}
// Dry, resting skin of a middle tone, to be changed from there.
fn skinAt(at: vec3f, normal: vec3f, toEye: vec3f, rest: vec3f, restNormal: vec3f) -> SkinSurface {
  return SkinSurface(at, normal, toEye, rest, restNormal, vec3f(0, -1, 0), vec3f(0), vec3f(0), vec3f(0), vec3f(0),
    0, 0.1, 1, 0.35, 0, 0.35, 0, 0, 0, 1, 0, 0, 0, 0, vec3f(1), 0, 1, 0, 1, -1, 1, 1, vec2f(0), 0, 1, 1);
}

struct SkinReady {
  s: SkinSurface,
  base: vec3f, blood: f32,
  fine: vec3f, red: vec3f, green: vec3f, blue: vec3f,   // with all small bumps, and as each colour of light sees them
  rough: f32, shine: f32, f0: f32,
  film: Film, wetNormal: vec3f,
}

// The tile laid on from three sides. xyz: slopes, w: how far they spread.
fn grainAt(s: SkinSurface, size: f32) -> vec4f {
  var w = max(pow(abs(s.restNormal), vec3f(5)) - 0.02, vec3f(0)); w /= max(w.x + w.y + w.z, 1e-6);
  let p = s.rest / size; let x = s.restX / size; let y = s.restY / size; var out = vec4f(0);
  if (w.x > 0) { let t = textureSampleGrad(grain, grainSampler, p.zy, x.zy, y.zy); out += w.x * vec4f(0, t.y * 2 - 1, t.x * 2 - 1, t.z); }
  if (w.y > 0) { let t = textureSampleGrad(grain, grainSampler, p.xz, x.xz, y.xz); out += w.y * vec4f(t.x * 2 - 1, 0, t.y * 2 - 1, t.z); }
  if (w.z > 0) { let t = textureSampleGrad(grain, grainSampler, p.xy, x.xy, y.xy); out += w.z * vec4f(t.x * 2 - 1, t.y * 2 - 1, 0, t.z); }
  return out;
}
fn blotchAt(s: SkinSurface, size: f32) -> f32 {
  var w = max(pow(abs(s.restNormal), vec3f(3)) - 0.05, vec3f(0)); w /= max(w.x + w.y + w.z, 1e-6);
  let p = s.rest / size; let x = s.restX / size; let y = s.restY / size;
  let t = vec3f(textureSampleGrad(grain, grainSampler, p.zy, x.zy, y.zy).a, textureSampleGrad(grain, grainSampler, p.xz, x.xz, y.xz).a, textureSampleGrad(grain, grainSampler, p.xy, x.xy, y.xy).a);
  return dot(w, t) * 2 - 1;
}

fn skinReady(given: SkinSurface) -> SkinReady {
  var r: SkinReady; var s = given;
  let foot = max(length(s.restX), length(s.restY)); let bare = 1 - s.nail;
  if (dot(s.normal, s.toEye) < 0) { s.normal = normalize(s.normal - 1.02 * dot(s.normal, s.toEye) * s.toEye); }

  // Pores and the net of fine lines, near and a size larger, so that something is left from afar.
  let near = grainAt(s, 0.016); let wide = grainAt(s, 0.0437);
  let much = s.pores * bare * mix(0.75, 1.0, s.oil) * mix(1.0, 0.8, s.lip);
  var slope = (near.xyz * 0.42 + wide.xyz * 0.30) * much; var lost = (near.w * 0.10 + wide.w * 0.05) * much * much;
  let goose = domes(s.rest, s.restNormal, 0.0029, 0.36, 0.17, s.cold * bare * (1 - s.lip), foot, 3);
  slope += goose.slope;
  lost += 0.05 * s.cold * bare * smoothstep(0.0004, 0.0012, foot);
  let deep = s.pores * max(bare, 0.4); let rise = s.rise * deep; lost += s.lost * deep * deep;   // of this very skin

  // Colour: brown lies in the top layer, blood under it, both uneven.
  let own = 1 - 0.75 * s.painted; let one = blotchAt(s, 0.23) * bare * own; let two = blotchAt(s, 0.071) * bare * own;
  let flush = s.blood - 0.45 * s.cold + 0.16 * two - 0.08 * one; let full = 0.75 * s.lip + 0.2 * s.nail;
  r.blood = clamp(flush + full, -1, 1);
  let lip = s.lip * (1 - s.painted); let nail = s.nail * (1 - s.painted);
  let melanin = clamp(s.melanin + 0.035 * one + 0.025 * two, 0, 1) * mix(1.0, 0.85, lip) * mix(1.0, 0.45, nail);
  r.base = skinColour(melanin, flush + full * (1 - s.painted)) * s.tint;

  // Water, sweat, the moist film of lips, the smooth plate of a nail.
  r.film = filmOf(s.rest, s.restNormal, s.down, s.sweat * bare, s.wet, s.flow, s.gathers, s.time, foot);
  let moist = 0.45 * s.lip * mix(0.6, 1.0, s.oil);
  r.film.rough = mix(r.film.rough, 0.27, moist * (1 - r.film.cover)); r.film.cover = max(r.film.cover, moist);
  r.film.rough = mix(r.film.rough, 0.16, s.moist); r.film.cover = max(r.film.cover, 0.85 * s.moist);
  if (s.nail > 0) {
    let moon = smoothstep(0.24, 0.12, s.nailUp); let tip = smoothstep(0.90, 0.93, s.nailUp);
    let plate = mix(mix(r.base, vec3f(0.62, 0.50, 0.44), 0.25 + 0.35 * moon), vec3f(0.66, 0.60, 0.52), tip);
    r.base = mix(r.base, plate, nail);
    r.film.cover = max(r.film.cover, s.nail); r.film.rough = mix(r.film.rough, mix(0.24, 0.10, s.wet), s.nail); r.film.f0 = mix(0.02, 0.045, s.nail);
  }
  // The way light spreads was learned for skin: with a colour whiter than any skin more would come out than went in.
  r.base = clamp(underWater(r.base, mix(r.film.cover, 1.0, 0.83 * r.film.far) * bare * select(1.0, 1.5, s.flow >= 0 && s.wet > 0)), vec3f(0.002), vec3f(0.9));

  r.fine = tilt(s.normal, s.atX, s.atY, vec2f(dot(slope, s.restX), dot(slope, s.restY)) + rise);
  // Red light has forgotten the bumps when it comes out again, blue still shows them.
  r.red = normalize(mix(s.normal, r.fine, 0.18)); r.green = normalize(mix(s.normal, r.fine, 0.50)); r.blue = normalize(mix(s.normal, r.fine, 0.68));
  let drop = slope * (1 - r.film.smoother) * 0.5 + r.film.slope;
  r.wetNormal = tilt(s.normal, s.atX, s.atY, vec2f(dot(drop, s.restX), dot(drop, s.restY)) + rise * (1 - r.film.smoother) * 0.5);

  let rough = clamp(mix(0.60, 0.37, s.oil) * s.rough - 0.03 * one, 0.2, 0.8);
  r.rough = sqrt(sqrt(clamp(pow(rough, 4) + min(lost, 0.14), 0.00004, 1)));
  r.shine = mix(0.72, 1.0, s.oil) * s.shine; r.f0 = 0.028; r.s = s;
  return r;
}

// How much of the light from one direction is thrown back by the surface itself and never reaches the flesh.
fn skinGlance(r: SkinReady, c: f32) -> f32 {
  return mix(r.shine * mirrored(c, r.rough, r.f0), mirrored(c, r.film.rough, r.film.f0), r.film.cover);
}

// Between creases light goes from skin to skin and gets red.
fn skinWarm(open: f32) -> vec3f { return pow(vec3f(open), vec3f(0.80, 0.97, 1.03)); }
fn skinLit(r: SkinReady, l: Light) -> vec3f { return skinLitBy(r, l, skinWarm(l.shown)); }
// shown: the same as l.shown, for each colour
fn skinLitBy(r: SkinReady, l: Light, shown: vec3f) -> vec3f {
  let s = r.s; let c = dot(s.normal, l.to);
  var inside: vec3f;
  if (s.learned > 0.5) { inside = spreadLearned(c, s.curve, s.thick, r.blood); } else { inside = spreadCheap(c, s.curve, s.thick, r.blood); }
  inside += max(vec3f(dot(r.red, l.to), dot(r.green, l.to), dot(r.blue, l.to)), vec3f(0)) - max(c, 0);
  // Drops gather light on the side away from the lamp; those too small to be drawn, as the mean of a whole drop.
  inside *= 1 + clamp(0.8 * dot(s.normal - r.wetNormal, l.to), -0.3, 0.3) * r.film.cover + 0.09 * max(c, 0) * r.film.far;
  let nv = clamp(dot(s.normal, s.toEye), 0, 1);
  let out = (1 - skinGlance(r, nv)) * (1 - skinGlance(r, clamp(c, 0, 1)));
  var colour = r.base * max(inside, vec3f(0)) * shown * out;
  if (l.shown > 0 && c > -0.3) {
    let a = max(r.rough * r.rough, 0.02); let w = max(pow(r.film.rough + r.film.glow, 2), 0.004);
    let dry = r.shine * (0.82 * ggx(r.fine, s.toEye, l.to, a, r.f0) + 0.18 * ggx(r.fine, s.toEye, l.to, a * 0.35, r.f0));
    // Seen or lit along the surface, water throws back nearly all by itself.
    let glint = 1 + (r.film.glint - 1) * smoothstep(0.0, 0.5, min(c, nv));
    var back = mix(dry, glint * ggx(r.wetNormal, s.toEye, l.to, w, r.film.f0), r.film.cover);
    // Beads too small to be drawn. The sides of a dome have every slope up to 45 degrees alike, so an even share of them throws the lamp into the eye.
    if (r.film.far > 0 && c > 0) {
      let near = max(sqrt(0.5 + 0.5 * dot(s.toEye, l.to)), 0.1); let lean = max((c + nv) / (2 * near), 0.5);   // cosines: from half way between lamp and eye to the lamp, and to the skin
      let glitter = (0.02 + 0.98 * pow(1 - near, 5)) * 0.25 / (near * lean * lean * lean) * smoothstep(0.70, 0.82, lean);   // flatter at its rim
      back = mix(back, (1 + 5 * smoothstep(0.0, 0.5, min(c, nv))) * glitter, r.film.far);
    }
    colour += back * l.shown * smoothstep(-0.05, 0.05, c);
  }
  return colour * l.colour;
}

fn skinAround(r: SkinReady) -> vec3f {
  let s = r.s; let nv = clamp(dot(s.normal, s.toEye), 0, 1); let glance = skinGlance(r, nv);
  // What is shaded by skin is lit by skin: warm, not grey. What is shaded by hair is only darker.
  var colour = r.base * aroundSoft(r.green) * pow(vec3f(s.open), vec3f(0.72, 1.12, 1.25)) * s.shade * (1 - glance);
  let open = s.open * s.shade; let hidden = clamp(pow(nv + open, exp2(-16 * r.rough - 1)) - 1 + open, 0, 1);
  // Where another part of the body stands in the way, skin is what is mirrored.
  let skin = 0.8 * r.base * aroundSoft(s.normal);
  colour += r.shine * (1 - r.film.cover) * mirrored(nv, r.rough, r.f0) * mix(skin, aroundMirror(reflect(-s.toEye, r.fine), r.rough), s.clear) * hidden;
  colour += r.film.cover * mirrored(nv, r.film.rough, r.film.f0) * mix(skin, aroundMirror(reflect(-s.toEye, r.wetNormal), r.film.rough), s.clear) * hidden;
  return colour;
}
`;
