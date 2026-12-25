# G6 Choose the car base

**Chosen on 25 December 2026: B, the new body (`CAR_B_NEW`).** G7 continues with it and starts at the two bad places of the
striped test: the ridges of the bonnet, and behind the rear wheel below the tail lamp. `CAR_A_RALLY` stays in `car.blend` for
comparison only and is not used in the game.

Both cars are in `art/source/car.blend`: `CAR_A_RALLY` and `CAR_B_NEW`, with the wheels of G9. Both have the same orange
paint, glass, rubber and lamps. `lab.blend` was only read.

To see either car in the lab: `npm run render -- GAME CLOSE --car A` or `--car B`. `--stripes` shows the striped reflection.

## Five facts about real small cars

1. **Size:** a small three-door car is about 3.6 to 4.1 m long, 1.6 to 1.75 m wide and 1.35 to 1.45 m high.
2. **Material:** the panels are steel sheet of only 0.7 to 0.8 mm. They look thick because every edge is folded over.
   Bumpers are plastic, coloured all the way through.
3. **How it is made:** sheets are pressed between two steel moulds and spot welded into one shell. A press cannot make a
   sharp corner, so every crease is a small radius, and large panels are always slightly curved.
4. **How it is fixed:** doors, bonnet and tailgate hang on hinges with a gap of 3 to 5 mm all round, and close against
   rubber. Windscreens are glued in, with a black band that hides the glue.
5. **Where it wears:** stone chips on the bonnet edge and behind the front wheels, scuffs on bumper corners and sills,
   dirt in the gaps, dull plastic. The roof and the doors stay clean.

## Checks of the Rally Car file

| Asked | Found |
|---|---|
| Licence | CC0 1.0, on the page of the model, in its data and inside the file. No person is named as the author |
| True size | 4.050 m long, 1.798 m wide over the doors, 1.440 m high without the roof scoop |
| Wheels | tyre radius 0.315 m |
| Wheelbase | 2.500 m, exactly what physics needs |
| Face direction | the nose looks along +Z in the file, which is -Y in Blender. Turned to +X |
| Holes | 27 open loops of edges in the body, 15 edges with more than two faces. Doors, bonnet and boot are closed |
| Separate parts | doors, bonnet, boot, windows, mirrors, steering wheel, interior, exhaust and wheels |
| Mesh | 60,473 triangles, no quads. 2,485 of the 20,290 triangles of the body are thin slivers |

Taken off: lamp bank, roof scoop, roll cage, mud flaps, its own wheels and calipers. Painted over: stripes and mud. The
wide exhaust became a normal one. The high suspension is gone, because the body sits on the wheels of G9.

## How each fits physics

| | Needed | A: Rally Car | B: new body |
|---|---|---|---|
| Nose, used to score mission 2 | x = 0 | 0.0000 | 0.0000 |
| Length | 4.0 m | 4.0000 | 4.0000 |
| Width over the doors | at most 1.75 m | 1.733 m | 1.723 m |
| Width with mirrors | not set | 2.02 m | 1.96 m |
| Height | about 1.4 m | 1.397 m | 1.394 m |
| Wheelbase | 2.5 m | 2.500 m | 2.500 m |
| Wheel radius | 0.32 m | wheels of G9 | wheels of G9 |
| Room round the tyres | | 51 mm | 49 mm |
| Stretched | at most 4% on any axis | width -2.7%, height -3.0%, length -1.2% | nothing, it was built at this size |

The length of A is not changed evenly. The wheelbase was right already, so only the ends moved: the part in front of the front
arch is 7 cm shorter, which is about 17% there, and the tail is 2 cm longer. The arches were opened by 2 cm for the wheels of G9.
Read strictly, "at most 4%" holds for the whole car and not for its nose.

## How clean each mesh is

| | A: Rally Car | B: new body |
|---|---|---|
| Triangles without wheels (the wheels add 54,192) | 38,018 | 76,646 |
| Quads | 642 of 37,376 faces | 38,130 of 38,398 faces. Body, glass, lamps and trim are quads only |
| Thin slivers in the paint | 1,990 of 16,245 | 0 of 13,842 |
| Faces turned against their normals | 366 | 0 |
| Edges with more than two faces | 25 | 0 |
| Open edges | 1,101, partly holes | 10,238, on purpose: panels are single sheets with folded edges |
| Doubled faces, loose points, scale not applied | none | none |
| Materials | 14 | 17 |
| Textures | none of its own | none of its own |

