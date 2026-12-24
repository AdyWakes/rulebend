/*
 * Reads the cameras of mission 2 out of the running game, so that Blender can use the same ones:
 * one for each shape of window.
 * It catches the matrices on their way to the graphics card, so nothing is worked out twice.
 *
 *   npm run build
 *   node art/tools/game-camera.mjs
 *
 * Writes art/tools/game_camera.json, and for each camera a picture of the browser without the
 * text and the controls (art/reference/browser_*.png), and one with them (test-results/).
 */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import mission from "../../src/missions/on-the-line.ts";
import { CAR } from "../../src/sim/car.ts";

const SHAPES = { GAME: [1920, 1080], GAME_4X3: [1440, 1080], GAME_9X16: [405, 720] };
const PORT = 4175;

const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", `${PORT}`, "--strictPort"], { stdio: "ignore" });
let browser;
try {
  browser = await chromium.launch({ args: ["--enable-gpu", "--use-angle=default"] });
  const page = await browser.newPage();
  await page.addInitScript(() => {
    const names = new WeakMap();
    window.matrices = {};
    const gl = WebGL2RenderingContext.prototype;
    const { getUniformLocation, uniformMatrix4fv } = gl;
    gl.getUniformLocation = function (program, name) {
      const location = getUniformLocation.call(this, program, name);
      if (location) names.set(location, name);
      return location;
    };
    gl.uniformMatrix4fv = function (location, transpose, value, ...rest) {
      // The shadow is drawn first, into its own frame buffer. Only what goes to the screen counts.
      const name = location && names.get(location);
      if ((name === "projectionMatrix" || name === "viewMatrix") && this.getParameter(this.FRAMEBUFFER_BINDING) === null) window.matrices[name] = [...value];
      return uniformMatrix4fv.call(this, location, transpose, value, ...rest);
    };
  });
  for (let tries = 0; ; tries++) {
    try {
      await page.goto(`http://localhost:${PORT}/rulebend/#${mission.id}`);
      break;
    } catch (error) {
      if (tries > 20) throw error;
      await page.waitForTimeout(250);
    }
  }
  await page.locator("#go:enabled").waitFor();
  const cameras = {};
  for (const [name, [width, height]] of Object.entries(SHAPES)) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(800);
    const { projectionMatrix: projection, viewMatrix: view } = await page.evaluate(() => window.matrices);
    if (!projection || !view) throw new Error("the game sent no camera to the graphics card");
    cameras[name] = { width, height, view, projection };
    await page.screenshot({ path: `test-results/with_text_${name.toLowerCase()}.png` });
    const hidden = await page.addStyleTag({ content: "#app > :not(canvas) { visibility: hidden !important }" });
    await page.screenshot({ path: `art/reference/browser_${name.toLowerCase()}.png` });
    await hidden.evaluate((style) => style.remove());
  }
  const note = "Made by art/tools/game-camera.mjs. Matrices as in Three.js: column by column, y is up.";
  const car = mission.objects.find(({ id }) => id === "car");
  const data = { note, cameras, car: { position: car.position, ...CAR }, paint: mission.look.paint, ruler: mission.look.rulers[0] };
  writeFileSync("art/tools/game_camera.json", `${JSON.stringify(data, null, 2)}\n`);
} finally {
  await browser?.close();
  server.kill();
}
