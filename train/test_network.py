"""How good are the network, the usual cheap ways and the reference itself? In numbers, on skin that nothing was fitted to. About half a minute.

    python train/test_network.py

All figures are shares of the light that flat, thick skin sends back under full light: 0.01 is one hundredth of that."""

import json
import sys
from pathlib import Path

import numpy as np
from export import cheap, colour, colour_fit, network
from reference import COS, ROUND, THICK, Reference, looked_up
from scipy.optimize import least_squares
from train import inputs, samples, soft_step
from walk import ABSORB, BINS, walk

HERE = Path(__file__).resolve().parent
good = True


def check(ok, text):
    global good
    good &= bool(ok)
    print("ok  " if ok else "FAIL", text)


# ---- the reference -------------------------------------------------------------------------------
ball = walk(8, 8, 40_000, seed=5, absorb=np.array([0.0]))
check(abs(ball.sum() * 4 / BINS - 1) < 0.01, f"a ball that takes nothing sends everything back: {ball.sum() * 4 / BINS:.4f} of the light")
ref = Reference()
off = []
for k, (R, d) in enumerate(((5.7, 5.7), (12, 4.2), (27, 7), (68, 1.6), (220, 12))):
    fresh = walk(R, d, 150_000, seed=300 + k)
    a, c = np.meshgrid(np.arange(2, 9), np.arange(BINS), indexing="ij")
    at = np.full(a.shape, 1.0)
    table = looked_up(ref.table, (np.log(ROUND), np.log(R) * at), (np.log(THICK), np.log(d) * at), (np.log(ABSORB), np.log(ABSORB)[a]), (COS, COS[c]))
    flat = np.exp(ref.flat[1, 0, 2:9])[:, None]
    # single bins are noisy: means of four
    off.append((((table - fresh[2:9]) / flat).reshape(7, -1, 4).mean(2)).ravel())
off = np.concatenate(off)
check(
    (off**2).mean() ** 0.5 < 0.02,
    f"the table against fresh walks between its points: off by {(off**2).mean() ** 0.5:.4f} (root mean square), {np.abs(off).max():.3f} at most",
)
dim = walk(9, 9, 200_000, seed=11, melanin=[0, 0.5], upper=0.25)[:, 4]
flat = np.exp(
    looked_up(
        ref.flat,
        (np.array([0.15, 0.25, 0.4]), np.array([0.25, 0.25])),
        (np.array([0, 0.04, 0.1, 0.25, 0.5, 1, 2, 4.0]), np.array([0, 0.5])),
        (np.log(ABSORB), np.log(ABSORB)[[4, 4]]),
    )
)
shift = (dim[1] / flat[1] - dim[0] / flat[0]).reshape(-1, 8).mean(1)
check(np.abs(shift).max() < 0.08, f"melanin dims round skin (a fingertip) as it dims flat skin: off by {np.abs(shift).max():.3f} at most")

# ---- the colour of skin --------------------------------------------------------------------------
light, dark = ref.base(np.array([0.1]), np.array([0.0]))[0], ref.base(np.array([0.85]), np.array([0.0]))[0]
print(
    f"     light skin {light.round(3)}, dark skin {dark.round(3)} (the two skin patches of the ColorChecker chart are about 0.54 0.30 0.22 and 0.17 0.08 0.06)"
)
m, b = np.random.default_rng(4).random((2, 2000)) * [[1], [2]] - [[0], [1]]
miss = np.abs(np.maximum(colour(colour_fit(), m, b), 0) ** (1 / 2.2) - np.maximum(ref.base(m, b), 0) ** (1 / 2.2)) * 255
check(miss.max() < 3, f"the short formula for the colour of skin: off by {miss.mean():.1f} of 255 on average, {miss.max():.1f} at most")

