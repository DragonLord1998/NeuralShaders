// The demo: shows each shape with the finished parts of the kit, as any other page would use them. This file owns the camera, the light and the open pass.
import { PEOPLE, SkinState, createCharacter, createHair, createScreen, growLock, loadCharacter } from '../src/index.js';
import { ball, ear, finger, mouth } from './shapes.js';
import { MOVES, poseOf, standing } from './pose.js';

const $ = (id) => document.getElementById(id);
// The skin of Alex: colour, and height, roughness and shine; on top of them the front of the face with smaller dots. That one is four tiles of 4096 x 3328 at full size
// and takes some 300 MB on the graphics card, too much for phones; else it has half as many dots each way. What Alex wears everywhere is said in src/people.js.
const SKINS = {
  New: {},
  'New, full size': { fine: { ...PEOPLE.alex.fine, url: 'maps/4k/alex_face.jpg' } },
  Before: { maps: 'maps/before/alex.jpg', pictures: {}, fine: null, tone: undefined },
};
// Her hair: each strand from a root of its own, or from the 900 spots in the file with a painted hairline.
const HAIRS = { New: {}, Before: { roots: null } };
let worn = 'New',
  grown = 'New';
const SAMPLES = 4;

// ---- everything that can be set ----
const set = {
  tone: 0.35,
  blood: 0,
  oil: 0.4,
  pores: 1,
  sweat: 0,
  wet: 0,
  runs: 0,
  cold: 0,
  learned: true,
  maps: true,
  flaws: 0.7,
  side: 0.55,
  height: 0.6,
  strength: 1.7,
  room: 0.32,
  iris: '#5b7f8c',
  pupil: 0.4,
  veins: 0.1,
  tears: 0.6,
  dark: 1.6,
  red: 0.9,
  rough: 0.3,
  dye: '#2e1d14',
  brow: '#48332a',
  stiff: 0.3,
  wind: 0,
  closed: 0,
  lidShade: 1,
};
const SKIN = [
  ['Skin', ['tone', 'Tone', 0, 1], ['blood', 'Blood', -1, 1], ['oil', 'Oil', 0, 1], ['pores', 'Pores and lines', 0, 2]],
  ['Water and cold', ['sweat', 'Sweat', 0, 1], ['wet', 'Wet', 0, 1], ['runs', 'Running water', 0, 1], ['cold', 'Cold', 0, 1]],
];
const EYE = ['Eye', ['iris', 'Colour'], ['pupil', 'Pupil', 0, 1], ['veins', 'Tired', 0, 1], ['tears', 'Tears', 0, 1]];
const MAPS = ['Maps of the skin', ['maps', 'Bumps, roughness and shine']];
const FLAWS = ['Imperfections', ['flaws', 'Moles, freckles, wrinkles', 0, 1]];
const LIDS = ['Eyelids', ['closed', 'Closed', 0, 1], ['lidShade', 'Shade on the eyes', 0, 1.5]];
const HAIR = ['Hair', ['dark', 'Brown pigment', 0, 8], ['red', 'Red pigment', 0, 4], ['rough', 'Dryness', 0.2, 0.6], ['wet', 'Wet', 0, 1]];
const LOCKS = ['Hair', ['dye', 'Colour'], ['brow', 'Eyebrows'], ['stiff', 'Stiffness', 0, 1], ['rough', 'Dryness', 0.2, 0.6], ['wind', 'Wind', 0, 6]];
// for a face: one lamp from above and beside it, and little else, so that brow, nose and chin throw shade
const PORTRAIT = { side: 0.7, height: 0.72, strength: 2.1, room: 0.24 };
const LIGHT = [
  'Light',
  ['side', 'Around', -3.14, 3.14],
  ['height', 'Height', -0.3, 1.5],
  ['strength', 'Lamp', 0, 3],
  ['room', 'Room', 0, 1],
  ['learned', 'Light spread by the network'],
];
const turned = (y) => ({ yaw: y, pitch: 0.1 });

