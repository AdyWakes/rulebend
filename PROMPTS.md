# Rulebend: prompt pack

Use this with `PLAN.md`. **Paste one prompt at a time, check the result, commit, then move on.** One object per prompt gives much better results than "make a realistic yard".

**Order:** Part 1 setup, Part 2 code (C1 to C10), Part 3 missions 1 to 3, friend test, missions 4 to 9, Part 4 models, Part 5 rendering, Part 6 finish, missions 10 to 12, launch.

Do not start Part 4 until 5 friends have played the grey box version.

---

# Part 1: Setup

## 1.1 Claude Code plugins

Run these inside Claude Code:

```
/plugin install context7@claude-plugins-official
/plugin install playwright@claude-plugins-official
/plugin install typescript-lsp@claude-plugins-official
/plugin install frontend-design@claude-plugins-official
```

| Plugin | Why you need it |
|---|---|
| context7 | Reads current library docs, so Claude doesn't use old Three.js or Rapier code |
| playwright | Opens the game, plays it and takes screenshots |
| typescript-lsp | Catches type errors early. Also run `npm i -g typescript-language-server typescript` if it asks for the server |
| frontend-design | For the sliders and menus only |

## 1.2 Connect Claude Code to Blender

Install Blender 5.2 LTS and `uv`, then run in your terminal:

```
claude mcp add --scope user blender -- uvx mcp-for-blender
uvx mcp-for-blender install-addon
```

In Blender, enable **MCP for Blender**, press N, open its tab, start the server and tick **Poly Haven**. In Claude Code, `/mcp` should show `blender` as connected.

- This is the community version. It can import Poly Haven files directly. The official Blender Lab version works too, but you download the assets yourself. Run only one of them at a time.
- It lets Claude run code inside Blender. Save your file before every prompt, and don't keep other important work open in the same Blender window.

## 1.3 Blender add-ons

Open Edit > Preferences > Get Extensions, or Add-ons for the built-in ones.

| Add-on | Use it for | Needed? |
|---|---|---|
| Node Wrangler | Loads a full texture set in one step | Yes |
| Bool Tool | Clean cuts: windows, holes, slots | Yes |
| LoopTools | Even curves on the car and wheels | Yes |
| Mat-Baker | Turns Blender materials into web textures, has a Three.js preset | Yes |
| Web3D Asset Compiler | Lightmaps, UVs and export for Three.js | Optional, try it if hand baking is slow |
| glTF 2.0 exporter | Built in, exports the `.glb` files | Yes |

Skip paid add-ons. Nothing here needs them.

## 1.4 Other tools

| Tool | Use |
|---|---|
| KTX-Software (Khronos) | Compresses textures so they load fast and use less graphics memory |
| Poly Haven, ambientCG | CC0 materials, models and skies |
| Freesound | Sounds. Filter by CC0 |

## 1.5 Exact library versions

```
npm i three@0.187.0 @dimforge/rapier3d-deterministic-compat@0.21.0 postprocessing@6.39.6 n8ao@2.1.2
npm i -D vite typescript @types/three@0.187 vitest @playwright/test @gltf-transform/cli stats-gl
```

**Do not install Three.js 0.188 yet.** `postprocessing` 6.39.6 only accepts versions below it. Also avoid `realism-effects`, which has not been updated since 2023.

## 1.6 Save this as `ART.md`

Every modelling prompt depends on this file.

