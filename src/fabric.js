// Clothes whose points arrive anew in every picture, in the room.
//
//   const fabric = await createFabric(device, { format, depth, samples }, { points, faces, parts: [['cotton', '#335577', 0, 900]] });
//   fabric.points(positions); fabric.prepare(encoder, frame); fabric.draw(pass, frame);
//
// Or from the graphics card itself, as NeuralCloth moves them there:
//
//   const { home, faces, parts, drawn, wet } = clothes;
//   const fabric = await createFabric(device, options, { points: home, faces, parts, drawn, wet });
//   fabric.around([x, y, z], 1.1);     // instead of points(): a ball that the clothes lie in, for their shadow
import { DEPTH, Stage, colourOf, filled, sceneCode, shader } from './stage.js';
import { fabric } from './fabric.wgsl.js';
import { isPrint, printTexture, printed } from './prints.js';
import { normalMaker } from './mesh.js';
import { ROUND, ribs } from './ribs.js';

// roughness, fuzz, metres between threads, and for smooth long threads how silky they shine
const FABRICS = {
  cotton: [0.72, 0.4, 0.0007],
  linen: [0.7, 0.25, 0.0012],
  denim: [0.75, 0.3, 0.001],
  canvas: [0.8, 0.2, 0.0015],
  flannel: [0.85, 0.9, 0.001],
  jersey: [0.75, 0.6, 0.0006],
  rib: [0.8, 0.6, 0.002],
  knit: [0.85, 0.9, 0.003],
  fleece: [0.9, 1.0, 0.0015],
  wool: [0.85, 1.0, 0.002],
  felt: [0.95, 1.0, 0],
  silk: [0.42, 0.05, 0.0003, 0.8],
  satin: [0.36, 0.05, 0.0003, 1],
  velvet: [0.8, 1.0, 0],
  leather: [0.42, 0.0, 0.004],
  nylon: [0.45, 0.05, 0.0004],
  neoprene: [0.6, 0.1, 0],
};
const RIBS = { rib: [0.0042, 0.0006], knit: [0.0065, 0.001] }; // metres from rib to rib, and how high they stand

export const fabricCode =
  sceneCode +
  fabric +
  /* wgsl */ `
struct Cloth { colour: vec4f, more: vec4f, second: vec4f }   // linear colour, roughness; fuzz, metres between threads, how silky, how high the ribs stand; the second colour of a print, metres until it repeats
@group(1) @binding(0) var<uniform> cloth: Cloth;
@group(1) @binding(1) var print: texture_2d<f32>;
@group(1) @binding(2) var printSampler: sampler;
override RIBBED = false;
override PRINTED = false;   // set for the pipeline of parts that have a print; the others look nothing up
` +
  printed +
  /* wgsl */ `
struct Out { @builtin(position) @invariant clip: vec4f, @location(0) at: vec3f, @location(1) normal: vec3f, @location(2) home: vec3f, @location(3) homeNormal: vec3f, @location(4) wet: f32, @location(5) rib: vec2f }
@vertex fn body(@location(0) at: vec3f, @location(1) normal: vec3f, @location(2) home: vec3f, @location(3) homeNormal: vec3f, @location(4) wet: f32, @location(5) rib: vec2f) -> Out {
  return Out(scene.view * vec4f(at, 1), at, normal, home, homeNormal, wet, rib);
}
// The depth is settled first, so that the inside of a skirt and one garment under another cost no light.
@vertex fn bodyLies(@location(0) at: vec3f) -> @builtin(position) @invariant vec4f { return scene.view * vec4f(at, 1); }
@fragment fn lies() {}
fn lamp(l: vec4f, colour: vec4f, shown: f32) -> Light { return Light(l.xyz, colour.rgb, shown); }
@fragment fn clothShown(i: Out) -> @location(0) vec4f {
  var colour = cloth.colour.rgb;
  if (PRINTED) { colour = mix(colour, cloth.second.rgb, printed(i.home, normalize(i.homeNormal), dpdx(i.home), dpdy(i.home), cloth.second.w)); }
  var normal = normalize(i.normal);
  if (RIBBED) {
    // where on the circle, how many ribs lie in a pixel, and what is left of them from afar
    let z = i.rib; let zx = dpdx(z); let zy = dpdy(z); let many = max(dot(z, z), 1e-4); let around = ${ROUND}.0 / 6.2831853;
    let step = vec2f(z.x * zx.y - z.y * zx.x, z.x * zy.y - z.y * zy.x) / many * around; let c = cos(3.14159265 * atan2(z.y, z.x) * around); let e = abs(c);
    let seen = (1 - smoothstep(0.25, 0.6, length(step))) * smoothstep(0.2, 0.5, many) * (1 - 0.4 * i.wet);
    normal = tilt(normal, dpdx(i.at), dpdy(i.at), step * (cloth.more.w * 12.5663706 * e * e * c * sin(3.14159265 * atan2(z.y, z.x) * around) * seen));
    colour *= mix(0.86, 1 - 0.6 * e * e * e * e * e * e, seen);   // light hardly gets down between them
  }
  let r = silky(fabricReady(FabricSurface(normal, normalize(scene.eye.xyz - i.at), i.home, normalize(i.homeNormal), dpdx(i.at), dpdy(i.at), dpdx(i.home), dpdy(i.home),
    colour, cloth.colour.w, cloth.more.x, cloth.more.y, clamp(i.wet, 0, 1), 1)), cloth.more.z);
  let drops = dropsShine(r.s, scene.sun.xyz); let sun = lamp(scene.sun, scene.sunColour, shadowAt(i.at + r.s.normal * 0.004, i.clip.xy, 0.0024));
  let seen = fabricAround(r) + fabricLit(r, sun) + fabricLit(r, lamp(scene.fill, scene.fillColour, 1)) + fabricLit(r, lamp(scene.back, scene.backColour, 1));
  if (drops > 0) { return vec4f(finish(seen + drops * sun.colour * sun.shown), 1); }
  return vec4f(finish(seen), 1);
}
`;
const castCode = /* wgsl */ `
@group(0) @binding(0) var<uniform> light: mat4x4f;
@vertex fn shadowed(@location(0) at: vec3f) -> @builtin(position) vec4f { return light * vec4f(at, 1); }`;

