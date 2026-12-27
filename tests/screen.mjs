// How many points the picture gets on graphics cards of different speed: needs no browser, the cards and the clock are made up.
import { createScreen, Fit } from '../src/screen.js';

let ok = true;
const check = (good, text) => {
  ok &&= !!good;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${text}`);
};
const WIDE = 1600,
  HIGH = 1000,
  AT = { eye: [0, 1.5, 2], ahead: [0, 0, -1] };

// A page that draws for some seconds. cost(points): milliseconds the card takes for a picture; walks: somebody moves
async function run(fit, clock, seconds, cost, walks = true) {
  const sizes = [],
    end = clock.t + 1000 * seconds;
  let dt = 1 / 60,
    x = 0;
  while (clock.t < end) {
    fit.watch(dt, { ...AT, places: [[(x += walks ? 1.2 * dt : 0), 1, 0]] });
    const [w, h] = fit.size(WIDE, HIGH),
      takes = cost(w * h);
    let done;
    fit.measure({ queue: { onSubmittedWorkDone: () => new Promise((r) => (done = r)) } }, dt);
    clock.t += takes;
    done?.();
    await new Promise((r) => setImmediate(r));
    // the screen shows a new picture 60 times a second
    const whole = Math.max(1, Math.ceil(takes / (1000 / 60) - 1e-9)) * (1000 / 60);
    clock.t += whole - takes;
    dt = whole / 1000;
    sizes.push([w, takes]);
  }
  return sizes;
}
const fresh = (more) => {
  const clock = { t: 0 };
  return [new Fit({ now: () => clock.t, ...more }), clock];
};
const card = (full) => (points) => 2 + ((full - 2) * points) / (WIDE * HIGH),
  changes = (sizes) => sizes.filter(([w], k) => k && w !== sizes[k - 1][0]).length,
  last = (sizes) => sizes[sizes.length - 1];

{
  const [fit, clock] = fresh(),
    sizes = await run(fit, clock, 20, card(8));
  check(
    sizes.every(([w]) => w === WIDE),
    `a quick card draws every point: ${WIDE} across, 8 ms`,
  );
}
{
  const [fit, clock] = fresh(),
    before = await run(fit, clock, 120, card(45)),
    [w, takes] = last(before),
    late = before.slice(-3000);
  check(w < 0.8 * WIDE && w >= 0.5 * WIDE && takes < 22, `a slow one gets fewer: ${w} across, ${takes.toFixed(0)} ms instead of 45`);
  check(changes(late) <= 6, `and does not go to and fro: ${changes(late)} changes in the last ${late.length} pictures`);
  const after = await run(fit, clock, 90, card(8));
  check(last(after)[0] === WIDE, `when it has time again, all of them come back: ${last(after)[0]} across`);
}
{
  const [fit, clock] = fresh(),
    [w] = last(await run(fit, clock, 30, card(400)));
  check(w === WIDE / 2, `never less than half across, however slow: ${w}`);
}
{
  const [fit, clock] = fresh();
  let k = 0;
  const sizes = await run(fit, clock, 20, (points) => (k++ === 100 ? 900 : card(8)(points)));
  check(!changes(sizes), 'a single long wait, when something is loaded, changes nothing');
}
{
  const [fit, clock] = fresh(),
    [moving] = last(await run(fit, clock, 40, card(45))),
    still = await run(fit, clock, 10, card(45), false),
    [again] = (await run(fit, clock, 1, card(45)))[1];
  check(
    fit.mode === 'moving' && last(still)[0] === WIDE && Math.abs(again / moving - 1) < 0.25,
    `a still picture may take longer: ${last(still)[0]} across, and ${again} as soon as something moves (${moving} before)`,
  );
}
{
  const [fit] = fresh(),
    see = (dt, more) => fit.watch(dt, { ...AT, places: [[0, 1, 0]], ...more }),
    calm = Array.from({ length: 30 }, () => see(1 / 60));
  const turned = see(1 / 60, { ahead: [Math.sin(0.01), 0, -Math.cos(0.01)] });
  check(
    calm[0] === 'moving' && calm[19] === 'moving' && calm[24] === 'still' && turned === 'moving',
    'it counts as still after a third of a second in which nothing moved, and no longer when the eye turns',
  );
  for (let k = 0; k < 30; k++) see(1 / 60);
  const breath = see(1 / 60, { places: [[0, 1.001, 0]] });
  for (let k = 0; k < 30; k++) see(1 / 60);
  check(breath === 'still' && see(1 / 60, { places: [] }) === 'moving', 'breathing does not count, somebody who comes or goes does');
}
{
  const [fit] = fresh(),
    phone = fit.size(400, 800, 3),
    wall = fit.size(3840, 2160, 2);
  check(`${phone}` === '800,1600', `a phone with 3 points for each pixel gets 2: ${phone.join(' x ')}`);
  check(Math.abs((wall[0] * wall[1]) / 2.6e6 - 1) < 1e-3 && Math.abs(wall[0] / wall[1] - 16 / 9) < 2e-3, `a wall has its limit: ${wall.join(' x ')}`);
  check(`${new Fit({ moving: { most: 1e5 } }).size(1000, 1000)}` === '316,316', 'and the limit can be set');
}
{
  // the textures of it
  globalThis.GPUTextureUsage = { RENDER_ATTACHMENT: 16 };
  const alive = new Set(),
    device = {
      createTexture(about) {
        const it = { about, createView: () => it, destroy: () => alive.delete(it) };
        alive.add(it);
        return it;
      },
      queue: { onSubmittedWorkDone: async () => {} },
    },
    canvas = { clientWidth: 300, clientHeight: 200 },
    screen = createScreen(device, canvas, { format: 'rgba8unorm' }),
    shown = { createView: () => 'shown' };
  const first = screen.begin(0.016, AT),
    { colorAttachments: c, depthStencilAttachment: d } = screen.pass(shown);
  screen.done(0.016);
  check(
    first.width === 300 && canvas.width === 300 && canvas.height === 200 && c[0].resolveTarget === 'shown' && c[0].view.about.format === 'rgba8unorm',
    'the canvas has the size of the textures, and edges are smoothed onto it',
  );
  canvas.clientWidth = 500;
  screen.begin(0.016, AT);
  screen.begin(0.016, AT);
  const now = [...alive].map((t) => t.about.size.join());
  check(d.view.about.format === 'depth24plus' && now.join(' ') === '500,200 500,200', 'another size makes new textures and gives back the old ones');
  screen.destroy();
  const plain = createScreen(device, canvas, { format: 'rgba8unorm', samples: 1 });
  plain.begin(0.016, AT);
  check(plain.pass(shown).colorAttachments[0].view === 'shown' && alive.size === 1, 'with one sample it is drawn onto the canvas itself');
  plain.destroy();
  check(!alive.size, 'nothing is left over at the end');
}
process.exit(ok ? 0 : 1);
