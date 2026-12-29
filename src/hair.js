// Strands of hair. Offers the same functions as the other parts. It moves by itself if it has guides; without them `points` puts it where somebody else wants it.
//
//   const lock = await createHair(device, { format, depth, samples }, growLock());
//   lock.look({ dark: 1.3, red: 0.3 }); lock.values({ wet: 0.5 });
//
// The hair of a character comes with it: createCharacter makes it, moves it and draws it, see character.hair.
import { DEPTH, Stage, colourOf, filled, sceneCode, shader } from './stage.js';
import { common } from './common.wgsl.js';
import { hair, ribbons } from './hair.wgsl.js';
import { HairMoves } from './hair_moves.js';
import { opennessOf, thicknessOf } from './hair_shape.js';

const bindings = /* wgsl */ `
@group(1) @binding(0) var<uniform> hairInfo: Strands;
@group(1) @binding(1) var<storage, read> strands: array<vec4f>;
@group(1) @binding(2) var<storage, read> lead: array<u32>;
@group(1) @binding(3) var<uniform> look: vec4f;   // what a strand takes out of light, rough; for the shadow: towards the light
`;
export const hairCode =
  sceneCode +
  bindings +
  ribbons +
  hair +
  /* wgsl */ `
struct Out { @builtin(position) @invariant clip: vec4f, @location(0) at: vec3f, @location(1) along: vec3f, @location(2) side: f32, @location(3) open: f32, @location(4) @interpolate(flat) chance: f32 }
@vertex fn strand(@builtin(vertex_index) v: u32, @builtin(instance_index) s: u32) -> Out {
  let t = thread(v, s, scene.eye.xyz, 0); return Out(scene.view * vec4f(t.at, 1), t.at, t.along, t.side, t.open, t.chance);
}
fn hairSeen(i: Out) -> vec4f {
  let v = normalize(scene.eye.xyz - i.at); let t = normalize(i.along); let across = normalize(cross(t, v));
  let away = i.at - hairInfo.middle; let out = normalize(normalize(away - t * dot(away, t)) + 0.5 * across * i.side);
  // From afar one strand stands for several, which differ.
  let chance = select(i.chance, fract(i.chance + 0.37 * floor(1.5 * i.side + 1.5)), hairInfo.soft > 0);
  // Their highlights point in many ways: together they are a wide, weak one, not a dot on each.
  let s = HairSurface(v, t, out, hairOwn(look.rgb, i.chance), mix(look.w, max(look.w, 0.62), hairInfo.soft), hairInfo.wet, i.open, mix(chance, 0.5, 0.5 * hairInfo.soft));
  let shown = shadowAt(i.at + scene.sun.xyz * (0.005 + 0.005 * hairInfo.soft), i.clip.xy, 0.003 + 0.009 * hairInfo.soft);
  let c = hairAround(s) + hairLit(s, Light(scene.sun.xyz, scene.sunColour.rgb, shown)) + hairLit(s, Light(scene.fill.xyz, scene.fillColour.rgb, i.open)) + hairLit(s, Light(scene.back.xyz, scene.backColour.rgb, i.open));
  return vec4f(finish(c), 1);
}
@fragment fn hairShown(i: Out) -> @location(0) vec4f { return hairSeen(i); }

// Dry and near, the light along a strand changes slowly between two of its points: then it is worked out only there, see light().
@group(2) @binding(0) var<storage, read> glow: array<vec4u>;   // on every point of every strand, on its left and right
struct Lit { @builtin(position) @invariant clip: vec4f, @location(0) left: vec3f, @location(1) right: vec3f, @location(2) side: f32, @location(3) @interpolate(flat) chance: f32 }
fn litAt(n: u32) -> mat2x3f { let g = glow[n]; let a = unpack2x16float(g.y); let b = unpack2x16float(g.w); return mat2x3f(vec3f(unpack2x16float(g.x), a.x), vec3f(unpack2x16float(g.z), b.x)); }
@vertex fn litStrand(@builtin(vertex_index) v: u32, @builtin(instance_index) s: u32) -> Lit {
  let t = thread(v, s, scene.eye.xyz, 0);
  let u = f32(v / 2u) / f32(hairInfo.parts); let k = min(u32(u), hairInfo.points - 2u); let f = u - f32(k); let n = s * hairInfo.points + k;
  let one = litAt(n); let two = litAt(n + 1u);
  return Lit(scene.view * vec4f(t.at, 1), mix(one[0], two[0], f), mix(one[1], two[1], f), t.side, t.chance);
}
@fragment fn hairGlows(i: Lit) -> @location(0) vec4f {
  var c = mix(i.left, i.right, 0.5 + 0.5 * i.side);
  // From afar one strand stands for several, which differ.
  if (hairInfo.soft > 0) { let own = 0.8 + 0.4 * mix(i.chance, 0.5, 0.5 * hairInfo.soft); c *= (0.8 + 0.4 * mix(fract(i.chance + 0.37 * floor(1.5 * i.side + 1.5)), 0.5, 0.5 * hairInfo.soft)) / own; }
  return vec4f(finish(c), 1);
}

// The depth is settled first, and the colour comes after it, only where a strand is seen.
@fragment fn hairLies() {}
// Its edges fade out: fewer and fewer of the samples of a pixel, others for each strand, so that strands which lie together close the gaps.
// The mask comes in a struct: Safari takes a bare number for a colour, finds that it does not fit the picture and makes no pipeline.
struct Some { @builtin(sample_mask) samples: u32 }
@fragment fn hairFades(i: Out) -> Some {
  let share = 1 - hairInfo.soft * smoothstep(0.35, 1.0, abs(i.side)); let some = 15u >> (4u - min(u32(share * 4 + fract(i.chance * 7)), 4u)); let turn = u32(i.chance * 4) & 3u;
  return Some(((some << turn) | (some >> (4u - turn))) & 15u);
}
`;
// The light on the points of the strands, for litStrand.
const lightCode =
  sceneCode +
  bindings +
  ribbons +
  hair +
  /* wgsl */ `
@group(2) @binding(0) var<storage, read_write> glow: array<vec4u>;
@compute @workgroup_size(64) fn lights(@builtin(global_invocation_id) id: vec3u) {
  let points = hairInfo.points; let s = id.x / points; let k = id.x % points;
  if (id.x >= points * hairInfo.drawn) { return; }
  let here = strandPoint(s, k); let at = here.xyz; let t = normalize(strandPoint(s, min(k + 1u, points - 1u)).xyz - strandPoint(s, max(k, 1u) - 1u).xyz + vec3f(0, 1e-9, 0));
  let v = normalize(scene.eye.xyz - at); let across = normalize(cross(t, v)); let away = at - hairInfo.middle; let up = normalize(away - t * dot(away, t));
  let shown = shadowAt(at + scene.sun.xyz * (0.005 + 0.005 * hairInfo.soft), vec2f(f32(s % 211u), f32(s / 211u + 37u * k)), 0.003 + 0.009 * hairInfo.soft);
  // Seen from afar, their highlights point in many ways: together they are a wide, weak one, not a dot on each.
  let rough = mix(look.w, max(look.w, 0.62), hairInfo.soft); let chance = mix(strandChance(s), 0.5, 0.5 * hairInfo.soft); var g: array<vec3f, 2>;
  for (var i = 0; i < 2; i++) {
    let h = HairSurface(v, t, normalize(up + (f32(i) - 0.5) * across), hairOwn(look.rgb, strandChance(s)), rough, hairInfo.wet, here.w, chance);
    g[i] = hairAround(h) + hairLit(h, Light(scene.sun.xyz, scene.sunColour.rgb, shown)) + hairLit(h, Light(scene.fill.xyz, scene.fillColour.rgb, here.w)) + hairLit(h, Light(scene.back.xyz, scene.backColour.rgb, here.w));
  }
  glow[id.x] = vec4u(pack2x16float(g[0].xy), pack2x16float(vec2f(g[0].z, 0)), pack2x16float(g[1].xy), pack2x16float(vec2f(g[1].z, 0)));
}
`;
const castCode =
  common +
  bindings +
  ribbons +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> light: mat4x4f;
