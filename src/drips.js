// Drops that fall where water leaves the body: from fingertips, elbows and the chin. They are few, so the processor moves them.
import { sceneCode, shader } from './stage.js';

const SITES = 24, // places at once, those with the most water
  MOST = 128, // drops in the air
  DROP = 0.05, // grams: heavier it does not hang on
  OFTEN = 8, // drops a second from one place at most; if more water comes, they are larger
  FALLS = 9.81;

export class Drips {
  constructor(device, { format, depth = 'depth24plus', samples = 4 }, stage) {
    Object.assign(this, { device, options: { format, depth, samples }, stage, sites: [], drops: [], floor: 0, pipe: null });
    this.numbers = new Float32Array(5 * MOST);
  }

  // list: [{ at: number of a point, much: grams a second }]
  give(list) {
    const had = new Map(this.sites.map((s) => [s.at, s.full]));
    // a place that is new does not begin at the same moment as the others
    this.sites = list
      .filter((s) => s.much > 0)
      .sort((a, b) => b.much - a.much)
      .slice(0, SITES)
      .map(({ at, much }) => ({ at, much, full: had.get(at) ?? (at * 0.618) % 1 }));
    if (this.sites.length && this.device) this.pipeline();
  }

  // placeOf(point): where it is now, [x, y, z]
  step(dt, placeOf) {
    for (const d of this.drops) {
      d.y -= (d.speed + (FALLS * dt) / 2) * dt;
      d.speed += FALLS * dt;
    }
    this.drops = this.drops.filter((d) => d.y > this.floor);
    for (const s of this.sites) {
      const each = Math.max(DROP, s.much / OFTEN);
      s.full += (s.much * dt) / each;
      if (s.full < 1) continue;
      s.full %= 1;
      if (this.drops.length >= MOST) continue;
      const [x, y, z] = placeOf(s.at),
        r = Math.cbrt((0.75 * each * 1e-6) / Math.PI); // metres; a gram is a millionth of a cubic metre
      this.drops.push({ x, y: y - r, z, speed: 0, r });
    }
  }

  // made when the first water drips, so that a dry character costs nothing
  async pipeline() {
    if (this.buffer) return;
    const { device, stage } = this,
      { format, depth, samples } = this.options;
    this.buffer = device.createBuffer({ size: this.numbers.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    const module = await shader(device, dripCode, 'drops that fall');
    this.pipe = await device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.layout] }),
      vertex: {
        module,
        buffers: [
          {
            arrayStride: 20,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 0, format: 'float32x4', offset: 0 },
              { shaderLocation: 1, format: 'float32', offset: 16 },
            ],
          },
        ],
      },
      fragment: {
        module,
        targets: [
          {
            format,
            blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
          },
        ],
      },
      primitive: { topology: 'triangle-strip' },
      multisample: { count: samples },
      depthStencil: { format: depth, depthWriteEnabled: false, depthCompare: 'less' },
    });
  }

  draw(pass) {
    if (!this.pipe || !this.drops.length) return;
    this.drops.forEach((d, i) => this.numbers.set([d.x, d.y, d.z, d.speed, d.r], 5 * i));
    this.device.queue.writeBuffer(this.buffer, 0, this.numbers, 0, 5 * this.drops.length);
    pass.setPipeline(this.pipe);
    pass.setBindGroup(0, this.stage.group);
    pass.setVertexBuffer(0, this.buffer);
    pass.draw(4, this.drops.length);
  }

  destroy() {
    this.buffer?.destroy();
  }
}

// Drawn as long as they fall while a camera looks, a hundredth of a second, and never narrower than a pixel.
const dripCode =
  sceneCode +
  /* wgsl */ `
struct Drop { @builtin(position) clip: vec4f, @location(0) at: vec3f, @location(1) corner: vec2f, @location(2) side: vec3f, @location(3) @interpolate(flat) share: f32 }
@vertex fn fall(@builtin(vertex_index) i: u32, @location(0) drop: vec4f, @location(1) r: f32) -> Drop {
  let corner = vec2f(f32(i & 1u), f32(i >> 1u)) * 2 - 1; let to = scene.eye.xyz - drop.xyz;
  let side = normalize(cross(vec3f(0, 1, 0), to) + vec3f(1e-9)); let wide = max(r, 0.6 * length(to) * scene.fill.w);
  let p = drop.xyz + side * corner.x * wide + vec3f(0, corner.y * (max(r, wide) + drop.w * 0.005), 0);
  return Drop(scene.view * vec4f(p, 1), p, corner, side, r / wide);
}
@fragment fn shown(i: Drop) -> @location(0) vec4f {
  let d = dot(i.corner, i.corner); if (d > 1) { discard; }
  let v = normalize(scene.eye.xyz - i.at); let n = normalize(i.side * i.corner.x + vec3f(0, 0.6 * i.corner.y, 0) + v * sqrt(1 - d));
  let glance = mirrored(clamp(dot(n, v), 0, 1), 0.1, 0.02);
  // clear water: the light of the room from above and behind, turned upside down, and a lamp in it
  let c = glance * aroundMirror(reflect(-v, n), 0.1) + 0.5 * aroundSoft(-n) + ggx(n, v, scene.sun.xyz, 0.03, 0.02) * scene.sunColour.rgb;
  return vec4f(finish(c), (0.30 + 0.45 * d + 0.25 * min(1, glance * 4)) * mix(0.35, 1.0, i.share));
}
`;
