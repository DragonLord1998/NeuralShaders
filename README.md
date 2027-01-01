# NeuralShaders

Character shading for WebGPU: skin, eyes, lips, nails, hair, eyebrows, sweat and wetness.

**[Open the demo](https://dragonlord1998.github.io/NeuralShaders/)**. Skin, an ear against the light, an eye, lips, a finger, hair, and the whole of Alex and Sam, with a slider for everything that can be set. It runs in the browser and needs WebGPU: a current Chrome, Edge, Safari or Firefox; on an iPad or iPhone, system version 26 or later. Nothing is installed.

[![Alex's face turns in the light: the skin flushes, sweat comes and goes, the eyes blink, the hair falls over the shoulders](docs/demo.gif)](https://dragonlord1998.github.io/NeuralShaders/)

Plain WGSL and ES modules: no build step, no dependencies. Use the pieces of shader code in your own pipelines, or the finished parts that draw a whole character.

## Completed

Everything in this list is tested in Chrome on an Intel laptop. We have not tried it on a phone or in Safari ourselves. Until 28 December 2026 Safari refused characters with hair ("color target pixel format ... is incompatible with shader output data type"), and some versions (WebKit before its release branch 7625) left out the relief of muscles that pull. Both are mended after reading the rules in WebKit, and `tests/safari.mjs` watches over them.

- [x] Skin from the lightest to the darkest, coloured by melanin and blood, with light that travels inside it, pores, oil, and redness that comes and goes
- [x] Eyes with a clear front, a moist film and the shade of the lids, fine vessels and red flesh in the corners, lips, nails, and lashes as fine lines of uneven length
- [x] Eyelids that blink, close and go along with the eyes, also for faces that have none that move
- [x] The shape file of Alex belongs to the fuller legs of 1 January 2027
- [x] Hair as it grows: three fine strands for each one in the file, 46,100 for Alex, which gather in locks, wave a little, end unevenly and stand off here and there; no two hold quite the same pigment
- [x] Alex's hair grows from a root of its own for every strand, not from 900 spots as on a doll: no black gaps, skin in the parting, and a hairline of short fine hairs instead of a painted one
- [x] Eyebrows as hairs, some 900 on each side, rooted in the skin, and one side is not the mirror of the other; painted ones are taken off the skin
- [x] Moles, freckles, broken vessels, spots and their marks, a scar, clogged pores and red patches on the face, with colour, height and roughness together, and not the same on both sides
- [x] The crease beside the nose lies in the fold of the face, not as a red ring on the cheek
- [x] Hair that moves on the graphics card: it swings, lies on head, neck and shoulders, blows in the wind, hangs in strands when wet, and comes to rest
- [x] Maps of height, roughness and shine, so that Alex has pores, creases and oily places of its own
- [x] The colour picture of a character, which still flushes, pales and changes its tone as skin does
- [x] Sweat from a faint shine to beads on brow, nose, upper lip, neck and chest, wet skin and wet hair
- [x] Water that runs down where it runs, stays in beads where it only clings, and drips off fingertips, elbows and chin
- [x] Goosebumps, and skin that turns pale where it is pressed
- [x] A small network that learned how light spreads in skin from a slow, exact calculation
- [x] Fabric, dry and wet

**Where it stands (29 December 2026):** works, online: skin, eyes, lips, nails, hair, eyebrows, sweat, wetness and fabric in WebGPU, now with prints, with bumps, roughness and shine of Alex's own skin, and with skin instead of the suit under clothes. Being tried: rounder outlines from near. What is done, in progress and next: [Roadmap.md](Roadmap.md).

## Planned

In progress:

- [ ] A finer skin for the picture, so that arms, shoulders and hips have a round outline from near as well

Next:

- [ ] Tests on a real iPad, and more of them on phones
- [ ] Sweat and water that cost less, for phones
- [ ] Nails for Sam, whose file does not mark them
- [ ] Hair that lies on clothes

The full list, brought up to date with every change: [Roadmap.md](Roadmap.md).

## See it

```sh
git clone https://github.com/DragonLord1998/NeuralShaders
cd NeuralShaders
npm start            # or: python3 -m http.server 8080 --directory ..
```

Open <http://localhost:8080/NeuralShaders/> in a browser with WebGPU. Drag to turn, pinch or scroll to come closer, tap to press the skin. "Skin" under "Look at" goes close to Alex's face, and the switch "Bumps, roughness and shine" shows it with and without its maps; under "Skin of Alex" the new skin can be compared with the one before, and under "Hair of Alex" the new roots with the old ones. If [NeuralCharacterEngine](https://github.com/DragonLord1998/NeuralCharacterEngine) lies next to this folder, its free characters Alex and Sam are there too: they look at you, blink, turn, nod and bend down, so that the hair has something to do. Any other `.glb` character can be dropped onto the page.

**The same people everywhere.** `src/people.js` says who there is and what each of them is made of: the `.glb`, the shape, the maps, the picture of the skin, the finer face and the colour of the hair. This demo, `show/show.js` (and with it the demos of NeuralBody and NeuralMotion), [NeuralStudio](https://github.com/DragonLord1998/NeuralStudio) the designer of [NeuralCloth](https://github.com/DragonLord1998/NeuralCloth) and the character creator of [NeuralCharacterEngine](https://github.com/DragonLord1998/NeuralCharacterEngine) all take them from there while they run, so a change in that file, or in how `createCharacter` draws, is seen in all of them at once. No page should name these files itself. Pictures that were saved, such as those of the outfits in NeuralCloth, have to be made anew.

```js
import { PEOPLE, createCharacter, loadCharacter, readPerson } from './src/index.js';

const mesh = await loadCharacter(PEOPLE.alex.file, PEOPLE.alex);
const { mesh: sam, file } = await readPerson('sam', async (address) => (await fetch(address)).arrayBuffer()); // for pages that load files in their own way
```

**A stage for your own demo.** `show/show.js` makes a page with somebody on a floor with a line every metre, light and shadow, a panel for phone, tablet and mouse, and fingers that turn the picture. The demos of [NeuralMotion](https://github.com/DragonLord1998/NeuralMotion/blob/main/demo/main.js) and [NeuralBody](https://github.com/DragonLord1998/NeuralBody/blob/main/demo/main.js) are built on it, and `show/visit.mjs` opens such a page in a real browser and checks it:

```js
import { chips, createShow, slider } from 'https://dragonlord1998.github.io/NeuralShaders/show/show.js';

const show = await createShow({ name: 'NeuralMotion', what: 'Ready movements' });
const { drawing } = await show.character('alex');            // or 'sam', or the address of a .glb
show.panel(slider({ label: 'Tone', value: 0.4, on: (tone) => drawing.look({ tone }) }));
show.run((dt) => ({ things: [drawing], tall: 1.66 }));
```

The page also needs `show/show.css`.

## Use it

### Finished parts

```js
import { createCharacter, loadCharacter } from './src/index.js';

const mesh = await loadCharacter('alex.glb', { hair: '#2e1d14', shape: 'shapes/alex.shape', maps: 'maps/alex.jpg', pictures: { skin: 'maps/alex_colour.jpg' }, fine: { url: 'maps/alex_face.jpg', at: [0.609375, 0.2099609375, 0.28125, 0.45703125] } }); // shape spares one or two seconds, maps give it skin of its own, pictures another colour than the file has, fine smaller dots on the front of the face, hair another colour of hair, roots a root for every hair; none is needed. For Alex and Sam `PEOPLE` has all of it, see above
const character = await createCharacter(device, { format, depth: 'depth24plus', samples: 4 }, mesh);
character.look({ tone: 0.6, oil: 0.4, iris: '#5b7f8c', hair: '#8a3f1f' }); // tone and hair: null, and they are as the character came
character.look({ bare: 1 });                     // somebody wears clothes: the suit gives way to skin, all but what always stays covered, see below
character.values({ blood: 0.3, sweat: 0.7 });   // each a number, or one for every point
character.values({ wet: 1, runs, drips });       // where water runs, and where it falls off, as NeuralBody gives them
character.values({ wind: [2, 0, 0] });           // metres per second, for the hair
character.values({ boxes, floor: 0 });           // sofa, bed and floor, for the hair to lie on
character.values({ relief: flesh.relief });      // once: the grooves of muscles that pull, a picture that NeuralBody brings
character.values({ tense });                     // how much of them shows, for every picture; null when no muscle pulls
character.pose(matrices);                        // 12 numbers for each bone: rows of 3 x 4
character.eyes({ closed: 0, blink: true });      // closed: 0 to 1; blink: now and then, by itself
character.offset(points);                        // metres, added before the bones move the points
character.offset(skin.offset, skin.normals);     // the same with what the flesh of NeuralBody gives, flesh.at(time)
character.dents(clothes.dents);                  // where clothes press the skin in: an array, or a buffer on the card
character.hide(clothes.hidden);                  // skin under clothes that need not be drawn

character.card;                                  // { at, hang, bones, home }: its buffers, for a page that works out the shape on the card itself

character.prepare(encoder, frame);               // moves the hair and draws the shadow map, before the picture
character.draw(pass, frame);                     // into a pass that is already open
```

`createFabric` draws clothes, with points that arrive anew in every picture, or straight from the graphics card, where [NeuralCloth](https://github.com/DragonLord1998/NeuralCloth) moves them:

```js
const { home, faces, parts, drawn, wet } = clothes;
const fabric = await createFabric(device, { format, depth: 'depth24plus', samples: 4 }, { points: home, faces, parts, drawn, wet });
fabric.around(middleOfTheBody, 1.1);             // metres; a ball that the clothes lie in, for their shadow
```

Each part looks like what its fabric is called: `cotton`, `denim`, `wool`, `leather`, `silk`, `satin` and others, listed at the top of `src/fabric.js`. The long smooth threads of silk and satin throw light in a broad fan across themselves and in their own colour, so the shine is soft and changes with the folds. `fabric.look(part, { colour, rough, fuzz, thread, silk })` changes a part; `silk` goes from 0, no such shine, to 1, satin.

Knitted fabrics have ribs: 4.2 mm wide on `rib` and 6.5 mm on `knit`, set by eye. `ribs.js` lays them once, on the fabric as it was cut: body, sleeves and legs are each a tube, and around every tube there is a whole number of ribs. So they run along a sleeve, spread where the fabric is pulled wide and close up where it narrows. On a tube that gets much wider, ribs get wider too, a real knit would add some.

Fabric can be printed with one more colour. A part then has a fifth entry: `['cotton', '#f6e7c8', from, to, { pattern: 'flowers', colour2: '#d9573c', size: 14 }]`, with `stripes`, `flowers` or `leaves`, and `size` in centimetres until it repeats. A print is laid on the garment as it was sewn, from the front, from the sides and from above, so it moves and folds with the fabric and does not match where these meet, a little to the front and the back of where a side seam would be. From afar it turns into an even colour. A dress that fills a picture of 1600 by 1112 pixels takes 0.3 to 0.4 ms more with a print and the same as before without one, 11.5 ms in all (Intel laptop, in turns); making the picture of a pattern takes some 50 ms, once.

A part can say where it was sewn together. That is a sixth entry: `['denim', '#162b48', from, to, null, { colour: '#d08a3c', lines: [[0, x, y, z, x, y, z, ...], ...] }]`. Each line lies on the garment as it was cut, in tenths of a millimetre, and starts with 0 for a seam or 1 for thread alone. `seams.js` works out once, for every point, how far it is from the nearest line and from the nearest open edge, and how far along. From that the shader draws the crease, stitch after stitch with the small dents they pull into the fabric, the turned hem and its thread. So stitches are sharp although points of the fabric are 1 to 3 cm apart, and nothing has to be simulated. `colour` is that of the thread; without it, it is close to the fabric's own. Open edges are drawn round and as thick as the fabric is when it is folded over, 2.8 mm for denim and 0.9 mm for silk. How deep hems are, how long stitches are and how thick edges are is in a table at the top of `seams.js`; the numbers are judged by eye, not measured. Two lines closer together than about 1 cm share one point, so there the rows can jump.

Denim has a grain of its own: indigo threads that are not equally dark, white ones between them in slanting lines 0.9 mm apart, and paler cloth where seams and hems rub. From afar the lines fade into an even colour.

`createTailored` draws clothes that are far finer than what is simulated: cut from flat pieces and sewn, with pockets, stitches, buttons and swatches of colour, normal, roughness and metal. A simulated outfit with a point every 3 cm carries them:

```js
const fabric = await createTailored(device, options, { base: { points: clothes.round, faces, parts, drawn, wet }, garments, swatch });
fabric.move(encoder);                            // after the clothes have moved and before anything is drawn
fabric.opened(true);                             // a zip is open: what lay hidden under it may show, and nothing is drawn across the gap
fabric.look(0, { colour: '#1b2c55' });           // dyes a garment; null: as it was made
```

Once, when an outfit is put on, `bind.js` looks for the simulated triangle next to every fine point. From then on a compute shader keeps the point where it was beside that triangle. So a pocket goes along when the fabric swings, and an open zip opens the fine fabric too. Folds over 6 mm that the fine cloth was draped with are faded, because the simulated one makes its own, except in pressed pleats and in lengths of cloth such as a pallu. A hem that was sewn longer than the simulated one is taken in, to 2 cm at most. New small folds do not appear. Beside an open edge that cuts across such folds up to half their height stays. Bumps and weave fade with the distance, or they would flicker. Where the garments come from: [NeuralCloth](https://github.com/DragonLord1998/NeuralCloth), which is also where they can be seen, in its cloth designer.

It and `createHair` offer the same `prepare`, `draw` and `destroy`. `frame = { time, dt, view, eye, width, height, light, casters }` is described in [how the parts fit together](https://github.com/DragonLord1998/NeuralStudio/blob/main/docs/how-the-parts-fit.md). Additions to it:

- `light.to` is a direction towards the lamp. A `colour` of 1 makes a white, matt surface that faces the lamp look 1. `light.fill` and `light.back`, each `{ to, colour }`, replace the two weak lamps that otherwise go along with the camera. These two have no shadow map. The one behind is held back where a larger part of the body stands in its way, so that close up it does not shine through the neck on the edge of the jaw; the one in front is not.
- `casters` are called as `(pass, { matrix })`; `matrix`, 16 numbers, leads from the room to the shadow map (`depth32float`, one sample). Every part has such a function, `part.cast`, to be put into the list for the others. It fits into the list of NeuralHome as it is. (What is handed over is still the 16 numbers themselves as well, for casters written as `(pass, matrix)`; that will go.) A character leaves its hair out with `part.cast(pass, { matrix, hair: false })`: 0.5 ms instead of 1.35 for the shape of Alex on the graphics chip of a laptop, for a shadow map that only feet, hands and seat matter in.
- If `format` is a float format, colours stay linear and are left to you to make ready for the screen. Else they are finished.
- How round, thick and open the skin is at each point is worked out at the start, which takes 1 to 2 s for Alex on a slow laptop. A shape file has it ready, see [below](#a-quicker-start).
- `pose` wants the bones in the order of the file. If they come in another one, `character.order(names)` says once in which.
- Parts of a mesh are skin, eyes, lashes or fabric by their names (`skin`, `eyes`, `lashes`, anything else), or by `options.kinds = { name: 'skin' }`. Lashes must be thin pieces, one for each; a card with painted lashes counts as fabric. They let through what is behind them, so draw the room before the character.
- A colour picture in the file is used by itself. `character.tone` is the tone that was read from it: with that tone, and blood at 0, the picture shows as it is. `character.hairColour` is the colour that its hair came with, `'#rrggbb'`.
- `mesh.maps` holds [maps of its skin](#maps-of-the-skin), if there are any. `character.look({ maps: 0 })` takes them away, 1 is all of them.
- `mesh.marks` says where lips, nails and always moist places are. A file can carry them as a vertex attribute `_MARKS`: four bytes for each point, normalised, for lip, nail, moist (rims of the lids, inside of the mouth), and how far up the nail. On a suit the fourth says where it may [give way](#a-suit-under-clothes). For bodies made with MakeHuman, `makeHumanMarks(mesh)` finds the lips; if the file says that it was made with it, that happens by itself.

#### Maps of the skin

One picture, laid on by the uv of the character, holds three maps. `loadCharacter(url, { maps: url })` and `readCharacter(bytes, { maps: bytes })` take it; if it cannot be loaded or read, the character comes without. It works on top of the pores that are made from numbers.

| Colour | What it is | Ordinary skin |
| --- | --- | --- |
| red | height: pores, creases, fine hairs. One step of 255 is 2.16 micrometres | 128, the skin itself |
| green | roughness. `oil` still counts, this multiplies it | 149; half of that is half as rough |
| blue | shine: how much of a lamp the surface throws back, apart from how rough it is | 128; 0 is none, 255 twice as much |

From afar bumps become too fine to be seen. What they would scatter is added to the roughness, so that skin does not begin to glitter or turn to plastic.

A colour picture of your own goes in with `pictures: { material: url }`, in place of the one in the file (`readCharacter` takes `pictures: { material: bytes }`).

A part of the skin can have far smaller dots, without a larger picture for all the rest: `fine: { url, at: [left, top, wide, high] }` lays one more picture on that part of the uv (`readCharacter` takes `fine: { bytes, at }`). It holds only what the others are too coarse for. Red is height on top of theirs, 128 none. Green is how much lighter the colour is, 128 as it is, and 96 steps more twice as light. It has to end in 128 at its edges; then no border is seen.

![Alex's face before, and with the new skin and its finer front](docs/skin.jpg)

Alex has these, all made by `python tools/alex_maps.py`:

| File | Size | What it is |
| --- | --- | --- |
| `maps/alex_colour.jpg` | 4096 x 2048 | colour, without painted brows, as they are hairs now, and with skin on the scalp; a picture without them is left as it is at load |
| `maps/alex.jpg` | 4096 x 2048 | height, roughness and shine |
| `maps/alex_face.jpg` | 4096 x 3328 | the front of the face, from the hairline to the chin: one dot is 0.05 mm |
| `maps/4k/alex_face.jpg` | 8192 x 6656 | the same as four tiles of 4096 x 3328 in one picture: 0.03 mm |
| `maps/before/alex.jpg` | 4096 x 2048 | the maps before these, made by `tools/skin_maps.py` |

**None of it was measured on a person.** Nano Banana 3, an image generator by Google, painted colour, fine height, roughness and shine from Alex's earlier skin picture. The rest is worked out:

- Of the height only what is finer than about 3 mm is kept, as the shape itself is in the mesh. The pores in the roughness come from the height, and so do roughness and shine of the limbs.
- The tool also writes every map as a picture of its own, 4096 x 4096, for programs like Blender: colour (with and without brows), height, normal, cavity, roughness, shine, melanin, blood, occlusion, thickness, curvature and scatter. Normal and cavity come from the height; melanin and blood from the colour; occlusion, thickness and curvature are computed from the mesh. They are too large for this repo.
- The front of the face was painted once more in four overlapping pieces of 4544 x 3634, from the picture with its grain blurred away, so that the pores are fresh ones and not the old ones sharpened. `tools/alex_face.py` joins them. Large colour still comes from the picture of the head, so neither seams nor another tone show. The height of the finer part is worked out from its colour: what is darker than the skin around it lies deeper. It writes eight pictures for other programs, four of colour and four of height.
- One dot is about 0.19 mm wide on the head and 0.6 mm on the body in the pictures for the page, half that in the single maps.
- The painted crease beside the nose lies 2.5 mm outside the fold of the mesh, in all maps alike.

The renderer reads colour, height, roughness and shine, and works out normals from the height by itself. The three pictures for the page have 3.4 MB together and take some 170 MB on the graphics card. The front of the face at full size has 7 MB and takes some 290 MB by itself, so the demo offers that only where a mouse is the pointer. Without maps the shader is the one it was before.

#### A suit under clothes

The example characters wear a suit that is part of them, and it shows under a dress or a top. `character.look({ bare: 1 })` draws plain skin there instead; 0, the start, draws the suit, and between the two it fades. **Bust, hips and seat always stay covered,** at every setting, dry or wet. Only the file says where: the fourth byte of `_MARKS` on the suit is how many millimetres a point is outside what stays covered, plus 55. For a suit without such marks the switch does nothing.

What stays is the plain fabric of the suit, for you to choose something else: `character.look({ bare: 1, underwear: { colour: '#c8b4a0', grow: 2 } })` gives it a colour and lets 2 cm more of it stay all round. Both may be left out. A `grow` below 0 counts as 0, so it can only cover more than the file says, never less.

There is no skin under the suit in the files, and nothing is made up but plain skin: its colour goes on from the skin at the old hem, and tone, pores, shine, redness, sweat, water and light are worked out as everywhere else. `bare.js` does the first, once, when the switch is used first; for Alex that takes about 0.1 s on a slow laptop. `await character.prepareBare()` does it ahead, while the clothes load, and draws nothing; it gives `true` when skin can be shown in the very next picture, `false` for a suit that does not give way. Without it the suit stays whole for a moment after `look`. Until one of the two is called nothing is made: a picture of 720 by 720 pixels takes 5.9 ms with Alex and 6.0 ms with Sam, the same as before the switch was there, and 8.3 and 7.2 ms with skin drawn (the middle of 40 pictures each, in turns, on the Intel laptop).

#### Eyelids

If a face has eyes, but no bones for lids, `createCharacter` finds from its shape where each eye is open, and adds six bones for each eye that no file and no engine has to know about. The rims turn round the eyeball until they meet, and lashes and the skin above follow. An open eye keeps in its fold the skin that a closed one needs: as the lid comes down that skin is laid out on the ball, so a closed lid is round up to its crease, which stays where it is, and the pull fades out towards the brow and the corners. Light falls on it as on the shape it has then; that is worked out again only while lids move, 0.3 ms for Alex on a small cloud computer. That the skin of a lid is stored in its fold and laid out on the ball is a thought from [one-solve-eye](https://github.com/shuyi56/one-solve-eye); none of its code is used. `character.eyes({ closed, blink, within })`:

- `closed` is where the lids should be, 0 open to 1 shut. Eyes fall shut in 2.2 s and open again in 0.7 s; `within` names other seconds, 0 is at once.
- `blink: true` lets them blink every two to eight seconds, not while they are shut.

The time comes from `frame.dt`. Without a call they stay open. If the eyes have bones of their own and look up or down, the upper lid goes 0.8 of the way along, the lower one a third, as far as lids can. `createCharacter(device, { lids: false, ... }, mesh)` leaves them out.

#### Eyebrows

A face with two eyes gets eyebrows of single hairs, see `brows.js`. At the nose they stand up, further out they lie along the brow, the lower ones upwards and the upper ones downwards. Each is rooted in the skin and goes with it, also when the lids move it or flesh does. Left and right differ in height, arch, fullness and every hair, because a face that is its own mirror looks made. Brows that are painted on the picture of the skin are taken off it when it is loaded, if there are dark hairs on it at all, and the file stays as it is. A bump map of your own that has painted brows in it needs the same done to it.

- `character.look({ fabric: { brows: { colour: '#48332a' } } })` gives them another colour. They do not follow the colour of the hair.
- `createCharacter(device, { brows: false, ... }, mesh)` leaves them out, and the painted ones where they are.

They all have one shape, fitted to the brows that were painted on Alex and stretched to how far the eyes are apart; Sam gets the same.

#### Imperfections

A face with two eyes gets what no real skin is without, see `flaws.js`: 8 moles, some of them raised, 190 freckles over nose and cheeks, 230 clogged pores, fine broken vessels beside the nostrils and on the cheeks, three spots with a red ring, the marks of older ones, a scar near the left eyebrow, uneven redness, a few dry places, and round the eyes shade in the hollows, wrinkles and fine creases under the lower lid, and two veins that shine through. Each is a place on the face, painted once when it is loaded onto a picture that only the face has. That picture lies on top of any skin, painted or plain, and changes colour, height and roughness together, so that a raised mole also catches the light. No normal map is needed for it: the slopes are worked out from the height, as they are for the maps of the skin. Limbs have none, because the left and right limbs of Alex share one place on the picture.

- `character.look({ flaws: 0.7 })`, 0 to 1, sets how strong they are; in the demo it is the slider under "Imperfections".
- `createCharacter(device, { flaws: { seed: 5, freckles: 60, pores: 100, vessels: 4 }, ... }, mesh)` deals them out anew; `flaws: false` leaves them all out.

Where the moles, spots and marks are, how large and how dark, are choices of taste, not measured on anybody. Alex and Sam have the same ones.

#### Eyes from near

- **Vessels.** They come into the white from both corners, wind, fork twice and thin out before the iris. `character.look({ veins: 0.1 })` sets how red they are; in the demo it is "Tired".
- **Shade.** When the character is made, the distance from each point of the eyeball to both lids and both corners is measured. The lids count as walls beside the ball: the nearer a place is to them, the less of the room it sees, and what they give back is reddish. So the ball, white and iris alike, is dark under the upper lid, in the corners and a little along the lower lid. On the skin the fold of the upper lid and the lines where lashes stand are darker as well. `character.look({ lidShade: 1 })` sets how dark the ball gets, 0 not at all to 1.5; in the demo it is "Shade on the eyes" under "Eyelids". How high the walls are was chosen by eye, not measured. Closing the lids moves the shade along, and when the eyes turn, it stays with the lids. A face without two eyes has none of this.
- **The inner corner.** A small lump of red, wet flesh lies there and a thin fold of the white beside it. On Alex's picture it was painted nearly black, so it is made lighter.
- **Lashes.** Those of the files are all as thick and as long as each other. `lashes.js` makes them thinner and of uneven length, lets them lean on one another in small locks, puts a shorter one between each two, and leaves the inner corner free. `createCharacter(device, { lashes: 'even', ... }, mesh)` leaves them as they are in the file.

What to change was found by letting Nano Banana and GPT Image turn a picture of this renderer into a photo, and looking at the difference. Nothing of those pictures is in this repo.

#### Lips

The red of Alex's upper lip turned under right below its edge and looked at the floor, so from in front it was a dark, flat band. `lips.js` finds such a lip when the character is made. It brings the upper lip forward by up to 3.3 mm and the lower one by 2 mm, gives the upper one a round front, evens out the normals, and makes the upper lip and the dark line painted where the lips meet as light as the lower one, and the corners of the mouth, which were nearly black, half as light as the cheek beside them. Where the lips touch, no light of the room is mirrored, or a grey line would show there. The files stay as they are. The numbers are Alex's and were chosen by eye; lips that are round already, as Sam's, are left alone. `createCharacter(device, { lips: false, ... }, mesh)` leaves them as in the file.

#### Light on a face

In the demo Alex and Sam now stand under one lamp from above and beside them, with little light from the room, so that brow, nose, lips and chin throw shade. `light` and the sliders under "Light" still set it; the other views keep the light they had.

A lamp is no point, so on skin the edge of a shadow gets wider the further away the thing is that throws it, 2.4 to 12 mm (`shadowWidth` in `room.wgsl.js`). Loose hair makes a soft veil on the neck instead of blotches, and what touches the skin still throws a crisp shadow. For a picture filled with skin this took 7 % more time with a software renderer; on a graphics card it is not measured. Clothes, eyes and hair have the edge they had.

#### The crease beside the nose

On Alex's picture the shade beside the nose was painted some 2.5 mm further out than the fold that the face has, so it was seen as a red ring on the cheek. `nose.js` looks for such a dark line when the picture is loaded. If it is there, the places on the pictures move, so that colour, height, roughness and shine come to lie in the fold together, and half of the painted shade goes, because the light of the scene shades the fold itself. The files stay as they are, and a face without such a line, as Sam's, is left alone. The numbers in it are Alex's. `createCharacter(device, { nose: false, ... }, mesh)` leaves it all as painted.

#### Touch

- `character.pick(eye, way)` tells where a ray meets the character: `{ at, far, bone }`, or `null`. `way` has length 1, `bone` is a number as `pose` counts them.
- `character.pick(eye, way, { beside, shown })` also counts a ray that goes past the character, up to `beside` metres for each metre away, and gives the place that looks closest to it. Fingers are thick: 22 pixels are about right for them, 10 for a mouse, and with `high` metres in the picture one metre away that is `beside = pixels * high / canvas.clientHeight`. `shown({ at, far })` returns false if something else stands before that place; then the next best one is tried. A ray that meets the character gives the same as without.
- `character.places()` tells where the bones begin that the file names in its roles, `{ head: [x, y, z], ... }`; `places({ hand: 'left_hand' })` or `places({ hand: 10 })` asks for others.
- `character.points()` gives all points as they are now, with the bones and the offset.

#### A picture that the device can keep up with

`createScreen` gives the canvas its size and makes the textures for it. When the graphics card needs too long, the picture gets fewer points, and more again when there is time, apart for pictures in which something moves (at most 30 ms and 2.6 million points) and for those that stand still (60 ms, 6 million).

```js
const screen = createScreen(device, canvas, { format, depth: 'depth24plus', samples: 4 });
// for each picture; dt: seconds since the last one
const { width, height } = screen.begin(dt, { eye, ahead, places: Object.values(character.places()) });
character.prepare(encoder, { ...frame, width, height });
const pass = encoder.beginRenderPass(screen.pass(context.getCurrentTexture(), [0.9, 0.9, 0.9, 1]));
character.draw(pass, frame);
pass.end();
device.queue.submit([encoder.finish()]);
screen.done(dt);
```

`ahead` is the direction one looks in, with length 1, and `places` are some points of whoever is in the picture: what is slower than 12 cm a second counts as standing still. The canvas must have its size from the style of the page. Other limits: `createScreen(device, canvas, { format, moving: { most: 1e6, slow: 20, quick: 14, least: 0.4 } })`. `Fit` is the same without textures, for pages that make their own.

#### A quicker start

```sh
npm run shapes                            # shapes/alex.shape and shapes/sam.shape, from NeuralCharacterEngine beside this folder
node tools/shapes.mjs one.glb one.shape   # for a character of your own
```

`loadCharacter(url, { shape: url })` loads both files at once, and asks a server that is busy or silent up to three times more, after 0.5, 1.5 and 4 seconds; `readCharacter(bytes, { shape: bytes })` does the same with what you have already. The shape file holds a sum of the `.glb` it was made from. If it belongs to another one, or is missing, the browser's console says so and the shape is worked out in the page. `npm test` makes the files of the example characters anew and compares them.

#### Roots

In the file of Alex some 14,000 strands spring from about 900 spots, a third of them from four small ones at the nape, and the hairline is painted. `shapes/alex.roots` (402 kB) says for each of the 42,000 strands that are drawn where on the scalp it grows, and adds 4,100 fine ones: short ones at the hairline, and some of every length elsewhere, as hair that fell out grows again. Strands keep to their side of the parting, and come back to where they were combed within 9 cm, so the style stays, and the guides move them as before. On phones it is 28,000 strands and the same fine ones. The hairline lies about 1 cm higher than it is painted. Where a place would stay bare, a strand comes over from a crowded one close by, if it goes the same way; beside the parting only such that leave it to their side. The picture shows skin along its seam over the middle of the head, which is no bare scalp: the tool fills it.

```sh
npm run roots                 # shapes/alex.roots, about a minute; needs playwright, which unpacks the picture of the skin
python3 tools/alex_scalp.py   # skin instead of black paint on the scalp in maps/alex_colour.jpg, after that picture was made anew
```

`loadCharacter(url, { roots: url })` and `readCharacter(bytes, { roots: bytes })` take it; if it belongs to another `.glb`, or is missing, hair grows from the spots in the file, and so it does with `groom: { roots: false }`. The idea to place roots evenly over the scalp, and to let a hair at the edge grow for a shorter time, comes from looking at "The equation of hair", a page whose author is not named on it; no code was taken from it. Not good yet: the parting is a little wide at one place behind the forehead.

#### Hair

A file can carry hair in `extras.neural_character.hair`; `loadCharacter` reads it into `mesh.hair`, and `createCharacter` makes it, moves it with `pose`, draws it and lets it throw shadows. `character.hair` is the part itself, for `character.hair.look({ colour: '#3a2a1c', stiffness: 0.5 })`. Hair made by yourself goes into `mesh.hair` in the same form:

| Name | What it is |
| --- | --- |
| `count`, `points`, `at` | that many strands of that many points, metres, root first, in the pose of the mesh; in mixed order, because from afar only the first ones are drawn |
| `guides`, `guidePoints` | a few hundred strands that are simulated |
| `ledBy`, `share` | for each strand its three guides, and how much each of them counts |
| `colour`, `stiffness`, `bone` | linear colour; 0 hangs like silk, 1 hardly moves; the bone it grows on |

If the character has two eyes, hair keeps beside the face: a fringe that was combed to the eyes stays one, and whatever would lie over cheeks and mouth falls beside them. `mesh.hair.face = { at, apart }` says where the eyes are, if they are not a part of the mesh. From afar fewer strands are drawn, two pixels wide, with soft edges (with 4 samples a pixel) and a softer highlight. The skin takes the colour of the hair where hair grows.

`boxes` are rows of seven numbers as in [NeuralCharacterEngine](https://github.com/DragonLord1998/NeuralCharacterEngine/blob/main/docs/engine.md): x, y, z of the middle, width, height, depth, turn. Give the list once and again when something has moved, not in every picture: a new list wakes the hair.

![Alex's hair in brown locks with loose strands, and the hairline and parting from near](docs/hair.jpg)

**Fuller hair.** The strands of a file are a few thousand, combed alike, so each is drawn as thick as three. `createCharacter` puts more and finer ones between them, see `groom.js`: `options.groom = { times: 3, lock: 0.6, wave: 0.0055, stray: 0.018, uneven: 0.24, baby: 700 }` are strands for each one of the file, how much they gather in locks (0 to 1), metres that they wave, the share that stands off, how much shorter some are, and how many short ones grow along the hairline. Where a finger is the pointer `times` is 2, as phones are slower. `groom: false` leaves hair as it is in the file. The guides stay the same, so it moves as before. The strands are the same ones every time.

Hair was combed as it is in the file, and that is how it comes to rest. Four seconds after the character has stopped it stands still and costs nothing any more.

`SkinState` lets heat, cold, wind, water and pressing act over time, for characters without a body model.

### Pieces of shader code

| File | What it holds |
| --- | --- |
| `skin.wgsl.js` | `SkinSurface` in, light out: `skinReady`, `skinLit` for each lamp, `skinAround` for light from everywhere |
| `skin_colour.wgsl.js` | `skinColour(melanin, blood)` |
| `light_spread.wgsl.js` | `spreadLearned` (the network) and `spreadCheap` |
| `spread_table.js` | `spreadTable(device)` works the network out once and lays it down in a small table; `lightSpreadLooked` is `light_spread.wgsl.js` with `spreadLearned` read from there |
| `moisture.wgsl.js` | beads, running drops, film of water, goosebumps |
| `water_table.js` | `waterTable(device)` lays beads and chance down in a small table; `moistureLooked` is `moisture.wgsl.js` with both read from there, which is much quicker |
| `ovals.js` | the larger parts of a body as stretched balls that move with the bones; `freeWay` tells how freely light passes them |
| `skin_maps.js` | height, roughness and shine from a picture: `mapsAt`; `skinMapTextures(device, picture)` lays them down |
| `relief.js` | the grooves of muscles that pull: `leaning` turns the normal, `reliefTexture(device, { size, data })` lays their picture down |
| `ribs.js` | which way the ribs of a knit run |
| `seams.js`, `seams.wgsl.js` | where a garment is sewn, and how crease, thread, hems and denim look |
| `tailored.js`, `tailored.wgsl.js` | fine, sewn clothes that a coarse simulation carries: `createTailored`; `SWATCH` says which swatch stands for which fabric |
| `bind.js`, `bind_worker.js` | `bindTo` ties fine points to the triangles of a coarser fabric; `bindApart` does it beside the page, so that it does not stand still meanwhile |
| `notions.js` | the shapes of stitches, buttons, rivets, crystals and zip teeth |
| `prints.js` | patterns for fabric, as small pictures made from numbers |
| `people.js` | who there is, and what each is made of, for every page: `PEOPLE`, `filesOf`, `readPerson` |
| `groom.js` | `groom(hair)` makes the hair of a file fuller; no graphics card needed |
| `roots.js` | a root of its own for every strand, and fine hairs at the hairline: `rooted(groom(hair), roots)`; `rootsIn`, `rootsFile` read and write the file |
| `brows.js` | eyebrows as hairs, and a picture of skin without painted ones |
| `flaws.js` | moles, freckles, vessels, spots, a scar and the like, painted on top of any skin |
| `nose.js` | the painted crease beside the nose brought to the fold of the face, and made weaker |
| `lips.js` | lips that are too thin made fuller, and the dark line painted between them lighter |
| `bare.js` | the colour of the skin where a suit gives way: `skinUnder` |
| `eye.wgsl.js`, `hair.wgsl.js`, `fabric.wgsl.js` | the same pattern: surface, ready, lit, around; `dropsShine` in the last one is for the drops that stand on soaked cloth |
| `hair_moves.wgsl.js` | six compute passes that move hair; `hair_moves.js` runs them |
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
| `sweat` | 0 to 1 | a faint shine up to 0.3, then fine beads on brow, nose, upper lip, neck and chest, from 0.6 everywhere, and drops that run if `runs` is not given |
| `wet` | 0 to 1 | a film of water that darkens the skin and hides its fine lines; drops from 0.5 |
| `runs` | 0 to 1, or `null` | how much water runs over the skin at this moment. Drops run by it alone, and what only clings stays in place as small beads. `null`, or never given: drops run wherever there is much sweat or water |
| `drips` | `[{ at, much }]` | the number of a point where drops fall off, and grams a second; the 24 wettest places count. They fall to `floor` |
| `relief`, `tense` | `{ size, data, mirrored }`; 0 to 1 and more, or `null` | muscles that pull show under skin and tight cloth. `relief`, given once, is a square picture laid on by uv: four bytes a point, of which three say which way the skin leans along the axes of the file, 127 a slope of a half; `mirrored`: it holds one side of the body for both. `tense` is how much of it shows, and may come for every picture. Only light changes, not the outline |
| `cold` | 0 to 1 | goosebumps, and less blood |
| `curve`, `thick`, `open` | per metre, metres, 0 to 1 | how round the skin is, how much flesh lies behind it, how much of the room it sees |
| `rise`, `lost` | metres, 0 and more | from a map of height: how much the skin rises to the next pixel, to the right and down; slopes too fine to be seen, squared. `mapsAt` gives them |
| `rough`, `shine` | 0 to 2 | from maps: 1 is ordinary skin |
| `clear` | 0 to 1 | how much of what it mirrors is the room; the rest is other skin that stands in the way |

No maps are needed: pores, lines and blotches come from a small tile that is made from numbers when the page starts, drops and goosebumps are worked out in the shader. A picture in the file is used if there is one. A colour map of your own on top of it, for freckles or make-up, goes into `options.tint` of `createCharacter`, or into `tint` of the surface.

## From a web page, while it runs

Everything here is also at `https://dragonlord1998.github.io/NeuralShaders/`, as it lies in this folder, a minute after every change. A page can load it from there without a copy or a build: `import { createCharacter } from 'https://dragonlord1998.github.io/NeuralShaders/src/index.js'`. `browser.json` says what there is to load. [NeuralStudio](https://github.com/DragonLord1998/NeuralStudio) takes its parts that way.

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

So the network is better where skin is thin, as in ears, nostrils and fingers: a quarter of the error of the best cheap way over all. On thick skin that is lit from the front it is no better than a pre-integrated table. Worked out for each pixel and light it makes dry skin take 40 ms instead of the 24 of `spreadCheap`, for a million pixels under three lights on an Intel UHD 620. So a character works it out only once, at the start, and reads it from a table of 1.3 MB: then it takes no longer than `spreadCheap`, and pictures of face, ear and hand differ by 2 of 255 at most. `look({ learned: false })` still leaves it out.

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
- water runs only at the points where it is said to run, stands still in beads where it clings, and falls in drops from the places that are named; a little sweat is a faint shine, and beads come on the brow before the cheeks; beads from the table cover as much skin as worked out ones, and from afar, where none is drawn, skin stays as bright
- wet cloth is darker and fuller in colour, with a broad, soft shine that its threads break up near by; small bright drops stand only on cloth that holds no more water
- the relief of muscles leans skin and cloth to the right side, the other way on the other half of the body, and evens out from afar; where the body turns away from the lamp its slopes get no light either, so the edge of the shade stays soft; without one, and when no muscle pulls, the picture is the same to the last bit
- maps of ordinary skin change nothing; smooth places in a map shine more, others less or more as it says, and its height shows as relief
- a suit gives way only where its file allows it, to the last bit, wet or dry and at every setting; there it looks as if there had never been a suit; switched off, the picture is the same to the last bit and nothing is made for it
- values for single points, bones, offsets and a colour map do what they should; skin and cloth, drawn into one open pass, throw shadows on each other
- lids cover the eyes of Alex, Sam and a face of numbers when they are closed, leave an open face as it was, and go along when the eyes look up or down; a closed lid lies on the ball up to its crease, and its light is that of its shape; blinks and sleep take the time they should; a ray meets the closed lid in front of the eye; bones may come in another order
- a character file is read with its picture, marks and hair, and with its shape file, but not with that of another; the shape files in this repo belong to the characters as they are now
- the shade of hair and of a loose net makes skin darker, not redder, and lies evenly on the neck of Alex
- the fuller hair of Alex grows only where hair grows in the file; the eyebrows lie on the skin, go with it and are not each other's mirror, and painted ones are gone from the picture while the rest of it stays (`tests/brows.mjs`)
- Alex's lips come forward without a step, nothing else moves, the red of the upper lip looks less at the floor, and Sam's lips stay (`tests/lips.mjs`)
- everybody in `people.js` comes with all their files, for a page that hands over buffers or views, and with less if a file is missing (`tests/people.mjs`)
- a painted crease beside the nose is found and comes to lie in the fold, the skin is nowhere folded over, and an even skin stays as it is (`tests/nose.mjs`)
- moles, freckles, vessels, spots and the scar lie on the skin of the face, not on eyes or limbs, are the same every time and not the same on both sides; wrinkles and shade lie round the eyes (`tests/flaws.mjs`)
- a seam and a row of thread are found where they lie, with a sign for the side, and end where they end; the edges of a garment get their round hem, a belt loop none (`tests/seams.mjs`)
- fine cloth lies where it was sewn while nothing moves, turns with the simulated cloth, and holds on to its own side of a zip; a button keeps its size (`tests/tailored.mjs`)
- uneven lashes are never longer than those of the file, the same every time, and go along with the lids (`tests/lids.mjs`)
- a ray that passes beside the ball or beside Alex finds the skin next to it, and the next place if that one is hidden
- on made-up graphics cards of different speed the picture gets fewer points until it is in time, more when there is time again, and does not go to and fro
- the picture of a character keeps its colours and still flushes; lashes take the same light from near and from afar
- hair at rest stays as it was combed, swings behind a turning head, keeps its length, stays out of the head, follows soft flesh and wind, hangs closer when wet, and comes to rest; it stays beside the face when the head bows and shakes, smooth when walking, also with uneven pictures of 50 to 100 ms, and on top of a pillow

Time for a million pixels of skin at tone 0.35, three lights, a shadow and 4 samples at the edges, on an Intel UHD 620:

| Dry, `spreadCheap` | Dry, network from its table | Goosebumps | Sweat | Wet | Wet, water runs |
| --- | --- | --- | --- | --- | --- |
| 25 ms | 25 ms | 26 ms | 35 ms | 35 ms | 38 ms |

Under the shower Alex without hair takes about a quarter to a third longer than dry, 1600 x 1112 on the same card at 1000 MHz: 18 ms and 13 for head and shoulders, 14 and 11 for the upper half, 8 and 7 for the whole body. Beads that become smaller than a pixel or two are not drawn any more. Their glitter is added to the light of the skin instead, so that it stays as bright from afar, within 2 %, and flickers less.

The relief of muscles costs nothing while none pulls: Alex dry and without hair, on the same card in the same way, takes 12.9 ms for head and shoulders and 6.6 for the whole body, against 13.0 and 6.7 before there was one. While all of them pull it is 0.3 to 0.6 ms more.

From the request for the file until Alex can be drawn it takes 2.9 s with a shape file and 4.3 s without, for Sam 0.9 and 1.7 s, on the same laptop beside other programs.

To move the hair of Alex as it is in the file (`groom: false`), 440 guides with 14,000 strands, takes 1.5 ms on the same card at 60 pictures a second, 1.8 ms at 30, and 1.0 ms when 5,000 strands are left from afar. Below 15 pictures a second it takes longer, which was not measured. The fuller hair of 29 December 2026 has three times the strands; what it takes has not been measured on a real graphics card or a phone yet. The figures for whole characters with hair below are from before it as well.

A character is drawn in two rounds: first only its depth, then its colour, so that skin behind hair and strands behind strands cost no light. Alex with hair, 1600 x 1112 with four samples, on the same card at 1000 MHz: 35 ms instead of 50 for head and shoulders, 18 instead of 25 for the upper half, 10 instead of 13 for the whole body, without the shadow map (the middle of 14 pictures, taken in turns). With all that is described here it is 21, 14 and 8 ms by now.

Clothes are drawn in the same two rounds. A skirt of silk that fills the picture takes 14 ms instead of 20 that way, on the same card, because its inside costs no light. Drops on soaked cloth cost time: jersey that fills the picture takes 10.9 ms wet instead of 9.3, and dry 9.9 instead of 9.2. On the suit of Alex, near by, it is 0.7 ms wet and nothing dry.

Dry hair near by is lit at the points of its strands only, and the picture reads the light between them: 28 ms instead of 36 for head and shoulders, on the same card in the same way. From further away that wins nothing, and on wet hair the finest glints got lost, so there light is worked out for every point of the picture.

## What is still open

- Measured and looked at on one graphics card only (Intel UHD 620, Chrome 161 on Linux). Colours follow measured coefficients, but were not compared with photographs of skin.
- Sweat and water take more than twice the time of dry skin. A phone will want fewer lights.
- Drops run along gravity on the body as it stands, but do not flow together or soak into cloth. Those that fall vanish at the floor, and fall through whatever is in their way.
- Water that darkens the skin (0.2 in `underWater`) and the matt part of hair were set by eye, not measured.
- Nails must be marked in the mesh; there is no finder for them, so Sam has none.
- `offset(points)` works out the normals on the processor. For soft bodies that move all the time do that in a worker, with `normalMaker(mesh)(points of the mesh + offset)`, and give them along: `offset(points, normals)`.
- Hair does not touch other hair, nor clothes that are not part of the character, nor hands. Furniture is boxes only, the eight nearest, and a pillow has the shape of its box. Only the guides are kept out of the body; a single strand can still cut through a shoulder. Ends that a shoulder holds up may bristle for a moment.
- Dents move the skin, but do not change how light falls on it.
- Lashes throw no shadow. Lids move, but cheeks and brows do not go along.
- Eyebrows throw no shadow either, and there is one shape of them.
- The red flesh in the inner corner of the eye is drawn on the ball and on the skin, it is no lump in the mesh. Skin has no down. When Alex's eyes are closed, the skin above their inner corner is stretched and too dark.
- The fold beside Alex's nose is shallow in the mesh itself, so some of its shade is still painted.
- How much hair shades the skin under it is worked out for hair as it was combed; when it swings aside, its real shadow goes along, but not this softer one.
- The two sides of Alex's face differ in skin, but the hairline and the ears are still nearly each other's mirror, and left and right limbs share one picture.
- What the maps of the skin cost was not timed on a real graphics card yet.
- Freckles, moles, scars, beards and make-up are left to a colour map of your own.

## Sources

Numbers and formulas were taken from these publications; no code or data files were copied.

- Blood: [S. Prahl, Tabulated molar extinction coefficient for hemoglobin in water](https://omlc.org/spectra/hemoglobin/summary.html), from data of W. B. Gratzer and N. Kollias
- Scattering and melanin: S. L. Jacques, [Optical properties of biological tissues: a review](https://omlc.org/news/dec14/Jacques_PMB2013/index.html), Phys. Med. Biol. 58 (2013) R37; absorption of the rest: S. L. Jacques, [Skin optics](https://omlc.org/news/jan98/skinoptics.html) (1998)
- From a spectrum to colour: C. Wyman, P.-P. Sloan, P. Shirley, Simple analytic approximations to the CIE XYZ color matching functions, JCGT 2(2), 2013
- Hair pigment: E. d'Eon and others, An energy-conserving hair reflectance model, 2011; its bands: S. Marschner and others, 2003, in the cheap forms of B. Karis, 2016
- How much a shiny surface throws back in all: B. Karis' fit, Physically based shading on mobile, 2014; checked here against an exact sum
- Darker when wet: J. Lekner, M. Dorf, Why some things are darker when wet, Applied Optics 27, 1988
- Shine of the parts of a face: skin oil on 460 adults, [PMC10483949](https://pmc.ncbi.nlm.nih.gov/articles/PMC10483949/); T. Weyrich and others, [Analysis of human faces using a measurement-based skin reflectance model](https://www.merl.com/publications/docs/TR2006-071.pdf), 2006
- Compared with: E. Penner's pre-integrated skin shading, 2011

## The Neural series

Seven repos that fit together. Each one is meant to work alone, and all of them will share one character format and one motion format.

| Repo | What it does | Demo |
| --- | --- | --- |
| [NeuralCharacterEngine](https://github.com/DragonLord1998/NeuralCharacterEngine) | Loads a character and moves it: balance, pushes, falls, getting up, blending, gaze, touch | [open](https://dragonlord1998.github.io/NeuralCharacterEngine/) |
| [NeuralBody](https://github.com/DragonLord1998/NeuralBody) | Soft tissue, muscles, tendons, ribs and lungs, and how much blood and sweat reach the skin | [open](https://dragonlord1998.github.io/NeuralBody/) |
| **NeuralShaders** (you are here) | How a character looks: skin, eyes, lips, nails, hair, sweat and wetness | [open](https://dragonlord1998.github.io/NeuralShaders/) |
| [NeuralMotion](https://github.com/DragonLord1998/NeuralMotion) | Turns text into animations that are cleaned, looped and ready to blend | [open](https://dragonlord1998.github.io/NeuralMotion/) |
| [NeuralCloth](https://github.com/DragonLord1998/NeuralCloth) | Cuts, sews and simulates clothes: fabrics, zips, buttons, belts, straps, elastic | [open](https://dragonlord1998.github.io/NeuralCloth/) |
| [NeuralHome](https://github.com/DragonLord1998/NeuralHome) | A furnished flat where a character can use everything | [open](https://dragonlord1998.github.io/NeuralHome/) |
| [NeuralStudio](https://github.com/DragonLord1998/NeuralStudio) | Puts all parts together in one app | [open](https://dragonlord1998.github.io/NeuralStudio/) |

## Characters

The demo uses the two free characters of the series. Their files lie in [NeuralCharacterEngine](https://github.com/DragonLord1998/NeuralCharacterEngine), not here:

- **Alex**: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), please credit DragonLord1998. The head is a changed version of the head of [GNM](https://github.com/google/GNM) by Google, which is under the Apache License 2.0; whoever passes Alex on has to name that too.
- **Sam**: CC0, made from the body data of [MakeHuman](https://github.com/makehumancommunity/makehuman).

`shapes/` holds what was worked out from the two, how round, thick and open their skin is, and where the hair of Alex grows, under the same licences, and `maps/` the skin of Alex, made from the one in NeuralCharacterEngine (CC BY 4.0, DragonLord1998) with the help of image generators, the newest with Nano Banana 3. No other character data belongs in this repo; all other shapes here are made from numbers.

## Licence

The code is under the [Apache License 2.0](LICENSE). Models, anatomy and movements made by others keep their own licences, which are named next to the files.
