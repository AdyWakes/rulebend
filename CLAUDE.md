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

Blender 5.2.2 LTS is connected through the official Blender
Lab MCP. Ignore the community install in PROMPTS.md 1.2. Download Poly Haven
assets manually. GPU is a GTX 1650 with 4 GB. BlenderKit: CC0 assets only.

If an installed skill disagrees with this file, this file wins. Three.js stays at 0.187.0,
Rapier stays at its pinned version with a 1/240 s step, Blender uses the official connector,
and publishing is only through GitHub Pages. Read any plugin script before running it.
