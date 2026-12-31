# Rulebend graphics: the bright lab

This replaces **Part 4 (modelling) and Part 5 (rendering) of PROMPTS.md**, and `ART.md`. Everything else in PROMPTS.md stays.

**The plan:** finish **mission 2 only** (prompts G1 to G30), look at it in the browser, then decide. Do not start the other missions' objects (Part 5) before that.

**Rules for using this file**
- One prompt per session, unless the table in Part 6 says two can share.
- Paste the short starter from Part 6. Claude reads the full prompt from this file.
- If a picture looks wrong, use the fix table in Part 7 instead of "make it more realistic".

---

# Part 1: Tools

## 1.1 Claude Code skills

| Install | What it gives you | Why |
|---|---|---|
| **blender-web-3d** | Blender scripting, lightmap baking and export for Three.js | Closest match to this exact job. MIT licence, tested with Blender 5.2 |
| **threejs-skills** | 13 small guides for current Three.js | Stops outdated Three.js code. MIT licence, covers the WebGL renderer |

```
/plugin marketplace add czlonkowski/blender-web-3d-skill
/plugin install blender-web-3d@blender-web-3d
```
In a normal terminal, inside `C:\Projects\rulebend`:
```
npx skills add cloudai-x/threejs-skills
```
When it asks, pick: lighting, materials, textures, shaders, postprocessing, performance, loaders, asset-pipeline. Skip react-three-fiber, we do not use React.

These are community skills. Read what they add before you accept, and keep the ones you already have (context7, playwright).

**Optional:** cc-blender-skill supports your official Blender connector, but it was only tested on Blender 5.1.1. Try it only if modelling results are weak.

## 1.2 Blender add-ons

| Add-on | Use | Get it from |
|---|---|---|
| Node Wrangler | Loads a full texture set in one step | Already on |
| Bool Tool | Clean cuts | Get Extensions |
| LoopTools | Even curves | Get Extensions |
| Mat-Baker | Turns Blender materials into web textures, has a Three.js preset | Get Extensions |
| Web3D Asset Compiler | Lightmaps, UVs, export. Use if hand baking is slow | Get Extensions |
| MK Edge Wear | One-click scratches, chipped paint and dirt. Free, GPL | Superhive (free download) |

**Paid, and not needed:** DECALmachine, Hard Ops, Edge Decal Generator. Buy nothing until mission 2 is done. Never use "free download" sites for paid add-ons. They are pirated and often carry malware.

## 1.3 Rendering choices, already decided

| Choice | Reason |
|---|---|
| **Stay on the WebGL renderer** | Works on more phones, and our effects library needs it. The newer WebGPU effects (SSGI, reflection probes) are still changing and cost a lot on a GTX 1650 |
| **Bake the room's light in Blender** | Free at runtime, and it gives most of the realism |
| **LightProbeGridWebGL** (inside Three.js 0.187) | Lights the moving car to match the baked room |
| **Reflector** (inside Three.js) for the floor | One flat polished floor is the perfect case for a real mirror reflection |
| **n8ao** | Contact shadows |
| Avoid `realism-effects`, `screen-space-reflections` | Not updated since 2023 and 2022 |
| Avoid Three.js `LightMapper` | WebGPU only |

## 1.4 Free assets

| Need | Use | Licence |
|---|---|---|
| Concrete, painted metal, plaster, rubber, scratches, smudges | ambientCG, Poly Haven | CC0 |
| Reflections while testing | Poly Haven HDRIs: Auto Service, Aircraft Workshop 01, Carpentry Shop 02 | CC0 |
| Car base | "Rally Car" from tevy.dev, about 4.05 m, separate wheels, 60k triangles | CC0 |
| Props | Poly Haven models, BlenderKit filtered to CC0 | CC0 |

**About the car:** vinish.dev also has free cars, but its hot hatchback and retro city car look close to famous real ones, so skip those two.

---

# Part 2: Save this as `ART.md` (replace the old one)

