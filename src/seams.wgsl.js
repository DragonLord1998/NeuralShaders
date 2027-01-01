// What is sewn: creases, rows of thread, edges that are turned in, and denim. Needs common. All lengths in metres on the fabric as it was cut.
export const sewn = /* wgsl */ `
// a row of stitches: x away from the middle of the thread, s along it; fx, fs: how much of that one pixel covers -> how much of the pixel is thread, its slopes
fn stitches(x: f32, s: f32, fx: f32, fs: f32, long: f32, wide: f32) -> vec3f {
  let half = 0.5 * wide; let a = max(fx, 1e-5); let covers = clamp((min(x + 0.5 * a, half) - max(x - 0.5 * a, -half)) / a, 0, 1);
  let t = fract(s / long) - 0.5; let soft = clamp(fs / long, 0.06, 1.0); let blur = smoothstep(0.35, 0.9, fs / long);
  let on = mix(1 - smoothstep(0.36 - 0.5 * soft, 0.36 + 0.5 * soft, abs(t)), 0.72, blur); let sharp = (1 - smoothstep(0.5, 1.2, a / wide)) * covers;
  return vec3f(covers * on, -1.1 * x / half * sharp * on, -2.2 * t * abs(t) * 2 * sharp * on * (1 - blur));
}
// how well a distance fits the way it was gone: where two lines meet, or near nothing, it jumps
fn fits(d: vec2f, rx: vec3f, ry: vec3f) -> f32 {
  return 1 - smoothstep(1.3, 1.7, max(abs(d.x) / max(length(rx), 1e-7), abs(d.y) / max(length(ry), 1e-7)));
}
fn bell(x: f32, wide: f32) -> f32 { let t = x / wide; return exp(-t * t); }
// Threads dyed with indigo run up, white ones lie behind them and come through in a fine slanting line. The blue ones were spun unevenly: that is the grain of denim
fn denim(colour: vec3f, p: vec2f, foot: f32) -> vec4f {
  let fine = 1 - smoothstep(0.00018, 0.0005, foot); let middle = 1 - smoothstep(0.0008, 0.0025, foot); let wide = 1 - smoothstep(0.004, 0.012, foot);
  let blue = (noise(vec2f(p.x / 0.0006, p.y / 0.011)) - 0.5) * middle * 0.55 + (noise(vec2f(p.x / 0.0022 + 31, p.y / 0.04)) - 0.5) * wide * 0.36
    + (noise(vec2f(p.x / 0.0008 + 7, p.y / 0.0008)) - 0.5) * middle * 0.25;
  let slant = fract((p.x * 0.8 + p.y) / 0.00115); let line = smoothstep(0.5, 0.8, slant) * (1 - smoothstep(0.85, 1.0, slant)) * (0.35 + 1.3 * noise(p / 0.00045));
  let white = mix(0.028, 0.10 * line, fine) * (1 - blue);
  return vec4f(mix(colour * (1.02 + blue), vec3f(0.40, 0.47, 0.58), white), (slant - 0.5) * fine);
}
`;
