// The relief of muscles that pull: the grooves between them and beside them, as a picture of which way the skin leans. NeuralBody makes it and tells how much
// of it shows at each point. It is light only, the skin itself stays where it is.

// How far the skin has turned towards the sun, as a cosine, where the relief has its full share of sunlight. Any less and the edge of the shade looks cut.
const FULL = 0.7;

// Needs scene, reliefMap, grainSampler and the constants RELIEF and MIRRORED. x, y, z: the axes of the file as they are turned here; aside: which side of the body, by
// its sign; much: 0 none, 1 all of it. The picture leans along those axes, and 1 in it is a slope of a half.
// RELIEF is set when a pipeline is made: without it nothing is looked up, and the shader is the one it would be without a relief.
export const leaning = /* wgsl */ `
override RELIEF = false;
override MIRRORED = false;   // both sides of the body have the same places in the picture; it shows the left one
fn leaning(normal: vec3f, x: vec3f, y: vec3f, z: vec3f, aside: f32, uv: vec2f, much: f32) -> vec3f {
  let n = normalize(normal);
  if (!RELIEF) { return n; }
  let way = textureSample(reliefMap, grainSampler, uv).xyz * vec3f(select(1.0, sign(aside), MIRRORED), 1, 1) * 0.5 * much;
  return select(n, normalize(n - x * way.x - y * way.y - z * way.z), much > 0);
}
// The way to the sun for skin that leans. The shadow map knows the skin only as it is, so the sun ends where that turns away; a slope that leans towards the sun
// would still be bright there and break off. So close to that edge the sun is moved until the slope gets what the skin has without a relief.
fn sunOver(plain: vec3f, leant: vec3f, much: f32) -> vec3f {
  let sun = scene.sun.xyz;
  if (!RELIEF) { return sun; }
  let c = dot(plain, sun); let less = (dot(leant, sun) - c) * (1 - smoothstep(0.0, ${FULL}, c));
  return select(sun, normalize(sun - leant * less), much > 0);
}
`;

// size: a power of two; data: size x size x 4 bytes, each -127 to 127 (the fourth is not used), the first row at v = 0. Smaller pictures of it follow, for skin that is far away.
export function reliefTexture(device, { size, data }) {
  const levels = 1 + Math.log2(size);
  if (!Number.isInteger(levels) || data.length !== 4 * size * size) throw Error(`a relief of ${size} x ${size} cannot have ${data.length} numbers`);
  const texture = device.createTexture({
    size: [size, size],
    format: 'rgba8snorm',
    mipLevelCount: levels,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  let now = new Int8Array(data.buffer, data.byteOffset, data.length); // bytes from a file may come without a sign
  for (let level = 0, side = size; level < levels; level++, side >>= 1) {
    device.queue.writeTexture({ texture, mipLevel: level }, now, { bytesPerRow: 4 * side }, [side, side]);
    now = halved(now, side);
  }
  return texture;
}

// each number the mean of four
function halved(data, side) {
  const half = side >> 1,
    out = new Int8Array(4 * half * half);
  for (let y = 0; y < half; y++)
    for (let x = 0; x < half; x++)
      for (let k = 0; k < 4; k++) {
        const o = 4 * (2 * y * side + 2 * x) + k;
        out[4 * (y * half + x) + k] = Math.round((data[o] + data[o + 4] + data[o + 4 * side] + data[o + 4 * side + 4]) / 4);
      }
  return out;
}
