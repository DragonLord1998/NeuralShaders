# Roadmap of NeuralShaders

**Status on 29 December 2026:** works, online: skin, eyes, lips, nails, hair, eyebrows, sweat, wetness and fabric in WebGPU, now with prints, with bumps, roughness and shine of Alex's own skin, and with skin instead of the suit under clothes.

This list is brought up to date with every change that finishes something. "Done" means: tested, and online with that change.

## Done

- [x] Skin from the lightest to the darkest, with light that travels inside it, pores and redness
- [x] Eyes, eyelids that blink, lashes, lips and nails
- [x] A root for every hair of Alex, and short hairs in place of the painted hairline
- [x] Hair with three times the strands, in locks, with uneven ends, and eyebrows of single hairs that are not each other's mirror
- [x] Moles, freckles, broken vessels, spots, a scar and uneven redness on the face
- [x] Vessels and red, wet flesh in the corners of the eyes, the shade that lids throw on the ball, with a slider, wrinkles under the eyes, and lashes of uneven length
- [x] One list of who there is and what each is made of, for every page of the series
- [x] Less shade under Alex's brow, and lighter corners of the mouth
- [x] A fuller upper lip for Alex, without the dark painted line
- [x] Shadows on skin that get softer the further away the thing is that throws them, and a portrait light in the demo
- [x] The crease beside the nose where the face has its fold
- [x] Hair that moves, lies on pillows and gets wet
- [x] Sweat as a shine, then beads, and water that runs or clings
- [x] Clothes with weave, silk and satin, dry and wet
- [x] Muscles that show under skin and tight cloth
- [x] Safari: characters with hair can be drawn (mended on 28 December 2026, and seen working by a visitor)
- [x] Under clothes the suit gives way to skin, but for a zone that always stays covered; its colour and size can be chosen, but never smaller than the file says
- [x] Fabric printed with stripes, flowers or leaves
- [x] A soft edge between light and shade on muscles that pull
- [x] Fine weave without rings from further away
- [x] No ragged shadow on the skin beside necklines and armholes, where clothes press it in
- [x] No thin dark line at the outline of fabric
- [x] Alex and Sam in a dress while they walk, stretch, jump and sit, looked at from near
- [x] Maps of height, roughness and shine for the skin of Alex, with a switch in the demo that takes them away
- [x] A new skin for Alex at 4K for head and body each, not the same on both sides of the face, with a switch in the demo to the one before
- [x] The front of Alex's face in four tiles of 4K, with pores and fine lines of 0.03 mm, and a lighter version for phones
- [x] `show/`: a small stage with a panel for phone, tablet and mouse, which the demos of NeuralBody and NeuralMotion share

## In progress

- [ ] A finer skin for the picture, so that the outline of arms, shoulders and hips is round from near as well: tried with another character, not in this repo yet

## Next

- [ ] Neck, ears and hands of Alex as fine as the front of the face
- [ ] Left and right limbs of Alex with pictures of their own; now they share one
- [ ] The map of how light scatters in the skin of Alex used by the shader: the file is there, but it is still worked out from the shape
- [ ] Down on the skin
- [ ] Skin above the inner corner of the eye that does not smear when the lids close
- [ ] The maps of the skin timed on a real graphics card
- [ ] Tests on a real iPad and phone
- [ ] Sweat and water that cost less, for phones
- [ ] The time that the fuller hair takes, measured on a real graphics card and a phone
- [ ] Nails for Sam, whose file does not mark them
- [ ] Hair that lies on clothes

What is known not to work well yet stands in the [README](README.md).