```
# Art rules

SCENE
- One long walled workshop yard, 60 x 24 m, small Indian industrial town,
  30 minutes before sunset, just after rain. Original place, no real brands.
- Sun is low, warm, from the left (west), 8 degrees above the horizon.
- Mood: quiet, used, believable. Not post-apocalyptic, not a showroom.

SCALE
- 1 Blender unit = 1 metre. Apply scale and rotation before export.
- Origin: at the floor for fixed objects, at the centre of mass for moving ones.
- Forward for vehicles is -Y in Blender. Check it in the game after export.

GEOMETRY
- No perfectly sharp edges. Bevel visible edges 2 to 10 mm, then use
  weighted normals.
- Spend triangles on the silhouette. Put small details in the normal map.
- No overlapping faces, loose vertices, flipped normals or n-gons on curves.

MATERIALS
- Metal/roughness workflow only. Metallic is 0 or 1, never in between,
  except where dirt covers metal.
- Base colour stays between sRGB 40 and 240. No pure black or white.
- Roughness must vary across every surface. This matters more than colour.
- Texture density: 512 px per metre, 1024 for the car and hero objects.
- Wear follows a cause: edges get knocked, hands polish handles, rain runs
  down from bolts, dust collects in corners and on top faces.
- No two copies may look identical. Vary rotation, tint and dirt.

TEXTURES
- Max 2048 px for hero objects, 1024 for others, 512 for small props.
- Pack occlusion, roughness and metallic into one image.
- Only CC0 or clearly licensed sources. Record each in CREDITS.md with its URL.

COLLIDERS
- Every moving object gets a separate simple collider named COL_<name>.
  Use boxes, spheres, cylinders or convex shapes. Never the visible mesh.
- Physics sizes in sim/ are the truth. The model must match them within 1 cm.

FILES
- art/source/<name>.blend, exported to public/models/<name>.glb
```

## 1.7 Wrapper for every modelling prompt

Paste this first, then the object prompt under it.

```
Read ART.md and PLAN.md. Work on this ONE object only.

1. Take a viewport screenshot and list what is already in the scene.
2. Tell me your reference facts: real-world size, material, how it is made,
   and where it wears out. Then plan the parts.
3. Block out the shape at exact size. Render front, side and 3/4 views on a
   neutral background and compare the proportions with your facts.
4. Add bevels and secondary shapes. Then UVs. Then materials. Then wear.
5. Render the 3/4 view in the real scene lighting with Cycles, 128 samples,
   denoised. Look at it and name the 3 things that look most fake.
   Fix them. Do this 3 times, showing me each render.
6. Report triangles, texture sizes, file size and materials.
7. Save the .blend, export the .glb, add the collider, update CREDITS.md.

Work in small Python steps and check after each one. Do not change other
objects. If something cannot reach the quality in ART.md with code alone,
say so and suggest a CC0 asset instead of handing me a weak model.

OBJECT:
```

---

# Part 2: Code prompts

Start each with: `Read PLAN.md and CLAUDE.md. Do only this. Use context7 for current library docs.`

**C1. Project setup** (medium)
```
Set up Vite with strict TypeScript, Vitest, Playwright and the folder layout in
PLAN.md section 5. Use the exact versions in PROMPTS.md 1.5. Add a lint rule or
test that fails if anything in src/sim imports three or uses window or document.
Add GitHub Actions: type check, tests, solver, build, deploy to GitHub Pages.
Set Vite's base path for a project page.
Done when: an empty page is live and the import rule fails on a deliberate break.
```

**C2. Sliders as data** (medium)
```
Build src/sim/params.ts: gravity, gravity angle, friction, bounciness, air
density and wind, with the range, default and step from PLAN.md section 2.
Store each value as a whole number of steps, never a raw decimal, so sharing and
replays are exact. Add clamp, convert, reset and validate functions with tests
for limits, bad input and rounding.
```

**C3. World builder** (xhigh)
```
Build src/sim/world.ts using the deterministic Rapier package. It creates a world
from a mission file, always adding objects in the same order. Same friction and
restitution on every collider, with an explicit combine rule so the slider value
is the real value of the contact. Fast objects need continuous collision detection.
When a slider changes, update every collider and wake every body.
Free all Rapier memory on reset. Test: 200 resets do not grow memory, and two runs
with the same settings give identical positions after 1200 steps.
```

**C4. Air and wind** (xhigh)
```
Build src/sim/forces.ts. Each step apply F = 0.5 * rho * Cd * A * |v| * v, where v
is wind velocity minus object velocity. Clear last step's force first, so forces
never build up. Limit the force so drag can never reverse an object's relative
velocity in one step. Each object stores its own Cd and area.
Tests: no air means no force; still air slows objects; matching wind means zero
force; terminal speed matches the formula within 2%.
```

**C5. Accuracy tests** (xhigh)
```
Write the 7 tests in PLAN.md section 7. Print expected, measured and error % in a
table. If one fails, find the cause in our setup. Do not loosen the 2% limit or
use a correction factor. Also prove these two facts with tests:
- a ball rolling down a hill then jumping goes the same distance at any gravity
- the same hollow ball goes about 67% further when friction is 0, if it leaves from an
  upward lip and lands at the same height (a level lip gives only about 29%)
```