const VIEWS = {
  Skin: { groups: SKIN, make: () => [ball()], cam: { far: 0.24, ...turned(0.3) }, hint: 'Tap to press the skin, drag to turn.' },
  Tones: {
    groups: SKIN.map((g, i) => (i ? g : g.filter((r) => r[0] !== 'tone'))),
    make: () =>
      Array.from({ length: 6 }, (_, i) => ({ ...ball(0.022, 'skin', [((i % 3) - 1) * 0.052, i < 3 ? 0.027 : -0.027, 0], 64), tone: i / 5 })),
    cam: { far: 0.34, ...turned(0) },
    hint: 'From the lightest to the darkest skin.',
  },
  Ear: {
    groups: SKIN,
    make: () => [ear()],
    cam: { far: 0.19, ...turned(0.35) },
    light: { side: 2.75, height: 0.35, strength: 2.4, room: 0.32 },
    hint: 'A thin, curved sheet with the lamp behind it. Tap to press.',
  },
  Eye: { groups: [EYE], make: () => [ball(0.012, 'eyes')], cam: { far: 0.062, ...turned(0.25) }, hint: 'Look at the iris from the side.' },
  Lips: { groups: SKIN, make: () => [mouth()], cam: { far: 0.17, yaw: 0.35, pitch: 0.05 }, hint: 'Lips are thin skin over much blood.' },
  Finger: {
    groups: SKIN,
    make: () => [finger()],
    cam: { far: 0.12, yaw: 0.45, pitch: 0.15 },
    hint: 'Tap to press: the blood takes a moment to come back.',
  },
  Hair: { groups: [HAIR], make: () => [], hair: true, cam: { far: 0.42, ...turned(0.4) }, hint: 'A lock of 9,000 strands.' },
  Alex: {
    groups: [FLAWS, MAPS, ...SKIN, EYE, LIDS, LOCKS],
    make: async () => [await loadCharacter(PEOPLE.alex.file, { ...PEOPLE.alex, ...SKINS[worn], ...HAIRS[grown] })],
    light: PORTRAIT,
    cam: { far: 0.72, yaw: 0.35, pitch: 0.02 },
    // role, how far from where its bone begins, distance, and from where
    look: {
      Face: ['head', [0, 0.075, 0.05], 0.72, 0.35],
      Eyes: ['head', [0, 0.088, 0.09], 0.2, 0.25],
      Skin: ['head', [0.02, 0.1, 0.09], 0.26, 0.2],
      Lips: ['head', [0, 0.028, 0.09], 0.2, 0.3],
      Hair: ['head', [0, 0.0, 0], 1.3, 2.6],
      Hand: ['hand_l', [0.02, -0.09, 0.02], 0.34, 1.3],
      Whole: ['hips', [0, -0.1, 0], 3.2, 0.35],
    },
    hint: 'Tap to press the skin, drag to turn. Hair and face react to all the sliders and buttons.',
  },
  Sam: {
    groups: [FLAWS, ...SKIN, EYE, LIDS, ['Hair', ['brow', 'Eyebrows']]],
    make: async () => [await loadCharacter(PEOPLE.sam.file, PEOPLE.sam)],
    light: PORTRAIT,
    cam: { far: 0.85, yaw: 0.35, pitch: 0.02 },
    look: { Face: ['head', [0, 0.08, 0.05], 0.85, 0.35], Whole: ['hips', [0, -0.1, 0], 3.4, 0.35] },
    hint: 'The other free character: no picture, all of its skin comes from numbers.',
  },
};

