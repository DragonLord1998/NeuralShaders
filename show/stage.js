// The stage of the demos: a floor with a line every metre, a light with its shadow, plain blocks to sit on, and the eye of whoever looks on.
import { createScreen } from '../src/index.js';

const SAMPLES = 4,
  DEPTH = 'depth24plus',
  TAN = Math.tan(0.27), // of half the angle that the free part of the picture is high
  SUN = { side: 0.6, height: 0.86, colour: [1.72, 1.64, 1.52], around: [0.32, 0.325, 0.34] },
  SHADOW = 1536,
  BLOCKS = 16;

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (v) => v.map((a) => a / Math.hypot(...v));
const near = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const code = /* wgsl */ `
struct Stage { eye: vec4f, right: vec4f, up: vec4f, ahead: vec4f, middle: vec4f, light: mat4x4f, view: mat4x4f }
struct Block { at: vec4f, size: vec4f }   // the middle, and how far it is turned; width, height, depth
@group(0) @binding(0) var<uniform> stage: Stage;
@group(0) @binding(1) var<storage, read> blocks: array<Block>;
@group(1) @binding(0) var shade: texture_depth_2d;
@group(1) @binding(1) var compare: sampler_comparison;
struct Out { @builtin(position) clip: vec4f, @location(0) at: vec2f }
@vertex fn whole(@builtin(vertex_index) i: u32) -> Out { let p = vec2f(f32(i & 1u), f32(i >> 1u)) * 4 - 1; return Out(vec4f(p, 1, 1), p); }
fn lit(at: vec3f) -> f32 {
  let p = stage.light * vec4f(at, 1); let uv = p.xy * vec2f(0.5, -0.5) + 0.5; var sum = 0.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { sum += textureSampleCompareLevel(shade, compare, uv + vec2f(f32(x), f32(y)) * 0.0016, p.z - 0.0012); } }
  return mix(1.0, sum / 25, step(max(abs(p.x), abs(p.y)), 0.98));
}
// how much of a line lies in this pixel. every: metres from one to the next; half: of its width
fn lines(at: vec2f, every: f32, half: f32) -> f32 {
  let wide = max(fwidth(at), vec2f(1e-5)); let d = abs(fract(at / every + 0.5) - 0.5) * every;
  let on = (1 - smoothstep(vec2f(half), vec2f(half) + wide, d)) * clamp(vec2f(every * 0.25) / wide, vec2f(0), vec2f(1));
  return max(on.x, on.y);
}
@fragment fn seen(i: Out) -> @location(0) vec4f {
  let way = normalize(stage.ahead.xyz + stage.right.xyz * i.at.x + stage.up.xyz * i.at.y);
  let wall = mix(vec3f(0.545, 0.592, 0.615), vec3f(0.728, 0.764, 0.780), smoothstep(-0.9, 1.0, i.at.y));
  let on = stage.eye.xyz + way * (-stage.eye.y / min(way.y, -0.0005));
  let far = length(on.xz - stage.middle.xz);
  var floor_ = vec3f(0.735, 0.768, 0.782);
  floor_ = mix(floor_, vec3f(0.46, 0.52, 0.56), max(lines(on.xz, 1.0, 0.004) * 0.6, lines(on.xz, 0.25, 0.0015) * 0.2));
  floor_ *= mix(0.62, 1.0, lit(vec3f(on.x, 0, on.z)));
  var colour = mix(floor_, wall, smoothstep(1.6, 4.6, far));
  if (way.y > -0.001) { colour = wall; }
  let grain = (fract(sin(dot(i.clip.xy, vec2f(12.9898, 78.233))) * 43758.5453) - 0.5) / 255;
  return vec4f(colour + grain, 1);
}
struct Side { @builtin(position) clip: vec4f, @location(0) at: vec3f, @location(1) away: vec3f }
fn corner(v: u32, k: u32) -> array<vec3f, 2> {
  // two triangles for each of six sides
  let side = v / 6; let axis = side / 2; let s = f32(side % 2) * 2 - 1;
  var uv = array(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1))[v % 6]; uv.x *= s;
  var p = vec3f(s, uv.x, uv.y); var n = vec3f(s, 0, 0);
  if (axis == 1) { p = vec3f(uv.y, s, uv.x); n = vec3f(0, s, 0); } else if (axis == 2) { p = vec3f(uv.x, uv.y, s); n = vec3f(0, 0, s); }
  let b = blocks[k]; let c = cos(b.at.w); let z = sin(b.at.w); p *= b.size.xyz / 2;
  return array(vec3f(c * p.x + z * p.z, p.y, c * p.z - z * p.x) + b.at.xyz, vec3f(c * n.x + z * n.z, n.y, c * n.z - z * n.x));
}
@vertex fn block(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> Side { let c = corner(v, k); return Side(stage.view * vec4f(c[0], 1), c[0], c[1]); }
@vertex fn dark(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> @builtin(position) vec4f { return stage.light * vec4f(corner(v, k)[0], 1); }
@fragment fn side(i: Side) -> @location(0) vec4f {
  let to = vec3f(${[Math.sin(SUN.side) * Math.cos(SUN.height), Math.sin(SUN.height), Math.cos(SUN.side) * Math.cos(SUN.height)].map((v) => v.toFixed(4)).join(', ')});
  let sun = max(dot(i.away, to), 0.0); let lighted = lit(i.at + i.away * 0.004);
  return vec4f(vec3f(0.905, 0.915, 0.915) * (0.60 + 0.10 * i.away.y + 0.38 * sun * lighted), 1);
}`;