```
# Art rules: the bright lab

PLACE
- An original, unbranded vehicle test hall. Clean, busy, looked after for 15 years.
- Hall: 90 m long (x from -30 to 60), 26 m wide (y from -14 to 12), 12 m high.
- Test lane runs along +x. Mission zero is x = 0, lane centre is y = 0.
- Daytime work lighting: cool white ceiling strips, one warm window.
- Reference pictures: art/reference/game_view.jpg and close_up.jpg. Match their
  mood and layout, but go far beyond their detail.

COLOURS (sRGB)
- Wall panels #B9BDBE. Lower wall band and cabinets #1F4650. Steel #5B6166.
- Floor concrete #8B8D8D, varying from #6F7172 to #A5A7A6.
- Car orange #D2491A. Zone yellow #E5A823. Lane white #E4E3DE.
- Orange belongs to the car and yellow to goals. Nothing else uses them strongly.

SCALE
- 1 unit = 1 metre. Physics sizes in src/sim are the truth. Visible surfaces that
  touch physics objects must match within 1 cm.
- Blender is Z up. Three.js is Y up. Check direction once after the first export.

SHAPE
- No perfectly sharp edges. Sheet metal 1 to 3 mm bevel, concrete 8 to 15 mm,
  cast parts 4 to 8 mm. Weighted normals on hard-surface parts.
- Things are held up by something: bolts, brackets, feet, clips, cables.

MATERIALS
- Metal/roughness workflow. Metallic is 0 or 1.
- Roughness always varies. Typical ranges: polished concrete 0.18 to 0.45, powder
  coat 0.35 to 0.55, bare steel 0.25 to 0.5, rubber 0.7 to 0.9, car paint base 0.35
  with clearcoat 1.0 and clearcoat roughness 0.03 to 0.10.
- Three layers on every surface: base, large slow variation, small wear.
- Wear needs a cause: feet, tyres, forklifts, hands, cleaning machines, leaks.
- This is a used lab, not a ruin. Wear covers about 5 to 15% of a surface.

TEXTURES
- 512 px per metre in the lane and car, 256 on walls, 128 above 6 m.
- Hero car 2048. Large tiling sets 1024 or 2048. Props share one 2048 atlas.
- Occlusion, roughness, metallic packed in one image.
- Only CC0 or clearly licensed. Record name, URL and licence in CREDITS.md.

BUDGET FOR MISSION 2
- On screen: under 450k triangles on Low, under 600k on Medium and High, where the floor draws the hall a second time (G21).
  Under 180 draw calls on all levels.
- The model files together stay under 450k triangles. `npm run art` checks this.
- First load under 25 MB. Texture memory under 500 MB on a laptop.
- 60 fps at 1080p on a GTX 1650, 30 fps on a mid-range phone.

FILES
- art/source/lab.blend and car.blend. Collections: ROOM_STATIC, PROPS_STATIC,
  LANE, CAR, LIGHTS, CAMERAS, REF. Object names: lowercase_with_underscores.
- Exports go to public/models. Large .blend files use Git LFS or stay out of Git.
```

---

# Part 3: Blender prompts for mission 2

## Wrapper, used by every prompt in Part 3

```
Read CLAUDE.md, ART.md and GRAPHICS.md. Use the official Blender connector.
Do ONLY the prompt named by the user.

BEFORE
1. Confirm Blender is connected, which file is open and that it is saved. Work in
   the correct file. Never clear a scene, and never touch other collections.
2. Look at the reference pictures. Then write 5 facts about the real object: size,
   material, how it is made, how it is fixed in place, where it wears.

BUILD
3. Order: exact-size blockout, main shapes, bevels, secondary parts, UVs, materials,
   wear. Small Python steps. Check each step by looking at it.
4. Give the object a reason for every bolt, seam and stain.

REVIEW, three rounds
5. Render from the GAME camera and one close view, with Cycles, 1280 x 720,
   128 samples, denoised. Use the GPU, and CPU if its 4 GB runs out.
6. Look at the picture like a strict photographer. Name the 3 things that most
   show it is computer made. Fix them. Repeat.

FINISH
7. Report triangles, materials, texture sizes. Check for flipped normals, unapplied
   scale, overlapping faces and loose parts.
8. Save, update CREDITS.md, commit, push, and show me the last render of each round.
If code cannot reach the quality needed, say so and suggest a CC0 asset.
```

**G1. Set up the art files** (medium)
```
Replace ART.md with the text in GRAPHICS.md Part 2. Mark PROMPTS.md Parts 4 and 5 as
replaced by GRAPHICS.md. Copy the two reference pictures into art/reference and
lab_blockout.py into art/tools. Set up Git LFS for .blend, .hdr, .exr and .psd.
Switch Cycles to OptiX, render one test, and go back to CUDA if there is an error.
Create art/source/lab.blend with the collections in ART.md, metric units, AgX view
and three cameras:
- GAME: exactly the mission 2 camera used in the browser, copied from the code
- CLOSE: 35 mm, 5 m from the car's front corner, 1.2 m high
- HERO: 28 mm, low, looking down the lane towards the yellow zone
Create a small script that renders any camera to art/reviews with one command.
Done when all three cameras render and GAME matches a browser screenshot.
```

