// The network of light_spread.wgsl.js, worked out once at the start and laid down in a table: every lamp on every point of skin asks it, and two looks into a
// table cost a small part of that. Only what the network adds to its soft step is in there, because that is smooth everywhere; the step itself is worked out as before.
import { lightSpread } from './light_spread.wgsl.js';
import { shader } from './stage.js';

const [COS, CURVE, THICK, BLOOD] = [48, 24, 24, 6]; // places in the table; blood lies behind thick, along the third side

const places = /* wgsl */ `
fn softStep(cos: f32, curve: f32) -> f32 { let k = clamp(curve * 0.001, 0, 0.6); let w = 0.02 + 0.9 * k / (k + 1); return 0.5 * (cos + sqrt(cos * cos + w * w)); }
`;
const fill =
  // The table keeps what lies below 0 too: cut off there it would not be smooth.
  lightSpread.replace('return max(', 'return uncut(') +
  places +
  /* wgsl */ `
@group(0) @binding(0) var table: texture_storage_3d<rgba16float, write>;
fn uncut(all: vec3f, least: vec3f) -> vec3f { return all; }
@compute @workgroup_size(4, 4, 8) fn fill(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= textureDimensions(table))) { return; }
  let cos = f32(id.x) / ${COS - 1} * 2 - 1; let q = 0.8 * f32(id.y) / ${CURVE - 1}; let curve = 1000 * 0.15 * q / (1 - q);
  let thick = 0.0006 - log(max(f32(id.z % ${THICK}u) / ${THICK - 1}, 1e-9)) / 500; let blood = f32(id.z / ${THICK}u) / ${BLOOD - 1} * 2 - 1;
  textureStore(table, id, vec4f(spreadLearned(cos, curve, thick, blood) - softStep(cos, curve), 1));
}
`;
// Instead of lightSpread, for a page that has spreadTable (texture_3d<f32>) and grainSampler (linear). The network itself is spreadNetwork there.
export const lightSpreadLooked =
  lightSpread.replace('fn spreadLearned', 'fn spreadNetwork') +
  places +
  /* wgsl */ `
fn spreadLearned(cos: f32, curve: f32, thick: f32, blood: f32) -> vec3f {
  let k = clamp(curve * 0.001, 0, 0.6); let b = (clamp(blood, -1, 1) * 0.5 + 0.5) * ${BLOOD - 1}; let low = min(floor(b), ${BLOOD - 2});
  let at = vec3f((clamp(cos, -1, 1) * 0.5 + 0.5) * ${COS - 1} + 0.5, k / (k + 0.15) / 0.8 * ${CURVE - 1} + 0.5, exp(-max(thick - 0.0006, 0) * 500) * ${THICK - 1} + 0.5 + low * ${THICK}) / vec3f(${COS}, ${CURVE}, ${THICK * BLOOD});
  let one = textureSampleLevel(spreadTable, grainSampler, at, 0).rgb; let two = textureSampleLevel(spreadTable, grainSampler, at + vec3f(0, 0, ${1 / BLOOD}), 0).rgb;
  return max(softStep(cos, curve) + mix(one, two, b - low), vec3f(0));
}
`;

export async function spreadTable(device) {
  const table = device.createTexture({
    size: [COS, CURVE, THICK * BLOOD],
    dimension: '3d',
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const pipeline = await device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: await shader(device, fill, 'table of the light in skin') },
    }),
    encoder = device.createCommandEncoder(),
    pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: table.createView() }] }));
  pass.dispatchWorkgroups(COS / 4, CURVE / 4, (THICK * BLOOD) / 8);
  pass.end();
  device.queue.submit([encoder.finish()]);
  return table;
}
