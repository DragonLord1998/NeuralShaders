// The fuller lips of Alex: node tests/lips.mjs. Needs NeuralCharacterEngine beside this folder.
import { readFile } from 'node:fs/promises';
import { readCharacter } from '../src/glb.js';
import { fullerLips, lipMoves } from '../src/lips.js';
import { normalMaker } from '../src/mesh.js';

let ok = true;
const check = (fine, text) => {
  ok &&= fine;
  console.log(`${fine ? 'ok  ' : 'BAD '} ${text}`);
};
{
  let most = 0;
  for (const upper of [true, false])
    for (let out = 0; out < 24; out += 0.25)
      for (let down = 45; down < 78; down += 0.25)
        for (const [a, b] of [
          [out + 0.25, down],
          [out, down + 0.25],
        ])
          most = Math.max(most, Math.abs(lipMoves(a, b, 27, upper)[0] - lipMoves(out, down, 27, upper)[0]) / 0.25);
  check(most < 1, `the lips come forward without a step (${most.toFixed(2)} mm for each mm at most)`);
  check(
    [
      [21, 58, true],
      [21, 58, false],
      [0, 47, true],
      [0, 72, false],
    ].every(([out, down, upper]) => !lipMoves(out, down, 27, upper)[0]),
    'the corners of the mouth, the skin under the nose and the chin stay',
  );
}
const made = async (name) => {
  const file = await readFile(new URL(`../../NeuralCharacterEngine/examples/${name}.glb`, import.meta.url)).catch(() => null);
  if (!file) return null;
  const mesh = readCharacter(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)),
    part = (kind) => {
      const [, from, to] = mesh.parts.find((p) => p[0] === kind);
      return { name: kind, from: 3 * from, count: 3 * (to - from) };
    },
    { points: x, faces } = mesh,
    eyes = [...new Set(faces.subarray(part('eyes').from, part('eyes').from + part('eyes').count))],
    middle = (side) => {
      const own = eyes.filter((i) => x[3 * i] * side > 0);
      return [0, 1, 2].map((a) => own.reduce((s, i) => s + x[3 * i + a] / own.length, 0));
    },
    [l, r] = [middle(1), middle(-1)],
    face = { at: l.map((v, a) => (v + r[a]) / 2), apart: Math.hypot(...l.map((v, a) => v - r[a])) },
    points = Float32Array.from(x),
    normals = Float32Array.from(mesh.normals),
    shape = new Float32Array((4 * x.length) / 3).fill(0.5),
    done = fullerLips({ points, normals, faces }, [part('skin')], face, mesh.marks, [shape], normalMaker({ points: x, faces }));
  return { mesh, points, normals, face, done };
};
const alex = await made('alex'),
  sam = await made('sam');
if (!alex || !sam) {
  console.log('left out: NeuralCharacterEngine is not beside this folder');
  process.exit(ok ? 0 : 1);
}
{
  const { mesh, points, normals, face, done } = alex,
    x = mesh.points,
    far = [];
  let [most, crooked, outside] = [0, 0, 0];
  for (let i = 0; i < x.length; i += 3) {
    const by = Math.hypot(points[i] - x[i], points[i + 1] - x[i + 1], points[i + 2] - x[i + 2]) * 1000;
    most = Math.max(most, by);
    if (by) crooked = Math.max(crooked, Math.abs(Math.hypot(normals[i], normals[i + 1], normals[i + 2]) - 1));
    if (by && (Math.abs(x[i] - face.at[0]) > 0.0225 || x[i + 1] - face.at[1] < -0.075 || x[i + 1] - face.at[1] > -0.045)) outside++;
    // the middle of the red of the upper lip
    if (Math.abs(x[i] - face.at[0]) < 0.004 && Math.abs(face.at[1] - x[i + 1] - 0.0567) < 0.0012 && x[i + 2] - face.at[2] > 0.0235) far.push([mesh.normals[i + 1], normals[i + 1]]);
  }
  check(done && most > 1.5 && most < 4 && !outside, `Alex's lips come forward by ${most.toFixed(1)} mm at most, and nothing else moves`);
  check(crooked < 1e-3, 'normals stay one long');
  const [was, now] = [0, 1].map((k) => far.reduce((s, v) => s + v[k] / far.length, 0));
  check(far.length > 0 && was < -0.6 && now > was + 0.15, `the red of the upper lip looks less at the floor: ${was.toFixed(2)} before, ${now.toFixed(2)} now`);
}
check(!sam.done && sam.points.every((v, i) => v === sam.mesh.points[i]), "Sam's lips are round already and stay");
process.exit(ok ? 0 : 1);
