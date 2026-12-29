// What no real skin is without: moles, freckles, small broken vessels, spots and the marks they leave, a scar, clogged pores, red and dull patches. They lie on top of
// whatever skin there is, with a picture of it or without, and change its colour, height and roughness together. Nothing is loaded: each is a place on the face as it
// was made, and all are painted once, on the graphics card, onto a picture that only the face has. Left and right have nothing in common.
import { frontOf } from './brows.js';
import { dice } from './groom.js';

const STEEP = 1.2e-4; // metres of height from one dot of the picture to the next that the slopes can hold
export const FLAW_KINDS = ['mole', 'freckle', 'vessel', 'spot', 'mark', 'scar', 'pore', 'patch', 'dry', 'wrinkle', 'shade', 'vein'];

/* Where they are. For eyes 56.4 mm apart: mm to the side from the middle of the face, + is the left of the person; mm down from the eyes.
   colour: what the light that comes back is multiplied with in its middle, high: mm, rough: times as rough */
const MOLES = [
  // across, down, half as wide as, high, colour
  [21.5, 41, 1.28, 0.22, [0.27, 0.15, 0.1]],
  [-33, 27.5, 0.81, 0, [0.32, 0.19, 0.13]],
  [-13.5, 79, 1.01, 0.1, [0.3, 0.18, 0.12]],
  [41, 63, 0.68, 0, [0.38, 0.23, 0.17]],
  [12, -31, 0.74, 0, [0.39, 0.25, 0.18]],
  [-45, 5, 0.88, 0.05, [0.34, 0.2, 0.14]],
  [22, 92, 1.2, 0.25, [0.3, 0.17, 0.11]],
  [-30, 76, 0.8, 0, [0.34, 0.21, 0.15]],
];
const SPOTS = [
  // across, down, half as wide as, high, how red
  [-9, 84, 1.3, 0.3, 1],
  [31, 71, 0.95, 0.18, 0.75],
  [-14, -27, 0.9, 0.18, 0.65],
];
const MARKS = [
  // what spots leave: across, down, half as wide as, how strong
  [-24, 64, 1.5, 0.75],
  [-28.5, 59, 1.1, 0.6],
  [19, 81, 1.4, 0.65],
  [36, 52, 1.2, 0.45],
  [-39, 45, 1.0, 0.5],
  [4, -36, 1.2, 0.4],
];
const PATCHES = [
  // across, down, half as wide as, how strong, colour
  [27, 32, 14, 0.75, [1.02, 0.76, 0.76]],
  [38, 45, 9, 0.5, [1.0, 0.8, 0.78]],
  [-31, 36, 12, 0.5, [1.02, 0.8, 0.8]],
  [-20, 47, 7, 0.45, [1.0, 0.78, 0.76]],
  [1.5, 35, 7, 0.6, [1.02, 0.74, 0.73]],
  [-5, 84, 9, 0.45, [1.0, 0.81, 0.8]],
  [15, -26, 13, 0.35, [1.03, 0.97, 0.83]],
  [-20, 62, 10, 0.35, [1.04, 0.97, 0.83]],
];
const DRY = [
  [-15, 53, 5, 1.22],
  [33, 57, 8, 1.15],
  [8, -10, 6, 1.18],
];

