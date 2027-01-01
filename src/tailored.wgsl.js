// What tailored.js runs on the graphics card: moving the fine fabric along with the simulated one, and drawing it.
import { fabric } from './fabric.wgsl.js';
import { sceneCode } from './stage.js';

export const moveCode = /* wgsl */ `
struct Hold { ids: vec3u, second: f32, beside: vec3f, third: f32, normal: vec3f, raw: f32, spare: vec4f }
struct Moved { at: vec3f, wet: f32, normal: vec3f, spare: f32 }
@group(0) @binding(0) var<storage, read> holds: array<Hold>;
@group(0) @binding(1) var<storage, read> drawn: array<f32>;
@group(0) @binding(2) var<storage, read> wets: array<f32>;
@group(0) @binding(3) var<storage, read_write> moved: array<Moved>;
override DRAWN = 0u;   // where they begin in their buffers
override WETS = 0u;
override MANY = 0u;
fn three(o: u32) -> vec3f { return vec3f(drawn[o], drawn[o + 1], drawn[o + 2]); }
@compute @workgroup_size(64) fn follow(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= MANY) { return; }
  let h = holds[i]; let share = vec3f(1 - h.second - h.third, h.second, h.third); let o = DRAWN + 6 * h.ids;
  let a = three(o.x); let b = three(o.y); let at = a * share.x + b * share.y + three(o.z) * share.z;
  let up = normalize(three(o.x + 3) * share.x + three(o.y + 3) * share.y + three(o.z + 3) * share.z + vec3f(0, 1e-9, 0));
  let e = b - a; let flat = e - up * dot(e, up); let far = length(flat);
  let t = select(vec3f(1, 0, 0), flat / max(far, 1e-12), far > 1e-9); let frame = mat3x3f(t, cross(up, t), up);
  let n = frame * h.normal;
  moved[i] = Moved(at + frame * h.beside, dot(share, vec3f(wets[WETS + h.ids.x], wets[WETS + h.ids.y], wets[WETS + h.ids.z])), select(n / max(length(n), 1e-9), n, h.raw > 0.5), h.spare.x);
}
`;

// one of the small things, set down where it holds on: its length, or for thread its length and its thickness
const set = /* wgsl */ `
fn setDown(p: vec3f, at: vec3f, up: vec3f, way: vec3f, radius: f32, thread: f32) -> vec3f {
  let l = length(way); let x = way / max(l, 1e-9); let y = normalize(cross(up, x)); let size = mix(vec3f(l), vec3f(l, radius, 0.8 * radius), thread);
  return at + (x * p.x * size.x + y * p.y * size.y + up * p.z * size.z);
}
`;

