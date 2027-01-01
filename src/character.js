// A character on the graphics card: skin, eyes and what it wears, moved by its bones, with sweat, blood, water and cold for every point.
//
//   const character = await createCharacter(device, { format, depth, samples }, await loadCharacter('alex.glb'));
//   character.pose(matrices); character.values({ blood: 0.3, sweat }); character.look({ tone: 0.4 });
//   character.eyes({ blink: true });    // or closed: 0 to 1
//   character.prepare(encoder, frame);  // before the picture: its shadow map
//   character.draw(pass, frame);        // into a pass that is open already
import { DEPTH, Stage, colourOf, filled, hexOf, linear, pixelOf, sceneCode, shader } from './stage.js';
import { skinColour, skinColourOf } from './skin_colour.wgsl.js';
import { lightSpreadLooked, spreadTable } from './spread_table.js';
import { moistureLooked, waterTable } from './water_table.js';
import { skin } from './skin.wgsl.js';
import { eye } from './eye.wgsl.js';
import { hair as hairShades } from './hair.wgsl.js';
import { fabric } from './fabric.wgsl.js';
import { skinTileTexture } from './tile.js';
import { evenOut, normalMaker, piecesOf, shapeOf } from './mesh.js';
import { bodyOf, partsOf } from './parts.js';
import { Blink, leanOf, lidsOf, underLids } from './lids.js';
import { placesOf, pointsOf, rayComesNear } from './touch.js';
import { browsOf, withoutBrows } from './brows.js';
import { groom } from './groom.js';
import { rooted } from './roots.js';
import { fullerLips, lighterLips } from './lips.js';
import { creaseToFold, withoutShade } from './nose.js';
import { createHair } from './hair.js';
import { stopsOf } from './hair_moves.js';
import { thicknessOf } from './hair_shape.js';
import { sweatPlaces } from './sweat_places.js';
import { Drips } from './drips.js';
import { OVALS, freeWay, moveOvals, ovalsOf } from './ovals.js';
import { leaning, reliefTexture } from './relief.js';
import { flawTextures, flawsLaid, flawsOf, flawsSeen } from './flaws.js';
import { fineTexture, skinMapTextures, skinMaps } from './skin_maps.js';
import { mayBeBare, outsideCode, skinUnder, underwearOf } from './bare.js';

