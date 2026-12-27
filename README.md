# NeuralShaders

Character shading for WebGPU: skin, eyes, lips, nails, hair, sweat and wetness.

**Status: just started.** There is no code to run here yet. The list below is what is being built.

## What it will do

- [ ] Skin with light that travels inside it, pores, oil, and redness that comes and goes
- [ ] Eyes with a clear front and a moist film, lips, nails and strands of hair
- [ ] Sweat from a sheen to beads and running drops, wet skin and wet hair
- [ ] Goosebumps, and skin that turns pale where it is pressed
- [ ] A small network that learns how light spreads in skin from a slow, exact calculation

## The Neural series

Six repos that fit together. Each one is meant to work alone, and all of them will share one character format and one motion format.

| Repo | What it does |
| --- | --- |
| [NeuralCharacterEngine](https://github.com/DragonLord1998/NeuralCharacterEngine) | Loads a character and moves it: balance, pushes, falls, getting up, blending, gaze, touch |
| [NeuralBody](https://github.com/DragonLord1998/NeuralBody) | Soft tissue, muscles, tendons, ribs and lungs, and how much blood and sweat reach the skin |
| **NeuralShaders** (you are here) | How a character looks: skin, eyes, lips, nails, hair, sweat and wetness |
| [NeuralMotion](https://github.com/DragonLord1998/NeuralMotion) | Turns text into animations that are cleaned, looped and ready to blend |
| [NeuralCloth](https://github.com/DragonLord1998/NeuralCloth) | Cuts, sews and simulates clothes: fabrics, zips, buttons, belts, straps, elastic |
| [NeuralHome](https://github.com/DragonLord1998/NeuralHome) | A furnished flat where a character can use everything |

## Characters

The examples will use a free character that anyone may use and change. No other character data belongs in this repo.

## Will build on

[WebGPU](https://www.w3.org/TR/webgpu/), so it is made to run in the browser.

## Licence

The code is under the [Apache License 2.0](LICENSE). Models, anatomy and movements made by others keep their own licences, which are named next to the files.
