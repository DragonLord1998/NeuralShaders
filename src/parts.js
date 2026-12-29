// What the parts of a mesh are made of, told by their names.
import { lashesOf } from './lashes.js';

const kindOf = (name, only) =>
  /lash/i.test(name)
    ? 'lashes'
    : /brow/i.test(name)
      ? 'fabric'
      : /eye(?!lid)|cornea|iris|sclera/i.test(name)
        ? 'eyes'
        : only || /skin|body|face|head|arm|hand|leg|foot|ear|lip|nail/i.test(name)
          ? 'skin'
          : 'fabric';

// kinds: { name: 'skin' | 'eyes' | 'fabric' | 'lashes' } where the name does not tell. Gives { name, from, count, kind, lashes }; from and count as places in mesh.faces.
// wild: lashes grow unevenly, see lashes.js.
export function partsOf(mesh, kinds = {}, wild = false) {
  const { points, faces } = mesh,
    many = mesh.parts?.length || 0;
  const parts = (many ? mesh.parts : [['skin', 0, faces.length / 3]]).map(([name, from, to]) => ({
    name,
    from: 3 * from,
    count: 3 * (to - from),
    kind: kinds[name] || kindOf(name, many < 2),
  }));
  for (const p of parts)
    if (p.kind === 'lashes') {
      p.lashes = lashesOf({ points, faces }, p.from / 3, (p.from + p.count) / 3, wild);
      if (!p.lashes) p.kind = 'fabric'; // painted on a card, or whatever else
    }
  return parts;
}

// The faces without the lashes: these are no body, and would cover the lids.
export function bodyOf({ faces }, parts) {
  const solid = parts.filter((p) => p.kind !== 'lashes');
  return solid.length < parts.length ? Uint32Array.from(solid.flatMap((p) => Array.from(faces.subarray(p.from, p.from + p.count)))) : faces;
}