export const characterCode =
  sceneCode +
  skinColour +
  lightSpreadLooked +
  moistureLooked +
  /* wgsl */ `
// tone, oil, pores, learned; colour, pupil; veins, tears, how far the suit gives way, by how much more of it stays, see underwearOf; what hair leaves of the colour
// of the skin it grows from, and how much of its maps shows; a colour for what stays of the suit, and 1 if there is one; how much of the flaws
// shows, how far the lids are closed; the parts of the body, see ovals.js
struct Look { skin: vec4f, iris: vec4f, eyes: vec4f, scalp: vec4f, underwear: vec4f, flaws: vec4f, ovals: array<vec4f, ${4 * OVALS}> }
struct Under { colour: vec3f, painted: f32, curve: f32, thick: f32, open: f32, none: f32 }   // the skin that is drawn where a suit gives way, see bare.js
struct Part { colour: vec4f, more: vec4f, paint: vec4f }   // of fabric: colour, roughness; fuzz, metres between threads. paint: what the picture is multiplied with; 1 if there is one
@group(1) @binding(0) var<uniform> look: Look;
@group(1) @binding(1) var<storage, read> bones: array<vec4f>;   // three rows for each
@group(1) @binding(2) var grain: texture_2d<f32>;
@group(1) @binding(3) var grainSampler: sampler;
@group(1) @binding(4) var tintMap: texture_2d<f32>;             // of the skin, if there is one
@group(1) @binding(5) var spreadTable: texture_3d<f32>;         // how light spreads in skin
@group(1) @binding(6) var waterTable: texture_2d_array<f32>;    // beads, and chance for drops
@group(1) @binding(7) var reliefMap: texture_2d<f32>;           // of muscles that pull, see relief.js
@group(1) @binding(8) var<storage, read> tense: array<f32>;     // how much of it shows, for each point
@group(1) @binding(9) var<storage, read> under: array<Under>;   // for each point
@group(1) @binding(10) var reliefOfSkin: texture_2d<f32>;       // the maps of this very skin, see skin_maps.js
@group(1) @binding(11) var surfaceOfSkin: texture_2d<f32>;
@group(1) @binding(12) var flawColour: texture_2d<f32>;         // moles and the like, see flaws.js
@group(1) @binding(13) var flawSlopes: texture_2d<f32>;
@group(1) @binding(14) var fineOfSkin: texture_2d<f32>;         // a part of the skin with smaller dots, see skin_maps.js
@group(2) @binding(0) var<uniform> part: Part;
@group(2) @binding(1) var picture: texture_2d<f32>;             // of the colour of this part, or plain white
` +
  skin +
  eye +
  fabric +
  hairShades +
  freeWay +
  leaning +
  skinMaps +
  flawsSeen +
  outsideCode +
  /* wgsl */ `
struct In {
  @location(0) at: vec3f, @location(1) normal: vec3f, @location(2) home: vec3f, @location(3) homeNormal: vec3f, @location(4) k: vec4u, @location(5) w: vec4f,
  @location(6) shape: vec4f, @location(7) marks: vec4f, @location(8) values: vec4f, @location(9) uv: vec4f,
  @location(10) dent: vec3f, @location(11) flow: f32,
}
struct Out {
  @builtin(position) @invariant clip: vec4f, @location(0) at: vec3f, @location(1) normal: vec3f, @location(2) home: vec3f, @location(3) homeNormal: vec3f,
  @location(4) shape: vec4f, @location(5) marks: vec4f, @location(6) values: vec4f, @location(7) down: vec3f,
  @location(8) x: vec3f, @location(9) y: vec3f, @location(10) z: vec3f,   // the turn of an eye, by columns
  @location(11) uv: vec4f,   // z: how much of the light of the room comes through the hair, w: how easily sweat gathers to beads
  @location(12) flow: f32,   // of water over the skin; below 0: not known
  @location(13) free: vec2f,   // how much of the lamp behind, and of what the skin mirrors here, comes past the other parts of the body
  @location(14) more: vec2f,   // how much a muscle pulls; how much of the room a suit sees that gives way: its shape holds that of the skin
}
override BARED = false;   // set for the pipeline that draws a suit which gives way
struct Rows { a: vec4f, b: vec4f, c: vec4f }
fn follow(k: vec4u, w: vec4f) -> Rows {
  var m = Rows(vec4f(0), vec4f(0), vec4f(0));
  for (var i = 0u; i < 4u; i++) { let j = 3u * k[i]; m.a += w[i] * bones[j]; m.b += w[i] * bones[j + 1u]; m.c += w[i] * bones[j + 2u]; }
  return m;
}
fn carried(m: Rows, p: vec4f) -> vec3f { return vec3f(dot(m.a, p), dot(m.b, p), dot(m.c, p)); }
@vertex fn body(i: In, @builtin(vertex_index) point: u32) -> Out {
  let m = follow(i.k, i.w); let p = carried(m, vec4f(i.at + i.dent, 1));
  let open = freeWays(p, normalize(carried(m, vec4f(i.normal, 0))), i.k, i.w);
  var pull = 0.0; if (RELIEF) { pull = tense[point]; }
  var shape = i.shape; var marks = i.marks;
  if (BARED) { let u = under[point]; shape = vec4f(u.curve, u.thick, u.open, u.painted); marks = vec4f(u.colour, i.marks.w); }
  return Out(scene.view * vec4f(p, 1), p, carried(m, vec4f(i.normal, 0)), i.home, i.homeNormal, shape, marks, i.values, -m.b.xyz,
    vec3f(m.a.x, m.b.x, m.c.x), vec3f(m.a.y, m.b.y, m.c.y), vec3f(m.a.z, m.b.z, m.c.z), i.uv, i.flow, open, vec2f(pull, i.shape.z));
}

fn sunLight(shown: f32) -> Light { return Light(scene.sun.xyz, scene.sunColour.rgb, shown); }
fn sunLightOver(spot: Spot, shown: f32) -> Light { return Light(spot.sun, scene.sunColour.rgb, shown); }
fn fillLight(open: f32) -> Light { return Light(scene.fill.xyz, scene.fillColour.rgb, open); }
fn backLight(open: f32) -> Light { return Light(scene.back.xyz, scene.backColour.rgb, open); }

@fragment fn lies() {}   // only depth
// What needs the pixels beside this one, so it is asked for before anything depends on the place.
// plain: the normal without the relief of muscles, sun: the way to it, see relief.js
struct Spot { n: vec3f, plain: vec3f, sun: vec3f, atX: vec3f, atY: vec3f, restX: vec3f, restY: vec3f, tint: vec3f }
fn spotAt(i: Out) -> Spot {
  let plain = normalize(i.normal); let n = leaning(i.normal, i.x, i.y, i.z, i.home.x, i.uv.xy, i.more.x);
  return Spot(n, plain, sunOver(plain, n, i.more.x), dpdx(i.at), dpdy(i.at), dpdx(i.home), dpdy(i.home), 2 * textureSample(tintMap, grainSampler, i.uv.xy).rgb);
}
// colour: what a picture makes of the skin, painted: how much it is one; marks: lip, nail, moist, up the nail; shape: roundness, thickness, openness, how densely hair grows
fn skinThere(i: Out, spot: Spot, colour: vec3f, painted: f32, marks: vec4f, shape: vec4f, maps: SkinMaps) -> vec3f {
  var s = skinAt(i.at, spot.n, normalize(scene.eye.xyz - i.at), i.home, normalize(i.homeNormal));
  s.down = normalize(i.down); s.atX = spot.atX; s.atY = spot.atY; s.restX = spot.restX; s.restY = spot.restY;
  s.curve = shape.x; s.thick = shape.y; s.open = shape.z; s.shade = i.uv.z; s.lip = marks.x; s.nail = marks.y; s.moist = marks.z; s.nailUp = marks.w;
  s.melanin = look.skin.x; s.oil = look.skin.y; s.pores = look.skin.z; s.learned = look.skin.w; s.time = scene.eye.w;
  s.tint = spot.tint * colour; s.painted = painted;
  s.tint *= mix(vec3f(1), look.scalp.rgb, shape.w); s.oil *= 1 - shape.w;
  s.blood = i.values.x; s.sweat = clamp(i.values.y, 0, 1); s.wet = clamp(i.values.z, 0, 1); s.cold = clamp(i.values.w, 0, 1); s.flow = i.flow; s.gathers = i.uv.w; s.clear = i.free.y;
  s.rise = maps.rise; s.lost = maps.lost; s.rough = maps.rough; s.shine = maps.shine;
  let r = skinReady(s);
  let sun = shadowInSkin(i.at, spot.plain, s.thick, i.clip.xy); let open = s.open * s.shade; let soft = skinWarm(s.open) * s.shade;
  return skinAround(r) + skinLitBy(r, sunLightOver(spot, sun.g), sun) + skinLitBy(r, fillLight(open), soft) + skinLitBy(r, backLight(open * i.free.x), soft * i.free.x);
}
@fragment fn skinShown(i: Out) -> @location(0) vec4f {
  let spot = spotAt(i); let flaws = flawsAt(i.uv.xy, i.home, look.flaws.x); let fine = fineAt(i.uv.xy, i.home, look.scalp.w);
  let colour = textureSample(picture, grainSampler, i.uv.xy).rgb * part.paint.rgb * flaws.tint * fine.light;
  var maps = mapsAt(i.uv.xy, i.home, look.scalp.w); maps.rise += flaws.rise + fine.rise; maps.lost += flaws.lost + fine.lost; maps.rough *= flaws.rough;
  return vec4f(finish(skinThere(i, spot, colour, part.paint.w, i.marks, i.shape, maps)), 1);
}

@fragment fn eyeShown(i: Out) -> @location(0) vec4f {
  // The clear front does not sit where the eye looks, but a little further out: i.shape.w, an angle.
  let c = cos(i.shape.w); let d = sin(i.shape.w); let aside = mat3x3f(c, 0, -d, 0, 1, 0, d, 0, c);
  let turn = mat3x3f(normalize(i.x), normalize(i.y), normalize(i.z)) * aside; let place = normalize(i.home) * aside; let n = turn * place;
  let s = EyeSurface(normalize(scene.eye.xyz - i.at), n, place, turn, look.iris.rgb, look.iris.w, clamp(look.eyes.x + 0.3 * max(i.values.x, 0), 0, 1), max(look.eyes.y, i.values.z), i.shape.z * i.uv.z, i.shape.x,
    vec4f(max(i.marks.x - look.flaws.y * 0.011, 0), i.marks.yzw), look.flaws.z);
  let r = eyeReady(s); let shown = shadowAt(i.at + n * 0.002, i.clip.xy, 0.0024);
  return vec4f(finish(eyeAround(r) + eyeLit(r, sunLight(shown)) + eyeLit(r, fillLight(s.open))), 1);
}

fn clothThere(i: Out, spot: Spot, colour: vec3f, open: f32) -> vec3f {
  let r = fabricReady(FabricSurface(spot.n, normalize(scene.eye.xyz - i.at), i.home, normalize(i.homeNormal), spot.atX, spot.atY, spot.restX, spot.restY,
    colour, part.colour.w, part.more.x, part.more.y, clamp(max(i.values.z, 0.8 * (i.values.y - 0.3)), 0, 1), open));
  let drops = dropsShine(r.s, scene.sun.xyz); let sun = sunLightOver(spot, shadowAt(i.at + r.s.normal * 0.003, i.clip.xy, 0.0024));
  let seen = fabricAround(r) + fabricLit(r, sun) + fabricLit(r, fillLight(open)) + fabricLit(r, backLight(open * i.free.x));
  return seen + max(drops, 0) * sun.colour * sun.shown;
}
@fragment fn clothShown(i: Out) -> @location(0) vec4f {
  let spot = spotAt(i); let colour = part.colour.rgb * textureSample(picture, grainSampler, i.uv.xy).rgb;
  return vec4f(finish(clothThere(i, spot, colour, i.shape.z * i.uv.z)), 1);
}
// A suit that gives way: the vertex stage brings the skin under it in marks and shape, see Under, and in marks.w where it may. In the zone and at its edge there is
// no skin, whatever is in look: that is closed fabric, as the suit is, only its colour may be another.
@fragment fn bareShown(i: Out) -> @location(0) vec4f {
  let spot = spotAt(i); let cloth = part.colour.rgb * textureSample(picture, grainSampler, i.uv.xy).rgb;
  let apart = outside(i.marks.w); let soft = clamp(fwidth(apart), 1e-3, 1); let free = clamp((apart - max(look.eyes.w, 0)) / soft, 0, 1);
  let bare = look.eyes.z * free; var seen = vec3f(0);
  // What goes away altogether keeps its colour while it does.
  let colour = mix(cloth, look.underwear.rgb, select(look.eyes.z * look.underwear.w, 0.0, free == 1));
  if (bare < 1) { seen = (1 - bare) * clothThere(i, spot, colour, i.more.y * i.uv.z); }
  if (bare > 0) { seen += bare * skinThere(i, spot, i.marks.rgb, i.shape.w, vec4f(0), vec4f(i.shape.xyz, 0), noMaps()); }
  return vec4f(finish(seen), 1);
}

// Lashes: lines with a thickness, see lashes.js. Finer than a pixel they are drawn a pixel wide and let through what is behind them.
struct Lash { @builtin(position) clip: vec4f, @location(0) at: vec3f, @location(1) along: vec3f, @location(2) side: f32, @location(3) @interpolate(flat) chance: f32, @location(4) share: f32 }
@vertex fn lash(@location(0) at: vec3f, @location(1) along: vec3f, @location(4) k: vec4u, @location(5) w: vec4f, @location(6) more: vec4f) -> Lash {
  let m = follow(k, w); var p = carried(m, vec4f(at, 1)); let t = normalize(carried(m, vec4f(along, 0)) + vec3f(0, 1e-9, 0));
  let to = scene.eye.xyz - p; let pixel = length(to) * scene.fill.w; let wide = max(more.y, pixel);
  p += normalize(cross(t, to) + vec3f(1e-9)) * more.x * wide / 2;
  return Lash(scene.view * vec4f(p, 1), p, t, more.x, more.w, min(1, more.y / wide));
}
@fragment fn lashShown(i: Lash) -> @location(0) vec4f {
  let v = normalize(scene.eye.xyz - i.at); let t = normalize(i.along); let across = normalize(cross(t, v)); let front = cross(across, t);
  let s = HairSurface(v, t, normalize(front + 0.6 * across * i.side), hairDyed(part.colour.rgb), 0.5, 0, 1, i.chance);   // hardly any shine
  let c = hairAround(s) + hairLit(s, sunLight(shadowAt(i.at + scene.sun.xyz * 0.004, i.clip.xy, 0.0024))) + hairLit(s, fillLight(1));
  return vec4f(finish(c), i.share);
}
`;
const castCode = /* wgsl */ `
@group(0) @binding(0) var<uniform> light: mat4x4f;
@group(1) @binding(1) var<storage, read> bones: array<vec4f>;
// with the dents: skin that is pressed in would else lie in the shadow of where it was
@vertex fn shadowed(@location(0) at: vec3f, @location(4) k: vec4u, @location(5) w: vec4f, @location(10) dent: vec3f) -> @builtin(position) vec4f {
  let p = vec4f(at + dent, 1); var o = vec3f(0);
  for (var i = 0u; i < 4u; i++) { let j = 3u * k[i]; o += w[i] * vec3f(dot(bones[j], p), dot(bones[j + 1u], p), dot(bones[j + 2u], p)); }
  return light * vec4f(o, 1);
}`;

