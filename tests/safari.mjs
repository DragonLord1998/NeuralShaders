// What Safari refuses although it is allowed. It cannot be started here, so this reads the shaders. node tests/safari.mjs
import { readdirSync, readFileSync } from 'node:fs';

const src = new URL('../src/', import.meta.url),
  wrong = [];
let seen = 0;
for (const name of readdirSync(src).filter((n) => n.endsWith('.js')))
  // A fragment shader that returns a bare @builtin (sample_mask, frag_depth): Safari takes the number for the colour at location 0,
  // "color target pixel format ... is incompatible with shader output data type" (ShaderModule::parseFragmentReturnType in WebKit). In a struct it does not.
  for (const [, fn, out = ''] of readFileSync(new URL(name, src), 'utf8').matchAll(/@fragment\s+fn\s+(\w+)\s*\([^{]*?\)\s*(?:->\s*([^{]+?))?\s*\{/g)) {
    seen++;
    if (/^@builtin/.test(out)) wrong.push(`${name}: ${fn} returns ${out}`);
  }
if (seen < 10) wrong.push(`only ${seen} fragment shaders found`);
console.log(wrong.length ? `FAILED\n${wrong.join('\n')}` : `ok: ${seen} fragment shaders, none that Safari takes for a wrong colour`);
process.exit(wrong.length ? 1 : 0);