**G2. Hall blockout** (high)
```
Read art/tools/lab_blockout.py to see how the reference was built. Do not run it in the
open file, because it clears the scene. Rebuild the layout cleanly at the ART.md size:
floor, back wall, end walls, roof, columns every 6 m, roof trusses, ceiling lights,
screen, observation window, launcher, barriers, cabinets, camera stands, car box and
all lane marks. Plain grey materials.
Compose for the GAME camera: car fully inside the left third, the whole yellow zone
visible on the right, the screen readable above them, nothing cut off at 16:9. Then
check 4:3 and a 9:16 phone view. If the camera must change, change it in the browser
code too, so both stay the same.
Show me GAME, HERO and both extra shapes before any detail work.
```

**G3. Polished concrete floor** (xhigh, the most important surface)
```
The floor fills half the picture, so it decides whether the scene looks real.
Real thing: ground and sealed concrete, slightly cloudy, with small stones showing in
places, shiny when seen at a low angle.
Build it in layers:
1. Base from a CC0 polished concrete set, 2048, about 3 m per tile.
2. A second concrete set blended with a mask 8 to 15 m in size, so no repeat shows.
3. Slab joints every 6 m, 5 mm wide, dark filler, edges chipped in a few places.
4. Hairline cracks: 4 in total, each starting at a joint or column.
5. Roughness from 0.18 to 0.45. Polished walking lanes, duller near walls, wide faint
   arcs left by a floor cleaning machine.
6. Use: rubber marks along the test lane, darker before the yellow zone, two forklift
   curves near the wall, 3 small oil stains, light dust along the wall.
The geometry stays one flat plane. All relief is in the normal map, very low strength.
Keep lane marks as separate decals. Make a 4096 lane mask covering x from -6 to 16,
and a tiling version for the rest.
Check: at the GAME camera I can see soft reflections of the ceiling lights, the
reflections break up unevenly, and I cannot find a repeated patch.
```

**G4. Walls** (high)
```
Insulated steel wall panels, 1 m wide, standing upright, with shallow ribs 40 mm wide
and 12 mm deep. Real geometry for the ribs up to 5 m, normal map above that.
Joints between panels have a 6 mm shadow gap and a slight difference in tilt, so
reflections change a little from panel to panel. Screws with washers in rows.
Lower band to 1.2 m: thick painted steel kick plate in the dark teal, scuffed by carts
at 20 to 40 cm, a few dents, joints covered by thin strips.
Add what a real wall has: cable tray at 5.5 m with 6 cables, two conduits going down
to socket boxes, a compressed air line with a valve, one fire extinguisher, one wall
clock, one louvre vent, one steel door with a push bar and a small lamp above it.
Invented signs only, plain English, large enough to read or left out.
Columns are H-beams with base plates, 4 bolts, grout, and yellow edge guards to 1 m.
```

**G5. Roof and lights** (high)
```
Trusses every 6 m from angle steel with gusset plates. Corrugated roof deck, dark.
Purlins, one long round ventilation duct with bands and hangers, sprinkler pipe,
hanging power cable reels.
Light fittings: 1.5 m industrial LED strips, metal body, frosted cover, end caps, two
thin wires and a power cable. Rows along the lane at 7.5 m high, 3 m apart. The cover is
the light: soft falloff at the ends, never a flat white box. One fitting is slightly
warmer than the others.
Give each fitting a matching area light in the LIGHTS collection, 5000 K, equal power.
Keep detail low above 9 m, because the camera hardly sees it.
```

**G6. Choose the car base** (xhigh)
```
Compare two options and show me both from GAME and CLOSE, in the same orange paint:
A. The CC0 "Rally Car" from tevy.dev. I will download it into art/source/import if you
   cannot. Check its licence text, true size, wheel size and wheelbase, face direction,
   holes and separate parts. Remove the lamp bank, mud, stripes, rally parts and raised
   suspension so it becomes an ordinary small test car.
B. A new body built from my reference car: smooth panels, quads only, checked with a
   striped reflection material.
The result must be original: no badge, and it must not be recognisable as a real model.
If a feature reminds you of a famous car, change it.
Fit the winner to physics: nose at the exact front used for mission 2 scoring, wheelbase
2.5 m, wheel radius 0.32 m, length 4.0 m, width at most 1.75 m. Do not stretch it more
than 4% on any axis. Adjust panels instead.
Recommend one and stop. I will choose before you continue.
```

