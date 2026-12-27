# NeuralShaders

Character shading for WebGPU: skin, eyes, lips, nails, hair, sweat and wetness.

Plain WGSL and ES modules: no build step, no dependencies. Use the pieces of shader code in your own pipelines, or the finished parts that draw a whole character.

**What works now:** everything in the list below, tested in Chrome on an Intel laptop. It has not been tried on a phone, in Safari or in Firefox yet.

- [x] Skin from the lightest to the darkest, coloured by melanin and blood, with light that travels inside it, pores, oil, and redness that comes and goes
- [x] Eyes with a clear front and a moist film, lips, nails and strands of hair
- [x] Sweat from a sheen to beads and running drops, wet skin and wet hair
- [x] Goosebumps, and skin that turns pale where it is pressed
- [x] A small network that learned how light spreads in skin from a slow, exact calculation
- [x] Fabric, dry and wet

## See it

```sh
git clone https://github.com/DragonLord1998/NeuralShaders
cd NeuralShaders
npm start            # or: python3 -m http.server 8080 --directory ..
```

Open <http://localhost:8080/NeuralShaders/> in a browser with WebGPU. Drag to turn, pinch or scroll to come closer, tap to press the skin. If [NeuralCharacterEngine](https://github.com/DragonLord1998/NeuralCharacterEngine) lies next to this folder, its free character Alex is there too; any other `.glb` character can be dropped onto the page.

## Use it

### Finished parts

```js
import { createCharacter, loadCharacter } from './src/index.js';

const mesh = await loadCharacter('alex.glb');
const character = await createCharacter(device, { format, depth: 'depth24plus', samples: 4 }, mesh);
character.look({ tone: 0.6, oil: 0.4, iris: '#5b7f8c' });
character.values({ blood: 0.3, sweat: 0.7 });   // each a number, or one for every point
character.pose(matrices);                        // 12 numbers for each bone: rows of 3 x 4
character.offset(points);                        // metres, added before the bones move the points

character.prepare(encoder, frame);               // its shadow map, before the picture
character.draw(pass, frame);                     // into a pass that is already open
```