// Around the eyes, for the left one; the right one gets the same places, each a little off.
const WRINKLES = [
  // points (outwards from the middle of the face, down from the eyes), half as wide as, how deep
  [
    [
      [17.5, 6.2],
      [22, 8.4],
      [27, 9.3],
      [32.5, 8.7],
      [37.5, 5.8],
    ],
    0.42,
    0.1,
  ],
  [
    [
      [15, 7.6],
      [19.5, 11.2],
      [25, 13.2],
      [31, 12.9],
      [36.5, 9.9],
    ],
    0.5,
    0.12,
  ],
  [
    [
      [13.6, 9.6],
      [17.5, 14.4],
      [22.5, 17.3],
      [27.5, 18.2],
    ],
    0.6,
    0.1,
  ],
  [
    [
      [20, 10],
      [24, 11.4],
      [28.5, 11.4],
    ],
    0.3,
    0.06,
  ],
  [
    [
      [27, 15.2],
      [32, 14.9],
      [37, 12.4],
    ],
    0.36,
    0.06,
  ],
  [
    [
      [31, 10.9],
      [35, 9.5],
      [38.8, 6.8],
    ],
    0.3,
    0.06,
  ],
  [
    [
      [41, 0.8],
      [44.5, -0.4],
      [48, -2.4],
    ],
    0.34,
    0.06,
  ],
  [
    [
      [41, 3.6],
      [44.5, 4.3],
      [48.5, 4.8],
    ],
    0.36,
    0.07,
  ],
  [
    [
      [40.2, 6.4],
      [43.5, 8.2],
      [46.5, 10.6],
    ],
    0.32,
    0.06,
  ],
];
const SHADES = [
  // points, half as wide as, how strong, colour: the hollow beside the nose, thin skin under the lid, its red rim, the fold above, the outer corner
  [
    [
      [13, 7],
      [16, 12],
      [22, 16.8],
    ],
    5.6,
    1,
    [0.6, 0.52, 0.62],
  ],
  [
    [
      [17, 8],
      [24, 11],
      [33, 10],
      [38, 6.5],
    ],
    4.8,
    0.85,
    [0.58, 0.5, 0.6],
  ],
  [
    [
      [19.5, 5],
      [22.5, 6.2],
      [28, 6.6],
      [35, 5.2],
      [38, 3],
    ],
    1.5,
    0.7,
    [0.98, 0.68, 0.7],
    0.6,
  ],
  [
    [
      [14, -1],
      [15.2, -5.5],
      [20, -8.2],
    ],
    4.2,
    0.35,
    [0.74, 0.58, 0.56],
  ],
  [
    [
      [20, -7.4],
      [28, -8.6],
      [36, -6.2],
      [40, -1.5],
    ],
    2.6,
    0.25,
    [0.74, 0.58, 0.55],
  ],
  [
    [
      [38.5, 1],
      [42, 3],
    ],
    3.2,
    0.6,
    [0.78, 0.6, 0.6],
  ],
  // where little light gets in: the fold of the upper lid, and where the lashes of both lids stand
  [
    [
      [15.4, 0.8],
      [18, -2.8],
      [21, -5.4],
      [24.5, -6.95],
      [29, -7.3],
      [34, -6.3],
      [40, -4.9],
      [42.5, -3.8],
    ],
    1.0,
    1,
    [0.42, 0.27, 0.25],
  ],
  [
    [
      [17.6, -0.6],
      [20, -3.1],
      [23.5, -4.7],
      [27, -5.1],
      [32, -3.9],
      [36, -1.6],
      [39.6, 1.2],
      [42, 1.8],
    ],
    0.9,
    0.85,
    [0.42, 0.3, 0.28],
  ],
  [
    [
      [19, 5.1],
      [24, 6.5],
      [30, 6.3],
      [36, 4.9],
      [40, 2.8],
    ],
    0.8,
    0.5,
    [0.55, 0.4, 0.38],
  ],
  // The flesh in the inner corner is painted far too dark, so it is made lighter twice, and wet.
  [
    [
      [17.6, 3.7],
      [15.9, 3.9],
      [15.4, 4.9],
      [15.2, 6.4],
    ],
    1.5,
    1,
    [2, 1.55, 1.5],
    0.6,
  ],
  [
    [
      [17.6, 3.7],
      [15.9, 3.9],
      [15.4, 4.9],
      [15.2, 6.4],
    ],
    1.2,
    1,
    [2, 1.6, 1.55],
    0.7,
  ],
];
const VEINS = [
  [
    [
      [16, 14],
      [20, 15.4],
      [23, 18.6],
      [28, 20],
    ],
    0.6,
    0.7,
  ],
  [
    [
      [30, 17.6],
      [34, 15.6],
      [39, 15.4],
    ],
    0.5,
    0.6,
  ],
];