**C6. The car** (xhigh)
```
Build the car in src/sim: box body 4.0 x 1.7 x 1.2 m, 1000 kg, four wheels of radius
0.32 m on hinge joints, wheelbase 2.5 m, low centre of mass. The wheels use ball
colliders, because cylinders roll away by themselves (PLAN.md section 14, limit 5).
The picture shows normal wheels, drawn on top of the balls. Mission options: launch
speed, locked wheels, steady motor force on all four wheels.
Do not use the raycast vehicle controller. No wheel may touch the body.
Tests: rolls straight for 30 m within 5 cm; stays stable at zero gravity; no jitter
at rest; survives friction 0 and 1.5, and bounciness 0.95, without exploding.
```

**C7. Runner and pass checks** (xhigh)
```
Build src/sim/runner.ts: fixed 1/240 s steps, an accumulator, at most 16 steps per
frame so a slow device never freezes. States: ready, running, passed, failed.
Slow motion changes only how many steps run. Record every object's position each
step for replays. Support these pass checks: firstTouchInZone, restsInZone,
heightBetween, landTogether, staysStill, movesAway, inZoneDuringTime, allInZone.
On failure return a number and a sentence, such as "4.2 m short".
Fail cleanly when objects leave the yard or time runs out.
```

**C8. Mission tester** (xhigh)
```
Build tools/solve.ts for `npm run solve`, as described in PLAN.md section 6. Sweep
each slider alone, then pairs, then random samples for 3 or more. Print a table:
default fails, winning range, % of slider, fewest sliders needed, unexpected
solutions. Exit with an error if a mission passes by default, cannot be won, or
gives two different results for the same settings. Warn outside the 4 to 25% range.
Use worker threads. Do not change any mission to make a warning disappear.
```

**C9. Grey box game** (high)
```
Make missions 1 to 3 playable with plain grey shapes, one light and simple shadows.
Goal text at the top, sliders on the right (bottom on phones), one button that is
Go and becomes Reset, Space for the same. Reset under 100 ms and keeps the sliders.
Painted goal zones, and the "how close" result after a failed run. Smooth movement
between physics steps. Opens straight into mission 1, no menu.
Play all 3 with Playwright at 1440x900 and 390x844 and show me screenshots.
```

**C10. Sliders and screen** (high, use frontend-design)
```
Design the final controls to look like a well-made workshop instrument panel, but
keep them light so the scene stays the star. Each slider: name, live value with
unit, familiar marks (Moon, Mars, Earth, Jupiter; ice, wood, rubber), a small reset.
Locked sliders are dimmed and say why. Touch area at least 44 px, arrow keys work,
visible focus, screen reader labels. No panel covers the goal zone at 360 px wide.
```

---

# Part 3: Mission prompts, one at a time

**Wrapper**
```
Read PLAN.md. Build ONLY the mission below as one file in src/missions, using grey
shapes. Run `npm run solve` for it and show me the table. The numbers below come
from formulas, so adjust the LAYOUT if the real result differs, never the physics.
Then play it with Playwright: default settings, one winning run, and one near miss.
Show me a screenshot of each. Tell me if the goal is clear from the picture alone.
```

**M1 Long Jump**
```
Car launched at 16 m/s, up a 20 degree ramp ending 2 m high. The target zone is 20 to
28 m from the ramp end, at the same height, on a longer platform so the car can roll
to a stop. Pass: first touch is inside the zone. Slider: gravity.
Expected: about 5.4 to 7.3 wins. At Earth gravity it falls about 6 m short.
Bonus: a glass pane 3 m past the zone stays unbroken.
```

**M2 On the Line**
```
Car slides in at 12 m/s with all wheels locked on flat ground. Its front must stop
between two painted lines 10 and 12 m from the start. Slider: friction.
Expected: about 0.62 to 0.73. Bonus: stop within 25 cm of a centre mark.
```

**M3 Over the Wall**
```
A ball drops from 5 m onto a slightly angled plate, so its first bounce carries it
forward. It must clear a 3 m wall and stay below a lamp at 4 m. Measure heights from
the ball's centre and adjust for its radius. Slider: bounciness.
Expected: about 0.78 to 0.89, before adjusting for the plate angle.
Bonus: land in the bucket behind the wall.
```

