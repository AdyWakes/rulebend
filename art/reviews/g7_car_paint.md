# G7 Car body and paint

Done on 25 December 2026 on `CAR_B_NEW`. Everything is in `art/source/car.blend`. In `lab.blend` only the meshes of the
four wheels changed. Physics, `src` and the tests were not touched.

To see it: `npm run render -- GAME CLOSE CAR_NOSE CAR_PAINT --car B`, and with `--stripes` for the striped reflection.

## Five facts about real car paint and bodies

1. **Size:** the paint is only 0.10 to 0.14 mm thick. The clearcoat is about 0.04 mm of that. Panel gaps are 3 to 5 mm.
2. **Material:** primer, a colour coat with small flakes, then clear lacquer. The lacquer mirrors, the colour lies below it.
   Bumpers and sills are plastic, coloured all the way through, and sunlight turns their upper side grey.
3. **How it is made:** panels are pressed, so the surface is one smooth sheet and the fold at a wheel arch is turned inwards.
   The lacquer is sprayed, which leaves waves of a few millimetres. You see them only in reflections, like orange peel.
4. **How it is fixed:** doors, bonnet and flap hang on hinges behind the gap, with a dark rubber seal at its bottom. Test marks are
   thin foil, stuck on by hand.
5. **Where it wears:** stone chips on the front edge and behind the wheels, thin scratches where hands reach for the handle, dust on
   the lowest part, rubber thrown back by the tyres. Roof and doors stay clean.

## What was asked first

| Asked | Before | Now |
|---|---|---|
| Bonnet passes the stripe test | zigzags at both ridges | one clean set of curves. The raised middle panel is gone |
| Rear corner passes | S-shaped waves behind the wheel, a pinch above the tail lamp | stripes run round the corner in one line |
| Arches less tall and empty | opening 49 to 55 mm larger than the tyre | 25 mm, with a pressed lip and a dark liner. Tyres, axles and physics are the same |
| Corner lamps less bright | the brightest thing on the car | deep amber, narrower, no mirror behind it |
| Bumper not one plain mass | one black block, 30 cm high | black bar, painted lower part, intake, covers for fog lamps and tow eye, thin black lip. The same at the back |
| Deeper orange, in the material | door #893623, hue 11, saturation 0.74 | door #873111, hue 16, saturation 0.87. The reference has #8D3210, hue 16, saturation 0.89 |
| Body under 60,000 triangles | 76,646 | **55,370** |
| Wheels 24,000 in total | 54,192 | **23,916** |

**The stripe test:** `g7_stripes_before_after.png`. The rear corner failed because the upper body stood on the lower one like a box
on a shelf. Now both are cut from one shape, and the shoulder fades out before the corner.

**The wheels from CLOSE:** the same picture was taken with the old and the new wheels. 0.008% of all pixels differ by more than 16 of
255, and none in the wheels by more than 40. See `g7_wheels_before_after.png` (old left, new right, enlarged).

**The paint:** two things made it coral. The layer under the lacquer reflected in white, and the AgX view pulls a bright orange towards
pink. The layer now reflects in orange. The colour stored in the texture is #C94800, not #D2491A as the prompt says: with #D2491A
the door came out as hue 12 in this light, and with #C94800 it matches the reference. No lamp was changed.

## The rest of G7

- **Gaps:** 4 mm with real depth and a dark rubber floor, on doors, bonnet, tailgate, wings and fuel flap. Measured at 826 places:
  middle 4.00 mm, 90% between 3.99 and 4.06 mm.
- **Paint:** fine flakes, clearcoat 1.0, roughness 0.03 to 0.10 where the paint is clean, waves of 3 to 9 mm that only the
  lacquer has.
- **Black plastic:** roughness 0.55, greyer on top.
- **Marks:** four quarter-circle targets on each side and one on the bonnet, "07" behind the fuel flap, a tape of 1.70 m with cm marks on the
  sill. It starts at zero on the left of whoever reads it.
