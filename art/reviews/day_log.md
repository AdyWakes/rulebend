# Day log, 25 December 2026

Four parts: the open hint on small screens, fewer triangles, prompt G8, prompt G15. Doubts are under each part.

## 1. The open hint

**Asked:** the open hint never covers the marks or the yellow zone, and Go closes it.

**Done**
- Go closes the hint, and the button says "Hint" again.
- The camera looks again at the free part of the window whenever the controls change their length: when a hint is opened, also in the
  middle of a run, after a result, and after Reset. It only stands still while the car moves and nobody asks for a hint.
- The corner of the zone could lie behind long controls in low windows, even without a hint. If moving the picture down is not
  enough, everything gets a little smaller.
- A small phone held sideways (667 x 375) had the layout of an upright phone. The controls covered the whole ruler. Now they stand beside it.
- On the smallest upright phones a hint during a run left no room for the picture. Now it always keeps some.

**How it is tested:** `tests/e2e/hint.spec.ts` takes the camera on its way to the graphics card, works out where the ruler, its numbers and
the zone are on the screen, and compares that with the controls: before Go, during a run, after a miss, after Reset and after a win. Checked in
15 windows from 320 x 568 to 1920 x 1080. Eight of them, one for each kind of layout, stay in the project.
Picture: `hint_small_windows.png`.

**A mistake on the way:** my first version drew nothing on upright phones, and my test did not see it, because no picture also covers nothing.
The test now fails if the marks are not drawn.

**Doubts**
- After a win in a low window the "Next mission" button makes the controls longer, so the picture moves a little. Before, the button covered the end of the ruler.
- With a hint open, the smallest phones have to scroll the controls to see the slider.
- The camera for 16:9, 4:3 and 9:16 with a closed hint is unchanged, so the one in Blender still fits.

## 2. Fewer triangles

**Asked:** save at least 50,000 triangles from wall ribs, columns, light fittings and the stair, with no visible change from GAME or CLOSE.

| Part | Before | After | What went away |
|---|---|---|---|
| Wall ribs, four walls | 38,150 | 27,978 | rows of points on flat metal, the hidden underside of screws |
| Columns, 32 | 43,648 | 16,512 | bevels under 0.2 pixels, hidden ends, hidden sides of bolts and washers |
| Light fittings, 116 | 38,048 | 15,544 | the bevel of the end caps, corners of the wires, ends inside the caps |
| Stair, walkway, railing | 18,252 | 13,840 | ends of the grating bars inside the frame, hidden sides of rods and bolts |
| **Saved** | **138,098** | **73,874** | **64,224** |
| Hall with the car | 453,601 | 389,377 | limit 450,000 |

**Proof:** the same two views were rendered from the old and the new file and compared pixel by pixel with `art/tools/compare.mjs`.

| | Average difference | Pixels that differ by more than 16 of 255 | by more than 40 |
|---|---|---|---|
| GAME | 0.26 of 255 | 0.006% | less than 0.001% |
| CLOSE | 0.21 of 255 | 0.000% | none |

`triangles_before_after_game.png` and `triangles_before_after_close.png` show before, after, and the difference made 8 times stronger.
Every new face was also compared with the old mesh in Blender: none is flipped, none has another material, and none moved by more than 8 mm (the
closed end of a trim strip). The random shifts of the textures are the same as before.

**Doubts**
- The biggest single difference (54 of 255) is one pixel at a thin wire under the roof.
- From less than about 3 m the bolts at the foot of the columns now look simpler. No planned camera goes there, only a free camera (G27) could.
- The walkway had 22 faces at the same place before, where rods meet the frame. They are still there and do not flicker.
- `kick_plates` (29,934) is now the biggest part of the hall. It was not on the list, so I left it.

## 3. Prompt G8: glass, lamps and the inside of the car

**Five facts about a real hatchback that guided this**
1. Its windows are clear. One sees through both sides of the car, and the seats are the brightest thing inside.
2. The windscreen has a black baked border that ends in dots, and rubber around it.
3. A headlamp is a deep dark box with chrome bowls. The clear cover follows the body, and the bowls sit 2 to 9 cm behind it.
4. An indicator is a thin coloured lens over a bright shell with a small bulb, so it glows with the light of the room.
5. A test car has a roll bar and a data box strapped to a seat. Many also have light bars under the roof for the film cameras.

**Rounds** (GAME, CLOSE and more, 1280x720, 128 samples: `g8_round1_*`, `g8_round2_*`, `g8_round3_*`)

