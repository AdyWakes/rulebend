# Rulebend: build plan

*Working title. Check that the name is free before you publish.*

**One line:** a realistic yard where you never control the objects. You only change the laws of physics, and each mission has to be solved that way.

**Who it's for:** people who enjoy a quick puzzle, and students who want to feel what gravity or friction really does.

**Definition of a good v1:** 12 missions, loads quickly in a browser, 60 fps on a GTX 1650 laptop, and a friend finishes mission 1 without any explanation.

---

## 1. Rules of the game

1. The player cannot move, push or steer any object.
2. The player sets sliders, then presses **Go**. The scene plays and either passes or fails.
3. **Reset** is instant (under 100 ms) and keeps the slider values. Fast retries are the whole feel of the game.
4. Each mission unlocks only the sliders it needs. Locked ones are visible but greyed out.
5. Slow motion, pause and camera are viewing tools. They never change the result.
6. From mission 11, some missions are **live**: sliders can move while the scene is playing.

**Stars**
- 3 stars: won on the first Go
- 2 stars: won within three Goes
- 1 star: won after that

The best result is saved in the browser. So are Goes without a win, or reloading the page would give a new first Go. Hints cost no star. Bonus goals earn no star.

**The player calculates, not guesses.** This is a rule for every mission, now and later:
- A data panel shows every value the calculation needs, with units, taken from the mission file. It never shows the answer.
- Marks in the scene show distances and heights, starting at the same zero as the data.
- An exact slider value can be typed as well as dragged.
- The Hint button gives the idea first, then the formula, never the final number.
- After a run the player sees the target, the actual result and the difference.
- The textbook formula, with the data shown and aimed at the middle of the target, must win. A test checks it. If it fails, fix the layout or the data shown, never the physics.

**After each win** show one short line of cause and effect, for example: "Half the gravity, about double the distance."

---

## 2. The sliders

| Slider | Range | Default | What it does in code |
|---|---|---|---|
| Gravity | 0 to 25 m/s² | 9.8 | World gravity strength |
| Gravity angle | -90° to 90° | 0° (down) | Rotates the gravity vector |
| Friction | 0 to 1.5 | 0.6 | Same value on every contact |
| Bounciness | 0 to 0.95 | 0.2 | Restitution on every contact |
| Air density | 0 to 3 kg/m³ | 1.2 | Custom drag force |
| Wind | -30 to 30 m/s | 0 | Moves the air that drag is measured against |

Bounciness stops at 0.95, because at 1.0 small errors can add energy and make things bounce forever.

Use fixed steps for every slider: gravity 0.1, angle 1, friction 0.01, bounciness 0.01, air 0.05, wind 0.5. Exact steps make share links and automatic testing possible.

---

## 3. Physics traps to design around

These are easy to get wrong, and three of them make the best missions.

**Trap 1: a car that rolls down a hill ignores gravity.**
Speed at the bottom gives v² = 2gh, and jump distance is v² sin(2θ) / g. The g cancels, so more or less gravity gives the *same* jump. Any mission where gravity should change the distance needs a **launcher with a fixed speed**.

**Trap 2: friction slows a rolling ball down a hill.**
Friction makes the ball spin, and spin takes energy. A hollow ball that slides (friction 0) instead of rolling has v² = 2gh instead of 1.2gh, so it jumps about 67% further from an upward lip to the same height. From a level lip the gain is only about 29%, so mission 7 needs the upward lip.

**Trap 3: gravity does not help grip on a slope.**
A car climbs only if friction is greater than tan(θ). Gravity cancels here too.

**Trap 4: sleeping objects ignore new settings.**
The engine puts still objects to sleep. Wake every body whenever a slider changes. We also turn sleeping off, see limit 4 in section 14.

**Trap 5: mass does nothing without air.**
Never design a mission where changing mass alone changes a fall in a vacuum.

---

## 4. The 12 missions

Numbers are starting values from the formulas. The mission tester (section 6) must confirm or adjust every one.

