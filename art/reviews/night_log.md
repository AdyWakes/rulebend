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

## G4 Walls: done

**Facts about real panel walls:** insulated panels are 1 m wide, steel on both sides of foam; rolled ribs keep
the thin sheet stiff; visible screws with washers hold them to rails; the joint is a shadow gap; carts and
forklifts hit the lowest metre, so that part gets a thick plate.

**Done:** panels with real ribs (40 x 12 mm) to 5 m and a normal map above, 6 mm gaps, every panel tilted a
little differently, screws, teal kick plates with scuffs at 20 to 40 cm, 5 dents and joint strips. Cable tray at
5.5 m with 6 cables, 2 conduits with socket boxes, air line with valve, filter and gauge, fire extinguisher,
clock, louvre vent, door with push bar and lamp. H-beams with base plates, 4 bolts, grout, edge guards to 1 m.
Two signs: FIRE and TEST BAY 2 (55 cm letters). An opening is ready for the observation room (G13).
Whole scene 163,677 triangles, 35 materials. New maps: coat, steel, rubber 1024 (2 m), kick plate 2048 x 512,
upper ribs 1024 x 256. All self-made.

**Review:** 1) paint looked like hammered leather, scuffs invisible, two sheets in the same place behind the
panels. 2) wall paint still pebbled, one dent with a sharp highlight, small pads at the plate corners. 3) none
of these left.

**Problems:** 4 unit tests, then 1, went over their 5 s limit. The laptop was hot from the renders (76 °C) and
slowed down. No test was changed. Checks now wait until the card is below 66 °C and run before renders.

**Doubts**
- Yellow guards on the columns are a second use of yellow, but the prompt asks for them. They are duller than
  the goal yellow.
- The upper wall is dark with a hard light edge at 7.5 m. That comes from the lamps, so it belongs to G5.

**Tests:** unit: Tests 414 passed (414); typecheck: exit 0; mission tester: Tests 21 passed (21); solve: exit 0, long-jump ok on-the-line ok over-the-wall ok, 3 of 3 missions can be used.; build: exit 0; e2e: 14 passed (24.1s); ALL GREEN

## G5 Roof and lights: done

**Facts about real hall roofs:** trusses are angle steel, two bars back to back with gusset plates between them;
C purlins carry a deck of folded steel; strip lights hang on two thin wires with a loose power cable; spiral
ducts come in 3 m lengths joined by bands and hang on rods; dust and heat darken the upper side of things.

**Done:** 16 trusses (one mesh), deck with 300 ribs, 10 purlins, a 72 cm duct with bands, hangers and 15 grilles,
sprinkler pipes with heads, 3 hanging cable reels, 116 light fittings (one mesh, 328 triangles) with metal body,
frosted cover, end caps, wires and cable. The cover glows from a small map that fades at its ends and sides.
The fitting at x = 15, y = 2.5 is warmer (4000 K). The view is balanced to the 5000 K lamps, like a camera.
Whole scene 238,525 triangles, 39 materials. New maps: `lamp_cover` 512 x 64, `duct_normal` 512.

**Review:** 1) pink cast, a red pipe drew a line over the whole picture, duct steel smeared. 2) slightly green,
duct sooty. 3) none of these left. The hard light edge on the wall from G2 is gone.

**Doubts**
- Each fitting has two area lights of the same power (30 W each), turned 40 degrees to both sides. One flat
  light gave the hard edge on the wall, because a real round cover also shines sideways.
- The browser must draw trusses and fittings as instances. As single objects they would cost 130 draw calls.
- Walls are about as bright as the floor. ART.md wants them a little darker. G16 sets that balance.

**Tests:** unit: Tests 414 passed (414); typecheck: exit 0; mission tester: Tests 21 passed (21); solve: exit 0, long-jump ok on-the-line ok over-the-wall ok, 3 of 3 missions can be used.; build: exit 0; e2e: 14 passed (40.5s); ALL GREEN

## G9 Wheels and tyres: done

**Facts about real wheels:** a 185/70 R15 tyre is 64 cm high; the side bulges most at half its height; tread blocks
come in several lengths to stay quiet; four bolts on a 95 to 100 mm circle hold the rim; pads keep the disc ring bright
while the hub stays dull; dust collects where a spoke meets the rim.