| Round | What looked most computer made | Repair |
|---|---|---|
| 1 | The inside was black from GAME and CLOSE | The glass acted as a full mirror from behind at flat angles. It now behaves as a thin pane |
| 1 | The amber lamps had the colour of the paint, with dark lines like wood grain | A yellower lens, clear ribs inside, a brighter shell behind |
| 1 | Seats and dashboard were too dark, dirt on the glass hid the rest | Lighter cloth, less dirt, and two light bars under the roof (removed later, see below) |
| 2 | A light wedge stuck out below the windscreen: a corner of the new dashboard | All parts of the inside now end where the body gets narrow |
| 2 | The rear number plate sank into the tailgate | It follows the slope of the tailgate and stands clear of it |
| 2 | The arm of the inside mirror came through the roof edge | Shorter arm. The build now stops if anything inside leaves the body |

**Numbers:** car 82,564 triangles without wheels (new inside 22,070), 23 materials. New textures: `car_frit` 256x320, `car_glass` 1024x1024.
No doubled or empty faces, no loose points, every scale is 1.

**The two light bars are gone.** They were not in the prompt, and extra lights cost speed in the browser. An earlier version of this log said that
the inside is still visible without them, but that was not tested then. Now it is: CLOSE and GAME were rendered with and without them
(`g8_light_bars_with_without.png`: GAME with, GAME without, CLOSE with, CLOSE without). Seats, headrests, steering wheel, roll bar and data box can still
be seen in both views, only darker. The last pictures of the car are `g8_final_close.png` and `g8_final_game.png`.

**Doubts**
- From GAME the rear seats are now hard to see behind the reflection of a lamp. The front seats and the data box are clearer.
- The finger smudges are only visible from about 2 m.
- 23 materials are many for one car. The export should join some of the plain ones.
- In the browser the glass has to be set up again, because Three.js does not know this shader. The numbers are in `g08_inside.py`.
- The car in the lab file is still the grey box. The render tool puts the real car in its place, as in G6 and G7.

## The stop

The first order said to stop after 40 turns. I noticed only at reply 52 that the limit was passed, because I had not counted on the way. I stopped there:
G8 was on the branch but not on main, and G15 existed only as scripts and one texture. The user then allowed up to 25 more turns.
First G8 went to main after its check, and the G15 drafts were committed so that they could not be lost.

## 4. Prompt G15: signs of use

**Five facts about a real test hall that guided this**
1. Camera places are marked with cloth tape, about 5 cm wide. When a stand goes, the tape stays and loses pieces.
2. Rubber soles leave short black arcs where people turn, most of all at the foot of a stair.
3. A cleaning machine takes the grey film off in a lane of about 80 cm and leaves thin, broken lines of dirt at its sides.
4. The filter of an air line drips. The drops run down the wall and dry on the floor in rings.
5. Cables that people cross lie in rubber ramps, about 30 cm wide and 5 cm high, which hold by their own weight.

**What was added, and its cause:** tape where stands and one case stood, two ramps over the camera cables, scuffs and a worn place at the stair, one scuff at the
trolley and one behind the first camera, a rag over the edge of the trolley, a clipboard with a test list on the control cabinet, streaks and a dried puddle below
the air valve, dust on the three cabinets and on the duct, and two lanes where the cleaning machine passed.

**10% taken away again:** 35 things were made and 4 are gone (11%): the middle ramp, two pieces of tape and one scuff. The names are in `REMOVED` in `g15_wear.py`.

**Rounds** (GAME, CLOSE, HERO and close views, 1280x720, 128 samples: `g15_round1_*`, `g15_round2_*`, `g15_round3_*`)

| Round | What looked most computer made | Repair |
|---|---|---|
| 1 | The dirt beside the cleaned lane was a dark line across the whole of GAME, as if drawn with a ruler | Weaker, broken and wandering, on a wider curve |
| 1 | The ramps were yellow, and yellow belongs to goals | Grey lids |
| 1 | The rag looked like a sheet of paper, the drip marks hung in the air in front of the wall | A bunched cloth with folds, drips on the face of the kick plate |
| 2 | The drip marks still began too high, on the wall above the plate | They start at the upper edge of the plate |
| 2 | The tape marks of the case were just outside the picture of CLOSE | Moved into it, but this did not help: see the doubts |
| 2 | The oil on the rag could not be seen | Bigger and darker |