**G7. Car body and paint** (xhigh)
```
On the chosen base:
- Check the surface with a striped reflection. Fix every wobble on doors, roof, bonnet.
- Panel gaps 4 mm, with real depth and a dark rubber line inside. Doors, bonnet, tailgate,
  fuel flap. Even width all along.
- Paint: base #D2491A, very fine flakes, clearcoat 1.0, clearcoat roughness 0.03 to
  0.10, slight orange-peel waviness only visible in reflections.
- Unpainted black plastic on bumpers and sills, roughness 0.55, slightly grey on top.
- Test car markings: four black and white quarter-circle targets on the side, one on the
  bonnet, a small "07", a thin measuring tape strip along the sill with cm marks.
- Wear: tiny stone chips on the front edge, thin scratches near handles, a wiped area on
  the bonnet, fine dust on the lower 25 cm, rubber dust behind the wheels.
It should look like a well-kept test car, not a new or a wrecked one.
```

**G8. Glass, lights and interior** (high)
```
The car looks like a toy mainly because the windows are black, so fix that.
- Glass: real thin panes with a slight green edge, 12% tint, black dotted border on the
  windscreen, rubber seals, faint wiper arcs, two finger smudges near the door.
- Interior: dashboard with depth, steering wheel, two front seats with seams and
  headrests, rear bench, door panels, roof lining, belts, dark carpet. Medium detail.
- Test equipment inside: roll bar, a small grey data box with two cables strapped to the
  passenger seat, one tiny green lamp. No person and no crash dummy.
- Headlights: clear cover, chrome bowl, bulb, small indicator. Tail lamps: red lens with
  inner ribs. Add number plate holders with an invented "TEST 07" plate.
- Mirrors with real reflecting glass, wipers, aerial, door handles, exhaust tip, underbody
  panels simple but not empty, visible from a low camera.
```

**G9. Wheels and tyres** (high)
```
Radius exactly 0.32 m, width 0.185 m. Origin at the axle centre, spin axis correct.
Tyre: rounded shoulders, sidewall bulge, tread blocks as geometry on the outer edge and
normal map in the middle, small moulded lines, invented size text, 2 cm flat contact
patch as a separate shape key for a standing car.
Rim: 5-spoke cast alloy, soft edges, machined face, darker inside, 4 wheel bolts, valve.
Behind it: brake disc with a bright ring and rust-free hub, simple caliper.
Wear: brake dust in spoke corners, scuffed tyre shoulder, one light kerb mark.
One wheel for all four, turned to different angles so they never match.
```

**G10. Launcher** (high)
```
The machine that pushes the car. It must look able to throw 1000 kg.
Twin steel rails, 9 m long, 0.9 m apart, on cross plates bolted into the floor. A sled
with a padded push plate that sits against the rear bumper. A steel cable runs over a
pulley to a drive cabinet with a motor, gearbox cover, vents, one emergency stop button
and a status lamp. Shock absorbers at the front end of the rails.
Materials: teal powder coat, yellow and black edges only on moving parts, bright worn
steel on top of the rails, grease in corners, clean cable in the used section.
The sled must be a separate object with its origin on the rail so code can move it.
It stops at the end of the rail and never enters the lane past x = -4.
```

**G11. Data screen** (medium)
```
A wall display 8.4 x 3.4 m made from 5 x 2 joined panels with 1 mm seams, thin dark metal
frame, wall brackets, power cable to the tray, small vents on the edges.
Screen surface is separate, called screen_face, with clean 0 to 1 UVs, roughness 0.25, so
code can draw live values on it. In Blender use a picture of the mission 2 data.
Brightness must be readable but not glowing like a lamp. It gives a very faint cool light
on the floor below. Keep a slim status light bar under it, called status_bar, which code
will turn green or red.
```

**G12. Lane marks** (high)
```
Painted marks from x = 0 to 25, as thin decals 0.5 mm above the floor. Positions must be
exact, because players measure with them.
- Long line on both lane edges, 5 cm wide. A tick each metre, longer every 5 m.
- Numbers every 2 m, 45 cm high, plain stencil style with small bridges. Turn them so
  they read correctly from the GAME camera. Check this in a render.
- Goal zone from 10 to 12 m: yellow, white border lines 9 cm wide, centred on the exact
  distances, thin centre line.
Paint looks real: slightly uneven edge, thin where tyres pass, tiny cracks, less shiny
than the floor. Contrast stays high enough to read on a phone.
Make the zone and numbers separate pieces so other missions can place them anywhere.
```

