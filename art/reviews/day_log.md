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