// ---- small sums ----
const add = (a, b, s = 1) => a.map((v, i) => v + s * b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => v.map((a) => a / Math.hypot(...v));

const cam = { yaw: 0.3, pitch: 0.1, far: 0.24, at: [0, 0, 0] };
const TAN = Math.tan(0.3); // of half the angle that the picture is high
function eyeOf() {
  const away = [Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)],
    right = [Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)];
  return { eye: add(cam.at, away, cam.far), away, right, up: cross(away, right) };
}
function viewOf({ eye, away, right, up }, wide) {
  const near = cam.far * 0.05,
    end = cam.far * 20,
    t = TAN * Math.max(1, 0.85 / wide), // on a narrow screen the width counts
    r = [right.map((v) => v / t / wide), up.map((v) => v / t), away.map((v) => (v * end) / (near - end)), away.map((v) => -v)];
  const move = r.map((row) => -dot(row, eye));
  move[2] += (near * end) / (near - end);
  return { view: new Float32Array([0, 1, 2].flatMap((a) => r.map((row) => row[a])).concat(move)), t };
}

// ---- start ----
let device, context, format;
const canvas = $('picture');
const say = (text) => ($('message').textContent = text);

async function start() {
  const card = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!card) return say('This page needs WebGPU. Current versions of Chrome, Edge, Safari and Firefox have it on most devices.');
  const timing = card.features.has('timestamp-query');
  device = await card.requestDevice({ requiredFeatures: timing ? ['timestamp-query'] : [] });
  device.lost.then((i) => i.reason !== 'destroyed' && say('The graphics card has stopped. Please load the page again.'));
  device.addEventListener('uncapturederror', (e) => console.error(e.error.message));
  format = navigator.gpu.getPreferredCanvasFormat();
  context = canvas.getContext('webgpu');
  context.configure({ device, format, alphaMode: 'opaque' });
  screen = createScreen(device, canvas, { format, samples: SAMPLES });
  clock = timing ? stopwatch() : null;
  backdrop = await makeBackdrop();
  buildViews();
  await show(decodeURIComponent(location.hash.slice(1)) in VIEWS ? decodeURIComponent(location.hash.slice(1)) : 'Skin');
  requestAnimationFrame(draw);
}

// A quiet wall, a little brighter behind the shape.
let backdrop, clock;
async function makeBackdrop() {
  const module = device.createShaderModule({
    code: /* wgsl */ `
    @group(0) @binding(0) var<uniform> room: vec4f;
    struct Out { @builtin(position) clip: vec4f, @location(0) uv: vec2f }
    @vertex fn whole(@builtin(vertex_index) i: u32) -> Out { let p = vec2f(f32(i & 1u), f32(i >> 1u)) * 4 - 1; return Out(vec4f(p, 1, 1), p); }
    @fragment fn wall(i: Out) -> @location(0) vec4f {
      let c = mix(vec3f(0.80, 0.79, 0.77), vec3f(0.955, 0.95, 0.94), exp(-dot(i.uv, i.uv) * 0.7)); let dark = vec3f(0.10, 0.11, 0.12) * (1.5 - 0.5 * length(i.uv));
      return vec4f(mix(dark, c, room.x) + (fract(sin(dot(i.clip.xy, vec2f(12.99, 78.23))) * 43758.5) - 0.5) / 255, 1);
    }`,
  });
  const uniform = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const pipe = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module },
    fragment: { module, targets: [{ format }] },
    multisample: { count: SAMPLES },
    depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always' },
  });
  const group = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniform } }] });
  return (pass) => {
    device.queue.writeBuffer(uniform, 0, new Float32Array([Math.min(1, set.room / 0.3), 0, 0, 0]));
    pass.setPipeline(pipe);
    pass.setBindGroup(0, group);
    pass.draw(3);
  };
}

