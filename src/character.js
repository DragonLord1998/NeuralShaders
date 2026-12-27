// A character on the graphics card: skin, eyes and what it wears, moved by its bones, with sweat, blood, water and cold for every point.
//
//   const character = await createCharacter(device, { format, depth, samples }, await loadCharacter('alex.glb'));
//   character.pose(matrices); character.values({ blood: 0.3, sweat }); character.look({ tone: 0.4 });
//   character.prepare(encoder, frame);  // before the picture: its shadow map
//   character.draw(pass, frame);        // into a pass that is open already
import { DEPTH, Stage, colourOf, filled, sceneCode, shader } from './stage.js';
import { skinColour } from './skin_colour.wgsl.js';
import { lightSpread } from './light_spread.wgsl.js';
import { moisture } from './moisture.wgsl.js';
import { skin } from './skin.wgsl.js';
import { eye } from './eye.wgsl.js';
import { fabric } from './fabric.wgsl.js';
import { skinTileTexture } from './tile.js';
import { normalMaker, piecesOf, shapeOf } from './mesh.js';

export const characterCode =
  sceneCode +
  skinColour +
  lightSpread +
  moisture +
  /* wgsl */ `
struct Look { skin: vec4f, iris: vec4f, eyes: vec4f }   // tone, oil, pores, learned; colour, pupil; veins, tears
struct Cloth { colour: vec4f, more: vec4f }             // colour, roughness; fuzz, metres between threads
@group(1) @binding(0) var<uniform> look: Look;
@group(1) @binding(1) var<storage, read> bones: array<vec4f>;   // three rows for each
@group(1) @binding(2) var grain: texture_2d<f32>;
@group(1) @binding(3) var grainSampler: sampler;
@group(1) @binding(4) var tintMap: texture_2d<f32>;             // of the skin, if there is one
@group(2) @binding(0) var<uniform> cloth: Cloth;
` +
  skin +
  eye +
  fabric +
  /* wgsl */ `
struct In {
  @location(0) at: vec3f, @location(1) normal: vec3f, @location(2) home: vec3f, @location(3) homeNormal: vec3f, @location(4) k: vec4u, @location(5) w: vec4f,
  @location(6) shape: vec4f, @location(7) marks: vec4f, @location(8) values: vec4f,
}
struct Out {
  @builtin(position) clip: vec4f, @location(0) at: vec3f, @location(1) normal: vec3f, @location(2) home: vec3f, @location(3) homeNormal: vec3f,
  @location(4) shape: vec4f, @location(5) marks: vec4f, @location(6) values: vec4f, @location(7) down: vec3f,
  @location(8) x: vec3f, @location(9) y: vec3f, @location(10) z: vec3f,   // the turn of an eye, by columns
}
struct Rows { a: vec4f, b: vec4f, c: vec4f }
fn follow(k: vec4u, w: vec4f) -> Rows {
  var m = Rows(vec4f(0), vec4f(0), vec4f(0));
  for (var i = 0u; i < 4u; i++) { let j = 3u * k[i]; m.a += w[i] * bones[j]; m.b += w[i] * bones[j + 1u]; m.c += w[i] * bones[j + 2u]; }
  return m;
}
fn carried(m: Rows, p: vec4f) -> vec3f { return vec3f(dot(m.a, p), dot(m.b, p), dot(m.c, p)); }
@vertex fn body(i: In) -> Out {
  let m = follow(i.k, i.w); let p = carried(m, vec4f(i.at, 1));
  return Out(scene.view * vec4f(p, 1), p, carried(m, vec4f(i.normal, 0)), i.home, i.homeNormal, i.shape, i.marks, i.values, -m.b.xyz,
    vec3f(m.a.x, m.b.x, m.c.x), vec3f(m.a.y, m.b.y, m.c.y), vec3f(m.a.z, m.b.z, m.c.z));
}

fn sunLight(shown: f32) -> Light { return Light(scene.sun.xyz, scene.sunColour.rgb, shown); }
fn fillLight(open: f32) -> Light { return Light(scene.fill.xyz, scene.fillColour.rgb, open); }
fn backLight(open: f32) -> Light { return Light(scene.back.xyz, scene.backColour.rgb, open); }

@fragment fn skinShown(i: Out) -> @location(0) vec4f {
  let n = normalize(i.normal);
  var s = skinAt(i.at, n, normalize(scene.eye.xyz - i.at), i.home, normalize(i.homeNormal));
  s.down = normalize(i.down); s.atX = dpdx(i.at); s.atY = dpdy(i.at); s.restX = dpdx(i.home); s.restY = dpdy(i.home);
  s.curve = i.shape.x; s.thick = i.shape.y; s.open = i.shape.z; s.lip = i.marks.x; s.nail = i.marks.y; s.nailUp = i.marks.z;
  s.melanin = look.skin.x; s.oil = look.skin.y; s.pores = look.skin.z; s.learned = look.skin.w; s.time = scene.eye.w;
  s.tint = 2 * textureSample(tintMap, grainSampler, vec2f(i.shape.w, i.marks.w)).rgb;   // the two free places carry the unwrapping
  s.blood = i.values.x; s.sweat = clamp(i.values.y, 0, 1); s.wet = clamp(i.values.z, 0, 1); s.cold = clamp(i.values.w, 0, 1);
  let r = skinReady(s);
  let c = skinAround(r) + skinLit(r, sunLight(shadowThrough(i.at, n, s.thick, i.clip.xy))) + skinLit(r, fillLight(s.open)) + skinLit(r, backLight(s.open));
  return vec4f(finish(c), 1);
}

@fragment fn eyeShown(i: Out) -> @location(0) vec4f {
  let turn = mat3x3f(normalize(i.x), normalize(i.y), normalize(i.z)); let place = normalize(i.home); let n = turn * place;
  let s = EyeSurface(normalize(scene.eye.xyz - i.at), n, place, turn, look.iris.rgb, look.iris.w, clamp(look.eyes.x + 0.3 * max(i.values.x, 0), 0, 1), max(look.eyes.y, i.values.z), i.shape.z);
  let r = eyeReady(s); let shown = shadowAt(i.at + n * 0.002, i.clip.xy, 0.0024);
  return vec4f(finish(eyeAround(r) + eyeLit(r, sunLight(shown)) + eyeLit(r, fillLight(s.open))), 1);
}

@fragment fn clothShown(i: Out) -> @location(0) vec4f {
  let n = normalize(i.normal);
  let r = fabricReady(FabricSurface(n, normalize(scene.eye.xyz - i.at), i.home, normalize(i.homeNormal), dpdx(i.at), dpdy(i.at), dpdx(i.home), dpdy(i.home),
    cloth.colour.rgb, cloth.colour.w, cloth.more.x, cloth.more.y, clamp(max(i.values.z, 0.8 * (i.values.y - 0.3)), 0, 1), i.shape.z));
  let shown = shadowAt(i.at + r.s.normal * 0.003, i.clip.xy, 0.0024);
  return vec4f(finish(fabricAround(r) + fabricLit(r, sunLight(shown)) + fabricLit(r, fillLight(i.shape.z)) + fabricLit(r, backLight(i.shape.z))), 1);
}
`;
const castCode = /* wgsl */ `
@group(0) @binding(0) var<uniform> light: mat4x4f;
@group(1) @binding(1) var<storage, read> bones: array<vec4f>;
@vertex fn shadowed(@location(0) at: vec3f, @location(4) k: vec4u, @location(5) w: vec4f) -> @builtin(position) vec4f {
  let p = vec4f(at, 1); var o = vec3f(0);
  for (var i = 0u; i < 4u; i++) { let j = 3u * k[i]; o += w[i] * vec3f(dot(bones[j], p), dot(bones[j + 1u], p), dot(bones[j + 2u], p)); }
  return light * vec4f(o, 1);
}`;