**M4 Feather Race**
```
A 7 kg bowling ball (radius 0.108 m) and a 0.15 kg beach ball (radius 0.25 m) fall 5 m,
measured from the bottom of each ball. They must land within 0.1 s of each other.
Sliders: air density, gravity. Expected: air below about 0.38. No gravity value may win
while air stays at 1.2. Show the time gap after every run. Bonus: gap under 0.02 s.
```

**M5 Up and Over**
```
A beach ball rests at the bottom of a 35 degree tin sheet leading to a flat 4 m roof.
Wind must roll it up and it must come to rest on the roof. Sideways wind cannot lift
it, so the slope matters. A low lip at the far edge may help, but strong wind must
still blow it over. Wind stops after 6 s. Sliders: wind, air density.
Expected: wins start near 4.3 m/s of wind at normal air. Bonus: use wind under 6 m/s.
```

**M6 Hold On**
```
Two crates, both 1 m high, 1 m wide facing the wind and 1.5 m deep. One is 60 kg with a
painted anchor, one is 45 kg with a painted feather. A fixed 28 m/s gust blows for 4 s.
The anchor crate must move less than 10 cm. The feather crate must slide more than 2 m.
Crates must not shield each other. Sliders: friction, gravity, air density.
Expected, each alone: friction 0.84 to 1.11, or gravity 13.8 to 18.2, or air 0.65 to
0.85. Bonus: win with gravity left at Earth.
```

**M7 The Hill Lie**
```
A hollow steel ball starts at rest, rolls down a 30 degree hill, through a smooth curve
and off a short lip angled UP 20 degrees, then must land on a platform at the same height
as the lip. Keep the upward lip: with a level lip, zero friction adds only about 29%, so
the mission breaks. Set the target at least 40% further than the default run. Use a true hollow sphere
moment of inertia (2/3 m r squared). No air. Sliders: gravity, friction.
Expected: friction below about 0.09 wins, gravity never does. Check that carefully.
"Why?" text: "Rolling spends energy on spin. Sliding does not."
```

**M8 Steep Climb**
```
A slow car with steady force on all four wheels must climb a 50 degree ramp and stop on
top. Use a curved entry so the nose does not hit. Force must be enough to climb at Earth
gravity with good grip, but lower gravity alone must not solve it.
Sliders: gravity, friction. Expected: friction above about 1.19. The car must not flip
backwards. "Why?" text: "Less gravity means less weight to lift, but also less grip."
```

**M9 Swing Time**
```
A wrecking ball on a 4 m chain is released from 15 degrees. A gate beside its starting
side is open only from 5.3 to 6.0 s. The ball must reach the end of its first full swing
while the gate is open. Show a large clock and a clear light on the gate. No air.
Slider: gravity. Expected: about 4.5 to 5.6.
Use a rigid rod joint in physics and draw the chain on top of it.
```

**M10 Sideways (live)**
```
A steel ball in a glass-fronted maze box, 3 x 3 m, 12 cm deep. The player turns the
gravity angle while it runs to guide the ball to the exit. Extend the angle to a full
circle for this mission. 4 to 6 turns, no dead ends longer than 2 s. Record a known
winning run by step number and replay it in the tester. Bonus: finish in 12 s.
```

**M11 Jump and Stop**
```
The car jumps the gap from M1, then its wheels lock on landing. It must stop on a 16 m
platform with a drop at the end. Sliders: gravity, friction. No single slider may win.
Show the tester's pair chart. Bonus: stop within 1 m of the edge.
```

**M12 Break Everything (live)**
```
12 loose objects of 4 kinds in the yard. Get 9 into the skip within 45 s using every
slider live. Show a counter. The tester replays 2 recorded wins that use different
methods. Keep 60 fps with everything moving. Bonus: all 12.
```

---

# Part 4: Modelling prompts, one object each

> **Replaced by `GRAPHICS.md`.** Do not use the prompts in this part.

Paste the wrapper from 1.7 first. Recommended effort: high.

