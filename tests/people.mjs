// Who there is, for every page: node tests/people.mjs. Needs NeuralCharacterEngine beside this folder.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PEOPLE, filesOf, readPerson } from '../src/people.js';

let ok = true;
const check = (fine, text) => {
  ok &&= !!fine;
  console.log(`${fine ? 'ok  ' : 'BAD '} ${text}`);
};
const addresses = ({ file, shape, maps, pictures, fine, roots }) => [file, shape, maps, roots, fine?.url, ...Object.values(pictures || {})].filter(Boolean),
  own = Object.values(PEOPLE).flatMap(addresses).filter((a) => !a.includes('NeuralCharacterEngine')),
  offers = JSON.parse(await readFile(new URL('../browser.json', import.meta.url))).files;
check(own.every((a) => existsSync(fileURLToPath(a))), `all ${own.length} files that lie here are there`);
check(own.every((a) => Object.values(offers).flat().some((f) => a.endsWith(`/${f}`))), 'and browser.json offers them');
check(await filesOf('toString', () => null).then(() => false, () => true), 'nobody comes by a name that is not known');
if (!existsSync(fileURLToPath(PEOPLE.alex.file))) {
  console.log('left out: NeuralCharacterEngine is not beside this folder');
  process.exit(ok ? 0 : 1);
}
const get = async (address) => new Uint8Array(await readFile(fileURLToPath(address))), // as NeuralStudio hands them over: a view, not a buffer
  alex = await readPerson('alex', get),
  { mesh } = alex;
check(mesh.shape && mesh.maps && mesh.fine?.at && mesh.pictures.skin.bytes.byteLength === (await get(PEOPLE.alex.pictures.skin)).length, 'Alex comes with shape, maps, picture and finer face');
check(mesh.hair.colour === PEOPLE.alex.hair && alex.file instanceof ArrayBuffer, 'and with brown hair, and the bytes of the file for others');
check(mesh.hair.roots && mesh.tone > 0, 'and with a root for every hair, and the tone of the skin');
check((await readPerson('sam', get)).mesh.shape, 'Sam comes as well');
const bare = await readPerson('alex', async (a) => (a.endsWith('.glb') ? get(a) : Promise.reject(Error('busy'))));
check(bare.mesh.points.length && !bare.mesh.maps && !bare.mesh.fine && !bare.mesh.hair.roots && bare.mesh.pictures.skin, 'without all but the .glb Alex still comes, with the picture in the file');
check(await readPerson('alex', async () => null).then(() => false, (e) => /alex\.glb/.test(e.message)), 'without the .glb it says so');
process.exit(ok ? 0 : 1);
