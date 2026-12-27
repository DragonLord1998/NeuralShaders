"""Walks light through many sheets of skin and keeps what comes out in reference.npz. About a quarter of an hour on one core; the result is part of the repo.

    python train/reference.py

`Reference` reads the table and answers for any skin: how much light leaves it, for a cosine, a curvature, a thickness, blood and melanin."""

from pathlib import Path

import numpy as np
from optics import UPPER, lower_skin, rgb, scattering, upper_skin
from walk import ABSORB, BINS, walk

HERE = Path(__file__).resolve().parent
ROUND = np.array([3, 4.5, 7, 10, 15, 22, 35, 55, 90, 150, 300, 800, 4000.0])  # outer radius in steps of light; the last one is as good as flat
THICK = np.array([0.7, 1.2, 2, 3.3, 5.5, 9, 15, 25, 45, 80.0])  # thickness in steps; beyond the last one nothing comes through
CROSS = np.array([0, 0.04, 0.1, 0.25, 0.5, 1, 2, 4.0])  # melanin: the exponent of one crossing of the upper skin
DEEP = np.array([0.15, 0.25, 0.4])  # the upper skin, in steps
COS = (np.arange(BINS) + 0.5) / BINS * 2 - 1


def make(photons=400_000):
    table = np.zeros((len(ROUND), len(THICK), len(ABSORB), BINS), np.float32)
    for i, R in enumerate(ROUND):
        solid = walk(R, R, photons, seed=1000 + i)
        for j, d in enumerate(THICK):
            table[i, j] = walk(R, d, photons, seed=100 * i + j) if d < R else solid
        print(f"radius {R:g} steps done", flush=True)
    # flat, thick skin with melanin: what is sent back of all the light that falls on it
    flat = np.stack([walk(ROUND[-1], ROUND[-1], photons, seed=9, melanin=CROSS, upper=u).sum(2) * 4 / BINS for u in DEEP])
    np.savez_compressed(HERE / "reference.npz", table=table, flat=flat.astype(np.float32))


def looked_up(table, *places):
    """a table read between its points, straight from one to the next. places: for each axis its grid and where to look"""
    at = []
    for grid, x in places:
        x = np.clip(x, grid[0], grid[-1])
        i = np.clip(np.searchsorted(grid, x) - 1, 0, len(grid) - 2)
        at.append((i, (x - grid[i]) / (grid[i + 1] - grid[i])))
    out = 0
    for corner in range(1 << len(at)):
        on = [corner >> k & 1 for k in range(len(at))]
        share = 1.0
        for (_, f), up in zip(at, on):
            share = share * (f if up else 1 - f)
        out = out + share * table[tuple(i + up for (i, _), up in zip(at, on))]
    return out


class Reference:
    def __init__(self):
        got = np.load(HERE / "reference.npz")
        self.table, self.flat = got["table"], np.log(got["flat"])

    def _flat(self, melanin, blood):
        a = np.log(lower_skin(blood) / scattering)
        m = np.zeros_like(a) if melanin is None else upper_skin(melanin) + 0 * a
        return np.exp(looked_up(self.flat, (DEEP, scattering * UPPER + 0 * a), (CROSS, m), (np.log(ABSORB), a)))

    def base(self, melanin, blood):
        """colour of flat, thick skin: the share of evenly spread light that it sends back. melanin None: without any"""
        return rgb(self._flat(melanin, blood))

    def leaves(self, cos, curve, thick, blood, melanin=None):
        """Light that leaves the skin where light of strength 1 falls at an angle: red, green, blue. curve: 1 / radius, per mm; thick: mm.
        Melanin dims it as it dims flat skin; how true that is, test_network.py finds out with fresh walks."""
        cos, curve, thick, blood = (np.asarray(v, float)[..., None] for v in (cos, curve, thick, blood))
        a = np.log(lower_skin(blood[..., 0]) / scattering)
        size = np.log(scattering / np.maximum(curve, 1e-6))
        out = looked_up(self.table, (np.log(ROUND), size), (np.log(THICK), np.log(thick * scattering)), (np.log(ABSORB), a), (COS, cos + 0 * a))
        if melanin is not None:
            out = out * self._flat(melanin, blood[..., 0]) / self._flat(None, blood[..., 0])
        return rgb(out)


if __name__ == "__main__":
    make()