| # | Name | Goal | Sliders | Idea | Expected answer |
|---|---|---|---|---|---|
| 1 | Long Jump | Car launched at 16 m/s up a 20° ramp, 2 m high, must land on a platform 20 to 28 m away at the same height | Gravity | Less gravity, longer flight | about 5.4 to 7.3 m/s² (Earth gives about 14 m) |
| 2 | On the Line | Car slides in at 12 m/s with locked wheels and must stop 10 to 12 m away | Friction | Stopping distance | about 0.61 to 0.73 |
| 3 | Over the Wall | Ball dropped from 5 m must bounce above 3 m but below a lamp at 4 m | Bounciness | Energy kept per bounce | about 0.78 to 0.89 |
| 4 | Feather Race | A bowling ball and a beach ball dropped from 5 m must land within 0.1 s of each other | Air density, Gravity | Air is what separates them | air below about 0.38; gravity alone fails |
| 5 | Up and Over | Wind must roll a beach ball up a 35° sheet and leave it resting on the roof | Wind, Air density | Drag as a push. Sideways wind cannot lift a ball straight up, so it needs the slope | wind above about 4.3 m/s, but not so strong that it blows off |
| 6 | Hold On | In a fixed 28 m/s gust, the 60 kg crate must stay and the 45 kg crate must slide away | Friction, Gravity, Air density | Grip against push | friction 0.84 to 1.11, or gravity 13.8 to 18.2, or air 0.65 to 0.85 |
| 7 | The Hill Lie | A hollow ball rolling off a hill must jump further | Gravity, Friction | Trap 1 and Trap 2 | friction below about 0.09 on a 30° hill; gravity does nothing |
| 8 | Steep Climb | A car with a weak, steady motor must climb a 50° ramp with a curved entry | Gravity, Friction | Trap 3 | friction above 1.19 |
| 9 | Swing Time | A 4 m wrecking ball must pass a gate at its starting side that is open only 5.3 to 6 s after release (one full swing from 15°) | Gravity | Pendulum timing | about 4.5 to 5.6 m/s² |
| 10 | Sideways | Roll a ball through a small maze box | Gravity angle | Which way is down | a sequence, so this one is live |
| 11 | Jump and Stop | Clear the gap and then stop before the edge | Gravity, Friction | Two ideas together | combination |
| 12 | Break Everything | Clear the yard into the skip | All, live | Final exam | open |

**Built and measured**

What `npm run solve` found, where the built mission differs from the numbers above. `tests/unit/missions.test.ts` holds every range in place.

| # | Winning range | Bonus | Why it differs |
|---|---|---|---|
| 1 | gravity 5.6 to 7.4 | 6.7 to 7.4 | The front corner of the car touches first. It reaches about 65 cm further than the formula, which treats the car as a point. |
| 2 | friction 0.62 to 0.73 | 0.66 to 0.68 | It does not. |
| 3 | bounciness 0.80 to 0.87 | 0.81 to 0.83 | The bottom of the ball has to peak between 3 and 3.7 m, because the ball is 30 cm across. The plate leans by 6°, which turns a little of the speed sideways. |

What the formula in the hint gives, aimed at the middle of the target:

| # | Formula | Answer | Result |
|---|---|---|---|
| 1 | g = v₀² · sin(2θ) ÷ (d + 2 · h · sin(2θ)) | 6.19, so 6.2 | wins, 63 cm from the middle |
| 2 | μ = v² ÷ (2 · g · d) | 0.668, so 0.67 | wins, 4 cm from the middle |
| 3 | e = √(h₂ ÷ h₁) | 0.819, so 0.82 | wins, 14 cm from the middle |