const attribute = (shaderLocation, format, offset = 0) => ({ shaderLocation, format, offset });
const AT = { arrayStride: 24, attributes: [attribute(0, 'float32x3'), attribute(1, 'float32x3', 12)] },
  HOME = { arrayStride: 24, attributes: [attribute(2, 'float32x3'), attribute(3, 'float32x3', 12)] },
  HANG = { arrayStride: 16, attributes: [attribute(4, 'uint16x4'), attribute(5, 'unorm16x4', 8)] },
  MORE = [6, 7].map((l) => ({ arrayStride: 16, attributes: [attribute(l, 'float32x4')] })),
  VALUES = { arrayStride: 20, attributes: [attribute(8, 'float32x4'), attribute(11, 'float32', 16)] },
  UV = { arrayStride: 16, attributes: [attribute(9, 'float32x4')] },
  DENT = { arrayStride: 12, attributes: [attribute(10, 'float32x3')] };

// The middle between the eyes, and how far they are apart; undefined without two eyes.
function faceOf(eyeballs) {
  const [left, right] = [1, -1].map((side) => eyeballs.filter((b) => b[0] * side > 0));
  if (!left.length || !right.length) return undefined;
  const mean = (list) => [0, 1, 2].map((a) => list.reduce((s, b) => s + b[a] / list.length, 0)),
    [l, r] = [mean(left), mean(right)];
  return { at: l.map((v, a) => (v + r[a]) / 2), apart: Math.hypot(...l.map((v, a) => v - r[a])) };
}

// The hair of a file as it is drawn: more strands and, if it is known where each should grow, every one from a root of its own, with fine ones at the hairline.
function fuller(hair, asked) {
  const set = { times: PHONE ? 2 : 3, ...asked },
    even = hair.roots && set.roots !== false;
  return even ? rooted(groom(hair, { ...set, baby: 0 }), hair.roots) : groom(hair, set);
}

// How densely hair grows around a point of the skin: 0 to 1.
function growthOf({ count, points, at }) {
  const cell = 0.008,
    cells = new Map(),
    key = (p) => p.map((v) => Math.floor(v / cell)).join();
  for (let s = 0; s < count; s++) {
    const o = 3 * s * points,
      root = [at[o], at[o + 1], at[o + 2]],
      k = key(root);
    cells.has(k) ? cells.get(k).push(root) : cells.set(k, [root]);
  }
  const enough = (12 * count) / 14000; // roots within 8 mm on a well covered head: some 40 of 14,000
  return (x, i) => {
    const p = [x[3 * i], x[3 * i + 1], x[3 * i + 2]];
    let n = 0;
    for (let c = 0; c < 27; c++)
      for (const r of cells.get(key([p[0] + ((c % 3) - 1) * cell, p[1] + ((((c / 3) | 0) % 3) - 1) * cell, p[2] + (((c / 9) | 0) - 1) * cell])) || [])
        if (Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]) < cell) n++;
    return Math.min(1, n / enough);
  };
}

// A picture on the graphics card: from an image (ImageBitmap, canvas), from { bytes, type } as a file holds it, or a GPUTexture as it is. Without one: `plain`, everywhere.
async function pictureTexture(device, given, plain, change = (image) => image) {
  if (given instanceof GPUTexture) return { texture: given, image: null };
  const T = GPUTextureUsage;
  if (!given) {
    const texture = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: T.TEXTURE_BINDING | T.COPY_DST });
    device.queue.writeTexture({ texture }, new Uint16Array(4).fill(plain === 1 ? 0x3c00 : 0x3800), {}, [1, 1]); // 1 or 0.5 as half floats
    return { texture, own: true, image: null };
  }
  const image = change(given.bytes ? await createImageBitmap(new Blob([given.bytes], { type: given.type }), { colorSpaceConversion: 'none' }) : given);
  const levels = 1 + Math.floor(Math.log2(Math.max(image.width, image.height)));
  const texture = device.createTexture({
    size: [image.width, image.height],
    format: 'rgba8unorm-srgb',
    mipLevelCount: levels,
    usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT,
  });
  let source = image;
  for (let level = 0; level < levels; level++) {
    const size = [Math.max(1, image.width >> level), Math.max(1, image.height >> level)];
    if (level) source = await createImageBitmap(source, { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: 'medium' });
    device.queue.copyExternalImageToTexture({ source }, { texture, mipLevel: level }, size);
  }
  return { texture, own: true, image };
}

// (u, v) -> the colour there, linear, of a picture made size x size.
function pixelsOf(image, size) {
  const paper = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
  paper.drawImage(image, 0, 0, size, size);
  const { data } = paper.getImageData(0, 0, size, size),
    at = (t) => Math.max(0, Math.min(size - 1, Math.floor((t % 1) * size)));
  return (u, v) => [0, 1, 2].map((k) => linear(data[4 * (at(v) * size + at(u)) + k] / 255));
}
// How a bone stands to the head: 12 numbers. m: matrices, a and h: where those of the bone and of the head begin
function fromHead(m, a, h) {
  const out = new Float32Array(12);
  for (let q = 0; q < 3; q++)
    for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) out[4 * q + k] += m[h + 4 * c + q] * (m[a + 4 * c + k] - (k === 3 ? m[h + 4 * c + 3] : 0));
  return out;
}
// The mean colour (linear) that a picture gives the skin, without lips, nails and what is always wet.
function meanColour(image, { points: x, uv, faces }, marks, parts) {
  const colour = pixelsOf(image, 256),
    sum = [0, 0, 0];
  let all = 0;
  for (const p of parts)
    for (let f = p.from; f < p.from + p.count; f += 3) {
      const [a, b, c] = faces.subarray(f, f + 3);
      if ([a, b, c].some((i) => marks[4 * i] + marks[4 * i + 1] + marks[4 * i + 2] > 0.1)) continue;
      const e = [0, 1, 2].map((k) => x[3 * b + k] - x[3 * a + k]),
        g = [0, 1, 2].map((k) => x[3 * c + k] - x[3 * a + k]);
      const area = Math.hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]);
      colour(...[0, 1].map((k) => (uv[2 * a + k] + uv[2 * b + k] + uv[2 * c + k]) / 3)).forEach((v, k) => (sum[k] += area * v));
      all += area;
    }
  return sum.map((v) => v / (all || 1));
}
// The tone whose colour comes closest.
function toneOf(colour) {
  let best = 0,
    least = Infinity;
  for (let t = 0; t <= 1; t += 0.005) {
    const off = skinColourOf(t, 0).reduce((sum, v, k) => sum + Math.log(v / Math.max(colour[k], 1e-3)) ** 2, 0);
    if (off < least) [best, least] = [t, off];
  }
  return best;
}

const cut = (list, from, many) => (list.subarray ? list.subarray(from, from + many) : list.slice(from, from + many));
const PHONE = globalThis.matchMedia?.('(pointer: coarse)').matches;
const BROWS = [0.065, 0.034, 0.02]; // brown, linear; look({ fabric: { brows: { colour } } }) takes another
const OUTWARD = 0.087; // five degrees, from where an eye looks to the middle of its iris
const LOOK = {
  tone: 0.35,
  oil: 0.35,
  pores: 1,
  learned: true,
  iris: [0.12, 0.17, 0.2],
  pupil: 0.4,
  veins: 0.1,
  tears: 0.6,
  bare: 0,
  underwear: null,
  maps: 1,
  flaws: 0.7,
  lidShade: 1,
};