**A1. Yard blockout**
```
Block out the whole yard with plain shapes: 60 x 24 m floor, 3.5 m walls, workshop shed
12 x 6 x 4 m on the right, wide gate on the far short side, all mission objects at the
sizes used in sim/. Set up the sun and an outdoor sunset HDRI from Poly Haven. Place 3
cameras: wide, launch side, target side. No detail. We are checking scale and
composition only. Put a 1.7 m human-sized box in for scale, then remove it.
```

**A2. Boundary walls**
```
3.5 m brick walls with old cement plaster and faded pale blue limewash. Plaster has
broken off in 5 or 6 irregular patches, mostly low down and near corners, with real
depth of 15 mm showing brick. Damp stain rising 40 cm from the ground. Concrete coping
on top with rain streaks below its joints. Build 3 different 4 m sections that join
without a visible seam, then vary them with vertex colour.
```

**A3. Ground**
```
Cast concrete slabs, 3 x 3 m, with 10 mm joints. Slabs sit up to 6 mm uneven. Cracks
start at corners. Old oil stains near the shed, tyre marks along the launch line, fine
grit in the joints. Break up tiling by blending two concrete materials with a large
soft mask. The collider stays one perfectly flat plane, so all unevenness is visual
and under 6 mm.
```

**A4. Puddles and wet mask**
```
Paint one 2048 mask for the whole floor. Black is dry, grey is damp, white is standing
water. Water collects in low slabs, joints and wheel paths, never in perfect circles.
Damp areas are darker with roughness about 0.35. Water has roughness 0.03 to 0.06 and a
flat normal. About 15% standing water, with one large puddle in front of the main camera
to reflect the sun. Keep puddles away from painted goal zones.
```

**A5. Workshop shed**
```
Open-front shed, 12 x 6 x 4 m. Box-section steel frame, corrugated metal roof with real
wave geometry on the visible edge and a normal map elsewhere. Rust starts at screws, cut
ends and overlaps. Two sheets are newer than the others. Inside: dark depth, workbench,
hanging tubelight, a few large shapes. Model only what the 3 cameras can see.
```

**A6. Launcher and ramp**
```
A home-built steel launcher: 8 m rail, sled, two heavy coil springs, thick base plate
bolted to the ground. Ramp: 20 degrees, 2 m high at the end, checker-plate surface,
square-tube frame underneath, uneven hand welds at the joints. Paint is worn to bare
metal where tyres run. Ramp surface must match the collider exactly.
```

**A7. Landing platform and targets**
```
Raised platform on concrete blocks and steel beams, thick plywood top with worn edges and
bolt heads. The goal zone is real road paint: slightly raised, cracked, thinner where
tyres passed, still clearly readable from 30 m in shade. Make the zone a separate
decal so missions can resize it.
```

**A8. Car body**
```
An original small 1980s-style hatchback that matches NO real car. Boxy, friendly, 4.0 x
1.7 x 1.4 m overall. Build it from clean curved panels, quads only, with smooth
reflections. Check it with a striped reflection material before adding detail and fix
every wobble. Panel gaps 4 mm wide with real depth. Rubber window seals, drip rails,
door handles, simple bumpers, wipers, exhaust. No badge, logo or real number plate.
Budget 45k triangles. This is the hero object, so take 6 review rounds, not 3.
If the surface still looks lumpy after that, tell me. I will look for a licensed CC0
or CC-BY base model instead.
```

**A9. Car wheels**
```
One wheel, radius 0.32 m, width 0.18 m. Tyre with rounded shoulders, slight sidewall
bulge, tread grooves in the normal map, invented size text on the sidewall. Pressed
steel rim with 4 bolts and a plain hub cap. Brake dust near the hub, dry mud in the
grooves. Origin exactly at the axle centre so it spins without wobble. Max 6k triangles.
```

**A10. Car glass, lights and interior**
```
Glass 4 mm thick with a slight green edge tint, dust in the corners and clean wiper arcs.
Headlights need a reflector bowl, bulb and ribbed lens, not a flat white disc. Tail
lights: red ribbed plastic with depth. Interior: low-detail seats, dashboard, steering
wheel and dark floor, enough that the car never looks hollow. No driver.
```

**A11. Car paint and wear**
```
Faded mustard yellow single-stage paint, clearcoat 0.6, roughness 0.25 to 0.5. Sun fade
on the roof and bonnet. Stone chips at the front edge, light scratches near handles, rust
bubbles only at wheel arches and door bottoms, dust on lower 30 cm. It should look
used and loved, not wrecked. Make a second clean mask so we can add dirt in game.
```

