// What every part that draws needs: the scene as the shaders want it, and a shadow map around the part.
import { common } from './common.wgsl.js';
import { room, roomBindings } from './room.wgsl.js';

export const sceneCode = common + room + roomBindings;
export const DEPTH = 'depth32float'; // of the shadow map
const REACH = 6; // metres towards the light from where others still throw their shadow on this part

export async function shader(device, code, name) {
  const module = device.createShaderModule({ code, label: name });
  const { messages } = await module.getCompilationInfo();
  const bad = messages.find((m) => m.type === 'error');
  if (bad) throw Error(`${name} shader, line ${bad.lineNum}: ${bad.message}\n${code.split('\n')[bad.lineNum - 1]}`);
  return module;
}

export function filled(device, data, usage) {
  const buffer = device.createBuffer({ size: Math.max(16, (data.byteLength + 3) & ~3), usage: usage | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(buffer, 0, data);
  return buffer;
}

const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((a) => a / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Stage {
  constructor(device, { format, shadow = 2048 }) {
    const { VERTEX: V, FRAGMENT: F, COMPUTE: C } = GPUShaderStage;
    this.device = device;
    this.linear = /float$/.test(format); // the picture still goes through the eyes of somebody else
    this.layout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: V | F | C, buffer: {} },
        { binding: 1, visibility: F | C, texture: { sampleType: 'depth' } },
        { binding: 2, visibility: F | C, sampler: { type: 'comparison' } },
      ],
    });
    this.castLayout = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: V, buffer: { hasDynamicOffset: true, minBindingSize: 64 } }],
    });
    this.has = shadow > 0;
    this.map = device.createTexture({
      size: this.has ? [shadow, shadow] : [1, 1],
      format: DEPTH,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.mapView = this.map.createView();
    this.numbers = new Float32Array(64);
    this.uniform = device.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    // room for sixteen times into a shadow map in one picture: this part is drawn into those of others too
    this.casts = device.createBuffer({ size: 16 * 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.turn = 0;
    this.group = device.createBindGroup({
      layout: this.layout,
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: this.mapView },
        { binding: 2, resource: device.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' }) },
      ],
    });
    this.castGroup = device.createBindGroup({ layout: this.castLayout, entries: [{ binding: 0, resource: { buffer: this.casts, size: 64 } }] });
  }

  // Before anything is drawn into a shadow map: from where the light looks, 16 numbers or { matrix }.
  castFrom(pass, given) {
    const slot = this.turn++ % 16;
    this.device.queue.writeBuffer(this.casts, slot * 256, Float32Array.from(given.matrix || given));
    pass.setBindGroup(0, this.castGroup, [slot * 256]);
  }

  // frame as in the studio; middle and size: a ball around the part; own(pass, matrix) draws it into its shadow map
  prepare(encoder, frame, middle, size, own) {
    const u = this.numbers,
      light = frame.light || {},
      to = unit(light.to || [0.4, 0.8, 0.5]),
      around = light.around || [0.3, 0.3, 0.32],
      view = frame.eye ? unit([frame.eye[0] - middle[0], 0, frame.eye[2] - middle[2]]) : [0, 0, 1];
    const side = [view[2], 0, -view[0]],
      place = (x, y, z) => unit([side[0] * x + view[0] * z, y, side[2] * x + view[2] * z]);
    u.set(frame.view, 0);
    const right = unit(cross(Math.abs(to[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], to)),
      up = cross(to, right),
      s = 1 / size,
      d = 1 / (2 * size + REACH);
    const m = [0, 1, 2].flatMap((a) => [right[a] * s, up[a] * s, -to[a] * d, 0]);
    m.push(-dot(right, middle) * s, -dot(up, middle) * s, (size + REACH + dot(to, middle)) * d, 1);
    u.set(m, 16);
    u.set([...frame.eye, frame.time || 0], 32);
    u.set([...to, 2 * size], 36);
    u.set([...(light.colour || [1.7, 1.62, 1.5]), this.has ? 1 : 0], 40);
    // two more lamps go along with the one who looks, unless the frame names them: a cool one from the front, one from behind
    const [fill, back] = [light.fill, light.back];
    u.set(
      [...(fill ? unit(fill.to) : place(0.75, 0.2, 0.6)), pixelOf(frame), ...(fill?.colour || around.map((c, i) => c * [0.42, 0.5, 0.6][i])), 0],
      44,
    );
    u.set([...(back ? unit(back.to) : place(0.6, 0.5, -0.8)), 0, ...(back?.colour || around.map((c, i) => c * [1.3, 1.4, 1.5][i])), 0], 52);
    u.set([...around, this.linear ? 1 : 0], 60);
    this.device.queue.writeBuffer(this.uniform, 0, u);
    if (!this.has) return;
    const pass = encoder.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: this.mapView, depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 1 },
    });
    // Whoever draws into it gets { matrix }. For a while it is also the 16 numbers themselves, as it was once: (pass, matrix)
    const matrix = u.slice(16, 32);
    matrix.matrix = matrix;
    own(pass, matrix);
    for (const cast of frame.casters || []) if (cast !== own) cast(pass, matrix);
    pass.end();
  }

  destroy() {
    this.map.destroy();
    this.uniform.destroy();
    this.casts.destroy();
  }
}

// Metres that a pixel covers one metre away.
export const pixelOf = ({ view, height }) => 2 / Math.hypot(view[1], view[5], view[9]) / (height || 1000);

export const linear = (v) => (v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const colourOf = (c) => {
  if (typeof c !== 'string') return c;
  const h = c.replace('#', '');
  return [0, 2, 4].map((i) => linear(parseInt(h.slice(i, i + 2), 16) / 255));
};
// and back: '#rrggbb' of a linear colour
export const hexOf = (c) =>
  '#' +
  Array.from(c, (v) => Math.round(255 * Math.min(1, v < 0.0031308 ? 12.92 * Math.max(v, 0) : 1.055 * v ** (1 / 2.4) - 0.055)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');
