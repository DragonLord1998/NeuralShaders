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
import { howSewn, seams } from './seams.js';
import { sewn } from './seams.wgsl.js';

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
const TURNS = 4; // flat pieces round an edge
// thread that is not meant to stand out is a little lighter than dark fabric and a little darker than light fabric
const yarnOf = ({ yarn, colour }) => {
  if (yarn) return colourOf(yarn);
  const c = colourOf(colour);
  return c.map((v) => (c[1] > 0.3 ? 0.82 * v : 1.25 * v + 0.012));
};
const RIBS = { rib: [0.0042, 0.0006], knit: [0.0065, 0.001] }; // metres from rib to rib, and how high they stand

export const fabricCode =
  sceneCode +
  fabric +
  sewn +
  /* wgsl */ `
struct Cloth { colour: vec4f, more: vec4f, second: vec4f, thread: vec4f, hem: vec4f, rows: vec4f }   // linear colour, roughness; fuzz, metres between threads, how silky, how high the ribs stand; the second colour of a print, metres until it repeats;
// colour of the thread, length of a stitch; how deep an edge is turned in, how far apart two rows are there, how thick it is, width of the thread; rows beside a seam
@group(1) @binding(0) var<uniform> cloth: Cloth;
@group(1) @binding(1) var print: texture_2d<f32>;
@group(1) @binding(2) var printSampler: sampler;
override RIBBED = false;
override PRINTED = false;   // set for the pipeline of parts that have a print; the others look nothing up
override SEWN = false;
override DENIM = false;
override RIM = false;   // the turned edge itself
` +
  printed +
  /* wgsl */ `
struct Out { @builtin(position) @invariant clip: vec4f, @location(0) at: vec3f, @location(1) normal: vec3f, @location(2) home: vec3f, @location(3) homeNormal: vec3f, @location(4) wet: f32, @location(5) rib: vec2f, @location(6) seam: vec3f, @location(7) edge: vec3f }
@vertex fn body(@location(0) at: vec3f, @location(1) normal: vec3f, @location(2) home: vec3f, @location(3) homeNormal: vec3f, @location(4) wet: f32, @location(5) rib: vec2f, @location(6) seam: vec3f, @location(7) edge: vec3f) -> Out {
  return Out(scene.view * vec4f(at, 1), at, normal, home, homeNormal, wet, rib, seam, edge);
}
// The edge of the fabric is not as thin as paper: it is turned in, and round. Each piece of it is drawn as a half tube, from the outside to the inside
@group(2) @binding(0) var<storage, read> drawn: array<f32>;
@group(2) @binding(1) var<storage, read> homes: array<f32>;
@group(2) @binding(2) var<storage, read> wets: array<f32>;
@group(2) @binding(3) var<storage, read> rims: array<vec4u>;
override DRAWN = 0u;   // where they begin in their buffers
override WETS = 0u;
override TURNS = 4u;
fn spot(i: u32) -> vec3f { let o = DRAWN + 6 * i; return vec3f(drawn[o], drawn[o + 1], drawn[o + 2]); }
@vertex fn rim(@builtin(vertex_index) v: u32, @builtin(instance_index) e: u32) -> Out {
  let q = rims[e]; let corner = v % 6; let far = corner == 1 || corner == 2 || corner == 4; let turn = f32(v / 6 + select(0u, 1u, corner == 2 || corner == 4 || corner == 5)) / f32(TURNS) * PI;
  let i = select(q.y, q.z, far); let o = DRAWN + 6 * i; let n = normalize(vec3f(drawn[o + 3], drawn[o + 4], drawn[o + 5]) + vec3f(0, 1e-9, 0));
  let way = select(spot(q.z) - spot(q.x), spot(q.w) - spot(q.y), far); var out = cross(way, n); out /= max(length(out), 1e-9);
  let t = 0.5 * cloth.hem.z; let at = spot(i) + t * (out * sin(turn) - n * (1 - cos(turn)));
  let h = vec3f(homes[6 * i], homes[6 * i + 1], homes[6 * i + 2]); let hn = vec3f(homes[6 * i + 3], homes[6 * i + 4], homes[6 * i + 5]);
  return Out(scene.view * vec4f(at, 1), at, n * cos(turn) + out * sin(turn), h - hn * t * turn, hn, wets[WETS + i], vec2f(0), vec3f(1, 0, 0), vec3f(0));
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
  let rx = dpdx(i.home); let ry = dpdy(i.home); let foot = max(length(rx), length(ry)); var weave = cloth.more.y;
  if (DENIM) {
    var threads = threadsOf(i.homeNormal); if (dot(cross(threads[1], i.homeNormal), threads[0]) < 0) { threads[0] = -threads[0]; }   // the slant runs the same way all round
    let d = denim(colour, vec2f(dot(i.home, threads[0]), dot(i.home, threads[1])), foot); colour = d.rgb; weave = 1e-5;
    let up = (0.8 * threads[0] + threads[1]) * d.w * 0.5 * (1 - 0.6 * i.wet); normal = tilt(normal, dpdx(i.at), dpdy(i.at), vec2f(dot(up, rx), dot(up, ry)));
  }
  if (RIM && DENIM) { colour = mix(colour, vec3f(0.42, 0.48, 0.56), 0.28); }   // the blue wears off there first
  if (SEWN) {
    let dx = vec2f(dpdx(i.seam.x), dpdy(i.seam.x)); let sx = vec2f(dpdx(i.seam.y), dpdy(i.seam.y)); let ex = vec2f(dpdx(i.edge.x), dpdy(i.edge.x)); let lx = vec2f(dpdx(i.edge.y), dpdy(i.edge.y));
    let long = max(cloth.thread.w, 1e-4); let wide = cloth.hem.w; let worn = select(0.0, 1.0, DENIM); let pale = vec3f(0.42, 0.48, 0.56);
    var rise = vec2f(0); var thread = 0.0;
    let atSeam = fits(dx, rx, ry) * fits(sx, rx, ry) * (1 - smoothstep(0.016, 0.022, abs(i.seam.x)));
    if (atSeam > 0) {
      let x = i.seam.x; let s = i.seam.y; let fx = length(dx); let fs = length(sx); let near = 1 - smoothstep(0.0015, 0.005, foot);
      let gap = max(0.0007, 0.6 * foot); let crease = i.seam.z * bell(x, gap) * 0.0007 / gap; colour *= 1 - 0.55 * crease * atSeam;
      let fold = max(0.0011, foot); var up = i.seam.z * x / fold * bell(x, fold) * 0.9 * near;   // down into the crease
      let last = max(cloth.rows.x, cloth.rows.y); let side = select(0.0, 1.0, last > 0 && x > 0);
      if (cloth.rows.y > 0) { up -= i.seam.z * bell(x - last - 0.0022, 0.0009) * 0.45 * near; }   // the layers below end there
      // thread draws the fabric together from stitch to stitch
      let ripple = (noise(vec2f(s / 0.0045, 3)) - noise(vec2f(s / 0.0045 + 0.4, 3))) * near; let held = bell(abs(x - 0.5 * last) - 0.5 * last, 0.004) * max(i.seam.z, 0.5);
      var along = ripple * held * 0.55;
      colour = mix(colour, pale, worn * atSeam * held * 0.13 * smoothstep(0.3, 1.0, noise(vec2f(s / 0.0032 + 0.2, x / 0.005))) * (1 - 0.5 * i.wet));
      if (wide > 0) {
        var rows = vec3f(0);
        if (i.seam.z < 0.5) { rows = stitches(x, s, fx, fs, long, wide); if (cloth.rows.y > 0) { rows += stitches(x - 0.0055, s + 0.4 * long, fx, fs, long, wide); } }
        else { if (cloth.rows.x > 0) { rows += stitches(x - cloth.rows.x, s, fx, fs, long, wide); } if (cloth.rows.y > 0) { rows += stitches(x - cloth.rows.y, s + 0.4 * long, fx, fs, long, wide); } }
        thread = max(thread, rows.x * atSeam); up += rows.y; along += rows.z;
        let pressed = select(abs(x), min(abs(x - cloth.rows.x), select(1.0, abs(x - cloth.rows.y), cloth.rows.y > 0)), i.seam.z > 0.5); if (cloth.rows.x > 0 || i.seam.z < 0.5) { colour *= 1 - 0.22 * bell(pressed, 1.3 * wide) * atSeam * near; }
      }
      rise += atSeam * (up * dx + along * sx);
    }
    let deep = select(cloth.hem.x, 0.006, i.edge.z > 0.5); let atEdge = fits(ex, rx, ry) * fits(lx, rx, ry);
    if (atEdge > 0 && i.edge.x < 0.025) {
      let x = i.edge.x; let s = i.edge.y; let fx = length(ex); let fs = length(lx); let near = 1 - smoothstep(0.0015, 0.005, foot); let round = max(1.4 * cloth.hem.z, 1e-4);
      var up = 0.9 * max(1 - x / round, 0.0) * near; var along = 0.0;
      if (deep > 0) {
        up -= bell(x - deep - 0.0012, max(0.0009, foot)) * 0.55 * near; colour *= 1 - 0.20 * bell(x - deep - 0.0014, max(0.0011, foot)) * atEdge;
        let ripple = (noise(vec2f(s / 0.006, 9)) - noise(vec2f(s / 0.006 + 0.4, 9))) * near; along = ripple * 0.6 * (1 - smoothstep(deep, deep + 0.006, x)) * (1 - i.edge.z);
        if (wide > 0) {
          var rows = stitches(x - deep + 0.0015, s, fx, fs, long, wide); if (cloth.hem.y > 0 && i.edge.z < 0.5) { rows += stitches(x - deep + 0.0015 + cloth.hem.y, s, fx, fs, long, wide); }
          thread = max(thread, rows.x * atEdge); up += rows.y; along += rows.z;
        }
      }
      let rubbed = (1 - smoothstep(0.0, 0.0035, x)) * 0.5 + 0.14 * (1 - smoothstep(deep, deep + 0.002, x)) * smoothstep(0.3, 1.0, noise(vec2f((s + 0.5 * x) / 0.0038 + 0.2, x / 0.006)));
      colour = mix(colour, pale, worn * atEdge * 0.6 * rubbed * (1 - i.edge.z));
      rise += atEdge * (up * ex + along * lx);
    }
    normal = tilt(normal, dpdx(i.at), dpdy(i.at), rise * (1 - 0.3 * i.wet));
    colour = mix(colour, cloth.thread.rgb, thread);
  }
  let r = silky(fabricReady(FabricSurface(normal, normalize(scene.eye.xyz - i.at), i.home, normalize(i.homeNormal), dpdx(i.at), dpdy(i.at), dpdx(i.home), dpdy(i.home),
    colour, cloth.colour.w, cloth.more.x, weave, clamp(i.wet, 0, 1), 1)), cloth.more.z);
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

const three = (a, b) => ({
  arrayStride: 24,
  attributes: [
    { shaderLocation: a, format: 'float32x3', offset: 0 },
    { shaderLocation: b, format: 'float32x3', offset: 12 },
  ],
});

const one = (shaderLocation, format, arrayStride) => ({ arrayStride, attributes: [{ shaderLocation, format, offset: 0 }] });

// mesh: { points (n x 3) as cut and sewn, faces (m x 3), parts: [[fabric, colour, from, to]] }; colours are '#rrggbb' or linear [r, g, b]
// Printed fabric has a fifth entry: { pattern: 'stripes' | 'flowers' | 'leaves', colour2, size: centimetres until it repeats }. What is not known here is left plain.
// A sixth entry says where a garment was sewn, { colour, lines }, see seams.js; then it gets creases, thread and edges that are as thick as they are on real clothes.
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
    at: filled(device, join(home), U.VERTEX | U.STORAGE),
    home: filled(device, both, U.VERTEX | U.STORAGE),
    wet: filled(device, new Float32Array(n), U.VERTEX | U.STORAGE),
    faces: filled(device, faces, U.INDEX),
  };
  const visibility = GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX;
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
  const ribbed = new Float32Array(2 * n),
    sewnAt = new Float32Array(6 * n),
    rims = [],
    homeNormals = Float32Array.from(turned);
  const prints = new Map(), // each pattern once
    printCalled = (name) => prints.get(name) || prints.set(name, printTexture(device, name)).get(name);
  const parts = (mesh.parts?.length ? mesh.parts : [['cotton', [0.3, 0.32, 0.35], 0, faces.length / 3]]).map(([kind, colour, from, to, print, thread]) => {
    const uniform = device.createBuffer({ size: 96, usage: U.UNIFORM | U.COPY_DST }),
      [rough, fuzz, weave, silk = 0] = FABRICS[String(kind).toLowerCase()] || FABRICS.cotton,
      rib = RIBS[String(kind).toLowerCase()];
    if (rib) ribs({ points: home, faces }, from, to, rib[0], ribbed);
    const firstRim = rims.length / 4;
    if (thread) for (const i of seams({ points: home, normals: homeNormals, faces }, from, to, thread.lines || [], sewnAt)) rims.push(i);
    const isPrinted = Boolean(isPrint(print?.pattern) && print.colour2 && print.size > 0);
    return {
      uniform,
      isPrinted,
      high: rib ? rib[1] : 0,
      isSewn: Boolean(thread),
      isDenim: String(kind).toLowerCase() === 'denim',
      sewn: howSewn(String(kind).toLowerCase()),
      firstRim,
      rims: rims.length / 4 - firstRim,
      from: 3 * from,
      count: 3 * (to - from),
      cloth: { colour: colour || [0.3, 0.32, 0.35], rough, fuzz, thread: weave, silk, yarn: thread?.colour, ...(isPrinted && { colour2: print.colour2, size: print.size }) },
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
  buffers.sewn = filled(device, sewnAt, U.VERTEX);
  buffers.rims = filled(device, Uint32Array.from(rims.length ? rims : [0, 0, 0, 0]), U.STORAGE);
  const rimLayout = device.createBindGroupLayout({
    entries: [0, 1, 2, 3].map((binding) => ({ binding, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } })),
  });
  const rimGroup = device.createBindGroup({
    layout: rimLayout,
    entries: [mesh.drawn?.buffer || buffers.at, buffers.home, mesh.wet?.buffer || buffers.wet, buffers.rims].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  const [code, castModule] = await Promise.all([shader(device, fabricCode, 'fabric'), shader(device, castCode, 'shadow of the fabric')]);
  const shownPipe = (constants) =>
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.layout, layout] }),
      vertex: {
        module: code,
        entryPoint: 'body',
        buffers: [pair(0, 1), pair(2, 3), one(4, 'float32', 4), one(5, 'float32x2', 8), three(6, 7)],
      },
      fragment: { module: code, entryPoint: 'clothShown', constants, targets: [{ format }] },
      multisample: { count: samples },
      depthStencil: { format: depth, depthWriteEnabled: false, depthCompare: 'equal' },
    });
  const rimPipe = (constants) =>
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.layout, layout, rimLayout] }),
      vertex: { module: code, entryPoint: 'rim', constants: { DRAWN: (mesh.drawn?.offset || 0) / 4, WETS: (mesh.wet?.offset || 0) / 4, TURNS } },
      fragment: { module: code, entryPoint: 'clothShown', constants, targets: [{ format }] },
      multisample: { count: samples },
      depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: 'less' },
    });
  // one program for each kind of part that there is: with a print, with ribs, sewn, of denim
  const kindOf = (p) => (p.isPrinted ? 1 : 0) + (p.high ? 2 : 0) + (p.isSewn ? 4 : 0) + (p.isDenim ? 8 : 0);
  const [pipes, rimPipes, deepPipe, castPipe] = await Promise.all([
    Promise.all(Array.from({ length: 16 }, (_, k) => parts.some((p) => kindOf(p) === k) && shownPipe({ PRINTED: k & 1, RIBBED: (k >> 1) & 1, SEWN: (k >> 2) & 1, DENIM: k >> 3 }))),
    Promise.all([0, 1].map((k) => parts.some((p) => p.rims && +p.isDenim === k) && rimPipe({ DENIM: k, RIM: 1 }))),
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
  const from = [mesh.drawn, null, mesh.wet, null, null].map((given, i) => given || { buffer: [buffers.at, buffers.home, buffers.wet, buffers.ribs, buffers.sewn][i], offset: 0 });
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
        new Float32Array([...colourOf(c.colour), c.rough, c.fuzz, Math.max(c.thread, 1e-5), c.silk, p.high, ...second, ...yarnOf(c), p.sewn[3], ...p.sewn.slice(0, 3), p.sewn[4], p.sewn[5], p.sewn[6], 0, 0]),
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
      pass.setBindGroup(2, rimGroup);
      for (const p of parts) {
        if (!p.rims) continue;
        pass.setPipeline(rimPipes[+p.isDenim]);
        pass.setBindGroup(1, p.group);
        pass.draw(6 * TURNS, p.rims, 0, p.firstRim);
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
