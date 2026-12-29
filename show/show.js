// A page for a demo: somebody on a stage, a bar with the name on top, a panel with a few controls beside or below, for a phone, a tablet and a mouse.
//
//   import { createShow, chips, segment, slider } from '../NeuralShaders/show/show.js';
//   const show = await createShow({ name: 'NeuralMotion', what: 'Ready movements' });   // null if there is no WebGPU; the page says so itself
//   const { mesh, drawing } = await show.character('alex');                              // or 'sam'; free characters of NeuralCharacterEngine
//   show.panel(chips([['walk', 'Walk'], ['wave', 'Wave']], 'walk', (id) => {}), slider({ label: 'Speed', min: 0, max: 2, value: 1, on: (v) => {} }));
//   show.run((dt) => { drawing.pose(bones); return { things: [drawing], tall: 1.7, places, middle: [x, z] }; });
//
// The pointer turns the picture, comes closer and moves it. It never touches anybody.
import { createCharacter, readCharacter } from '../src/index.js';
import { Stage } from './stage.js';

const ENGINE = new URL('../../NeuralCharacterEngine/examples/', import.meta.url),
  SHAPES = new URL('../shapes/', import.meta.url),
  MAPS = { alex: new URL('../maps/alex.jpg', import.meta.url) },
  COLOURS = { alex: new URL('../maps/alex_colour.jpg', import.meta.url) },
  FACES = { alex: { url: new URL('../maps/alex_face.jpg', import.meta.url), at: [0.609375, 0.2099609375, 0.28125, 0.45703125] } }; // see tools/alex_face.py

export const el = (tag, set = {}, ...inside) => {
  const e = Object.assign(document.createElement(tag), set);
  e.append(...inside.filter((q) => q !== null && q !== undefined));
  return e;
};