const mix = (a, b, t) => a + (b - a) * t;

/* A list of { kind, a, b, wide, soft, colour, much, high, rough, uneven, grain }, from a to b in metres on the skin; empty if there is no face to put them on.
   mesh: { points, normals, faces }, parts: those of skin, face: { at, apart } from the eyes, lips: for each point four numbers, the first how much it is lip */
export function flawsOf({ points: x, normals, faces }, parts, face, lips, { seed = 11, freckles = 190, pores = 230, vessels = 15 } = {}) {
  const mm = face.apart / 56.4, // metres
    m = mm,
    front = frontOf({ points: x, faces }, parts, face, { wide: 1.15, low: -2.6, high: 0.85 }),
    made = [],
    chance = dice(seed),
    either = () => 2 * chance() - 1,
    bell = () => (either() + either() + either()) / 1.7;
  const on = (across, down, close = false) => {
    const hit = front.find(face.at[0] + across * mm, face.at[1] - down * mm);
    if (!hit) return null;
    const sum = (v, n = 3, size = 3) => Array.from({ length: size }, (_, a) => hit.of.reduce((s, i, k) => s + hit.shares[k] * v[n * i + a], 0));
    const normal = sum(normals);
    if (normal[2] < 0.12 || (lips && sum(lips, 4, 1)[0] > 0.08)) return null;
    if (!close && Math.hypot((Math.abs(across) - 28.2) / 18, down / 10.5) < 1) return null; // the eyes
    return { at: sum(x), normal };
  };
  const put = (kind, across, down, wide, given) => {
    const place = on(across, down);
    if (!place) return null;
    const flaw = {
      kind,
      a: place.at,
      b: place.at,
      normal: place.normal,
      wide: wide * m,
      soft: 0.5,
      colour: [1, 1, 1],
      much: 1,
      high: 0,
      rough: 1,
      uneven: 0.25,
      grain: wide * m,
      ...given,
    };
    made.push(flaw);
    return flaw;
  };

  // A line through some places, in short pieces; it begins and ends finely.
  const stroke = (kind, points, wide, much, high, given) => {
    const pieces = kind === 'shade' ? 5 : points.length < 4 && wide < 0.29 ? 3 : 9,
      at = (t) => {
        const u = Math.min(0.9999, t) * (points.length - 1),
          k = Math.floor(u),
          f = u - k,
          [a, b, c, d] = [k - 1, k, k + 1, k + 2].map((i) => points[Math.min(points.length - 1, Math.max(0, i))]);
        return [0, 1].map(
          (n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * f + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * f * f + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * f * f * f),
        );
      },
      all = pieces * (points.length - 1);
    let from = on(...at(0), true);
    for (let k = 0; k < all; k++) {
      const to = on(...at((k + 1) / all), true),
        end = Math.min(1, (3.2 * Math.min(k + 0.5, all - k - 0.5)) / all);
      if (from && to)
        made.push({
          kind,
          a: from.at,
          b: to.at,
          normal: to.normal,
          wide: wide * m,
          soft: 1,
          colour: [1, 1, 1],
          much: much * end,
          high: high * end * m,
          rough: 1,
          uneven: 0.2,
          grain: 0.8 * m,
          chain: k === 0 ? 1 : k === all - 1 ? 3 : 2,
          ...given,
        });
      from = to;
    }
  };
  for (const side of [1, -1]) {
    const off = (points, by) => {
      const [x0, y0] = [by * either(), by * either()];
      return points.map(([px, py]) => [side * (px + x0 + 0.3 * by * either()), py + y0 + 0.3 * by * either()]);
    };
    const tired = side > 0 ? 0.88 : 1.05; // no two sides are the same
    put('shade', side * 15.5, -6.5, 8.5, { soft: 1, colour: [0.48, 0.37, 0.35], much: 0.4 * tired, uneven: 0.3, grain: 3 * m }); // the hollow between eye and nose
    for (const [points, r, much, colour, rough = 1] of SHADES) {
      const given = { colour, rough, uneven: 0.3, grain: 2.5 * m };
      if (r < 3) stroke('shade', off(points, 0.5), r, much * tired, 0, given);
      // A wide one bends too much for pieces that meet: soft round ones over one another, as many as it needs.
      else
        for (let k = 1; k < points.length; k++) {
          const [a, b] = [points[k - 1], points[k]],
            many = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (0.5 * r));
          for (let q = k === 1 ? 0 : 1; q <= many; q++)
            put('shade', side * mix(a[0], b[0], q / many), mix(a[1], b[1], q / many), 1.15 * r, { ...given, soft: 1, much: 0.42 * much * tired });
        }
    }
    for (const [points, r, much] of VEINS) stroke('vein', off(points, 2), r, much, 0, { colour: [0.62, 0.76, 0.95] });
    for (const [points, r, deep] of WRINKLES)
      stroke('wrinkle', off(points, 0.7), r, 0.75 * tired, -2.1 * deep * tired * (0.8 + 0.4 * chance()), { colour: [0.84, 0.66, 0.64] });
    // and the fine creases of thin skin, across one another
    for (let n = 0; n < 60; n++) {
      const [px, py] = [side * (26 + 11 * either()), 11.5 + 5.5 * either()],
        way = -side * 0.045 * (Math.abs(px) - 26) + (chance() < 0.6 ? 0.25 : 0.9) * either(),
        long = 1.2 + 2.2 * chance();
      stroke(
        'wrinkle',
        [
          [px - long * Math.cos(way), py - long * Math.sin(way)],
          [px, py + 0.2 * either()],
          [px + long * Math.cos(way), py + long * Math.sin(way)],
        ],
        0.2 + 0.08 * chance(),
        0.28,
        -0.045 - 0.04 * chance(),
        { colour: [0.84, 0.68, 0.66] },
      );
    }
  }
  for (const [px, py, r, much, colour] of PATCHES) put('patch', px, py, r, { soft: 1, colour, much, uneven: 0.75, grain: 3.2 * m });
  for (const [px, py, r, rough] of DRY) put('dry', px, py, r, { soft: 1, rough, colour: [1.03, 1.02, 1.02], uneven: 0.9, grain: 1.1 * m });

  // Freckles: over the bridge of the nose and the cheeks, more on the side that gets the sun, and some anywhere.
  for (let n = 0, tries = 0; n < freckles && tries < 9 * freckles; tries++) {
    const any = chance() < 0.22,
      px = any ? 50 * either() : 4 + 24 * bell(),
      py = any ? mix(-38, 90, chance()) : 27 + 12 * bell() - 0.006 * px * px,
      size = 0.4 + 0.75 * chance() ** 1.8,
      deep = 0.35 + 0.65 * chance() ** 1.4;
    if (put('freckle', px, py, size, { soft: 0.75, colour: [0.66, 0.47, 0.36], much: deep, uneven: 0.4 })) n++;
  }
  // Pores that are filled, on nose, the skin beside it and the chin.
  for (let n = 0, tries = 0; n < pores && tries < 9 * pores; tries++) {
    const chin = chance() < 0.16,
      px = chin ? 9 * bell() : 9.5 * bell(),
      py = chin ? 83 + 6 * bell() : 31 + 9 * bell();
    if (put('pore', px, py, 0.13 + 0.12 * chance(), { soft: 0.8, colour: [0.45, 0.34, 0.28], much: 0.3 + 0.6 * chance(), high: -0.05 * m, uneven: 0.1 })) n++;
  }
  // Vessels: fine red lines beside the nostrils and on the cheeks, that wander and fork.
  for (let n = 0; n < vessels; n++) {
    const nose = n < 0.6 * vessels,
      side = chance() < 0.62 ? 1 : -1,
      red = 0.3 + 0.45 * chance(),
      grow = (px, py, way, steps, wide) => {
        let from = on(px, py);
        for (let k = 0; k < steps && from; k++) {
          way += 0.75 * either();
          const step = 0.5 + 0.5 * chance();
          px += step * Math.cos(way);
          py += step * Math.sin(way);
          const to = on(px, py);
          if (!to) return;
          made.push({
            kind: 'vessel',
            a: from.at,
            b: to.at,
            normal: to.normal,
            wide: wide * m,
            soft: 0.9,
            colour: [0.8, 0.28, 0.3],
            much: red * (1 - (0.6 * k) / steps),
            high: 0,
            rough: 1,
            uneven: 0,
            grain: m,
          });
          if (k > 1 && chance() < 0.18) grow(px, py, way + (chance() < 0.5 ? 0.8 : -0.8), Math.ceil((steps - k) / 2), 0.8 * wide);
          from = to;
        }
      };
    grow(
      side * (nose ? 13 + 5 * chance() : 22 + 16 * chance()),
      nose ? 31 + 9 * chance() : 28 + 14 * chance(),
      6.28 * chance(),
      4 + Math.floor(5 * chance()),
      0.17 + 0.06 * chance(),
    );
  }
  for (const [px, py, r, much] of MARKS) put('mark', px, py, r, { soft: 0.8, colour: [0.78, 0.5, 0.45], much, uneven: 0.45, grain: 0.6 * m });
  for (const [px, py, r, high, red] of SPOTS) {
    put('spot', px, py, 2.9 * r, { soft: 1, colour: [1.0, 0.58, 0.56], much: 0.75 * red, uneven: 0.35, grain: 1.2 * m }); // the red around it
    put('spot', px, py, 1.25 * r, { soft: 0.9, colour: [0.95, 0.45, 0.42], much: red, high: high * m, rough: 0.82, uneven: 0.15 });
    put('spot', px + 0.12 * r, py - 0.1 * r, 0.42 * r, { soft: 0.9, colour: [1.12, 1.2, 1.1], much: 0.6 * red, high: 0.1 * high * m, rough: 0.8, uneven: 0.2 });
  }
  for (const [px, py, r, high, colour] of MOLES)
    put('mole', px, py, r, { soft: 0.38, colour, high: high * m, rough: high ? 0.9 : 1, uneven: 0.3, grain: 0.7 * r * m });
  // An old scar: pale, smooth and a little sunken, on one side of the forehead near the brow.
  const line = [
    [37.5, -28.2],
    [36.2, -26.4],
    [35.4, -24.2],
    [35.2, -21.9],
  ].map((p) => on(...p));
  for (let k = 0; k < line.length - 1; k++)
    if (line[k] && line[k + 1])
      made.push({
        kind: 'scar',
        a: line[k].at,
        b: line[k + 1].at,
        normal: line[k].normal,
        wide: 0.55 * m,
        soft: 0.8,
        colour: [1.16, 1.24, 1.26],
        much: 0.7,
        high: -0.07 * m,
        rough: 0.7,
        uneven: 0.3,
        grain: 0.8 * m,
      });
  return made;
}

