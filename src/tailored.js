// Clothes that were cut from flat pieces, sewn and finished like real ones, moved by a coarse simulation and drawn with photographed fabric.
//
//   const fabric = await createTailored(device, options, { base: { points: home, faces, parts, drawn, wet }, garments, swatch });
//   fabric.move(encoder);              // once for a picture, after the clothes have moved and before anything is drawn
//   fabric.around(middle, 1.1); fabric.prepare(encoder, frame); fabric.draw(pass, frame);
//
// base: the simulated clothes, as createFabric takes them. garments: the fine ones as they lie on the same body at rest, each
//   { part, loose: whether it is a length of cloth with its own pleats, pleated: whether its folds were pressed in, style: { mat, dye, thread, trim, bright, scale, alpha, gloss }, relief: ImageBitmap, size: its width in mm,
//     pieces: [{ mat, atlas, points, normals, uv (mm), faces, hidden(i), always(i): hidden also when something is open, inside(i), over(i): from 0 to 1, how far it is tucked in, and whether it has to lie over what is tucked into it }], small: [{ kind, colour, radius (m), points, ways, normals, hidden, over }] }
// swatch(name): -> { colour, normal, orm: ImageBitmap, w, h: mm, grey, zari, mean }, called once for each fabric.
// keep: [[from, to]] points of the base whose faces are drawn as they are, such as the slider of a zip.
//
// Every fine point holds on to the triangle of the simulated fabric that it lies nearest to, and keeps its place beside it. So a seam, a pocket or a button goes
// wherever the simulated fabric goes, and an open zip opens the fine fabric too.
import { DEPTH, Stage, colourOf, filled, shader } from './stage.js';
import { bindApart } from './bind.js';
import { SHAPES } from './notions.js';
import { isPrint, printTexture } from './prints.js';
import { castCode, moveCode, tailoredCode } from './tailored.wgsl.js';

// how silky, how much fuzz at the edge, what it throws back straight on, and how rough compared with its picture
const LIKE = {
  satin: [1, 0.05, 0.04, 0.85],
  crepe: [0.12, 0.3, 0.03, 1.15],
  velvet: [0, 1, 0.03, 1],
  leather: [0, 0, 0.045, 0.95],
  chiffon: [0.3, 0.2, 0.03, 1],
  lining: [0.8, 0.05, 0.04, 1],
  wool: [0, 0.8, 0.03, 1],
  cable: [0, 0.9, 0.03, 1],
  terry: [0, 0.9, 0.03, 1],
  ponte: [0, 0.3, 0.035, 1],
};
const likeOf = (name) => LIKE[name] || (/silk/.test(name) ? LIKE.crepe : [0, 0.35, 0.035, 1]);
// what somebody chooses in the designer, and the photographed fabric it is made of then
export const SWATCH = {
  cotton: 'poplin',
  linen: 'linen',
  denim: 'denim',
  canvas: 'twill',
  flannel: 'wool',
  jersey: 'jersey',
  rib: 'rib',
  knit: 'cable',
  fleece: 'terry',
  wool: 'wool',
  felt: 'wool',
  silk: 'crepe',
  satin: 'satin',
  velvet: 'velvet',
  leather: 'leather',
  nylon: 'crepe',
  neoprene: 'ponte',
};
const EVEN = new Set(['terry', 'denim', 'leather', 'ponte']); // like the grey ones, of one colour from afar
const PRINTED = { floral: 'poplin', stripe: 'poplin', leaves: 'crepe' };
// what is no fabric: colour, roughness, metal
const PLAIN = { tape: ['#141416', 0.9, 0], leatherbelt: ['#5a3418', 0.48, 0], satinband: ['#8c1d3a', 0.4, 0], cord: ['#e4e2dc', 0.9, 0], horn: ['#2b1d14', 0.4, 0], cotton: ['#141416', 0.9, 0] };
const THREAD = '#caa777',
  LAID = 0.006, // metres that a length of cloth is laid over the rest
  TUCKED = 0.03; // and that a waistband counts as nearer than the top in it
const SHINE = { stitch: [0.65, 0], button: [0.42, 0], horn: [0.42, 0], crystal: [0.05, 0.5] };

