// Goosebumps, sweat and water. Everything sits on the body as it was made (rest place, metres), so that it goes along when the body moves. No maps, no unwrapping:
// domes stand on points of a tilted 3D lattice that lie close to the surface; drops run in upright columns of such a lattice.
// domes, waves and dice are where most of the time goes. moisture works them out; moistureLooked in water_table.js finds them in a small table.
export const moistureWith = (lattice) => /* wgsl */ `
struct Bumps { slope: vec3f, cover: f32 }   // slope: rise per metre along the surface; cover: 0 none .. 1
// How much of a dome of this radius can still be seen when a pixel covers foot metres.
fn domesSeen(foot: f32, radius: f32) -> f32 { return 1 - smoothstep(0.25, 0.7, foot / radius); }
// What part of the surface lies under them, for a surface that faces this way (they are laid on along three axes).
fn domesShare(normal: vec3f, wide: f32, grown: f32) -> f32 {
  let there = smoothstep(vec3f(0.5), vec3f(0.62), abs(normal));
  return 1.06 * wide * wide * smoothstep(0.1, 1.05, grown) * dot(abs(normal), there * there);
}
${lattice}
// Drops that run down and leave a trail. down: where gravity points on the body as it was made, length 1.
// poured false: drops of sweat, slow, that stick and slip. true: water that flows; it is quicker, joins to threads where there is much of it, and
// from afar its threads are drawn a pixel wide, so that one still sees it. Waves travel down with it: a smooth thread on upright skin would never
// throw the light of a lamp above into the eye, and it is this glitter that shows running water.
fn runs(at: vec3f, normal: vec3f, down: vec3f, grown: f32, time: f32, foot: f32, poured: bool) -> Bumps {
  var out = Bumps(vec3f(0), 0);
  let seen = 1 - select(smoothstep(0.0009, 0.0030, foot), smoothstep(0.0035, 0.0080, foot), poured);
  if (grown <= 0 || seen <= 0) { return out; }
  // The columns stand along the nearest of 26 directions: when a limb turns, drops stay where they are, fade, and begin anew, instead of sliding sideways.
  let big = max(abs(down.x), max(abs(down.y), abs(down.z))); let k = down / max(big, 1e-6);
  let far = smoothstep(vec3f(0), vec3f(0.08), abs(abs(k) - 0.5)); let steady = far.x * far.y * far.z;
  let axis = normalize(round(k));
  let u = normalize(cross(axis, select(vec3f(0, 0, 1), vec3f(1, 0, 0), abs(axis.x) < 0.6))); let w = cross(axis, u);
  let flat = vec2f(dot(normal, u), dot(normal, w)); let steep = length(flat);
  if (steep < 0.2 || steady <= 0) { return out; }
  const GAP = 0.017;   // metres between columns
  let widest = max(0.0019 * select(1.0, 1.5, poured), select(0, 0.6 * foot, poured));   // half of the widest drop
  let n = flat / steep; let q = vec2f(dot(at, u), dot(at, w)) / GAP; let y = dot(at, axis); let first = floor(q - 0.5);
  for (var i = 0; i < 4; i++) {
    let cell = first + vec2f(f32(i & 1), f32(i >> 1));
    let c = dice(vec3f(cell, dot(round(k), vec3f(1, 3, 9)) + 40));
    let to = cell + 0.5 + (c.yz - 0.5) * 0.45 - q; let aside = dot(to, vec2f(-n.y, n.x));
    if (c.x > grown * 1.1 || abs(aside) * GAP > widest + 0.13 * GAP) { continue; }   // no drop, or it runs elsewhere
    let e = dice(vec3f(cell, 77));
    // It wanders a little: skin is not smooth.
    let bend = 0.16 * (waves(vec2f(y * 55, c.y * 91)) - 0.5) + 0.10 * (waves(vec2f(y * 160, c.z * 57)) - 0.5);
    let off = dot(to, n);
    let there = (1 - smoothstep(0.34, 0.54, abs(off))) * smoothstep(0.2, 0.5, steep) * steady * select(1, smoothstep(0.0, 0.15, grown * 1.1 - c.x), poured);
    let side = (aside + bend) * GAP;                                // metres to the middle of the run
    let r = max((0.0011 + 0.0008 * e.y) * select(1.0, 1.5, poured), select(0, 0.6 * foot, poured)) * there;
    if (abs(side) >= r) { continue; }
    // It sticks and slips: the way never goes back.
    let period = 0.07 + 0.08 * e.x; let pace = mix(0.004, 0.016, e.y) * select(1.0, 5.0, poured); let beat = 0.9 + e.z;
    let gone = pace * (time + 0.85 / beat * sin(time * beat + 6.28 * e.x)) + e.z * period;
    let back = fract((gone - y) / period) * period;                  // metres above the head of the drop
    let before = period - back;                                      // metres below the head
    let along = select(-before / r, back / (2.4 * r), back < before);   // round below, drawn out above
    let d = length(vec2f(side / r, along));
    let sideways = (u * -n.y + w * n.x); let downhill = normalize(axis - normal * dot(axis, normal));
    if (d < 1) {
      out.slope += (sideways * side / r + downhill * along) * 1.1 * seen;
      out.cover = max(out.cover, (1 - smoothstep(0.8, 1.0, d)) * seen);
    }
    // The trail thins out behind it and breaks up.
    let left = max(1 - smoothstep(0.25, 0.95, back / period), select(0, 0.9 * smoothstep(0.35, 0.9, grown), poured)); let rag = waves(vec2f(y * 900, c.x * 31)); let broken = smoothstep(0.15, 0.6, left + 0.7 * (rag - 0.5));
    let t = r * 0.5 * (0.5 + 0.5 * left) * broken; let s = abs(side) / max(t, 1e-6);
    if (s < 1) {
      out.slope += sideways * side / t * select(0.5, 0.9, poured) * seen;
      if (poured) {
        let on = gone - y + 0.004 * waves(vec2f(y * 130, c.y * 47)); let near = 1 - smoothstep(0.0015, 0.0035, foot);
        out.slope += downhill * 0.8 * (near * sin(on * 700) + (1 - 0.6 * near) * sin(on * 230 + 6.28 * c.z)) * (1 - s * s) * seen;
      }
      out.cover = max(out.cover, (1 - smoothstep(0.6, 1.0, s)) * 0.85 * seen);
    }
  }
  return out;
}

// Water that covers the skin and runs is never flat: folds of 6 to 12 mm, long in the direction it runs, that travel down and break up what is mirrored.
fn sheet(at: vec3f, down: vec3f, time: f32, foot: f32) -> vec3f {
  let seen = 1 - smoothstep(0.0025, 0.0060, foot);
  if (seen <= 0) { return vec3f(0); }
  let u = normalize(cross(down, select(vec3f(0, 0, 1), vec3f(1, 0, 0), abs(down.x) < 0.6))); let w = cross(down, u);
  let y = dot(at, down) - 0.12 * time; let a = dot(at, u); let b = dot(at, w);
  // each noise lies aslant and is bent, else its squares show as a net
  let bent = 0.8 * sin(y * 47 + 60 * b) + 0.5 * sin(y * 111 - 90 * a);
  let one = waves(vec2f(a * 150 + b * 90 + y * 24 + bent, y * 28 - a * 45)) - 0.5; let two = waves(vec2f(b * 150 - a * 90 - y * 31 + 31 - bent, y * 28 + b * 52 + 17)) - 0.5;
  let three = waves(vec2f((a + b) * 70 + y * 33 + 5, y * 60 - (a - b) * 55 + bent)) - 0.5;
  return (u * one + w * two + down * three * 0.8) * 0.7 * seen;
}

struct Film {
  cover: f32,        // how much of the skin lies under water
  rough: f32,
  slope: vec3f,      // of beads and drops
  smoother: f32,     // how far the film fills the small bumps
  f0: f32,           // what it throws back straight on: water 0.02
  glint: f32,        // how much stronger than its due a lamp shows in the water
  glow: f32,         // and how much wider: added to rough, for lamps only
  far: f32,          // how much of the skin lies under beads too small to be drawn
}
// sweat: a faint shine first, then fine beads, then larger ones. gathers: how easily it beads here, 1 on brow and nose, where that begins at 0.25.
// wet: a film of water, and drops on it. flow: how much water runs over the skin here, 0 to 1: drops run by it alone, and what only clings stays in
// place as beads. Below 0 it is not known; then drops run wherever there is much sweat or water.
// The glint of a lamp on a drop is finer than a pixel and far brighter than a picture can show; an eye sees it glow. So the lamp is wider and stronger here
// than a point of light: without that drops look like pits, for both are dark on one side and light on the other.
fn filmOf(at: vec3f, normal: vec3f, down: vec3f, sweat: f32, wet: f32, flow: f32, gathers: f32, time: f32, foot: f32) -> Film {
  var out = Film(0, 0.3, vec3f(0), 0, 0.02, 1, 0, 0);
  if (sweat + wet <= 0.001) { return out; }
  let known = flow >= 0;
  // A film that covers all looks like oil: sweat leaves most of the skin matt.
  let sheen = 0.45 * smoothstep(0.0, 0.22, sweat) + 0.25 * smoothstep(0.6, 1.0, sweat);
  let least = mix(0.62, 0.22, gathers); let own = clamp((sweat - least) / (1 - least), 0, 1);
  let sweating = 0.5 * smoothstep(0.0, 0.15, own) + 0.5 * smoothstep(0.1, 0.9, own);
  let clinging = select(0.75 * smoothstep(0.35, 1.0, wet), 0.9 * smoothstep(0.08, 0.55, wet), known);
  // four times the water: twice as many drops, the rest makes them join
  let running = select(max(smoothstep(0.62, 1.0, sweat), smoothstep(0.55, 1.0, wet)), sqrt(clamp(flow, 0, 1)), known);
  let beads = max(sweating, clinging);
  // Where water runs it covers the skin; where it only clings it has drawn together to beads, and between them skin is moist, not a mirror.
  let covers = smoothstep(0.0, 0.4, flow);
  let closed = 0.96 * smoothstep(0.0, 0.7, wet) * select(1, mix(0.6, 1.0, covers), known);
  let fine = domes(at, normal, 0.0030, 0.34, 0.50, beads, foot, 11);
  let wide = select(0.24, 0.28, known); let some = max(clinging, smoothstep(0.35, 1.0, own)) * 0.85;
  let large = domes(at, normal, 0.0085, wide, 0.55, some, foot, 29);
  let run = runs(at, normal, down, running, time, foot, known);
  let drops = max(run.cover, max(fine.cover, large.cover));
  // Beads too small to be drawn still glitter, all together: see skinLitBy.
  let left = vec2f(domesSeen(foot, 0.34 * 0.0030), domesSeen(foot, wide * 0.0085));
  if (min(left.x, left.y) < 1) { out.far = dot(vec2f(domesShare(normal, 0.34, beads), domesShare(normal, wide, some)), 1 - left * left) * (1 - run.cover); }
  out.cover = clamp(max(max(sheen, closed), drops), 0, 1);
  out.slope = select(select(fine.slope, large.slope, large.cover > 0), run.slope, run.cover > 0);
  let clear = known || wet <= 0.001;
  out.rough = mix(mix(mix(select(0.38, 0.33, clear), 0.28, sheen / 0.7), select(0.13, mix(0.27, 0.13, covers), known), smoothstep(0.0, 0.7, wet)), 0.15, drops);
  if (clear) {
    out.glint = mix(1.0, mix(mix(1.9, mix(1.0, 2.4, covers), smoothstep(0.0, 0.7, wet)), 6.0, drops), smoothstep(0.0, 0.1, sweat + wet));
    out.glow = mix(0.08 * covers * smoothstep(0.0, 0.7, wet), 0.15, drops);
  }
  if (known && flow > 0 && drops < 1) { out.slope += sheet(at, down, time, foot) * smoothstep(0.02, 0.35, flow) * (1 - drops); }
  out.smoother = clamp(0.25 * sheen + 0.8 * wet + drops, 0, 1);
  return out;
}

fn film(at: vec3f, normal: vec3f, down: vec3f, sweat: f32, wet: f32, time: f32, foot: f32) -> Film { return filmOf(at, normal, down, sweat, wet, -1, 1, time, foot); }

// The colour of skin under water: light that wants to leave is thrown back by the film, and the skin takes its part again.
// A closed film on a rough, open body throws back 0.47; skin is already smooth and moist inside, so only a part of that is new. 0.2 was chosen by eye.
fn underWater(base: vec3f, cover: f32) -> vec3f { let back = 0.2 * cover; return base * (1 - back) / (1 - back * base); }
`;
export const moisture = moistureWith(/* wgsl */ `
fn dice(p: vec3f) -> vec3f { return chance3(p); }   // three numbers from 0 to 1 for a place in a lattice
fn waves(p: vec2f) -> f32 { return noise(p); }      // 0 to 1, smooth, about one wave for each step

// Domes as if sprinkled on the surface. size: metres between them; wide: radius, as a share of that; high: height, as a share of the radius;
// grown 0..1: how many are there and how big they are. foot: metres a pixel covers; domes much smaller than that are left out.
fn domes(at: vec3f, normal: vec3f, size: f32, wide: f32, high: f32, grown: f32, foot: f32, seed: f32) -> Bumps {
  var out = Bumps(vec3f(0), 0);
  let seen = domesSeen(foot, wide * size);
  if (grown <= 0 || seen <= 0) { return out; }
  const LEAN = mat3x3f(0.539320, 0.784676, -0.305642, -0.386614, 0.553161, 0.737931, 0.748106, -0.279816, 0.601698);   // so that no flat side of a body lies along the lattice
  let q = LEAN * at / size; let n = LEAN * normal; let first = floor(q - 0.5);
  var slope = vec3f(0);
  for (var k = 0; k < 8; k++) {
    let cell = first + vec3f(f32(k & 1), f32((k >> 1) & 1), f32(k >> 2));
    let c = chance3(cell + seed);
    let to = cell + 0.5 + (c - 0.5) * 0.5 - q; let off = dot(to, n);
    let there = 1 - smoothstep(0.30, 0.52, abs(off));
    let when = c.x * 0.75; let r = wide * there * mix(0.45, 1.0, c.y * c.y) * smoothstep(when, when + 0.35, grown);
    if (r < 0.02) { continue; }
    let side = to - off * n; let d = length(side) / r;
    if (d >= 1) { continue; }
    let edge = 1 - smoothstep(0.82, 1.0, d);
    slope += side / r * 2 * high * mix(0.55, 1.0, edge) * seen;   // down from the middle
    out.cover = max(out.cover, edge * seen);
  }
  out.slope = slope * LEAN;   // back: the lattice was only turned
  return out;
}
`);