- Mission 1: the glass stands 12.5 m past the zone, not 3 m. The car lands at about 14 m/s and needs 14 m or more to brake, so a closer pane would break on every win. The platform begins 12 m after the ramp, so the default run lands on it and is really about 6 m short. Its wheels lock on landing, and a buffer stops it at the end.
- Mission 1: after a short jump the car skids on into the painted zone, which looks like a win. So a cross marks where it touched down.
- Mission 3: the bonus is for landing in the bucket. At such a high bounciness a ball bounces back to half its height, so the bucket is 1.8 m deep. A shallower one lets it out again.
- Mission 3: the wall and the lamp are `hazards`: touching one fails the run and turns it red. Every losing setting touches one of them. That matters, because after a touch the ball can still fall into the bucket, which would look like a win. When the lamp stops a ball inside the target, the result says "too high, stopped on the way" and not how far it is from the middle.
- Mission 3: the plate used to lean by 10°. That cost so much height that the formula gave 0.80 while the winning range began at 0.81. So the plate now leans by 6°, and the wall, the lamp and the bucket moved closer. Heights now start at the plate, where the ball bounces. The pass condition is still a gap from 3 to 4 m.

**Mission rules**
- The player can calculate the answer, see section 1. Every mission has `data`, `target`, `note`, `hint` and `look.rulers`, and its formula in `tests/unit/missions.test.ts`. The test fails for a mission without one. A mission with no single formula, such as a live one, needs a decision before it is built.
- The default settings must fail.
- The winning range should cover roughly 4% to 25% of the slider. Smaller is annoying, larger is luck.
- The goal must be readable from the scene in 3 seconds: a painted line, a flag, a glowing zone.
- A failed run must show *how close* you were ("4.2 m short").
- A miss must never look like a win. If the object can end up in the goal after it has failed, mark the place that was judged (`look.marks`), or make what it touched a hazard.
- Ramps and platforms for the car are at least 3 m wide. All other objects stay at least 25 cm from the sides of its path, because its wheels reach further out than the picture shows.
- No loose cylinders, such as drums. They roll away by themselves, see limit 5 in section 14.
- Curved ramps and hills are one smooth collider (object type `track`), never boxes joined together. See limit 6.
- The whole ground on the car's route is one object. Where another one has to follow, make it 1 cm lower. A flush joint throws the car into the air, see limit 6.
- Mission 7's landing zone must allow for the measured landing scatter: from 1.5% short to 2.6% long of the formula, measured from the end of the lip. See limit 8.

---

## 5. Tech stack

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript, strict | Fewer silent bugs with AI-written code |
| Build | Vite | Simple and fast |
| 3D | Three.js 0.187.0 (not 0.188 yet, see PROMPTS.md) | Large community, works everywhere |
| Physics | Rapier 3D, package `@dimforge/rapier3d-deterministic-compat` 0.21.0 | Fast, and its docs say the same version, setup and step count give the same result on every device |
| UI | Plain HTML and CSS over the canvas | Sharp text, accessible sliders, no framework |
| Tests | Vitest and Playwright | Physics tests without graphics, plus one full run-through |
| Hosting | GitHub Pages | Free, no backend |

Pin the exact Rapier version. An update can change results and break missions and old share links.

**Folder layout**
```
src/
  sim/         physics only, must not import three or touch the page
    world.ts       builds a world from a mission
    forces.ts      drag and wind
    params.ts      slider definitions, steps, limits
    car.ts         the car: body, wheels, hinges and motor
    step.ts        the length of one step
    checks.ts      the pass checks and their "how close" sentences
    runner.ts      fixed-step loop, pass or fail, recording
    mission.ts     what a mission file has to export
    target.ts      target, result and difference, taken from the pass check
  missions/    one data file per mission
  missionOrder.ts   in which order they are played
  game.ts      connects the page, the runner and the picture
  progress.ts  stars, and the best result saved in the browser
  render/      scene, lighting, materials, effects, camera
    scene.ts       the picture of a mission: objects, paint, marks, flashes
    car.ts         the car as the player sees it, with round wheels
    path.ts        the line that shows the way of this run and the last one
    ruler.ts       distance and height marks with numbers
    framing.ts     fits start and goal into the free part of the screen
  ui/          sliders with a box to type in, data panel, mission select
  share/       turns settings into a link and back
tools/
  solve.ts          mission tester: the command and its table
  missionTester.ts  which settings to try, and what the results mean
  missionWorker.ts  one thread that plays them
  draw.ts           draws one run from the side
tests/
  missions/    small missions that test the tester, not part of the game
CREDITS.md     source and licence of every asset
```