/* mesh: { points (n x 3), normals, faces, bones (n x 4), weights (n x 4), parts: [[name, from, to]] } as loadCharacter gives it. All but points and faces may be missing.
   Also, if there are any:
     colours {name: [r, g, b]} and pictures {name: { bytes, type } or an image or a GPUTexture}, laid on by uv. A picture of skin shows as it is at rest; blood,
       cold, water and another tone change it as they change skin.
     shape (n x 4: roundness per metre, thickness in metres, openness, 0), else it is worked out here
     tone (0 to 1): how dark the skin in its picture is, else it is read from the picture
     marks (n x 4: lip, nail, always moist, how far up the nail; on fabric only the fourth counts: where the suit may give way to skin, see bare.js)
     hair, as createHair wants it: then the character makes it, moves it and draws it. character.hair is what createHair gives; options.hair = false: none.
   options.kinds: {name: 'skin' | 'eyes' | 'fabric' | 'lashes'} where the name does not tell.
   options.tint: a map for freckles, make-up and the like, on top of everything: an image, or a GPUTexture of your own. It is multiplied with the colour of the
     skin; middle grey in light (188 of 255 in an image) changes nothing.
   options.groom: how the hair of the file is made fuller, see groom.js: { times, lock, wave, stray, uneven, baby }; false: as it is in the file. Without it there
     are three strands for each one of the file, two where a finger is the pointer, as phones are slower. roots: false in it lets hair spring from the spots it has
     in the file, even if mesh.hair.roots, see roots.js, knows better.
   options.nose = false: leaves the crease beside the nose where, and as dark as, the picture of the skin has it, see nose.js.
   options.lips = false: leaves lips as thin and as dark as the file has them, see lips.js.
   options.brows = false: leaves out the eyebrows that a face with two eyes is given, see brows.js, and leaves those that are painted on it.
   maps: { bytes, type } or an image: height, roughness and shine of its skin in one picture, laid on by uv, see skin_maps.js
   fine: { bytes, type, at: [left, top, wide, high] }: a part of its uv with smaller dots on top of these and of its colour, see skin_maps.js
   options.flaws: what makes skin real, on a face with two eyes and uv, see flaws.js: { seed, freckles, pores, vessels }, the last three say how many; false: none.
   options.lashes = 'even': the lashes of the file as they are, else they are made finer and uneven, with shorter ones in between, see lashes.js.
   options.lids = false: leaves out the eyelids that a face without moving ones is given, see lids.js; then eyes() does nothing.
   Lashes let through what is behind them, so draw the room before the character. */