**G13. Observation room** (high)
```
Replace the flat glowing window with a real small room behind glass, 6 x 3 m deep, floor
at 2.3 m height. Three large panes in dark frames, thin green-tinted glass.
Inside: desk along the window, four monitors facing away or sideways, two office chairs,
desk lamp, coffee mug, folders, shelf, wall board with papers, ceiling panel light at
3500 K. Seen from 10 m away, so use simple shapes with good lighting.
Outside: steel walkway with grating, railing with rounded corners, a stair with 12 steps.
No people. The room should make viewers feel someone just stepped away.
```

**G14. Equipment along the lane** (high)
```
Build each as one clean object, then place copies by hand:
1. High-speed camera on a heavy tripod: finned body, lens with coated glass, sandbag,
   cable taped to the floor with grey tape. 3 copies at different heights.
2. LED work light panel on a stand, switched off.
3. Concrete barrier, 2 m, rounded edges, lifting slots, tyre marks, small chips. 5 copies.
4. Three server and control cabinets with vents, handles, small lamps, cable entries.
5. Light gate: two short posts with a sensor, at x = 0. It explains how speed is measured.
6. Tool trolley, two stacked tyres, cable reel, traffic cones, broom, small bin.
Nothing may stand in the lane or hide the car, marks or zone from the GAME camera.
All of these share one 2048 atlas. Total under 120k triangles.
```

**G15. Wear and final dressing** (high)
```
Walk through the scene from the GAME, CLOSE and HERO cameras and add only what has a
cause: tape marks where stands were, cable ramps, shoe scuffs near the stairs, a rag on
the trolley, a clipboard on a cabinet, drips under the air valve, dust on top of cabinets
and ducts, cleaner floor where the machine passes.
Use decals from one 2048 atlas. Never show the same decal twice in one view.
Then remove 10% of what you added. Empty space around the lane matters.
```

**G16. Reference lighting** (xhigh)
```
Make the picture the browser must match. Cycles, no fake helpers.
- Ceiling strips are the main light, 5000 K. The observation room is warm, 3500 K. The
  screen gives a faint cool light. Nothing else.
- The car needs clear shape: bright long reflections on roof and shoulder, darker lower
  body, a definite contact shadow. If it looks flat, turn off some strips behind the
  camera before adding anything.
- Balance: floor middle grey, walls a little darker than the floor, ceiling dark, car the
  strongest colour, yellow zone second.
- AgX view, medium high contrast. Exposure so the light fittings are white, but walls
  keep their ribs.
Render GAME, CLOSE and HERO at 1920 x 1080 with 512 samples. Save them as
art/reference/target_*.png. These are now the goal for every browser prompt.
```

**G17. Bake the room light** (xhigh)
```
Bake what never moves: ROOM_STATIC, PROPS_STATIC and LANE floor. Hide the car and sled.
- Second UV map, no overlaps, 6 px padding, no stretching. Give the floor its own
  2048 map, walls and columns one 2048, props and upper parts one 1024.
- The strips are large soft lights that never change, so bake direct AND indirect diffuse
  light, without surface colour. Real-time lights then only make the car's shadow and
  highlights. Write this rule in ART.md so nobody counts the light twice.
- 1024 samples, denoised, 32-bit. Save as HDR in a format Three.js 0.187 loads, and write
  down the scale factor used.
- Bake in groups. My GPU has 4 GB, so use CPU for any group that fails.
- Check each map: no seams, no black corners, no light through walls, no noise, no
  shadow blobs without an object.
Also export a list of 60 to 100 light sample positions along the lane, 0.3 to 4 m high.
Rebuild the picture from baked maps only and compare it with target_game.png.
```

**G18. Export** (high)
```
Export separate files: lab_core.glb (floor, walls, lane, screen, big parts),
lab_props.glb, car.glb (body, glass, 4 wheels), launcher.glb.
One command, npm run art, does everything: remove unused data, share materials, join
static meshes that use the same material, copy repeated props as instances, Meshopt for
geometry, KTX2 for textures (UASTC for normal and lane masks, ETC1S for the rest).
Keep names, both UV maps and wheel origins. Print a table: file, MB, triangles, draw
calls, texture memory. Fail above the ART.md budget. Open each file again in Blender and
render it, to prove nothing was lost.
```

---

# Part 4: Browser prompts for mission 2

## Wrapper, used by every prompt in Part 4

```
Read CLAUDE.md, ART.md, PLAN.md and GRAPHICS.md. Use the installed Three.js skills and
context7. Three.js stays at 0.187.0 with the WebGL renderer.
Do ONLY the prompt named by the user. Never change src/sim, missions or pass rules.

1. Take a screenshot of mission 2 first, same camera, 1920 x 1080.
2. Make the change.
3. Take the same screenshot. Put it beside art/reference/target_game.png and describe the
   biggest difference in one sentence. Fix it. Do this 3 times.
4. Measure on the real graphics card, not software rendering: average and worst frame
   time, draw calls, triangles, texture memory, download size.
5. If something costs over 2 ms and I would not notice it missing, remove it.
6. Prove mission results are unchanged. Run all tests, push, check the live page, stop.
```

