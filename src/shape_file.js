// How round, thick and open the skin of a character is at each point, worked out beforehand and kept in a small file, so that a page need not do it before
// anybody can be seen. tools/shapes.mjs writes such files; readCharacter and loadCharacter take them.
//
// 16 bytes: "SHP1", how many points, and two sums over the .glb it belongs to. Then for each point three numbers of 16 bits: 1 / radius, thickness, openness.
import { shapeOf } from './mesh.js';
import { bodyOf, partsOf } from './parts.js';

const MARK = 0x31504853, // SHP1
  MOST = [1000, 0.1, 1]; // what the largest number stands for

// Two numbers that tell one file from another. Quick, not secret.
export function sumOf(file) {
  const words = new Uint32Array(file, 0, file.byteLength >> 2); // a .glb is as long as a whole number of words
  let a = 0x811c9dc5 ^ file.byteLength,
    b = 0x9e3779b9;
  for (let i = 0; i < words.length; i++) {
    a = Math.imul(a ^ words[i], 0x01000193);
    a ^= a >>> 15;
    b = Math.imul(b + words[i], 0x85ebca6b);
    b ^= b >>> 13;
  }
  return [a >>> 0, b >>> 0];
}

// file: the whole .glb, mesh: what readCharacter made of it. Gives the bytes of the shape file. Takes a second or two for a whole body
export function shapeFile(file, mesh) {
  const faces = bodyOf(mesh, partsOf(mesh)),
    shape = shapeOf({ points: mesh.points, faces, normals: mesh.normals }),
    n = shape.length / 4,
    out = new Uint8Array(16 + 6 * n),
    small = new Uint16Array(out.buffer, 16);
  new Uint32Array(out.buffer, 0, 4).set([MARK, n, ...sumOf(file)]);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) small[3 * i + k] = Math.round(65535 * Math.min(1, Math.max(0, shape[4 * i + k] / MOST[k])));
  return out;
}

// The other way round: four numbers for each of the n points, as createCharacter wants them in mesh.shape; null if this shape belongs to another file.
export function shapeIn(data, file, n) {
  const bytes = Uint8Array.from(new Uint8Array(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength));
  if (bytes.length !== 16 + 6 * n) return null;
  const head = new Uint32Array(bytes.buffer, 0, 4),
    small = new Uint16Array(bytes.buffer, 16),
    sum = sumOf(file);
  if (head[0] !== MARK || head[1] !== n || head[2] !== sum[0] || head[3] !== sum[1]) return null;
  const out = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[4 * i + k] = (small[3 * i + k] / 65535) * MOST[k];
  return out;
}