const lay = (pairs) => pairs.map(([shaderLocation, format, offset]) => ({ shaderLocation, format, offset }));
const MOVED = { arrayStride: 32, attributes: lay([[0, 'float32x4', 0], [1, 'float32x4', 16]]) };
const PAPER = { arrayStride: 8, attributes: lay([[2, 'float32x2', 0]]) };
const SMALL = { arrayStride: 64, stepMode: 'instance', attributes: lay([[0, 'float32x4', 0], [1, 'float32x4', 16], [2, 'float32x3', 48]]) };
const SHAPE = { arrayStride: 28, attributes: lay([[3, 'float32x3', 0], [4, 'float32x3', 12], [5, 'float32', 24]]) };

// pictures with all their smaller levels
function painter(device) {
  const sampler = device.createSampler({ minFilter: 'linear' }),
    pipes = new Map(),
    code = /* wgsl */ `
@group(0) @binding(0) var source: texture_2d<f32>; @group(0) @binding(1) var smooth_: sampler;
struct O { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn all(@builtin(vertex_index) i: u32) -> O { let p = vec2f(f32((i << 1) & 2), f32(i & 2)); return O(vec4f(p * vec2f(2, -2) + vec2f(-1, 1), 0, 1), p); }
@fragment fn half_(i: O) -> @location(0) vec4f { return textureSampleLevel(source, smooth_, i.uv, 0); }`;
  let module;
  return async (image, format) => {
    module ||= await shader(device, code, 'smaller pictures');
    const size = [image.width, image.height],
      mipLevelCount = 1 + Math.floor(Math.log2(Math.max(...size)));
    const texture = device.createTexture({ size, format, mipLevelCount, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    device.queue.copyExternalImageToTexture({ source: image }, { texture }, size);
    if (!pipes.has(format))
      pipes.set(format, device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'all' }, fragment: { module, entryPoint: 'half_', targets: [{ format }] } }));
    const pipe = pipes.get(format),
      encoder = device.createCommandEncoder();
    for (let k = 1; k < mipLevelCount; k++) {
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: texture.createView({ baseMipLevel: k, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: texture.createView({ baseMipLevel: k - 1, mipLevelCount: 1 }) }, { binding: 1, resource: sampler }] }));
      pass.draw(3);
      pass.end();
    }
    device.queue.submit([encoder.finish()]);
    return texture;
  };
}

// The faces of a part that belong to a garment. Two garments of the same fabric and colour share a part: then it is the pieces that reach as high and as low as it does.
function own({ points, faces }, from, to, [low, high]) {
  const up = new Map(),
    key = (i) => `${Math.round(points[3 * i] * 1e5)},${Math.round(points[3 * i + 1] * 1e5)},${Math.round(points[3 * i + 2] * 1e5)}`,
    names = new Map(),
    name = (i) => names.get(i) ?? names.set(i, key(i)).get(i);
  const top = (a) => {
    while ((up.get(a) ?? a) !== a) a = up.get(a);
    return a;
  };
  for (let f = 3 * from; f < 3 * to; f += 3) {
    const a = top(name(faces[f]));
    for (const b of [top(name(faces[f + 1])), top(name(faces[f + 2]))]) if (b !== a) up.set(b, a);
  }
  const all = new Map();
  for (let f = from; f < to; f++) {
    const a = top(name(faces[3 * f]));
    if (!all.has(a)) all.set(a, { faces: [], low: 9, high: -9 });
    const p = all.get(a);
    p.faces.push(f);
    for (let k = 0; k < 3; k++) {
      const y = points[3 * faces[3 * f + k] + 1];
      p.low = Math.min(p.low, y);
      p.high = Math.max(p.high, y);
    }
  }
  const fits = (p) => (Math.min(p.high, high) - Math.max(p.low, low)) / (Math.max(p.high, high) - Math.min(p.low, low)),
    pieces = [...all.values()],
    best = Math.max(...pieces.map(fits));
  return pieces.filter((p) => pieces.length < 2 || fits(p) > 0.6 * best || (p.low > low - 0.03 && p.high < high + 0.03)).flatMap((p) => p.faces);
}

