"""The slow, exact answer: light walks at random through a curved sheet of skin.

A shell with outer radius R and thickness d stands for any piece of skin: large R is flat, d >= R is a solid ball (a fingertip), small d an ear.
Parallel light comes from one side and falls on the outside of the lit half; on the other half it falls on the back of the sheet, as it does behind an ear.
Every length is counted in steps (mean free paths), and paths are weighted by their length afterwards, so that one walk serves every colour and any amount of blood.

Taken as true: scattering is the same everywhere in the skin and, by the usual similarity rule, in all directions (reduced scattering); the surface is smooth with an index of 1.4.
"""

import numpy as np
from optics import INDEX

ABSORB = np.array([0.008, 0.012, 0.018, 0.03, 0.05, 0.085, 0.15, 0.27, 0.5, 0.95, 1.8, 3.5])  # absorption per scattering
BINS = 64  # of the cosine between the outside of the skin and the light, from -1 to 1
LONGEST = 700  # steps; a path that long has lost all but 0.4 % of its light at the least absorption that skin has


def mirrored(cos):
    """share of light that skin throws back inside when it wants to leave at this angle"""
    out = 1 - INDEX**2 * (1 - cos**2)
    c = np.sqrt(np.maximum(out, 0))
    a, b = (INDEX * cos - c) / (INDEX * cos + c), (cos - INDEX * c) / (cos + INDEX * c)
    return np.where(out <= 0, 1.0, (a * a + b * b) / 2)


def walk(R, d, photons=200_000, seed=0, melanin=None, upper=0.25, absorb=ABSORB):
    """Light sent out by the outside, per area, where light of strength 1 (across its own direction) falls on the shell: [absorption, cosine].
    melanin: also for these exponents of the upper skin (see optics.upper_skin), then [melanin, absorption, cosine]; upper: how thick that layer is, in steps."""
    rng = np.random.default_rng(seed)
    r = max(R - d, 0.0)
    share = R * R / (R * R + r * r)  # of the photons that fall on the outside; the others on the back
    n = photons
    outer = np.arange(n) < round(share * n)
    size = np.where(outer, R, r)
    far, turn = np.sqrt(rng.random(n)), 2 * np.pi * rng.random(n)
    p = np.stack((far * np.cos(turn), far * np.sin(turn), np.sqrt(1 - far**2) * np.where(outer, 1, -1)), 1)
    inward = p * np.where(outer, -1, 1)[:, None]  # into the skin
    cos = np.sqrt(1 - far**2)
    bent = np.sqrt(1 - (1 - cos**2) / INDEX**2)
    way = np.array([0, 0, -1.0]) / INDEX + inward * (bent - cos / INDEX)[:, None]
    p = p * size[:, None]
    long, brown = np.zeros(n), np.zeros(n)  # how far it went, and how far in the upper skin, counted in straight crossings of it
    m = np.zeros(1) if melanin is None else np.asarray(melanin, float)
    got = np.zeros((len(m), len(absorb), BINS))
    while len(p):
        s = -np.log1p(-rng.random(len(p)))
        b, q = np.einsum("ij,ij->i", p, way), np.einsum("ij,ij->i", p, p)
        # the hollow inside is met before the outside, if at all
        root = b * b - q + r * r
        hollow = -b - np.sqrt(np.maximum(root, 0))
        hits_in = (root > 0) & (b < 0) & (hollow < s) & (r > 0)
        shell = -b + np.sqrt(np.maximum(b * b - q + R * R, 0))
        hits_out = ~hits_in & (shell < s)
        s = np.where(hits_in, np.maximum(hollow, 0), np.where(hits_out, np.maximum(shell, 0), s))
        p = p + way * s[:, None]
        long += s
        if melanin is not None:
            now = np.sqrt(np.einsum("ij,ij->i", p, p))
            for a, b in ((R - np.sqrt(q), R - now), (np.sqrt(q) - r, now - r)) if r > 0 else ((R - np.sqrt(q), R - now),):
                a, b = np.minimum(a, b), np.maximum(a, b)  # the part of the way that lies in the layer
                brown += s * np.clip((np.minimum(b, upper) - a) / np.maximum(b - a, 1e-9), 0, 1) / upper
        edge = hits_in | hits_out
        normal = p[edge] * np.where(hits_out[edge], 1 / R, -1 / max(r, 1e-9))[:, None]  # out of the skin
        c = np.clip(np.einsum("ij,ij->i", normal, way[edge]), 1e-6, 1)
        back = rng.random(len(c)) < mirrored(c)
        leaves = np.zeros(len(p), bool)
        leaves[np.flatnonzero(edge)[~back]] = True
        done = leaves & hits_out
        if done.any():
            where = np.minimum(((p[done, 2] / R + 1) / 2 * BINS).astype(int), BINS - 1)
            for i, k in enumerate(m):
                light = np.exp(-k * brown[done] - absorb[:, None] * long[done])
                for j in range(len(absorb)):
                    got[i, j] += np.bincount(where, light[j], BINS)
        turned = np.flatnonzero(edge)[back]
        way[turned] -= 2 * c[back][:, None] * normal[back]
        free = np.flatnonzero(~edge)  # a new direction, any of them alike
        z, t = 2 * rng.random(len(free)) - 1, 2 * np.pi * rng.random(len(free))
        flat = np.sqrt(1 - z * z)
        way[free] = np.stack((flat * np.cos(t), flat * np.sin(t), z), 1)
        stay = ~leaves & (long < LONGEST)
        p, way, long, brown = p[stay], way[stay], long[stay], brown[stay]
    got *= np.pi * (R * R + r * r) / photons / (2 * np.pi * R * R * 2 / BINS)
    return got[0] if melanin is None else got