**G19. Load the lab** (high)
```
Replace mission 2's grey room with the exported files. Load lab_core and the car first,
start play, then add props without a visible jump. Real progress in MB, with the mission
goal readable while waiting. If a file fails, keep the grey version and stay playable.
Car visuals follow the physics body and wheels, smoothed between steps. The sled pushes
the car up to its launch point, then stops.
Add a debug key that shows physics shapes over the models. Check nose position, wheel
contact and zone lines match within 1 cm, and print the measured numbers.
```

**G20. Match the light** (xhigh)
```
Apply the baked maps with the saved scale. Colour textures as sRGB, all others linear,
tone mapping once, AgX, same exposure as Blender.
Light the car with LightProbeGridWebGL using the exported positions, updated once at load.
Add one soft shadow-casting light from above that affects only moving objects and their
shadow on the floor. Its shadow must blend with the baked light, never look like a second
sun. Compare average brightness of 6 areas with target_game.png: floor near, floor far,
wall, ceiling, car side, car roof. Get each within 8% and print the table.
```

**G21. Polished floor reflections** (xhigh)
```
This is the effect people will notice first.
Use one planar reflection of the lane area at half resolution. Blur it more with height
above the floor and with the floor's roughness map, so the car's tyres reflect clearly and
the ceiling lights are soft and stretched. Strength follows viewing angle (Fresnel), weak
from above, stronger at low angles. Add slight distortion from the floor's normal map.
Leave small props, wires and upper roof parts out of the reflection to save draw calls.
Reflections must sit on top of the baked light, not replace it. Cracks, joints and paint
must break the reflection. Medium quality: quarter resolution. Phone: no planar
reflection, use a captured cube map instead.
Turn it off and on in two screenshots. If the floor looks like a mirror, it is too strong.
```

**G22. Car reflections** (high)
```
The car must reflect this hall, not a random picture. Capture a 512 px cube from the
middle of the lane at 0.8 m with the car hidden, prepare it with PMREM and use it for the
car. If ceiling lights slide wrongly along the body, add box correction using the hall
size. Clearcoat stays sharp, base layer softer. Glass shows both reflection and interior.
Highlights should run along the shoulder line as the car moves. Rebuild the cube only when
the quality level changes, never each frame.
```

**G23. Contact and depth** (high)
```
n8ao through the postprocessing library: radius 0.35 m, half resolution, only moving
objects and their nearby floor should visibly gain from it, because the room already has
baked shadows. Avoid counting it twice. Add a soft dark contact patch under each tyre and
under the car body that fades when the car leaves the ground.
No outline, no halo around the car, no dirty corners. Off on phones, where the contact
patches alone must be enough.
```

**G24. Final picture** (high)
```
One combined pass: antialiasing (SMAA, or MSAA if cheaper), very light bloom only on lamps
and only at their edge, film grain at 2%, slight darkening of the far corners, tiny cool
shift in shadows. Sharpen 10% at most.
No chromatic aberration, lens dirt, lens flare or strong vignette. No blur during play.
Text and floor numbers must stay crisp. Compare with the target at 100% zoom.
```

**G25. Live data screen** (high)
```
Draw screen_face from a canvas texture: mission name, given values with units, target, and
after the run the result and difference. During a run show live speed and distance, one
update every 50 ms, using the real physics values. Large type, high contrast, readable at
1280 px wide. status_bar is white before, blue during, green on pass, red on fail.
Values come from the same source as the data panel, so they can never disagree. Keep the
normal data panel for phones and screen readers. Never show the answer or the needed
friction value.
```

**G26. Tyre marks, smoke and motion** (high)
```
When locked tyres slide: dark rubber marks grow behind each tyre as it moves, stronger at
high friction, none at friction 0. Keep the last 3 attempts, fading. Thin grey tyre smoke
from friction 0.5 upward, soft against the floor, gone within 1.5 s. Small nose dip of the
body while braking and settle after stopping, visual only, from real deceleration.
Sled hits its stop with a small shake and a puff of dust. Use one shared pool and a seeded
random so replays match. Nothing here may change physics.
```

