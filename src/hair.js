// Strands of hair. Offers the same functions as the other parts, and `points` for hair that is moved by somebody else.
//
//   const lock = await createHair(device, { format, depth, samples }, growLock());
//   lock.look({ dark: 1.3, red: 0.3 }); lock.values({ wet: 0.5 });
import { DEPTH, Stage, filled, sceneCode, shader } from './stage.js';
import { common } from './common.wgsl.js';
import { hair, ribbons } from './hair.wgsl.js';

const bindings = /* wgsl */ `
@group(1) @binding(0) var<uniform> hairInfo: Strands;
@group(1) @binding(1) var<storage, read> strands: array<vec4f>;
@group(1) @binding(2) var<storage, read> lead: array<u32>;
@group(1) @binding(3) var<uniform> look: vec4f;   // dark, red, rough; for the shadow: towards the light
`;
export const hairCode =
  sceneCode +
  bindings +
  ribbons +
  hair +
  /* wgsl */ `
struct Out { @builtin(position) clip: vec4f, @location(0) at: vec3f, @location(1) along: vec3f, @location(2) side: f32, @location(3) open: f32, @location(4) @interpolate(flat) chance: f32 }
@vertex fn strand(@builtin(vertex_index) v: u32, @builtin(instance_index) s: u32) -> Out {
  let t = thread(v, s, scene.eye.xyz, 0); return Out(scene.view * vec4f(t.at, 1), t.at, t.along, t.side, t.open, t.chance);
}
@fragment fn hairShown(i: Out) -> @location(0) vec4f {
  let v = normalize(scene.eye.xyz - i.at); let t = normalize(i.along); let across = normalize(cross(t, v));
  let away = i.at - hairInfo.middle; let out = normalize(normalize(away - t * dot(away, t)) + 0.5 * across * i.side);
  let s = HairSurface(v, t, out, look.x, look.y, look.z, hairInfo.wet, i.open, i.chance);
  let shown = shadowAt(i.at + scene.sun.xyz * 0.005, i.clip.xy, 0.003);
  let c = hairAround(s) + hairLit(s, Light(scene.sun.xyz, scene.sunColour.rgb, shown)) + hairLit(s, Light(scene.fill.xyz, scene.fillColour.rgb, i.open)) + hairLit(s, Light(scene.back.xyz, scene.backColour.rgb, i.open));
  return vec4f(finish(c), 1);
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

// hair: { count, points (per strand), at (count x points x 3, root first), open (one for each point), lead (one for each strand), middle }
export async function createHair(device, options, given) {
  const { format, depth = 'depth24plus', samples = 4 } = options,
    { count, points } = given,
    U = GPUBufferUsage,
    { VERTEX: V, FRAGMENT: F } = GPUShaderStage;
  const stage = new Stage(device, options),
    all = new Float32Array(4 * count * points);
  const put = (at) => {
    for (let i = 0; i < count * points; i++) {
      for (let a = 0; a < 3; a++) all[4 * i + a] = at[3 * i + a];
      all[4 * i + 3] = given.open ? given.open[i] : 1;
    }
  };
  put(given.at);
  const buffers = {
    strands: filled(device, all, U.STORAGE),
    lead: filled(device, given.lead || Uint32Array.from({ length: count }, (_, i) => i), U.STORAGE),
    info: device.createBuffer({ size: 32, usage: U.UNIFORM | U.COPY_DST }),
    castInfo: device.createBuffer({ size: 32, usage: U.UNIFORM | U.COPY_DST }),
    look: device.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST }),
    towards: device.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST }),
  };
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: V | F, buffer: {} },
      { binding: 1, visibility: V, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: V, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: V | F, buffer: {} },
    ],
  });
  const bind = (info, last) =>
    device.createBindGroup({
      layout,
      entries: [info, buffers.strands, buffers.lead, last].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
  const group = bind(buffers.info, buffers.look),
    castGroup = bind(buffers.castInfo, buffers.towards);
  const [code, castModule] = await Promise.all([shader(device, hairCode, 'hair'), shader(device, castCode, 'shadow of the hair')]);
  const primitive = { topology: 'triangle-strip' };
  const [pipe, castPipe] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.layout, layout] }),
      vertex: { module: code, entryPoint: 'strand' },
      fragment: { module: code, entryPoint: 'hairShown', targets: [{ format }] },
      primitive,
      multisample: { count: samples },
      depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: 'less' },
    }),
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.castLayout, layout] }),
      vertex: { module: castModule, entryPoint: 'shadowed' },
      primitive,
      depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
    }),
  ]);
  const look = { dark: 1.6, red: 0.9, rough: 0.3, width: 0.00009, wet: 0 };
  let middle = [0, 0, 0],
    size = 1,
    drawn = [0, 0];
  const measure = () => {
    const lo = [9e9, 9e9, 9e9],
      hi = [-9e9, -9e9, -9e9];
    for (let i = 0; i < all.length; i++)
      if (i % 4 < 3) {
        lo[i % 4] = Math.min(lo[i % 4], all[i]);
        hi[i % 4] = Math.max(hi[i % 4], all[i]);
      }
    middle = lo.map((l, a) => (l + hi[a]) / 2);
    size = Math.hypot(...lo.map((l, a) => (hi[a] - l) / 2)) * 1.02 + 0.005;
  };
  const tell = (buffer, parts, wide) => {
    const d = new ArrayBuffer(32);
    new Uint32Array(d).set([count, points, parts]);
    new Float32Array(d).set([look.wet, ...(given.middle || middle), wide], 3);
    device.queue.writeBuffer(buffer, 0, d);
  };
  const strands = {
    // the same strands somewhere else: count x points x 3
    points(at) {
      put(at);
      device.queue.writeBuffer(buffers.strands, 0, all);
      measure();
    },
    // dark 0 white .. 8 black, red 0 .. 4, rough 0.2 smooth .. 0.6 dry, width in metres
    look(more = {}) {
      Object.assign(look, more);
      device.queue.writeBuffer(buffers.look, 0, new Float32Array([look.dark, look.red, look.rough, 0]));
    },
    values({ wet }) {
      if (wet !== undefined) look.wet = wet;
    },
    prepare(encoder, frame) {
      // A strand is never drawn thinner than a pixel; from afar there are fewer of them instead.
      const e = frame.eye,
        far = Math.max(0.05, Math.hypot(e[0] - middle[0], e[1] - middle[1], e[2] - middle[2]) - size * 0.5),
        up = Math.hypot(frame.view[1], frame.view[5], frame.view[9]); // 1 / tangent of half the picture's height
      const pixel = (2 * far) / up / frame.height,
        share = Math.min(1, Math.max(0.05, look.width / (1.1 * pixel)));
      drawn = [Math.ceil(count * share), Math.ceil(count * Math.min(1, look.width / ((2 * size) / 2048)))];
      strands.parts = share > 0.5 ? 3 : 1;
      tell(buffers.info, strands.parts, look.width / share);
      tell(buffers.castInfo, 1, Math.max(look.width, (2 * size) / 2048));
      const l = frame.light?.to || [0.4, 0.8, 0.5];
      device.queue.writeBuffer(buffers.towards, 0, new Float32Array([...l, 0]));
      stage.prepare(encoder, frame, middle, size, strands.cast);
    },
    cast(pass, matrix) {
      pass.setPipeline(castPipe);
      stage.castFrom(pass, matrix);
      pass.setBindGroup(1, castGroup);
      pass.draw(2 * points, drawn[1]);
    },
    draw(pass) {
      pass.setPipeline(pipe);
      pass.setBindGroup(0, stage.group);
      pass.setBindGroup(1, group);
      pass.draw(2 * ((points - 1) * strands.parts + 1), drawn[0]);
    },
    destroy() {
      stage.destroy();
      for (const b of Object.values(buffers)) b.destroy();
    },
  };
  strands.look();
  measure();
  return strands;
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