export class Stage {
  // null if this browser has no WebGPU
  static async create(canvas) {
    const card = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!card) return null;
    const device = await card.requestDevice(),
      format = navigator.gpu.getPreferredCanvasFormat(),
      context = canvas.getContext('webgpu');
    device.addEventListener('uncapturederror', (e) => console.error(e.error.message));
    context.configure({ device, format, alphaMode: 'opaque' });
    const it = Object.assign(new Stage(), {
      canvas,
      device,
      context,
      options: { format, depth: DEPTH, samples: SAMPLES }, // for createCharacter
      screen: createScreen(device, canvas, { format, depth: DEPTH, samples: SAMPLES }),
      eye: { yaw: 0.42, pitch: 0.1, far: 1, at: [0, 0, 0] }, // far: 1 shows all of somebody; at: how far the middle was moved
      free: { left: 0, top: 0, right: 0, bottom: 0 }, // pixels that are covered at each edge
      middle: [0, 0], // where on the floor somebody is; the eye and the light go along
      many: 0,
      broad: 0,
      time: 0,
    });
    await it.build();
    return it;
  }

  async build() {
    const { device, options } = this,
      module = device.createShaderModule({ code, label: 'stage' }),
      use = GPUBufferUsage;
    this.uniform = device.createBuffer({ size: 208, usage: use.UNIFORM | use.COPY_DST });
    this.boxes = device.createBuffer({ size: 32 * BLOCKS, usage: use.STORAGE | use.COPY_DST });
    this.shade = device.createTexture({ size: [SHADOW, SHADOW], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    const both = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      own = device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: both, buffer: {} },
          { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        ],
      }),
      dark = device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
          { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
        ],
      }),
      seen = { layout: device.createPipelineLayout({ bindGroupLayouts: [own, dark] }), multisample: { count: SAMPLES } },
      targets = [{ format: options.format }];
    [this.back, this.solid, this.casts] = await Promise.all([
      device.createRenderPipelineAsync({
        ...seen,
        vertex: { module, entryPoint: 'whole' },
        fragment: { module, entryPoint: 'seen', targets },
        depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: 'always' },
      }),
      device.createRenderPipelineAsync({
        ...seen,
        vertex: { module, entryPoint: 'block' },
        fragment: { module, entryPoint: 'side', targets },
        depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less' },
      }),
      device.createRenderPipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: [own] }),
        vertex: { module, entryPoint: 'dark' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
      }),
    ]);
    this.own = device.createBindGroup({ layout: own, entries: [this.uniform, this.boxes].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    this.dark = device.createBindGroup({
      layout: dark,
      entries: [
        { binding: 0, resource: this.shade.createView() },
        { binding: 1, resource: device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' }) },
      ],
    });
    this.sun = [Math.sin(SUN.side) * Math.cos(SUN.height), Math.sin(SUN.height), Math.cos(SUN.side) * Math.cos(SUN.height)];
  }

  /** rows of x, y, z of the middle, width, height, depth, turn; metres and radians */
  blocks(rows = []) {
    this.many = Math.min(BLOCKS, rows.length);
    const all = new Float32Array(8 * BLOCKS);
    rows.slice(0, BLOCKS).forEach(([x, y, z, w, h, d, turn = 0], k) => all.set([x, y, z, turn, w, h, d, 0], 8 * k));
    this.device.queue.writeBuffer(this.boxes, 0, all);
  }

  get light() {
    const to = this.sun,
      right = unit(cross([0, 1, 0], to)),
      up = cross(to, right),
      middle = [this.middle[0], 0.8, this.middle[1]],
      size = 1.7,
      deep = 7,
      m = [0, 1, 2].flatMap((a) => [right[a] / size, up[a] / size, -to[a] / deep, 0]);
    m.push(-dot(right, middle) / size, -dot(up, middle) / size, 0.5 + dot(to, middle) / deep, 1);
    return new Float32Array(m);
  }

  // Where one looks from. All of somebody lies in the part of the picture that no panel covers
  seen(tall, broad = 0) {
    const { canvas, free, eye } = this,
      W = Math.max(1, canvas.clientWidth),
      H = Math.max(1, canvas.clientHeight),
      w = Math.max(80, W - free.left - free.right),
      h = Math.max(80, H - free.top - free.bottom),
      t = (TAN * H) / h,
      wide = W / H,
      whole = Math.max((tall + 0.3) / 2 / TAN, Math.max(0.72, broad) / (TAN * (w / h))),
      away = [Math.sin(eye.yaw) * Math.cos(eye.pitch), Math.sin(eye.pitch), Math.cos(eye.yaw) * Math.cos(eye.pitch)],
      right = [Math.cos(eye.yaw), 0, -Math.sin(eye.yaw)],
      up = cross(away, right),
      at = [this.middle[0] + eye.at[0], tall / 2 - 0.03 + eye.at[1], this.middle[1] + eye.at[2]],
      far = whole * eye.far,
      from = at.map((v, i) => v + away[i] * far),
      cx = (free.left + w / 2) / (W / 2) - 1,
      cy = 1 - (free.top + h / 2) / (H / 2),
      close = Math.max(0.03, far * 0.05),
      end = far * 20;
    const rows = [
      right.map((v, i) => v / t / wide - cx * away[i]),
      up.map((v, i) => v / t - cy * away[i]),
      away.map((v) => (v * end) / (close - end)),
      away.map((v) => -v),
    ];
    const move = rows.map((r) => -dot(r, from));
    move[2] += (close * end) / (close - end);
    const matrix = new Float32Array([0, 1, 2].flatMap((a) => rows.map((r) => r[a])).concat(move));
    return { matrix, eye: from, ahead: away.map((v) => -v), right, up, t, wide, cx, cy, pixel: (2 * t * far) / H }; // pixel: metres at the middle
  }

  turn(dx, dy) {
    this.eye.yaw -= dx * 0.0075;
    this.eye.pitch = near(this.eye.pitch + dy * 0.006, -0.03, 1.35);
  }

  /** by: above 1 comes closer */
  closer(by) {
    this.eye.far = near(this.eye.far / by, 0.3, 2);
  }

  slide(dx, dy) {
    const { right, up, pixel } = this.last;
    this.eye.at = this.eye.at.map((v, i) => near(v - right[i] * dx * pixel + up[i] * dy * pixel, -0.9, 0.9));
  }

  /** things: what createCharacter gives; tall: of the one who is shown; wide: half of what has to be seen from side to side;
   *  places: head, hands and feet, to see whether anything moves */
  draw(dt, things, { tall = 1.7, wide = 0, places = [] } = {}) {
    const { device, screen, light } = this;
    this.time += dt;
    this.broad += (wide - this.broad) * Math.min(1, dt * 4);
    const v = (this.last = this.seen(tall, this.broad)),
      { width, height } = screen.begin(dt, { eye: v.eye, ahead: v.ahead, places }),
      frame = {
        time: this.time,
        dt,
        view: v.matrix,
        eye: v.eye,
        width,
        height,
        light: { to: this.sun, colour: SUN.colour, around: SUN.around },
        casters: things.map((q) => q.cast),
      };
    // along the middle of the picture, one step to the right and one up
    const middle = v.ahead.map((a, i) => a - v.right[i] * v.cx * v.t * v.wide - v.up[i] * v.cy * v.t);
    device.queue.writeBuffer(
      this.uniform,
      0,
      new Float32Array([...v.eye, 0, ...v.right.map((q) => q * v.t * v.wide), 0, ...v.up.map((q) => q * v.t), 0, ...middle, 0, this.middle[0], 0, this.middle[1], 0, ...light, ...v.matrix]),
    );
    const e = device.createCommandEncoder();
    for (const q of things) q.prepare(e, { ...frame, casters: things.filter((o) => o !== q).map((o) => o.cast) });
    const dark = e.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: this.shade.createView(), depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 1 },
    });
    if (this.many) {
      dark.setPipeline(this.casts);
      dark.setBindGroup(0, this.own);
      dark.draw(36, this.many);
    }
    const matrix = light.slice();
    matrix.matrix = matrix;
    for (const q of things) q.cast(dark, matrix);
    dark.end();
    const pass = e.beginRenderPass(screen.pass(this.context.getCurrentTexture(), [0.7, 0.75, 0.77, 1]));
    pass.setBindGroup(0, this.own);
    pass.setBindGroup(1, this.dark);
    pass.setPipeline(this.back);
    pass.draw(3);
    if (this.many) {
      pass.setPipeline(this.solid);
      pass.draw(36, this.many);
    }
    for (const q of things) q.draw(pass, frame);
    pass.end();
    device.queue.submit([e.finish()]);
    screen.done(dt);
  }
}