`createFabric` (points anew in every picture) and `createHair` offer the same `prepare`, `draw` and `destroy`. `frame = { time, dt, view, eye, width, height, light, casters }` is described in [how the parts fit together](https://github.com/DragonLord1998/NeuralStudio/blob/main/docs/how-the-parts-fit.md). Additions to it:

- `light.to` is a direction towards the lamp. A `colour` of 1 makes a white, matt surface that faces the lamp look 1. `light.fill` and `light.back`, each `{ to, colour }`, replace the two weak lamps that otherwise go along with the camera.
- `casters` are called as `(pass, matrix)`; `matrix` leads from the room to the shadow map (`depth32float`, one sample). Every part has such a function, `part.cast`, to be put into the list for the others.
- If `format` is a float format, colours stay linear and are left to you to make ready for the screen. Else they are finished.
- The first start works out how round, thick and open the skin is at each point (1.5 s for Alex on a slow laptop). Keep the result: `mesh.shape = shapeOf(mesh)`.
- Parts of a mesh are skin, eyes or fabric by their names (`skin`, `eyes`, anything else), or by `options.kinds = { name: 'skin' }`. `mesh.marks` says where lips and nails are; for bodies made with MakeHuman, `makeHumanMarks(mesh)` finds the lips.

`SkinState` lets heat, cold, wind, water and pressing act over time, for characters without a body model.

### Pieces of shader code

| File | What it holds |
| --- | --- |
| `skin.wgsl.js` | `SkinSurface` in, light out: `skinReady`, `skinLit` for each lamp, `skinAround` for light from everywhere |
| `skin_colour.wgsl.js` | `skinColour(melanin, blood)` |
| `light_spread.wgsl.js` | `spreadLearned` (the network) and `spreadCheap` |
| `moisture.wgsl.js` | beads, running drops, film of water, goosebumps |
| `eye.wgsl.js`, `hair.wgsl.js`, `fabric.wgsl.js` | the same pattern: surface, ready, lit, around |
| `room.wgsl.js` | a camera, three lamps, soft shadows and light from everywhere; replace it by yours |

```wgsl
var s = skinAt(at, normal, toEye, restPlace, restNormal);   // everything else has a sensible value already
s.melanin = 0.6; s.sweat = 0.7; s.curve = 1 / radius; s.thick = 0.004;
s.atX = dpdx(at); s.atY = dpdy(at); s.restX = dpdx(restPlace); s.restY = dpdy(restPlace);
let ready = skinReady(s);
let colour = skinAround(ready) + skinLit(ready, Light(toLamp, lampColour, shown));
```

| Value | Range | Meaning |
| --- | --- | --- |
| `melanin` (`tone`) | 0 to 1 | 1 to 32 % of the upper skin is melanin |
| `blood` | -1 to 1 | pale, at rest, flushed: 0.24, 1.2 and 6 % of the skin is blood. Pressed skin: towards -1 |
| `oil` | 0 to 1 | dry and matt to oily |
| `sweat` | 0 to 1 | a sheen up to 0.3, then beads, from 0.6 drops that run |
| `wet` | 0 to 1 | a film of water that darkens the skin and hides its fine lines; drops from 0.5 |
| `cold` | 0 to 1 | goosebumps, and less blood |
| `curve`, `thick`, `open` | per metre, metres, 0 to 1 | how round the skin is, how much flesh lies behind it, how much of the room it sees |

No maps are needed: pores, lines and blotches come from a small tile that is made from numbers when the page starts, drops and goosebumps are worked out in the shader. A colour map of your own, for freckles or make-up, goes into `options.tint` of `createCharacter`, or into `tint` of the surface.

## How light spreads in skin

`train/walk.py` lets light walk at random through curved sheets of skin, from flat to a fingertip and from an eyelid to a thigh, with measured coefficients. That gives the exact answer for 31 colours of light, slowly. A network with four inputs (angle, roundness, thickness, blood) and two hidden layers of 16 learns it. On 40,000 samples of skin that it was not trained on:

| Off by, root mean square | All | Thick, lit | Thick, edge of the light | Round, under 10 mm | Thin, from behind | Worst |
| --- | --- | --- | --- | --- | --- | --- |
| No spreading, `max(cos, 0)` | 0.083 | 0.036 | 0.046 | 0.059 | 0.185 | 0.88 |
| Wrap lighting, fitted | 0.082 | 0.029 | 0.042 | 0.049 | 0.185 | 0.88 |
| Pre-integrated table, 24 x 64 | 0.078 | 0.005 | 0.006 | 0.008 | 0.184 | 0.88 |
| The same table, with fitted fading for thin parts | 0.023 | 0.005 | 0.006 | 0.008 | 0.037 | 0.34 |
| `spreadCheap`: soft step and fading, fitted | 0.029 | 0.025 | 0.021 | 0.034 | 0.038 | 0.32 |
| **`spreadLearned`: the network** | **0.006** | 0.007 | 0.004 | 0.007 | 0.007 | 0.10 |

1 is what flat, thick skin sends back under full light. The exact calculation is noisy itself, by about 0.01 between its points.

So the network is better where skin is thin, as in ears, nostrils and fingers: a quarter of the error of the best cheap way over all. On thick skin that is lit from the front it is no better than a pre-integrated table. It costs 5.5 ns more for each pixel and light than `spreadCheap` on an Intel UHD 620, which makes dry skin take 40 instead of 24 ms for a million pixels under three lights. Where that is too much, `look({ learned: false })` or `spreadCheap` leaves it out.

```sh
pip install -r train/requirements.txt    # numpy and scipy; torch only to learn anew
python train/test_network.py    # the figures above, less than a minute
python train/train.py           # learns it anew, three minutes on one core
python train/reference.py       # walks the light anew, about a quarter of an hour
```

What is taken as true: scattering is the same in all of the skin, and even in all directions (reduced scattering); the surface is smooth inside, index 1.4; hollow places count as flat.

## Tests

```sh
npm install && npx playwright install chromium
npm test
```

This opens a real Chrome without a window; to use one that is installed already: `CHROME=/path/to/chrome npm test`. It takes a minute and a half on a slow laptop and checks, in numbers:

- every piece of shader code compiles on its own; the network and the colour of skin give on the graphics card what they give in Python
- never more light comes out than went in: skin sends back at most 74 % of a lamp's light, whether dry, oily, sweaty or wet
- wet skin is darker, fuller in colour and shinier, flushed skin redder, pale skin lighter; beads, running drops and goosebumps are there; an ear glows red against the light
- values for single points, bones, offsets and a colour map do what they should; skin and cloth, drawn into one open pass, throw shadows on each other

Time for a million pixels of skin at tone 0.35, three lights, a shadow and 4 samples at the edges, on an Intel UHD 620:

| Dry, `spreadCheap` | Dry, network | Goosebumps | Sweat | Wet |
| --- | --- | --- | --- | --- |
| 24 ms | 40 ms | 49 ms | 75 ms | 75 ms |

## What is still open

- Measured and looked at on one graphics card only (Intel UHD 620, Chrome 161 on Linux). Colours follow measured coefficients, but were not compared with photographs of skin.
- Sweat and water take twice the time of dry skin. A phone will want fewer lights or `learned: false`.
- Drops run along gravity on the body as it stands, but do not flow together, drip off, or soak into cloth.
- Water that darkens the skin (0.2 in `underWater`) and the matt part of hair were set by eye, not measured.
- Nails must be marked in the mesh; there is no finder for them yet, also not for Alex.
- `offset` works out the normals on the processor: 4 ms for the 14,824 points of Alex.
- Hair strands stand still: they follow no bone and no wind.
- Freckles, moles, scars, beards and make-up are left to a colour map of your own.

## Sources

Numbers and formulas were taken from these publications; no code or data files were copied.

- Blood: [S. Prahl, Tabulated molar extinction coefficient for hemoglobin in water](https://omlc.org/spectra/hemoglobin/summary.html), from data of W. B. Gratzer and N. Kollias
- Scattering and melanin: S. L. Jacques, [Optical properties of biological tissues: a review](https://omlc.org/news/dec14/Jacques_PMB2013/index.html), Phys. Med. Biol. 58 (2013) R37; absorption of the rest: S. L. Jacques, [Skin optics](https://omlc.org/news/jan98/skinoptics.html) (1998)
- From a spectrum to colour: C. Wyman, P.-P. Sloan, P. Shirley, Simple analytic approximations to the CIE XYZ color matching functions, JCGT 2(2), 2013
- Hair pigment: E. d'Eon and others, An energy-conserving hair reflectance model, 2011; its bands: S. Marschner and others, 2003, in the cheap forms of B. Karis, 2016
- How much a shiny surface throws back in all: B. Karis' fit, Physically based shading on mobile, 2014; checked here against an exact sum
- Darker when wet: J. Lekner, M. Dorf, Why some things are darker when wet, Applied Optics 27, 1988
- Compared with: E. Penner's pre-integrated skin shading, 2011

## The Neural series

Seven repos that fit together. Each one is meant to work alone, and all of them will share one character format and one motion format.

| Repo | What it does |
| --- | --- |
| [NeuralCharacterEngine](https://github.com/DragonLord1998/NeuralCharacterEngine) | Loads a character and moves it: balance, pushes, falls, getting up, blending, gaze, touch |
| [NeuralBody](https://github.com/DragonLord1998/NeuralBody) | Soft tissue, muscles, tendons, ribs and lungs, and how much blood and sweat reach the skin |
| **NeuralShaders** (you are here) | How a character looks: skin, eyes, lips, nails, hair, sweat and wetness |
| [NeuralMotion](https://github.com/DragonLord1998/NeuralMotion) | Turns text into animations that are cleaned, looped and ready to blend |
| [NeuralCloth](https://github.com/DragonLord1998/NeuralCloth) | Cuts, sews and simulates clothes: fabrics, zips, buttons, belts, straps, elastic |
| [NeuralHome](https://github.com/DragonLord1998/NeuralHome) | A furnished flat where a character can use everything |
| [NeuralStudio](https://github.com/DragonLord1998/NeuralStudio) | Puts all parts together in one app |

## Characters

The demo uses the free character of the series, which is CC0 and lies in NeuralCharacterEngine. No other character data belongs in this repo; all other shapes here are made from numbers.

## Licence

The code is under the [Apache License 2.0](LICENSE). Models, anatomy and movements made by others keep their own licences, which are named next to the files.
