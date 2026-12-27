"""Writes the two generated shader files: the colour of skin, and the network (train/weights.json) next to the cheap way of doing the same.

python train/export.py"""

import json
from pathlib import Path

import numpy as np
from reference import Reference
from scipy.optimize import least_squares

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / "src"


# ---- the colour of flat, thick skin -------------------------------------------------------------
def terms(melanin, blood):
    """what the logarithm of the colour is put together from; m: melanin itself, not the slider"""
    m, b = 32.0 ** (np.asarray(melanin, float) - 1), np.asarray(blood, float)
    return np.stack((np.ones_like(m), m, m * m, m * m * m, b, b * b, b * b * b, m * b, m * b * b, np.sqrt(m)), -1)


def colour_fit():
    m, b = (v.ravel() for v in np.meshgrid(np.linspace(0, 1, 33), np.linspace(-1, 1, 17), indexing="ij"))
    want = np.maximum(Reference().base(m, b), 0.0015)
    A = terms(m, b)
    k = np.stack([least_squares(lambda c, w=w: np.exp(A @ c) ** 0.45 - w**0.45, np.linalg.lstsq(A, np.log(w), rcond=None)[0]).x for w in want.T], 1)
    return k


def colour(k, melanin, blood):
    return np.exp(terms(melanin, blood) @ k)


# ---- the usual cheap way ------------------------------------------------------------------------
def cheap(p, cos, curve, thick, blood, xp=np):
    """a step whose softness grows with the curvature, and light from behind that fades with the thickness. p: 5 x 3 numbers fitted to the reference"""
    c, k, t, b = (v[:, None] for v in (cos, curve, thick, blood))
    w = np.exp(p[0]) * k / (k + 0.15) * np.exp(p[1] * b) + 0.02
    return 0.5 * (c + np.sqrt(c * c + w * w)) + np.maximum(-c, 0) * np.exp(p[2] - t * np.exp(p[3] + p[4] * b))


def cheap_fit():
    from train import samples

    s = samples(30000, np.random.default_rng(5))
    ref = Reference()
    want = ref.leaves(*s) / ref.base(None, s[3])
    start = np.array([[-1.0, -1.5, -2], [0, 0, 0], [-0.5, -0.5, -0.5], [-1, 0, 0.5], [0, 0, 0]])
    return least_squares(lambda p: (cheap(p.reshape(5, 3), *s) - want).ravel(), start.ravel()).x.reshape(5, 3)


# ---- WGSL ---------------------------------------------------------------------------------------
def number(v):
    s = f"{v:.5g}"
    return s if "." in s or "e" in s else s + ".0"


def vec(v):
    return f"vec{len(v)}f({', '.join(number(a) for a in v)})"


def mat(m):
    """m: rows x 4; WGSL keeps a matrix by its columns"""
    return f"mat4x{len(m)}f({', '.join(number(a) for a in np.asarray(m).T.ravel())})"


def layer(name, before, W, b):
    """one layer of the network, four numbers at a time"""
    out = []
    for i in range(0, len(W), 4):
        parts = [f"{mat(W[i : i + 4, j : j + 4])} * {before}{j // 4 if W.shape[1] > 4 else ''}" for j in range(0, W.shape[1], 4)]
        out.append(f"  let {name}{i // 4} = bend({' + '.join(parts)} + {vec(b[i : i + 4])});")
    return "\n".join(out)


def network(net, x):
    """the network in numpy; x: n x 4 as train.inputs gives them"""
    bend = lambda v: v / (1 + np.abs(v))
    return bend(bend(x @ net["a.weight"].T + net["a.bias"]) @ net["b.weight"].T + net["b.bias"]) @ net["c.weight"].T + net["c.bias"]


def fixture(net):
    """what the shaders must give, for tests/checks.js"""
    from train import inputs, samples, soft_step

    s = samples(256, np.random.default_rng(77))
    learned = np.maximum(soft_step(s[0], s[1])[:, None] + network(net, np.stack(inputs(*s), 1)), 0)
    m, b = np.random.default_rng(8).random((2, 64)) * [[1], [2]] - [[0], [1]]
    rows = lambda *v: np.concatenate([np.atleast_2d(a.T).T for a in v], 1).round(5).tolist()
    text = json.dumps(dict(spread=rows(np.stack(s, 1), learned), colour=rows(np.stack((m, b), 1), Reference().base(m, b))))
    (HERE.parent / "tests" / "expected.json").write_text(text)


