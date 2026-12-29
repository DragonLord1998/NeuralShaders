"""Makes maps/before/alex.jpg: height, roughness and shine of Alex's skin in one picture, see src/skin_maps.js.

    pip install numpy scipy pillow
    python tools/skin_maps.py        # NeuralCharacterEngine lies beside this folder

Height and roughness are those that the character creator of NeuralCharacterEngine has drawn Alex with all along (red and green of creator/data/alex_maps.jpg), but without the painted brows.
Shine, how strongly the surface throws light back apart from its roughness, is made here, out of Alex's own maps and published measurements, not out of a scan:

- How much each part of the face shines follows how much skin oil lies there: 190 on the nose, 109 on the forehead, 101 on the chin and 86 on the cheeks,
  measured with a Sebumeter on 460 adults (https://pmc.ncbi.nlm.nih.gov/articles/PMC10483949/). That eyelids and lips shine more than cheeks too is from
  T. Weyrich and others, Analysis of human faces using a measurement-based skin reflectance model, 2006. How strongly oil becomes shine (OIL) was set by eye,
  and so were the values for lids, lips, scalp and body.
- Pores and creases shine less than the skin between them, by the height map.
- Oil lies in patches. They are not the same on both sides of the face, as everything else in Alex's pictures is.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, zoom

HERE = Path(__file__).resolve().parent.parent
DATA = HERE.parent / "NeuralCharacterEngine/creator/data"
OIL = 0.6  # shine rises with this power of the oil
MIDDLE = 100  # so much oil is ordinary shine
CHEEK = (86 / MIDDLE) ** OIL
# where a part lies in the picture, from 0 to 1 across and down; how far it reaches; its shine
PARTS = [
    ("forehead", 0.750, 0.260, 0.075, 0.055, (109 / MIDDLE) ** OIL),
    ("chin", 0.750, 0.620, 0.035, 0.035, (101 / MIDDLE) ** OIL),
    ("bridge of the nose", 0.750, 0.400, 0.010, 0.050, (150 / MIDDLE) ** OIL),
    ("nose", 0.750, 0.460, 0.026, 0.035, (190 / MIDDLE) ** OIL),
    ("right lids", 0.704, 0.360, 0.024, 0.040, 1.15),
    ("left lids", 0.796, 0.360, 0.024, 0.040, 1.15),
]
LIPS, SCALP = 1.25, 0.55
# along the brow on the left of the picture, in dots; the other one is its mirror image
BROW = [(2720, 636), (2790, 620), (2870, 612), (2940, 642), (3000, 684), (3046, 714)]


def patches(shape, dots, seed):
    """Smooth chance, about -1 to 1, in spots as wide as that many dots."""
    small = np.random.default_rng(seed).standard_normal([int(n / dots) + 4 for n in shape])
    big = zoom(small, dots, order=3)[: shape[0], : shape[1]]
    return big / big.std() / 2


def without_brows(maps):
    """The brows were painted from a photograph, where dark hairs look like grooves. Skin from just above them takes their place."""
    high, wide = maps.shape[:2]
    mask = Image.new("L", (wide, high))
    for line in (BROW, [(wide * 3 // 2 - x, y) for x, y in BROW]):
        ImageDraw.Draw(mask).line(line, 255, width=88, joint="curve")
    mask = gaussian_filter(np.asarray(mask).astype(np.float32) / 255, 7)[..., None]
    return maps + (np.roll(maps, 95, 0) - maps) * mask


def main():
    maps = np.asarray(Image.open(DATA / "alex_maps.jpg").convert("RGB")).astype(np.float32)
    maps = without_brows(maps)
    high, wide = maps.shape[:2]
    height, rough = maps[..., 0], maps[..., 1]
    lips = Image.open(DATA / "alex_parts.png").convert("RGB").getchannel(0).resize((wide, high), Image.BILINEAR)
    lips = np.asarray(lips).astype(np.float32) / 255
    y, x = np.mgrid[0:high, 0:wide].astype(np.float32)
    x, y = (x + 0.5) / wide, (y + 0.5) / high

    shine = np.full((high, wide), CHEEK, np.float32)
    for _, u, v, across, down, much in PARTS:
        there = np.exp(-(((x - u) / across) ** 2 + ((y - v) / down) ** 2) / 1.5)
        shine += (much - shine) * there
    shine += (LIPS - shine) * lips
    # hair is painted where the roughness map says that it is as rough as hair
    hairy = np.clip((gaussian_filter(rough, 4) - 165) / 10, 0, 1) * (x > 0.5)
    shine += (SCALP - shine) * hairy
    shine *= 1 + 0.16 * patches(shine.shape, 90, 1) + 0.12 * patches(shine.shape, 22, 2)
    # pores and creases: what lies lower than the skin around it
    lower = height - gaussian_filter(height, 6)
    shine *= np.clip(1 + 0.05 * np.minimum(lower, 0), 0.35, 1) * np.clip(1 + 0.02 * np.maximum(lower, 0), 1, 1.12)

    out = np.stack([height, rough, np.clip(128 * shine, 0, 255)], -1).round().astype(np.uint8)
    to = HERE / "maps/before/alex.jpg"
    to.parent.mkdir(exist_ok=True)
    # 4:4:4: each colour is a map of its own, none may be blurred
    Image.fromarray(out).save(to, quality=90, subsampling=0, optimize=True)
    print(to.relative_to(HERE), f"{to.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