**The key rule:** `sim/` never knows graphics exist. That lets the tester run thousands of attempts without drawing anything, and lets you replace all the art without breaking a mission.

**Simulation loop**
- Fixed step of 1/240 s. Never tie physics to frame rate.
- Slow motion changes how many steps run per frame, never the size of a step.
- Drag force on each object: `F = 0.5 * airDensity * dragCoefficient * area * |v| * v`, where `v` is the wind velocity minus the object's velocity.
- Reset rebuilds the world from the mission data in the same order every time.
- Do not use `Math.sin` or `Math.cos` to create starting values at runtime. Rapier's docs warn they can differ between devices. Store the finished numbers in the mission file.
- Record object positions each step for replays. Do not re-simulate to replay.

**The car**
- Four real wheel colliders on hinge joints with a simple box body, so friction and bounciness affect it naturally.
- The wheels collide as balls, because cylinders roll away by themselves. Limit 5 in section 14 has the comparison. The picture still shows normal wheels.
- A ball reaches 23 cm past the side of the body. The mission rules in section 4 say how much room the car needs.
- 1000 kg in total: 920 kg body, four wheels of 20 kg. The motor pushes steadily up to 20 m/s.
- Do not use a raycast vehicle controller. Its suspension behaves oddly at zero gravity and ignores the bounciness slider.
- Launch it by setting its speed on the first step.
- `lockWheelsOnTouching: "platform"` locks the wheels in the step in which the car first touches that object. For mission 11.

**Mission file shape**
```ts
export default {
  id: "long-jump",
  title: "Long Jump",
  goal: "Land the car on the far platform",
  objects: [ /* type, position, rotation, size, mass, material */ ],
  windChanges: [{ at: 0, wind: 28 }, { at: 4, wind: 0 }], // optional: a gust of 4 s that no slider changes
  sliders: { gravity: { unlocked: true } },
  zones: { platform: { x: [20, 28] } },
  pass: { type: "restsInZone", object: "car", zone: "platform", seconds: 1 }, // or a list: all must pass
  hazards: [{ object: "car", touching: "wall", sentence: "Touched the wall" }], // optional: a touch fails the run
  timeLimit: 15,
  sliderTarget: 1,
  bonus: { type: "staysStill", object: "glass", within: 0.05, goal: "Stop before the glass" }, // any pass check, earns no star
  why: "Half the gravity, about double the distance.",
  data: [{ symbol: "v₀", label: "Speed before the ramp", value: SPEED, unit: "m/s" }], // the constants that build the objects
  target: { symbol: "d", label: "Landing distance", result: "Landed at", check: "firstTouchInZone", axis: "x", none: "did not land" }, // limits come from the check
  note: "Distances go from the end of the ramp to the first touch.",
  hint: { idea: "Less gravity means a longer flight.", formula: ["d = v² · sin(2θ) ÷ g"] }, // never the answer
  look: { // only the picture, never the physics
    view: { x: [-13, 44], y: [0, 7] }, // what has to fit on every screen
    paint: [{ as: "goal", x: [20, 28], y: 2, z: [-2, 2] }],
    rulers: [{ axis: "x", from: 0, to: 32, every: 4, minor: 1, at: [2, 2.03] }],
    marks: "landing"
  }
}
```
`src/sim/mission.ts` describes everything in `look`. `src/sim/checks.ts` describes every pass check. `src/sim/runner.ts` ends a run early when everything lies still, no wind change is still to come and every timed gate has closed. A pendulum at the top of its swing or a ball at the top of its flight does not count as lying still, however slow it is. It fails when an object that the goal needs leaves the yard. Other objects may leave.

---

## 6. The mission tester (build this before any graphics)

`npm run solve` tries slider settings on every mission without graphics and prints:
- whether the default settings fail (they must)
- the winning range for each slider, and its percentage of the slider
- any solution using fewer sliders than intended
- whether the same settings give the same result twice