def write():
    k = colour_fit()
    names = ("", " * m", " * m * m", " * m * m * m", " * b", " * b * b", " * b * b * b", " * m * b", " * m * b * b", " * sqrt(m)")
    lines = "\n    + ".join(vec(row) + n for row, n in zip(k, names))
    numbers = ",\n  ".join("[" + ", ".join(f"{v:.5g}" for v in row) + "]" for row in k)
    (SRC / "skin_colour.wgsl.js").write_text(f"""// Written by train/export.py: do not change by hand.
// The colour of skin, from what melanin and blood take out of white light. A fit to a random walk of light with measured coefficients, see train/optics.py.
export const skinColour = /* wgsl */ `
// melanin: 0 very light .. 1 very dark; blood: -1 pale .. 0 at rest .. 1 flushed. Linear red, green and blue.
fn skinColour(melanin: f32, blood: f32) -> vec3f {{
  let m = exp2(5 * (clamp(melanin, 0, 1) - 1)); let b = clamp(blood, -1, 1);
  return exp({lines});
}}
`;

// The same outside of the shaders.
const FIT = [
  {numbers},
];
export function skinColourOf(melanin, blood) {{
  const m = 2 ** (5 * (Math.min(1, Math.max(0, melanin)) - 1)),
    b = Math.min(1, Math.max(-1, blood)),
    of = [1, m, m * m, m ** 3, b, b * b, b ** 3, m * b, m * b * b, Math.sqrt(m)];
  return [0, 1, 2].map((c) => Math.exp(of.reduce((sum, v, i) => sum + v * FIT[i][c], 0)));
}}
""")
    net = {n: np.array(v) for n, v in json.loads((HERE / "weights.json").read_text()).items()}
    p = cheap_fit()
    np.savetxt(HERE / "cheap.txt", p, fmt="%.5f")
    last = " + ".join(f"{mat(net['c.weight'][:, j : j + 4])} * q{j // 4}" for j in range(0, 16, 4))
    (SRC / "light_spread.wgsl.js").write_text(f"""// Written by train/export.py: do not change by hand.
// How light spreads in skin: how much leaves it, as a share of what flat, thick skin sends back under full light.
// cos: between the outside of the skin and the light, -1 to 1; curve: 1 / radius, per metre; thick: metres; blood: -1 to 1.
export const lightSpread = /* wgsl */ `
fn bend(v: vec4f) -> vec4f {{ return v / (1 + abs(v)); }}

// The network: learned from light walking at random through curved sheets of skin, see train/.
fn spreadLearned(cos: f32, curve: f32, thick: f32, blood: f32) -> vec3f {{
  let k = clamp(curve * 0.001, 0, 0.6); let w = 0.02 + 0.9 * k / (k + 1);
  let i = vec4f(cos, k / (k + 0.15) * 2 - 1, exp(-max(thick, 0.0006) * 250) * 2 - 1, clamp(blood, -1, 1));
{layer("p", "i", net["a.weight"], net["a.bias"])}
{layer("q", "p", net["b.weight"], net["b.bias"])}
  return max(0.5 * (cos + sqrt(cos * cos + w * w)) + {last} + {vec(net["c.bias"])}, vec3f(0));
}}

// The usual cheap way, fitted to the same light: a soft step, and light from behind that fades with the thickness.
fn spreadCheap(cos: f32, curve: f32, thick: f32, blood: f32) -> vec3f {{
  let k = clamp(curve * 0.001, 0, 0.6); let b = clamp(blood, -1, 1);
  let w = k / (k + 0.15) * exp({vec(p[0])} + {vec(p[1])} * b) + 0.02;
  return 0.5 * (cos + sqrt(cos * cos + w * w)) + max(-cos, 0) * exp({vec(p[2])} - max(thick, 0.0006) * 1000 * exp({vec(p[3])} + {vec(p[4])} * b));
}}
`;
""")
    fixture(net)
    m, b = (v.ravel() for v in np.meshgrid(np.linspace(0, 1, 41), np.linspace(-1, 1, 21), indexing="ij"))
    off = np.abs(colour(k, m, b) ** (1 / 2.2) - np.maximum(Reference().base(m, b), 0) ** (1 / 2.2)) * 255
    print(f"colour of skin: the fit is off by {off.mean():.1f} of 255 on average, {off.max():.1f} at most")


if __name__ == "__main__":
    write()