Striped reflection (`g6_stripes_*.png`):
- **A:** long, clean stripes over the bonnet and the middle of the doors. They kink on both front wings, along the sides above
  the wheels and on the thick rear pillars, where the old stripes and mud cut the mesh into small triangles.
- **B:** clean on doors, roof and sides. They bend sharply at the two ridges of the bonnet and wave behind the rear wheel, below
  the tail lamp. That is the first work for G7.

## Three review rounds

**Round 1.** A: dark spikes stood out of the bonnet and door gaps, the mud edge was still visible in the paint, the black bumper
had a ragged orange edge. B: gaps were bright, the high plain side looked like a toy, the windows were nearly black.

**Round 2.** A: paint came through the frame of the windscreen, specks in the door gap and an orange sliver at the front arch,
the door handle was only a flat slot. B: no small parts, so the sides looked like a shell; the corner lamps are very orange; the
bumper is one large plain mass.

**Round 3.** A: frame and arch are clean, real door handles. B: side indicator, door lock, fuel flap, rear wiper, washers and aerial.
What still shows most is in the lists below.

## Problems of A

1. **The shape does not suit the request.** With the lamps and stripes gone it is a long, low coupe with a heavy roof and a
   thick blank rear pillar, almost like a hearse from behind. The reference shows a small hatchback.
2. **The surface is uneven.** The paint is made of thin triangles, not quads. Reflections wobble on wings and sides. A cleaner
   surface means building these panels new, and then little of the file is left.
3. **The front reminds of 1970s sports coupes**, with its low nose, black band and lamps in dark frames. I did not recognise
   a single model, but the nose should be changed if A is chosen.
4. **The rear window is a painted black panel.** You cannot look through it, so G8 would have to cut it open.
5. The door gap is wide and bright at the back, has a kink with a dark speck in front, and the mirrors stand on thin stalks.
6. The nose is squeezed by about 17% in front of the wheels to fit 4.0 m.
7. The licence is good, but no person is named and the site does not say how its models are made.

Good about A: half the triangles of B, doors, bonnet and boot are closed parts that could open, and it has an interior of its own.

## Problems of B

1. **It is the plainer car.** Smooth panels, one large black bumper and little detail inside. The interior is a placeholder.
2. **The bonnet and the rear corner fail the striped test** in the places named above. Not visible from GAME, a little in CLOSE.
3. **It uses twice the triangles of A.** The hall had 428,507 of its 450,000 before a body was added. With B that is 505,153,
   with A 466,525. Both are over the limit if everything is on screen, but B by more. G18 has to save about 55,000.
4. **It looks like many small cars of the 1990s.** That is wanted, and I did not recognise a single model in it, but that was only judged by eye.
   The slanted tail lamps of the first version were changed for this reason.
5. The headlamps are simple inside, and the orange corner lamps are the brightest thing on the car.
6. The gap of the fuel flap is so thin that it nearly disappears.
7. Texture coordinates are only a simple projection, so G7 has to unwrap it. The grey back of the panels is a trick of the Blender
   material that glTF does not have.

Both cars look a little coral instead of orange. That is the AgX view with the bright lamps, not the paint, and belongs to G16.

## Recommendation: B

B fits physics exactly without any stretching, is closest to the reference, and its surface is regular, so G7 can repair the two
bad places. The main fault of A is its surface and its shape, and both would mean building most panels again. Choose A only if
a low triangle count matters more than the look.

## Tests

typecheck: exit 0; unit and mission tester: Tests 435 passed (435); solve: exit 0, long-jump ok, on-the-line ok, over-the-wall
ok, 3 of 3 missions can be used; build: exit 0; e2e: 14 passed (29.5s).

**One slip:** the first unit run was red. "two runs give identical positions at every step for 10 seconds" ran out of its 5 seconds
(5.03 s), because the laptop had 77 °C after the renders. The result itself was not wrong. Alone it passed, and then the whole
suite passed. No test and no time limit was changed, and src was not touched.