**Checks**
- Lane: no face of the wear lies between y = -3.0 and 2.4. The numbers, the ruler and the yellow zone are untouched. The build stops if anything is put there.
- Every field of the atlas is used once, so no view can show the same one twice. The build stops if a name is used twice.
- New: 2,538 triangles in 5 objects, 2 new materials, one new texture of 2048x2048. No doubled faces, loose points or scales.
- Full scene with the car, counted in one file (`art/tools/count.py`): **418,781 triangles**, 31,219 below the limit of 450,000. That is car 82,564, wheels 23,916,
  hall 165,710, equipment 146,433 and lane 158. The earlier sum of parts plus the new pieces gives the same number.

**Doubts**
- The wear is light on purpose. From GAME one mainly sees the clipboard, the rag, the two ramps and a calmer strip of floor. The tape and scuffs need a closer look.
- In CLOSE only the edge of the cleaned strip can be seen, and only faintly. The tape of the case is in the frame, but it is thinner than a pixel: the camera
  is 1.2 m high and 13 m away. I left it so, because anything nearer would lie beside the marks of the lane.
- The dust on the cabinets and the duct is hardly visible from the three cameras, because they are all lower than those surfaces or far away.
- The duct dust is one picture stretched over 88 m, so it would look soft from nearby. No planned camera goes there.
- The atlas is a PNG of 2 MB with its own cover channel. The export has to make it smaller for the 25 MB limit of the first load.
- The see-through marks on the floor lie 0.3 to 1.4 mm above it. In the browser they may flicker from far away and then need a depth offset, like the lane paint.
- The cleaned lane at the back crosses no cable, but the one in front ends in the empty floor at both sides. That is a soft fade, not a real turn of a machine.
- The unit, browser and mission tests were not run again on the laptop for G8 and G15, because only art files changed. GitHub ran all of them.

## 5. Prompt G16: reference light (NOT FINISHED)

Stopped at the usage limit after review round 1 of 3. The target pictures do not exist yet, so G17 must not start.

**Three setups** (`g16_three_setups.png`, GAME, 1280x720, 48 samples), measured with `art/tools/measure.mjs`

| Area | Target | Before | A: dimmer per row | B: lamps on or off | C: dimmers for parts of a row | C, round 1 |
|---|---|---|---|---|---|---|
| Lane floor | 140 to 155 | 117.4 | 137.7 | 137.2 | 140.8 | 142.1 |
| Near floor | 105 to 120 | 129.2 | 144.6 | 126.8 | 118.6 | 119.5 |
| Back wall, middle | 95 to 115 | 145.2 | 143.8 | 112.2 | 111.4 | 112.1 |
| Roof | 20 to 30 | 25.4 | 29.9 | 26.6 | 26.3 | 26.6 |
| Car side | 95 to 120 | 65.4 | 78.7 | 98.1 | 95.6 | 96.8 |
| Yellow zone | 150 or more | 145.5 | 165.5 | 146.4 | 151.6 | 152.5 |
| Brightest 1%, average | 220 or more | 223.1 | 226.1 | 210.1 | 209.7 | 210.1 |

C is chosen and saved in `lab.blend` (`g16_light.py`): 9 fittings full (5.8 times the G5 light), 6 half (1.4), 52 low (0.3), 49 off. No light was added, no wall was painted.

**Conflict:** the brightest 1% does not fit with the other targets. In the computed mixes, 220 cost about 122 near floor, 116 wall and 94 car side.
In C 0.37% of the picture (48 samples) reaches 220, and 97% of that is lamps. The search only used the light of the existing fittings.

**Tints:** the blue and orange patches came from `floor_a_color.jpg` and are reduced there. In HERO the spread of red minus blue fell from 7 to 2 (test render).
A red glow of up to +10 beside the car stays: it is light from the paint, and it is gone when the painted body is hidden.

**Open**
- In CLOSE the bonnet lost its long lamp reflection. It came from the back row at x = -9 and less. A few of those lamps at a low level may bring it back; not tested.
- Review rounds 2 and 3, then `target_game.png`, `target_close.png`, `target_hero.png` at 1920x1080 with 512 samples.
- "Medium High Contrast" from the G16 text is not used: in the computed mixes the roof fell to about 18. The view has no extra contrast look.
- Tests: typecheck, solve and build pass. Unit tests: 432 of 435 pass, 3 stop at their 5 s time limit (6 did while solve and a render ran beside them). No code of the game changed. The cause is not proven. Browser tests were not run.
