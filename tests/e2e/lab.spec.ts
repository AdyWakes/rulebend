import { expect, test, type Page } from "@playwright/test";
import { expectNoOverlap } from "./layout.ts";

/*
 * Mission 2 in the test hall. Drawing it needs a graphics card, so on GitHub only the tests run that
 * end in the simple view.
 */
const sizes = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
const app = (page: Page) => page.locator("#app");
const needsCard = () => test.skip(Boolean(process.env.CI), "There is no graphics card on GitHub.");

/** Every test needs the whole graphics card. */
test.describe.configure({ mode: "serial" });

async function setFriction(page: Page, value: string) {
  const box = page.getByRole("textbox", { name: /^Friction, exact value/ });
  await box.fill(value);
  await box.press("Enter");
}

const openLab = async (page: Page) => {
  await page.goto("./?lab=1#on-the-line");
  await expect(app(page)).toHaveAttribute("data-view", "lab", { timeout: 30_000 });
  await expect(page.locator("#go")).toBeEnabled();
};

const clickAndTime = (page: Page) =>
  page.evaluate(() => {
    const start = performance.now();
    document.getElementById("go")!.click();
    return performance.now() - start;
  });

for (const viewport of sizes) {
  test(`${viewport.width}x${viewport.height}: loading, a miss, a reset, a win`, async ({ page }) => {
    needsCard();
    await page.setViewportSize(viewport);
    const problems: string[] = [];
    page.on("console", (message) => message.type() === "error" && problems.push(message.text()));
    page.on("pageerror", (error) => problems.push(error.message));
    const picture = (name: string) => page.screenshot({ path: `pictures/play/lab-${viewport.width}-${name}.png` });

    // The car arrives a little later, to look at the page while it waits.
    await page.route("**/car.glb*", async (route) => {
      await page.waitForTimeout(1500);
      await route.continue();
    });
    await page.goto("./?lab=1#on-the-line");
    await expect(app(page)).toHaveAttribute("data-view", "loading");
    await expect(page.locator("#loaded")).toHaveText(/\d+\.\d of \d+\.\d MB/);
    await expect(page.getByRole("heading", { name: "Stop the front of the car between the two lines" })).toBeVisible();
    await expect(page.locator("#go")).toBeDisabled();
    await expectNoOverlap(page);
    await picture("0-loading");
    await expect(app(page)).toHaveAttribute("data-view", "lab", { timeout: 30_000 });
    await expect(page.locator("#loading")).toBeHidden();
    await picture("1-start");
    await expectNoOverlap(page);

    await page.getByRole("button", { name: "Hint" }).click();
    await page.getByRole("button", { name: "Show formula" }).click();
    await expect(page.locator("#hint .formula").first()).toBeVisible();
    await expectNoOverlap(page);

    await setFriction(page, "0.6");
    await page.keyboard.press("Space");
    await expect(app(page)).toHaveAttribute("data-state", "running");
    await expect(app(page)).toHaveAttribute("data-state", "failed");
    await expect(page.locator("#hint")).toBeHidden();
    await expect(page.locator("#result strong")).toHaveText("24 cm too far");
    await expectNoOverlap(page);
    await picture("2-miss");
    expect(await clickAndTime(page)).toBeLessThan(100);
    await expect(app(page)).toHaveAttribute("data-state", "ready");

    // A reset while the sled still pushes.
    await page.locator("#go").click();
    await page.waitForTimeout(150);
    await expect(app(page)).toHaveAttribute("data-state", "running");
    expect(await clickAndTime(page)).toBeLessThan(100);
    await expect(app(page)).toHaveAttribute("data-state", "ready");

    await setFriction(page, "0.67");
    await page.locator("#go").click();
    await expect(app(page)).toHaveAttribute("data-state", "passed");
    await expect(page.locator("#result")).toContainText("10.96 m");
    await page.waitForTimeout(700);
    await picture("3-win");
    await expectNoOverlap(page);
    expect(problems).toEqual([]);

    // And on to the next mission, which has no lab.
    await page.locator("#next").click();
    await expect(app(page)).toHaveAttribute("data-mission", "over-the-wall");
    await expect(app(page)).toHaveAttribute("data-view", "grey");
  });
}

test("the models fit what collides within 1 cm", async ({ page }) => {
  needsCard();
  await openLab(page);
  const line = page.waitForEvent("console", (message) => message.type() === "info");
  await page.keyboard.press("p");
  const { fit } = JSON.parse((await line).text()) as { fit: [string, number, number, number][] };
  expect(fit.length).toBeGreaterThan(10);
  for (const [what, , , millimetres] of fit) {
    console.log(`${what}: ${millimetres} mm`);
    expect(Math.abs(millimetres), what).toBeLessThan(10);
  }
});