**Done:** radius 0.3200 m and width 0.1850 m, measured. Origin in the middle of the axle, spin axis y (z in Three.js).
Tyre with 120 real shoulder blocks, grooves and sipes in the normal map, moulded lines, painted size text. Shape key
`flat_contact`: 2 cm flat. Rim with 5 spokes, machined face, dark inside, 4 bolts, cap, valve, one kerb mark, brake
disc. The caliper is its own object, because it must not turn.
One wheel: 6,720 + 6,012 + 816 = 13,548 triangles, 54,192 for four (all share the meshes). Maps: tyre 2048 x 512, three of them.
Whole scene 292,505 triangles, 44 materials.

**Review:** 1) grey car body folded over the wheel, tread like an off-road tyre, blotchy metal. 2) lettering not
readable, metal pebbled. 3) lettering repeated 60 times around the tyre: a fault in the texture coordinates that also
made the streaks in rounds 1 and 2. Repaired, checked with numbers, round 3 rendered again.

**Doubts**
- The tyre stands still at one angle, because the flat spot must stay at the floor. The rims are turned to
  17, 131, 76 and 205 degrees. In the browser the flat spot should be done in the shader, so that tyres can stop at any angle.
- A real loaded tyre is flat for about 10 cm, not 2. The prompt says 2 cm, so I kept it. It can hardly be seen.
- The wheels are in lab.blend for now. car.blend starts with G6. The grey car body only got wheel arches.

**Tests:** unit: Tests 414 passed (414); typecheck: exit 0; mission tester: Tests 21 passed (21); solve: exit 0, long-jump ok on-the-line ok over-the-wall ok, 3 of 3 missions can be used.; build: exit 0; e2e: 14 passed (31.3s); ALL GREEN

## G10 Launcher: done

**Facts about real sled launchers:** crash labs pull a sled on two rails with a steel cable; rails stand on plates that
are bolted into the slab; the front end has hydraulic shock absorbers; only the wheel path on the rail stays bright;
grease and dust collect at the rail foot and around the drum.

**Done:** 9 m of twin rails (0.9 m apart) from three bars with fish plates, cross plates with floor bolts and clips,
front beam, two shock absorbers, pulley, cable loop with a twisted look, sled with 8 wheels, braces, striped edges and two
rubber pads, drive with motor, gearbox, drum guard, cabinet, vents, emergency stop and status lamp.
`launcher_sled` is its own object. Its origin is the front of the pads at rail height, so its x is the x of the bumper. Its
furthest point is x = -4.000, measured. 29,998 triangles. New maps: worn paint 1024 (4 maps), hazard 1024, rope 256.
Whole scene 322,335 triangles, 51 materials.

**Review:** 1) paint without any wear, fan cover like a drawn target, two plates in one place. 2) far too much wear,
hammered paint. 3) a quarter of the relief, half of the chips: used, but looked after.

**Doubts**
- From the GAME camera only the last metre of the sled is visible. CLOSE and HERO show more.
- Stripes are yellow and black as the prompt asks. The yellow is duller than the goal yellow.
- Python cache files were in the commits of G3 to G9. They are out now and ignored.

**Tests:** unit: Tests 414 passed (414); typecheck: exit 0; mission tester: Tests 21 passed (21); solve: exit 0, long-jump ok on-the-line ok over-the-wall ok, 3 of 3 missions can be used.; build: exit 0; e2e: 14 passed (21.4s); ALL GREEN

## G11 Data screen: done

**Facts about real LED walls:** they are built from cabinets of about 1.7 x 1.7 m that click together; the seam is about
1 mm; the face is matt so that lamps do not show; the cabinets hang on vertical rails, and arms carry those to the wall;
warm air leaves at the back and sides, and panels age to slightly different brightness.

**Done:** 5 x 2 panels, 8.4 x 3.4 m, 1 mm seams, dark frame, side vents, four rails with eight wall arms, power and data
cable to the tray. `screen_face` is its own object, its UVs run from 0.000 to 1.000 over all ten panels (measured), and its
roughness is 0.25. `status_bar` is its own object with its own material. Picture 2048 x 820: name, speed, gravity and the
target from the mission file. It does not show the friction. About 9,660 triangles, 3 new materials. Scene 331,911
triangles, 54 materials.

**Review:** 1) reflections too strong and all in one line, light bar glowed like a lamp. 2) one panel leaned so far that
the cabinet behind it cut the "²" off. That was a real error. 3) lean limited, cabinet 12 mm back, depth measured.