- **Wear:** about 200 tiny stone chips, scratches at the handles, a wiped fan on the bonnet, dust on the lowest 25 cm, rubber behind the wheels.

## Measurements

| | |
|---|---|
| Length, width, height | 4.0000, 1.736 (at most 1.75), 1.394 m |
| Nose, axles | x = 0, -0.75 and -3.25 |
| Triangles | body 24,948, glass 2,092, lamps 2,812, trim 12,212, marks 1,094, fittings 7,708, placeholder interior 4,504 |
| Materials | 21, of which 3 have textures: paint, bumper plastic, marks |
| Textures | `car_color`, `car_orm`, `car_coat` 2048 x 2048; `car_flakes`, `car_peel` 512 x 512; `car_stickers` 2048 x 512 |
| Pixels per metre | 441. ART.md asks for 512, see doubts |
| Flipped faces, doubled faces, loose points, unapplied scale | none |
| Thin slivers in the paint | 32 of 10,108 faces, at rounded corners |
| Open edges | 10,288, on purpose: panels are single sheets with folded edges |

## Three review rounds

Last pictures of each round: `g7_round1_*`, `g7_round2_*`, `g7_round3_*`, from GAME and CLOSE at full quality.

**Round 1.** 1) The ceiling lamp was a zigzag in the rear side window, because the fading shoulder bent the glass. 2) The corner lamp was half
black and half bright. 3) The highlights along the wing rippled too much. *Fixed:* another way to fade the shoulder, plain amber
plastic, 40% less waviness.

**Round 2.** 1) The reflection in that window still had a hook at its lower end. 2) Dust and rubber could not be seen. 3) The black bumper had one
flat tone. *Fixed:* the shoulder now ends below the glass, stronger dust and rubber, greyer upper edge.

**Round 3**, found in close drafts and in the stripe pictures, before the last renders. 1) The corner lamp looked like brown wood. 2) The wiped area on the bonnet could not
be read. 3) Orange specks showed on the black sill at the corners of the door. *Fixed:* a yellower amber, one hand-sized fan
of strokes, the sill stays on black.

What still looks computer made: the headlamps are empty inside and the plates are blank. Both are G8.

## Doubts

- **The bonnet is still paler than the doors from CLOSE** (hue 14, saturation 0.53 at its front, G6 had 9 and 0.47, the reference has 16 and 0.80).
  It mirrors the light wall of the hall. That is right for lacquer, and only the lighting of G16 can change it.
- **441 pixels per metre instead of 512.** The whole car lies on one 2048 texture. 512 would need a second one or a mirrored side, and then the
  marks of wear would repeat.
- **The flakes and the scratches can only be seen from very near**, about a metre away. From GAME and CLOSE they are too small.
- **The hall with the car has 453,601 triangles**, and the limit on screen is 450,000. It was 505,153. G18 still has to save a little.
- **21 materials are many for one car.** Most are plain colours for lamps and inside. G8 replaces them, G18 should join them.
- The grey back of the panels is still a trick of the Blender material that glTF does not have. Real door panels come with G8.
- 25 mm of room around the tyre is enough while the wheels only turn. If the front wheels ever steer, they will touch.

## Tests

On this laptop: typecheck exit 0; solve exit 0, long-jump ok, on-the-line ok, over-the-wall ok, 3 of 3 missions can be used;
build exit 0; e2e 14 passed (37.6s).

**Unit tests were red here:** 434 of 435 passed. "200 resets do not grow memory" ran out of its 5 seconds (6.3 s). Alone, its file
failed again, now with "never sleep, jitter or creep in a minute on flat ground" as well (6.2 s). Both are only the time limit:
other programs kept the laptop at 78 to 88 °C. With a limit of 60 s, given on the command line for one run, all 51 tests of that file
passed. No test and no time limit in the project was changed, and nothing the tests read was touched.

So the branch was pushed first, and main only after all checks were green on GitHub with the normal limits.