// Time on the graphics card between the first and the last pass.
function stopwatch() {
  const query = device.createQuerySet({ type: 'timestamp', count: 2 }),
    U = GPUBufferUsage;
  const buffer = device.createBuffer({ size: 16, usage: U.QUERY_RESOLVE | U.COPY_SRC }),
    read = device.createBuffer({ size: 16, usage: U.COPY_DST | U.MAP_READ });
  let busy = false,
    mean = 0;
  return {
    query,
    after(e) {
      if (busy) return;
      e.resolveQuerySet(query, 0, 2, buffer, 0);
      e.copyBufferToBuffer(buffer, 0, read, 0, 16);
      busy = true;
      queueMicrotask(() =>
        read.mapAsync(GPUMapMode.READ).then(
          () => {
            const [a, b] = new BigUint64Array(read.getMappedRange());
            read.unmap();
            busy = false;
            const ms = Number(b - a) / 1e6;
            if (ms >= 0 && ms < 1000) mean = mean ? mean * 0.9 + ms * 0.1 : ms;
            $('speed').textContent = `${mean.toFixed(1)} ms`;
          },
          () => {},
        ),
      );
    },
  };
}

// ---- what is shown ----
let shown = null,
  asked = 0;
async function show(name) {
  const mine = ++asked,
    view = VIEWS[name];
  say('Getting ready …');
  let meshes, parts;
  try {
    meshes = await view.make();
    const options = { format, depth: 'depth24plus', samples: SAMPLES, shadow: meshes.length > 1 ? 512 : 2048 };
    parts = await Promise.all(meshes.map((m) => createCharacter(device, options, m)));
    if (view.hair) parts.push(await createHair(device, options, growLock()));
  } catch (e) {
    if (mine !== asked) return;
    console.warn(e.message);
    for (const b of $('views').children) b.ariaPressed = b.textContent === shown?.name;
    say(
      name in { Alex: 1, Sam: 1 }
        ? name +
            ' is not here. Put the repo NeuralCharacterEngine next to this one and serve the folder that holds both, or drop any .glb character onto this page.'
        : e.message,
    );
    return;
  }
  if (mine !== asked) return parts.forEach((p) => p.destroy());
  const old = shown;
  shown = { name, view, meshes, parts, state: meshes.map((m) => new SkinState(m.points.length / 3)), touched: true };
  old?.parts.forEach((p) => p.destroy());
  Object.assign(cam, { at: [0, 0, 0] }, view.cam);
  act = null;
  if (view.look) {
    shown.matrices = poseOf(meshes[0], standing({}, 0));
    lookAt(Object.values(view.look)[0]);
    if (parts[0].hair) set.dye = parts[0].hairColour;
  }
  if (view.light) Object.assign(set, view.light);
  else if (old?.view.light) Object.assign(set, { side: 0.55, height: 0.6, strength: 1.7, room: 0.32 });
  $('hint').textContent = view.hint;
  for (const b of $('views').children) b.ariaPressed = b.textContent === name;
  history.replaceState(null, '', `#${encodeURIComponent(name)}`);
  buildControls();
  say('');
}

function boneOf(role) {
  const { joints, extras } = shown.meshes[0];
  return Math.max(0, joints.indexOf(extras.neural_character?.roles?.[role] ?? role));
}
// Where a bone begins now, and a little further, as the bone is turned.
function placeOf([role, by]) {
  const { places } = shown.meshes[0],
    j = boneOf(role),
    m = shown.matrices.subarray(12 * j, 12 * j + 12);
  // an arm that hangs down has turned axes: what is added to it is not
  const p = [0, 1, 2].map((a) => places[3 * j + a] + (role.startsWith('hand') ? 0 : by[a]));
  return [0, 1, 2].map((a) => m[4 * a] * p[0] + m[4 * a + 1] * p[1] + m[4 * a + 2] * p[2] + m[4 * a + 3] + (role.startsWith('hand') ? by[a] : 0));
}
const does = (name) => (act = { of: MOVES[name], since: now });
const lookAt = (look) => Object.assign(cam, { at: placeOf(look), far: look[2], yaw: look[3], pitch: 0.02 });

// Another skin or other hair for Alex, seen from where one looks now.
async function wear(skin, hair) {
  const from = structuredClone(cam);
  [worn, grown] = [skin, hair];
  await show('Alex');
  if (shown.name === 'Alex') Object.assign(cam, from);
}

