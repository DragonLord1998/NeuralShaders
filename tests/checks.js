// The checks that need a graphics card. Every picture is measured in linear light, before it is made ready for the screen.
import * as kit from '../src/index.js';
import { ball, ear, finger } from '../demo/shapes.js';
import { wig } from './wig.js';
import { face } from './face.js';

const SIZE = 384;
let device;

// ---- helpers ----
async function compute(code, input, outputs, entries = []) {
  const module = device.createShaderModule({ code });
  const bad = (await module.getCompilationInfo()).messages.find((m) => m.type === 'error');
  if (bad) throw Error(`line ${bad.lineNum}: ${bad.message}`);
  const pipe = await device.createComputePipelineAsync({ layout: 'auto', compute: { module } });
  const U = GPUBufferUsage,
    from = device.createBuffer({ size: input.byteLength, usage: U.STORAGE | U.COPY_DST }),
    to = device.createBuffer({ size: outputs * 4, usage: U.STORAGE | U.COPY_SRC }),
    read = device.createBuffer({ size: outputs * 4, usage: U.MAP_READ | U.COPY_DST });
  device.queue.writeBuffer(from, 0, input);
  const all = [{ binding: 0, resource: { buffer: from } }, { binding: 1, resource: { buffer: to } }, ...entries];
  const e = device.createCommandEncoder(),
    p = e.beginComputePass();
  p.setPipeline(pipe);
  p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: all }));
  p.dispatchWorkgroups(input.length / 4);
  p.end();
  e.copyBufferToBuffer(to, 0, read, 0, outputs * 4);
  device.queue.submit([e.finish()]);
  await read.mapAsync(GPUMapMode.READ);
  return new Float32Array(read.getMappedRange().slice(0));
}
const COMPUTE = /* wgsl */ `
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> made: array<vec4f>;
`;

