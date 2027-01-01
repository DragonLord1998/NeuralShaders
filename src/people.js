// Who there is, and what each of them is made of. Every page of the series asks here, so what is changed for somebody is changed everywhere: a new picture of skin, another
// colour of hair, or somebody new. How they are drawn (lips.js, flaws.js, brows.js and the like) is the same everywhere anyway, as createCharacter does it.
import { readCharacter } from './glb.js';

const beside = (path) => new URL(`../${path}`, import.meta.url).href,
  ENGINE = '../NeuralCharacterEngine/examples/'; // the free characters lie in that repo, next to this one

// file: the .glb; hair: its colour, if not the one in the file; all else as loadCharacter takes it. loadCharacter(PEOPLE.alex.file, PEOPLE.alex) is all it needs
export const PEOPLE = {
  alex: {
    file: beside(`${ENGINE}alex.glb`),
    shape: beside('shapes/alex.shape'),
    maps: beside('maps/alex.jpg'),
    pictures: { skin: beside('maps/alex_colour.jpg') },
    fine: { url: beside('maps/alex_face.jpg'), at: [0.609375, 0.2099609375, 0.28125, 0.45703125] }, // see tools/alex_face.py
    tone: 0.195, // of the skin in that picture
    roots: beside('shapes/alex.roots'), // see tools/roots.mjs
    hair: '#2e1d14', // the file says nearly black; brown goes with the eyebrows
  },
  sam: { file: beside(`${ENGINE}sam.glb`), shape: beside('shapes/sam.shape') },
};

/* For pages that load files in their own way.
   get: (address) -> a promise of its bytes, or of null if it is not to be had. Only the .glb must come, without the others somebody is drawn with less.
   Gives { file, given }: the bytes of the .glb, and what readCharacter(file, given) wants besides */
export async function filesOf(name, get) {
  if (!Object.hasOwn(PEOPLE, name)) throw Error(`nobody is called ${name}`);
  const { file, shape, maps, pictures = {}, fine, roots, hair, tone } = PEOPLE[name],
    some = async (address) => {
      const data = address && (await Promise.resolve(get(address)).catch(() => null));
      return data ? whole(data) : null;
    },
    [body, form, drawn, near, grown, ...others] = await Promise.all([get(file), some(shape), some(maps), some(fine?.url), some(roots), ...Object.values(pictures).map(some)]);
  if (!body) throw Error(`${file.split('/').pop()} could not be loaded. It lies in NeuralCharacterEngine, which has to stand beside this folder.`);
  return {
    file: whole(body),
    given: {
      shape: form,
      maps: drawn,
      fine: near && { bytes: near, at: fine.at },
      pictures: Object.fromEntries(Object.keys(pictures).flatMap((part, i) => (others[i] ? [[part, others[i]]] : []))),
      hair,
      roots: grown,
      tone,
    },
  };
}
// an ArrayBuffer, also if somebody hands over a view of one
const whole = (data) => (ArrayBuffer.isView(data) ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data);

/** the same, read: { mesh, file } */
export async function readPerson(name, get) {
  const { file, given } = await filesOf(name, get);
  return { mesh: readCharacter(file, given), file };
}
