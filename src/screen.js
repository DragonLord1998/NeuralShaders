// The picture on the screen: as many points as the graphics card can keep up with, and the textures for them.

// For a picture in which something moves, and for one that stands still. most: points at most. slow, quick: milliseconds of the graphics card for one
// picture; above the first it gets fewer points, below the second more. least: the smallest share of the width. A still picture may take longer,
// because edges are looked at then and nothing can jerk.
const PACE = {
    moving: { most: 2.6e6, slow: 30, quick: 22, least: 0.5 },
    still: { most: 6e6, slow: 60, quick: 40, least: 0.6 },
  },
  DENSE = 2, // points for one pixel of the page in each direction, at most: more cannot be seen
  STALL = 250, // milliseconds
  STILL = 0.12, // metres a second: slower than this counts as standing still
  CALM = 0.35; // seconds of it until the picture is drawn in full

// How large the picture should be; learned apart for moving and for still pictures. It waits longer each time a larger picture turned out too slow.
// Needs no browser. given: { moving, still } with other numbers than above; now: a clock in milliseconds
export class Fit {
  constructor({ moving, still, now = () => performance.now() } = {}) {
    const fresh = (pace) => ({ ...pace, scale: 1, busy: 8, stalls: 0, late: [], pictures: 0, wait: 0, rest: 6000 });
    this.moving = fresh({ ...PACE.moving, ...moving });
    this.still = fresh({ ...PACE.still, ...still });
    Object.assign(this, { mode: 'moving', now, pictures: 0, timing: false, calm: 0, was: null });
  }

  // share of the full width and height
  get scale() {
    return this[this.mode].scale;
  }

  // Does anything move that one would see? eye: where one looks from, ahead: the direction of it, length 1; places: some points of whoever is in the
  // picture, [x, y, z] each: head, hands and feet will do
  watch(dt, { eye, ahead, places = [] }) {
    const now = [eye, ahead.map((v) => 2 * v), ...places], // a turn of the eye counts as it moves things two metres away
      was = this.was;
    this.was = now;
    if (!was || was.length !== now.length || dt <= 0) return (this.mode = 'moving');
    const most = Math.max(...now.map((p, k) => Math.hypot(...p.map((v, i) => v - was[k][i]))));
    this.calm = most / dt > STILL ? 0 : this.calm + dt;
    return (this.mode = this.calm < CALM ? 'moving' : 'still');
  }

  // wide, high: of the canvas on the page; dense: devicePixelRatio
  size(wide, high, dense = 1) {
    const { most, scale } = this[this.mode],
      k = Math.min(dense, DENSE),
      full = wide * high * k * k,
      share = k * scale * Math.min(1, Math.sqrt(most / Math.max(1, full)));
    return [wide, high].map((v) => Math.max(1, Math.round(v * share)));
  }

  // after each picture was handed to the graphics card; dt: seconds since the one before
  measure(device, dt) {
    const m = this[this.mode],
      { slow, quick, least } = m;
    if (!this.timing && this.pictures++ % 3 === 0) {
      this.timing = true;
      const t = this.now();
      device.queue.onSubmittedWorkDone().then(
        () => {
          this.timing = false;
          const d = this.now() - t;
          // one very long picture is something that was loaded just then; from the third in a row on it is the card
          m.stalls = d < STALL ? 0 : m.stalls + 1;
          if (!m.stalls || m.stalls > 2) m.busy += 0.3 * (Math.min(d, STALL) - m.busy);
        },
        () => (this.timing = false),
      );
    }
    m.late.push(dt > 0.024 && dt < 0.25 ? 1 : 0);
    if (m.late.length > 30) m.late.shift();
    if (++m.pictures < 18) return; // since the last change
    const now = this.now(),
      missed = m.late.reduce((a, v) => a + v, 0),
      jerks = this.mode === 'moving' && missed > 5 && m.busy > 13,
      smooth = this.mode === 'still' || (m.late.length > 29 && missed < 2);
    let to = m.scale;
    if (jerks || m.busy > slow) {
      to = Math.max(least, m.scale * Math.max(0.7, Math.min(0.9, Math.sqrt((slow * 0.4) / m.busy))));
      m.wait = now + m.rest;
      m.rest = Math.min(40000, m.rest * 2);
    } else if (m.scale < 1 && smooth && m.busy < quick && now > m.wait) to = Math.min(1, m.scale * 1.1);
    if (to === m.scale) return;
    Object.assign(m, { scale: to, pictures: 0, late: [] });
  }
}

// The textures that go with it. options: format, depth and samples as for createCharacter; everything else goes to Fit
export function createScreen(device, canvas, { format, depth = 'depth24plus', samples = 4, ...pace }) {
  const fit = new Fit(pace);
  let textures = null,
    made = '';
  const free = () => textures?.forEach((t) => t.destroy());
  return {
    fit,
    // Before each picture: gives the canvas its size and returns { width, height }. seen: { eye, ahead, places }, see watch
    begin(dt, seen) {
      if (seen) fit.watch(dt, seen);
      const [width, height] = fit.size(canvas.clientWidth, canvas.clientHeight, globalThis.devicePixelRatio);
      if (made !== `${width} ${height}`) {
        made = `${width} ${height}`;
        Object.assign(canvas, { width, height });
        free();
        // with one sample the picture is drawn onto the canvas itself
        textures = (samples > 1 ? [depth, format] : [depth]).map((f) =>
          device.createTexture({ size: [width, height], format: f, sampleCount: samples, usage: GPUTextureUsage.RENDER_ATTACHMENT }),
        );
      }
      return { width, height };
    },
    // for beginRenderPass. onto: the texture that is shown, context.getCurrentTexture(); behind: the colour where nothing is
    pass(onto, behind = [0, 0, 0, 1]) {
      const [deep, colour] = textures.map((t) => t.createView()),
        clear = { loadOp: 'clear', clearValue: behind };
      return {
        colorAttachments: [
          colour
            ? { view: colour, resolveTarget: onto.createView(), ...clear, storeOp: 'discard' }
            : { view: onto.createView(), ...clear, storeOp: 'store' },
        ],
        depthStencilAttachment: { view: deep, depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 },
      };
    },
    // after device.queue.submit
    done(dt) {
      fit.measure(device, dt);
    },
    destroy() {
      free();
      textures = null;
      made = '';
    },
  };
}