**A12. Crates**
```
One crate 1 x 1 x 1.5 m from separate planks 18 mm thick, with corner battens and nails.
End grain differs from side grain. Slight gaps, one split plank, grey weathering on top.
Three variants: plain, painted anchor, painted feather. Hand-stencilled look with
paint soaking into the grain. Pre-broken version with 10 to 14 splinter pieces.
```

**A13. Bowling ball**
```
Radius 0.108 m. Deep blue resin with soft swirls below the surface, clearcoat, three
finger holes with small bevels, fine circular scratches and a dull track ring.
```

**A14. Beach ball**
```
Radius 0.25 m. Thin PVC, 6 panels in original colours: coral, cream and teal. Raised
welded seams, small creases near them, valve, slight light passing through. Collider
is a perfect sphere.
```

**A15. Hollow steel ball**
```
Radius 0.25 m, two welded halves with a ground-down seam. Brushed and scratched steel,
roughness 0.25 to 0.45, faint heat tint near the weld. It must show rolling clearly,
so add one painted red stripe.
```

**A16. Bounce ball and plate**
```
Rubber ball, radius 0.15 m, matte red-brown, scuffed, mould line visible. Steel strike
plate 1.2 x 1.2 x 0.05 m on a short stand, slightly tilted as in mission 3, bright dents
in the middle.
```

**A17. Wrecking ball, chain, frame and gate**
```
Cast iron ball, radius 0.35 m, rough casting skin, polished band where it hits things.
Chain: one link model, repeated in code along the 4 m rod. Frame: H-beams with bolted
gusset plates. Gate: steel frame with one red and one green lamp and a large plain
analogue clock. Lamps must be readable in direct sun.
```

**A18. Glass panes**
```
Intact pane 2 x 1.5 m, 6 mm, polished edges, faint smudges, on two rubber-lined clamps.
Broken version: 40 to 60 closed pieces, small near the impact point, long near the
edges, about 3k triangles in total. Both must line up exactly when swapped.
```

**A19. Maze box**
```
3 x 3 m, 12 cm deep, plywood frame, brushed aluminium inner walls, clear acrylic front
held by brass screws. Exit funnel at the bottom. Thin film of dust with finger marks on
the acrylic edges, clean in the middle so the ball stays easy to see.
```

**A20. Skip**
```
Open steel waste skip 4 x 1.8 x 1.4 m, sloped ends, ribbed sides, lifting lugs. Thick
chipped green paint over orange primer over steel, dents pushed outward from inside,
rain rust at the bottom. Collider made from 5 thin boxes so objects can land inside.
```

**A21. Lights and wires**
```
Two wall lamps with cage guards, one tall pole lamp, loose black cables sagging in a
natural curve between wall hooks, a grey switch box. Lamps are off at sunset except the
one tubelight inside the shed, for a cool contrast to the warm sun.
```

**A22. Set dressing**
```
Fill only the edges of the yard. Use CC0 models where good ones exist: oil drums, old
tyres, plastic buckets, a bamboo ladder, bricks, a tarpaulin, jerry cans, a broom.
Arrange them the way a person would leave them: grouped near where they are used, some
leaning, one odd item. Nothing on the play area. Under 80k triangles together.
```

**A23. Weeds and small life**
```
Grass and small weeds only in wall corners, joints and under the skip. 4 plant models,
alpha-tested leaves, light passing through thin leaves, instanced, max 400 in total.
A few dry leaves and paper scraps against the walls, following the wind side.
```

**A24. Decals**
```
Projected details that break repetition: water leaks, rust runs, tyre marks, oil, old
paint numbers, cracks, bird droppings on the wall top. One 2048 atlas. Never two of the
same decal visible in one camera view. All text is invented, and correct if in Hindi.
```

**A25. Bake the lighting**
```
Put only non-moving objects in the bake. Make a second UV map with no overlaps and at
least 4 px of padding at 1024. In Cycles, bake INDIRECT diffuse light only, without
colour, because the sun is real-time and must not be counted twice. 512 samples or
more, denoised. Use 2 lightmaps of 2048. Save as half-float or a documented HDR
encoding. Check for seams, dark leaks at wall bottoms and blurry shadows under the
shed. My GPU has only 4 GB, so bake one group at a time and use CPU if memory runs out.
```

