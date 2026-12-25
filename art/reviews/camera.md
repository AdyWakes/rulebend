# GAME camera of mission 2, and the patches on the floor

Done on 25 December 2026. Changed: the GAME camera in the browser and in `lab.blend`, and what the floor mirrors of the lamps.
Physics, missions and tests were not touched. Pictures: `camera_game.png`, `camera_game_4x3.png`, `camera_game_9x16.png`,
`camera_close.png` and `camera_floor_before_after.png` (colours and contrast made much stronger; above before, below now).

## Camera

| | Before | Now |
|---|---|---|
| Place | x 5.6, 13.4 m from the lane centre, 3.5 m high, tilted | x 8.2, 12.5 m, 3.1 m high, level |
| Car, 16:9 (browser) | 18.2% of the width | **24.1%** |
| Car, 4:3 (browser) | 16.7% | **22.5%** |
| Rounded car in Blender, bumper to bumper, 16:9 and 4:3 | 17% and not measured | 22% and 21% |
| Roof, 16:9 and 4:3 | 18% and 30% of the picture | 13% and 25% |
| Floor in front of the marks | 22% and 28% | 17% and 27% |

**Why it could not simply go closer:** with all marks to 14 m beside the controls, a car of 22% needs such a wide lens that more roof and
floor show, not less. So the end of the ruler may now lie under the controls, where the floor was empty. The car, the zone, the screen and a car that
stops in the zone stay beside them.

- An open hint makes the controls longer. In low windows the picture then moves up or down a little, but it does not get smaller. On a phone held sideways it does.
- After Go the camera does not react to the controls.
- **Upright phone:** as before. The car has 40% there, and everything is visible.
- **Phone held sideways:** 17% instead of 14%. The controls take 40% of that window, so 22% does not fit.
- **Windows below about 1366 px wide:** 19 to 21.5%, for the same reason.

Tried in 14 window shapes from 360 x 640 to 1920 x 1080: before Go everything is visible in all of them, also with the hint open.

## Patches on the floor

Tested by switching one thing off at a time.

| Test | Red patches | Pale blobs |
|---|---|---|
| Car not mirrored | **gone** | stay |
| Invisible lamp lights not mirrored | stay | **gone** |
| Visible lamp covers not mirrored | stay | stay |
| Same roughness everywhere | weaker | gone |
| 512 samples, no denoiser | stay | stay |

- **The red patches are a real reflection** of the orange car, about 6 of 255 steps strong. The uneven polish breaks it up. Left as it is.
- **The pale blobs were not real.** Each lamp has a cover that can be seen and two lights that cannot. The floor mirrored the invisible ones,
  mostly on the polished path beside the lane. Now the floor has its own copy of each light, equally bright but without a mirror image.
  Walls, props and car keep the old lights, so the highlights on the paint are the same (compare `g7_round3_close.png`).
- The browser floor had neither. It is one plain colour until G19.

## Doubts

- The lab has 232 more light objects (464 for the lamps). G17 bakes them, so the browser never sees them, but renders may take longer.
- After a win with the formula still open, in windows 720 to 900 px high, the longer controls cover the marks beyond 12 m and a corner of the zone.
  The car stays visible.

## Tests

On this laptop: typecheck exit 0; unit 435 passed (435); solve exit 0, long-jump ok, on-the-line ok, over-the-wall ok, 3 of 3
missions can be used; build exit 0; e2e 14 passed (21.2s). No test was changed.
