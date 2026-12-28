// Printed fabric: patterns in one more colour, each a small picture made from numbers that repeats. The shader looks it up once; its smaller levels hold the mean
// of what they stand for, so from afar a print turns into an even colour and does not flicker.
//
// x runs across the fabric and y down it, both 0 to 1 within one repeat. A pattern gives how much of the second colour there is.

// the way round the nearest edge: a place seen from another one, on a fabric that repeats
const beside = (a, b) => a - b - Math.round(a - b);

// Five petals with gaps between them round an open middle.
const flower = (at, size, turn) => ({
  at,
  reach: size,
  holds(x, y) {
    const far = Math.hypot(x, y) / size,
      petal = Math.abs(Math.cos(2.5 * (Math.atan2(y, x) - turn)));
    return far > 0.24 && far < 0.5 + 0.5 * petal ** 0.7 && petal > 0.12 / Math.max(far, 0.1);
  },
});
const dot = (at, size) => ({ at, reach: size, holds: (x, y) => Math.hypot(x, y) < size });
// Pointed at both ends, as two arcs make it, with a line along the middle.
const leaf = (at, long, turn, wide = 0.36) => {
  const c = Math.cos(turn),
    s = Math.sin(turn);
  return {
    at,
    reach: long / 2,
    holds(x, y) {
      const along = (2 * (c * x + s * y)) / long,
        aside = Math.abs((2 * (c * y - s * x)) / long);
      return Math.abs(along) < 1 && aside < wide * (1 - along * along) && (aside > 0.035 || along > 0.7);
    },
  };
};
// A bent stem with leaves on both sides and one at its end. (x, y): where it starts, turn: the way it sets out, bend: how much it turns until its end
function twig([x, y], long, turn, bend) {
  const parts = [],
    steps = 90;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps,
      way = turn + bend * t;
    parts.push(dot([x, y], 0.004));
    if (k % 15 === 14 && k < steps - 5) {
      const side = k % 2 ? 1 : -1,
        out = way + side * 0.85,
        size = 0.18 - 0.05 * t;
      parts.push(leaf([x + (Math.cos(out) * size) / 2, y + (Math.sin(out) * size) / 2], size, out));
    }
    if (k === steps) parts.push(leaf([x + 0.07 * Math.cos(way), y + 0.07 * Math.sin(way)], 0.14, way));
    x += (long / steps) * Math.cos(way);
    y += (long / steps) * Math.sin(way);
  }
  return parts;
}

const PRINTS = {
  stripes: { size: [256, 1], shapes: [{ at: [0.5, 0.5], reach: 0.5, holds: (x) => Math.abs(x) < 0.2 }] },
  flowers: {
    size: [512, 512],
    shapes: [
      ...[
        [0.16, 0.2, 0.088, 0.3],
        [0.62, 0.09, 0.07, 1.1],
        [0.83, 0.42, 0.092, 0.7],
        [0.4, 0.5, 0.075, 0.1],
        [0.12, 0.72, 0.07, 0.9],
        [0.62, 0.78, 0.09, 0.5],
      ].map(([x, y, size, turn]) => flower([x, y], size, turn)),
      ...[
        [0.39, 0.24],
        [0.6, 0.31],
        [0.93, 0.14],
        [0.17, 0.46],
        [0.65, 0.56],
        [0.38, 0.74],
        [0.9, 0.67],
        [0.31, 0.93],
        [0.87, 0.92],
      ].map((at) => dot(at, 0.014)),
    ],
  },
  leaves: {
    size: [512, 512],
    shapes: [
      ...twig([0.05, 0.3], 0.52, -0.5, 0.9),
      ...twig([0.55, 0.66], 0.52, 0.4, -1.1),
      ...twig([0.16, 0.56], 0.38, 1.2, 0.8),
      ...twig([0.7, 0.02], 0.36, 1.0, -0.7),
      ...twig([0.28, 0.46], 0.34, 0.3, -0.9),
      ...twig([0.26, 0.8], 0.3, 0.5, -0.9),
    ],
  },
};
export const isPrint = (name) => Object.hasOwn(PRINTS, name);

// The picture, one byte for each place, and its smaller levels: [{ size: [w, h], data }]
export function printOf(name) {
  const { size, shapes } = PRINTS[name],
    [w, h] = size,
    data = new Uint8Array(w * h),
    FINE = 2; // places looked at in each direction, for soft edges
  for (const { at, reach, holds } of shapes) {
    const [fromX, fromY] = [Math.floor((at[0] - reach) * w), Math.floor((at[1] - reach) * h)],
      [toX, toY] = [Math.min(fromX + w - 1, Math.ceil((at[0] + reach) * w)), Math.min(fromY + h - 1, Math.ceil((at[1] + reach) * h))];
    for (let y = fromY; y <= toY; y++)
      for (let x = fromX; x <= toX; x++) {
        let many = 0;
        for (let k = 0; k < FINE * FINE; k++)
          if (holds(beside((x + ((k % FINE) + 0.5) / FINE) / w, at[0]), beside((y + (Math.floor(k / FINE) + 0.5) / FINE) / h, at[1]))) many++;
        const o = (((y % h) + h) % h) * w + (((x % w) + w) % w);
        data[o] = Math.max(data[o], Math.round((255 * many) / FINE ** 2));
      }
  }
  const levels = [{ size, data }];
  for (let last = levels[0]; last.size[0] > 1 || last.size[1] > 1; last = levels.at(-1)) levels.push(smaller(last));
  return levels;
}
function smaller({ size: [w, h], data }) {
  const [a, b] = [Math.max(1, w >> 1), Math.max(1, h >> 1)],
    out = new Uint8Array(a * b);
  for (let y = 0; y < b; y++)
    for (let x = 0; x < a; x++) {
      const [right, down] = [w > 1 ? 1 : 0, h > 1 ? w : 0],
        o = (h > 1 ? 2 * y * w : 0) + (w > 1 ? 2 * x : 0);
      out[y * a + x] = Math.round((data[o] + data[o + right] + data[o + down] + data[o + right + down]) / 4);
    }
  return { size: [a, b], data: out };
}
export function printTexture(device, name) {
  const levels = isPrint(name) ? printOf(name) : [{ size: [1, 1], data: new Uint8Array(1) }];
  const texture = device.createTexture({
    size: levels[0].size,
    format: 'r8unorm',
    mipLevelCount: levels.length,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  levels.forEach(({ size, data }, mipLevel) => device.queue.writeTexture({ texture, mipLevel }, data, { bytesPerRow: size[0] }, size));
  return texture;
}

// How much of the second colour is at a place of the fabric as it was sewn. The print is laid on from the front, from the side and from above, whichever the fabric
// faces there, so it meets another part of itself at the sides, as printed fabric does at a seam. The front reaches further round than halfway, to keep that place
// out of sight. Needs print and printSampler; size: metres until it repeats.
const FRONT = 1.6;
export const printed = /* wgsl */ `
fn printed(rest: vec3f, restNormal: vec3f, restX: vec3f, restY: vec3f, size: f32) -> f32 {
  let a = abs(restNormal); let side = a.x > a.y && a.x > ${FRONT} * a.z; let top = a.y > ${FRONT} * a.z && !side;
  let across = select(vec3f(1, 0, 0), vec3f(0, 0, 1), side) / size; let down = select(vec3f(0, -1, 0), vec3f(0, 0, 1), top) / size;
  return textureSampleGrad(print, printSampler, vec2f(dot(rest, across), dot(rest, down)), vec2f(dot(restX, across), dot(restX, down)), vec2f(dot(restY, across), dot(restY, down))).r;
}
`;
