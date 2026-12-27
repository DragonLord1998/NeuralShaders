"""What skin does to light of each colour: published measurements, and from a spectrum to red, green and blue.

Sources, all looked up at the source:
  blood      S. Prahl, "Tabulated molar extinction coefficient for hemoglobin in water", https://omlc.org/spectra/hemoglobin/summary.html (data of W. B. Gratzer and N. Kollias)
  scattering S. L. Jacques, "Optical properties of biological tissues: a review", Phys. Med. Biol. 58 (2013) R37, table 2, skin: 46.0 (nm / 500)^-1.421 per cm
  melanin    the same review, equation 8: 519 (nm / 500)^-3 per cm inside a melanosome
  the rest   S. L. Jacques, "Skin optics" (1998), https://omlc.org/news/jan98/skinoptics.html: 0.244 + 85.3 exp(-(nm - 154) / 66.2) per cm; upper skin 60 um thick
  eye        C. Wyman, P.-P. Sloan, P. Shirley, "Simple analytic approximations to the CIE XYZ color matching functions", JCGT 2(2), 2013, listing 1
"""

import numpy as np

NM = np.arange(400, 701, 10)
# nm: molar extinction of blood pigment with and without oxygen, per cm and mole per litre; every 10 nm from 400
OXY = np.array(
    [266232, 466840, 480360, 246072, 102580, 62816, 44480, 33209.2, 26629.2, 23684.4, 20932.8, 20035.2, 24202.4, 39956.8, 53236, 43016]
    + [32613.2, 44496, 50104, 14400.8, 3200, 1506, 942, 610, 442, 368, 319.6, 294, 277.6, 276, 290]
)
BARE = np.array(
    [223296, 303956, 407560, 528600, 413280, 103292, 23388.8, 16156.4, 14550, 16684, 20862, 25773.6, 31589.6, 39036.4, 46592, 53412]
    + [53788, 45072, 37020, 28324.4, 14677.2, 9443.6, 6509.6, 5148.8, 4345.2, 3750.12, 3226.56, 2795.12, 2407.92, 2051.96, 1794.28]
)
OXYGEN = 0.75  # the share of blood pigment that carries oxygen
UPPER = 0.06  # mm, the layer that holds the melanin
INDEX = 1.4  # refraction of skin


# From the sliders to amounts. blood -1 pale, 0 at rest, 1 flushed: 0.24, 1.2 and 6 % of the volume. melanin 0 to 1: 1 to 32 % of the upper skin.
def blood_share(blood):
    return 0.012 * 5.0 ** np.asarray(blood, float)


def melanin_share(melanin):
    return 0.01 * 32.0 ** np.asarray(melanin, float)


# per mm
scattering = 4.60 * (NM / 500) ** -1.421
_whole_blood = 2.303 * 150 / 64500 * (OXYGEN * OXY + (1 - OXYGEN) * BARE) / 10
_rest = (0.244 + 85.3 * np.exp(-(NM - 154) / 66.2)) / 10
_melanosome = 51.9 * (NM / 500) ** -3.0


def lower_skin(blood):
    """absorption per mm under the upper skin; one row for each value of blood"""
    share = blood_share(blood)[..., None]
    return share * _whole_blood + (1 - share) * _rest


def upper_skin(melanin):
    """how much melanin dims light that crosses the upper skin once, straight: the exponent, without unit"""
    return melanin_share(melanin)[..., None] * _melanosome * UPPER


def _eye():
    def lobe(peak, left, right):
        return np.exp(-0.5 * ((NM - peak) * np.where(NM < peak, left, right)) ** 2)

    x = 0.362 * lobe(442.0, 0.0624, 0.0374) + 1.056 * lobe(599.8, 0.0264, 0.0323) - 0.065 * lobe(501.1, 0.0490, 0.0382)
    y = 0.821 * lobe(568.8, 0.0213, 0.0247) + 0.286 * lobe(530.9, 0.0613, 0.0322)
    z = 1.217 * lobe(437.0, 0.0845, 0.0278) + 0.681 * lobe(459.0, 0.0385, 0.0725)
    to_rgb = np.array([[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]])
    m = to_rgb @ np.stack((x, y, z))
    return m / m.sum(1, keepdims=True)  # what sends back everything is white


EYE = _eye()


def rgb(spectrum):
    """linear red, green and blue (sRGB primaries) of what is sent back, for white light of equal strength at each wavelength"""
    return spectrum @ EYE.T