# ---- the network and the cheap ways --------------------------------------------------------------
s = samples(40_000, np.random.default_rng(2024))
cos, curve, thick, blood = s
want = ref.leaves(*s) / ref.base(None, blood)
net = {k: np.array(v) for k, v in json.loads((HERE / "weights.json").read_text()).items()}
fit = samples(20_000, np.random.default_rng(6))  # what the simple ways are fitted to
fit_want = ref.leaves(*fit) / ref.base(None, fit[3])


def wrap(p, cos):
    """wrap lighting: the light reaches a little round the corner, by a fixed amount for each colour"""
    return np.maximum(cos[:, None] + p, 0) / (1 + p)


wrapped = least_squares(lambda p: (wrap(p, fit[0]) - fit_want).ravel(), [0.2, 0.1, 0.05], bounds=(0, 1)).x
# the pre-integrated table of E. Penner (2011): cosine by curvature, for thick skin and blood at rest
grid = np.concatenate(([0], 10 ** np.linspace(-3, np.log10(0.6), 23)))
g, c = np.meshgrid(grid, COS, indexing="ij")
penner = ref.leaves(c.ravel(), g.ravel(), np.full(c.size, 100.0), np.zeros(c.size)).reshape(*c.shape, 3) / ref.base(None, np.zeros(1))[0]
step = lambda x: np.interp(x, grid, np.arange(len(grid)))


def pre_integrated(cos, curve):
    return np.stack([looked_up(penner[..., k], (np.arange(24.0), step(curve)), (COS, cos)) for k in range(3)], 1)


def fading(p, cos, thick, blood):
    p = p.reshape(3, 3)
    return np.maximum(-cos, 0)[:, None] * np.exp(p[0] - thick[:, None] * np.exp(p[1] + p[2] * blood[:, None]))


behind = least_squares(lambda p: (fading(p, fit[0], *fit[2:]) + pre_integrated(*fit[:2]) - fit_want).ravel(), [-0.5] * 3 + [-1, 0, 0.5] + [0] * 3).x
ways = {
    "no spreading, max(cos, 0)": np.repeat(np.maximum(cos, 0)[:, None], 3, 1),
    "wrap lighting, fitted": wrap(wrapped, cos),
    "pre-integrated table 24 x 64": pre_integrated(cos, curve),
    "the same table + fading, fitted": pre_integrated(cos, curve) + fading(behind, cos, thick, blood),
    "soft step + fading, fitted (spreadCheap)": cheap(np.loadtxt(HERE / "cheap.txt"), *s),
    "network (spreadLearned)": np.maximum(soft_step(cos, curve)[:, None] + network(net, np.stack(inputs(*s), 1)), 0),
}
kinds = {
    "all": cos > -2,
    "thick, lit": (thick > 15) & (cos > 0.1),
    "thick, edge of the light": (thick > 15) & (np.abs(cos) < 0.1),
    "round (r < 10 mm)": (curve > 0.1) & (thick > 15),
    "thin (< 4 mm), from behind": (thick < 4) & (cos < -0.1),
}
print("\n     off by, root mean square:")
print(f"     {'':42}" + "".join(f"{k:>28}" for k in kinds) + f"{'worst':>8}")
rms = {}
for name, got in ways.items():
    e = got - want
    rms[name] = [(e[k] ** 2).mean() ** 0.5 for k in kinds.values()]
    print(f"     {name:42}" + "".join(f"{v:28.4f}" for v in rms[name]) + f"{np.abs(e).max():8.3f}")
learned, others = rms["network (spreadLearned)"], [v for k, v in rms.items() if "network" not in k]
print()
check(learned[0] < 0.01, f"the network is off by {learned[0]:.4f}")
check(all(learned[0] < 0.5 * o[0] for o in others), f"less than half of the best other way over all ({min(o[0] for o in others):.4f})")
print(
    f"     the network: {4 * 16 + 16 * 16 + 16 * 3} multiplications, {sum(v.size for v in net.values())} numbers; the time it takes is measured by npm test"
)
sys.exit(0 if good else 1)
