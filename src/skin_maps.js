// Maps of the skin of one character, laid on by uv: how high it is, how rough, and how strongly it shines. They come as one picture:
//   red    height: 128 the skin itself, one step of 255 is 2.16 micrometres; pores and creases lie deeper, small hairs stand out
//   green  roughness: 149 is ordinary skin, half of that is half as rough
//   blue   how much of the lamp the surface throws back, apart from how rough it is: 128 is ordinary skin, 0 nothing, 255 twice as much
// tools/skin_maps.py makes that picture for Alex. Without one all of this stays out of the shader.

const HIGH = 0.00055, // metres from the lowest to the highest of 255 steps
  STEEP = 4e-5, // metres of height from one dot of the picture to the next that the slopes can hold
  ORDINARY = 149 / 255;

// Needs reliefOfSkin, surfaceOfSkin, grainSampler and the constant MAPPED, which is set when a pipeline is made.
// rise: metres that the skin rises from this pixel to the next one, to the right and down; lost: slopes too fine to be seen, squared; rough, shine: 1 is ordinary
export const skinMaps = /* wgsl */ `
override MAPPED = false;
struct SkinMaps { rise: vec2f, lost: f32, rough: f32, shine: f32 }
fn noMaps() -> SkinMaps { return SkinMaps(vec2f(0), 0, 1, 1); }
// home: the place on the body as it was made; much: 0 none of it, 1 all
fn mapsAt(uv: vec2f, home: vec3f, much: f32) -> SkinMaps {
  if (!MAPPED) { return noMaps(); }
  let size = vec2f(textureDimensions(reliefOfSkin)); let x = dpdx(uv) * size; let y = dpdy(uv) * size;
  let r = textureSample(reliefOfSkin, grainSampler, uv); let s = textureSample(surfaceOfSkin, grainSampler, uv);
  let slope = (r.xy * 255 - 128) / 127;   // from one dot to the next, in parts of STEEP
  let dots = (length(x) + length(y)) / max(length(dpdx(home)) + length(dpdy(home)), 1e-9);   // for each metre of skin
  let hidden = max(r.z - dot(slope, slope), 0) * pow(dots * ${STEEP}, 2);
  return SkinMaps(vec2f(dot(slope, x), dot(slope, y)) * ${STEEP} * much, hidden * much * much, mix(1.0, s.x / ${ORDINARY}, much), mix(1.0, s.y * 255 / 128, much));
}
`;

const paint = /* wgsl */ `
@group(0) @binding(0) var given: texture_2d<f32>;
@group(0) @binding(1) var evenly: sampler;
@vertex fn whole(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4 - 1, f32(i >> 1u) * 4 - 1, 0, 1); }
fn high(at: vec2i) -> f32 { let size = vec2i(textureDimensions(given)); return textureLoad(given, (at + size) % size, 0).r * ${HIGH / STEEP}; }
// Slopes, and their square, which tells later how much of them a smaller picture has lost.
@fragment fn slopes(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = vec2i(at.xy);
  let s = clamp(vec2f(high(p + vec2i(1, 0)) - high(p - vec2i(1, 0)), high(p + vec2i(0, 1)) - high(p - vec2i(0, 1))) / 2, vec2f(-1), vec2f(1));
  return vec4f((s * 127 + 128) / 255, dot(s, s), 1);
}
struct Half { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn corners(@builtin(vertex_index) i: u32) -> Half { let c = vec2f(f32(i & 1u), f32(i >> 1u)) * 2; return Half(vec4f(c * vec2f(2, -2) + vec2f(-1, 1), 0, 1), c); }
@fragment fn half(i: Half) -> @location(0) vec4f { return textureSample(given, evenly, i.uv); }
@fragment fn surface(i: Half) -> @location(0) vec4f { let c = textureSample(given, evenly, i.uv); return vec4f(c.g, c.b, 0, 1); }
`;

// given: { bytes, type } as a file holds it, or an image. Gives { relief, surface }, two textures with their smaller copies
export async function skinMapTextures(device, given) {
  const image = given.bytes ? await createImageBitmap(new Blob([given.bytes], { type: given.type }), { colorSpaceConversion: 'none' }) : given;
  const { TEXTURE_BINDING: READ, COPY_DST: FILL, RENDER_ATTACHMENT: PAINT } = GPUTextureUsage,
    module = device.createShaderModule({ code: paint, label: 'maps of the skin' }),
    make = (width, height, format, mipLevelCount) =>
      device.createTexture({ size: [width, height], format, mipLevelCount: mipLevelCount || 1 + Math.floor(Math.log2(Math.max(width, height))), usage: READ | FILL | PAINT }),
    pipe = (vertex, fragment, format) =>
      device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module, entryPoint: vertex },
        fragment: { module, entryPoint: fragment, targets: [{ format }] },
      });
  const { width, height } = image,
    file = make(width, height, 'rgba8unorm', 1),
    relief = make(width, height, 'rgba8unorm'),
    // roughness and shine change more slowly over the skin: half the size is enough
    surface = make(Math.max(1, width >> 1), Math.max(1, height >> 1), 'rg8unorm');
  device.queue.copyExternalImageToTexture({ source: image }, { texture: file }, [width, height]);
  const [slopes, first, halfRelief, halfSurface] = await Promise.all([
      pipe('whole', 'slopes', 'rgba8unorm'),
      pipe('corners', 'surface', 'rg8unorm'),
      pipe('corners', 'half', 'rgba8unorm'),
      pipe('corners', 'half', 'rg8unorm'),
    ]),
    evenly = device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
    encoder = device.createCommandEncoder();
  const onto = (pipeline, texture, level, from, fromLevel, smooth = true) => {
    const at = (t, baseMipLevel) => t.createView({ baseMipLevel, mipLevelCount: 1 }),
      pass = encoder.beginRenderPass({ colorAttachments: [{ view: at(texture, level), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: at(from, fromLevel) }, ...(smooth ? [{ binding: 1, resource: evenly }] : [])],
      }),
    );
    pass.draw(3);
    pass.end();
  };
  onto(slopes, relief, 0, file, 0, false);
  onto(first, surface, 0, file, 0);
  for (let level = 1; level < relief.mipLevelCount; level++) onto(halfRelief, relief, level, relief, level - 1);
  for (let level = 1; level < surface.mipLevelCount; level++) onto(halfSurface, surface, level, surface, level - 1);
  device.queue.submit([encoder.finish()]);
  file.destroy();
  return { relief, surface };
}