@vertex fn shadowed(@builtin(vertex_index) v: u32, @builtin(instance_index) s: u32) -> @builtin(position) vec4f { return light * vec4f(thread(v, s, normalize(look.xyz), 1).at, 1); }
`;

/* hair: { count, points (per strand), at (count x points x 3, root first) }, metres. Also, if there are any:
     open (one for each point), else worked out here; middle: of the head
     lead (for each strand the one its bunch gathers around when it is wet)
     colour: linear, else pigment by look()
     guides (g x guidePoints x 3), ledBy and share (3 for each strand): then it moves, see hair_moves.js; stiffness; bone: of the head in pose(matrices);
       stops: what it lies on, from stopsOf()
   At most 4 million points in all. Strands in any order, but mixed: from afar only the first ones are drawn, and wider.
   options.stage: draws with the shadow map of somebody else, who then calls ready() before it is drawn and may call light() after, instead of prepare(). */
export async function createHair(device, options, given) {
  const { format, depth = 'depth24plus', samples = 4 } = options,
    { count, points } = given,
    U = GPUBufferUsage,
    { VERTEX: V, FRAGMENT: F, COMPUTE: C } = GPUShaderStage;
  const stage = options.stage || new Stage(device, options),
    all = new Float32Array(4 * count * points),
    lies = given.middle || boxOf(given.at).middle,
    // As wide as needed for as much hair as a head of 100,000 strands of 0.07 mm has, but never like straw.
    usual = given.guides ? Math.min(0.0003, 0.00007 * Math.sqrt(100000 / count) * 1.1) : 0.00009;
  const open = given.open || opennessOf(given, lies, given.thickness || thicknessOf(given, usual));
  const put = (at) => {
    for (let i = 0; i < count * points; i++) {
      for (let a = 0; a < 3; a++) all[4 * i + a] = at[3 * i + a];
      all[4 * i + 3] = open[i];
    }
  };
  put(given.at);
  const buffers = {
    strands: filled(device, all, U.STORAGE | U.COPY_SRC),
    lead: filled(device, given.lead || leadsOf(given), U.STORAGE),
    glow: device.createBuffer({ size: 16 * count * points, usage: U.STORAGE }),
    info: device.createBuffer({ size: 48, usage: U.UNIFORM | U.COPY_DST }),
    castInfo: device.createBuffer({ size: 48, usage: U.UNIFORM | U.COPY_DST }),
    look: device.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST }),
    towards: device.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST }),
  };
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V | F | C, buffer: {} },
      { binding: 1, visibility: V | C, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: V | C, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: V | F | C, buffer: {} },
    ],
  });
  const bind = (info, last) =>
    device.createBindGroup({
      layout,
      entries: [info, buffers.strands, buffers.lead, last].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
  const group = bind(buffers.info, buffers.look),
    castGroup = bind(buffers.castInfo, buffers.towards);
  const glowLayouts = [
      [V, 'read-only-storage'],
      [C, 'storage'],
    ].map(([visibility, type]) => device.createBindGroupLayout({ entries: [{ binding: 0, visibility, buffer: { type } }] })),
    [glowRead, glowMade] = glowLayouts.map((of) =>
      device.createBindGroup({ layout: of, entries: [{ binding: 0, resource: { buffer: buffers.glow } }] }),
    );
  const [code, castModule, lightModule] = await Promise.all([
    shader(device, hairCode, 'hair'),
    shader(device, castCode, 'shadow of the hair'),
    shader(device, lightCode, 'light on the hair'),
  ]);
  const primitive = { topology: 'triangle-strip' };
  // Most strands lie behind others, and their light is dear: so first the depth of all, then the colour where that depth is met again.
  const drawing = (entryPoint, first, vertex = 'strand') =>
    device.createRenderPipelineAsync({
      label: first ? 'depth' : entryPoint,
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.layout, layout, ...(vertex === 'strand' ? [] : [glowLayouts[0]])] }),
      vertex: { module: code, entryPoint: vertex },
      fragment: { module: code, entryPoint, targets: [{ format, writeMask: first ? 0 : GPUColorWrite.ALL }] },
      primitive,
      multisample: { count: samples },
      depthStencil: { format: depth, depthWriteEnabled: first, depthCompare: first ? 'less' : 'equal' },
    });
  const [pipe, glowPipe, lightPipe, deepPipe, softPipe, castPipe] = await Promise.all([
    drawing('hairShown', false),
    drawing('hairGlows', false, 'litStrand'),
    device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.layout, layout, glowLayouts[1]] }),
      compute: { module: lightModule, entryPoint: 'lights' },
    }),
    drawing('hairLies', true),
    samples === 4 ? drawing('hairFades', true) : null,
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.castLayout, layout] }),
      vertex: { module: castModule, entryPoint: 'shadowed' },
      primitive,
      depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
    }),
  ]);
  const moves = given.guides ? await HairMoves.create(device, { ...given, open }, buffers.strands) : null;
  const look = { dark: 1.6, red: 0.9, colour: given.colour || null, rough: 0.3, width: usual, wet: 0 };
  let { middle, size } = boxOf(given.at),
    head = lies,
    drawn = [0, 0];
  const made = middle;
  let soft = 0,
    near = false, // so near that strands cover many pixels: then their light is dear
    lit = false; // light() has worked it out for this picture
  const tell = (buffer, parts, wide, least, fades = 0, many = 0) => {
    const d = new ArrayBuffer(48);
    new Uint32Array(d).set([count, points, parts]);
    new Float32Array(d).set([moves ? moves.wet : look.wet, ...head, wide, least, fades], 3);
    new Uint32Array(d).set([many, given.fine ?? count], 10);
    device.queue.writeBuffer(buffer, 0, d);
  };
  const strands = {
    moves, // null if it has no guides
    card: { strands: buffers.strands, count, points }, // on the card: x, y, z in the room and openness, for each point of each strand
    shade: [0, 0, 0], // the matt part of its colour, for the skin it grows from
    // the same strands somewhere else: count x points x 3
    points(at) {
      put(at);
      device.queue.writeBuffer(buffers.strands, 0, all);
      ({ middle, size } = boxOf(at));
      if (!given.middle) head = middle;
    },
    // for hair with guides: J x 12 numbers, as for the character
    pose(matrices) {
      const b = 12 * (given.bone || 0),
        to = (p) =>
          [0, 1, 2].map(
            (a) => matrices[b + 4 * a] * p[0] + matrices[b + 4 * a + 1] * p[1] + matrices[b + 4 * a + 2] * p[2] + matrices[b + 4 * a + 3],
          );
      middle = to(made);
      head = to(lies);
      moves?.pose(matrices);
    },
    // dark 0 white .. 8 black, red 0 .. 4, or colour (linear, or '#rrggbb') instead; rough 0.2 smooth .. 0.6 dry; width in metres;
    // stiffness 0 hangs like silk .. 1 hardly moves
    look(more = {}) {
      Object.assign(look, more);
      if (!('colour' in more) && ('dark' in more || 'red' in more)) look.colour = null;
      const c = look.colour && colourOf(look.colour),
        takes = [0, 1, 2].map((k) =>
          c ? (0.5 * Math.log(Math.min(0.95, Math.max(0.001, c[k])))) ** 2 : look.dark * [0.419, 0.697, 1.37][k] + look.red * [0.187, 0.4, 1.05][k],
        ); // as hairDyed and hairPigment
      device.queue.writeBuffer(buffers.look, 0, new Float32Array([...takes, look.rough]));
      strands.shade = takes.map((v) => Math.exp(-2 * Math.sqrt(v))); // as hairColour
      if (more.stiffness !== undefined) moves?.stiffen(more.stiffness);
    },
    // wet 0 to 1; wind: metres per second, [x, y, z]; boxes and floor: what it lies on besides the body, see hair_moves.js
    values({ wet, wind, boxes, floor }) {
      if (wet !== undefined) look.wet = wet;
      moves?.values({ wet, wind, boxes, floor });
    },
    // Moves it on, and decides how many strands this picture needs. texel: metres that a place of the shadow map covers.
    ready(encoder, frame, texel) {
      // A strand is never drawn thinner than a pixel; from afar there are fewer of them instead, two pixels wide with soft edges, and a little more in all, because
      // the eye fills gaps that a coarse picture would show.
      const e = frame.eye,
        far = Math.max(0.05, Math.hypot(e[0] - middle[0], e[1] - middle[1], e[2] - middle[2]) - size * 0.5),
        up = Math.hypot(frame.view[1], frame.view[5], frame.view[9]); // 1 / tangent of half the picture's height
      const pixel = (2 * far) / up / frame.height,
        away = Math.min(1, Math.max(0, (pixel / look.width - 1) / 3)),
        wide = (1.1 + 1.3 * away) * pixel;
      soft = softPipe ? away : 0;
      const share = Math.min(1, Math.max(0.05, (look.width * (1 + 0.7 * away)) / (wide * (1 - 0.32 * soft))));
      drawn = [Math.ceil(count * share), Math.ceil(count * Math.min(1, look.width / texel))];
      strands.parts = pixel < 1.8 * look.width ? 3 : 1;
      near = pixel < (near ? 2.6 : 2.4) * look.width; // not to and fro while somebody breathes
      lit = false;
      moves?.move(encoder, frame.dt ?? 1 / 60, Math.max(...drawn), frame.hairTimes); // hairTimes: timestampWrites, for those who measure
      tell(buffers.info, strands.parts, share < 1 ? wide : look.width, pixel, soft, drawn[0]);
      tell(buffers.castInfo, 1, Math.max(look.width, texel), 0);
      const l = frame.light?.to || [0.4, 0.8, 0.5];
      device.queue.writeBuffer(buffers.towards, 0, new Float32Array([...l, 0]));
    },
    prepare(encoder, frame) {
      strands.ready(encoder, frame, (2 * size) / 2048);
      stage.prepare(encoder, frame, middle, size, strands.cast);
      strands.light(encoder, frame);
    },
    // Once the shadow map is there: works out the light at the points of the strands, if hair is dry and near. From afar that wins nothing, and wet hair has
    // glints finer than that. Then, and if nobody calls this, light is worked out at every point of the picture. hairLight: timestampWrites, for those who measure
    light(encoder, frame = {}) {
      if (!near || (moves ? moves.wet : look.wet) > 0.02) return;
      const pass = encoder.beginComputePass({ timestampWrites: frame.hairLight });
      pass.setPipeline(lightPipe);
      [stage.group, group, glowMade].forEach((g, i) => pass.setBindGroup(i, g));
      pass.dispatchWorkgroups(Math.ceil((drawn[0] * points) / 64));
      pass.end();
      lit = true;
    },
    cast(pass, matrix) {
      pass.setPipeline(castPipe);
      stage.castFrom(pass, matrix);
      pass.setBindGroup(1, castGroup);
      pass.draw(2 * points, drawn[1]);
    },
    // draw() in two rounds, for who draws other things too: first the depth of all of them, then their colour.
    deepen(pass) {
      pass.setPipeline(soft > 0 ? softPipe : deepPipe);
      pass.setBindGroup(0, stage.group);
      pass.setBindGroup(1, group);
      pass.draw(2 * ((points - 1) * strands.parts + 1), drawn[0]);
    },
    colour(pass) {
      pass.setPipeline(lit ? glowPipe : pipe);
      pass.setBindGroup(0, stage.group);
      pass.setBindGroup(1, group);
      if (lit) pass.setBindGroup(2, glowRead);
      pass.draw(2 * ((points - 1) * strands.parts + 1), drawn[0]);
    },
    draw(pass) {
      strands.deepen(pass);
      strands.colour(pass);
    },
    destroy() {
      if (!options.stage) stage.destroy();
      moves?.destroy();
      for (const b of Object.values(buffers)) b.destroy();
    },
  };
  strands.look();
  return strands;
}

// A ball around points.
function boxOf(at) {
  const lo = [9e9, 9e9, 9e9],
    hi = [-9e9, -9e9, -9e9];
  for (let i = 0; i < at.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], at[i]);
    hi[i % 3] = Math.max(hi[i % 3], at[i]);
  }
  return { lo, hi, middle: lo.map((l, a) => (l + hi[a]) / 2), size: Math.hypot(...lo.map((l, a) => (hi[a] - l) / 2)) * 1.02 + 0.005 };
}
// Wet strands gather around one that grows next to them and hangs on the same guide.
const BUNCH = 0.0045; // metres
function leadsOf({ count, points, at, ledBy, share }) {
  const leads = new Map(),
    off = (s, t) => Math.sqrt([0, 1, 2].reduce((sum, a) => sum + (at[3 * s * points + a] - at[3 * t * points + a]) ** 2, 0));
  return Uint32Array.from({ length: count }, (_, s) => {
    if (!ledBy) return s;
    const k = [0, 1, 2].reduce((best, j) => (share[3 * s + j] > share[3 * s + best] ? j : best), 0),
      g = ledBy[3 * s + k];
    if (!leads.has(g)) leads.set(g, []);
    const near = leads.get(g).find((l) => off(l, s) < BUNCH);
    if (near === undefined) leads.get(g).push(s);
    return near ?? s;
  });
}

// A lock of hair, made from numbers: it rises from a small patch, falls over as if over a head, and waves a little towards the tips.
export function growLock({ count = 9000, points = 20, long = 0.26, wide = 0.05, wave = 0.5, seed = 5, top = [0, 0.09, -0.03] } = {}) {
  let s = seed;
  const chance = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const at = new Float32Array(3 * count * points),
    open = new Float32Array(count * points),
    lead = new Uint32Array(count),
    bunches = Math.min(70, count),
    middles = [];
  for (let i = 0; i < count; i++) {
    const u = 2 * chance() - 1, // across the lock
      v = chance(); // through it, 1 on the outside
    if (i < bunches) middles.push([u, v]);
    const near = (m) => Math.hypot(m[0] - u, (m[1] - v) * 0.5);
    lead[i] = middles.reduce((b, m, k) => (near(m) < near(middles[b]) ? k : b), 0); // the first of each bunch stands for it
    const [mu, mv] = middles[lead[i]],
      whole = long * (0.85 + 0.3 * chance()),
      stray = [chance() - 0.5, chance() - 0.5, chance() - 0.5].map((c) => c * (chance() < 0.06 ? 0.03 : 0.006)),
      round = 0.045 + 0.022 * v; // of the head that it falls over
    for (let k = 0; k < points; k++) {
      const f = k / (points - 1),
        gone = f * whole,
        turn = Math.min(gone / round, Math.PI * 0.46),
        down = Math.max(0, gone - turn * round),
        swing = wave * 0.012 * f * f;
      const side = mu + (u - mu) * (1 - 0.45 * f),
        o = 3 * (i * points + k),
        phase = 26 * down + 2.2 * mu + mv;
      at[o] = top[0] + wide * side * (1 - 0.3 * f) + swing * Math.sin(phase) + stray[0] * f;
      at[o + 1] = top[1] + round * (Math.cos(turn) - 0.75) - down + stray[1] * f;
      at[o + 2] = top[2] + round * Math.sin(turn) + down * 0.06 + swing * Math.cos(phase) + stray[2] * f;
      open[i * points + k] = 0.25 + 0.75 * Math.min(1, v * v + 0.35 * Math.abs(side) ** 6);
    }
  }
  return { count, points, at, open, lead, middle: [top[0], top[1] - long / 2, top[2] - 0.04] };
}