function buildViews() {
  for (const name of Object.keys(VIEWS)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.ariaPressed = false;
    b.onclick = () => show(name);
    $('views').append(b);
  }
}

const ACTS = {
  Run: { heat: 1, chill: 0, wind: 0 },
  Rest: { heat: 0, chill: 0, wind: 0 },
  Shower: { pour: 1 },
  'Cold wind': { heat: 0, chill: 1, wind: 1 },
};
let story = null, // the numbers that change by themselves
  act = null; // what the character does

function buildControls() {
  const box = $('controls');
  box.replaceChildren();
  const field = (title) => {
    const f = document.createElement('fieldset'),
      l = document.createElement('legend');
    l.textContent = title;
    f.append(l);
    box.append(f);
    return f;
  };
  const buttons = (f, names, act) => {
    const row = document.createElement('div');
    row.className = 'row';
    for (const n of names) {
      const b = document.createElement('button');
      b.textContent = n;
      b.onclick = () => act(n);
      row.append(b);
    }
    f.append(row);
    return row;
  };
  if (shown.view.look) buttons(field('Look at'), Object.keys(shown.view.look), (n) => lookAt(shown.view.look[n]));
  if (shown.view.look) buttons(field('Move'), Object.keys(MOVES), does);
  if (shown.name === 'Alex' && VIEWS.Alex.skins !== false) {
    const small = matchMedia('(pointer: coarse)').matches, // phones and tablets
      row = buttons(field('Skin of Alex'), Object.keys(SKINS).filter((n) => !small || !n.endsWith('full size')), (n) => wear(n, grown)),
      hairs = buttons(field('Hair of Alex'), Object.keys(HAIRS), (n) => wear(worn, n));
    for (const b of row.children) b.ariaPressed = b.textContent === worn;
    for (const b of hairs.children) b.ariaPressed = b.textContent === grown;
  }
  // eyes and hair do not use the network
  const light = shown.view.groups.includes(SKIN[0]) || shown.name === 'Tones' ? LIGHT : LIGHT.filter((r) => r[0] !== 'learned');
  for (const [title, ...rows] of [...shown.view.groups, light]) {
    const f = field(title);
    for (const [key, text, from, to] of rows) {
      const label = document.createElement('label'),
        input = document.createElement('input');
      if (from === undefined) {
        const tick = typeof set[key] === 'boolean';
        label.className = tick ? 'tick' : 'pick';
        input.type = tick ? 'checkbox' : 'color';
        tick ? (input.checked = set[key]) : (input.value = set[key]);
        tick ? label.append(input, text) : label.append(text, input);
        input.oninput = () => change(key, tick ? input.checked : input.value);
      } else {
        const number = document.createElement('output');
        label.className = 'slide';
        Object.assign(input, { type: 'range', min: from, max: to, step: 0.01, value: set[key] });
        number.value = (+set[key]).toFixed(2);
        input.dataset.key = key;
        label.append(text, number, input);
        input.oninput = () => {
          number.value = (+input.value).toFixed(2);
          if (['sweat', 'wet', 'cold', 'blood'].includes(key)) story = null;
          change(key, +input.value);
        };
      }
      f.append(label);
    }
    if (title === 'Water and cold') buttons(f, Object.keys(ACTS), begin);
  }
}
function change(key, value) {
  set[key] = value;
  shown.touched = true;
}
function begin(name) {
  const { pour, ...weather } = ACTS[name];
  story ??= Object.assign(new SkinState(1), { pace: 6 });
  for (const k of ['blood', 'sweat', 'wet', 'cold']) story[k][0] = set[k];
  story.flush[0] = set.blood;
  Object.assign(story, weather);
  if (pour) story.pour(pour);
  if (weather.wind !== undefined) tell('wind', 4 * weather.wind);
  shown.touched = true;
}
function follow() {
  for (const k of ['blood', 'sweat', 'wet', 'cold']) tell(k, story[k][0]);
}
// Sets a number and the slider that shows it.
function tell(key, value) {
  set[key] = value;
  const input = document.querySelector(`input[data-key=${key}]`);
  if (!input) return;
  input.value = value;
  input.previousElementSibling.value = (+value).toFixed(2);
}

