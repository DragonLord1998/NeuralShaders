"""Gives Alex's scalp the colour of skin in maps/alex_colour.jpg, where it was painted black: hairs have roots of their own now (src/roots.js), and what shows between them
is skin. Run it once after alex_maps.py has made that picture anew; a picture that has it already stays as it is. Needs opencv, numpy and Pillow.
"""
from pathlib import Path
import cv2, numpy as np
from PIL import Image

to = Path(__file__).parents[1] / 'maps/alex_colour.jpg'
image = Image.open(to)
c = np.asarray(image.convert('RGB')).astype(np.float32)
light = c.mean(2)
ramp = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
dark = (cv2.GaussianBlur(light, (0, 0), 6) < 70).astype(np.uint8)
dark[:, : c.shape[1] // 2] = 0  # the head has the right half of the picture
many, mark, stats, _ = cv2.connectedComponentsWithStats(dark)
big = [i for i in range(1, many) if stats[i, 4] > 20000]
print('dark pieces:', [tuple(stats[i]) for i in big])
if not big:
    raise SystemExit('nothing to do: no scalp is painted black')
scalp = np.isin(mark, big).astype(np.uint8)
near = cv2.GaussianBlur(cv2.dilate(scalp, np.ones((61, 61), np.uint8)).astype(np.float32), (0, 0), 8)
much = near * (1 - ramp(70, 150, light))
rng = np.random.default_rng(1)
grain = cv2.GaussianBlur(rng.normal(0, 1, light.shape).astype(np.float32), (0, 0), 1.2)
skin = np.array([232, 190, 170], np.float32) * (1 + 0.05 * grain / grain.std())[..., None]
out = np.clip(c + (skin - c) * much[..., None], 0, 255).round().astype(np.uint8)
Image.fromarray(out).save(to, qtables=image.quantization, subsampling='4:2:0', progressive=True, optimize=True)