/* The triangles that each of them reaches: { corners: u, v, x, y, z, number of the flaw for each corner; box: the part of the picture they lie on, left, top, width, height } */
export function flawsLaid(flaws, { points: x, normals, uv, faces }, parts) {
  const near = [];
  let far = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const f of flaws) far = far.map((v, a) => (a < 3 ? Math.min(v, f.a[a] - 0.03) : Math.max(v, f.a[a - 3] + 0.03)));
  for (const p of parts)
    for (let f = p.from; f < p.from + p.count; f += 3) {
      const of = [faces[f], faces[f + 1], faces[f + 2]],
        at = [0, 1, 2].map((a) => of.reduce((s, i) => s + x[3 * i + a] / 3, 0));
      if (at.some((v, a) => v < far[a] || v > far[a + 3])) continue;
      near.push({
        of,
        at,
        size: Math.max(...of.map((i) => Math.hypot(...at.map((v, a) => v - x[3 * i + a])))),
        n: [0, 1, 2].map((a) => of.reduce((s, i) => s + normals[3 * i + a] / 3, 0)),
      });
    }
  const out = [];
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  flaws.forEach((flaw, k) => {
    const mid = flaw.a.map((v, a) => (v + flaw.b[a]) / 2),
      reach = 1.45 * flaw.wide + Math.hypot(...flaw.a.map((v, a) => v - flaw.b[a])) / 2;
    for (const { of, at, size, n } of near) {
      const d = Math.hypot(at[0] - mid[0], at[1] - mid[1], at[2] - mid[2]);
      // not the skin on the other side, inside a nostril or a lip
      if (d > reach + size || n[0] * flaw.normal[0] + n[1] * flaw.normal[1] + n[2] * flaw.normal[2] < 0) continue;
      for (const i of of) {
        out.push(uv[2 * i], uv[2 * i + 1], x[3 * i], x[3 * i + 1], x[3 * i + 2], k);
        [l, t, r, b] = [Math.min(l, uv[2 * i]), Math.min(t, uv[2 * i + 1]), Math.max(r, uv[2 * i]), Math.max(b, uv[2 * i + 1])];
      }
    }
  });
  const rim = 0.01 * Math.max(r - l, b - t);
  return { corners: new Float32Array(out), box: [l - rim, t - rim, r - l + 2 * rim, b - t + 2 * rim] };
}

