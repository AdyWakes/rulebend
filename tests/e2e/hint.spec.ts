import { expect, test, type Page } from "@playwright/test";
import mission from "../../src/missions/on-the-line.ts";

/*
 * The controls lie in front of the picture, and an open hint makes them longer. Whatever the window
 * is like, they may never cover the marks on the floor or the yellow zone of mission 2.
 */
const sizes = [
  [1440, 900], [1280, 600], [1024, 768], [800, 600], [768, 1024], [667, 375], [390, 844], [320, 568],
] as const;

/** The camera, caught on its way to the graphics card. So this sees the picture and not a second calculation. */
async function catchCamera(page: Page) {
  await page.addInitScript(() => {
    const names = new WeakMap<WebGLUniformLocation, string>();
    const matrices: Record<string, number[]> = {};
    Object.assign(window, { matrices });
    const gl = WebGL2RenderingContext.prototype;
    const { getUniformLocation, uniformMatrix4fv } = gl;
    gl.getUniformLocation = function (program, name) {
      const location = getUniformLocation.call(this, program, name);
      if (location) names.set(location, name);
      return location;
    };
    gl.uniformMatrix4fv = function (location: WebGLUniformLocation | null, transpose: boolean, value: Float32List, ...rest: number[]) {
      const name = location && names.get(location);
      // The shadow has a frame buffer of its own.
      if ((name === "projectionMatrix" || name === "viewMatrix") && this.getParameter(this.FRAMEBUFFER_BINDING) === null) matrices[name] = [...value];
      return uniformMatrix4fv.call(this, location, transpose, value, ...(rest as []));
    };
  });
}

/** Every 25 cm along the ruler, and all over the zone with its lines. */
const edges = mission.look.paint.flatMap(({ x }) => [x[0]!, x[1]!]);
const [zoneFrom, zoneTo] = [Math.min(...edges), Math.max(...edges)];
const [far, near] = mission.look.paint[0]!.z as [number, number];
const { from, to } = mission.look.rulers[0]!;
const steps = (a: number, b: number, count: number) => Array.from({ length: count + 1 }, (_, i) => a + ((b - a) * i) / count);
const RULER = steps(from, to, (to - from) * 4).map((x) => [x, 0, near] as const);
const ZONE = steps(zoneFrom, zoneTo, 6).flatMap((x) => steps(far, near, 10).map((z) => [x, 0, z] as const));
/** The numbers hang below the ruler, in CSS pixels. */
const NUMBERS = 19;

type Part = readonly [name: string, points: readonly (readonly number[])[], under: number];
const MARKS: readonly Part[] = [["ruler", RULER, NUMBERS], ["zone", ZONE, 0]];

/** What of the marks is covered by the controls or outside the window. Empty if all is well. */
async function hidden(page: Page, parts = MARKS) {
  // The camera is only sent when something is drawn.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
  return page.evaluate(
    (parts) => {
      const { viewMatrix, projectionMatrix } = (window as unknown as { matrices: Record<string, number[]> }).matrices;
      const times = (m: number[], v: readonly number[]) => [0, 1, 2, 3].map((row) => [0, 1, 2, 3].reduce((sum, column) => sum + m[column * 4 + row]! * v[column]!, 0));
      const panel = document.getElementById("panel")!.getBoundingClientRect();
      return parts.flatMap(([name, points, under]) =>
        points.flatMap((point) => {
          const [cx, cy, , cw] = times(projectionMatrix!, times(viewMatrix!, [...point, 1])) as [number, number, number, number];
          const [x, y] = [((cx / cw + 1) / 2) * innerWidth, ((1 - cy / cw) / 2) * innerHeight];
          const isCovered = x > panel.left && x < panel.right && y + under > panel.top && y < panel.bottom;
          const isOutside = x < 0 || x > innerWidth || y < 0 || y + under > innerHeight;
          if (!Number.isFinite(x + y)) return [`${name} at ${point[0]!.toFixed(2)} m not drawn`];
          return isCovered || isOutside ? [`${name} at ${point[0]!.toFixed(2)} m ${isCovered ? "covered" : "outside"}`] : [];
        }),
      );
    },
    parts,
  );
}

for (const [width, height] of sizes) {
  test(`${width}x${height}: an open hint covers neither the marks nor the zone, and Go closes it`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await catchCamera(page);
    await page.goto("./?lab=0#on-the-line"); // the test hall has the same camera
    const go = page.locator("#go");
    const ask = page.locator("#ask");
    const hint = page.locator("#hint");
    const app = page.locator("#app");
    const friction = page.getByRole("slider", { name: "Friction", exact: true });
    const openBoth = async (when: string) => {
      for (const label of ["Hint", "Show formula"]) {
        await expect(ask).toHaveText(label);
        await ask.click();
        await expect(hint).toBeVisible();
        expect.soft(await hidden(page), `${when}, after "${label}"`).toEqual([]);
      }
    };
    await expect(go).toBeEnabled();
    expect.soft(await hidden(page), "at the start").toEqual([]);
    await openBoth("before Go");
    await page.screenshot({ path: `pictures/hint/${width}x${height}-before.png` });

    await friction.fill("60");
    await go.click();
    await expect(hint).toBeHidden();
    await expect(ask).toHaveText("Hint");
    expect.soft(await hidden(page), "right after Go").toEqual([]);
    await openBoth("while it slides");

    await expect(app).toHaveAttribute("data-state", "failed", { timeout: 100_000 });
    await page.waitForTimeout(300);
    expect.soft(await hidden(page), "after a miss").toEqual([]);
    await page.screenshot({ path: `pictures/hint/${width}x${height}-miss.png` });

    // Reset gives the picture back its usual place, and Go closes the hint again.
    await go.click();
    await expect(app).toHaveAttribute("data-state", "ready");
    expect.soft(await hidden(page), "after Reset").toEqual([]);
    await friction.fill("67");
    await page.keyboard.press("Space");
    await expect(hint).toBeHidden();
    await expect(app).toHaveAttribute("data-state", "passed", { timeout: 100_000 });
    await page.waitForTimeout(300);
    expect.soft(await hidden(page), "after a win").toEqual([]);
  });
}

/** The car around its front: the bumper, the bonnet, the roof and the tail, on both sides. */
const carAt = (front: number): Part => [
  "car",
  [[0, 0], [0, 0.9], [-1, 1.45], [-3.6, 1.45], [-4, 0.9], [-4, 0]].flatMap(([x, y]) => [-0.85, 0.85].map((z) => [front + x!, y!, z])),
  0,
];

for (const [width, height, friction] of [[1280, 720, "55"], [1280, 720, "40"], [1024, 768, "50"], [844, 390, "50"], [390, 844, "50"], [1920, 1080, "45"]] as const) {
  test(`${width}x${height}: a car that slides too far (friction 0.${friction}) stays beside the controls`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await catchCamera(page);
    await page.goto("./?lab=0#on-the-line"); // the test hall has the same camera
    await expect(page.locator("#go")).toBeEnabled();
    await page.getByRole("slider", { name: "Friction", exact: true }).fill(friction);
    await page.locator("#go").click();
    await expect(page.locator("#app")).toHaveAttribute("data-state", "failed", { timeout: 100_000 });
    await page.waitForTimeout(300);
    const front = Number.parseFloat((await page.locator("#result dd").nth(1).textContent())!);
    expect(front).toBeGreaterThan(12);
    expect.soft(await hidden(page, [carAt(front)])).toEqual([]);
    await page.screenshot({ path: `pictures/hint/${width}x${height}-far-${friction}.png` });
  });
}