// ---- one picture ----
let screen,
  last = 0,
  now = 0;
function update(dt) {
  if (shown.view.look) move();
  if (story) {
    story.step(dt);
    follow();
  }
  const { parts, meshes, state } = shown;
  meshes.forEach((m, k) => {
    const s = state[k],
      part = parts[k];
    if (shown.touched) {
      part.look({ ...set, tone: m.tone ?? set.tone, fabric: { brows: { colour: set.brow } } });
      if (shown.view.look) part.eyes({ closed: set.closed, blink: true, within: 0.3 });
      part.hair?.look({ colour: set.dye, rough: set.rough, stiffness: set.stiff });
    }
    const pressed = s.any;
    if (pressed) {
      s.pressed.forEach((p, i) => (s.pressed[i] = p * Math.exp(-dt / 0.7)));
      s.any = s.pressed.some((p) => p > 0.004);
    }
    if (shown.touched || story || pressed)
      part.values({
        blood: pressed ? s.pressed.map((p) => set.blood * (1 - p) - p) : set.blood,
        sweat: set.sweat,
        wet: set.wet,
        runs: set.runs || null, // at 0 drops run wherever it is very wet
        cold: set.cold,
        wind: [-set.wind, 0, -0.3 * set.wind],
      });
  });
  if (shown.view.hair) {
    parts.at(-1).look({ dark: set.dark, red: set.red, rough: set.rough });
    parts.at(-1).values({ wet: set.wet });
  }
  shown.touched = false;
}

// The character stands, breathes, looks at whoever looks at it, and does what it was told.
function move() {
  const m = shown.meshes[0],
    t = act ? now - act.since : 0;
  if (act && t > act.of[0]) act = null;
  const { eye } = eyeOf(),
    head = shown.matrices.subarray(12 * boneOf('head')),
    near = (v, most) => Math.max(-most, Math.min(most, v));
  shown.gaze ??= { eye_l: [0, 0], eye_r: [0, 0] };
  for (const [name, looks] of Object.entries(shown.gaze)) {
    const to = placeOf([name, [0, 0, 0]]).map((v, a) => eye[a] - v),
      [x, y, z] = [0, 1, 2].map((a) => head[a] * to[0] + head[4 + a] * to[1] + head[8 + a] * to[2]), // as the head sees it
      side = Math.atan2(x, z),
      goal = Math.abs(side) > 1.3 ? [0, 0] : [near(side, 0.42), near(-Math.atan2(y, Math.hypot(x, z)), 0.16)];
    goal.forEach((v, k) => (looks[k] += (v - looks[k]) * 0.2));
  }
  shown.matrices = poseOf(m, standing(act ? act.of[1](t) : {}, now, shown.gaze));
  shown.parts[0].pose(shown.matrices);
}