**Doubts**
- The seams are 1 mm, so the GAME camera cannot see them.
- In the close view the ceiling lights still show as soft spots. That is right for roughness 0.25.
- The cool light on the floor is so faint that it cannot be told apart until some strips are switched off (G16).

**Tests:** unit: Tests 414 passed (414); typecheck: exit 0; mission tester: Tests 21 passed (21); solve: exit 0, long-jump ok on-the-line ok over-the-wall ok, 3 of 3 missions can be used.; build: exit 0; e2e: 14 passed (23.9s); ALL GREEN

## G12 Lane marks: done

**Facts about real floor marks:** two-part paint is rolled on between strips of tape, so edges are nearly straight but
torn by a millimetre; the layer is 0.2 to 0.5 mm thick; stencils need bridges to hold the inner parts; paint wears where
tyres roll and turn; thick paint cracks, and rubber stays on it as dark bands.

**Done:** `lane_edges` (both lines from 0 to 25 m, 52 ticks), 13 numbers `lane_number_00` to `_24`, `goal_zone_fill` with
its centre line, `goal_zone_line_a` and `_b`. Each number and each part of the zone is a piece of its own with its origin on
its own mark, so other missions can place them anywhere.
150 triangles, 4 materials. Textures with coverage in the alpha channel: lines 4096 x 64, zone lines 2048 x 128, zone 1024 x
2048 (about 540 to 610 px per metre), digits 1024 x 512 (512 px per metre).

**Measured:** zone lines are centred on x = 10.000 and 12.000; their paint is centred in the picture within 0.2 mm; the
lines are 5 and 9 cm wide with a ragged edge of about 1 mm at each side; digits are 44.5 to 45.7 cm high. All faces look up.
The numbers read correctly in the GAME render.

**Review:** 1) digits only 34 cm high, an error found by measuring; zone and lines in one plane made a dark seam; worn
spots like leopard skin; tyre bands at 0.72 m, but the wheels run at 0.76 m. 2) edges like a saw, cracks not visible.
3) calmer edges, worn streaks in driving direction.

**Doubts**
- The zone yellow is exactly #E5A823, but AgX turns it a little towards orange. Check it beside the orange car in G16.
- The zone lies 0.3 mm above the floor and its lines 0.4 to 0.5 mm. A browser cannot separate such small steps from
  25 m away. It will need polygon offset or a fixed drawing order (G19).
- The numbers are 45 cm high as asked. From the GAME camera the view flattens them, and 0 to 12 read well on a phone, but
  16 and 18 at the right edge are hard to read there. A higher camera or longer digits would help.
- From straight above, "10 to 12" is measured from the middle of each 9 cm line. The game checks 10.00 and 12.00.

**Tests:** unit: Tests 414 passed (414); typecheck: exit 0; mission tester: Tests 21 passed (21); solve: exit 0, long-jump ok on-the-line ok over-the-wall ok, 3 of 3 missions can be used.; build: exit 0; e2e: 14 passed (36.9s); ALL GREEN

## G13 Observation room: done

**Facts about real control rooms:** they are light steel boxes on a platform with large fixed panes; the frames are dark
so they do not dazzle; walkways are welded from channels with galvanised gratings about 3 to 4 cm apart; railings are 1.1 m
high with a middle rail and a toe board, and their ends are bent back; steps are about 19 cm high and 25 cm deep, and shoes
polish their front edge.

**Done:** a room of 6 x 3 m, floor at 2.3 m, behind three panes with a slight green tint. Desk along the window, four
monitors (two face away, two stand sideways), two chairs, a jacket on one of them, lamp that is still on, half-full mug,
open notebook, folders, shelf, board with papers, white board with a sketch of the test, door left open. Ceiling panel with
an area light at 3500 K. Outside: walkway, railing with round corners, stair with 12 steps of 192 mm.
35,954 triangles in 7 objects, 13 new plain materials (no new textures). Scene 367,277 triangles, 71 materials.

**Review:** 1) everything orange-brown, a chair like a leather sofa, step plates looked out under the stair, hand rail
ended in the air. 2) lighter and more neutral, a real jacket, deeper stair beams, rail bent back. The ceiling panel
mirrored in the floor and hid the number 2. 3) the lamp no longer mirrors twice, white board, cables behind the monitors.
(The first round 2 pictures showed no change, because my edit had a typing error. I rendered them again.)