For missions with 3 or more sliders, sample a few thousand random settings instead of trying every combination. For live missions, store one known winning recording and replay it.

**How it works**
- `npm run draw -- src/missions/long-jump.ts gravity=6.8 pictures/win.png` draws one run from the side, with its path and goal zone.
- `npm run solve` tests everything in `src/missions`. Name files or folders to test others: `npm run solve -- src/missions/long-jump.ts`. `npm run solve -- tests/missions` shows every kind of result.
- One slider: every step, never a sample. A gap in the winning range gives two ranges. A car mission shaped like mission 11 won from 4.5 to 7.2 and from 7.4 to 7.5.
- Two sliders: every pair, if no slider wins alone. The tester then also draws a chart of the pairs. If a slider does win alone, no pair can change the verdict, so 3000 random ones show how easily luck wins.
- Three or more: 3000 random settings. They can miss a narrow solution, and the tester says so.
- The same settings are played a second time by another thread, and every digit of the run has to match. This is done for every single-slider setting and for every 20th of the others.
- Errors: it wins by default, it cannot be won, it gives different results. Warnings: outside 4% to 25%, a solution with fewer sliders than the target, a target that nobody can reach.
- With two sliders, "% of slider" is the average of the two: 1% of all pairs counts as 10% of each slider.
- Live missions are not supported yet, because the runner cannot move sliders during a run. Mission 10 needs both.
- Time on the laptop: 2 to 3 seconds for a crate with one slider, and about 100 seconds for a car with two sliders where one wins alone. Trying every pair with a car, as for mission 11, will take about 17 minutes. The checks on GitHub stop after 15 minutes, so that needs a decision before mission 11.

Run this automatically on every push. This is what lets strangers add missions safely, and what makes the daily challenge possible.

---

## 7. Physics accuracy tests

Compare the engine with the exact formula. Pass means within 2%.

| Test | Formula |
|---|---|
| Free fall | t = √(2h/g) |
| Projectile | R = v² sin(2θ)/g |
| Sliding stop | d = v² / (2 μ g) |
| Bounce height | h₂ = e² h₁ |
| Small pendulum | T = 2π √(L/g) |
| Terminal speed | v = √(2mg / (ρ C A)) |
| Rolling hollow ball | v² = 1.2 g h |

If one fails, fix the step size or setup. Do not loosen the test.

`tests/unit/accuracy.test.ts` runs every line 16 times from slightly different starts and prints the worst one, so no line can pass by lucky timing. Limits 7 and 8 in section 14 say where 2% cannot be reached.

---

## 8. Making it look real

**Setting:** one long walled workshop yard, about 60 x 24 m, low sun, just after rain. Everything is close to the camera, so all the detail goes where people look.

**In order of impact**
1. **Light:** an outdoor HDRI from Poly Haven plus one sharp low sun with soft shadows.
2. **Ground:** wet concrete with puddles. Vary the roughness so some areas are shiny.
3. **Contact:** ambient occlusion and baked lightmaps for everything that doesn't move, so objects sit on the ground.
4. **Materials:** scratches, dust and chipped edges. Nothing perfectly clean or perfectly sharp.
5. **Camera:** filmic tone mapping, slight depth of field on replays only, light grain.
6. **Reaction:** dust on landing, sparks when metal scrapes, impact sounds that depend on speed and material.

**Limits**

| | Laptop | Phone |
|---|---|---|
| Target | 60 fps at 1080p on a GTX 1650 | 30 fps |
| First load | under 25 MB | under 12 MB |
| Triangles on screen | under 600k on Medium and High, under 450k on Low | under 150k |
| Draw calls | under 300 | under 120 |
| Shadows | 2048 | 1024 |

Compress models with Meshopt and textures with KTX2.

**Skip in v1:** realistic water, bending metal, real-time glass shattering (swap in pre-broken pieces), and people.

**Assets:** use CC0 or clearly licensed files only, and list each one in `CREDITS.md`. The car must be a made-up design with no real badges.

---

## 9. Screen design