**G27. Camera** (high)
```
GAME view for planning: car, marks, zone and screen all visible. During the run, follow
with a slow slide of at most 1.5 m and slight easing, so distances stay easy to judge.
At the stop, ease to a side view that clearly shows the nose against the zone lines. Reset
returns in under 250 ms. Drag to look around within safe limits, zoom, double tap to reset.
Never pass through a wall or prop. Reduced motion keeps the camera still.
Extra: a short replay from the HERO camera in slow motion after a win, easy to skip.
```

**G28. Sound of the hall** (medium)
```
Quiet ventilation hum, faint electrical buzz, one distant clank now and then. Launcher:
motor whine, cable tension, thump. Tyres: rolling sound by speed, skid sound by slip and
friction. Stop: body creak. Pass and fail: short soft tones that fit the lab. Light large
hall echo on everything. Start after the first tap, remember mute. CC0 only, in CREDITS.md,
under 1.5 MB in total.
```

**G29. Quality levels** (high)
```
High (laptop), medium, low (phone). Measure 3 seconds and choose. Reduce in this order:
pixel ratio, planar reflection, n8ao, shadow size, props. The baked light, car model and
lane marks stay on every level. Player can choose by hand and see the level.
Test at 1920 x 1080 on my GTX 1650 with the laptop plugged in and on battery, and in a
390 x 844 phone view with a slowed processor. Show frame times for each.
Low must still look like the same place.
```

**G30. Realism pass** (high, run 5 times, a new session each time)
```
Take mission 2 screenshots from GAME, CLOSE and HERO: before a run, mid slide, stopped.
Judge them beside the target pictures as a photographer who thinks they are fake.
Write a list of 10 giveaways with cause: too clean, repeated texture, even roughness, wrong
scale, sharp edge, light too flat, weak contact shadow, reflection too strong, empty
glass, flat colour. Sort them by how fast a normal person would notice.
Fix ONLY the first one, in Blender or in code, wherever the real cause is. Re-export or
re-bake if needed. Show before and after, frame time and download size. Update the list in
art/reviews/giveaways.md and stop.
```

## STOP: your decision

Look at mission 2 on your laptop and phone, and show it to 3 people.

| Result | Next step |
|---|---|
| People ask "is this a video?" or say wow | Continue with Part 5 |
| Room looks good, car looks fake | Repeat G6 to G8 only |
| Car looks good, room looks flat | Repeat G16, G17 and G20 |
| Beautiful but slow | Repeat G29, then cut props |

---

# Part 5: Objects for the other missions

Use the Part 3 wrapper. Do each after its mission works in grey. All of them are lab equipment, so every mission looks like a real test.

**L1. Mission 1: ramp, platform, glass** (high)
```
Steel ramp, 20 degrees, 2 m high, checker plate, bolted frame, curved start, one smooth
surface matching physics. Landing platform: heavy steel table with rubber-coated top,
yellow target zone from 20 to 28 m, height marks on a pole beside the gap. Clear safety
glass pane in a rubber-lined frame with a broken version of 40 to 60 pieces.
A trajectory grid on the wall behind: thin lines each metre, so players can read height.
Make sure nothing visible blocks a jump. Treat leaving the hall height as a failed run and
prove the winning range stays the same.
```

**L2. Mission 3: bounce rig** (high)
```
Release arm on a column with height marks, holding the ball at 5 m. Steel strike plate,
tilted exactly as in physics, on a heavy base with bright dents. Padded test wall 3 m high
with a red touch strip on top. Hanging lamp at 4 m with a wire guard and a red touch strip.
Deep steel mesh bucket with a foam floor. Rubber ball, scuffed, visible mould line.
Touch strips have a small lamp that code turns red.
```

**L3. Mission 4: vacuum chamber** (xhigh)
```
Tall clear chamber, 6 m high and 2.4 m wide: thick curved acrylic, steel ribs, bolted rings,
heavy door with a wheel lock, pressure gauge, large pump, hoses. The gauge needle follows
the air density slider. Bowling ball (deep blue resin, finger holes) and beach ball (thin
plastic, coral, cream and teal, welded seams) held by two release grips. Two landing pads
with light sensors. Clear plastic must not hide the balls: weak reflections, no dark tint.
```

**L4. Mission 5: wind lift** (high)
```
Large industrial fan, 3 m wide, wire guard, ducted ring, motor housing, blades that spin
with the wind slider. A 35 degree sheet-metal slope to a 4 m platform with railing posts and
a rest gap that matches physics. Ribbon strips and a wind sock show direction and
strength. Beach ball from L3. The fan must turn round when wind is negative.
```