const attribute = (shaderLocation, format, offset = 0) => ({ shaderLocation, format, offset });
const AT = { arrayStride: 24, attributes: [attribute(0, 'float32x3'), attribute(1, 'float32x3', 12)] },
  HOME = { arrayStride: 24, attributes: [attribute(2, 'float32x3'), attribute(3, 'float32x3', 12)] },
  HANG = { arrayStride: 16, attributes: [attribute(4, 'uint16x4'), attribute(5, 'unorm16x4', 8)] },
  MORE = [6, 7, 8].map((l) => ({ arrayStride: 16, attributes: [attribute(l, 'float32x4')] }));

// What a part is made of, told by its name.
const kindOf = (name, only) =>
  /lash|brow/i.test(name)
    ? 'fabric'
    : /eye(?!lid)|cornea|iris|sclera/i.test(name)
      ? 'eyes'
      : only || /skin|body|face|head|arm|hand|leg|foot|ear|lip|nail/i.test(name)
        ? 'skin'
        : 'fabric';

async function tintTexture(device, map) {
  if (map instanceof GPUTexture) return map;
  const T = GPUTextureUsage;
  if (!map) {
    const plain = device.createTexture({ size: [1, 1], format: 'rgba16float', usage: T.TEXTURE_BINDING | T.COPY_DST });
    device.queue.writeTexture({ texture: plain }, Uint16Array.of(0x3800, 0x3800, 0x3800, 0x3c00), {}, [1, 1]); // 0.5 as half floats
    return plain;
  }
  const levels = 1 + Math.floor(Math.log2(Math.max(map.width, map.height)));
  const texture = device.createTexture({
    size: [map.width, map.height],
    format: 'rgba8unorm-srgb',
    mipLevelCount: levels,
    usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT,
  });
  for (let level = 0; level < levels; level++) {
    const size = [Math.max(1, map.width >> level), Math.max(1, map.height >> level)];
    const source = level ? await createImageBitmap(map, { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: 'medium' }) : map;
    device.queue.copyExternalImageToTexture({ source }, { texture, mipLevel: level }, size);
  }
  return texture;
}