**Doubts**
- The light of the room has "visible in reflections" off, since the panel already reflects. That is right for a lamp made
  of two parts, but G16 must know it.
- The wall ribs run on under the window and are only covered by the frame. Fine from the hall.
- The glass is a mix of clear and mirror that glTF does not know. It must become a blended material in G18.
- The ceiling lights mirror clearly in the glass when seen from close by.
- The stair and walkway use 18,000 triangles for things 25 m away. If the budget gets tight, a grating picture saves 10,000.

**Tests:** unit: Tests 414 passed (414); typecheck: exit 0; mission tester: Tests 21 passed (21); solve: exit 0, long-jump ok on-the-line ok over-the-wall ok, 3 of 3 missions can be used.; build: exit 0; e2e: 14 passed (43.1s); ALL GREEN

## G14 Equipment along the lane: done

**Facts about the real things:** high-speed cameras are heavy blocks with cooling fins, and need sandbags so nothing
shakes; cables in a test hall are taped flat so nobody trips; barriers are cast in steel moulds, so they have small air
holes, and forks lift them through slots in the foot; computer cabinets are about 0.6 to 0.8 m wide with holes in the door
and cables through the roof; a light gate measures time between two posts at the height of the bumper.

**Done:** 3 high-speed cameras (lens at 1.35, 1.00 and 1.60 m) with sandbags and taped cables, LED light on a stand
(off), 5 barriers (one mesh), 3 cabinets, 2 posts of a light gate at x = 0, trolley with tools, 2 tyres, cable reel, 4
cones (one mesh), broom, bin. All use one atlas: colour, ORM and normal, 2048 each (1.8 MB together). Three small plain
materials for lamps and lens. **61,650 triangles**, limit 120,000. No loose vertices, no scale, all atlas UVs inside 0 to 1,
nothing closer than 2.35 m to the lane centre. In the GAME render nothing covers the car, the marks or the zone.

**Review:** 1) tyre marks on the barriers stood upright, sandbags like small suitcases, a post touched the 0, cables ran
over the clock. 2) sandbags like iron weights, banding on the post, cones too red. 3) flat, folded sandbags with
straps, painted post.

**Doubts**
- The posts of the light gate stand at y = -3.5 and 3.5, outside the marks. Closer, they covered the 0.
- Cones are a dull red-orange, since a cone in another colour is no cone. They are small and far from the car.
- Reports of "faces at the same place" are parts that cross in their middle (trolley castors, camera, light). They do not flicker.

# Summary of the night

| Prompt | Commit | Triangles |
|---|---|---|
| G2 | f4bf379 | blockout |
| G3 | 94f39a2 | 2 |
| G4 | 602c959 | see its section |
| G5 | 2064cdf | see its section |
| G9 | a930957 | see its section |
| G10 | cda6253 | 29,998 |
| G11 | b393365 | 9,660 |
| G12 | 1f12dca | 150 |
| G13 | 72d5cc7 | 35,954 |
| G14 | the commit of this text | 61,650 |

No prompt failed three times. src and tests were not changed after G2.

**Three things to know before G15**
1. **Triangles are almost used up.** The scene has 428,507 and the limit is 450,000 on screen. The car body will need about
   60,000. Biggest savings: wall ribs (52,600), columns (43,600), light fittings (38,000), wheels and tyres (54,000).
   The part behind the camera is never on screen, so the real number is lower, but nobody has measured it yet.
2. **Draw calls are far over 180 now** (224 objects, 73 materials). G18 must join meshes and use instances.
3. **All textures are made by scripts, not photographed.** Close up, the floor and barriers look a little too even. If
   that bothers you, a CC0 concrete set from Poly Haven or ambientCG is the first thing to swap.

**One slip:** the first check run for G12 was red. A memory test ran out of its 5 seconds, because the laptop had 84 °C
after the renders. After cooling, the same code passed. No test was changed.

**Tests:** unit: Tests 414 passed (414); typecheck: exit 0; mission tester: Tests 21 passed (21); solve: exit 0, long-jump ok on-the-line ok over-the-wall ok, 3 of 3 missions can be used.; build: exit 0; e2e: 14 passed (36.5s); ALL GREEN