**A26. Compress and check every file**
```
Write one script, `npm run art`, using glTF Transform: remove unused data, join meshes
where safe, resize to the ART.md limits, Meshopt for geometry, KTX2 for textures (UASTC
for normal maps, ETC1S for colour and packed maps). Keep names, colliders and the second
UV map. Print a table: file, MB, triangles, materials, draw calls, texture memory. Fail
if first load is above 25 MB. Compare before and after screenshots and show me any
visible damage.
```

---

# Part 5: Rendering prompts, one system each

> **Replaced by `GRAPHICS.md`.** Do not use the prompts in this part.

Start each with:
```
Read PLAN.md section 8 and ART.md. Change only this system. Keep the camera fixed.
Take a before and after screenshot and report the frame time on my real GPU, not a
software renderer. If it costs over 2 ms or does not clearly look better, remove it.
```

**R1. Load the scene**
```
Load the models with KTX2 and Meshopt support. Mission 1 becomes playable first, extra
dressing loads after. Show real progress in MB. If a model fails, show its grey shape so
the game still works. Match every model to its physics object and draw the colliders in
a debug view so I can see any mismatch.
```

**R2. Sun and sky**
```
Sunset HDRI for sky and reflections, processed with PMREM. Remove the sun from its
lighting so it isn't counted twice. Real-time directional sun lined up with the sky's
sun, 2048 shadow map fitted tightly to the yard, soft edges, no floating or striped
shadows. Fit the shadow area to the play space, not the whole world.
```

**R3. Lightmaps**
```
Apply the baked indirect light on the second UV map. Tune it so shadow areas match the
Cycles reference render. Moving objects need matching light, so sample a small grid of
light probes or a simple sky and ground light. A crate in shade must not glow.
```

**R4. Colour and camera look**
```
Correct colour pipeline: colour textures as sRGB, all others linear, tone mapping applied
exactly once at the end. Compare AgX and ACES side by side and recommend one. Fix
exposure, no automatic changes. Warm highlights and slightly cool shadows. Very light
film grain. No chromatic aberration, no heavy vignette, no lens flare.
```

**R5. Contact shadows**
```
Add n8ao through the postprocessing library, half resolution on laptops, off on phones.
Small radius, about 0.4 m, only to ground objects and darken corners. If I can see it as
a dark outline, it is too strong.
```

**R6. Puddle reflections**
```
Real reflections in the main puddle using one planar reflection at half resolution, masked
by the wet map, with small distortion. Stronger at low viewing angles, as with real
water. Other wet areas use the sky reflection only. On phones use only the sky.
```

**R7. Car paint in motion**
```
Physical material with clearcoat. Update a 128 px reflection cube near the car at most
every fourth frame, and only while it moves. Wheels turn from real physics rotation.
Add slight suspension movement as a visual only. It must never affect the simulation.
```

**R8. Dust, sparks and debris**
```
Dust when something heavy lands, sized by impact force and tinted like the ground, no dust
from wet areas but small splashes instead. Sparks only when metal slides on concrete.
Soft edges where particles meet the floor. One shared pool, max 600, no new objects
created while playing. Use a seeded random generator so replays match.
```

**R9. Breaking glass and crates**
```
Swap the intact object for its broken pieces in one frame, keeping speed and spin. Pieces
are visual only unless a mission needs them, and they fade after 6 s. Decide "broken"
from the physics impact force inside sim/, so the tester and the picture always agree.
```

**R10. Camera**
```
Each mission has one framed view with launch and goal both visible. Drag to look around
within limits, scroll or pinch to zoom, double tap to reset. Follow fast objects gently
with no sudden movement. Never go through walls. Very small shake on big impacts, off
with reduced motion. Replay camera: low, close, slow motion, light depth of field.
```

**R11. Sound**
```
Impacts by material pair: metal, concrete, wood, rubber, glass, plastic. 4 variations
each, volume from impact force, pitch from size, with a short gap so it never machine
guns. Rolling and sliding loops follow speed. Quiet yard ambience: distant traffic, birds,
dripping water, wind that follows the wind slider. Thin air makes sound quieter, and
no air makes it silent. Start sound on the first tap. Mute button that is remembered.
CC0 sounds only.
```

