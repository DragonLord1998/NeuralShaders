// Works out beforehand how round, thick and open the skin of characters is, so that pages need not do it: see src/shape_file.js.
//
//   npm run shapes                              for the example characters of NeuralCharacterEngine, which lies beside this folder: shapes/<name>.shape
//   node tools/shapes.mjs one.glb [one.shape]   for a character of your own
//   node tools/shapes.mjs --check               is what lies in shapes/ still right? npm test asks this. It changes nothing
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readCharacter } from '../src/glb.js';
import { shapeFile } from '../src/shape_file.js';

const here = path.resolve(import.meta.dirname, '..'),
  examples = path.join(here, '../NeuralCharacterEngine/examples'),
  shapes = path.join(here, 'shapes');
const made = (glb) => {
  const { buffer, byteOffset, length } = readFileSync(glb),
    file = buffer.slice(byteOffset, byteOffset + length);
  return shapeFile(file, readCharacter(file));
};

const [first, to] = process.argv.slice(2);
if (first && first !== '--check') {
  const out = to || first.replace(/\.glb$/i, '') + '.shape';
  writeFileSync(out, made(first));
  console.log(out);
} else if (!existsSync(examples)) {
  console.log(`${first ? 'skip' : 'nothing done'}: NeuralCharacterEngine, which has the characters, is not beside this folder`);
  process.exitCode = first ? 0 : 1;
} else {
  const names = readdirSync(examples)
    .filter((f) => f.endsWith('.glb'))
    .map((f) => f.slice(0, -4));
  let ok = true;
  for (const name of names) {
    const now = made(path.join(examples, `${name}.glb`)),
      file = path.join(shapes, `${name}.shape`);
    if (!first) {
      writeFileSync(file, now);
      console.log(`shapes/${name}.shape, ${Math.round(now.length / 1000)} kB`);
      continue;
    }
    const was = existsSync(file) ? new Uint8Array(readFileSync(file)) : new Uint8Array(0);
    ok &&= same(was, now);
    console.log(`${same(was, now) ? 'ok  ' : 'FAIL'} shapes/${name}.shape belongs to ${name}.glb${same(was, now) ? '' : ': run npm run shapes'}`);
  }
  for (const f of first ? readdirSync(shapes) : [])
    if (f.endsWith('.shape') && !names.includes(f.slice(0, -6))) {
      ok = false;
      console.log(`FAIL shapes/${f}: there is no such character any more`);
    }
  process.exitCode = ok ? 0 : 1;
}

// another version of Node.js may round the last place in another way
function same(a, b) {
  if (a.length !== b.length || a.subarray(0, 16).some((v, i) => v !== b[i])) return false;
  const [x, y] = [a, b].map((v) => new Uint16Array(v.slice(16).buffer));
  return x.every((v, i) => Math.abs(v - y[i]) < 3);
}
