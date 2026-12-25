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