test("without the small things the lab is still there", async ({ page }) => {
  needsCard();
  await page.route("**/lab_props.glb*", (route) => route.abort());
  await openLab(page);
  await setFriction(page, "0.67");
  await page.locator("#go").click();
  await expect(app(page)).toHaveAttribute("data-state", "passed");
});

for (const [what, file, answer] of [
  ["cannot be reached", "**/models/car.glb*", "abort"],
  ["is a page of text", "**/models/light/mission_2/walls.exr*", "text"],
  ["is missing", "**/models/lab.json", "missing"],
] as const) {
  test(`a file that ${what}: the simple view, and it can be won`, async ({ page }) => {
    await page.route(file, (route) => (answer === "abort" ? route.abort() : route.fulfill({ status: answer === "missing" ? 404 : 200, contentType: "text/html", body: "<p>Not here</p>" })));
    await page.goto("./?lab=1#on-the-line");
    await expect(app(page)).toHaveAttribute("data-view", "grey", { timeout: 60_000 });
    await expect(page.locator("#note")).toHaveText(/could not be loaded/);
    await setFriction(page, "0.67");
    await page.locator("#go").click();
    await expect(app(page)).toHaveAttribute("data-state", "passed", { timeout: 100_000 });
    await page.locator("#next").click();
    await expect(page.locator("#note")).toBeHidden();
  });
}

test("who does not want to wait plays in the simple view", async ({ page }) => {
  await page.route("**/models/car.glb*", () => {}); // never answers
  await page.goto("./?lab=1#on-the-line");
  await page.getByRole("button", { name: "Play in the simple view" }).click();
  await expect(app(page)).toHaveAttribute("data-view", "grey");
  await expect(page.locator("#go")).toBeEnabled();
  await expect(page.locator("#note")).toBeHidden();
});

test("missions 1 and 3 stay grey and load nothing", async ({ page }) => {
  const files: string[] = [];
  page.on("request", (request) => request.url().includes("/models/") && files.push(request.url()));
  for (const id of ["long-jump", "over-the-wall"]) {
    await page.goto(`./?lab=1#${id}`);
    await expect(app(page)).toHaveAttribute("data-mission", id);
    await expect(app(page)).toHaveAttribute("data-view", "grey");
    await expect(page.locator("#go")).toBeEnabled();
  }
  expect(files).toEqual([]);
});

test("the player chooses how good the picture is, and that stays", async ({ page }) => {
  needsCard();
  const list = page.getByLabel("Picture");
  await openLab(page);
  await expect(list).toHaveValue("auto");
  await expect(app(page)).toHaveAttribute("data-level", /^(low|medium|high)$/);
  await expect(list.locator("option").first()).toHaveText(/^Automatic \((Low|Medium|High)\)$/);

  await list.selectOption("low");
  await expect(app(page)).toHaveAttribute("data-level", "low");
  // Never during a run.
  await page.locator("#go").click();
  await expect(app(page)).toHaveAttribute("data-state", "running");
  await list.selectOption("high");
  await expect(app(page)).toHaveAttribute("data-state", "failed");
  await expect(app(page)).toHaveAttribute("data-level", "low");
  await page.locator("#go").click();
  await expect(app(page)).toHaveAttribute("data-level", "high");

  await page.reload();
  await expect(app(page)).toHaveAttribute("data-view", "lab", { timeout: 30_000 });
  await expect(list).toHaveValue("high");
  await expect(app(page)).toHaveAttribute("data-level", "high");
});

test("pictures that come late: one level down, but only after the run", async ({ page }) => {
  needsCard();
  await openLab(page);
  await page.getByLabel("Picture").selectOption("auto");
  await expect(page.locator("#level option").first()).toHaveText(/\(/);
  const before = await app(page).getAttribute("data-level");
  test.skip(before === "low", "This computer is at the lowest level already.");
  await page.locator("#go").click();
  // Something else keeps the computer busy.
  const during = await page.evaluate(async () => {
    const levels = new Set<string>();
    const page = document.getElementById("app")!;
    while (page.dataset.state === "running") {
      const start = performance.now();
      while (performance.now() - start < 35);
      levels.add(page.dataset.level!);
      await new Promise(requestAnimationFrame);
    }
    return [...levels];
  });
  expect(during).toEqual([before]);
  await page.locator("#go").click();
  await expect(app(page)).toHaveAttribute("data-level", before === "high" ? "medium" : "low");
});