const joined = (lists) => {
  const out = new Float32Array(lists.reduce((n, l) => n + l.length, 0));
  lists.reduce((at, l) => (out.set(l, at), at + l.length), 0);
  return out;
};

export async function createTailored(device, options, { base, garments, swatch, keep = [] }) {
  const { format, depth = 'depth24plus', samples = 4 } = options,
    U = GPUBufferUsage,
    { VERTEX: V, FRAGMENT: F, COMPUTE: C } = GPUShaderStage,
    stage = new Stage(device, options),
    paint = painter(device),
    made = []; // everything to take away again
  const keeps = (thing) => (made.push(thing), thing);
  const home = Float32Array.from(base.points),
    baseFaces = Uint32Array.from(base.faces),
    n = home.length / 3;

  // ---- where everything holds on, in one list: first the points of all garments, then two entries for everything small
  const held = [], // pieces of it, as Float32Array
    draws = [];
  let many = 0;
  const hold = (floats) => {
    const from = many;
    held.push(floats);
    many += floats.length / 16;
    return from;
  };
  const papers = [],
    indices = [];
  let paperAt = 0,
    indexAt = 0;
  const addFaces = (list) => {
    const from = indexAt;
    indices.push(list);
    indexAt += list.length;
    return { from, count: list.length };
  };
  const simulated = { points: home, faces: baseFaces };
  const bare = ({ points, normals, faces, ways }) => ({ points, normals, faces, ways });
  const bound = await Promise.all(garments.map(async (g) => {
    const [, , from, to] = base.parts[g.part];
    let [low, high] = [9, -9];
    for (const p of g.pieces) if (g.loose || p.mat === 'cloth') for (let i = 1; i < p.points.length; i += 3) [low, high] = [Math.min(low, p.points[i]), Math.max(high, p.points[i])];
    // all of the fabric itself at once, so that a border stays sewn to the rest
    const sheets = g.pieces.filter((p, i) => g.loose || (['cloth', 'trim'].includes(p.mat) && g.pieces.findIndex((q) => q.mat === p.mat) === i)), // what follows in the same fabric is sewn on: pockets, collars
      rest = g.pieces.filter((p) => !sheets.includes(p)),
      whole = { points: joined(sheets.map((p) => p.points)), normals: joined(sheets.map((p) => p.normals)), faces: [] };
    let firstOf = 0;
    const firsts = new Map();
    for (const p of sheets) {
      firsts.set(p, firstOf);
      for (const i of p.faces) whole.faces.push(i + firstOf);
      firstOf += p.points.length / 3;
    }
    const [{ holds }, ...others] = await bindApart(simulated, own(simulated, from, to, [low, high]), [[{ ...whole, faces: Uint32Array.from(whole.faces) }, g.loose ? 'loose' : g.pleated ? 'pleated' : 'sheet'], ...[...rest, ...g.small].map((p) => [bare(p)])]);
    return { sheets, rest, firsts, wholeHeld: holds, others: new Map([...rest, ...g.small].map((p, i) => [p, others[i]])) };
  }));
  // Whether two triangles of the simulated fabric, given by their points, lie on different sides of an opening: then nothing is drawn from one to the other once it
  // is open. Only looked at beside an open edge, where the way round is longer than two triangles
  const beside = new Map(),
    rim = new Uint8Array(n);
  {
    const edges = new Map();
    for (let f = 0; f < baseFaces.length; f += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [baseFaces[f + k], baseFaces[f + ((k + 1) % 3)]];
        for (const [p, q] of [[a, b], [b, a]]) (beside.get(p) || beside.set(p, new Set([p])).get(p)).add(q);
        const key = Math.min(a, b) * n + Math.max(a, b);
        edges.set(key, (edges.get(key) || 0) + 1);
      }
    for (const [key, many] of edges) if (many === 1) rim[Math.floor(key / n)] = rim[key % n] = 1;
  }
  const apart = (a, b) => {
    if (!a.some((i) => rim[i]) && !b.some((i) => rim[i])) return false;
    for (const i of a) for (const j of beside.get(i)) for (const k of b) if (j === k || beside.get(j).has(k)) return false;
    return true;
  };
  garments.forEach((g, number) => {
    const { sheets, rest, firsts, wholeHeld, others } = bound[number];
    if (g.loose)
      for (let i = 0; i < wholeHeld.length; i += 16) {
        wholeHeld[i + 6] += LAID; // it lies on folds that the simulated fabric knows nothing of
        wholeHeld[i + 12] = 2 * LAID;
      }
    for (const p of [...sheets, ...rest]) {
      const rows = firsts.has(p) ? wholeHeld.slice(16 * firsts.get(p), 16 * (firsts.get(p) + p.points.length / 3)) : others.get(p).holds;
      if (p.inside) for (let i = 0; i < rows.length / 16; i++) rows[16 * i + 6] -= 0.2 * TUCKED * p.inside(i);
      if (p.over) for (let i = 0; i < rows.length / 16; i++) rows[16 * i + 12] += TUCKED * p.over(i);
      const first = hold(rows);
      papers.push(p.uv);
      paperAt += p.uv.length / 2;
      const shown = (is) => Uint32Array.from(p.faces.filter((_, k) => { const f = k - (k % 3); return !is(p.faces[f], p.faces[f + 1], p.faces[f + 2]); })),
        gone = (i) => p.hidden?.(i),
        stays = (i) => gone(i) && p.always?.(i),
        ids = new Uint32Array(rows.buffer, rows.byteOffset, rows.length),
        torn = (...abc) => abc.some((i, k) => apart(ids.subarray(16 * i, 16 * i + 3), ids.subarray(16 * abc[(k + 1) % 3], 16 * abc[(k + 1) % 3] + 3)));
      const seen = shown((a, b, c) => gone(a) && gone(b) && gone(c)),
        open = shown((a, b, c) => (stays(a) && stays(b) && stays(c)) || torn(a, b, c));
      draws.push({ garment: number, mat: p.mat, atlas: p.atlas, first, seen: addFaces(seen), all: addFaces(open) });
    }
  });
  for (const [low, high] of keep) {
    const at = baseFaces.findIndex((v) => v >= low && v < high);
    if (at < 0) continue;
    let end = at - (at % 3);
    while (end < baseFaces.length && baseFaces[end] >= low && baseFaces[end] < high) end += 3;
    const faces = baseFaces.subarray(at - (at % 3), end),
      [kind, colour] = base.parts.find(([, , from, to]) => at >= 3 * from && at < 3 * to),
      to_ = new Map(),
      list = Uint32Array.from(faces, (i) => to_.get(i) ?? to_.set(i, to_.size).get(i)),
      rows = new Float32Array(16 * to_.size),
      ids = new Uint32Array(rows.buffer);
    for (const [i, k] of to_) {
      ids.set([i, i, i], 16 * k);
      rows[16 * k + 3] = 1;
      rows[16 * k + 10] = 1;
    }
    const first = hold(rows);
    papers.push(new Float32Array(2 * to_.size));
    paperAt += to_.size;
    draws.push({ garment: -1, mat: kind, colour, first, seen: addFaces(list), all: null });
  }
  const points = many;
  for (const [number, g] of garments.entries()) {
    for (const s of g.small) {
      const { holds: at, ways } = bound[number].others.get(s);
      // those that another garment hides come last
      const last = (i) => (s.hidden?.(i) ? (s.always?.(i) ? 2 : 1) : 0);
      const order = Array.from({ length: s.points.length / 3 }, (_, i) => i).sort((a, b) => last(a) - last(b)),
        rows = new Float32Array(32 * order.length);
      order.forEach((i, k) => {
        rows.set(at.subarray(16 * i, 16 * i + 16), 32 * k);
        if (s.over) rows[32 * k + 12] = TUCKED * s.over(i);
        rows.set(ways.subarray(16 * i, 16 * i + 16), 32 * k + 16);
      });
      const first = hold(rows);
      draws.push({ garment: number, small: s.kind, colour: s.colour, radius: s.radius, first, count: order.filter((i) => last(i) < 2).length, shown: order.filter((i) => !last(i)).length });
    }
  }
  const binds = new Float32Array(16 * many);
  let at = 0;
  for (const rows of held) {
    binds.set(rows, at);
    at += rows.length;
  }
  const paper = new Float32Array(2 * paperAt),
    index = new Uint32Array(indexAt);
  at = 0;
  for (const p of papers) (paper.set(p, at), (at += p.length));
  at = 0;
  for (const p of indices) (index.set(p, at), (at += p.length));

  const buffers = {
    binds: keeps(filled(device, binds, U.STORAGE)),
    moved: keeps(device.createBuffer({ size: 32 * many, usage: U.STORAGE | U.VERTEX | U.COPY_SRC })),
    paper: keeps(filled(device, paper, U.VERTEX)),
    index: keeps(filled(device, index, U.INDEX)),
    drawn: base.drawn?.buffer || keeps(filled(device, new Float32Array(6 * n), U.STORAGE)),
    wet: base.wet?.buffer || keeps(filled(device, new Float32Array(n), U.STORAGE)),
  };

  // ---- what it looks like
  const white = keeps(device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST })),
    flat = keeps(device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }));
  device.queue.writeTexture({ texture: white }, new Uint8Array([255, 255, 255, 255]), {}, [1, 1]);
  device.queue.writeTexture({ texture: flat }, new Uint8Array([128, 128, 255, 255]), {}, [1, 1]);
  const swatches = new Map(),
    swatchOf = (name) =>
      swatches.get(name) ||
      swatches
        .set(
          name,
          swatch(name).then(async (s) => ({
            ...s,
            pictures: (await Promise.all([paint(s.colour, 'rgba8unorm-srgb'), paint(s.normal, 'rgba8unorm'), paint(s.orm, 'rgba8unorm')])).map(keeps),
          })),
        )
        .get(name);
  const reliefs = await Promise.all(garments.map(async (g) => (g.relief ? keeps(await paint(g.relief, 'rgba8unorm')) : null)));
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: F | V, buffer: {} },
      ...[1, 2, 3, 4, 5].map((binding) => ({ binding, visibility: F, texture: {} })),
      { binding: 6, visibility: F, sampler: {} },
    ],
  });
  const sampler = device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 });
  const prints = new Map(),
    printCalled = (name) => prints.get(name) || prints.set(name, keeps(printTexture(device, name))).get(name);

  // which fabric, colour and print a piece has: as it was made, or what somebody chose since
  async function looksLike(d) {
    const g = garments[d.garment],
      chosen = g?.chosen;
    if (d.small) {
      const [rough, metal] = SHINE[d.small] || [0.3, 1],
        colour = d.colour === 'thread' ? g.style.thread || g.style.dye || '#888888' : d.colour === 'beltthread' ? THREAD : d.colour;
      return { colour: colourOf(colour), rough, metal, like: [0, 0, 0.045, 1] };
    }
    if (d.garment < 0) {
      const [, rough, metal] = d.mat === 'metal' ? [0, 0.28, 1] : PLAIN[d.mat] || PLAIN.cotton;
      return { colour: colourOf(d.colour), rough, metal, like: [0, 0, 0.045, 1] };
    }
    if (d.mat.startsWith('metal:')) return { colour: colourOf(d.mat.slice(6)), rough: 0.28, metal: 1, like: [0, 0, 0.045, 1] };
    if (PLAIN[d.mat]) return { colour: colourOf(PLAIN[d.mat][0]), rough: PLAIN[d.mat][1], metal: 0, like: [d.mat === 'satinband' ? 0.6 : 0, 0.1, 0.04, 1] };
    const { style } = g;
    let [name, dye, scale = 1, bright = 1] = d.mat === 'trim' ? [style.trim[1], style.trim[2], style.trim[3] || 1] : d.mat.startsWith('fab:') ? [d.mat.slice(4), '#ffffff'] : [style.mat, style.dye, style.scale || 1, style.bright || 1];
    const mine = d.mat === 'cloth' && chosen;
    if (mine && PRINTED[name]) [name, scale] = [PRINTED[name], 1]; // its print is in the photograph: another colour is printed anew
    if (mine?.fabric) [name, scale, bright] = [SWATCH[mine.fabric] || 'poplin', 1, 1];
    const s = await swatchOf(name);
    let colour = colourOf(dye || '#ffffff').map((c) => c * bright * (s.grey ? 1 / 0.72 : 1));
    if (mine?.colour) colour = colourOf(mine.colour).map((c, a) => (s.grey ? c / 0.72 : Math.min(c / Math.max(s.mean[a], 0.01), 6)));
    const print = mine && isPrint(mine.pattern) ? { name: mine.pattern, colour: colourOf(mine.colour2).map((c, a) => c / (s.grey ? 0.72 : Math.max(s.mean[a], 0.01))), size: mine.size * 10 } : null;
    return { colour, rough: 1, metal: s.zari ? 1 : 0, like: likeOf(name), name, s, scale, print, alpha: d.mat === 'cloth' ? style.alpha || 1 : 1 };
  }
  async function dress(d) {
    const l = await looksLike(d),
      relief = d.atlas && reliefs[d.garment],
      tile = l.s ? [1 / (l.s.w * l.scale), -1 / (l.s.h * l.scale)] : [0, 0];
    d.alpha = l.alpha || 1;
    d.kind = d.small ? 'small' : l.s ? 'cloth' : 'plain';
    d.uniform ||= keeps(device.createBuffer({ size: 96, usage: U.UNIFORM | U.COPY_DST }));
    device.queue.writeBuffer(
      d.uniform,
      0,
      new Float32Array([
        ...l.colour, l.rough * l.like[3],
        l.like[0], l.like[1], l.like[2], l.metal,
        ...tile, relief ? 1 / garments[d.garment].size : 0, d.alpha,
        ...(l.print ? [...l.print.colour, 1 / l.print.size] : [0, 0, 0, 0]),
        d.radius || 0, d.small === 'stitch' ? 1 : 0, 0, 0,
        (l.s?.grey || EVEN.has(l.name)) && !l.print ? 1 : 0, ...(l.s?.mean || [1, 1, 1]),
      ]),
    );
    const [c, normal, orm] = l.s?.pictures || [white, flat, white];
    d.group = device.createBindGroup({
      layout,
      entries: [
        { binding: 0, resource: { buffer: d.uniform } },
        ...[c, normal, orm, relief || white, l.print ? printCalled(l.print.name) : white].map((t, i) => ({ binding: i + 1, resource: t.createView() })),
        { binding: 6, resource: sampler },
      ],
    });
  }
  await Promise.all(draws.map(dress));

  // ---- the programs
  const [moveModule, code, castModule] = await Promise.all([shader(device, moveCode, 'tailored: moving'), shader(device, tailoredCode, 'tailored'), shader(device, castCode, 'tailored: shadow')]);
  const body = [MOVED, PAPER],
    bits = [SMALL, SHAPE],
    shown = (entryPoint, buffers, constants, blend) =>
      device.createRenderPipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: [stage.layout, layout] }),
        vertex: { module: code, entryPoint, buffers },
        fragment: {
          module: code,
          entryPoint: 'clothShown',
          constants,
          targets: [{ format, ...(blend && { blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }) }],
        },
        multisample: { count: samples },
        depthStencil: { format: depth, depthWriteEnabled: entryPoint === 'small' || Boolean(blend), depthCompare: entryPoint === 'small' || blend ? 'less' : 'equal' },
      }),
    casting = (entryPoint, buffers, groups) =>
      device.createRenderPipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: groups }),
        vertex: { module: castModule, entryPoint, buffers },
        depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2 },
      });
  const [movePipe, clothPipe, plainPipe, thinPipe, smallPipe, deepPipe, castPipe, castSmall] = await Promise.all([
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: moveModule, entryPoint: 'follow', constants: { DRAWN: (base.drawn?.offset || 0) / 4, WETS: (base.wet?.offset || 0) / 4, MANY: many } },
    }),
    shown('body', body, { PLAIN: 0 }),
    shown('body', body, { PLAIN: 1 }),
    shown('body', body, { PLAIN: 0 }, true),
    shown('small', bits, { PLAIN: 1 }),
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.layout] }),
      vertex: { module: code, entryPoint: 'bodyLies', buffers: [MOVED] },
      fragment: { module: code, entryPoint: 'lies', targets: [{ format, writeMask: 0 }] },
      multisample: { count: samples },
      depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: 'less' },
    }),
    casting('shadowed', [MOVED], [stage.castLayout]),
    casting('shadowedSmall', bits, [stage.castLayout, layout]),
  ]);
  const moveGroup = device.createBindGroup({
    layout: movePipe.getBindGroupLayout(0),
    entries: [buffers.binds, buffers.drawn, buffers.wet, buffers.moved].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  const shapes = new Map();
  for (const d of draws) {
    if (!d.small || shapes.has(d.small)) continue;
    const { vertices, faces } = (SHAPES[d.small] || SHAPES.button)();
    shapes.set(d.small, { vertices: keeps(filled(device, Float32Array.from(vertices), U.VERTEX)), faces: keeps(filled(device, Uint32Array.from(faces), U.INDEX)), count: faces.length });
  }

  let middle = [0, 1, 0],
    size = 1.1,
    open = false; // whether something is undone: then what lay hidden under another garment may be in sight
  const sheets = draws.filter((d) => !d.small),
    bitsOf = draws.filter((d) => d.small),
    facesOf = (d) => (open && d.all) || d.seen;
  const sheet = (pass, d, paper = true) => {
    pass.setVertexBuffer(0, buffers.moved, 32 * d.first);
    if (paper) pass.setVertexBuffer(1, buffers.paper, 8 * d.first);
    const { from, count } = facesOf(d);
    if (count) pass.drawIndexed(count, 1, from);
  };
  const pinned = (pass, d) => {
    const s = shapes.get(d.small),
      much = open ? d.count : d.shown;
    if (!much) return;
    pass.setVertexBuffer(0, buffers.moved, 32 * d.first);
    pass.setVertexBuffer(1, s.vertices);
    pass.setIndexBuffer(s.faces, 'uint32');
    pass.drawIndexed(s.count, much);
  };
  const cloth = {
    tailored: true,
    points,
    moved: buffers.moved, // 8 numbers a point: where it is, how wet, its normal
    draws,
    move(encoder) {
      const pass = encoder.beginComputePass({ label: 'tailored clothes' });
      pass.setPipeline(movePipe);
      pass.setBindGroup(0, moveGroup);
      pass.dispatchWorkgroups(Math.ceil(many / 64));
      pass.end();
    },
    around(centre, radius) {
      middle = [...centre];
      size = radius;
    },
    opened(yes) {
      open = Boolean(yes);
    },
    // number of a garment; chosen: { fabric, colour, pattern, colour2, size }, or null: as it was made
    async look(number, chosen) {
      garments[number].chosen = chosen;
      await Promise.all(draws.filter((d) => d.garment === number && d.mat === 'cloth').map(dress));
    },
    prepare(encoder, frame) {
      stage.prepare(encoder, frame, middle, size, cloth.cast);
    },
    cast(pass, matrix) {
      pass.setPipeline(castPipe);
      stage.castFrom(pass, matrix);
      pass.setIndexBuffer(buffers.index, 'uint32');
      for (const d of sheets) if (d.alpha > 0.7) sheet(pass, d, false);
      pass.setPipeline(castSmall);
      for (const d of bitsOf) {
        if (d.small === 'stitch') continue;
        pass.setBindGroup(1, d.group);
        pinned(pass, d);
      }
    },
    draw(pass) {
      pass.setBindGroup(0, stage.group);
      pass.setIndexBuffer(buffers.index, 'uint32');
      pass.setPipeline(deepPipe);
      for (const d of sheets) if (d.alpha === 1) sheet(pass, d, false);
      for (const [kind, pipe] of [['cloth', clothPipe], ['plain', plainPipe]]) {
        pass.setPipeline(pipe);
        for (const d of sheets) {
          if (d.kind !== kind || d.alpha < 1) continue;
          pass.setBindGroup(1, d.group);
          sheet(pass, d);
        }
      }
      pass.setPipeline(smallPipe);
      for (const d of bitsOf) {
        pass.setBindGroup(1, d.group);
        pinned(pass, d);
      }
      pass.setIndexBuffer(buffers.index, 'uint32');
      pass.setPipeline(thinPipe);
      for (const d of sheets) {
        if (d.alpha === 1) continue;
        pass.setBindGroup(1, d.group);
        sheet(pass, d);
      }
    },
    destroy() {
      stage.destroy();
      for (const thing of made) thing.destroy();
    },
  };
  return cloth;
}
