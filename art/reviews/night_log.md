# Night log

Prompts G2 to G5 and G9 to G14 of GRAPHICS.md, in that order. Each has three review rounds. The
renders are in this folder as `g<prompt>_round<1 to 3>_<camera>.png`, and the scripts that build
everything are in `art/tools/build`.

## G2 Hall blockout: done

**Facts about real halls:** portal frames stand 5 to 7 m apart; walls are steel sheet on rails; lamps
hang at 7 to 8 m; columns bolt to the slab; the lower wall gets knocked by carts.

**Done:** hall of 90 x 26 x 12 m in grey, with columns and trusses every 6 m, four rows of lamps,
screen, observation window, launcher, barriers, cabinets, three camera stands, car box and lane marks.

**The mission 2 camera had to change.** It stood 7 m outside the near wall. Now it stands at
y = -13.4, 3.5 m high, and takes a wide lens (17.7 mm) instead of going back. The change is in
`src/render/cameras.ts`, so src/sim and the missions are untouched. Upright phones look along the lane
from behind the car, and a car that slides past 14.5 m is followed the same way. New cameras in
Blender: GAME_4X3 and GAME_9X16.

**Review:** 1) floor too empty, five lamp rows too busy, hard light edge on the wall. 2) nose of a car
that slid too far was behind the panel. 3) nothing new.

**Doubts**
- The lens is wide because the whole ruler to 14 m has to fit beside the panel. Things at the edges
  look slightly stretched. If the ruler may end at 12.5 m, the car can be about 8% larger.
- The lane is 3.4 m wide, as in the reference picture. The yellow zone in the browser is still 5.9 m
  wide. The distances along the lane are the same, and only those count.
- The picture on 4:3 shows a lot of roof and floor, because width decides the size.

**Tests:** 414 unit, 21 mission tester, 14 browser tests, solve 3 of 3. One first run had 5 timeouts
because a render ran at the same time. Alone, all pass. Since then tests and renders take turns.
