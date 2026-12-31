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

BAKED LIGHT (G17)
- The light of the hall is baked: art/lightmaps/<mission>/floor.exr, walls.exr, props.exr. Rebuild them with `npm run bake`.
- The maps hold ALL diffuse light of the hall, direct and indirect, without the colour of the surfaces. So nothing may add it again:
  real-time lights only make the shadow and the highlights of the car. No ambient light, hemisphere light or environment light on
  the diffuse part of a surface that has a map.
- Scale factor: the numbers in the files are used as they are (scale 1), with lightMapIntensity = 3.14159 (pi). Cycles stores
  light divided by pi, and Three.js divides by pi itself. A wrong factor makes the hall 3 times too dark.
- The second UV map is called "light". In Three.js it is uv1, so texture.channel = 1. Copies of one mesh share it, and each
  object adds its own `light_offset`.
- Export the hall from lab_bake.blend. lab.blend does not have the second UV map.
- A change in shape, place or light needs a new bake. A new colour needs one only if the surface is large, because it colours its surroundings.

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

WEB FILES (G18)
- `npm run art` makes everything in public/models from lab_bake.blend and car.blend, checks it, and stops above the budget.
  Never edit these files by hand. They are normal Git files, not LFS, because GitHub Pages does not serve LFS files.
- lab_core, car and launcher load first, then lab_props. Textures of two or more files are in shared/. lab.json lists sizes,
  the light scale, the floor formula and the glass values.
- Light maps: 16-bit float OpenEXR (DWAB), scale 1, lightMapIntensity = pi. uv1 counts from the top. Copies add _LIGHT_OFFSET.
- Names, wheel origins and the sled are fixed: the game finds parts by name.
- Lamp covers shine with a strength above 1 (KHR_materials_emissive_strength). Do not clamp it.

THE LAB IN THE GAME (G19)
- src/render/lab holds everything. Only mission 2 has it. ?lab=1 forces it, ?lab=0 forces the grey view. Without a
  graphics card, with "save data" switched on, or after a lost file the grey view comes by itself.
- Hall surfaces get diffuse light only from the light maps. Do not add lamps for them. Reflections come from simple boxes
  with the real lamps (surroundings.ts). G22 replaces them, G20 the car light (CAR_LIGHT, by eye).
- Film: white balance 5050 K, tint 4, as in lab.blend, then AgX, exposure 1 (film.ts). Only for the lab.
- Car, wheels and sled are drawn from both sides, because a few parts in car.blend are inside out.
- The physics is right, the model follows. Key P shows what collides and prints the differences. The limit is 1 cm, and
  tests/unit/lab.test.ts checks it in the files.
- Props come in only when nothing moves. Until then LIGHT_BEHIND_PROPS lights the black places behind them.
- The weak graphics chip of the laptop has little time left on battery. So: never more pixels than MOST_PIXELS allows,
  at most every second picture of a 120 Hz screen (SHORTEST_FRAME), no relief on the floor, and 8 samples only for its joints.
- `npm run measure` measures on the fast graphics card, `npm run measure saving` on the one that Chrome takes by itself. Do both
  on battery before a push that adds something to the picture. It opens a Chrome window for some seconds.

PICTURE LEVELS
- Low, Medium and High (src/quality.ts). Low is the hall of G19 and never gets anything new. New effects are only for Medium and High.
- The game draws 45 pictures per level behind the loading bar, from High down, and takes the first level that is fast enough.
  Late pictures in a run lower the level by one, but only on Reset, never during a run.
- The player can choose, and that is saved in this browser. A level chosen by hand is never changed by the game.
- Light of the car on Medium and High (G20): soft light from 12 x 4 x 2 places along the lane (carLight.ts, the places of lightmaps.json),
  measured once while loading in a plain copy of the hall (plain.ts). The lamps are those of g16_light.py (lamps.ts).
- The car's shadow is worked out once from all 70 real lamps, for 6 places of the car, and takes away baked light and reflections. So no
  light may be added for a shadow. Low keeps the painted shadow and CAR_LIGHT.
- What only Medium and High have is behind #ifdef RICH in the programs, see setRich. Low must stay the same picture as in G19.
- Mirror image in the floor on Medium and High (G21, mirror.ts): the plain hall upside down, a quarter (Medium) or half (High) as wide and high
  as the picture. inFloor() spreads it by roughness and height. No roof, wires or small things in it. The marks have to stay readable, so never sharper.
- What the car, glass and metal of the hall mirror on Medium and High (G22, hallAround in surroundings.ts): the real hall without the car, 512 px, from the
  middle of the lane at 0.8 m, moved to the right place by the box of the hall. The duct has its own, 256 px. Made while loading and when the small
  things arrive, never in a run.
- `node tools/areas.mjs PICTURE.png` compares the brightness of nine areas with target_game.png.
- ?quality=low, medium or high in the address forces a level and saves nothing. Low and Medium draw at most 1920 x 1080 pixels, High 2560 x 1440.
- `node tools/picture.mjs` takes the same picture of mission 2 at any level and size.

FILES
- art/source/lab.blend and car.blend. Collections: ROOM_STATIC, PROPS_STATIC,
  LANE, CAR, LIGHTS, CAMERAS, REF. Object names: lowercase_with_underscores.
- Exports go to public/models. Large .blend files use Git LFS or stay out of Git.
