// Beads and chance for moisture.wgsl.js, laid down once in a small table. Worked out for every pixel they are the dearest part of wet skin: each bead asks
// eight places around it for chance, each wave four.
import { moistureWith } from './moisture.wgsl.js';

const SIZE = 256, // both layers, in texels
  CELLS = 32, // the first layer holds beads for so many times so many cells, a cell for each bead
  WIDEST = 0.36, // radius of the largest beads that are asked for, in cells
  PER = SIZE / CELLS;

// Layer 0, for each texel the bead it may belong to: how far to its middle, in cells and 0.5 more (2 numbers), when it comes, its size; size 0: none.
// Beads never touch, so one for each texel is enough. Layer 1: chance.
export function waterNumbers() {
  let seed = 11;
  const chance = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
    round = (d) => d - CELLS * Math.round(d / CELLS); // the table goes on at its edges
  const wanted = Array.from({ length: 0.8 * CELLS * CELLS }, () => 0.45 + 0.55 * chance() ** 2).sort((a, b) => b - a),
    beads = [];
  for (const size of wanted)
    for (let turn = 0; turn < 60; turn++) {
      const x = CELLS * chance(),
        y = CELLS * chance();
      if (beads.some((b) => Math.hypot(round(b.x - x), round(b.y - y)) < WIDEST * (b.size + size) + 1.3 / PER)) continue;
      beads.push({ x, y, size, when: chance() });
      break;
    }
  const table = new Uint8Array(4 * SIZE * SIZE * 2);
  for (const { x, y, size, when } of beads) {
    const reach = Math.ceil((WIDEST * size + 0.75 / PER) * PER) + 1;
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        const u = Math.floor(x * PER) + i,
          v = Math.floor(y * PER) + j,
          dx = x - (u + 0.5) / PER,
          dy = y - (v + 0.5) / PER;
        if (Math.hypot(dx, dy) > WIDEST * size + 0.75 / PER) continue; // half a texel's corner further than the bead reaches
        table.set(
          [dx + 0.5, dy + 0.5, when, size].map((t) => Math.round(255 * t)),
          4 * ((v & (SIZE - 1)) * SIZE + (u & (SIZE - 1))),
        );
      }
  }
  for (let i = 4 * SIZE * SIZE; i < table.length; i++) table[i] = 256 * chance();
  return table;
}

export function waterTable(device) {
  const table = device.createTexture({
    size: [SIZE, SIZE, 2],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({ texture: table }, waterNumbers(), { bytesPerRow: 4 * SIZE, rowsPerImage: SIZE }, [SIZE, SIZE, 2]);
  return table;
}

// Instead of moisture, for a page that has waterTable (texture_2d_array<f32>) and grainSampler (linear, repeating).
export const moistureLooked = moistureWith(/* wgsl */ `
fn dice(p: vec3f) -> vec3f { return textureLoad(waterTable, (vec2i(p.xy) + i32(p.z) * vec2i(37, 101)) & vec2i(${SIZE - 1}), 1, 0).xyz; }
fn waves(p: vec2f) -> f32 {
  let i = floor(p); let f = p - i;
  return textureSampleLevel(waterTable, grainSampler, (i + f * f * (3 - 2 * f) + 0.5) / ${SIZE}, 1, 0).r;
}

// Domes as if sprinkled on the surface. size: metres between them; wide: radius, as a share of that; high: height, as a share of the radius;
// grown 0..1: how many are there and how big they are. foot: metres a pixel covers; domes much smaller than that are left out.
// They are laid on along the three axes of the body. Where a surface turns from one to the next, those of the one shrink and those of the other grow.
fn domes(at: vec3f, normal: vec3f, size: f32, wide: f32, high: f32, grown: f32, foot: f32, seed: f32) -> Bumps {
  var out = Bumps(vec3f(0), 0);
  let seen = domesSeen(foot, wide * size);
  if (grown <= 0 || seen <= 0) { return out; }
  let q = at / size + seed * vec3f(3.7, 5.3, 7.9); let up = abs(normal); var all = vec4f(0);
  if (up.x > 0.5) { all += domesAlong(q.yz, normal.yzx, wide, grown).zxyw; }
  if (up.y > 0.5) { all += domesAlong(q.zx, normal.zxy, wide, grown).yzxw; }
  if (up.z > 0.5) { all += domesAlong(q.xy, normal, wide, grown); }
  let edge = min(all.w, 1.0);
  return Bumps(all.xyz * 2 * high * mix(0.55, 1.0, edge) * seen, edge * seen);
}
// xyz: the way to the middle of the dome, 1 at its edge; w: 0 outside .. 1. n.z: along the axis
fn domesAlong(q: vec2f, n: vec3f, wide: f32, grown: f32) -> vec4f {
  let texel = floor(q * ${PER}); let bead = textureLoad(waterTable, vec2i(texel) & vec2i(${SIZE - 1}), 0, 0);
  let when = bead.z * 0.75; let r = wide * smoothstep(0.5, 0.62, abs(n.z)) * bead.w * smoothstep(when, when + 0.35, grown);
  if (r < 0.02) { return vec4f(0); }
  let to = (texel + 0.5) / ${PER} + bead.xy - 0.5 - q; let side = vec3f(to, -dot(to, n.xy) / n.z) / r; let d = length(side);
  return select(vec4f(0), vec4f(side, 1 - smoothstep(0.82, 1.0, d)), d < 1);
}
`);