// ---- controls. Each is an element with set(value), which shows a value and tells nobody ----
const pressed = (box, now) => {
  for (const b of box.children) b.ariaPressed = String(b.value === String(now));
};
const choice = (kind) => (list, now, on, label) => {
  const box = el('div', { className: kind, role: 'group', ariaLabel: label || null });
  const fill = (all) =>
    box.replaceChildren(...all.map(([value, text]) => el('button', { value, textContent: text, onclick: () => (box.set(value), on(value)) })));
  fill(list);
  box.set = (value) => {
    pressed(box, (now = value));
    box.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  box.fill = (all) => (fill(all), pressed(box, now), (box.scrollLeft = 0));
  pressed(box, now);
  return box;
};
/** many short words: a rail that slides on a phone, rows elsewhere */
export const chips = choice('rail');
/** two to four that belong together */
export const segment = choice('segment');

/** text: a value -> how it is written; ends: words below both ends */
export function slider({ label, min = 0, max = 1, step = 0.01, value = 0, text = (v) => `${Math.round(v * 100)} %`, ends = null, on }) {
  const id = `s-${label.toLowerCase().replace(/\W+/g, '-')}`,
    input = el('input', { type: 'range', id, min, max, step, value }),
    said = el('output', { htmlFor: id }),
    box = el('div', { className: 'slide' }, el('label', { htmlFor: id, textContent: label }), said, input, ends && el('small', {}, ...ends.map((t) => el('span', { textContent: t }))));
  const tell = () => {
    said.textContent = text(+input.value);
    input.style.setProperty('--b', (input.value - min) / (max - min));
  };
  input.oninput = () => (tell(), on(+input.value));
  box.set = (v) => ((input.value = v), tell());
  tell();
  return box;
}

const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 8 12l6.5 7"/></svg>';

class Show {
  constructor({ name, what }) {
    this.root = document.documentElement;
    this.canvas = el('canvas', { id: 'view', tabIndex: 0, role: 'img', ariaLabel: `${what}. Drag to turn, pinch or scroll to come closer.` });
    const back = el('a', { href: new URL('../../NeuralStudio/', import.meta.url), innerHTML: `${arrow}<span>Neural Studio</span>`, ariaLabel: 'To Neural Studio' }),
      title = el('h1', {}, el('b', { textContent: name }), el('span', { textContent: what })),
      code = el('a', { href: `https://github.com/DragonLord1998/${name}`, textContent: 'Code' });
    this.grip = el('button', { id: 'grip', ariaLabel: 'Fold the panel', ariaExpanded: 'true' });
    this.page = el('div', { id: 'page' });
    this.deck = el('section', { id: 'deck', hidden: true, ariaLabel: 'Controls' }, this.grip, this.page);
    this.notice = el('div', { id: 'notice', role: 'status' });
    document.body.replaceChildren(this.canvas, el('header', { id: 'bar' }, back, title, code), this.deck, this.notice);
    this.grip.onclick = () => {
      this.grip.ariaExpanded = String(!this.deck.classList.toggle('small'));
      this.layout();
    };
    this.layout();
    addEventListener('resize', () => this.layout());
  }

  say(title, text = '') {
    this.notice.hidden = !title;
    this.notice.replaceChildren(el('b', { textContent: title || '' }), el('p', { textContent: text }));
  }

  /** the controls, from top to bottom */
  panel(...inside) {
    this.page.replaceChildren(...inside.filter(Boolean));
    this.deck.hidden = false;
    this.layout();
    new ResizeObserver(() => this.layout()).observe(this.deck);
  }

  layout() {
    const W = innerWidth,
      H = innerHeight,
      phone = Math.min(W, H) < 600,
      side = W > H && (phone || W >= 860) ? 'right' : 'bottom',
      asked = new URLSearchParams(location.search).get('ui'); // for tests: touch or desk
    Object.assign(this.root.dataset, { ui: phone ? 'phone' : 'wide', side, touch: String(asked ? asked === 'touch' : matchMedia('(pointer: coarse)').matches) });
    const box = this.deck.hidden ? null : this.deck.getBoundingClientRect();
    this.goal = { left: 0, top: 56, right: box && side === 'right' ? W - box.left : 0, bottom: box && side === 'bottom' ? H - box.top : 0 };
    this.root.style.setProperty('--beside', `${this.goal.right}px`);
    if (this.stage && !this.placed) ((this.placed = true), Object.assign(this.stage.free, this.goal));
  }

  // One finger or the mouse turns, two fingers come closer and move the picture
  hands() {
    const { canvas, stage } = this,
      down = new Map(),
      pair = () => {
        const [a, b] = [...down.values()];
        return { gap: Math.hypot(a[0] - b[0], a[1] - b[1]), at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      };
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      down.set(e.pointerId, [e.clientX, e.clientY, e.button === 2 || e.shiftKey]);
    };
    canvas.onpointermove = (e) => {
      const was = down.get(e.pointerId);
      if (!was) return;
      const before = down.size === 2 && pair();
      down.set(e.pointerId, [e.clientX, e.clientY, was[2]]);
      if (before) {
        const now = pair();
        if (before.gap > 1) stage.closer(now.gap / before.gap);
        stage.slide(now.at[0] - before.at[0], now.at[1] - before.at[1]);
      } else if (down.size === 1) stage[was[2] ? 'slide' : 'turn'](e.clientX - was[0], e.clientY - was[1]);
    };
    canvas.onpointerup = canvas.onpointercancel = (e) => down.delete(e.pointerId);
    canvas.oncontextmenu = (e) => e.preventDefault();
    canvas.addEventListener('wheel', (e) => (e.preventDefault(), stage.closer(Math.exp(-e.deltaY * (e.deltaMode ? 0.03 : 0.0012)))), { passive: false });
    canvas.onkeydown = (e) => {
      const way = { ArrowLeft: [24, 0], ArrowRight: [-24, 0], ArrowUp: [0, 16], ArrowDown: [0, -16] }[e.key];
      if (way) (e.preventDefault(), stage.turn(...way));
      if ('+='.includes(e.key)) stage.closer(1.15);
      if (e.key === '-') stage.closer(1 / 1.15);
    };
  }

  /** name: 'alex' or 'sam', or the address of a .glb -> { mesh, drawing, file } */
  async character(name) {
    const own = /^\w+$/.test(name),
      get = async (at, must = true) => {
        const r = await fetch(at).catch(() => null);
        if (r?.ok) return r.arrayBuffer();
        if (must) throw Error(`${String(at).split('/').pop()} could not be loaded. It lies in NeuralCharacterEngine, which has to stand beside this folder.`);
        return null;
      },
      [file, shape, maps, skin, face] = await Promise.all([get(own ? new URL(`${name}.glb`, ENGINE) : name), own ? get(new URL(`${name}.shape`, SHAPES), false) : null, MAPS[name] ? get(MAPS[name], false) : null, COLOURS[name] ? get(COLOURS[name], false) : null, FACES[name] ? get(FACES[name].url, false) : null]),
      mesh = readCharacter(file, { shape, maps, pictures: skin ? { skin } : {}, fine: face && { bytes: face, at: FACES[name].at } }),
      drawing = await createCharacter(this.stage.device, this.stage.options, mesh);
    return { mesh, drawing, file };
  }

  /** each(dt) -> what `draw` of stage.js wants, and `middle`, where on the floor somebody is; or null as long as there is nothing */
  run(each) {
    let last = 0,
      first = true;
    const draw = (time) => {
      requestAnimationFrame(draw);
      const dt = Math.min(0.1, (time - last) / 1000 || 0.016);
      last = time;
      const now = each(dt);
      if (!now) return;
      const { stage, goal } = this;
      for (const k of Object.keys(goal)) stage.free[k] += (goal[k] - stage.free[k]) * (1 - Math.exp(-dt * 14));
      if (now.middle) stage.middle = stage.middle.map((v, i) => v + (now.middle[i] - v) * (first ? 1 : 1 - Math.exp(-dt * 6)));
      stage.draw(dt, now.things, now);
      if (first) this.say((first = false) || '');
    };
    requestAnimationFrame(draw);
  }
}

export async function createShow(options) {
  const show = new Show(options);
  show.say('Getting ready', 'The character is on the way.');
  show.stage = await Stage.create(show.canvas).catch((e) => (console.error(e), null));
  if (!show.stage) {
    const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
    show.say('This browser cannot show the demo', apple ? 'It needs WebGPU: iOS or iPadOS 26 or later, in Safari.' : 'It needs WebGPU: a current Chrome, Edge, Safari or Firefox.');
    return null;
  }
  show.stage.device.lost.then((i) => i.reason !== 'destroyed' && show.say('The graphics card has stopped', 'Load the page again.'));
  show.layout();
  show.hands();
  return show;
}