- The scene fills the screen. Sliders sit in one strip at the bottom on phones, on the right on laptops.
- Goal text at the top, one sentence.
- One big **Go** button that turns into **Reset**. Space bar does the same.
- Each slider shows its value plus a familiar marker: Moon, Mars, Earth, Jupiter for gravity; ice, wood, rubber for friction.
- Optional force arrows (off by default).
- Sliders work with keyboard and touch. Respect the reduced motion setting.
- The first mission starts immediately. No menu, no login, no tutorial text.

---

## 10. Sharing and daily challenge

- **Share link:** mission id, game version and slider values in the web address. Opening it loads the setup, ready to press Go.
- **Daily challenge:** the date picks from a list of missions the tester has already approved. No server needed.
- **Result to copy:** plain text with the mission name, stars and number of tries.
- **Replay:** slow-motion camera on the last run. Record it as a clip where the browser allows it.

---

## 11. Build order

Do one stage per session and commit after each. Do not start a stage until the previous "Done when" is true.

| Stage | Build | Done when |
|---|---|---|
| 0 | Project setup, `CLAUDE.md`, checks on push | Empty page deploys to GitHub Pages |
| 1 | `sim/` with sliders, drag and accuracy tests | All 7 physics tests pass |
| 2 | Mission format, mission tester, missions 1 to 3 | Tester reports correct winning ranges |
| 3 | Grey box version: plain shapes, sliders, Go, Reset | **5 friends play missions 1 to 3** |
| 4 | Missions 4 to 9 | Every one passes the tester |
| 5 | Realistic yard, lighting, car, sound | A screenshot makes someone ask if it's real, at 60 fps |
| 6 | Share links, reset of saved progress (stars, results and saving are done) | A link opens the same setup on a phone |
| 7 | Missions 10 to 12, live sliders, daily challenge | Full run-through test passes |
| 8 | README, contributor guide, launch clip | A stranger adds a mission using only the guide |

**Stage 3 is the real decision.** Watch friends play the ugly version and stay quiet. If they retry on their own after failing, continue. If they stop after one mission, fix the missions. Better graphics will not save it.

---

## 12. Prompts for your code session

The detailed prompts, one per object, system and mission, are in `PROMPTS.md`.

**Save this as `CLAUDE.md` first**
```
Rulebend: a browser puzzle game where the player only changes physics settings.
Read PLAN.md, and ART.md for any visual work, before starting. Work on one stage at a time.

- src/sim must never import three or use the DOM.
- Fixed physics step of 1/240 s. Slow motion never changes step size.
- Keep the Rapier version pinned. Look up its current docs before using an API.
- Every mission must pass `npm run solve`. Never widen a pass condition to
  make a mission pass without telling me.
- Never loosen a physics test to make it pass.
- Only CC0 or clearly licensed assets, each listed in CREDITS.md.
- No real car brands, and no copied characters or levels from other games.
- Before saying a stage is done, run all tests and check the
  "Done when" line in PLAN.md. Show me the output.
```

**Start each stage with**
```
Read PLAN.md and CLAUDE.md. Do Stage N only.
First list the files you will create or change and any risk you see.
Then build it, run the tests, and show me that the "Done when" line is true.
Stop there and commit.
```

**For Stage 5, add**
```
Take a screenshot after each lighting or material change and look at it.
Name the single thing that looks most fake, fix it, and repeat 5 times.
Report the frame rate and load size at the end.
```

**When something is wrong**
```
Expected: ...
Got: ...
Find the cause and explain it to me before changing any code.
```

---

## 13. Biggest risks

| Risk | What to do |
|---|---|
| Fun for 5 minutes, then boring | Test at Stage 3, before spending time on art |
| Missions solved by accident | The tester checks the winning range |
| Beautiful but slow | Check frame rate in every Stage 5 session |
| Too many sliders at once | One new slider at a time through mission 5 |
| Never finished | Missions 1 to 6 with sharing is a complete launch if you run out of energy |

---

## 14. Known engine limits

Found in Rapier 0.21.0 while building `src/sim`. Every number is measured with our step of 1/240 s. Check them again before changing the Rapier version or the step.