// Needs flawColour, flawSlopes, grainSampler, SkinMaps and the constants, which are set when a pipeline is made.
export const flawsSeen = /* wgsl */ `
override FLAWED = false; override FLAW_L = 0.0; override FLAW_T = 0.0; override FLAW_W = 1.0; override FLAW_H = 1.0;
struct Flaws { tint: vec3f, rise: vec2f, lost: f32, rough: f32 }
// much: 0 none of them, 1 all as strong as they were made
fn flawsAt(uv: vec2f, home: vec3f, much: f32) -> Flaws {
  if (!FLAWED) { return Flaws(vec3f(1), vec2f(0), 0, 1); }
  let at = (uv - vec2f(FLAW_L, FLAW_T)) / vec2f(FLAW_W, FLAW_H); let size = vec2f(textureDimensions(flawSlopes));
  let x = dpdx(at) * size; let y = dpdy(at) * size;
  let c = textureSample(flawColour, grainSampler, at) * ${255 / 128}; let r = textureSample(flawSlopes, grainSampler, at);
  let here = much * f32(all(at > vec2f(0)) && all(at < vec2f(1)));
  let slope = (r.xy * 255 - 128) / 127; let dots = (length(x) + length(y)) / max(length(dpdx(home)) + length(dpdy(home)), 1e-9);
  let hidden = max(r.z - dot(slope, slope), 0) * pow(dots * ${STEEP}, 2);
  return Flaws(mix(vec3f(1), c.rgb, here), vec2f(dot(slope, x), dot(slope, y)) * ${STEEP} * here, hidden * here * here, mix(1.0, c.a, here));
}
`;

