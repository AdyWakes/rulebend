/*
 * Reads the camera of mission 2 out of the running game, so that Blender can use the same one.
 * It catches the matrices on their way to the graphics card, so nothing is worked out twice.
 *
 *   npm run build
 *   node art/tools/game-camera.mjs
 *
 * Writes art/tools/game_camera.json, and art/reference/browser_mission2.png without the text and
 * the controls, which is what the GAME camera has to match.
 */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import mission from "../../src/missions/on-the-line.ts";
import { CAR } from "../../src/sim/car.ts";

const [width, height] = [1920, 1080];
const PORT = 4175;

const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", `${PORT}`, "--strictPort"], { stdio: "ignore" });
let browser;
try {
  browser = await chromium.launch({ args: ["--enable-gpu", "--use-angle=default"] });
  const page = await browser.newPage({ viewport: { width, height } });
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
  await page.waitForTimeout(1000);
  const { projectionMatrix: projection, viewMatrix: view } = await page.evaluate(() => window.matrices);
  if (!projection || !view) throw new Error("the game sent no camera to the graphics card");
  await page.addStyleTag({ content: "#app > :not(canvas) { visibility: hidden !important }" });
  await page.screenshot({ path: "art/reference/browser_mission2.png" });

  const car = mission.objects.find(({ id }) => id === "car");
  const data = {
    note: "Made by art/tools/game-camera.mjs. Matrices as in Three.js: column by column, y is up.",
    width,
    height,
    view,
    projection,
    car: { position: car.position, ...CAR },
    paint: mission.look.paint,
    ruler: mission.look.rulers[0],
  };
  writeFileSync("art/tools/game_camera.json", `${JSON.stringify(data, null, 2)}\n`);
  console.log(JSON.stringify({ view, projection }));
} finally {
  await browser?.close();
  server.kill();
}