function draw(time) {
  const dt = Math.min(0.1, (time - last) / 1000 || 0);
  last = time;
  now += dt;
  if (shown) {
    update(dt);
    const look = eyeOf(),
      places = shown.parts.flatMap((p) => (p.places ? Object.values(p.places()) : [])),
      { width: w, height: h } = screen.begin(dt, { eye: look.eye, ahead: look.away.map((v) => -v), places }),
      { view } = viewOf(look, w / h);
    const a = set.side,
      up = Math.sin(set.height),
      flat = Math.cos(set.height);
    const frame = {
      time: now,
      dt,
      view,
      eye: look.eye,
      width: w,
      height: h,
      light: {
        to: [Math.sin(a) * flat, up, Math.cos(a) * flat],
        colour: [1, 0.95, 0.88].map((c) => c * set.strength),
        around: [0.98, 1, 1.04].map((c) => c * set.room),
      },
    };
    const e = device.createCommandEncoder();
    if (clock) e.beginComputePass({ timestampWrites: { querySet: clock.query, beginningOfPassWriteIndex: 0 } }).end();
    for (const p of shown.parts) p.prepare(e, frame);
    const pass = e.beginRenderPass({
      ...screen.pass(context.getCurrentTexture(), [0.9, 0.9, 0.9, 1]),
      ...(clock ? { timestampWrites: { querySet: clock.query, endOfPassWriteIndex: 1 } } : {}),
    });
    backdrop(pass);
    for (const p of shown.parts) p.draw(pass, frame);
    pass.end();
    clock?.after(e);
    device.queue.submit([e.finish()]);
    screen.done(dt);
  }
  requestAnimationFrame(draw);
}

// ---- hands ----
const fingers = new Map();
let moved = 0;
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 1) {
    moved = 0;
    press(e);
  }
};
canvas.onpointermove = (e) => {
  const was = fingers.get(e.pointerId);
  if (!was) return;
  const by = [e.clientX - was[0], e.clientY - was[1]];
  const gap = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  const before = fingers.size === 2 ? gap() : 0;
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  moved += Math.hypot(...by);
  if (fingers.size === 2) closer(before / Math.max(1, gap()));
  else {
    cam.yaw -= by[0] * 0.007;
    cam.pitch = Math.max(-1.4, Math.min(1.4, cam.pitch + by[1] * 0.007));
  }
};
canvas.onpointerup = canvas.onpointercancel = (e) => fingers.delete(e.pointerId);
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    closer(Math.exp(e.deltaY * 0.0012));
  },
  { passive: false },
);
const closer = (by) => (cam.far = Math.max(shown.view.cam.far * 0.12, Math.min(shown.view.cam.far * 6, cam.far * by)));

const BESIDE = { touch: 22, pen: 14, mouse: 6 }; // pixels: so far beside the skin still counts, for a finger more than for a mouse
// Pressed skin turns pale under the finger and a little beyond.
function press(e) {
  if (!shown?.meshes.length) return;
  const box = canvas.getBoundingClientRect(),
    look = eyeOf(),
    wide = box.width / box.height,
    { t } = viewOf(look, wide);
  const x = (((e.clientX - box.left) / box.width) * 2 - 1) * t * wide,
    y = (1 - ((e.clientY - box.top) / box.height) * 2) * t;
  const way = unit(look.right.map((r, i) => r * x + look.up[i] * y - look.away[i]));
  shown.meshes.forEach((_, k) => {
    const hit = shown.parts[k].pick(look.eye, way, { beside: ((BESIDE[e.pointerType] || 0) * 2 * t) / box.height });
    if (!hit) return;
    const { at } = hit,
      x = shown.parts[k].points(),
      s = shown.state[k],
      wideAs = Math.min(0.006, cam.far * 0.04);
    for (let i = 0; i < s.points; i++) {
      const d = Math.hypot(x[3 * i] - at[0], x[3 * i + 1] - at[1], x[3 * i + 2] - at[2]) / wideAs;
      if (d < 2) s.pressed[i] = Math.max(s.pressed[i], Math.exp(-d * d * 1.4));
    }
    s.any = true;
  });
}

// Any other character: drop its file here.
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', async (e) => {
  e.preventDefault();
  const file = e.dataTransfer.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  VIEWS.Alex.make = async () => [await loadCharacter(url)];
  VIEWS.Alex.skins = false;
  await show('Alex');
});

// for the tests
window.demo = {
  set,
  cam,
  show,
  begin,
  does,
  change,
  lookAt: (name) => lookAt(shown.view.look[name]),
  get shown() {
    return shown;
  },
  freeze: (t) => {
    now = t;
  },
};
start().catch((e) => say(e.message));