export const tailoredCode =
  sceneCode +
  fabric +
  set +
  /* wgsl */ `
struct Look {
  colour: vec4f,   // linear; how rough, compared with the picture
  like: vec4f,     // silky, fuzz, what comes back straight on, metal
  paper: vec4f,    // repeats of the fabric for a millimetre, both ways; of the sheet with the seams; how much hides what lies behind
  second: vec4f,   // second colour of a print, its repeats for a millimetre
  small: vec4f,    // radius, 1 for thread
  plain: vec4f,    // 1 for one even colour: then its weave is left out from afar, or one would see where the picture repeats; the mean colour of the picture
}
@group(1) @binding(0) var<uniform> look: Look;
@group(1) @binding(1) var colours: texture_2d<f32>;
@group(1) @binding(2) var normals: texture_2d<f32>;
@group(1) @binding(3) var orm: texture_2d<f32>;      // how open to the light, rough, metal
@group(1) @binding(4) var relief: texture_2d<f32>;   // slopes of seams and hems on the cut pieces, and how open to the light they are
@group(1) @binding(5) var print: texture_2d<f32>;
@group(1) @binding(6) var smooth_: sampler;
override PLAIN = false;   // no fabric: metal, horn, thread
struct Out { @builtin(position) @invariant clip: vec4f, @location(0) at: vec3f, @location(1) normal: vec3f, @location(2) paper: vec2f, @location(3) wet: f32, @location(4) light: f32 }
// What is laid over other clothes counts as a little nearer than it is (so many metres in the fourth number), or the folds under it would come through
fn inFront(at: vec3f, much: f32) -> vec4f { return scene.view * vec4f(at + normalize(scene.eye.xyz - at) * much, 1); }
@vertex fn body(@location(0) at: vec4f, @location(1) normal: vec4f, @location(2) paper: vec2f) -> Out { return Out(inFront(at.xyz, normal.w), at.xyz, normal.xyz, paper, at.w, 1); }
@vertex fn small(@location(0) at: vec4f, @location(1) lies: vec4f, @location(2) way: vec3f, @location(3) p: vec3f, @location(4) n: vec3f, @location(5) light: f32) -> Out {
  let up = lies.xyz; let to = setDown(p, at.xyz, up, way, look.small.x, look.small.y); let x = normalize(way);
  return Out(inFront(to, lies.w), to, normalize(x * n.x + normalize(cross(up, x)) * n.y + up * n.z), vec2f(0), at.w, light);
}
// The depth is settled first, so that the inside of a skirt and one garment under another cost no light.
@vertex fn bodyLies(@location(0) at: vec4f, @location(1) normal: vec4f) -> @builtin(position) @invariant vec4f { return inFront(at.xyz, normal.w); }
@fragment fn lies() {}
fn lamp(l: vec4f, colour: vec4f, shown: f32) -> Light { return Light(l.xyz, colour.rgb, shown); }
fn sent(r: FabricReady, metal: f32, tint: vec3f, l: Light) -> vec3f {
  let cloth = fabricLit(r, l); if (metal < 0.01) { return cloth; }
  return mix(cloth, tint * l.colour * l.shown * ggx(r.n, r.s.toEye, l.to, max(r.rough * r.rough, 0.02), 0.9) * 0.8, metal);
}
@fragment fn clothShown(i: Out, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let ax = dpdx(i.at); let ay = dpdy(i.at); var normal = normalize(i.normal); let toEye = normalize(scene.eye.xyz - i.at);
  var colour = look.colour.rgb * i.light; var rough = look.colour.w; var open = 1.0; var metal = look.like.w; var along = vec3f(0);
  let mx = dpdx(i.paper); let my = dpdy(i.paper);
  if (!PLAIN) {
    let uv = i.paper * look.paper.xy; let far = smoothstep(0.2, 0.9, max(length(mx), length(my)));
    // where the fine fabric is drawn out to twice its length, over a fold that the simulated one does not have, its print fades instead of turning into streaks
    let across = mx.x * my.y - mx.y * my.x; let drawn = 1000 * max(length(ax * my.y - ay * mx.y), length(ay * mx.x - ax * my.x)) / max(abs(across), 1e-12);
    let c = mix(textureSample(colours, smooth_, uv).rgb, look.plain.yzw, max(0.8 * far * look.plain.x, smoothstep(1.9, 3.2, drawn))); let b = (textureSample(normals, smooth_, uv).xy * 2 - 1) * (1 - 0.85 * far); let m = textureSample(orm, smooth_, uv).rgb;
    let s = textureSample(relief, smooth_, i.paper * look.paper.z).rgb; let p = textureSample(print, smooth_, i.paper * look.second.w * vec2f(1, -1)).r;
    if (look.second.w > 0) { colour = mix(colour, look.second.rgb, p); }
    colour *= c; rough *= m.g; metal *= m.b; open = m.r;
    // the two directions of the paper pattern, as they lie in the room
    let whole = mx.x * my.y - mx.y * my.x;
    if (abs(whole) > 1e-12) {
      let u = (ax * my.y - ay * mx.y) / whole; let w = (ay * mx.x - ax * my.x) / whole; let uu = u / max(length(u), 1e-9); let ww = w / max(length(w), 1e-9);
      var bump = uu * b.x - ww * b.y;
      if (look.paper.z > 0) { let rise = (s.rg - 0.5) / -0.33; bump -= 0.8 * (uu * rise.x + ww * rise.y); colour *= clamp(0.35 + 1.3 * s.b, 0.3, 1.35); }
      normal = normalize(normal + bump * (1 - 0.35 * i.wet)); along = ww;
    }
    if (!front) { colour *= 0.72; }
  }
  var r = fabricReady(FabricSurface(normal, toEye, vec3f(i.paper * 0.001, 0), vec3f(0, 0, 1), ax, ay, vec3f(mx * 0.001, 0), vec3f(my * 0.001, 0), colour, rough, look.like.y, 1e-5, clamp(i.wet, 0, 1), open));
  r.f0 = mix(look.like.z, 0.02, r.s.wet);
  let silk = look.like.x * (1 - r.s.wet) * (1 - metal); let flat = along - r.n * dot(along, r.n);
  if (silk > 0 && dot(flat, flat) > 1e-4) {
    // the threads run up the cut piece; where that agrees with up in the room, the room's is taken, because it does not jump from piece to piece
    let threads = normalize(flat); let up = vec3f(0, 1, 0) - r.n * r.n.y; let same = dot(threads, up);
    r.along = normalize(mix(threads * select(-1.0, 1.0, same > 0), up / max(length(up), 1e-3), smoothstep(0.3, 0.6, abs(same)))); r.across = cross(r.n, r.along); r.silk = silk;
    r.tint = mix(vec3f(1), r.base / max(max(r.base.r, max(r.base.g, r.base.b)), 0.02), 0.95 * silk); r.base *= 1 - 0.3 * silk; r.f0 += 0.16 * silk;
  }
  let drops = dropsShine(r.s, scene.sun.xyz); let sun = lamp(scene.sun, scene.sunColour, shadowAt(i.at + r.s.normal * 0.004, i.clip.xy, 0.0024)); let tint = min(colour, vec3f(1));
  var seen = sent(r, metal, tint, sun) + sent(r, metal, tint, lamp(scene.fill, scene.fillColour, 1)) + sent(r, metal, tint, lamp(scene.back, scene.backColour, 1));
  seen += mix(fabricAround(r), tint * aroundMirror(reflect(-toEye, r.n), r.rough) * open, metal) + drops * sun.colour * sun.shown;
  return vec4f(finish(seen), look.paper.w);
}
`;

export const castCode =
  set +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> light: mat4x4f;
struct Look { colour: vec4f, like: vec4f, paper: vec4f, second: vec4f, small: vec4f, spare: vec4f }
@group(1) @binding(0) var<uniform> look: Look;
@vertex fn shadowed(@location(0) at: vec4f) -> @builtin(position) vec4f { return light * vec4f(at.xyz, 1); }
@vertex fn shadowedSmall(@location(0) at: vec4f, @location(1) up: vec3f, @location(2) way: vec3f, @location(3) p: vec3f) -> @builtin(position) vec4f {
  return light * vec4f(setDown(p, at.xyz, up, way, look.small.x, look.small.y), 1);
}
`;