const paint = /* wgsl */ `
struct Flaw { a: vec4f, b: vec4f, colour: vec4f, more: vec4f }   // place, how wide; place, how soft; colour, how much; height, roughness, how uneven, metres between two lumps
@group(0) @binding(0) var<storage, read> flaws: array<Flaw>;
@group(0) @binding(1) var<uniform> box: vec4f;
struct Out { @builtin(position) clip: vec4f, @location(0) at: vec3f, @location(1) @interpolate(flat) k: u32 }
@vertex fn lay(@location(0) uv: vec2f, @location(1) at: vec3f, @location(2) k: f32) -> Out {
  let p = (uv - box.xy) / box.zw; return Out(vec4f(p.x * 2 - 1, 1 - p.y * 2, 0, 1), at, u32(k + 0.5));
}
fn chance(p: vec3f) -> f32 { var q = fract(p * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.x + q.y) * q.z); }
fn lumps(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3 - 2 * f); var sum = 0.0;
  for (var c = 0u; c < 8u; c++) { let o = vec3f(vec3u(c, c >> 1u, c >> 2u) & vec3u(1u)); let w = mix(1 - u, u, o); sum += w.x * w.y * w.z * chance(i + o + 500); }
  return sum * 2 - 1;
}
struct Painted { @location(0) colour: vec4f, @location(1) high: vec4f }
@fragment fn flaw(i: Out) -> Painted {
  let f = flaws[i.k]; let way = f.b.xyz - f.a.xyz; let t = clamp(dot(i.at - f.a.xyz, way) / max(dot(way, way), 1e-12), 0, 1);
  // Pieces of one line meet without lying over each other: each has only what is beside it, the first and the last also what lies beyond.
  let chain = floor(f.b.w / 10); let soft = f.b.w - 10 * chain; let u = dot(i.at - f.a.xyz, way) / max(dot(way, way), 1e-12);
  if (chain > 0 && ((u < 0 && chain != 1) || (u >= 1 && chain != 3))) { discard; }
  let p = i.at / f.more.w + select(f32(i.k) * 7.3, 0.0, chain > 0); let rough = 0.65 * lumps(p) + 0.35 * lumps(p * 2.3);
  let d = distance(i.at, f.a.xyz + t * way) / f.a.w * (1 + 0.4 * f.more.z * rough);
  var m = 1 - smoothstep(1 - soft, 1.0, d);
  let inside = m * f.colour.w * clamp(1 + f.more.z * rough, 0, 1.5);
  let up = max(1 - d * d, 0.0);
  return Painted(vec4f(mix(vec3f(1), f.colour.rgb, min(inside, 1.0)), mix(1.0, f.more.y, m)), vec4f(f.more.x * up * up * (1 + 0.5 * f.more.z * rough), 0, 0, 0));
}
@group(0) @binding(0) var given: texture_2d<f32>;
@group(0) @binding(1) var evenly: sampler;
struct Whole { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn whole(@builtin(vertex_index) i: u32) -> Whole { let c = vec2f(f32(i & 1u), f32(i >> 1u)) * 2; return Whole(vec4f(c * vec2f(2, -2) + vec2f(-1, 1), 0, 1), c); }
@fragment fn colour(i: Whole) -> @location(0) vec4f { return textureSample(given, evenly, i.uv) * ${128 / 255}; }
@fragment fn copy(i: Whole) -> @location(0) vec4f { return textureSample(given, evenly, i.uv); }
fn high(at: vec2i) -> f32 { return textureLoad(given, clamp(at, vec2i(0), vec2i(textureDimensions(given)) - 1), 0).r / ${STEEP}; }
// one dot of this picture is as large as two of the given one
@fragment fn slopes(i: Whole) -> @location(0) vec4f {
  let p = 2 * vec2i(i.at.xy);
  let s = clamp(vec2f(high(p + vec2i(2, 0)) - high(p - vec2i(2, 0)), high(p + vec2i(0, 2)) - high(p - vec2i(0, 2))) / 2, vec2f(-1), vec2f(1));
  return vec4f((s * 127 + 128) / 255, dot(s, s), 1);
}
`;

