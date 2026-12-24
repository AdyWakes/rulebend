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

## G3 Polished concrete floor: done, with one change of plan

**Facts about real floors:** slabs are cut every 5 to 6 m so that they crack there; grinding shows small
stones; a sealer makes it shiny at a low angle; machines polish the paths people walk; dust stays at walls.

**Done:** one flat plane. Two concrete sets (3 m and 3.7 m, the second turned by 31°), mixed by a mask of
8 to 15 m. Joints every 6 m, chips where forklifts cross them, 4 cracks, walking lanes, arcs of the
cleaning machine, dust, tyre marks up to the yellow zone, 2 forklift curves, 3 oil stains.
Maps: 6 of 2048, `floor_slab` 2048, `floor_hall` 2048 x 1024, `floor_lane` 4096 for x = -6 to 16.
2 triangles, 1 material, about 6 MB on disk.

**Change of plan:** the prompt asks for CC0 concrete sets. There were none on the computer, and CLAUDE.md
says Poly Haven assets are downloaded by hand. So `art/tools/build/g03_textures.py` makes both sets from
noise. To try real ones, replace `floor_a_*` and `floor_b_*`; nothing else changes.

**Review:** 1) clouds blurry and too strong, no lamp reflections, tyre marks stopped too early. 2) tyre
marks too clean, cracks lost by JPEG, reflections still weak. 3) all checks of the prompt pass.

**Doubts**
- The lane map has 186 px per metre, as 4096 px over 22 m gives. ART.md wants 512 in the lane. The two
  concrete sets have 550 to 680, so only the edges of cracks and marks are softer.
- In the browser this floor needs its own shader (9 maps). That is work for G19 to G21.

**Tests:** typecheck: ok;unit: Tests 414 passed (414);solve exit 0: long-jump ok on-the-line ok over-the-wall ok | 3 of 3 missions can be used.;mission tester: Tests 21 passed (21);build: ok;e2e: 14 passed (34.4s) ;