const LOOK = { tone: 0.35, oil: 0.35, pores: 1, learned: true, iris: [0.12, 0.17, 0.2], pupil: 0.4, veins: 0.1, tears: 0.6 };

/* mesh: { points (n x 3), normals, faces, bones (n x 4), weights (n x 4), parts: [[name, from, to]] } as loadCharacter gives it. All but points and faces may be missing.
   Also, if there are any: colours {name: [r, g, b]}; shape (n x 4: roundness per metre, thickness in metres, openness), else it is worked out here;
   marks (n x 4: lip, nail, how far up the nail). options.kinds: {name: 'skin' | 'eyes' | 'fabric'} where the name does not tell.
   options.tint: a map for freckles, make-up and the like, laid on by mesh.uv: an image (ImageBitmap, canvas), or a GPUTexture of your own. It is multiplied with
   the colour of the skin; middle grey in light (188 of 255 in an image) changes nothing. */
export async function createCharacter(device, options, mesh) {
  const { format, depth = 'depth24plus', samples = 4, kinds = {} } = options,
    n = mesh.points.length / 3,
    stage = new Stage(device, options);
  const { VERTEX: V, FRAGMENT: F } = GPUShaderStage,
    U = GPUBufferUsage;
  const faces = Uint32Array.from(mesh.faces),
    home = Float32Array.from(mesh.points),
    remake = normalMaker({ points: home, faces }),
    homeNormals = mesh.normals?.length ? Float32Array.from(mesh.normals) : remake(home);
  const parts = (mesh.parts?.length ? mesh.parts : [['skin', 0, faces.length / 3]]).map(([name, from, to]) => ({
    name,
    from: 3 * from,
    count: 3 * (to - from),
    kind: kinds[name] || kindOf(name, !(mesh.parts?.length > 1)),
  }));
  const shape = Float32Array.from(mesh.shape || shapeOf({ points: home, faces, normals: homeNormals })),
    marks = Float32Array.from(mesh.marks || new Float32Array(4 * n));
  if (mesh.uv?.length)
    for (let i = 0; i < n; i++) {
      shape[4 * i + 3] = mesh.uv[2 * i];
      marks[4 * i + 3] = mesh.uv[2 * i + 1];
    }

  // ---- which bones, and an eye's own axes ----
  const hang = new Uint16Array(8 * n);
  let bonesUsed = 1;
  for (let i = 0; i < n; i++) {
    const w = mesh.weights ? Array.from(mesh.weights.slice(4 * i, 4 * i + 4)) : [1, 0, 0, 0],
      all = w.reduce((a, b) => a + b, 0) || 1;
    for (let k = 0; k < 4; k++) {
      const bone = mesh.bones ? mesh.bones[4 * i + k] : 0;
      hang[8 * i + k] = w[k] ? bone : 0;
      hang[8 * i + 4 + k] = Math.round((w[k] / all) * 65535);
      if (w[k]) bonesUsed = Math.max(bonesUsed, bone + 1);
    }
  }
  const still = new Float32Array(6 * n);
  const interleave = (x, y, out) => {
    for (let i = 0; i < n; i++)
      for (let a = 0; a < 3; a++) {
        out[6 * i + a] = x[3 * i + a];
        out[6 * i + 3 + a] = y[3 * i + a];
      }
    return out;
  };
  const homes = interleave(home, homeNormals, new Float32Array(6 * n));
  for (const p of parts)
    if (p.kind === 'eyes') {
      // Each eyeball is a piece of its own. It looks along +z as it was made.
      for (const ball of piecesOf({ points: home, faces }, p.from / 3, (p.from + p.count) / 3)) {
        const lo = [0, 1, 2].map((a) => Math.min(...ball.map((i) => home[3 * i + a]))),
          hi = [0, 1, 2].map((a) => Math.max(...ball.map((i) => home[3 * i + a])));
        const middle = lo.map((l, a) => (a < 2 ? (l + hi[a]) / 2 : l + (hi[0] - lo[0]) / 2)); // the bulge in front does not count
        for (const i of ball) for (let a = 0; a < 3; a++) homes[6 * i + a] = home[3 * i + a] - middle[a];
      }
    }

  // ---- bounds: a ball around each bone's points, moved with it ----
  const balls = Array.from({ length: bonesUsed }, () => ({ lo: [9e9, 9e9, 9e9], hi: [-9e9, -9e9, -9e9] }));
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 4; k++)
      if (hang[8 * i + 4 + k] > 16000) {
        const b = balls[hang[8 * i + k]];
        for (let a = 0; a < 3; a++) {
          b.lo[a] = Math.min(b.lo[a], home[3 * i + a]);
          b.hi[a] = Math.max(b.hi[a], home[3 * i + a]);
        }
      }
  let middle = [0, 0, 0],
    size = 1;
  const measure = (m) => {
    const lo = [9e9, 9e9, 9e9],
      hi = [-9e9, -9e9, -9e9];
    balls.forEach((b, k) => {
      if (b.lo[0] > b.hi[0]) return;
      const c = b.lo.map((l, a) => (l + b.hi[a]) / 2),
        r = Math.hypot(...b.lo.map((l, a) => (b.hi[a] - l) / 2)),
        o = 12 * k;
      for (let a = 0; a < 3; a++) {
        const p = m[o + 4 * a] * c[0] + m[o + 4 * a + 1] * c[1] + m[o + 4 * a + 2] * c[2] + m[o + 4 * a + 3];
        lo[a] = Math.min(lo[a], p - r);
        hi[a] = Math.max(hi[a], p + r);
      }
    });
    middle = lo.map((l, a) => (l + hi[a]) / 2);
    size = Math.hypot(...lo.map((l, a) => (hi[a] - l) / 2)) * 1.02 + 0.005;
  };

  // ---- memory ----
  const now = interleave(home, homeNormals, still),
    values = new Float32Array(4 * n),
    look = { ...LOOK };
  const buffers = {
    at: filled(device, now, U.VERTEX),
    home: filled(device, homes, U.VERTEX),
    hang: filled(device, hang, U.VERTEX),
    shape: filled(device, shape, U.VERTEX),
    marks: filled(device, marks, U.VERTEX),
    values: filled(device, values, U.VERTEX),
    faces: filled(device, faces, U.INDEX),
    bones: device.createBuffer({ size: Math.max(bonesUsed, mesh.joints?.length || 0) * 48, usage: U.STORAGE | U.COPY_DST }),
    look: device.createBuffer({ size: 48, usage: U.UNIFORM | U.COPY_DST }),
  };
  const grain = skinTileTexture(device),
    tint = await tintTexture(device, options.tint);
  const own = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: F, buffer: {} },
      { binding: 1, visibility: V, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: F, texture: {} },
      { binding: 3, visibility: F, sampler: {} },
      { binding: 4, visibility: F, texture: {} },
    ],
  });
  const clothLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: F, buffer: {} }] });
  const group = device.createBindGroup({
    layout: own,
    entries: [
      { buffer: buffers.look },
      { buffer: buffers.bones },
      grain.createView(),
      device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        mipmapFilter: 'linear',
        maxAnisotropy: 2,
        addressModeU: 'repeat',
        addressModeV: 'repeat',
      }),
      tint.createView(),
    ].map((resource, binding) => ({ binding, resource })),
  });
  for (const p of parts)
    if (p.kind === 'fabric') {
      p.uniform = device.createBuffer({ size: 32, usage: U.UNIFORM | U.COPY_DST });
      p.group = device.createBindGroup({ layout: clothLayout, entries: [{ binding: 0, resource: { buffer: p.uniform } }] });
      p.cloth = { colour: mesh.colours?.[p.name] || [0.3, 0.32, 0.35], rough: 0.7, fuzz: 0.4, thread: 0.0009 };
    }

  // ---- pipelines ----
  const [code, castModule] = await Promise.all([shader(device, characterCode, 'character'), shader(device, castCode, 'shadow of the character')]);
  const pipeline = (entryPoint, groups, cullMode) =>
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: groups }),
      vertex: { module: code, entryPoint: 'body', buffers: [AT, HOME, HANG, ...MORE] },
      fragment: { module: code, entryPoint, targets: [{ format }] },
      primitive: { cullMode },
      multisample: { count: samples },
      depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: 'less' },
    });
  const [skinPipe, eyePipe, clothPipe, castPipe] = await Promise.all([
    pipeline('skinShown', [stage.layout, own], 'back'),
    pipeline('eyeShown', [stage.layout, own], 'back'),
    pipeline('clothShown', [stage.layout, own, clothLayout], 'none'),
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [stage.castLayout, own] }),
      vertex: { module: castModule, entryPoint: 'shadowed', buffers: [{ ...AT, attributes: AT.attributes.slice(0, 1) }, HANG] },
      depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2 },
    }),
  ]);
  const pipes = { skin: skinPipe, eyes: eyePipe, fabric: clothPipe };

  const character = {
    parts: parts.map((p) => p.name),
    // J x 12 numbers, for each bone three rows of 3 x 4: from the mesh as it was made to the room
    pose(matrices) {
      device.queue.writeBuffer(
        buffers.bones,
        0,
        Float32Array.from(matrices.subarray ? matrices.subarray(0, buffers.bones.size / 4) : matrices.slice(0, buffers.bones.size / 4)),
      );
      measure(matrices);
    },
    // n x 3 metres, added before the bones move the points; null: none
    offset(by) {
      const x = by ? home.map((v, i) => v + by[i]) : home;
      device.queue.writeBuffer(buffers.at, 0, interleave(x, by ? remake(x) : homeNormals, now));
    },
    // blood -1 to 1, sweat, wet, cold 0 to 1: a number, or one for every point. What is not named stays.
    values(given) {
      ['blood', 'sweat', 'wet', 'cold'].forEach((name, k) => {
        const v = given[name];
        if (v === undefined) return;
        for (let i = 0; i < n; i++) values[4 * i + k] = typeof v === 'number' ? v : v[i];
      });
      device.queue.writeBuffer(buffers.values, 0, values);
    },
    // tone 0 very light to 1 very dark, oil, pores, iris (colour), pupil, veins, tears; learned: spread light by the network;
    // fabric: { name of the part: { colour, rough, fuzz, thread } }
    look(given = {}) {
      Object.assign(look, given);
      device.queue.writeBuffer(
        buffers.look,
        0,
        new Float32Array([look.tone, look.oil, look.pores, look.learned ? 1 : 0, ...colourOf(look.iris), look.pupil, look.veins, look.tears, 0, 0]),
      );
      for (const p of parts)
        if (p.cloth) {
          const c = Object.assign(p.cloth, given.fabric?.[p.name]);
          device.queue.writeBuffer(p.uniform, 0, new Float32Array([...colourOf(c.colour), c.rough, c.fuzz, c.thread, 0, 0]));
        }
    },
    prepare(encoder, frame) {
      stage.prepare(encoder, frame, middle, size, character.cast);
    },
    // draws its shape into a shadow map, its own or that of another part; matrix: from the room to that map
    cast(pass, matrix) {
      pass.setPipeline(castPipe);
      stage.castFrom(pass, matrix);
      pass.setBindGroup(1, group);
      pass.setVertexBuffer(0, buffers.at);
      pass.setVertexBuffer(1, buffers.hang);
      pass.setIndexBuffer(buffers.faces, 'uint32');
      pass.drawIndexed(faces.length);
    },
    draw(pass) {
      pass.setBindGroup(0, stage.group);
      pass.setBindGroup(1, group);
      [buffers.at, buffers.home, buffers.hang, buffers.shape, buffers.marks, buffers.values].forEach((b, i) => pass.setVertexBuffer(i, b));
      pass.setIndexBuffer(buffers.faces, 'uint32');
      for (const p of parts) {
        pass.setPipeline(pipes[p.kind]);
        if (p.group) pass.setBindGroup(2, p.group);
        pass.drawIndexed(p.count, 1, p.from);
      }
    },
    destroy() {
      stage.destroy();
      grain.destroy();
      if (tint !== options.tint) tint.destroy();
      for (const b of Object.values(buffers)) b.destroy();
      for (const p of parts) p.uniform?.destroy();
    },
  };
  character.look();
  const rest = new Float32Array((buffers.bones.size / 48) * 12);
  for (let i = 0; i < rest.length; i += 12) rest[i] = rest[i + 5] = rest[i + 10] = 1;
  character.pose(rest);
  return character;
}