// Gives { colour, slopes, box }: two textures with their smaller copies, and where on the picture of the skin they lie. size: dots across
export async function flawTextures(device, flaws, laid, size = 2048) {
  const { TEXTURE_BINDING: READ, RENDER_ATTACHMENT: PAINT } = GPUTextureUsage,
    { STORAGE, UNIFORM, VERTEX, COPY_DST } = GPUBufferUsage,
    module = device.createShaderModule({ code: paint, label: 'flaws of the skin' }),
    make = (across, format, mipLevelCount = 1 + Math.floor(Math.log2(across))) =>
      device.createTexture({ size: [across, across], format, mipLevelCount, usage: READ | PAINT }),
    memory = (data, usage) => {
      const buffer = device.createBuffer({ size: data.byteLength, usage: usage | COPY_DST });
      device.queue.writeBuffer(buffer, 0, data);
      return buffer;
    },
    times = { srcFactor: 'dst', dstFactor: 'zero' },
    plus = { srcFactor: 'one', dstFactor: 'one' },
    pipe = (vertex, fragment, targets, buffers = []) =>
      device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module, entryPoint: vertex, buffers },
        fragment: { module, entryPoint: fragment, targets },
      });
  const [lay, first, steep, copy] = await Promise.all([
    pipe(
      'lay',
      'flaw',
      [
        { format: 'rgba16float', blend: { color: times, alpha: { srcFactor: 'dst-alpha', dstFactor: 'zero' } } },
        { format: 'r16float', blend: { color: plus, alpha: plus } },
      ],
      [
        {
          arrayStride: 24,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x2' },
            { shaderLocation: 1, offset: 8, format: 'float32x3' },
            { shaderLocation: 2, offset: 20, format: 'float32' },
          ],
        },
      ],
    ),
    pipe('whole', 'colour', [{ format: 'rgba8unorm' }]),
    pipe('whole', 'slopes', [{ format: 'rgba8unorm' }]),
    pipe('whole', 'copy', [{ format: 'rgba8unorm' }]),
  ]);
  const wet = [make(size, 'rgba16float', 1), make(size, 'r16float', 1)],
    colour = make(size, 'rgba8unorm'),
    slopes = make(size >> 1, 'rgba8unorm'),
    buffers = [
      memory(
        new Float32Array(flaws.flatMap((f) => [...f.a, f.wide, ...f.b, f.soft + 10 * (f.chain || 0), ...f.colour, f.much, f.high, f.rough, f.uneven, f.grain])),
        STORAGE,
      ),
      memory(new Float32Array(laid.box), UNIFORM),
    ],
    corners = memory(laid.corners, VERTEX),
    evenly = device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
    encoder = device.createCommandEncoder(),
    group = (pipeline, resources) =>
      device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: resources.map((resource, binding) => ({ binding, resource })) }),
    level = (t, baseMipLevel) => t.createView({ baseMipLevel, mipLevelCount: 1 });
  {
    const pass = encoder.beginRenderPass({
      colorAttachments: wet.map((t, k) => ({ view: t.createView(), loadOp: 'clear', storeOp: 'store', clearValue: k ? [0, 0, 0, 0] : [1, 1, 1, 1] })),
    });
    pass.setPipeline(lay);
    pass.setBindGroup(
      0,
      group(
        lay,
        buffers.map((buffer) => ({ buffer })),
      ),
    );
    pass.setVertexBuffer(0, corners);
    pass.draw(laid.corners.length / 6);
    pass.end();
  }
  const onto = (pipeline, view, from) => {
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group(pipeline, pipeline === steep ? [from] : [from, evenly]));
    pass.draw(3);
    pass.end();
  };
  onto(first, level(colour, 0), wet[0].createView());
  onto(steep, level(slopes, 0), wet[1].createView());
  for (const t of [colour, slopes]) for (let k = 1; k < t.mipLevelCount; k++) onto(copy, level(t, k), level(t, k - 1));
  device.queue.submit([encoder.finish()]);
  for (const t of [...wet, ...buffers, corners]) t.destroy();
  return { colour, slopes, box: laid.box };
}