export async function createCharacter(device, options, given) {
  const { format, depth = 'depth24plus', samples = 4, kinds = {} } = options,
    n = given.points.length / 3,
    stage = new Stage(device, options);
  const { VERTEX: V, FRAGMENT: F } = GPUShaderStage,
    U = GPUBufferUsage;
  const faces = Uint32Array.from(given.faces),
    home = Float32Array.from(given.points),
    lids = options.lids === false ? null : lidsOf({ ...given, points: home, faces, parts: given.parts || [] }),
    mesh = lids?.mesh || given,
    blink = new Blink(),
    remake = normalMaker({ points: home, faces }),
    homeNormals = mesh.normals?.length ? Float32Array.from(mesh.normals) : remake(home);
  const parts = partsOf({ points: home, faces, parts: mesh.parts }, kinds, options.lashes !== 'even'),
    solid = parts.filter((p) => p.kind !== 'lashes'),
    body = bodyOf({ faces }, parts);
  const shape = Float32Array.from(mesh.shape || shapeOf({ points: home, faces: body, normals: homeNormals })),
    marks = Float32Array.from(mesh.marks || new Float32Array(4 * n)),
    uv = Float32Array.from(mesh.uv?.length ? mesh.uv : new Float32Array(2 * n));
  // The shade of clothes: they do not follow every fold of the body. Points that skin uses as well keep theirs.
  const asSkin = shape.slice(); // and as it is without a suit
  const onSkin = new Set(parts.filter((p) => p.kind === 'skin').flatMap((p) => Array.from(faces.subarray(p.from, p.from + p.count))));
  for (const p of parts)
    if (p.kind === 'fabric') {
      const own = faces.subarray(p.from, p.from + p.count),
        kept = [...new Set(own)].filter((i) => onSkin.has(i)).map((i) => [i, shape[4 * i + 2]]);
      evenOut({ points: home, faces: own }, shape, 0.02, 4, 2);
      for (const [i, v] of kept) shape[4 * i + 2] = v;
    }

  // ---- which bones, and an eye's own axes ----
  const hang = new Uint16Array(8 * n);
  let bonesUsed = 1;
  for (let i = 0; i < n; i++) {
    const w = mesh.weights ? Array.from(mesh.weights.slice(4 * i, 4 * i + 4)) : [1, 0, 0, 0],
      all = w.reduce((a, b) => a + b, 0) || 1;
    for (let k = 0; k < 4; k++) {
      const bone = mesh.bones ? mesh.bones[4 * i + k] : 0;
      hang[8 * i + k] = w[k] ? bone : 0;
      hang[8 * i + 4 + k] = Math.round((w[k] / all) * 65535);
      if (w[k]) bonesUsed = Math.max(bonesUsed, bone + 1);
    }
  }
  const still = new Float32Array(6 * n);
  const interleave = (x, y, out) => {
    for (let i = 0; i < n; i++)
      for (let a = 0; a < 3; a++) {
        out[6 * i + a] = x[3 * i + a];
        out[6 * i + 3 + a] = y[3 * i + a];
      }
    return out;
  };
  const homes = interleave(home, homeNormals, new Float32Array(6 * n)),
    moved = new Float32Array(3 * n),
    movedNormals = new Float32Array(3 * n);
  const eyeballs = [];
  for (const p of parts)
    if (p.kind === 'eyes') {
      // Each eyeball is a piece of its own. It looks along +z as it was made.
      for (const ball of piecesOf({ points: home, faces }, p.from / 3, (p.from + p.count) / 3)) {
        const lo = [0, 1, 2].map((a) => Math.min(...ball.map((i) => home[3 * i + a]))),
          hi = [0, 1, 2].map((a) => Math.max(...ball.map((i) => home[3 * i + a])));
        const middle = lo.map((l, a) => (a < 2 ? (l + hi[a]) / 2 : l + (hi[0] - lo[0]) / 2)); // the bulge in front does not count
        const radius = (hi[0] - lo[0]) / 2,
          aside = Math.abs(middle[0]) > radius / 2 ? Math.sign(middle[0]) * OUTWARD : 0;
        eyeballs.push(middle);
        for (const i of ball) {
          for (let a = 0; a < 3; a++) homes[6 * i + a] = home[3 * i + a] - middle[a];
          shape[4 * i] = radius; // an eye has no use for its roundness, so these two places are free
          shape[4 * i + 3] = aside;
        }
      }
    }

  // ---- eyebrows ----
  const face = faceOf(eyeballs),
    skins = parts.filter((p) => p.kind === 'skin'),
    lips = options.lips !== false && face && fullerLips({ points: home, normals: homeNormals, faces }, skins, face, marks, [shape, asSkin], remake);
  if (lips)
    for (const p of skins)
      for (const i of new Set(faces.subarray(p.from, p.from + p.count))) {
        homes.set(home.subarray(3 * i, 3 * i + 3), 6 * i);
        homes.set(homeNormals.subarray(3 * i, 3 * i + 3), 6 * i + 3);
      }
  const brows = options.brows === false || !face ? null : browsOf({ points: home, normals: homeNormals, faces }, skins, face, hang);
  if (brows) parts.push({ name: 'brows', kind: 'lashes', from: 0, count: 0, lashes: brows });

  // The eyes turn, the lids do not: so what is written about them follows.
  const follows = face && underLids({ points: home, faces }, skins, parts.filter((p) => p.kind === 'eyes'), face, marks),
    eyesAt = [Infinity, 0]; // from this point to that
  for (const p of parts)
    if (p.kind === 'eyes')
      for (let f = p.from; f < p.from + p.count; f++) {
        eyesAt[0] = Math.min(eyesAt[0], faces[f]);
        eyesAt[1] = Math.max(eyesAt[1], faces[f]);
      }
  if (!face) for (const p of parts) if (p.kind === 'eyes') for (const i of new Set(faces.subarray(p.from, p.from + p.count))) marks.set([1, 1, 0, 0], 4 * i);

  // ---- hair ----
  // It lies on skin and clothes, and it shades the skin under it.
  const hair = options.hair === false ? null : mesh.hair,
    thickness = hair && thicknessOf(hair, 0.00015),
    grown = hair?.guides && options.groom !== false ? fuller(hair, options.groom) : hair,
    scalp = [];
  const through = hair ? thickness.around(home, homeNormals, 0.05, 0.4) : new Float32Array(n).fill(1);
  const begins = (role) => {
    const k = mesh.joints?.indexOf(mesh.extras?.neural_character?.roles?.[role]) ?? -1;
    return k >= 0 && mesh.places ? mesh.places.subarray(3 * k, 3 * k + 3) : null;
  };
  const gathers = sweatPlaces({ x: home, normals: homeNormals, marks }, { face, neck: begins('neck') });
  if (hair) {
    bonesUsed = Math.max(bonesUsed, (hair.bone || 0) + 1);
    for (let i = 0; i < n; i++) if (thickness(home.subarray(3 * i, 3 * i + 3), homeNormals.subarray(3 * i, 3 * i + 3), 0.05) > 1) scalp.push(i);
    const grows = growthOf(grown);
    for (const p of parts)
      if (p.kind === 'skin') for (const i of new Set(faces.subarray(p.from, p.from + p.count))) shape[4 * i + 3] = grows(home, i);
  }

  // ---- bounds: a ball around each bone's points, moved with it ----
  const balls = Array.from({ length: bonesUsed }, () => ({ lo: [9e9, 9e9, 9e9], hi: [-9e9, -9e9, -9e9] }));
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 4; k++)
      if (hang[8 * i + 4 + k] > 16000) {
        const b = balls[hang[8 * i + k]];
        for (let a = 0; a < 3; a++) {
          b.lo[a] = Math.min(b.lo[a], home[3 * i + a]);
          b.hi[a] = Math.max(b.hi[a], home[3 * i + a]);
        }
      }
  if (hair) {
    const b = balls[hair.bone || 0];
    for (let i = 0; i < hair.at.length; i++) {
      b.lo[i % 3] = Math.min(b.lo[i % 3], hair.at[i]);
      b.hi[i % 3] = Math.max(b.hi[i % 3], hair.at[i]);
    }
  }
  let middle = [0, 0, 0],
    size = 1;
  const measure = (m) => {
    const lo = [9e9, 9e9, 9e9],
      hi = [-9e9, -9e9, -9e9];
    balls.forEach((b, k) => {
      if (b.lo[0] > b.hi[0]) return;
      const c = b.lo.map((l, a) => (l + b.hi[a]) / 2),
        r = Math.hypot(...b.lo.map((l, a) => (b.hi[a] - l) / 2)),
        o = 12 * k;
      for (let a = 0; a < 3; a++) {
        const p = m[o + 4 * a] * c[0] + m[o + 4 * a + 1] * c[1] + m[o + 4 * a + 2] * c[2] + m[o + 4 * a + 3];
        lo[a] = Math.min(lo[a], p - r);
        hi[a] = Math.max(hi[a], p + r);
      }
    });
    middle = lo.map((l, a) => (l + hi[a]) / 2);
    size = Math.hypot(...lo.map((l, a) => (hi[a] - l) / 2)) * 1.02 + 0.005;
  };

  // ---- memory ----
  const now = interleave(home, homeNormals, still),
    values = Float32Array.from({ length: 5 * n }, (_, k) => (k % 5 < 4 ? 0 : -1)), // blood, sweat, wet, cold, runs; for each point
    look = { ...LOOK };
  // The light on the lids: now holds the directions with what their turn adds, straight those without it, for the points it is about
  const lean = lids && leanOf(lids, { points: home, faces }, hang);
  let straight = lean && homeNormals.slice(3 * lean.from, 3 * lean.to + 3),
    downs = lids?.eyes.map(() => 0), // how far the eyes looked down then
    shaped = false; // does a page shape the body on the card itself? Then what lies there is not ours to write
  const leaned = () => {
    const add = lean.lean(closed, downs, offBy ? moved : home);
    for (let i = lean.from, k = 0; i <= lean.to; i++) for (let a = 0; a < 3; a++, k++) now[6 * i + 3 + a] = straight[k] + add[k];
  };
  const lightLids = () => {
    if (shaped) return;
    leaned();
    device.queue.writeBuffer(buffers.at, 24 * lean.from, now, 6 * lean.from, 6 * (lean.to - lean.from + 1));
  };
  const textures = [await pictureTexture(device, options.tint, 0.5), await pictureTexture(device, null, 1)],
    [tint, white] = textures;
  for (const p of parts) {
    if (p.kind === 'eyes') continue;
    p.picture = white;
    if (mesh.pictures?.[p.name] && mesh.uv?.length) {
      const own = { points: home, uv, faces },
        clean = (image) => {
          if (options.nose !== false && creaseToFold(own, [p], face, pixelsOf(image, 1024))) image = withoutShade(image, own, [p], face);
          if (lips) image = lighterLips(image, own, [p], face);
          return brows ? withoutBrows(image, own, [p], face) : image;
        };
      textures.push((p.picture = await pictureTexture(device, mesh.pictures[p.name], 1, face && p.kind === 'skin' ? clean : undefined)));
    }
  }
  // Its maps are extra: if they cannot be read, the skin is drawn without them.
  const maps =
    mesh.maps && mesh.uv?.length
      ? await skinMapTextures(device, mesh.maps).catch((error) => (console.warn(`the maps of the skin are left out: ${error.message}`), null))
      : null;
  const fine =
    mesh.fine && mesh.uv?.length
      ? await fineTexture(device, mesh.fine).catch((error) => (console.warn(`the finer part of the skin is left out: ${error.message}`), null))
      : null;
  // Flaws are painted for this face, on a picture of their own.
  let flaws = null;
  if (options.flaws !== false && face && mesh.uv?.length) {
    const own = { points: home, normals: homeNormals, uv, faces },
      list = flawsOf(own, skins, face, marks, options.flaws || {});
    if (list.length)
      flaws = await flawTextures(device, list, flawsLaid(list, own, skins), PHONE ? 1024 : 2048).catch(
        (error) => (console.warn(`the flaws of the skin are left out: ${error.message}`), null),
      );
  }
  // A picture of skin says itself how dark it is: with that tone it shows as it is.
  const painted = parts.filter((p) => p.kind === 'skin' && p.picture !== white),
    readable = painted.filter((p) => p.picture.image);
  if (readable.length) {
    // one tone for all pictures, so that face and body stay as they were painted
    const means = readable.map((p) => meanColour(p.picture.image, { points: home, uv, faces }, marks, [p]));
    look.tone = mesh.tone ?? toneOf([0, 1, 2].map((k) => means.reduce((sum, m) => sum + m[k] / means.length, 0)));
  }
  // Three rows of four for each bone, as the file counts them, those of the lids at the end.
  const skeleton = new Float32Array(12 * Math.max(bonesUsed, mesh.joints?.length || 0)),
    told = lids ? lids.first : skeleton.length / 12; // so many come from pose()
  for (let i = 0; i < skeleton.length; i += 12) skeleton[i] = skeleton[i + 5] = skeleton[i + 10] = 1;
  const ovals = ovalsOf({ points: home, faces, parts: solid.filter((p) => p.kind !== 'eyes') }, hang, told),
    ovalsNow = new Float32Array(16 * OVALS);
  let from = null, // for each bone of the file, which one of those that pose() is given; null: the same
    closed = 0;
  const plain = skinColourOf(look.tone, 0).map((v) => 1 / v);
  const buffers = {
    at: filled(device, now, U.VERTEX | U.STORAGE),
    home: filled(device, homes, U.VERTEX),
    hang: filled(device, hang, U.VERTEX | U.STORAGE),
    shape: filled(device, shape, U.VERTEX),
    marks: filled(device, marks, U.VERTEX),
    values: filled(device, values, U.VERTEX),
    uv: filled(
      device,
      Float32Array.from({ length: 4 * n }, (_, k) => [uv[2 * (k >> 2)], uv[2 * (k >> 2) + 1], through[k >> 2], gathers[k >> 2]][k & 3]),
      U.VERTEX,
    ),
    dents: filled(device, new Float32Array(3 * n), U.VERTEX),
    faces: filled(device, faces, U.INDEX),
    bones: filled(device, skeleton, U.STORAGE),
    look: device.createBuffer({ size: 96 + 4 * ovalsNow.length, usage: U.UNIFORM | U.COPY_DST }),
  };
  const grain = skinTileTexture(device),
    spread = await spreadTable(device),
    water = waterTable(device);
  const own = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V | F, buffer: {} },
      { binding: 1, visibility: V, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: F, texture: {} },
      { binding: 3, visibility: F, sampler: {} },
      { binding: 4, visibility: F, texture: {} },
      { binding: 5, visibility: F, texture: { viewDimension: '3d' } },
      { binding: 6, visibility: F, texture: { viewDimension: '2d-array' } },
      { binding: 7, visibility: F, texture: {} },
      { binding: 8, visibility: V, buffer: { type: 'read-only-storage' } },
      { binding: 9, visibility: V, buffer: { type: 'read-only-storage' } },
      { binding: 10, visibility: F, texture: {} },
      { binding: 11, visibility: F, texture: {} },
      { binding: 12, visibility: F, texture: {} },
      { binding: 13, visibility: F, texture: {} },
      { binding: 14, visibility: F, texture: {} },
    ],
  });
  const partLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: F, buffer: {} },
      { binding: 1, visibility: F, texture: {} },
    ],
  });
  const repeating = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 2,
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const groupWith = ({ picture, tense }) =>
    device.createBindGroup({
      layout: own,
      entries: [
        { buffer: buffers.look },
        { buffer: buffers.bones },
        grain.createView(),
        repeating,
        tint.texture.createView(),
        spread.createView(),
        water.createView(),
        picture.createView(),
        { buffer: tense },
        { buffer: under },
        (maps?.relief || white.texture).createView(),
        (maps?.surface || white.texture).createView(),
        (flaws?.colour || white.texture).createView(),
        (flaws?.slopes || white.texture).createView(),
        (fine || white.texture).createView(),
      ].map((resource, binding) => ({ binding, resource })),
    });
  const smooth = { picture: reliefTexture(device, { size: 1, data: new Int8Array(4) }), tense: filled(device, new Float32Array(1), U.STORAGE) };
  let under = filled(device, new Float32Array(8), U.STORAGE), // the skin under a suit, once somebody wants to see it
    group = groupWith(smooth),
    relief = null, // { picture, tense, pipes }, once there is one
    pulls = false; // does it show?
  for (const p of parts)
    if (p.picture) {
      p.uniform = device.createBuffer({ size: 48, usage: U.UNIFORM | U.COPY_DST });
      p.group = device.createBindGroup({
        layout: partLayout,
        entries: [
          { binding: 0, resource: { buffer: p.uniform } },
          { binding: 1, resource: p.picture.texture.createView() },
        ],
      });
      p.paint = painted.includes(p) ? [...plain, 1] : [1, 1, 1, 0];
      p.cloth = { colour: mesh.colours?.[p.name] || (p.lashes === brows && BROWS) || [0.3, 0.32, 0.35], rough: 0.7, fuzz: 0.4, thread: 0.0009 };
      if (p.lashes) {
        const { like, more, lines, faces: own } = p.lashes,
          same = new Uint16Array(8 * (like?.length || 0));
        like?.forEach((i, v) => same.set(hang.subarray(8 * i, 8 * i + 8), 8 * v));
        p.memory = [filled(device, lines, U.VERTEX), filled(device, p.lashes.hang || same, U.VERTEX), filled(device, more, U.VERTEX), filled(device, own, U.INDEX)];
        p.count = own.length;
      }
    }

  // ---- pipelines ----
  const [code, castModule] = await Promise.all([shader(device, characterCode, 'character'), shader(device, castCode, 'shadow of the character')]);
  const over = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  // Skin behind hair is not seen, and its light is dear: so first the depth of all, then the colour where that depth is met again.
  // of the constants those that a stage uses: Safari refuses the others
  const only = (constants, ...names) =>
    constants && Object.fromEntries(names.filter((name) => name in constants).map((name) => [name, constants[name]]));
  const pipeline = (entryPoint, groups, cullMode, { vertex = 'body', deep = false, constants: given } = {}) => {
    const constants = { ...given };
    if (entryPoint === 'skinShown') {
      if (maps) constants.MAPPED = 1;
      if (fine) Object.assign(constants, { FINE: 1 }, Object.fromEntries('LTWH'.split('').map((side, k) => [`FINE_${side}`, mesh.fine.at[k]])));
      if (flaws) Object.assign(constants, { FLAWED: 1 }, Object.fromEntries('LTWH'.split('').map((side, k) => [`FLAW_${side}`, flaws.box[k]])));
    }
    return device.createRenderPipelineAsync({
      label: deep ? 'depth' : entryPoint,
      layout: device.createPipelineLayout({ bindGroupLayouts: groups }),
      vertex: {
        module: code,
        entryPoint: vertex,
        constants: only(constants, 'RELIEF', 'BARED'),
        buffers: vertex === 'body' ? [AT, HOME, HANG, ...MORE, VALUES, UV, DENT] : [AT, HANG, MORE[0]],
      },
      fragment: {
        module: code,
        entryPoint,
        constants: only(constants, 'RELIEF', 'MIRRORED', 'MAPPED', 'FLAWED', 'FLAW_L', 'FLAW_T', 'FLAW_W', 'FLAW_H', 'FINE', 'FINE_L', 'FINE_T', 'FINE_W', 'FINE_H'),
        targets: [{ format, ...(vertex === 'body' ? {} : { blend: over }), writeMask: deep ? 0 : GPUColorWrite.ALL }],
      },
      primitive: { cullMode },
      multisample: { count: samples },
      depthStencil: { format: depth, depthWriteEnabled: deep, depthCompare: deep || vertex !== 'body' ? 'less' : 'equal' },
    });
  };
  const [skinPipe, eyePipe, clothPipe, closedPipe, openPipe, lashPipe, castPipe] = await Promise.all([
    pipeline('skinShown', [stage.layout, own, partLayout], 'back'),
    pipeline('eyeShown', [stage.layout, own], 'back'),
    pipeline('clothShown', [stage.layout, own, partLayout], 'none'),
    pipeline('lies', [stage.layout, own], 'back', { deep: true }),
    pipeline('lies', [stage.layout, own], 'none', { deep: true }),
    pipeline('lashShown', [stage.layout, own, partLayout], 'none', { vertex: 'lash' }),
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.castLayout, own] }),
      vertex: { module: castModule, entryPoint: 'shadowed', buffers: [{ ...AT, attributes: AT.attributes.slice(0, 1) }, HANG, DENT] },
      depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2 },
    }),
  ]);
  const pipes = { skin: skinPipe, eyes: eyePipe, fabric: clothPipe },
    drips = new Drips(device, options, stage);
  const giving = parts.filter((p) => p.kind === 'fabric' && mayBeBare(p, faces, marks));
  let barePipe = null;
  const makeBare = (constants) => pipeline('bareShown', [stage.layout, own, partLayout], 'none', { constants: { ...constants, BARED: 1 } });
  const without = (what) => (error) => console.warn(`${what}: ${error.message}`);
  // The picture is laid down at once, the pipelines that look it up take a moment: until then the character is drawn without it.
  const takeRelief = (given) => {
    const last = relief;
    relief = null;
    pulls = false;
    if (given && mesh.uv?.length) {
      const next = (relief = {
        picture: reliefTexture(device, given),
        tense: filled(device, new Float32Array(n), U.STORAGE),
        pipes: null,
        constants: { RELIEF: 1, MIRRORED: given.mirrored ? 1 : 0 },
      });
      Promise.all([
        pipeline('skinShown', [stage.layout, own, partLayout], 'back', next),
        pipeline('clothShown', [stage.layout, own, partLayout], 'none', next),
      ]).then(([skin, fabric]) => (next.pipes = { ...pipes, skin, fabric }), without('muscles are drawn without their relief'));
      if (barePipe) bareRelief();
    }
    group = groupWith(relief || smooth);
    last?.picture.destroy();
    last?.tense.destroy();
  };
  // Only a character whose suit gives way needs this, so it is made when that is asked for first, and the suit is whole until it is there.
  const bareRelief = () => {
    const now = relief;
    return makeBare(now.constants).then((pipe) => (now.bare = pipe), without('bare skin is drawn without the relief of muscles'));
  };
  let bareReady = giving.length ? null : Promise.resolve(false);
  const takeBare = () => (bareReady ??= prepareBare());
  const prepareBare = async () => {
    const last = under;
    under = filled(device, skinBelow(), U.STORAGE);
    group = groupWith(relief || smooth);
    last.destroy();
    try {
      barePipe = await makeBare();
    } catch (error) {
      without('the suit stays whole')(error);
      return false;
    }
    if (relief) await bareRelief();
    return true;
  };
  // What Under holds, for each point. The colour is that which the picture gives the skin beside the suit; without one skin has no colour but its tone.
  const skinBelow = () => {
    const out = new Float32Array(8 * n),
      looks = new Map(readable.map((p) => [p, pixelsOf(p.picture.image, 1024)]));
    for (let i = 0; i < n; i++) out.set([1, 1, 1, 0, asSkin[4 * i], asSkin[4 * i + 1], asSkin[4 * i + 2], 0], 8 * i);
    if (looks.size)
      for (const p of giving) {
        const colours = skinUnder({ points: home, faces, marks }, p, readable, (part, corners, shares) =>
          looks.get(part)(...[0, 1].map((k) => corners.reduce((sum, i, c) => sum + shares[c] * uv[2 * i + k], 0))),
        );
        if (colours)
          for (const i of new Set(faces.subarray(p.from, p.from + p.count)))
            if (colours[4 * i + 3] > 0) for (let k = 0; k < 4; k++) out[8 * i + k] = colours[4 * i + k] * (k < 3 ? plain[k] : 1);
      }
    return out;
  };
  let strands = null;
  if (hair) {
    const stops =
      hair.guides &&
      stopsOf(
        { points: home, normals: homeNormals },
        hair,
        new Set(solid.filter((p) => p.kind !== 'eyes').flatMap((p) => Array.from(faces.subarray(p.from, p.from + p.count)))),
      );
    if (stops) {
      stops.bones = Uint32Array.from(stops.like.flatMap((i) => Array.from(hang.subarray(8 * i, 8 * i + 4))));
      stops.weights = Float32Array.from(stops.like.flatMap((i) => Array.from(hang.subarray(8 * i + 4, 8 * i + 8), (w) => w / 65535)));
    }
    strands = await createHair(device, { ...options, stage }, { thickness, face, ...grown, stops, bones: buffers.bones });
  }

  let pressed = { buffer: buffers.dents }, // where the dents are read from
    offBy = false, // is there an offset?
    skinNow = null; // the points where they are now, once somebody has asked for them
  const came = { tone: look.tone, hair: hair?.colour || null }; // as it was in the file
  let shade = null;
  const scalpColour = () => {
    if (!strands) return [1, 1, 1];
    shade = strands.shade;
    const skin = skinColourOf(look.tone, 0);
    return shade.map((v, k) => Math.min(1, (1.2 * v) / skin[k]));
  };
  const character = {
    parts: parts.map((p) => p.name),
    hair: strands,
    tone: came.tone, // of the skin at first; with a picture the one it was painted in
    hairColour: came.hair && hexOf(colourOf(came.hair)), // '#rrggbb' at first, or null
    // J x 12 numbers, for each bone three rows of 3 x 4: from the mesh as it was made to the room
    pose(matrices) {
      if (from) from.forEach((j, k) => skeleton.set(cut(matrices, 12 * j, 12), 12 * k));
      else skeleton.set(cut(matrices, 0, 12 * told));
      lids?.turn(skeleton, closed);
      skinNow = null;
      const looks = lids?.eyes.map((eye) => lids.down(eye, skeleton));
      if (looks?.some((v, k) => Math.abs(v - downs[k]) > 0.02)) {
        downs = looks;
        lightLids();
      }
      device.queue.writeBuffer(buffers.bones, 0, skeleton);
      if (follows && lids && follows((i) => fromHead(skeleton, 12 * hang[8 * i], 12 * lids.head)))
        device.queue.writeBuffer(buffers.marks, 16 * eyesAt[0], marks, 4 * eyesAt[0], 4 * (eyesAt[1] - eyesAt[0] + 1));
      measure(skeleton);
      strands?.pose(skeleton.subarray(0, 12 * told)); // a blink does not wake it
    },
    // names: of the bones in the order in which pose() gets them, if that is not the one of the file. A bone that is not among them goes along with
    // the one it hangs on. null: as in the file
    order(names) {
      const at = new Map(names?.map((name, j) => [name, j])),
        find = (k) => (k < 0 || k === undefined ? 0 : (at.get(mesh.joints[k]) ?? find(mesh.up?.[k])));
      from = names && mesh.joints ? Array.from({ length: told }, (_, k) => find(k)) : null;
      if (from?.every((j, k) => j === k)) from = null;
    },
    // closed: 0 open to 1 shut; blink: true, and it blinks by itself every few seconds; within: seconds from open to shut. Without it eyes fall shut in
    // 2.2 s and open in 0.7 s; 0: at once. What is not named stays. Time passes with frame.dt
    eyes(given) {
      blink.set(given);
    },
    // Where bones begin now, in the room: { head: [x, y, z], ... }. roles: { name: bone }, the bone by its name or by its number as pose() gets them;
    // without it those that the file names
    places(roles) {
      return placesOf(mesh, skeleton, roles || mesh.extras?.neural_character?.roles || {}, from);
    },
    // The points where they are now, in the room, n x 3; worked out when it is asked for, 3 to 5 ms for Alex. Without dents
    points() {
      return (skinNow ||= pointsOf(offBy ? moved : home, hang, skeleton));
    },
    // Where a ray meets the character: { at, far, bone }, the bone by its number as pose() gets them, or null.
    // beside: so far past it still counts, in metres for each metre away; shown({ at, far }): false if something else stands before that place
    pick(eye, way, { beside = 0, shown } = {}) {
      const hit = rayComesNear(character.points(), faces, hang, eye, way, beside, shown);
      if (!hit) return null;
      const bone = lids && hit.bone >= told ? lids.head : hit.bone;
      return { ...hit, bone: from ? from[bone] : bone };
    },
    // by: n x 3 metres, added before the bones move the points; null: none. normals: of the points with by added, n x 3, if you have them already,
    // for example from normalMaker in a worker; else they are worked out here
    offset(by, normals) {
      if (by) for (let i = 0; i < 3 * n; i++) moved[i] = home[i] + by[i];
      offBy = !!by;
      skinNow = null;
      const x = by ? moved : home;
      const ways = by ? normals || remake(x, movedNormals) : homeNormals;
      interleave(x, ways, now);
      if (lean) {
        straight = ways.slice(3 * lean.from, 3 * lean.to + 3);
        leaned();
      }
      device.queue.writeBuffer(buffers.at, 0, now);
      for (const p of parts) if (p.lashes?.follow(x)) device.queue.writeBuffer(p.memory[0], 0, p.lashes.lines);
      strands?.moves?.offset(by);
    },
    // For a page that shapes the body on the card itself, as the character creator does: at holds six numbers for every point, its place and its direction before
    // the bones move it. offset() fills it, and a pass of your own may write over that before prepare(). home: what it held at first; hang: four bones
    // (uint16) and their shares (unorm16) for every point; bones: three rows of four for each, as pose() has them and those of the lids at the end
    card: {
      get at() {
        shaped = true;
        return buffers.at;
      },
      hang: buffers.hang, bones: buffers.bones, home: now.slice(),
    },
    // How far something presses the skin in, metres, n x 3 as offset, but without another shape for the light: an array, or { buffer, offset, size } on the
    // card, as NeuralCloth gives it. null: none
    dents(given) {
      const there = given?.buffer instanceof GPUBuffer; // an array has a buffer too, but not on the card
      pressed = there ? given : { buffer: buffers.dents };
      if (!there) device.queue.writeBuffer(buffers.dents, 0, given ? Float32Array.from(given) : new Float32Array(3 * n));
    },
    // What lies under clothes is not drawn: triangles of which all three points are named here, one yes or no for every point. null: everything is drawn
    hide(points) {
      const seen = faces.slice();
      if (points) for (let f = 0; f < seen.length; f += 3) if (points[seen[f]] && points[seen[f + 1]] && points[seen[f + 2]]) seen.fill(0, f, f + 3);
      device.queue.writeBuffer(buffers.faces, 0, seen);
    },
    // blood -1 to 1, sweat, wet, cold 0 to 1: a number, or one for every point. What is not named stays. hairWet: 0 to 1; without it hair is as wet as the scalp.
    // runs: how much water runs over the skin there, 0 to 1: drops run by it alone, and what only clings stays in place as beads. null, or never named:
    // drops run wherever there is much sweat or water. drips: [{ at: a point, much: grams a second }], where drops fall off.
    // wind: metres per second, [x, y, z], for the hair
    // relief: { size, data, mirrored }, see relief.js, once; null: none. It needs uv. tense: how much of it shows, a number or one for every point, 0 none,
    // 1 all, and more is allowed; null: no muscle pulls, and then it costs nothing. These two alone leave everything else as it is, so tense may come for
    // every picture.
    values({ relief: carved, tense, ...given }) {
      if (carved !== undefined) takeRelief(carved);
      if (tense !== undefined) {
        pulls = !!(tense && relief);
        if (pulls) device.queue.writeBuffer(relief.tense, 0, tense.length ? Float32Array.from(tense) : new Float32Array(n).fill(tense));
      }
      if ((carved !== undefined || tense !== undefined) && !Object.keys(given).length) return;
      ['blood', 'sweat', 'wet', 'cold', 'runs'].forEach((name, k) => {
        const v = given[name] === null ? -1 : given[name];
        if (v === undefined) return;
        for (let i = 0; i < n; i++) values[5 * i + k] = typeof v === 'number' ? v : v[i];
      });
      if (given.drips) drips.give(given.drips);
      if (given.floor !== undefined) drips.floor = given.floor;
      device.queue.writeBuffer(buffers.values, 0, values);
      const wet =
        given.hairWet ?? (typeof given.wet === 'object' ? scalp.reduce((sum, i) => sum + given.wet[i], 0) / (scalp.length || 1) : given.wet);
      strands?.values({ wet, wind: given.wind, boxes: given.boxes, floor: given.floor });
    },
    // Makes what look({ bare }) needs, and draws nothing of it: for while the clothes load. Resolves to true when skin can be shown at once,
    // to false when this suit does not give way.
    prepareBare: takeBare,
    // tone 0 very light to 1 very dark, oil, pores, iris (colour), pupil, veins, tears; learned: spread light by the network;
    // maps: 0 to 1, how much of the maps of its skin shows, if it has any; flaws: 0 to 1, how strong moles, freckles, spots and the like are;
    // lidShade: 0 none to 1.5, how dark the eyeball is under the lids and in the corners, 1 as in life;
    // bare: 0 to 1, how far the suit gives way to skin where the file allows it (see bare.js), for somebody who wears clothes over it; the rest of it always stays.
    // underwear: { colour, grow } for that rest: another colour than the suit has, and by how many centimetres more of it stays; null: as in the file.
    // hair: its colour; fabric: { name of the part: { colour, rough, fuzz, thread } }. tone and hair may be null: as the character came
    look(given = {}) {
      Object.assign(look, given, given.tone === null ? { tone: came.tone } : null);
      if (look.bare > 0) takeBare();
      const rest = underwearOf(look.underwear, colourOf);
      if (given.hair !== undefined) strands?.look({ colour: given.hair || came.hair });
      device.queue.writeBuffer(
        buffers.look,
        0,
        new Float32Array([
          look.tone,
          look.oil,
          look.pores,
          look.learned ? 1 : 0,
          ...colourOf(look.iris),
          look.pupil,
          look.veins,
          look.tears,
          look.bare,
          rest.grow,
          ...scalpColour(),
          look.maps,
          ...rest.colour,
          rest.chosen,
          look.flaws,
          closed,
          look.lidShade,
          0,
        ]),
      );
      for (const p of parts)
        if (p.cloth) {
          const c = Object.assign(p.cloth, given.fabric?.[p.name]);
          device.queue.writeBuffer(
            p.uniform,
            0,
            new Float32Array([...colourOf(c.colour), c.rough, c.fuzz, Math.max(c.thread, 1e-5), 0, 0, ...p.paint]),
          );
        }
    },
    prepare(encoder, frame) {
      if (strands && strands.shade !== shade) character.look(); // it was dyed
      const far = lids ? blink.step(frame.dt || 0) : 0;
      if (far !== closed) {
        lids.turn(skeleton, (closed = far));
        device.queue.writeBuffer(buffers.bones, 48 * told, skeleton, 12 * told);
        lightLids();
        device.queue.writeBuffer(buffers.look, 84, new Float32Array([closed]));
        skinNow = null;
      }
      strands?.ready(encoder, frame, (2 * size) / 2048);
      drips.step(Math.min(frame.dt || 0, 0.1), (i) =>
        pointsOf((offBy ? moved : home).subarray(3 * i, 3 * i + 3), hang.subarray(8 * i, 8 * i + 8), skeleton),
      );
      device.queue.writeBuffer(buffers.look, 96, moveOvals(ovals, skeleton, { eye: frame.eye, pixel: pixelOf(frame) }, ovalsNow));
      stage.prepare(encoder, frame, middle, size, character.cast);
      strands?.light(encoder, frame);
    },
    // draws its shape into a shadow map, its own or that of another part. matrix: from the room to that map, 16 numbers, or { matrix } as NeuralHome gives it;
    // { matrix, hair: false } leaves the hair out, which is most of the work and not needed where only feet and hands count
    cast(pass, matrix) {
      pass.setPipeline(castPipe);
      stage.castFrom(pass, matrix);
      pass.setBindGroup(1, group);
      pass.setVertexBuffer(0, buffers.at);
      pass.setVertexBuffer(1, buffers.hang);
      pass.setVertexBuffer(2, pressed.buffer, pressed.offset ?? 0, pressed.size);
      pass.setIndexBuffer(buffers.faces, 'uint32');
      for (const p of solid) pass.drawIndexed(p.count, 1, p.from);
      if (matrix.hair !== false) strands?.cast(pass, matrix);
    },
    draw(pass) {
      pass.setBindGroup(0, stage.group);
      pass.setBindGroup(1, group);
      [buffers.at, buffers.home, buffers.hang, buffers.shape, buffers.marks, buffers.values, buffers.uv].forEach((b, i) =>
        pass.setVertexBuffer(i, b),
      );
      pass.setVertexBuffer(7, pressed.buffer, pressed.offset ?? 0, pressed.size);
      pass.setIndexBuffer(buffers.faces, 'uint32');
      for (const p of solid) {
        pass.setPipeline(p.kind === 'fabric' ? openPipe : closedPipe);
        pass.drawIndexed(p.count, 1, p.from);
      }
      strands?.deepen(pass);
      pass.setBindGroup(1, group);
      const shown = (pulls && relief.pipes) || pipes,
        bare = look.bare > 0 && ((pulls && relief.bare) || barePipe);
      for (const p of solid) {
        pass.setPipeline(bare && giving.includes(p) ? bare : shown[p.kind]);
        if (p.group) pass.setBindGroup(2, p.group);
        pass.drawIndexed(p.count, 1, p.from);
      }
      strands?.colour(pass);
      pass.setBindGroup(1, group);
      for (const p of parts)
        if (p.lashes) {
          pass.setPipeline(lashPipe);
          pass.setBindGroup(2, p.group);
          p.memory.slice(0, 3).forEach((b, i) => pass.setVertexBuffer(i, b));
          pass.setIndexBuffer(p.memory[3], 'uint32');
          pass.drawIndexed(p.count);
        }
      drips.draw(pass);
    },
    destroy() {
      strands?.destroy();
      drips.destroy();
      stage.destroy();
      grain.destroy();
      spread.destroy();
      water.destroy();
      for (const r of [smooth, relief]) for (const part of [r?.picture, r?.tense]) part?.destroy();
      under.destroy();
      for (const t of Object.values(maps || {})) t.destroy();
      for (const t of [flaws?.colour, flaws?.slopes, fine]) t?.destroy();
      for (const t of textures) if (t.own) t.texture.destroy();
      for (const b of Object.values(buffers)) b.destroy();
      for (const p of parts) for (const b of [p.uniform, ...(p.memory || [])]) b?.destroy();
    },
  };
  character.look();
  character.pose(skeleton.slice());
  return character;
}