**Limit 1: parked objects ignore new friction and bounciness.**
A contact that is not moving keeps its old values, even after the object is woken ([Rapier issue 1091](https://github.com/dimforge/rapier/issues/1091)). `world.ts` gets around this by switching every collider off and on when a slider changes. Keep that step.

**Limit 2: two fast objects can pass through each other.**
Continuous collision detection between two moving objects only works when just one of them has it on. Mark only the quick object as `fast` in the mission file. Fixed objects always stop everything.

**Limit 3: nothing can spin faster than about 188 rad/s. Not solved.**
Rapier allows about 45° of turn per step, and no JavaScript setting changes that. A ball that rolls faster than its limit gets braked by friction: a bowling ball rolling at 26 m/s dropped to 20.1 m/s in 5 seconds. Keep speed divided by radius below 188:

| Object | Radius | Fastest clean roll |
|---|---|---|
| Bowling ball | 0.108 m | about 20 m/s |
| Beach ball, hollow steel ball | 0.25 m | about 46 m/s |
| Car wheel | 0.32 m | about 59 m/s |

If a rolling object is slower than the formula says, check this first. Use a bigger radius or a lower speed, and never loosen the test.

**Limit 4: slow objects freeze, so sleeping is turned off.**
Rapier puts anything slower than about 0.1 m/s to sleep after half a second, even if it is still speeding up. A ball dropped at gravity 0.1 or 0.2 stopped in mid-air after 1 to 3 cm. `world.ts` now calls `setCanSleep(false)` on every moving object. Do the same for any body created elsewhere, such as the car. Measured with sleeping off:
- Once settled, crates and drums still creep a little. On flat ground nothing moved more than 0.9 mm in a minute, and the worst was the top of a stack of four crates. On a 20° slope a crate crept 0.2 mm and a standing drum about 2 mm. Balls did not move. So let `staysStill` checks ignore a few millimetres.
- 40 objects take about 0.2 ms per step on the laptop. 60 fps needs four steps per frame, so 0.8 to 0.9 ms of the 16.7 ms available.

**Limit 5: a cylinder on its side rolls away by itself. Avoided, not fixed.**
Missions must not use loose cylinders, and the car's wheels collide as balls. So it needs no general fix.
On flat ground with no wind, a parked drum speeds itself up to about 1.3 m/s and rolls 52 to 58 m in a minute. A rough test car on four cylinder wheels rolled 64 m. The shorter step made this worse: with 1/120 s the drum reached half that speed. This happens with sleeping on as well. Balls and boxes are fine. A standing drum is too, but one placed exactly on the floor and exactly above its centre can hop 54 mm in the first second. Starting it 0.1 mm higher prevents that. The likely cause is that Rapier reuses old contact points until a shape has turned 1°, so the ground pushes slightly behind the centre.
Rounding the edges does not help. Prompt C6 compared wheel shapes on a simple test car, the same in everything but the shape. Each number is the worst of 16 runs:

| Wheel shape | Drift, parked for 60 s | Off a straight line after 30 m, at 5 and 16 m/s | Stopping distance with locked wheels, against v² / (2 μ g) |
|---|---|---|---|
| Ball | 0.1 mm | 2 mm, 1 mm | within 0.1% |
| Cylinder | 84 m | 16 cm, 30 cm | up to 33% off |
| Cylinder, edges rounded by 1 cm | 116 m | 15 cm, 43 cm | within 1.0% |
| Rounded by 3 cm | 100 m | 14 cm, 100 cm | within 1.6% |
| Rounded by 6 cm | 104 m | 9 cm, 57 cm | up to 3.5% off |
| Rounded by 8.9 cm | 103 m | 11 cm, 90 cm | up to 6.3% off |

**Limit 6: balls catch on the joints between boxes, so build curves as one `track`.**
A hollow ball on a hill made of boxes lost 8 to 74% of its jump, at random, because it hit the hidden edge of the next box. Every curved ramp or hill must be one smooth collider, never joined boxes: use the object type `track`, for example for the hill in mission 7 and the curved entry in mission 8. It is one smooth surface, with Rapier's fix for inner edges switched on. Turn the curve by at most about 0.25° per point.
The car catches on joints too, even on flat ground. Its wheels crossed the joint between two floors of exactly the same height, 16 runs each:

| Second floor | 5 m/s | 16 m/s |
|---|---|---|
| Same height, car rolling | thrown up 2 cm | thrown up 35 to 47 cm |
| Same height, wheels locked | up to 4 cm | 19 to 124 cm |
| 1 cm lower, rolling or locked | 0 | 0 |
| No joint, one box or one `track` | 0 | 0 |

`world.ts` also sets `maxCcdSubsteps` to 2. With Rapier's default of 1, a ball that moves more than a quarter of its radius per step (15 m/s for a 0.25 m ball, 6 m/s for a 0.1 m ball) is held back in the curve. A 0.1 m ball lost up to 44% of its energy. Keep that line.

**Limit 7: a bounce can start a few centimetres too low. Not solved.**
The ball sinks into the floor for part of a step before it bounces, by up to 4.5 cm in the worst case measured. The speed after the bounce is right, but the height is short by up to that much. After a high bounce this is little, after a low one it is a lot. Worst error for a 0.15 m ball:

| Bounciness | 5 m drop, Earth | 2 m drop, Earth | 5 m drop, gravity 25 |
|---|---|---|---|
| 0.8 | 0.6% | 1.3% | 0.8% |
| 0.7 | 0.7% | 1.3% | 1.3% |
| 0.5 | 1.5% | 1.4% | 3.1% |
| 0.2 | 11% | 8.6% | 22% |

Mission 3 uses 0.78 to 0.89 and is fine. Do not design a mission around the exact height of a weak bounce.

**Limit 8: a jump can start one step late. Not solved.**
The end of a ramp holds an object until the next step, up to 1/240 s too long. Measured from the end of the lip, a jump shaped like mission 7 (20° lip) lands between 1.5% short and 2.6% long. Measured from the point where the ball really takes off, it is within 2% at every gravity: up to 1.9% short from a 20° lip and 1.0% from the 40° lip in the accuracy test. With the same start, the longest and shortest jump between gravity 0.1 and 25 differ by up to 2.5%. Give every landing zone more room than this, above all the one in mission 7.

**Limit 9: a flat hit between wide faces can bounce back too fast. Not solved.**
Rapier works out bounciness one contact point after the other, so a face that hits flat with all its corners comes back at the wrong speed, with spin ([Rapier issue 1089](https://github.com/dimforge/rapier/issues/1089), open). At bounciness 0.95 a box of 4 x 1.2 x 1.7 m hit a wall and came back 16 to 22% faster than it arrived, instead of 5% slower. The car gained up to 25% energy in such a hit. Balls are right, and the car landing on its wheels stays within about 2%. No setting changes it. It never builds up: the car lost energy overall in every 20 second crash test, also at zero gravity. Do not design a mission around how far a crate or the car's body bounces back.

**Limit 10: a rolling ball never quite stops. Not solved.**
Rapier has no rolling friction, so only air slows a ball down, and slow air hardly pushes. The beach ball, started at 3 m/s on flat ground in normal air, still rolls at 8 cm/s after a minute. `restsInZone` asks for less than 1 cm/s, and that nothing is still speeding it up, so a ball on a flat surface does not pass it. Mission 5 needs a place where the ball gets stuck. On a flat 4 m roof with a lip it never came to rest in 60 seconds. With a gap of 30 cm across the middle of the roof it did every time, after 3 to 10 seconds, whether it arrived at 0.5 or 5 m/s. Boxes and the car with locked wheels stop properly.

Limits 3, 7 and 8 all come from the length of the step. We went from 1/120 s to 1/240 s because of them. It doubled the fastest roll and cut most bounce and jump errors, for twice the physics work per second. It made limits 4 (creep) and 5 (rolling drums) worse.

**Direction rule: gravity angle is positive towards +x.**
0° is straight down, 90° pulls along +x and -90° along -x.