const half = (h) => {
  const e = (h >> 10) & 31,
    f = h & 1023,
    v = e === 0 ? f * 2 ** -24 : e === 31 ? (f ? NaN : Infinity) : (1 + f / 1024) * 2 ** (e - 15);
  return h & 0x8000 ? -v : v;
};
const LIGHT = {
  to: [0.5, 0.55, 0.67],
  colour: [1, 1, 1],
  around: [0.2, 0.2, 0.2],
  fill: { to: [1, 0, 0], colour: [0, 0, 0] },
  back: { to: [0, 0, -1], colour: [0, 0, 0] },
};
const OPTIONS = { format: 'rgba16float', depth: 'depth24plus', samples: 4, shadow: 1024, groom: false, flaws: false, lashes: 'even' }; // strands as they were made, so that they can be compared
// looks along -z at the origin from `far` metres; the picture is `high` metres high there
function frameOf({ far = 1, high = 0.1, light = {}, time = 1, casters, size = SIZE } = {}) {
  const t = high / 2 / far,
    near = far * 0.2,
    end = far * 4,
    a = end / (near - end);
  const view = new Float32Array([1 / t, 0, 0, 0, 0, 1 / t, 0, 0, 0, 0, a, -1, 0, 0, a * -far + (near * end) / (near - end), far]);
  return { view, eye: [0, 0, far], time, dt: 0.016, width: size, height: size, light: { ...LIGHT, ...light }, casters };
}
async function picture(parts, frame, { format = 'rgba16float', depthFormat = 'depth24plus', size = SIZE, count } = {}) {
  const T = GPUTextureUsage,
    texture = (f, sampleCount, usage) => device.createTexture({ size: [size, size], format: f, sampleCount, usage });
  const many = texture(format, 4, T.RENDER_ATTACHMENT),
    depth = texture(depthFormat, 4, T.RENDER_ATTACHMENT),
    one = texture(format, 1, T.RENDER_ATTACHMENT | T.COPY_SRC);
  const e = device.createCommandEncoder();
  for (const p of parts) p.prepare(e, frame);
  const pass = e.beginRenderPass({
    colorAttachments: [{ view: many.createView(), resolveTarget: one.createView(), loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 0] }],
    depthStencilAttachment: { view: depth.createView(), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 },
    occlusionQuerySet: count?.queries,
  });
  for (const p of parts) p.draw(count ? count.of(pass) : pass, frame);
  pass.end();
  const wide = Math.ceil((size * 8) / 256) * 256,
    read = device.createBuffer({ size: wide * size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  e.copyTextureToBuffer({ texture: one }, { buffer: read, bytesPerRow: wide }, [size, size]);
  device.queue.submit([e.finish()]);
  await read.mapAsync(GPUMapMode.READ);
  const raw = new Uint16Array(read.getMappedRange()),
    out = new Float32Array(4 * size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < 4 * size; x++) out[4 * size * y + x] = half(raw[(wide / 2) * y + x]);
  [many, depth, one, read].forEach((r) => r.destroy());
  return out;
}
// Counts what every draw wins, in samples, four to a pixel: apart for those that only settle the depth and those that work out colour.
class Counted {
  queries = device.createQuerySet({ type: 'occlusion', count: 32 });
  kinds = [];
  of(pass) {
    let kind;
    const draws =
      (name) =>
      (...given) => {
        pass.beginOcclusionQuery(this.kinds.length);
        this.kinds.push(kind);
        pass[name](...given);
        pass.endOcclusionQuery();
      };
    const own = {
      setPipeline: (p) => ((kind = p.label === 'depth' ? 'depth' : 'colour'), pass.setPipeline(p)),
      draw: draws('draw'),
      drawIndexed: draws('drawIndexed'),
    };
    return new Proxy(pass, { get: (_, name) => own[name] || (typeof pass[name] === 'function' ? pass[name].bind(pass) : pass[name]) });
  }
  async won() {
    const U = GPUBufferUsage,
      buffer = device.createBuffer({ size: 256, usage: U.QUERY_RESOLVE | U.COPY_SRC }),
      read = device.createBuffer({ size: 256, usage: U.MAP_READ | U.COPY_DST }),
      e = device.createCommandEncoder(),
      sum = { depth: 0, colour: 0 };
    e.resolveQuerySet(this.queries, 0, this.kinds.length, buffer, 0);
    e.copyBufferToBuffer(buffer, 0, read, 0, 256);
    device.queue.submit([e.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const all = new BigUint64Array(read.getMappedRange());
    this.kinds.forEach((kind, i) => (sum[kind] += Number(all[i])));
    [this.queries, buffer, read].forEach((r) => r.destroy());
    return sum;
  }
}
// mean colour, brightest pixel, how much the light varies (spread: over all, fine: from place to place),
// typical: the colour of the middle half by brightness, without glints; over the pixels that something covers and `where` allows
function measured(pixels, where = () => true, size = SIZE) {
  const sum = [0, 0, 0];
  let n = 0,
    most = 0,
    squares = 0,
    bumps = 0,
    all = [],
    wrong = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = 4 * (y * size + x);
      if (pixels[o + 3] < 0.99 || !where((2 * x) / size - 1, 1 - (2 * y) / size)) continue;
      const c = [pixels[o], pixels[o + 1], pixels[o + 2]],
        l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      if (!c.every((v) => Number.isFinite(v) && v >= 0)) wrong++;
      c.forEach((v, k) => (sum[k] += v));
      most = Math.max(most, l);
      squares += l * l;
      all.push([l, ...c]);
      n++;
      // against the four places 8 pixels away: what small bumps do, without the slow change over a round body
      const near = [-8, 8, -8 * size, 8 * size].map((d) => 4 * (y * size + x + d));
      if (!near.every((p) => pixels[p + 3] > 0.99)) continue;
      const g = (p) => 0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2];
      bumps += (l - near.reduce((a, p) => a + g(p) / 4, 0)) ** 2;
    }
  all.sort((a, b) => a[0] - b[0]);
  const middle = all.slice(all.length >> 2, (3 * all.length) >> 2);
  const mean = sum.map((v) => v / Math.max(n, 1)),
    light = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
  return {
    mean,
    light,
    most,
    spread: Math.sqrt(Math.max(0, squares / Math.max(n, 1) - light * light)) / light,
    fine: Math.sqrt(bumps / Math.max(n, 1)) / light,
    redness: mean[0] / mean[1],
    typical: [1, 2, 3].map((k) => middle.reduce((a, c) => a + c[k], 0) / Math.max(middle.length, 1)),
    n,
    wrong,
  };
}

async function readBack(buffer) {
  const read = device.createBuffer({ size: buffer.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
    e = device.createCommandEncoder();
  e.copyBufferToBuffer(buffer, 0, read, 0, buffer.size);
  device.queue.submit([e.finish()]);
  await read.mapAsync(GPUMapMode.READ);
  const out = new Float32Array(read.getMappedRange().slice(0));
  read.destroy();
  return out;
}
const IDLE = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0);
const about = (angle, axis = 'y') => {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return Float32Array.from(axis === 'y' ? [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0] : [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]);
};

// ---- the checks ----
export async function run(print) {
  const lines = [];
  let ok = true;
  const say = (text) => (lines.push(text), print(text));
  const check = (good, text) => {
    ok &&= !!good;
    say(`${good ? 'ok  ' : 'FAIL'} ${text}`);
  };
  const card = await navigator.gpu?.requestAdapter();
  if (!card) throw Error('this browser has no WebGPU');
  const timing = card.features.has('timestamp-query');
  device = await card.requestDevice({ requiredFeatures: timing ? ['timestamp-query'] : [] });
  const faults = [];
  device.addEventListener('uncapturederror', (e) => faults.push(e.error.message));
  say(`     on ${card.info.vendor} ${card.info.architecture} ${card.info.description}`);
  const wanted = await (await fetch('./expected.json')).json();
  const f = (v, d = 3) => v.toFixed(d);

  // 1. each piece of shader code compiles with nothing but what its first lines name
  const { common, skinColour, lightSpread, moisture, skin, eye, hair, ribbons, hairMoves, fabric, room, roomBindings } = kit;
  const plain = 'fn aroundSoft(n: vec3f) -> vec3f { return vec3f(1); }\nfn aroundMirror(r: vec3f, rough: f32) -> vec3f { return vec3f(1); }\n',
    grain = '@group(0) @binding(2) var grain: texture_2d<f32>;\n@group(0) @binding(3) var grainSampler: sampler;\n',
    forHair =
      '@group(0) @binding(4) var<uniform> hairInfo: Strands;\n@group(0) @binding(5) var<storage, read> strands: array<vec4f>;\n@group(0) @binding(6) var<storage, read> lead: array<u32>;\n';
  const alone = {
    common,
    skin_colour: skinColour,
    light_spread: lightSpread,
    moisture: common + moisture,
    skin: common + skinColour + lightSpread + moisture + plain + grain + skin,
    eye: common + plain + eye,
    hair: common + plain + hair,
    ribbons: common + forHair + ribbons,
    hair_moves: hairMoves(16),
    fabric: common + plain + fabric,
    room: common + room + roomBindings,
  };
  const failed = [];
  for (const [name, code] of Object.entries(alone)) {
    const { messages } = await device.createShaderModule({ code }).getCompilationInfo();
    const bad = messages.find((m) => m.type === 'error');
    if (bad) failed.push(`${name} line ${bad.lineNum}: ${bad.message}`);
  }
  check(!failed.length, `all ${Object.keys(alone).length} pieces of shader code compile on their own ${failed.join('; ')}`);

  // 2. network and colour on the card are what they are in Python
  const spreadGot = await compute(
    `${COMPUTE}${lightSpread}@compute @workgroup_size(1) fn go(@builtin(global_invocation_id) i: vec3u) { let g = given[i.x]; made[i.x] = vec4f(spreadLearned(g.x, g.y, g.z, g.w), 1); }`,
    Float32Array.from(wanted.spread.flatMap((r) => [r[0], r[1] * 1000, r[2] / 1000, r[3]])),
    4 * wanted.spread.length,
  );
  const worst = Math.max(...wanted.spread.map((r, i) => Math.max(...[0, 1, 2].map((k) => Math.abs(r[4 + k] - spreadGot[4 * i + k])))));
  check(worst < 0.002, `the network on the card gives what it gives in Python: ${wanted.spread.length} samples, off by ${f(worst, 5)} at most`);
  // the table of it that a character reads, at places between those that are in it
  const table = await kit.spreadTable(device),
    any = Float32Array.from({ length: 4 * 6000 }, (_, k) => {
      const v = (Math.imul(k + 1, 2654435761) >>> 0) / 4294967296;
      return [2 * v - 1, 700 * v * v, 0.0006 + 0.02 * v * v, 2 * v - 1][k % 4];
    }),
    off = await compute(
      `${COMPUTE}@group(0) @binding(2) var spreadTable: texture_3d<f32>; @group(0) @binding(3) var grainSampler: sampler;
        ${kit.lightSpreadLooked}@compute @workgroup_size(1) fn go(@builtin(global_invocation_id) i: vec3u) { let g = given[i.x]; made[i.x] = vec4f(abs(spreadLearned(g.x, g.y, g.z, g.w) - spreadNetwork(g.x, g.y, g.z, g.w)), 0); }`,
      any,
      any.length,
      [
        { binding: 2, resource: table.createView() },
        { binding: 3, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
      ],
    );
  table.destroy();
  check(
    Math.max(...off) < 0.015,
    `and a table of it at any place between: off by ${f(Math.max(...off), 5)} at most, ${f(off.reduce((sum, v) => sum + v, 0) / off.length / 0.75, 5)} as a rule`,
  );
  const colourGot = await compute(
    `${COMPUTE}${skinColour}@compute @workgroup_size(1) fn go(@builtin(global_invocation_id) i: vec3u) { made[i.x] = vec4f(skinColour(given[i.x].x, given[i.x].y), 1); }`,
    Float32Array.from(wanted.colour.flatMap((r) => [r[0], r[1], 0, 0])),
    4 * wanted.colour.length,
  );
  const offBy = Math.max(
    ...wanted.colour.map((r, i) => Math.max(...[0, 1, 2].map((k) => Math.abs(r[2 + k] ** (1 / 2.2) - colourGot[4 * i + k] ** (1 / 2.2))))),
  );
  check(offBy < 0.012, `the colour of skin is that of the light walk: off by ${f(255 * offBy, 1)} of 255 at most`);

  // 3. never more light out than in: one lamp, all directions out; and light from everywhere
  const tile = kit.skinTileTexture(device),
    textures = [
      { binding: 2, resource: tile.createView() },
      { binding: 3, resource: device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear' }) },
    ];
  // prettier-ignore
  const coats = [[0, 0, 0], [1, 0, 0], [0.4, 0.6, 0], [0.4, 0, 1]], // oil, sweat, wet
    states = [0.08, 0.3, 0.7, 1].flatMap((angle) => coats.map((c) => [angle, ...c]));
  // Shine can be far narrower than any even net of directions, so three quarters of the directions are drawn from shines of three widths.
  const summed = (shaded) => /* wgsl */ `
    const WIDE = vec3f(0.01, 0.06, 0.3); const MANY = 1500;
    fn sent(g: vec4f, tint: f32) -> vec2f {
      let l = Light(vec3f(sqrt(1 - g.x * g.x), 0, g.x), vec3f(1), 1); var sum = 0.0; var most = 0.0;
      for (var way = 0; way < 4; way++) { for (var k = 0; k < MANY; k++) {
        let u = (f32(k) + 0.5) / f32(MANY); let t = 6.2831853 * fract(f32(k) * 0.61803399); var v = vec3f(sqrt(1 - u * u) * vec2f(cos(t), sin(t)), u);
        if (way < 3) {
          let a = WIDE[way]; let c = sqrt((1 - u) / (1 + (a * a - 1) * u)); let h = vec3f(sqrt(max(1 - c * c, 0)) * vec2f(cos(t), sin(t)), c); v = 2 * dot(l.to, h) * h - l.to;
          if (v.z <= 0 || dot(l.to, h) <= 0) { continue; }
        }
        let h = normalize(v + l.to); let d = h.z * h.z * (WIDE * WIDE - 1) + 1;
        let chances = 1 / (2 * PI) + dot(WIDE * WIDE / (PI * d * d), vec3f(1)) * h.z / (4 * dot(h, v));   // how thickly the four ways together cover v
        ${shaded}
        sum += lit * v.z / PI / chances / f32(MANY); most = max(most, soft);
      } }
      return vec2f(sum / g.x, most);
    }
    @compute @workgroup_size(1) fn go(@builtin(global_invocation_id) i: vec3u) { made[i.x] = vec4f(sent(given[i.x], 1), sent(given[i.x], 100)); }`;
  const energy = await compute(
    `${COMPUTE}${alone.skin}${summed(`var s = skinAt(vec3f(0), vec3f(0, 0, 1), v, vec3f(0.013, 0.021, 0.034), vec3f(0, 0, 1));
        s.melanin = 0; s.blood = -1; s.oil = g.y; s.sweat = g.z; s.wet = g.w; s.tint = vec3f(tint);
        let r = skinReady(s); let lit = skinLit(r, l).r; let soft = skinAround(r).r;`)}`,
    Float32Array.from(states.flat()),
    4 * states.length,
    textures,
  );
  // what shades skin: other skin makes the light warmer, hair and everything else only less
  const dimmed = await compute(
    `${COMPUTE}${alone.skin}@compute @workgroup_size(1) fn go(@builtin(global_invocation_id) i: vec3u) {
      let g = given[i.x]; var s = skinAt(vec3f(0), vec3f(0, 0, 1), vec3f(0, 0, 1), vec3f(0.013, 0.021, 0.034), vec3f(0, 0, 1)); s.open = g.x; s.shade = g.y;
      var r = skinReady(s); r.shine = 0; r.film.cover = 0; made[i.x] = vec4f(skinAround(r), 1); }`,
    Float32Array.of(...[1, 1, 0, 0], ...[0.3, 1, 0, 0], ...[1, 0.3, 0, 0]),
    12,
    textures,
  );
  const redder = (k) => dimmed[4 * k] / dimmed[4 * k + 1] / (dimmed[0] / dimmed[1]);
  check(
    redder(1) > 1.3 && Math.abs(redder(2) - 1) < 1e-3 && Math.abs(dimmed[9] / dimmed[1] - 0.3) < 1e-3,
    `the shade of skin is warm (${f(redder(1))} times redder), the shade of hair only dark (${f(redder(2), 3)})`,
  );
  // sweat on 6 x 6 cm of skin; g.x: how much, g.y: how easily it beads there
  const beaded = async (sweat, gathers) => {
    const many = 4096,
      out = await compute(
        `${COMPUTE}${alone.moisture}@compute @workgroup_size(1) fn go(@builtin(global_invocation_id) i: vec3u) {
          let g = given[i.x]; let at = vec3f(f32(i.x % 64), f32(i.x / 64), 0) * 0.00094;
          let m = filmOf(at, vec3f(0, 0, 1), vec3f(0, -1, 0), g.x, 0, 0, g.y, 1, 0.0002); made[i.x] = vec4f(m.cover, length(m.slope), m.rough, 0); }`,
        Float32Array.from({ length: 4 * many }, (_, k) => [sweat, gathers, 0, 0][k % 4]),
        4 * many,
      );
    let [cover, drops] = [0, 0];
    for (let i = 0; i < 4 * many; i += 4) {
      cover += out[i] / many;
      drops += (out[i + 1] > 0.05) / many;
    }
    return { cover, drops };
  };
  const [little, brow, cheek, much] = [await beaded(0.11, 1), await beaded(0.35, 1), await beaded(0.35, 0.35), await beaded(1, 1)];
  check(
    little.cover > 0.08 && little.cover < 0.3 && little.drops === 0 && brow.drops > 0.02 && cheek.drops === 0 && much.drops > 3 * brow.drops,
    `a little sweat is a faint shine (${f(100 * little.cover, 0)} %), at 0.35 beads cover ${f(100 * brow.drops, 1)} % of the brow and none of the cheek, at 1 ${f(100 * much.drops, 0)} %`,
  );
  // Wet skin near and far, on 58 x 58 mm: with the beads worked out, and as a character has them, from the table. x: light sent back, y: under beads
  const beadTable = kit.waterTable(device),
    wetSkin = async (coat, looked, foot) => {
      const side = 192,
        out = await compute(
          `${COMPUTE}@group(0) @binding(4) var waterTable: texture_2d_array<f32>;
          ${common + skinColour + lightSpread + (looked ? kit.moistureLooked : moisture) + plain + grain + skin}@compute @workgroup_size(1) fn go(@builtin(global_invocation_id) i: vec3u) {
            let g = given[i.x]; var s = skinAt(vec3f(0), vec3f(0, 0, 1), normalize(vec3f(-0.3, 0.2, 1)), vec3f(vec2f(vec2u(i.x % ${side}, i.x / ${side})) * 0.0003, 0.02), vec3f(0, 0, 1));
            s.restX = vec3f(g.w, 0, 0); s.restY = vec3f(0, g.w, 0); s.atX = s.restX; s.atY = s.restY; s.pores = 0; s.sweat = g.x; s.wet = g.y; s.flow = g.z; s.gathers = 1;
            let r = skinReady(s); made[i.x] = vec4f(skinLit(r, Light(normalize(vec3f(0.5, 0.4, 1)), vec3f(1), 1)).g, f32(length(r.film.slope) > 0.05), 0, 0); }`,
          Float32Array.from({ length: 4 * side * side }, (_, k) => [...coat, foot][k % 4]),
          4 * side * side,
          looked ? [...textures, { binding: 4, resource: beadTable.createView({ dimension: '2d-array' }) }] : textures,
        ),
        mean = (k) => out.reduce((sum, v, i) => sum + (i % 4 === k ? v : 0), 0) / side ** 2;
      return { light: mean(0), beads: mean(1) };
    };
  const [drenched, sweating] = [[0, 1, 0], [0.9, 0, 0]], // prettier-ignore
    [worked, tabled, sweaty, afar, sweatyAfar] = [
      await wetSkin(drenched, false, 0.0001),
      await wetSkin(drenched, true, 0.0001),
      await wetSkin(sweating, true, 0.0001),
      await wetSkin(drenched, true, 0.004),
      await wetSkin(sweating, true, 0.004),
    ];
  beadTable.destroy();
  check(
    tabled.beads > 0.1 && Math.abs(tabled.beads / worked.beads - 1) < 0.3 && Math.abs(tabled.light / worked.light - 1) < 0.03,
    `beads from the table cover ${f(100 * tabled.beads, 0)} % of wet skin and send back ${f(tabled.light)}, worked out ${f(100 * worked.beads, 0)} % and ${f(worked.light)}`,
  );
  check(
    afar.beads === 0 && Math.abs(afar.light / tabled.light - 1) < 0.02 && Math.abs(sweatyAfar.light / sweaty.light - 1) < 0.02,
    `from afar none is drawn, and skin stays as bright: ${f(100 * (afar.light / tabled.light - 1), 1)} % wet, ${f(100 * (sweatyAfar.light / sweaty.light - 1), 1)} % sweaty`,
  );
  // white cloth; g.y: roughness, g.z: fuzz, g.w: water
  const cloths = [0.08, 0.3, 0.7, 1].flatMap((angle) => [[angle, 0.32, 0.05, 0], [angle, 0.85, 1, 0], [angle, 0.7, 0.3, 1]]); // prettier-ignore
  const clothEnergy = await compute(
    `${COMPUTE}${alone.fabric}${summed(`let r = fabricReady(FabricSurface(vec3f(0, 0, 1), v, vec3f(0.0004, 0.0004, 0), vec3f(0, 0, 1), vec3f(1, 0, 0), vec3f(0, 1, 0), vec3f(1, 0, 0), vec3f(0, 1, 0),
        vec3f(1), g.y, g.z, 0.001, g.w, 1)); let lit = fabricLit(r, l).r; let soft = fabricAround(r).r;`)}`,
    Float32Array.from(cloths.flat()),
    4 * cloths.length,
  );
  const largest = (k, from = energy) => Math.max(...from.filter((_, i) => i % 4 === k));
  check(
    largest(0) <= 1 && largest(0) > 0.3,
    `skin sends back at most ${f(100 * largest(0), 0)} % of a lamp's light (${states.length} cases: angles, oil, sweat, water)`,
  );
  check(
    largest(2) <= 1.0 && largest(3) <= 1.0,
    `even if its colour were white: ${f(100 * largest(2), 0)} % of a lamp, ${f(100 * largest(3), 0)} % of light from everywhere`,
  );
  check(
    largest(0, clothEnergy) <= 1 && largest(1, clothEnergy) <= 1,
    `white cloth: ${f(100 * largest(0, clothEnergy), 0)} % of a lamp, ${f(100 * largest(1, clothEnergy), 0)} % of light from everywhere`,
  );

  {
    // Black cloth, soaked but without drops, seen from above; the lamp stands 0 or 20 degrees aside. First from afar, then at 40 places where its threads are seen.
    const shine = await compute(
      `${COMPUTE}${alone.fabric}@compute @workgroup_size(1) fn go() { for (var i = 0; i < 42; i++) {
        let near = i > 1; let step = select(0.01, 0.0001, near); let rest = select(vec3f(0.0004, 0.0004, 0), vec3f(0.00023 * f32(i), 0.00031 * f32(i), 0), near);
        let r = fabricReady(FabricSurface(vec3f(0, 0, 1), vec3f(0, 0, 1), rest, vec3f(0, 0, 1), vec3f(step, 0, 0), vec3f(0, step, 0), vec3f(step, 0, 0), vec3f(0, step, 0), vec3f(0), 0.7, 0.4, 0.0009, 0.85, 1));
        made[i] = vec4f(fabricLit(r, Light(select(vec3f(0, 0, 1), vec3f(0.342, 0, 0.94), i == 1), vec3f(1), 1)), given[0].x); } }`,
      new Float32Array(4),
      168,
    );
    const [top, aside, ...places] = Array.from({ length: 42 }, (_, i) => shine[4 * i]),
      mean = places.reduce((a, b) => a + b) / places.length;
    check(
      aside > 0.4 * top && Math.max(...places) > 1.5 * mean && Math.abs(mean / top - 1) < 0.25,
      `wet cloth has a broad, soft shine: 20 degrees aside ${f((100 * aside) / top, 0)} % are left; near by the threads break it up, the brightest place has ${f(Math.max(...places) / mean, 1)} times the mean, and that is ${f(mean / top, 2)} times the light from afar`,
    );
  }

  {
    // white silk and satin; g.y: how silky, g.z: 0 the light comes across the threads, 1 along them
    const silkLook = (much, turned) => `silky(fabricReady(FabricSurface(vec3f(0, 0, 1), v, vec3f(0.0001, 0.0001, 0), vec3f(0, 0, 1),
        select(vec3f(1, 0, 0), vec3f(0, 1, 0), ${turned} > 0), select(vec3f(0, 1, 0), vec3f(1, 0, 0), ${turned} > 0), vec3f(1, 0, 0), vec3f(0, 1, 0), vec3f(COLOUR), 0.4, 0.05, 0.0003, 0, 1)), ${much})`;
    const cases = [0.08, 0.3, 0.7, 1].flatMap((angle) => [0.75, 1].flatMap((much) => [0, 1].map((turned) => [angle, much, turned, 0])));
    const sent = await compute(
      `${COMPUTE}${alone.fabric}${summed(`let r = ${silkLook('g.y', 'g.z').replace('COLOUR', '1')}; let lit = fabricLit(r, l).r; let soft = fabricAround(r).r;`)}`,
      Float32Array.from(cases.flat()),
      4 * cases.length,
    );
    check(
      largest(0, sent) <= 1 && largest(1, sent) <= 1,
      `white silk: ${f(100 * largest(0, sent), 0)} % of a lamp, ${f(100 * largest(1, sent), 0)} % of light from everywhere`,
    );
    // black silk, seen from above, and a lamp that goes 30 degrees aside: across the threads and along them
    const fan = await compute(
      `${COMPUTE}${alone.fabric}@compute @workgroup_size(1) fn go() { let v = vec3f(0, 0, 1); for (var i = 0; i < 6; i++) {
        let r = ${silkLook('f32(i / 3)', '0').replace('COLOUR', '0')};
        let l = select(vec3f(0, 0, 1), select(vec3f(0.5, 0, 0.8660254), vec3f(0, 0.5, 0.8660254), i % 3 == 2), i % 3 > 0);
        made[i] = vec4f(fabricLit(r, Light(l, vec3f(1), 1)), given[0].x); } }`,
      new Float32Array(4),
      24,
    );
    const [plainTop, plainAcross, plainAlong, top, across, along] = Array.from({ length: 6 }, (_, i) => fan[4 * i]);
    check(
      Math.abs(plainAcross / plainAlong - 1) < 1e-3 && across > 2 * along && across / top > 2 * (plainAcross / plainTop),
      `satin shines in a fan across its threads: 30 degrees aside ${f((100 * across) / top, 0)} % are left, ${f((100 * along) / top, 0)} % along them, and ${f((100 * plainAcross) / plainTop, 0)} % on other smooth cloth`,
    );
  }

  // 4. pictures of a ball of skin, 6 cm wide
  const mesh = ball(0.03),
    body = await kit.createCharacter(device, OPTIONS, mesh);
  const rest = { blood: 0, sweat: 0, wet: 0, cold: 0, runs: null },
    see = async (values, look = {}, frame = {}) => {
      body.values({ ...rest, ...values });
      body.look({ tone: 0.35, oil: 0.4, learned: true, ...look });
      return picture([body], frameOf({ high: 0.07, ...frame }));
    };
  // the shine sits where lamp and eye meet; the matt part is measured to its left
  const matt = (x, y) => x > -0.55 && x < -0.2 && y > -0.35 && y < 0.1;
  const dry = await see({}),
    dryAll = measured(dry),
    dryMatt = measured(dry, matt);
  check(dryAll.n > 20000 && !dryAll.wrong, `a ball of skin is drawn: ${dryAll.n} pixels, all of them numbers`);
  const wet = await see({ wet: 1 }, { pores: 0 }),
    dryEven = await see({}, { pores: 0 }),
    wetMatt = measured(wet, matt),
    wetAll = measured(wet);
  const saturation = (m) => 1 - m.typical[2] / m.typical[0];
  check(
    wetMatt.light < 0.97 * measured(dryEven, matt).light,
    `wet skin is darker beside the shine: ${f(wetMatt.light)} against ${f(measured(dryEven, matt).light)}`,
  );
  // what it mirrors of a white room is white, so the colour itself is looked at with the lamp alone, and between the glints
  const alight = { light: { around: [0, 0, 0] } },
    full1 = saturation(measured(await see({ wet: 1 }, { pores: 0 }, alight), matt)),
    full0 = saturation(measured(await see({}, { pores: 0 }, alight), matt));
  check(full1 > 1.01 * full0, `and fuller in colour, in the light of the lamp alone: ${f(full1)} against ${f(full0)}`);
  check(wetAll.most > 2 * dryAll.most, `and shines more: brightest place ${f(wetAll.most, 2)} against ${f(dryAll.most, 2)}`);
  const flush = measured(await see({ blood: 1 }), matt),
    pale = measured(await see({ blood: -1 }), matt);
  check(flush.redness > 1.2 * dryMatt.redness, `flushed skin is redder: red to green ${f(flush.redness, 2)} against ${f(dryMatt.redness, 2)}`);
  check(
    pale.light > 1.05 * dryMatt.light && pale.redness < dryMatt.redness,
    `pale skin is lighter and less red: ${f(pale.light)} against ${f(dryMatt.light)}, red to green ${f(pale.redness, 2)}`,
  );
  const tones = [];
  for (const tone of [0, 0.25, 0.5, 0.75, 1]) tones.push(measured(await see({}, { tone }), matt).light);
  check(
    tones.every((v, i) => !i || v < tones[i - 1]),
    `five tones from light to dark: ${tones.map((v) => f(v)).join(', ')}`,
  );
  const sheen = measured(await see({ sweat: 0.2 }, { pores: 0 })),
    beads = measured(await see({ sweat: 0.9 }, { pores: 0 }), matt),
    even = measured(dryEven, matt);
  check(
    sheen.most > 1.1 * measured(dryEven).most,
    `a little sweat is a sheen: brightest place ${f(sheen.most, 2)} against ${f(measured(dryEven).most, 2)}`,
  );
  check(
    beads.spread > even.spread * 1.25,
    `more of it stands in beads: light varies by ${f(100 * beads.spread, 1)} % against ${f(100 * even.spread, 1)} %`,
  );
  const run1 = await see({ sweat: 1 }, {}, { time: 10 }),
    run2 = await see({ sweat: 1 }, {}, { time: 12 }),
    still1 = await see({ sweat: 0.5 }, {}, { time: 10 }),
    still2 = await see({ sweat: 0.5 }, {}, { time: 12 });
  const changed = (a, b) => a.reduce((n, v, i) => n + (i % 4 === 1 && Math.abs(v - b[i]) > 0.02), 0);
  check(
    changed(run1, run2) > 200 && changed(still1, still2) === 0,
    `at full sweat drops run: ${changed(run1, run2)} pixels change in two seconds; at half they stand still: ${changed(still1, still2)}`,
  );
  // water: with `runs` drops run by it alone, and what only clings stays in place
  const later = async (values) => [await see(values, {}, { time: 10 }), await see(values, {}, { time: 12 })],
    right = Float32Array.from({ length: mesh.points.length / 3 }, (_, i) => +(mesh.points[3 * i] > 0.004)),
    [unknown, clings, flows, beside, sweats] = [
      await later({ wet: 1 }),
      await later({ wet: 1, runs: 0 }),
      await later({ wet: 1, runs: 1 }),
      await later({ wet: 1, runs: right }),
      await later({ sweat: 1, runs: 0 }),
    ],
    left = beside.map((p) => p.map((v, i) => ((i >> 2) % SIZE < SIZE * 0.48 ? v : 0)));
  check(
    changed(...unknown) > 200 && changed(...flows) > 200 && changed(...clings) === 0 && changed(...sweats) === 0,
    `water that runs moves (${changed(...flows)} pixels in two seconds), what only clings does not (${changed(...clings)}); without runs drops run wherever it is wet (${changed(...unknown)})`,
  );
  check(
    changed(...left) === 0 && changed(...beside) > 100,
    `and it runs only at the points where it is said to: ${changed(...beside)} pixels, ${changed(...left)} of them on the other side`,
  );
  const clear = measured(await see({}, { pores: 0 }), matt),
    drying = measured(await see({ wet: 0.5, runs: 0 }, { pores: 0 }), matt);
  check(
    drying.fine > 2 * clear.fine,
    `water that clings stands in beads: ${f(100 * drying.fine, 1)} % from place to place against ${f(100 * clear.fine, 1)} %`,
  );
  {
    // drops fall from the lowest point of the ball
    const low = [...right.keys()].reduce((best, i) => (mesh.points[3 * i + 1] < mesh.points[3 * best + 1] ? i : best), 0),
      under = (p) =>
        changed(
          p,
          dry.map((v, i) => (i >> 2 < SIZE * SIZE * 0.95 ? p[i] : v)),
        );
    body.values({ ...rest, drips: [{ at: low, much: 0.4 }] });
    let falls = 0;
    for (let k = 0; k < 60 && !falls; k++) {
      falls = under(await picture([body], { ...frameOf({ high: 0.07 }), dt: 0.02 }));
      await new Promise((r) => setTimeout(r, 20));
    }
    body.values({ drips: [] });
    for (let k = 0; k < 40; k++) await picture([body], { ...frameOf({ high: 0.07 }), dt: 0.1 });
    const gone = under(await picture([body], frameOf({ high: 0.07 })));
    check(falls > 5 && gone === 0, `drops fall off where water drips: one is seen in ${falls} pixels, and none when it has stopped`);
  }
  const goose = measured(await see({ cold: 1 }, { pores: 0 }), matt);
  check(
    goose.fine > 3 * even.fine && goose.light > even.light && goose.redness < even.redness,
    `cold skin has bumps and is paler: from place to place light varies by ${f(100 * goose.fine, 1)} % against ${f(100 * even.fine, 1)} %, brightness ${f(goose.light)} against ${f(even.light)}`,
  );
  // the relief of muscles that pull: a picture of which way the skin leans
  for (const [name, kinds] of [['skin'], ['suit', { suit: 'fabric' }]]) {
    const round = ball(0.03, name),
      many = round.points.length / 3,
      uv = Float32Array.from({ length: 2 * many }, (_, i) => 0.5 + round.points[3 * (i >> 1) + (i & 1)] / 0.06),
      part = await kit.createCharacter(device, { ...OPTIONS, kinds }, { ...round, uv }),
      seen = (high = 0.07) => picture([part], frameOf({ high, light: { to: [0, 0, 1] } })),
      same = (a, b) => a.every((v, i) => v === b[i]),
      side = (pixels, s) => measured(pixels, (x) => x * s > 0.2 && x * s < 0.6).light,
      relief = (size, of) => ({ size, data: Int8Array.from({ length: 4 * size * size }, (_, i) => (i % 4 ? 0 : of((i >> 2) % size))) });
    // the pipelines for it are made while it is drawn without
    const pulled = async (tense) => {
      part.values({ tense });
      let now = await seen();
      for (let k = 0; k < 100 && same(now, plain); k++) {
        await new Promise((r) => setTimeout(r, 20));
        now = await seen();
      }
      return now;
    };
    const plain = await seen(),
      all = new Float32Array(many).fill(1);
    part.values({ tense: all });
    const without = await seen();
    part.values({ relief: relief(4, () => 127) });
    const loaded = await seen(),
      leans = await pulled(all),
      more = await pulled(all.map(() => 1.5)),
      half = await pulled(all.map((_, i) => (round.points[3 * i] > 0 ? 1 : 0)));
    part.values({ tense: null });
    const loose = await seen();
    check(
      same(without, plain) && same(loaded, plain) && same(loose, plain),
      `${name}: the picture is the same to the last bit without a relief, with one that has just come, and when no muscle pulls any more`,
    );
    const by = (pixels, s) => side(pixels, s) / side(plain, s);
    check(
      by(leans, 1) > 1.05 && by(leans, -1) < 0.9 && by(more, -1) < by(leans, -1) - 0.03 && by(half, 1) > 1.05 && Math.abs(by(half, -1) - 1) < 1e-3,
      `${name} that leans to one side is ${f(by(leans, 1), 2)} and ${f(by(leans, -1), 2)} times as light on its two sides, ${f(by(more, 1), 2)} and ${f(by(more, -1), 2)} with half as much again, ${f(by(half, 1), 2)} and ${f(by(half, -1), 2)} when one side pulls`,
    );
    part.values({ relief: { ...relief(4, () => 127), mirrored: true } });
    const mirrored = await pulled(1);
    check(
      Math.abs(by(mirrored, 1) - by(leans, 1)) < 0.02 && Math.abs(by(mirrored, -1) - by(leans, 1)) < 0.02,
      `${name}: a picture for both sides of the body leans the other way on the other one (${f(by(mirrored, 1), 2)} and ${f(by(mirrored, -1), 2)})`,
    );
    // Everything leans towards a lamp at the side. Beyond the place where the plain surface turns away it must not be lit for that, or the shade ends in a hard line.
    {
      const lamp = { light: { to: [-1, 0, 0], around: [0, 0, 0] } },
        lit = (pixels, from, to) => measured(pixels, (x) => x > from && x < to).light,
        across = async () => picture([part], { ...frameOf({ high: 0.07, ...lamp }) });
      part.values({ relief: relief(4, () => 127), tense: all });
      await pulled(all);
      const leant = await across();
      part.values({ tense: null });
      const flat = await across(),
        [beyond, near] = [[0.06, 0.24], [-0.35, -0.2]].map(([from, to]) => [lit(leant, from, to), lit(flat, from, to), lit(flat, -0.95, -0.7)]); // prettier-ignore
      check(
        beyond[0] - beyond[1] < 0.02 * beyond[2] && near[0] > 1.1 * near[1],
        `${name}: a slope towards the lamp is lighter near the edge of the shade (${f(near[0] / near[1], 2)} times), and as dark as without a relief beyond it: ${f((100 * beyond[0]) / beyond[2], 1)} % of full light against ${f((100 * beyond[1]) / beyond[2], 1)} %`,
      );
    }
    // grooves far finer than a pixel even out, and tense for every picture writes nothing but itself
    part.values({ tense: null });
    const bare = await seen(0.5);
    part.values({ relief: relief(512, (x) => (x & 1 ? 127 : -127)) });
    await pulled(1);
    const far = await seen(0.5),
      off = far.reduce((most, v, i) => Math.max(most, Math.abs(v - bare[i])), 0);
    const write = device.queue.writeBuffer;
    let writes = 0;
    device.queue.writeBuffer = (...given) => (writes++, write.apply(device.queue, given));
    part.values({ tense: all });
    part.values({ tense: null });
    delete device.queue.writeBuffer;
    check(
      off < 0.01 && writes === 1,
      `${name}: grooves too fine to see even out from afar (${f(off, 4)} at most), and telling who pulls writes ${writes} buffer`,
    );
    part.destroy();
  }
  // maps of the skin: height, roughness and shine in one picture
  {
    const round = ball(0.03),
      uv = Float32Array.from({ length: 2 * (round.points.length / 3) }, (_, i) => 0.5 + round.points[3 * (i >> 1) + (i & 1)] / 0.06),
      frame = { light: { to: [0.5, 0.3, 0.8] } },
      drawn = async (of, high = 0.07, look = {}) => {
        const size = 512,
          maps = of && new OffscreenCanvas(size, size);
        if (maps) {
          const dots = new ImageData(size, size);
          for (let i = 0; i < size * size; i++) dots.data.set([...of(i % size, Math.floor(i / size)), 255], 4 * i);
          maps.getContext('2d').putImageData(dots, 0, 0);
        }
        const part = await kit.createCharacter(device, OPTIONS, { ...round, uv, ...(maps ? { maps } : {}) });
        part.look({ pores: 1, ...look });
        const seen = await picture([part], frameOf({ high, ...frame }));
        part.destroy();
        return seen;
      },
      apart = (a, b) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0),
      none = await drawn(null),
      ordinary = await drawn(() => [128, 149, 128]),
      smooth = await drawn(() => [128, 90, 128]),
      dull = await drawn(() => [128, 149, 0]),
      strong = await drawn(() => [128, 149, 230]),
      ridges = (x) => [32 + 12 * Math.abs((x % 32) - 16), 149, 128],
      ridged = await drawn(ridges),
      off = await drawn(ridges, 0.07, { maps: 0 });
    const [plain, smoother, duller, stronger] = [none, smooth, dull, strong].map((p) => measured(p));
    check(
      apart(none, ordinary) < 0.004 && apart(none, off) < 0.004,
      `maps of ordinary skin change nothing (${f(apart(none, ordinary), 4)} at most), nor do others that are switched off (${f(apart(none, off), 4)})`,
    );
    check(
      smoother.most > 1.1 * plain.most && duller.most < plain.most && stronger.most > plain.most && duller.light < plain.light,
      `a map makes skin shine more where it is smooth (brightest place ${f(smoother.most, 2)} against ${f(plain.most, 2)}), less or more where it says so (${f(duller.most, 2)} and ${f(stronger.most, 2)})`,
    );
    check(measured(ridged).fine > 1.5 * plain.fine, `its height shows as relief: ${f(100 * measured(ridged).fine, 1)} % from place to place against ${f(100 * plain.fine, 1)} %`);
  }
  // A suit that gives way: the upper half of the ball wears it, and what always stays covered begins 12 mm above the middle.
  {
    const round = ball(0.03),
      faces = [...round.faces],
      points = [...round.points, ...round.points], // the suit has points of its own
      many = round.points.length / 3,
      upper = [],
      lower = [];
    for (let k = 0; k < faces.length; k += 3) {
      const three = faces.slice(k, k + 3),
        high = three.reduce((sum, i) => sum + round.points[3 * i + 1], 0) > 0;
      (high ? upper : lower).push(...three.map((i) => (high ? i + many : i)));
    }
    const marks = Float32Array.from({ length: 8 * many }, (_, k) =>
      k % 4 === 3 && k >= 4 * many ? Math.round(55 + 1000 * (0.012 - points[3 * (k >> 2) + 1])) / 255 : 0,
    );
    const mesh = { points, faces: [...upper, ...lower], marks },
      third = upper.length / 3,
      all = mesh.faces.length / 3,
      dressed = (...parts) => kit.createCharacter(device, OPTIONS, { ...mesh, parts });
    const suited = await dressed(['suit', 0, third], ['skin', third, all]),
      bare = await dressed(['skin', 0, all]),
      seen = (who, values = {}) => {
        who.values({ ...rest, ...values });
        return picture([who], frameOf({ high: 0.07 }));
      };
    // the largest difference in the rows between two heights, 0 the middle of the picture, 1 its upper edge
    const apart = (a, b, from, to) => {
      let most = 0;
      for (let y = 0; y < SIZE; y++) {
        const up = 1 - (2 * y) / SIZE;
        if (up > from && up < to) for (let k = 4 * SIZE * y; k < 4 * SIZE * (y + 1); k++) most = Math.max(most, Math.abs(a[k] - b[k]));
      }
      return most;
    };
    const whole = await seen(suited);
    const make = device.createRenderPipelineAsync;
    let made = 0;
    device.createRenderPipelineAsync = (...given) => (made++, make.apply(device, given));
    suited.look({ bare: 0 });
    const never = made,
      ready = [await suited.prepareBare(), await bare.prepareBare()],
      waiting = await seen(suited);
    suited.look({ bare: 1 });
    const gone = await seen(suited); // the very next picture
    delete device.createRenderPipelineAsync;
    const line = 0.35,
      skin = await seen(bare),
      stirred = { wet: 0.7, sweat: 0.8, blood: 0.6 },
      [goneWet, skinWet] = [await seen(suited, stirred), await seen(bare, stirred)];
    suited.look({ bare: 0 });
    const wholeWet = await seen(suited, stirred),
      again = await seen(suited);
    suited.look({ bare: 0.4 });
    const some = await seen(suited);
    check(
      never === 0 && made === 1 && apart(again, whole, -1, 1) === 0,
      'a suit is whole to the last bit when it need not give way, and then nothing is made for it',
    );
    check(
      ready[0] === true && ready[1] === false && apart(waiting, whole, -1, 1) === 0 && apart(gone, whole, -1, 1) > 0.05,
      'skin can be prepared while nothing of it is drawn, and is there in the next picture after it is asked for',
    );
    check(
      [gone, some].every((p) => apart(p, whole, line + 0.05, 1) === 0) && apart(goneWet, wholeWet, line + 0.05, 1) === 0,
      'where the file does not allow skin the suit stays to the last bit, wet or dry, however far it gives way',
    );
    check(
      apart(gone, whole, 0, line - 0.05) > 0.05 && apart(gone, skin, -1, line - 0.05) < 2e-3 && apart(goneWet, skinWet, -1, line - 0.05) < 2e-3,
      `and where it does, there is skin as if there had never been a suit: ${f(apart(gone, skin, -1, line - 0.05), 4)} off at most, ${f(apart(goneWet, skinWet, -1, line - 0.05), 4)} flushed, wet and in sweat`,
    );
    const middle = (pixels) => pixels[4 * (SIZE * Math.round(0.42 * SIZE) + SIZE / 2)],
      between = (middle(some) - middle(whole)) / (middle(gone) - middle(whole));
    check(Math.abs(between - 0.4) < 0.02, `at 0.4 it is ${f(100 * between, 0)} % skin`);
    // what stays can have another colour, and more of it can stay, never less
    const chosen = async (underwear, values) => (suited.look({ bare: 1, underwear }), await seen(suited, values)),
      same = (a, b, from = -1, to = 1) => apart(a, b, from, to) === 0,
      odd = [];
    for (const grow of [-3, -Infinity, NaN, '2', null, undefined]) odd.push(await chosen({ grow }));
    const [more, most] = [await chosen({ grow: 0.5 }), await chosen({ grow: 50 })],
      [red, redWet] = [await chosen({ colour: '#802020' }), await chosen({ colour: '#802020' }, stirred)],
      wrong = await chosen({ colour: '#nothing' });
    suited.look({ tone: 0.9 });
    const dark = await chosen(null);
    suited.look({ tone: 0.35, bare: 0, fabric: { suit: { colour: '#802020' } } });
    const [dyed, dyedWet] = [await seen(suited), await seen(suited, stirred)];
    check(
      odd.every((p) => same(p, gone)) && same(wrong, gone) && same(dark, whole, line + 0.05),
      'what always stays covered gets no smaller by a number below 0, none at all or no number, and another tone of skin is not seen there',
    );
    check(
      same(more, whole, 0.25) && !same(more, gone, 0.25) && same(more, gone, -1, 0.15) && !same(more, whole, 0, 0.15) && same(most, whole),
      'half a centimetre more of the suit stays if that is chosen, and all of it if the number is large',
    );
    check(
      same(red, dyed, line + 0.05) && same(redWet, dyedWet, line + 0.05) && same(red, gone, -1, line - 0.05) && !same(red, gone),
      'another colour for it is that of a suit dyed so, wet or dry, and leaves the skin alone',
    );
    suited.destroy();
    bare.destroy();
  }
  // half of the points wet
  const onlyLeft = Float32Array.from({ length: mesh.points.length / 3 }, (_, i) => (mesh.points[3 * i] < 0 ? 1 : 0)),
    split = await see({ blood: onlyLeft });
  check(measured(split, (x) => x < -0.15).redness > 1.15 * measured(split, (x) => x > 0.15).redness, 'values may differ from point to point');
  body.pose(Float32Array.of(1, 0, 0, 0.02, 0, 1, 0, 0, 0, 0, 1, 0));
  const aside = await see({});
  check(measured(aside, (x) => x < -0.5).n === 0 && measured(aside, (x) => x > 0.5).n > 1000, 'a bone carries the skin along');
  body.pose(Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0));
  body.offset(mesh.points.map((v) => 0.1 * v));
  const swollen = measured(await see({}));
  check(swollen.n > 1.15 * dryAll.n, 'and an offset moves its points');
  const ready = kit.normalMaker(mesh)(mesh.points.map((v) => 1.1 * v));
  body.offset(
    mesh.points.map((v) => 0.1 * v),
    ready,
  );
  const given = measured(await see({}));
  body.offset(
    mesh.points.map((v) => 0.1 * v),
    ready.map((v) => -v),
  );
  const inward = measured(await see({}));
  check(
    given.n === swollen.n && Math.abs(given.light / swollen.light - 1) < 1e-3 && inward.light < 0.8 * given.light,
    `normals that are given along are taken as they are: brightness ${f(given.light)} as before (${f(swollen.light)}), ${f(inward.light)} when they point inwards`,
  );
  body.offset(null);
  {
    body.dents(mesh.points.map((v) => 0.1 * v));
    const dentedOut = measured(await see({}));
    const onCard = device.createBuffer({ size: 4 * mesh.points.length + 64, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(
      onCard,
      64,
      Float32Array.from(mesh.points, (v) => 0.1 * v),
    );
    body.dents({ buffer: onCard, offset: 64, size: 4 * mesh.points.length });
    const fromCard = measured(await see({}));
    // Pressed in by 4 mm in a round place that faces the lamp and the eye, as clothes do it: it must not lie in the shadow of the skin as it was.
    {
      const lamp = { light: { to: [0, 0, 1] } },
        inside = (x, y) => Math.hypot(x, y) < 0.3,
        before = (body.dents(null), measured(await see({}, { pores: 0 }, lamp), inside).light),
        much = (x, y) => 0.004 * Math.min(1, Math.max(0, 3 - Math.hypot(x, y) / 0.008));
      body.dents(mesh.points.map((_, i) => (i % 3 === 2 && mesh.points[i] > 0 ? -much(mesh.points[i - 2], mesh.points[i - 1]) : 0)));
      const pressedIn = measured(await see({}, { pores: 0 }, lamp), inside).light;
      check(
        Math.abs(pressedIn / before - 1) < 0.05,
        `skin that is pressed in throws no shadow on itself: ${f(pressedIn / before, 2)} times as light`,
      );
    }
    body.dents(null);
    check(
      dentedOut.n === swollen.n && fromCard.n === swollen.n && measured(await see({})).n === dryAll.n,
      'dents move the points as an offset does, from an array and from the card, and go away again',
    );
    body.hide(Array.from({ length: mesh.points.length / 3 }, (_, i) => mesh.points[3 * i] < 0));
    const half = measured(await see({}));
    body.hide(null);
    check(
      half.n < 0.6 * dryAll.n && half.n > 0.4 * dryAll.n && measured(await see({})).n === dryAll.n,
      'what lies under clothes can be left out, and comes back',
    );
  }

  // a map of one's own: left half grey (nothing changes), right half darker
  const map = new OffscreenCanvas(64, 64),
    paint = map.getContext('2d');
  paint.fillStyle = 'rgb(188 188 188)';
  paint.fillRect(0, 0, 64, 64);
  paint.fillStyle = 'rgb(137 137 137)';
  paint.fillRect(32, 0, 32, 64);
  const uv = Float32Array.from({ length: (2 * mesh.points.length) / 3 }, (_, i) =>
      i % 2 ? 0.5 : mesh.points[(3 * (i - (i % 2))) / 2] < 0 ? 0.25 : 0.75,
    ),
    painted = await kit.createCharacter(device, { ...OPTIONS, tint: map }, { ...mesh, uv });
  painted.look({ tone: 0.35, oil: 0.4 });
  const withMap = await picture([painted], frameOf({ high: 0.07, light: { to: [0, 0, 1], around: [0, 0, 0] } })),
    sides = [measured(withMap, (x) => x < -0.3), measured(withMap, (x) => x > 0.3)].map((m) => m.mean[1]);
  check(
    Math.abs(sides[1] / sides[0] - 0.5) < 0.12,
    `a map of one's own colours the skin: half as bright where it says half (${f(sides[1] / sides[0], 2)})`,
  );
  painted.destroy();

  // a picture of skin: at rest it shows as it was painted, and it still flushes, tans and has lips
  const shades = ['rgb(214 160 130)', 'rgb(150 98 72)'],
    photo = new OffscreenCanvas(64, 64),
    brush = photo.getContext('2d');
  shades.forEach((c, k) => {
    brush.fillStyle = c;
    brush.fillRect(32 * k, 0, 32, 64);
  });
  const bytes = new Uint8Array(await (await photo.convertToBlob({ type: 'image/png' })).arrayBuffer()),
    portrait = await kit.createCharacter(device, OPTIONS, { ...mesh, uv, pictures: { skin: { bytes, type: 'image/png' } } });
  const lamp = { to: [0, 0, 1], around: [0, 0, 0] },
    seePhoto = async (values, look) => {
      portrait.values({ ...rest, ...values });
      portrait.look({ oil: 0, pores: 0, tone: portrait.tone, ...look });
      const p = await picture([portrait], frameOf({ high: 0.07, light: lamp }));
      return [(x) => x > -0.6 && x < -0.35, (x) => x > 0.35 && x < 0.6].map((w) => measured(p, (x, y) => w(x) && Math.abs(y) < 0.2).mean);
    };
  const asPainted = await seePhoto({}),
    linear = (v) => ((v / 255 + 0.055) / 1.055) ** 2.4,
    truth = [214, 160, 130].map((v, k) => linear(v) / linear([150, 98, 72][k]));
  const drift = Math.max(...truth.map((t, k) => Math.abs(asPainted[0][k] / asPainted[1][k] / t - 1)));
  check(
    drift < 0.1,
    `a picture of skin keeps its colours: light against dark half off by ${f(100 * drift, 1)} % at most; its tone was read as ${f(portrait.tone, 2)}`,
  );
  const hot = await seePhoto({ blood: 1 }),
    dark = await seePhoto({}, { tone: Math.min(1, portrait.tone + 0.3) });
  check(
    hot[0][0] / hot[0][1] > 1.15 * (asPainted[0][0] / asPainted[0][1]) && dark[0][1] < 0.8 * asPainted[0][1],
    `and still flushes (red to green ${f(hot[0][0] / hot[0][1], 2)} against ${f(asPainted[0][0] / asPainted[0][1], 2)}) and tans (${f(dark[0][1])} against ${f(asPainted[0][1])})`,
  );
  portrait.destroy();
  const moistMarks = new Float32Array((4 * mesh.points.length) / 3).map((_, i) => (i % 4 === 2 ? 1 : 0)),
    moist = await kit.createCharacter(device, OPTIONS, { ...mesh, marks: moistMarks });
  moist.look({ tone: 0.35, oil: 0.4 });
  const moistMost = measured(await picture([moist], frameOf({ high: 0.07 }))).most;
  check(moistMost > 2 * dryAll.most, `what is marked as moist shines without water: ${f(moistMost, 2)} against ${f(dryAll.most, 2)}`);
  moist.destroy();

  // lashes: 24 thin tubes, 0.1 mm wide and 5 mm long, side by side, as part of a mesh
  const tubes = { points: [], faces: [] };
  for (let l = 0; l < 24; l++) {
    const first = tubes.points.length / 3;
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 3; k++)
        tubes.points.push((l - 11.5) * 0.001 + 0.00006 * Math.cos(k * 2.094), r * 0.00125, 0.00006 * Math.sin(k * 2.094) + 0.0004 * r * r);
    tubes.points.push((l - 11.5) * 0.001, 0.005, 0.0064);
    for (let r = 0; r < 3; r++)
      for (let k = 0; k < 3; k++) {
        const [a, b, c, d] = [3 * r + k, 3 * r + ((k + 1) % 3), 3 * r + 3 + k, 3 * r + 3 + ((k + 1) % 3)].map((i) => first + i);
        tubes.faces.push(a, b, c, c, b, d);
      }
    for (let k = 0; k < 3; k++) tubes.faces.push(first + 9 + k, first + 9 + ((k + 1) % 3), first + 12);
  }
  const wall = { points: [-0.05, -0.05, -0.004, 0.05, -0.05, -0.004, 0.05, 0.05, -0.004, -0.05, 0.05, -0.004], faces: [0, 1, 2, 0, 2, 3] };
  const lashMesh = {
    points: Float32Array.from([...wall.points, ...tubes.points]),
    faces: Uint32Array.from([...wall.faces, ...tubes.faces.map((i) => i + 4)]),
    parts: [
      ['skin', 0, 2],
      ['lashes', 2, 2 + tubes.faces.length / 3],
    ],
    colours: { lashes: [0.02, 0.015, 0.012] },
  };
  const lashed = await kit.createCharacter(device, OPTIONS, lashMesh),
    without = await kit.createCharacter(device, OPTIONS, { points: Float32Array.from(wall.points), faces: Uint32Array.from(wall.faces) });
  // how much light they take from the wall behind them: the same from near and from afar
  const veil = async (high) => {
    const [a, b] = await Promise.all([lashed, without].map((c) => (c.look({ pores: 0, oil: 0 }), picture([c], frameOf({ high, light: lamp }))))),
      here = (x, y) => Math.abs((x * high) / 2) < 0.0115 && (y * high) / 2 > 0.0004 && (y * high) / 2 < 0.0036;
    return { less: 1 - measured(a, here).light / measured(b, here).light, wrong: measured(a).wrong };
  };
  const [near, far, further] = [await veil(0.03), await veil(0.09), await veil(0.2)];
  check(
    [near, far, further].every((v) => v.less > 0.05 && v.less < 0.13 && !v.wrong) && Math.abs(far.less / near.less - 1) < 0.2,
    `lashes are fine lines that take the same light at every distance: ${[near, far, further].map((v) => f(100 * v.less, 1)).join(', ')} % (0.1 mm of every 1 mm)`,
  );
  lashed.destroy();
  without.destroy();

  // eyes that close: then their colour cannot be seen any more
  const someone = await kit.createCharacter(device, OPTIONS, face()),
    seeEyes = async (given, dt = 0.016) => {
      someone.eyes(given);
      const pictures = [];
      for (const iris of [
        [0.9, 0.1, 0.1],
        [0.1, 0.9, 0.1],
      ]) {
        someone.look({ iris });
        pictures.push(await picture([someone], { ...frameOf({ high: 0.12 }), dt }));
        dt = 0; // the lids are in the same place in both
      }
      return changed(...pictures);
    };
  const open = await seeEyes({}),
    ahead = [
      [0.031, 0, 1],
      [0, 0, -1],
    ],
    onEye = someone.pick(...ahead),
    falling = await seeEyes({ closed: 1 }, 1),
    closed = await seeEyes({ closed: 1, within: 0 }),
    onLid = someone.pick(...ahead),
    awake = await seeEyes({ closed: 0, within: 0 });
  check(
    open > 500 && falling < open && falling > 0 && closed === 0 && awake === open,
    `lids close over the eyes: their colour shows in ${open} pixels, on the way in ${falling}, closed in ${closed}, open again in ${awake}`,
  );
  check(
    onEye.bone === 2 && onLid.bone === 1 && Math.abs(onEye.far - 0.988) < 2e-4 && onEye.far - onLid.far > 2e-4,
    `a finger meets the eye ${f(1000 * (1 - onEye.far), 1)} mm from its middle and the closed lid at ${f(1000 * (1 - onLid.far), 1)} mm; one belongs to the eye, the other to the head`,
  );
  const past = [
      [0.2, 0, 1],
      [0, 0, -1],
    ],
    besideFace = someone.pick(...past, { beside: 0.3 });
  check(
    someone.pick(...past) === null && besideFace.bone === 1 && besideFace.at[0] > 0.04 && besideFace.at[0] < 0.2,
    `a finger beside the face counts if that is wished: ${f(1000 * (0.2 - besideFace.at[0]), 0)} mm off`,
  );
  // bones in another order than in the file, and by their names
  const shifted = Float32Array.of(...[1, 0, 0, 0.03, 0, 1, 0, 0, 0, 0, 1, 0], ...[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  someone.order(['head', 'neck']);
  someone.pose(shifted);
  const named = someone.places(),
    counted = someone.places({ it: 0, that: 1, none: 7 });
  someone.order(['neck']);
  someone.pose(shifted);
  const along = someone.places().head;
  check(
    Math.abs(named.head[0] - 0.03) < 1e-6 &&
      named.neck[0] === 0 &&
      `${[counted.it, counted.that]}` === `${[named.head, named.neck]}` &&
      !counted.none,
    'bones may come in another order, and are found by their names',
  );
  check(Math.abs(along[0] - 0.03) < 1e-6 && someone.pick(...ahead) === null, 'a bone that does not come at all goes along with the one it hangs on');
  someone.destroy();

  // 5. light through an ear
  const sheet = await kit.createCharacter(device, OPTIONS, ear()),
    behind = { to: [0.1, 0.1, -1], around: [0, 0, 0] };
  const middle = (x, y) => Math.hypot(x, y) < 0.12;
  const lit = {};
  for (const learned of [true, false]) {
    sheet.look({ tone: 0.2, learned });
    sheet.values(rest);
    lit[learned] = measured(await picture([sheet], frameOf({ high: 0.09, light: behind })), middle);
  }
  check(
    lit.true.mean[0] > 0.03 && lit.true.redness > 3,
    `an ear with the lamp behind it glows red: ${lit.true.mean.map((v) => f(v)).join(' ')} (the cheap way: ${lit.false.mean.map((v) => f(v)).join(' ')})`,
  );
  sheet.values({ blood: 1 });
  sheet.look({ learned: true });
  const full = measured(await picture([sheet], frameOf({ high: 0.09, light: behind })), middle);
  check(full.mean[0] < lit.true.mean[0], `and lets less through when it is full of blood: ${f(full.mean[0])}`);
  sheet.destroy();

  // the lamp behind somebody does not shine through another part of the body: a ball in front of a larger one that hides it on the left
  {
    const [front, back] = [ball(0.02), ball(0.05)],
      n = front.points.length / 3,
      m = back.points.length / 3;
    front.points.forEach((v, i) => (front.points[i] = v + [0, 0, 0.08][i % 3]));
    back.points.forEach((v, i) => (back.points[i] = v + [-0.065, 0, 0][i % 3]));
    const pair = await kit.createCharacter(device, OPTIONS, {
        points: Float32Array.of(...front.points, ...back.points),
        faces: Uint32Array.from([...front.faces, ...Array.from(back.faces, (i) => i + n)]),
        bones: Uint16Array.from({ length: 4 * (n + m) }, (_, i) => (i < 4 * n ? 1 : 0)),
        weights: Float32Array.from({ length: 4 * (n + m) }, (_, i) => (i % 4 ? 0 : 1)),
        joints: ['back', 'front'],
      }),
      still = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
      lamp = { colour: [0, 0, 0], around: [0, 0, 0], back: { to: [0, 0, -1], colour: [1, 1, 1] } },
      rims = async (matrices, light = lamp) => {
        pair.pose(Float32Array.from(matrices));
        const seen = await picture([pair], frameOf({ high: 0.05, light }));
        const rim = (x, y) => Math.hypot(x, y) > 0.83 && Math.hypot(x, y) < 0.865 && Math.abs(y) < 0.3; // the front ball ends at 0.87
        return [-1, 1].map((side) => measured(seen, (x, y) => x * side > 0 && rim(x, y)).light);
      };
    const [hidden, open] = await rims([...still, ...still]);
    // without the ball behind it both sides are the same: it has gone away with its bone
    const [left, right] = await rims([...still.map((v, i) => (i === 3 ? -1 : v)), ...still]);
    check(
      open > 0.05 && hidden < 0.1 * open && Math.abs(left / right - 1) < 0.25 && right > 0.8 * open,
      `the lamp behind lights the edge of a ball, ${f(open, 2)}, but not where a larger one stands behind it: ${f(hidden, 3)}; when that has gone ${f(left, 2)} and ${f(right, 2)}`,
    );
    const [, dark] = await rims([...still, ...still], { ...lamp, back: { ...lamp.back, colour: [0, 0, 0] }, around: [0.3, 0.3, 0.3] });
    const [, usual] = await rims([...still, ...still], { ...lamp, around: [0.3, 0.3, 0.3] });
    check(usual > 1.7 * dark, `and a lamp that is dark is not mirrored either: ${f(dark, 2)} against ${f(usual, 2)}`);
    pair.destroy();
  }

  // 6. nails, eyes, hair, fabric
  const tip = await kit.createCharacter(device, OPTIONS, finger());
  tip.look({ tone: 0.35 });
  const nails = await picture([tip], frameOf({ high: 0.07 }));
  check(measured(nails).wrong === 0 && measured(nails).n > 5000, `a finger with its nail: ${measured(nails).n} pixels`);
  tip.destroy();
  const eyeball = await kit.createCharacter(device, OPTIONS, ball(0.012, 'eyes'));
  eyeball.look({ iris: [0.05, 0.12, 0.2] });
  const look = await picture([eyeball], frameOf({ high: 0.03, light: { to: [0.3, 0.5, 0.8] } })),
    pupil = measured(look, (x, y) => Math.hypot(x, y) < 0.05),
    white = measured(look, (x, y) => x < -0.5 && x > -0.65 && Math.abs(y) < 0.1),
    iris = measured(look, (x, y) => Math.abs(Math.hypot(x, y) - 0.25) < 0.03 && y < 0);
  check(
    pupil.light < iris.light && iris.light < white.light && !measured(look).wrong,
    `an eye: pupil ${f(pupil.light)}, iris ${f(iris.light)}, white ${f(white.light)}`,
  );
  check(measured(look).most > 1, `with the lamp in its tears: ${f(measured(look).most, 1)}`);
  eyeball.destroy();
  const lock = await kit.createHair(device, OPTIONS, kit.growLock({ count: 5000 })),
    lockFrame = () => frameOf({ high: 0.32, far: 1.2 });
  const dryHair = measured(await picture([lock], lockFrame()));
  lock.values({ wet: 1 });
  const wetHair = measured(await picture([lock], lockFrame()));
  check(
    dryHair.n > 3000 && !dryHair.wrong && wetHair.light < 0.95 * dryHair.light,
    `hair is drawn, and darker when wet: ${f(wetHair.light)} against ${f(dryHair.light)}`,
  );
  check(wetHair.n < dryHair.n, `and gathers in bunches: ${wetHair.n} pixels against ${dryHair.n}`);
  lock.look({ dark: 6 });
  lock.values({ wet: 0 });
  check(measured(await picture([lock], lockFrame())).light < 0.6 * dryHair.light, 'more pigment makes it darker');
  {
    // near and dry, light is worked out at the points of the strands; it has to look as if it were worked out at every point of the picture
    lock.look({ dark: 1.6 });
    const atPoints = lock.light,
      both = async (wet, high) => {
        lock.values({ wet });
        const pictures = [];
        for (const light of [atPoints, () => {}]) {
          lock.light = light;
          pictures.push(await picture([lock], frameOf({ high, far: 1.2 })));
        }
        lock.light = atPoints;
        const [a, b] = pictures;
        return { off: measured(a).light / measured(b).light - 1, mean: a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length };
      },
      [near, wet, away] = [await both(0, 0.04), await both(1, 0.04), await both(0, 0.32)];
    check(
      near.mean > 0 && near.mean < 0.02 && Math.abs(near.off) < 0.03 && wet.mean === 0 && away.mean === 0,
      `light at the points of the strands, for dry hair near by: ${f(100 * near.off, 1)} % brighter, ${f(near.mean, 4)} from pixel to pixel; wet or from afar at every point of the picture`,
    );
  }
  lock.destroy();

  // a tone and a colour of hair that were tried on can be taken off again
  const copper = wig();
  copper.hair.colour = kit.colourOf('#8a3f1f');
  const tried = await kit.createCharacter(device, { ...OPTIONS, shadow: 512 }, copper),
    seeHead = (given) => {
      tried.look(given);
      return picture([tried], { ...frameOf({ high: 0.8, far: 2 }), dt: 0 });
    },
    came = await seeHead({}),
    other = await seeHead({ tone: 0.9, hair: '#c9b391' }),
    again = await seeHead({ tone: null, hair: null });
  check(
    tried.hairColour === '#8a3f1f' && changed(came, other) > 1000 && changed(came, again) === 0,
    `skin and hair take other colours (${changed(came, other)} pixels) and find back to their own`,
  );
  tried.destroy();

  // hair that moves: long hair on a round head
  const head = await kit.createCharacter(device, { ...OPTIONS, shadow: 512 }, wig()),
    combed = wig().hair,
    G = combed.guides.length / 3 / 16;
  const swing = async (seconds, pose, dt = 1 / 60, who = head) => {
    for (let t = 0; t < seconds - 1e-6; t += dt) {
      const e = device.createCommandEncoder();
      who.pose(pose ? pose(t + dt) : IDLE);
      who.prepare(e, { ...frameOf({ high: 0.8, far: 2 }), dt });
      device.queue.submit([e.finish()]);
    }
    return readBack(who.hair.moves.memory[5]);
  };
  const at = (g, i) => [g[8 * i], g[8 * i + 1], g[8 * i + 2]],
    lengthsOff = (g) => {
      let off = 0;
      for (let i = 0; i < 16 * G; i++) {
        if (i % 16 < 2) continue;
        const now = Math.hypot(...at(g, i).map((v, a) => v - at(g, i - 1)[a])),
          was = Math.hypot(...[0, 1, 2].map((a) => combed.guides[3 * i + a] - combed.guides[3 * i - 3 + a]));
        off = Math.max(off, Math.abs(now / was - 1));
      }
      return off;
    },
    // how far the points are from where the head would carry them
    apart = (g, m = IDLE) => {
      let most = 0;
      for (let i = 0; i < 16 * G; i++) {
        const p = combed.guides.subarray(3 * i, 3 * i + 3);
        most = Math.max(
          most,
          Math.hypot(...[0, 1, 2].map((a) => m[4 * a] * p[0] + m[4 * a + 1] * p[1] + m[4 * a + 2] * p[2] + m[4 * a + 3] - at(g, i)[a])),
        );
      }
      return most;
    },
    deepest = (g) => {
      let least = 1;
      for (let i = 0; i < 16 * G; i++) if (i % 16 > 1) least = Math.min(least, Math.hypot(...at(g, i)));
      return 0.09 - least;
    };
  const resting = await swing(3);
  check(apart(resting) < 0.0005, `hair at rest stays as it was combed: ${f(1000 * apart(resting), 2)} mm off after 3 seconds`);
  {
    // light is dear, so it is worked out once for every point of the picture, however many strands lie there
    const count = new Counted(),
      seen = await picture([head], frameOf({ high: 0.3 }), { count }),
      covered = 4 * seen.reduce((sum, v, i) => sum + (i % 4 === 3 ? v : 0), 0),
      { depth, colour } = await count.won();
    check(
      covered > 40000 && Math.abs(colour / covered - 1) < 0.01 && depth > 1.2 * colour,
      `strands and skin that lie behind others cost no light: ${f(colour / covered, 2)} times for each point, where ${f(depth / covered, 1)} lie`,
    );
  }
  const turned = await swing(0.25, (t) => about(4 * t)),
    swung = apart(turned, about(1));
  check(swung > 0.03, `when the head turns it stays behind: by ${f(100 * swung, 1)} cm at most`);
  let deep = deepest(turned),
    stretched = lengthsOff(turned);
  for (const [seconds, pose] of [
    [0.5, (t) => about(1 - 3 * t)],
    [0.4, (t) => about(-0.5 + 1.2 * Math.sin(8 * t))],
    [0.8, () => about(1.1, 'x')],
    [0.6, () => about(-0.5, 'x')],
  ]) {
    const g = await swing(seconds, pose);
    deep = Math.max(deep, deepest(g));
    stretched = Math.max(stretched, lengthsOff(g));
  }
  check(stretched < 0.002, `it does not stretch: ${f(100 * stretched, 3)} % at most, whatever the head does`);
  check(deep < 0.002, `and does not go into the head: ${f(1000 * Math.max(0, deep), 1)} mm at most`);
  const settled = await swing(6),
    asleep = head.hair.moves.quiet > 4;
  check(apart(settled) < 0.02 && asleep, `it comes to rest, ${f(1000 * apart(settled), 1)} mm from where it was at most, and then costs nothing`);
  // strands go with their guides
  const strandsNow = await readBack(head.hair.moves.memory[9]);
  let shift = 0;
  for (let i = 0; i < combed.at.length / 3 / 8; i++)
    shift = Math.max(shift, Math.hypot(...[0, 1, 2].map((a) => strandsNow[4 * i + a] - combed.at[3 * i + a])));
  check(shift < 0.03, `the strands hang on them: ${f(1000 * shift, 1)} mm from where they were at most`);
  const outer = (g) => {
    let wide = 0;
    for (let k = 0; k < G; k++) wide += Math.hypot(at(g, 16 * k + 15)[0], at(g, 16 * k + 15)[2]) / G;
    return wide;
  };
  // flesh that swells under it lifts it
  const skinOf = ball(0.09).points;
  head.offset(skinOf.map((v) => 0.1 * v));
  const lifted = deepest(await swing(1.5));
  check(lifted < -0.005, `flesh that swells by 9 mm lifts it: nothing of it is less than ${f(-1000 * lifted, 1)} mm above the old skin`);
  head.offset(null);
  await swing(6);
  head.values({ wet: 1 });
  const soaked = await swing(6); // water takes its time to go through the hair, and so does the hair to sink
  check(
    outer(soaked) < 0.97 * outer(settled) && lengthsOff(soaked) < 0.002 && deepest(soaked) < 0.003,
    `wet hair hangs closer: tips ${f(100 * outer(soaked), 1)} cm from the middle against ${f(100 * outer(settled), 1)}`,
  );
  head.values({ wet: 0, wind: [5, 0, 0] });
  const blown = await swing(1.5),
    middleOf = (g) => Array.from({ length: G }, (_, k) => at(g, 16 * k + 15)[0]).reduce((a, b) => a + b / G, 0);
  check(middleOf(blown) - middleOf(settled) > 0.02, `wind of 5 m/s carries the tips ${f(100 * (middleOf(blown) - middleOf(settled)), 1)} cm along`);
  head.values({ wind: [0, 0, 0] });
  const worn = measured(await picture([head], { ...frameOf({ high: 0.5, far: 2 }), dt: 0 }));
  check(worn.n > 5000 && !worn.wrong, `and it is drawn with the head: ${worn.n} pixels`);
  // Walking at 1.3 m/s, seen in even and in long, uneven pictures: straight hair stays straight. The bend is that of all pieces of a guide together.
  const walk = (t) => {
    const to = [0.02 * Math.sin(6.3 * t), 0.02 * Math.sin(12.6 * t), 1.3 * t];
    return about(0.12 * Math.sin(6.3 * t)).map((v, i) => (i % 4 < 3 ? v : to[i >> 2]));
  };
  const bent = (place) => {
      const angle = (g, k) => {
        const [a, b, c] = [k - 1, k, k + 1].map((j) => place(16 * g + j)),
          u = b.map((v, i) => v - a[i]),
          w = c.map((v, i) => v - b[i]);
        return (
          (Math.acos(Math.min(1, Math.max(-1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / Math.hypot(...u) / Math.hypot(...w)))) * 180) / Math.PI
        );
      };
      return Array.from({ length: G }, (_, g) => Array.from({ length: 14 }, (_, k) => angle(g, k + 1)).reduce((a, b) => a + b, 0));
    },
    asCombed = bent((i) => Array.from(combed.guides.subarray(3 * i, 3 * i + 3))),
    more = [];
  for (const lengths of [[1 / 60], [0.05, 0.1, 0.07, 0.095, 0.055, 0.085, 0.1, 0.06]]) {
    head.values({ wet: 0 });
    await swing(3);
    let t = 0,
      sum = 0,
      many = 0;
    for (let k = 0; t < 5; k++) {
      const dt = lengths[k % lengths.length];
      t += dt;
      const now = await swing(dt, () => walk(t), dt);
      if (t < 0.5 || (lengths.length < 2 && k % 5)) continue;
      const all = bent((i) => at(now, i)).map((v, g) => v - asCombed[g]);
      sum += all.reduce((a, b) => a + b, 0) / G;
      many++;
    }
    more.push(sum / many);
  }
  check(
    more.every((v) => v < 30),
    `hair stays smooth when walking: ${f(more[0], 0)} degrees more bend along a whole guide than combed at 60 pictures a second, ${f(more[1], 0)} with uneven pictures of 50 to 100 ms`,
  );
  // Lying down on a mattress that is turned a little, face up, the head 2 cm deep in it as on something soft.
  const mattress = [0.05, 0.4, 0.1, 1.2, 0.8, 1.6, 0.3],
    down = (u) => {
      const m = about((-Math.PI / 2) * u, 'x');
      m[7] = 1.2 + (0.87 - 1.2) * u;
      return m;
    },
    through = (g) => {
      let most = 0;
      for (let i = 0; i < 16 * G; i++) if (i % 16 > 4) most = Math.max(most, 0.8 - at(g, i)[1]);
      return most;
    };
  const lain = [];
  for (const boxes of [null, [[5, 0.4, 0, 1, 0.8, 1, 0], mattress]]) {
    head.values({ boxes });
    await swing(1, () => down(0));
    await swing(1, (t) => down(t));
    lain.push(await swing(2, () => down(1)));
  }
  const still = await swing(0.5, (t) => {
    const m = down(1);
    m[3] = 0.0005 * Math.sin(9 * t); // breathing keeps it awake
    return m;
  });
  const crept = Array.from({ length: 16 * G }, (_, i) => Math.hypot(...at(still, i).map((v, a) => v - at(lain[1], i)[a]))).sort((a, b) => b - a);
  await swing(1, (t) => down(1 - t));
  const upAgain = apart(await swing(5, () => down(0)), down(0));
  check(
    through(lain[0]) > 0.08 && through(lain[1]) < 0.012 && crept[0] < 0.01 && lengthsOff(lain[1]) < 0.002 && upAgain < 0.01,
    `on a pillow it lies on top: at most ${f(1000 * through(lain[1]), 1)} mm deep in it, ${f(1000 * through(lain[0]), 0)} mm if nobody says that there is one; it lies still: ${f(1000 * crept[0], 1)} mm in half a second; up again it is ${f(1000 * upAgain, 1)} mm from the combed form`,
  );
  head.values({ boxes: null });
  head.destroy();
  // A head that bows and then shakes, once without a face and once with one: how much further strands come over the face than they were combed.
  const step = (a, b, v) => ((u) => u * u * (3 - 2 * u))(Math.min(1, Math.max(0, (v - a) / (b - a)))),
    before = { at: [0, 0, 0.07], apart: 0.056 },
    zone = (y) => 0.92 * before.apart * step(-2.7, -1.1, y / before.apart) * (1 - step(-0.35, 0.35, y / before.apart));
  {
    // the shape of the head from the front, as a shadow map gets it, with and without the hair
    const wide = 256,
      map = device.createTexture({ size: [wide, wide], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }),
      who = await kit.createCharacter(device, { ...OPTIONS, shadow: 512 }, wig()),
      matrix = Float32Array.of(4, 0, 0, 0, 0, 4, 0, 0, 0, 0, -1, 0, 0, 0, 0.5, 1);
    await picture([who], frameOf());
    const covered = async (given) => {
      const encoder = device.createCommandEncoder(),
        read = device.createBuffer({ size: 4 * wide * wide, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
        pass = encoder.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: map.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
      who.cast(pass, given);
      pass.end();
      encoder.copyTextureToBuffer({ texture: map }, { buffer: read, bytesPerRow: 4 * wide }, [wide, wide]);
      device.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const share = new Float32Array(read.getMappedRange()).reduce((sum, d) => sum + (d < 1), 0) / (wide * wide);
      read.destroy();
      return share;
    };
    const [all, given, bald] = [await covered(matrix), await covered({ matrix }), await covered({ matrix, hair: false })];
    check(
      all === given && bald > 0.02 && bald < 0.9 * all,
      `a character throws its shadow without hair if asked to: ${f(100 * bald, 1)} % of the map instead of ${f(100 * all, 1)} %`,
    );
    who.destroy();
    map.destroy();
  }
  const furthest = [];
  for (const face of [undefined, before]) {
    const made = wig({ turn: -0.48 }); // the gap in front of the face
    Object.assign(made.hair, { face, stiffness: 0.1 });
    const who = await kit.createCharacter(device, { ...OPTIONS, shadow: 512 }, made),
      seen = [];
    for (const [seconds, pose] of [
      [0.6, (t) => about(1.5 * t, 'x')],
      [1.5, () => about(0.9, 'x')],
      [0.6, (t) => about(0.9 - 1.5 * t, 'x')],
      [0.3, (t) => about(0.7 * Math.sin(9 * t))],
      [0.3, (t) => about(0.7 * Math.sin(9 * (t + 0.3)))],
      [2, null],
    ]) {
      await swing(seconds, pose, 1 / 60, who);
      const m = pose ? pose(seconds) : IDLE,
        now = await readBack(who.hair.moves.memory[9]);
      for (let i = 0; i < who.hair.moves.hung * made.hair.points; i++) {
        // only as many as are drawn are moved
        const p = now.subarray(4 * i, 4 * i + 3),
          l = [0, 1, 2].map((a) => m[a] * p[0] + m[4 + a] * p[1] + m[8 + a] * p[2]),
          own = made.hair.at.subarray(3 * i, 3 * i + 3);
        if (l[2] < 0.043 || !zone(l[1])) continue;
        const into = own[2] >= 0.042 ? Math.max(0, zone(own[1]) - Math.abs(own[0])) : 0;
        seen.push(Math.max(0, zone(l[1]) - Math.abs(l[0]) - into));
      }
    }
    furthest.push(seen.reduce((a, b) => Math.max(a, b), 0));
    who.destroy();
  }
  check(
    furthest[0] > 0.02 && furthest[1] < 0.008,
    `hair stays beside the face when the head bows and shakes: strands come ${f(1000 * furthest[1], 1)} mm further over it than they were combed, against ${f(1000 * furthest[0], 1)} mm`,
  );
  const flat = {
    points: Float32Array.of(-0.05, -0.05, 0, 0.05, -0.05, 0, 0.05, 0.05, 0, -0.05, 0.05, 0),
    faces: Uint32Array.of(0, 1, 2, 0, 2, 3),
    parts: [['linen', '#8899aa', 0, 2]],
  };
  const cloth = await kit.createFabric(device, OPTIONS, flat);
  {
    // A coarse tube of 9 sides, lit from the right, where its outline is: there smooth normals lean away from the eye.
    const sides = 9,
      ring = Array.from({ length: sides }, (_, k) => [0.03 * Math.cos((2 * Math.PI * k) / sides), 0.03 * Math.sin((2 * Math.PI * k) / sides)]),
      side = (k) => [k, k + sides, ((k + 1) % sides) + sides, k, ((k + 1) % sides) + sides, (k + 1) % sides],
      points = Float32Array.from([-0.05, 0.05].flatMap((y) => ring.flatMap(([x, z]) => [x, y, z]))),
      tubeOf = (which) =>
        kit.createFabric(device, OPTIONS, {
          points,
          faces: Uint32Array.from(which.flatMap(side)),
          parts: [['linen', '#8899aa', 0, 2 * which.length]],
        }),
      all = [...Array(sides).keys()],
      tube = await tubeOf(all),
      seen = await picture([tube], frameOf({ high: 0.07, light: { to: [0.8, 0, 0.6] } })),
      at = (x, y) => seen[4 * (y * SIZE + x) + 1],
      whole = (x, y) => seen[4 * (y * SIZE + x) + 3] > 0.99;
    let dark = 0,
      rows = 0;
    for (let y = Math.round(SIZE * 0.3); y < SIZE * 0.7; y++) {
      let x = SIZE - 1;
      while (x > 0 && !whole(x, y)) x--;
      if (x > 10) rows++;
      if (at(x, y) < 0.5 * at(x - 10, y)) dark++;
    }
    check(rows > 100 && dark === 0, `fabric has no dark line at its outline: ${dark} of ${rows} rows`);
    // its near half from outside, and its far half from inside, as in a skirt that one looks into
    const front = (k) => ring[k][1] + ring[(k + 1) % sides][1] > 0,
      halves = await Promise.all([all.filter(front), all.filter((k) => !front(k))].map(tubeOf)),
      light = [];
    for (const half of halves)
      light.push(measured(await picture([half], frameOf({ high: 0.07, light: { to: [0, 0, 1] } })), (x, y) => Math.hypot(x, y) < 0.2).light);
    check(Math.abs(light[1] / light[0] - 1) < 0.1, `and its inside is lit like its outside: ${f(light[1], 3)} and ${f(light[0], 3)}`);
    [tube, ...halves].forEach((cloth) => cloth.destroy());
  }
  {
    // printed fabric: a sheet 60 cm wide, `high` metres of it in the picture
    const sheet = { ...flat, points: flat.points.map((v) => 6 * v) },
      print = { pattern: 'flowers', colour2: '#d9573c', size: 14 },
      worn = (...more) => kit.createFabric(device, OPTIONS, { ...sheet, parts: [['cotton', '#f6e7c8', 0, 2, ...more]] }),
      at = (x) => sheet.points.map((v, i) => (i % 3 ? v : v + x)),
      seen = async (cloth, high, x = 0) => (cloth.points(at(x)), await picture([cloth], frameOf({ high }))),
      most = (a, b, by = 0) => {
        let off = 0; // of the inner part of the picture; by: so many pixels further to the right in a
        for (let y = 100; y < SIZE - 100; y++)
          for (let x = 100; x < SIZE - 100; x++)
            for (let k = 0; k < 3; k++) off = Math.max(off, Math.abs(a[4 * (y * SIZE + x + by) + k] - b[4 * (y * SIZE + x) + k]));
        return off;
      };
    const [plain, odd, half, printed] = [
        await worn(),
        await worn({ ...print, pattern: 'none' }),
        await worn({ pattern: 'flowers' }),
        await worn(print),
      ],
      near = await seen(plain, 0.2),
      flowers = await seen(printed, 0.2);
    check(
      most(await seen(odd, 0.2), near) === 0 && most(await seen(half, 0.2), near) === 0 && most(flowers, near) > 0.1,
      'fabric with a print that is not known, or without its colour, is plain to the last bit',
    );
    // 48 pixels to the side
    const moved = most(await seen(printed, 0.2, 0.025), flowers, 48);
    check(
      moved < 0.06,
      `a print stays on the fabric when that moves: ${f(moved, 3)} off at most, of ${f(most(flowers, near), 2)} between the colours`,
    );
    // one repeat is seven pixels wide, and then the sheet moves by a third of a pixel
    const [small, next] = [await seen(printed, 8, 0), await seen(printed, 8, 8 / SIZE / 3)],
      middle = (p) => [0, 1, 2].map((k) => p[4 * ((SIZE / 2) * SIZE + SIZE / 2) + k]),
      flicker = Math.max(...middle(small).map((v, k) => Math.abs(v / middle(next)[k] - 1)));
    check(flicker < 0.03, `from afar it is an even colour and does not flicker: ${f(100 * flicker, 1)} % when it moves by a third of a pixel`);
    [plain, odd, half, printed].forEach((c) => c.destroy());
  }
  {
    // sewn fabric: a sheet of 10 by 10 cm with a seam from top to bottom, and the same without one
    const N = 11,
      points = Float32Array.from({ length: 3 * N * N }, (_, i) => [((i / 3) | 0) % N, (i / 3 / N) | 0, 5][i % 3] / 100 - 0.05),
      faces = Uint32Array.from({ length: (N - 1) ** 2 }, (_, i) => i + ((i / (N - 1)) | 0)).reduce((all, a) => (all.push(a, a + 1, a + N + 1, a, a + N + 1, a + N), all), []),
      sheet = { points, faces: Uint32Array.from(faces) },
      seam = [0, ...Array.from({ length: N }, (_, k) => [0, 100 * k - 500, 0]).flat()],
      worn = (...lines) => kit.createFabric(device, OPTIONS, { ...sheet, parts: [['cotton', '#ffffff', 0, faces.length / 3, null, { colour: '#00ff00', lines }]] }),
      both = [await worn(seam), await worn()],
      found = [];
    for (const cloth of both) {
      const p = await picture([cloth], frameOf({ high: 0.06 })),
        green = [];
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (p[4 * (y * SIZE + x) + 1] > 2 * p[4 * (y * SIZE + x)]) green.push((1000 * ((x + 0.5) / SIZE - 0.5)) * 0.06);
      found.push(green);
    }
    const [beside, none] = found,
      where = beside.map(Math.abs);
    check(
      beside.length > 200 && Math.min(...where) > 3.4 && Math.max(...where) < 4.6 && none.length === 0,
      `stitches run ${f(where.reduce((a, b) => a + b, 0) / where.length, 1)} mm beside a seam, and nowhere without one: ${beside.length} and ${none.length} pixels of thread`,
    );
    both.forEach((c) => c.destroy());
  }
  {
    // red cloth close behind white cloth, whichever is drawn first; and faces that belong to no part leave no hole
    const two = (order) => ({
      points: Float32Array.of(
        ...flat.points,
        ...flat.points.map((v, i) => (i % 3 === 2 ? -0.004 : v)),
        ...flat.points.map((v, i) => (i % 3 === 2 ? 0.01 : v)),
      ),
      faces: Uint32Array.from([0, 4, 8].flatMap((first) => [...flat.faces].map((i) => i + first))),
      parts: order.map((k) => ['linen', ['#ffffff', '#ff0000'][k], 2 * k, 2 * k + 2]),
    });
    const seen = [];
    for (const order of [
      [0, 1],
      [1, 0],
    ]) {
      const pair = await kit.createFabric(device, OPTIONS, two(order));
      seen.push(await picture([pair], frameOf({ high: 0.12 })));
      pair.destroy();
    }
    const white = await kit.createFabric(device, OPTIONS, { ...flat, parts: [['linen', '#ffffff', 0, 2]] });
    const alone = await picture([white], frameOf({ high: 0.12 }));
    white.destroy();
    const red = (pic) => pic.reduce((n, v, i) => n + (i % 4 === 0 && v > 1.2 * pic[i + 1] + 0.02), 0);
    check(
      changed(seen[0], seen[1]) === 0 && red(seen[0]) === 0 && measured(seen[0]).n === measured(alone).n,
      `cloth behind cloth is not seen, whichever is drawn first (${changed(seen[0], seen[1])} pixels, ${red(seen[0])} red), and what belongs to no part covers nothing (${measured(seen[0]).n} pixels of ${measured(alone).n})`,
    );
  }
  const dryCloth = measured(await picture([cloth], frameOf({ high: 0.12 })));
  cloth.values({ wet: 1 });
  const wetCloth = measured(await picture([cloth], frameOf({ high: 0.12 })));
  const blue = ({ mean }) => mean[2] / mean[0];
  check(
    wetCloth.light < 0.8 * dryCloth.light && blue(wetCloth) > 1.03 * blue(dryCloth),
    `wet linen is darker, ${f(wetCloth.light)} against ${f(dryCloth.light)}, and fuller in colour: ${f(blue(wetCloth), 2)} times as much blue as red against ${f(blue(dryCloth), 2)}`,
  );
  {
    // bright drops stand only on cloth that holds no more water, and none smaller than a pixel is drawn
    const bright = async (wet, high) => {
      cloth.values({ wet });
      const seen = await picture([cloth], frameOf({ high })),
        light = Array.from({ length: seen.length / 4 }, (_, i) => (seen[4 * i + 3] > 0.99 ? seen[4 * i + 1] : 0)).filter((v) => v > 0),
        usual = light.toSorted((a, b) => a - b)[light.length >> 1];
      return (100 * light.filter((v) => v > 3 * usual).length) / light.length;
    };
    const [soaked, damp, far] = [await bright(1, 0.1), await bright(0.8, 0.1), await bright(1, 0.6)];
    check(
      soaked > 0.01 && soaked < 3 && damp === 0 && far === 0,
      `small bright drops stand on ${f(soaked, 2)} % of soaked cloth, none on damp cloth (${damp}) and none from afar (${far})`,
    );
    cloth.values({ wet: 1 });
  }

  {
    // the same from the card, as clothes that are simulated there
    cloth.values({ wet: 0 });
    const looks = (part) => picture([part], frameOf({ high: 0.12 })),
      own = await looks(cloth),
      card = device.createBuffer({ size: 256, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(card, 32, Float32Array.from([0, 1, 2, 3].flatMap((i) => [...flat.points.subarray(3 * i, 3 * i + 3), 0, 0, 1])));
    const there = await kit.createFabric(device, OPTIONS, {
      ...flat,
      drawn: { buffer: card, offset: 32, size: 96 },
      wet: { buffer: card, offset: 128, size: 16 },
    });
    there.around([0, 0, 0], 0.08);
    const same = measured(await looks(there)),
      soaked = device.queue.writeBuffer(card, 128, Float32Array.of(1, 1, 1, 1)) || measured(await looks(there));
    check(
      same.n === measured(own).n && Math.abs(same.light / measured(own).light - 1) < 1e-3 && Math.abs(soaked.light / wetCloth.light - 1) < 1e-3,
      `fabric can be drawn from a buffer that others fill: ${f(same.light)} as before (${f(measured(own).light)}), wet ${f(soaked.light)} (${f(wetCloth.light)})`,
    );
    there.look(0, { thread: 0 });
    check(measured(await looks(there)).light > 0, 'and a fabric without threads, like felt, is drawn as well');
    there.destroy();
  }

  // 7. together in one open pass, each in the shadow of the other
  cloth.values({ wet: 0 });
  const casters = [body.cast, cloth.cast],
    see2 = (parts, casters) => picture(parts, frameOf({ high: 0.12, casters }));
  // a small cloth above the ball, on the way to the lamp: its shadow falls on the upper right
  cloth.points(flat.points.map((v, i) => [0.4 * v + 0.045, 0.4 * v + 0.04, 0.05][i % 3]));
  const onSkin = (x, y) => x > 0.17 && x < 0.38 && y > 0.17 && y < 0.38,
    free = measured(await see2([body]), onSkin),
    under = measured(await see2([body, cloth], casters), onSkin);
  check(under.light < 0.6 * free.light, `cloth throws its shadow on skin: ${f(under.light)} against ${f(free.light)}`);
  // under loose hair or a net half of the light comes through everywhere. It is no edge of a shadow, so skin does not get redder there
  const strips = Array.from({ length: 60 }, (_, k) => [-0.06 + 0.002 * k, -0.059 + 0.002 * k]),
    net = await kit.createFabric(device, OPTIONS, {
      points: Float32Array.from(strips.flatMap(([a, b]) => [a, -0.06, 0.07, b, -0.06, 0.07, b, 0.06, 0.07, a, 0.06, 0.07])),
      faces: Uint32Array.from(strips.flatMap((_, k) => [0, 1, 2, 0, 2, 3].map((v) => v + 4 * k))),
      parts: [['cotton', '#ffffff', 0, 120]],
    }),
    fromFront = { light: { to: [0, 0, 1], around: [0, 0, 0] }, high: 0.12 },
    within = (x, y) => Math.hypot(x, y) < 0.3,
    bareSkin = measured(await picture([body], frameOf(fromFront)), within),
    netted = measured(await picture([body], frameOf({ ...fromFront, casters: [net.cast] })), within);
  check(
    netted.light < 0.75 * bareSkin.light && netted.light > 0.3 * bareSkin.light && Math.abs(netted.redness / bareSkin.redness - 1) < 0.02,
    `loose shade takes ${f(100 * (1 - netted.light / bareSkin.light), 0)} % of the light and changes the colour of skin by ${f(100 * (netted.redness / bareSkin.redness - 1), 1)} %`,
  );
  net.destroy();
  let told = null;
  await picture([body], frameOf({ high: 0.12, casters: [(pass, given) => (told = given)] }));
  check(told.matrix.length === 16 && told.length === 16, 'who throws a shadow is told { matrix }, and for a while still the 16 numbers themselves');
  const wrapped = casters.map((cast) => (pass, matrix) => cast(pass, { matrix: Array.from(matrix) })),
    same = await see2([body, cloth], wrapped);
  check(changed(same, await see2([body, cloth], casters)) === 0, 'the matrix of a shadow map may also come as { matrix }, as NeuralHome gives it');
  // a large one behind it: the shadow of the ball falls to the lower left
  cloth.points(flat.points.map((v, i) => (i % 3 === 2 ? -0.06 : 1.6 * v)));
  const onCloth = (x, y) => Math.hypot(x + 0.71, y + 0.77) < 0.12,
    bare = measured(await see2([cloth]), onCloth),
    shaded = measured(await see2([body, cloth], casters), onCloth);
  check(shaded.light < 0.6 * bare.light, `and skin on cloth: ${f(shaded.light)} against ${f(bare.light)}`);
  cloth.destroy();
  for (const [format, depth] of [
    ['bgra8unorm', 'depth32float'],
    ['rgba8unorm', 'depth24plus-stencil8'],
  ]) {
    const other = await kit.createCharacter(device, { format, depth, samples: 4 }, ball(0.03, 'skin', [0, 0, 0], 24));
    other.destroy();
  }
  {
    // the picture of a page, with the textures that createScreen makes for it
    const canvas = { clientWidth: 90, clientHeight: 60 },
      screen = kit.createScreen(device, canvas, OPTIONS),
      size = screen.begin(1 / 60, { eye: [0, 0, 1], ahead: [0, 0, -1] }),
      shown = device.createTexture({ size: [size.width, size.height], format: OPTIONS.format, usage: GPUTextureUsage.RENDER_ATTACHMENT }),
      e = device.createCommandEncoder(),
      frame = { ...frameOf({ high: 0.12 }), ...size };
    body.prepare(e, frame);
    const pass = e.beginRenderPass(screen.pass(shown));
    body.draw(pass, frame);
    pass.end();
    device.queue.submit([e.finish()]);
    screen.done(1 / 60);
    await device.queue.onSubmittedWorkDone();
    check(
      canvas.width === size.width && size.width >= 90 && screen.fit.scale === 1,
      `a page can leave the size of its picture to the kit: ${size.width} x ${size.height}`,
    );
    screen.destroy();
    shown.destroy();
  }
  check(!faults.length, `no complaint from the graphics card ${faults[0] || ''}`);

  // 8. time
  if (timing) {
    const big = 1024,
      frame = frameOf({ high: 0.055, size: big }),
      T = GPUTextureUsage,
      Q = GPUBufferUsage,
      screen = { ...OPTIONS, format: 'bgra8unorm' },
      tested = await kit.createCharacter(device, screen, mesh);
    const texture = (format, sampleCount) => device.createTexture({ size: [big, big], format, sampleCount, usage: T.RENDER_ATTACHMENT }),
      many = texture('bgra8unorm', 4),
      one = texture('bgra8unorm', 1),
      depth = texture('depth24plus', 4);
    const query = device.createQuerySet({ type: 'timestamp', count: 2 }),
      buffer = device.createBuffer({ size: 16, usage: Q.QUERY_RESOLVE | Q.COPY_SRC });
    const time = async (parts, rounds = 24) => {
      const all = [];
      for (let k = 0; k < rounds; k++) {
        const read = device.createBuffer({ size: 16, usage: Q.MAP_READ | Q.COPY_DST }),
          e = device.createCommandEncoder();
        for (const p of parts) p.prepare(e, frame);
        const pass = e.beginRenderPass({
          colorAttachments: [
            { view: many.createView(), resolveTarget: one.createView(), loadOp: 'clear', storeOp: 'discard', clearValue: [0, 0, 0, 1] },
          ],
          depthStencilAttachment: { view: depth.createView(), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 },
          timestampWrites: { querySet: query, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 },
        });
        for (const p of parts) p.draw(pass, frame);
        pass.end();
        e.resolveQuerySet(query, 0, 2, buffer, 0);
        e.copyBufferToBuffer(buffer, 0, read, 0, 16);
        device.queue.submit([e.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const [a, b] = new BigUint64Array(read.getMappedRange());
        all.push(Number(b - a) / 1e6);
        read.destroy();
      }
      return all.sort((a, b) => a - b)[rounds >> 1];
    };
    const covered = Math.PI * (0.03 / 0.055) ** 2 * big * big,
      took = {},
      kinds = {
        'dry, cheap light spread': [{}, { learned: false }],
        'dry, network': [{}, {}],
        'sweat 1, network': [{ sweat: 1 }, {}],
        'wet 1, network': [{ wet: 1 }, {}],
        'wet 1 and water that runs': [{ wet: 1, runs: 1 }, {}],
        'wet 1, nothing runs': [{ wet: 1, runs: 0 }, {}],
        'cold 1, network': [{ cold: 1 }, {}],
      };
    for (const [name, [values, given]] of Object.entries(kinds)) {
      tested.values({ ...rest, ...values });
      tested.look({ tone: 0.35, learned: true, ...given });
      took[name] = await time([tested]);
    }
    // hair as heavy as that of a finished character
    // in a real picture the card has other work too and runs at its full speed, so it gets some first
    const busy = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: {
        module: device.createShaderModule({
          code: `@group(0) @binding(0) var<storage, read_write> x: array<f32>;
            @compute @workgroup_size(64) fn go(@builtin(global_invocation_id) i: vec3u) { var v = f32(i.x); for (var k = 0; k < 900; k++) { v = sin(v) * 1.01 + cos(v * 0.3); } x[i.x & 1023] = v; }`,
        }),
      },
    });
    const work = device.createBindGroup({
      layout: busy.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: device.createBuffer({ size: 4096, usage: Q.STORAGE }) } }],
    });
    const mane = await kit.createCharacter(device, screen, wig({ guides: 440, count: 14000, points: 24, long: 0.3 })),
      moving = [];
    for (let k = 0; k < 40; k++) {
      const read = device.createBuffer({ size: 16, usage: Q.MAP_READ | Q.COPY_DST }),
        e = device.createCommandEncoder();
      const first = e.beginComputePass();
      first.setPipeline(busy);
      first.setBindGroup(0, work);
      first.dispatchWorkgroups(3000);
      first.end();
      mane.pose(about(0.3 * Math.sin(k / 5)));
      mane.hair.look({ width: 0.01 }); // so that every strand is needed
      mane.hair.ready(e, { ...frame, dt: 1 / 60, hairTimes: { querySet: query, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 } }, 0.001);
      e.resolveQuerySet(query, 0, 2, buffer, 0);
      e.copyBufferToBuffer(buffer, 0, read, 0, 16);
      device.queue.submit([e.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const [a, b] = new BigUint64Array(read.getMappedRange());
      if (k > 3) moving.push(Number(b - a) / 1e6);
      read.destroy();
    }
    took['hair: 440 guides, 14,000 strands move'] = moving.sort((a, b) => a - b)[moving.length >> 1];
    mane.destroy();
    const cost = ((took['dry, network'] - took['dry, cheap light spread']) * 1e6) / covered / 3;
    say(`     time for ${(covered / 1e6).toFixed(2)} million pixels of skin, 3 lights, shadows, 4 samples at the edges:`);
    for (const [name, ms] of Object.entries(took)) say(`       ${name.padEnd(40)}${ms.toFixed(1)} ms`);
    say(`     the network costs ${cost.toFixed(2)} ns more for each pixel and light than the cheap way`);
    check(took['dry, network'] > 0, 'time is measured');
    tested.destroy();
  } else say('     this browser does not tell the time of the graphics card');
  return { ok, lines };
}