**R12. Force arrows**
```
Optional arrows for gravity, drag, push from surfaces and velocity. One colour each with
a text label, not colour alone. Length follows size but stays readable at Moon and
Jupiter gravity. Off by default, remembered.
```

**R13. Quality levels**
```
Low, medium and high. Measure frame time for the first 3 seconds and pick one. Lower the
render resolution first, then reflections, then occlusion, then shadows. Never change
physics. Let the player choose by hand. Cap pixel ratio at 1.5 on laptops.
Prove all 12 missions give the same result on low and high.
```

**R14. The realism pass** (run 5 times, a fresh session each)
```
Take screenshots of missions 1, 4 and 8 from the game camera. Look at them as a strict
photographer who thinks they are fake. List the 5 biggest giveaways in order, with the
cause of each: scale, light direction, roughness, repeated texture, sharp edges, missing
contact shadow, too clean, colour. Fix only number 1. Show before and after, frame time
and load size. Stop.
```

---

# Part 6: Finishing prompts

**F1. Results and stars** (medium)
```
After a run: passed or failed, how close, stars, one cause-and-effect line, and "Why?"
which opens the short explanation and formula. Next mission is one tap. Retry is
always faster than reading.
```

**F2. Save progress** (medium)
```
Save stars, best settings and options in the browser with a version number. The game must
still work if storage is blocked or the data is damaged. Add a reset option.
```

**F3. Share links** (high)
```
Put mission id, game version and slider steps in the web address. Check everything that
comes in and ignore bad values. For live missions, compress the slider recording. If the
version is different, load the setup and say the result may differ. Test old, broken and
very long links.
```

**F4. Daily challenge** (high)
```
Pick today's challenge from tester-approved variations, using the UTC date so everyone
gets the same one. No server. Show tries and a streak. "Copy result" makes plain text
without giving away the answer. Test the next 365 days: all must be winnable.
```

**F5. Replay and clip** (high)
```
Replay the last run from recorded positions with the replay camera. Offer a 9:16 clip up to
10 s where the browser can record the canvas. Hide the button where it can't.
```

**F6. Accessibility and phones** (high)
```
Whole game by keyboard. Screen reader hears the goal, slider values and result. Respects
reduced motion. Never colour alone. Works at 360 px, in landscape, and on a mid-range
Android phone at 30 fps. Pause when the tab is hidden and continue without a jump.
```

**F7. Break it on purpose** (xhigh)
```
Act as a tester who wants this game to fail. Try: every slider at both limits together,
50 fast resets, slider changes on the first and last step, tab hidden mid-run, slow
device, lost graphics context, blocked storage, failed model download, broken links.
List each problem with steps to repeat it. Fix only after I read the list.
```

**F8. Contributor guide** (medium)
```
Write README and CONTRIBUTING in simple English: a clip on top, play link, how to run it,
how to add a mission in one file, how to read the tester's table, art rules and licence
rules. MIT licence for code. List asset licences separately. Then follow your own guide
from an empty folder and fix every step that is unclear.
```

**F9. Launch check** (high)
```
Go through PLAN.md line by line and make a table: item, done or not, proof. Proof means a
test result, screenshot or number, not your word. Check first load, frame rate, all
credits, no real brands, page title, preview image and icon. List anything missing.
Do not launch it yourself.
```

---

# When a result is not good enough

Do not write "make it more realistic". Say what is wrong.

| What you see | Write this |
|---|---|
| Looks like plastic | "Roughness is too even. Vary it from 0.3 to 0.8 using dirt and wear." |
| Looks like a toy | "Scale feels wrong. Check bevel size and texture density against a 1.7 m person." |
| Objects float | "Contact shadow is missing where it touches the ground. Check the origin, collider gap and occlusion." |
| Looks like a game | "Too clean and too even. Add wear only where it has a cause." |
| Flat light | "Fill light is too strong. Lower it and keep the sun direction clear." |
| Repeating pattern | "I can see the texture tile. Blend a second material with a large mask." |
| Car looks lumpy | "Show me the striped reflection view and fix the surface before adding detail." |

If the same problem remains after 3 tries, start a fresh session with one screenshot and one sentence. Long chats full of failed attempts give worse results.
