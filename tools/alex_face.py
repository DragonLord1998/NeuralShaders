"""The front of Alex's face with far smaller dots: joins four pictures of 4544 x 3634 to one of 8192 x 6656, that is four tiles of 4096 x 3328. Used by alex_maps.py.

The four were painted by Nano Banana 3 (Google) from cut-outs of the head picture whose plain skin had been blurred first (`python tools/alex_face.py inputs <folder>` makes
those from full_head_albedo.png), so that the generator painted fresh skin and did not sharpen the grain that was there. Large colour still comes from the head picture and only
what is finer than about 3 mm from the four, so they fit together and to the rest. The openings of the eyes stay as they were.
Its height is worked out from the colour: what is darker than the skin around it lies deeper. A painted height was tried and said the same (correlation 0.93).
"""
import sys
from pathlib import Path
import cv2, numpy as np

F = np.float32
X, Y, W, H = 896, 860, 2304, 1872  # the part of the head picture of 4096 x 4096
FW, FH = 8192, 6656
K = FW / W  # dots of the joined picture for one of the head picture
w, h = 1296, 1036  # one cut-out, and where the four begin
CUTS = [(896, 860), (1904, 860), (896, 1696), (1904, 1696)]
AT = [0.5 + X / 8192, Y / 4096, W / 8192, H / 4096]  # left, top, wide, high in the uv of the character
CALM = 0.7  # how much of the spots and of the colour of pores stays
G = lambda i, s: cv2.GaussianBlur(i, (0, 0), s)


def ramp(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def crop(m, how=cv2.INTER_CUBIC):
    return cv2.resize(m[Y : Y + H, X : X + W], (FW, FH), interpolation=how)


def small(m):
    return cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA)


def wide(i, s):  # a wide blur, worked out on a small copy
    q = cv2.resize(i, None, fx=1 / 8, fy=1 / 8, interpolation=cv2.INTER_AREA)
    return cv2.resize(G(q, s / 8), (i.shape[1], i.shape[0]), interpolation=cv2.INTER_CUBIC)


gx = ((np.arange(FW, dtype=F) + 0.5) / K + X)[None]
gy = ((np.arange(FH, dtype=F) + 0.5) / K + Y)[:, None]
edge = np.minimum(np.minimum(ramp(0, 70, gx - X), ramp(0, 70, X + W - gx)), np.minimum(ramp(0, 70, gy - Y), ramp(0, 70, Y + H - gy))).astype(F)


def joined(folder, head):
    """head: the colour of the head, 4096 x 4096. Gives colour, height in steps of 2.16 micrometres, and how much of both counts at each place"""
    eyes = np.zeros((FH, FW), F)
    for cx in (1686, 2410):
        eyes = np.maximum(eyes, 1 - ramp(0.96, 1.10, np.hypot((gx - cx) / 150, (gy - 1481) / 118)))
    use = (edge * (1 - eyes)).astype(F)
    base = crop(head).astype(F)
    far = wide(base, 30 * K)
    right, low = ramp(2048 - 22, 2048 + 22, gx), ramp(1796 - 22, 1796 + 22, gy)
    out = np.zeros((FH, FW, 3), F)
    for n, m in enumerate(((1 - right) * (1 - low), right * (1 - low), (1 - right) * low, right * low)):
        t = cv2.imread(str(Path(folder) / f"nb_face{n}.png"))
        a, b = w * K / t.shape[1], h * K / t.shape[0]
        to = F([[a, 0, (CUTS[n][0] - X) * K + (a - 1) / 2], [0, b, (CUTS[n][1] - Y) * K + (b - 1) / 2]])
        t = cv2.warpAffine(t, to, (FW, FH), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT).astype(F)
        t *= ((far + 4) / (wide(t, 30 * K) + 4)).clip(0.5, 2)
        out += t * m[..., None].astype(F)
    out = (base + (out - base) * use[..., None]).clip(0, 255)
    # height
    l = np.log(out + 6) @ F([0, 0.4, 0.6])
    high = 200 * (G(l, 0.8) - G(l, 14))
    high = np.where(high > 0, high * 0.6, high)  # pale hairs stand out less than pores lie deep
    high = 45 * np.tanh(high / 45)
    dark = G(out @ F([0.114, 0.587, 0.299]), 20)
    # The generator painted pores and spots stronger than they look on healthy skin: they get weaker, while lips, lids and hair, which differ far more from what is around them, stay.
    off = np.log((out + 6) / (far + 6))
    much = ramp(0.2, 0.5, np.abs(G(off.mean(-1), 5 * K)))[..., None]
    out = out + ((far + 6) * np.exp(off * CALM) - 6 - out) * (1 - much) * use[..., None]
    return out.clip(0, 255), high * ramp(70, 105, dark), use  # hair and nostrils are flat


def finer(colour, high, use, head, height):
    """What the page needs on top of its pictures, where one dot is two of the head picture: see src/skin_maps.js. head, height: those pictures, with the face already in them"""

    def under(m):
        half = cv2.resize(m.astype(F), (2048, 2048), interpolation=cv2.INTER_AREA)
        return crop(cv2.resize(half, (4096, 4096), interpolation=cv2.INTER_LINEAR), cv2.INTER_LINEAR)

    light = lambda m: ((m / 255) ** 2.2) @ F([0.07, 0.72, 0.21]) + 0.004
    lighter = 96 * np.log2(light(colour) / light(under(head).clip(0, 255))) * edge
    higher = (high * use + crop(height) * (1 - use) - under(height)) * edge
    return np.stack([np.full_like(higher, 128), 128 + lighter, 128 + higher], -1).clip(0, 255).round().astype(np.uint8)


if __name__ == "__main__" and sys.argv[1] == "inputs":
    folder = Path(sys.argv[2])
    a = cv2.imread(str(folder / "full_head_albedo.png")).astype(F)
    g = G(cv2.cvtColor(a, cv2.COLOR_BGR2GRAY), 7)
    steep = np.hypot(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)) / 8
    lips = cv2.resize(cv2.imread(str(folder / "lips.png"), 0).astype(F) / 255, (4096, 4096))
    keep = np.maximum(np.maximum(np.clip((steep - 0.75) / 0.9, 0, 1), np.clip(lips * 2, 0, 1)), np.clip((110 - g) / 30, 0, 1))
    keep = G(cv2.dilate(keep, np.ones((9, 9))), 6)[..., None].clip(0, 1)
    soft = a * keep + G(a, 7) * (1 - keep)
    for n, (x, y) in enumerate(CUTS):
        cv2.imwrite(str(folder / f"in_face{n}.png"), cv2.resize(soft[y : y + h, x : x + w], None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC).clip(0, 255).astype(np.uint8))