**L5. Mission 6: gust test** (high)
```
Same fan at full power. Two shipping crates, 1 x 1 x 1.5 m: one with a heavy steel label and
painted anchor (60 kg), one with a feather (45 kg). Weight plates visible. A force gauge
display beside each. Floor film marks how far they slide. Dust and paper scraps move with
the wind.
```

**L6. Mission 7: hill track** (high)
```
A smooth laminated wood and steel track, 30 degree hill, curved bottom, lip angled up 20
degrees, exactly matching the one-piece physics shape. Hollow steel ball with a painted red
stripe so rolling is clearly visible, and a cutaway copy on a stand showing it is hollow.
Landing table with foam and marks. Angle and height plates on the frame.
```

**L7. Mission 8: climb rig** (high)
```
50 degree test slope with a curved entry, grip-coated steel plates, winch frame at the top,
safety net at the bottom, angle scale at the side. A swappable surface look: ice sheen at
low friction, dry grit at high friction, changed by code.
```

**L8. Mission 9: pendulum** (high)
```
Frame of H-beams, bearing block, 4 m chain or rod, cast steel ball with a polished belt.
Angle scale behind the start point. Gate with two solid doors, warning lamps and a large
clear stopwatch. Shadows of the ball on the floor must be strong enough to read motion.
```

**L9. Mission 10: maze** (high)
```
Upright maze box, 3 x 3 m, 12 cm deep, in a round steel ring that looks able to turn. In
fact the gravity turns, so show that with a large arrow gauge around the ring. Brushed
metal walls, clear front, bright ball, exit with a soft lamp.
```

**L10. Missions 11 and 12** (high)
```
Mission 11 reuses the ramp and a 16 m platform with a clear edge and foam pit after it.
Mission 12: tidy workshop corner turned into a test: skip with ribbed sides, crates, tyres,
balls, barrels drawn as boxes in physics where needed. No loose cylinders. Counter screen
above. Objects must be easy to tell apart from 15 m.
```

---

# Part 6: Order, effort and starters

| Prompts | Effort | Session |
|---|---|---|
| G1 | Medium | alone |
| G2 | High | alone |
| G3 | **Extra** | alone |
| G4, G5 | High | one each |
| G6, G7 | **Extra** | one each |
| G8, G9, G10 | High | one each |
| G11 + G12 | High | can share |
| G13, G14, G15 | High | one each |
| G16, G17 | **Extra** | one each |
| G18 | High | alone |
| G19 | High | alone |
| G20, G21 | **Extra** | one each |
| G22, G23 | High | one each |
| G24 + G25 | High | can share |
| G26, G27 | High | one each |
| G28 | Medium | alone |
| G29 | High | alone |
| G30 | High | 5 separate sessions |

**Starter for G1 to G18**
```
Read CLAUDE.md, ART.md and GRAPHICS.md. Confirm you are on the latest main in
C:\Projects\rulebend and that Blender is connected. Do prompt G1 only, with the Part 3
wrapper. Show me every review render. Commit, push and stop.
```
**Starter for G19 to G30**
```
Read CLAUDE.md, ART.md, PLAN.md and GRAPHICS.md. Confirm you are on the latest main in
C:\Projects\rulebend. Do prompt G19 only, with the Part 4 wrapper. Show me the target,
before and after pictures and the measurements. Push and stop.
```
Change only the number each time.

**Short on usage?** The 9 prompts that matter most: G3, G6, G7, G8, G16, G17, G20, G21, G30.

---

# Part 7: When it looks wrong

| You see | Paste this |
|---|---|
| Floor looks like plastic | "Floor roughness is too even. Widen it to 0.18 to 0.45 with large soft patches and cleaning arcs." |
| Floor looks like a mirror | "Reduce the reflection at steep angles and blur it more with height." |
| Car looks like a toy | "Compare door gap, glass thickness, tyre size and interior with real sizes. List the errors before fixing." |
| Car looks pasted in | "Match its brightness to the floor next to it, and strengthen the contact patch under the tyres." |
| Room looks flat | "Every surface has the same brightness. Turn off part of the lights behind the camera and re-bake." |
| Everything looks grey | "Check tone mapping is applied once and colour textures are sRGB." |
| Looks too new | "Add wear only where feet, tyres or hands touch. Maximum 15% of the surface." |
| Repeated pattern | "I can see the tile repeat at this spot. Blend another material with a mask 10 m wide." |
| Dark blotches after baking | "Check lightmap UV overlap, padding and flipped faces before raising samples." |
| Claude says it looks great, you disagree | "List 5 differences from the target picture, with positions in the image. Do not praise it." |

After 3 failed tries on the same thing, start a new session with one screenshot and one sentence.