const pair = (a, b) => ({
  arrayStride: 24,
  attributes: [
    { shaderLocation: a, format: 'float32x3', offset: 0 },
    { shaderLocation: b, format: 'float32x3', offset: 12 },
  ],
});

const one = (shaderLocation, format, arrayStride) => ({ arrayStride, attributes: [{ shaderLocation, format, offset: 0 }] });

// mesh: { points (n x 3) as cut and sewn, faces (m x 3), parts: [[fabric, colour, from, to]] }; colours are '#rrggbb' or linear [r, g, b]
// Printed fabric has a fifth entry: { pattern: 'stripes' | 'flowers' | 'leaves', colour2, size: centimetres until it repeats }. What is not known here is left plain.
// drawn, wet: where the points are now and how wet they are, if that is on the card already: { buffer, offset, size }, 6 and 1 floats for each point
export async function createFabric(device, options, mesh) {
  const { format, depth = 'depth24plus', samples = 4 } = options,
    n = mesh.points.length / 3,
    U = GPUBufferUsage;
  const stage = new Stage(device, options),
    faces = Uint32Array.from(mesh.faces),
    home = Float32Array.from(mesh.points),
    normals = normalMaker({ points: home, faces });
  const both = new Float32Array(6 * n),
    turned = new Float32Array(3 * n);
  const join = (x) => {
    normals(x, turned);
    for (let i = 0; i < n; i++)
      for (let a = 0; a < 3; a++) {
        both[6 * i + a] = x[3 * i + a];
        both[6 * i + 3 + a] = turned[3 * i + a];
      }
    return both;
  };
  const buffers = {
    at: filled(device, join(home), U.VERTEX),
    home: filled(device, both, U.VERTEX),
    wet: filled(device, new Float32Array(n), U.VERTEX),
    faces: filled(device, faces, U.INDEX),
  };
  const visibility = GPUShaderStage.FRAGMENT;
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility, buffer: {} },
      { binding: 1, visibility, texture: {} },
      { binding: 2, visibility, sampler: {} },
    ],
  });
  const printSampler = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  const ribbed = new Float32Array(2 * n);
  const prints = new Map(), // each pattern once
    printCalled = (name) => prints.get(name) || prints.set(name, printTexture(device, name)).get(name);
  const parts = (mesh.parts?.length ? mesh.parts : [['cotton', [0.3, 0.32, 0.35], 0, faces.length / 3]]).map(([kind, colour, from, to, print]) => {
    const uniform = device.createBuffer({ size: 48, usage: U.UNIFORM | U.COPY_DST }),
      [rough, fuzz, thread, silk = 0] = FABRICS[String(kind).toLowerCase()] || FABRICS.cotton,
      rib = RIBS[String(kind).toLowerCase()];
    if (rib) ribs({ points: home, faces }, from, to, rib[0], ribbed);
    const isPrinted = Boolean(isPrint(print?.pattern) && print.colour2 && print.size > 0);
    return {
      uniform,
      isPrinted,
      high: rib ? rib[1] : 0,
      from: 3 * from,
      count: 3 * (to - from),
      cloth: { colour: colour || [0.3, 0.32, 0.35], rough, fuzz, thread, silk, ...(isPrinted && { colour2: print.colour2, size: print.size }) },
      group: device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: uniform } },
          { binding: 1, resource: printCalled(isPrinted ? print.pattern : '').createView() },
          { binding: 2, resource: printSampler },
        ],
      }),
    };
  });
  buffers.ribs = filled(device, ribbed, U.VERTEX);
  const [code, castModule] = await Promise.all([shader(device, fabricCode, 'fabric'), shader(device, castCode, 'shadow of the fabric')]);
  const shownPipe = (constants) =>
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.layout, layout] }),
      vertex: {
        module: code,
        entryPoint: 'body',
        buffers: [pair(0, 1), pair(2, 3), one(4, 'float32', 4), one(5, 'float32x2', 8)],
      },
      fragment: { module: code, entryPoint: 'clothShown', constants, targets: [{ format }] },
      multisample: { count: samples },
      depthStencil: { format: depth, depthWriteEnabled: false, depthCompare: 'equal' },
    });
  // one program for each kind of part that there is: with a print, with ribs
  const kindOf = (p) => (p.isPrinted ? 1 : 0) + (p.high ? 2 : 0);
  const [pipes, deepPipe, castPipe] = await Promise.all([
    Promise.all([0, 1, 2, 3].map((k) => parts.some((p) => kindOf(p) === k) && shownPipe({ PRINTED: k & 1, RIBBED: k >> 1 }))),
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.layout] }),
      vertex: { module: code, entryPoint: 'bodyLies', buffers: [{ ...pair(0, 1), attributes: pair(0, 1).attributes.slice(0, 1) }] },
      fragment: { module: code, entryPoint: 'lies', targets: [{ format, writeMask: 0 }] },
      multisample: { count: samples },
      depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: 'less' },
    }),
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.castLayout] }),
      vertex: { module: castModule, entryPoint: 'shadowed', buffers: [{ ...pair(0, 1), attributes: pair(0, 1).attributes.slice(0, 1) }] },
      depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2 },
    }),
  ]);
  // what is drawn from: buffers of its own, or those that somebody else fills
  const from = [mesh.drawn, null, mesh.wet, null].map((given, i) => given || { buffer: [buffers.at, buffers.home, buffers.wet, buffers.ribs][i], offset: 0 });
  const feed = (pass, slot, { buffer, offset = 0, size }) => pass.setVertexBuffer(slot, buffer, offset, size);
  let middle, size;
  const measure = (x) => {
    const lo = [9e9, 9e9, 9e9],
      hi = [-9e9, -9e9, -9e9];
    for (let i = 0; i < x.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], x[i]);
      hi[i % 3] = Math.max(hi[i % 3], x[i]);
    }
    middle = lo.map((l, a) => (l + hi[a]) / 2);
    size = Math.hypot(...lo.map((l, a) => (hi[a] - l) / 2)) * 1.02 + 0.005;
  };
  const cloth = {
    points(x) {
      if (mesh.drawn) throw new Error('these clothes are drawn from a buffer; say with around() where they are');
      device.queue.writeBuffer(buffers.at, 0, join(x));
      measure(x);
    },
    // a ball that all of it lies in, metres
    around(centre, radius) {
      middle = [...centre];
      size = radius;
    },
    // how wet, 0 to 1: a number, or one for every point
    values({ wet = 0 }) {
      device.queue.writeBuffer(buffers.wet, 0, typeof wet === 'number' ? new Float32Array(n).fill(wet) : Float32Array.from(wet));
    },
    // part: its number; given: { colour, rough, fuzz, thread, silk }, and of a print { colour2, size }
    look(part, given = {}) {
      const p = parts[part],
        c = Object.assign(p.cloth, given);
      const second = p.isPrinted ? [...colourOf(c.colour2), c.size / 100] : [0, 0, 0, 1];
      device.queue.writeBuffer(
        p.uniform,
        0,
        new Float32Array([...colourOf(c.colour), c.rough, c.fuzz, Math.max(c.thread, 1e-5), c.silk, p.high, ...second]),
      );
    },
    prepare(encoder, frame) {
      stage.prepare(encoder, frame, middle, size, cloth.cast);
    },
    cast(pass, matrix) {
      pass.setPipeline(castPipe);
      stage.castFrom(pass, matrix);
      feed(pass, 0, from[0]);
      pass.setIndexBuffer(buffers.faces, 'uint32');
      pass.drawIndexed(faces.length);
    },
    draw(pass) {
      pass.setPipeline(deepPipe);
      pass.setBindGroup(0, stage.group);
      from.forEach((b, i) => feed(pass, i, b));
      pass.setIndexBuffer(buffers.faces, 'uint32');
      for (const p of parts) pass.drawIndexed(p.count, 1, p.from);
      for (const p of parts) {
        pass.setPipeline(pipes[kindOf(p)]);
        pass.setBindGroup(1, p.group);
        pass.drawIndexed(p.count, 1, p.from);
      }
    },
    destroy() {
      stage.destroy();
      for (const b of Object.values(buffers)) b.destroy();
      for (const p of parts) p.uniform.destroy();
      for (const picture of prints.values()) picture.destroy();
    },
  };
  measure(home);
  parts.forEach((_, i) => cloth.look(i));
  return cloth;
}
