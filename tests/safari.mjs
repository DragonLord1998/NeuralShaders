// What Safari refuses although it is allowed. It cannot be started here, so this reads the shaders and the pipelines. node tests/safari.mjs
import { readdirSync, readFileSync } from 'node:fs';

const src = new URL('../src/', import.meta.url),
  wrong = [];
let seen = 0;
for (const name of readdirSync(src).filter((n) => n.endsWith('.js')))
  // A fragment shader that returns a bare @builtin (sample_mask, frag_depth): Safari takes the number for the colour at location 0,
  // "color target pixel format ... is incompatible with shader output data type" (ShaderModule::parseFragmentReturnType in WebKit). In a struct it does not.
  for (const [, fn, out = ''] of readFileSync(new URL(name, src), 'utf8').matchAll(
    /@fragment\s+fn\s+(\w+)\s*\([^{]*?\)\s*(?:->\s*([^{]+?))?\s*\{/g,
  )) {
    seen++;
    if (/^@builtin/.test(out)) wrong.push(`${name}: ${fn} returns ${out}`);
  }
if (seen < 10) wrong.push(`only ${seen} fragment shaders found`);

// A constant given to a stage whose shader does not use it: Safari makes no pipeline (createLibrary in Pipeline.mm of WebKit, up to the release branch 7624).
// So a character is made on a card that is none: it only writes down which pipelines are asked for.
const asked = [];
const anything = () =>
  new Proxy(function () {}, {
    get: (_, name) => (name === 'then' ? undefined : name === Symbol.toPrimitive ? () => 0 : anything()),
    apply: () => anything(),
  });
const known = {
  limits: { maxTextureDimension2D: 8192, maxStorageBuffersPerShaderStage: 8, minUniformBufferOffsetAlignment: 256 },
  features: new Set(),
  createShaderModule: ({ code }) => ({ code, getCompilationInfo: async () => ({ messages: [] }) }),
  createBuffer: ({ size }) => ({ size, getMappedRange: () => new ArrayBuffer(size), unmap() {}, destroy() {} }),
  createRenderPipeline: (d) => (asked.push(d), anything()),
  createComputePipeline: (d) => (asked.push(d), anything()),
  createRenderPipelineAsync: async (d) => (asked.push(d), anything()),
  createComputePipelineAsync: async (d) => (asked.push(d), anything()),
};
const card = new Proxy(known, { get: (own, name) => own[name] ?? (name === 'then' ? undefined : anything()) });
const flags = new Proxy({}, { get: () => 1 });
for (const name of ['GPUBufferUsage', 'GPUTextureUsage', 'GPUShaderStage', 'GPUColorWrite', 'GPUMapMode']) globalThis[name] = flags;
globalThis.GPUTexture = class {};

// from the name of a function to the bracket that closes it
function wholeFunction(code, from) {
  let at = code.indexOf('{', from),
    open = 1;
  while (open && ++at < code.length) open += code[at] === '{' ? 1 : code[at] === '}' ? -1 : 0;
  return code.slice(from, at);
}
// all names that stand in a shader and in what it calls
function namesIn(code, entry) {
  const plain = code.replace(/\/\/.*$/gm, ''),
    functions = new Map([...plain.matchAll(/\bfn\s+(\w+)/g)].map((m) => [m[1], wholeFunction(plain, m.index + m[0].length)])),
    names = new Set([entry]);
  // going through a set also comes to what is added meanwhile
  for (const name of names) for (const [word] of (functions.get(name) || '').matchAll(/\w+/g)) names.add(word);
  return names;
}

const { createCharacter } = await import('../src/index.js');
const character = await createCharacter(
  card,
  { format: 'bgra8unorm' },
  {
    points: [0, 0, 0, 0.1, 0, 0, 0, 0.1, 0],
    faces: [0, 1, 2, 0, 2, 1],
    uv: [0, 0, 1, 0, 0, 1],
    maps: { width: 2, height: 2 },
    marks: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    parts: [
      ['skin', 0, 1],
      ['suit', 1, 2],
    ],
  },
);
character.values({ relief: { size: 2, data: new Uint8Array(16), mirrored: true } });
character.look({ bare: 1 });
await new Promise((done) => setTimeout(done, 50));
let given = 0;
for (const d of asked)
  for (const stage of [d.vertex, d.fragment, d.compute])
    for (const name of Object.keys(stage?.constants || {})) {
      given++;
      if (!namesIn(stage.module.code, stage.entryPoint).has(name)) wrong.push(`${stage.entryPoint} is given ${name} and does not use it`);
    }
if (given < 11) wrong.push(`only ${given} constants found in ${asked.length} pipelines`);
console.log(
  wrong.length
    ? `FAILED\n${wrong.join('\n')}`
    : `ok: ${seen} fragment shaders, none that Safari takes for a wrong colour; ${asked.length} pipelines, ${given} constants, all used where they are given`,
);
process.exit(wrong.length ? 1 : 0);
