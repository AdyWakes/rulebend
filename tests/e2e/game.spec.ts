import { expect, test, type Page } from "@playwright/test";

/*
 * Plays every mission as a player would: one miss, a reset, and a win. The pictures end up in
 * pictures/play, for someone to look at.
 */
const sizes = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

/** The miss is dragged, in steps as in `src/sim/params.ts`. The win is typed: the answer of the formula. */
const plays = [
  { id: "long-jump", slider: "Gravity", miss: 98, title: "5.7 m short", actual: "14.26 m", difference: "5.7 m short", text: /red cross/, win: "6.2", next: "Next mission" },
  { id: "on-the-line", slider: "Friction", miss: 60, title: "24 cm too far", actual: "12.24 m", difference: "24 cm too far", text: /red line/, win: "0.67", next: "Next mission" },
  { id: "over-the-wall", slider: "Bounciness", miss: 79, title: "Touched the wall", actual: "2.97 m", difference: "3 cm too low", text: /^$/, win: "0.82", next: "Back to mission 1" },
];

/** Long enough for a run in slow motion, on a computer without a graphics card. */
const SLOW = 100_000;

const page$ = (page: Page) => page.locator("#app");
const problems = (page: Page) => {
  const found: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") found.push(message.text());
  });
  page.on("pageerror", (error) => found.push(error.message));
  return found;
};

async function open(page: Page, id = "") {
  await page.goto(id ? `./#${id}` : "./");
  await expect(page.locator("#go")).toBeEnabled();
}

const setSlider = (page: Page, name: string, steps: number) => page.getByRole("slider", { name, exact: true }).fill(`${steps}`);

async function typeValue(page: Page, name: string, value: string) {
  const box = page.getByRole("textbox", { name: new RegExp(`^${name}, exact value`) });
  await box.fill(value);
  await box.press("Enter");
}

const resultRow = (page: Page, name: RegExp) => page.locator("#result dl > div").filter({ hasText: name }).locator("dd");

/** Nothing on the page may cover anything else, or stick out of the window. */
async function expectNoOverlap(page: Page) {
  const boxes = await page.evaluate(() =>
    ["header", "#result", "#stage", "#panel"].map((name) => {
      const { left, top, right, bottom } = document.querySelector(name)!.getBoundingClientRect();
      return { name, left, top, right, bottom };
    }),
  );
  const { width, height } = page.viewportSize()!;
  for (const [i, a] of boxes.entries()) {
    expect(a.left >= 0 && a.top >= 0 && a.right <= width && a.bottom <= height, `${a.name} is inside the window`).toBe(true);
    for (const b of boxes.slice(i + 1)) {
      const apart = a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
      expect(apart, `${a.name} and ${b.name} do not overlap`).toBe(true);
    }
  }
}

for (const viewport of sizes) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    for (const { id, slider, miss, title, actual, difference, text, win, next } of plays) {
      test(`${id}: a miss, a reset and a win`, async ({ page }) => {
        const found = problems(page);
        const picture = (name: string) => page.screenshot({ path: `pictures/play/${id}-${viewport.width}-${name}.png` });
        await open(page, id);
        await expect(page$(page)).toHaveAttribute("data-mission", id);
        await expectNoOverlap(page);
        await picture("1-start");

        await setSlider(page, slider, miss);
        await page.keyboard.press("Space");
        await expect(page$(page)).toHaveAttribute("data-state", "running");
        await expect(page.getByRole("button", { name: "Reset" })).toBeVisible();
        await expect(page$(page)).toHaveAttribute("data-state", "failed", { timeout: SLOW });
        await expect(page.locator("#result strong")).toHaveText(title);
        await expect(resultRow(page, /Target/)).toHaveText(/^[\d.]+ to [\d.]+ m$/);
        await expect(resultRow(page, /(Landed|Stopped|Bounced)/)).toHaveText(actual);
        await expect(resultRow(page, /Difference/)).toHaveText(difference);
        await expect(page.locator("#result > span")).toHaveText(text);
        await expect(page.locator("#chance")).toHaveText("Go 2: a win earns ★★☆");
        await expect(page.locator("#next")).toBeHidden();
        await page.waitForTimeout(700);
        await expectNoOverlap(page);
        await picture("2-miss");

        const reset = await page.evaluate(() => {
          const start = performance.now();
          document.getElementById("go")!.click();
          return performance.now() - start;
        });
        expect(reset).toBeLessThan(100);
        await expect(page$(page)).toHaveAttribute("data-state", "ready");
        await expect(page.getByRole("slider", { name: slider })).toHaveValue(`${miss}`);
        await expect(page.locator("#result")).toContainText("Last try");
        await picture("3-reset");

        await page.getByRole("button", { name: "Hint" }).click();
        await page.getByRole("button", { name: "Show formula" }).click();
        await expect(page.locator("#hint .formula").first()).toBeVisible();
        await expectNoOverlap(page);
        await picture("4-hint");
        await page.getByRole("button", { name: "Hide hint" }).click();
        await expect(page.locator("#hint")).toBeHidden();

        await typeValue(page, slider, win);
        await page.getByRole("button", { name: "Go", exact: true }).click();
        await expect(page$(page)).toHaveAttribute("data-state", "passed", { timeout: SLOW });
        await expect(page.locator("#result strong")).toHaveText("Mission complete! ★★☆");
        await expect(resultRow(page, /Difference/)).toHaveText(/ from the middle$/);
        await page.waitForTimeout(700);
        await expectNoOverlap(page);
        await picture("5-win");
        await expect(page.getByRole("button", { name: next })).toBeVisible();
        expect(found).toEqual([]);
      });
    }

    test("the lamp: a ball that is too high says so", async ({ page }) => {
      await open(page, "over-the-wall");
      await setSlider(page, "Bounciness", 88);
      await page.keyboard.press("Space");
      await expect(page.locator("#result strong")).toHaveText("Touched the lamp", { timeout: SLOW });
      await expect(resultRow(page, /Difference/)).toHaveText("too high, stopped on the way");
      await expect(page$(page)).toHaveAttribute("data-state", "failed");
      await page.waitForTimeout(700);
      await page.screenshot({ path: `pictures/play/over-the-wall-${viewport.width}-6-lamp.png` });
    });
  });
}

test("opens in mission 1, and the calculated answers win 3 stars in all of them", async ({ page }) => {
  await open(page);
  for (const { id, slider, win, next } of plays) {
    await expect(page$(page)).toHaveAttribute("data-mission", id);
    await expect(page.locator("#best")).toBeEmpty();
    await typeValue(page, slider, win);
    await page.keyboard.press("Space");
    await expect(page.locator("#result strong")).toHaveText("Mission complete! ★★★", { timeout: SLOW });
    await page.getByRole("button", { name: next }).click({ timeout: SLOW });
  }
  await expect(page$(page)).toHaveAttribute("data-mission", "long-jump");
  await expect(page$(page)).toHaveAttribute("data-state", "ready");
  await page.reload();
  await expect(page.locator("#best")).toHaveText("· Best ★★★");
});

test("reloading the page does not give a new first Go", async ({ page }) => {
  await open(page, "over-the-wall");
  await expect(page.locator("#chance")).toHaveText("Go 1: a win earns ★★★");
  await page.keyboard.press("Space");
  await page.reload();
  await expect(page.locator("#chance")).toHaveText("Go 2: a win earns ★★☆");
});

test("the box takes any way of typing a number, and nothing else", async ({ page }) => {
  await open(page);
  const range = page.getByRole("slider", { name: "Gravity" });
  const box = page.getByRole("textbox");
  for (const [typed, steps, shown] of [["6,2", "62", "6.2"], ["6.19", "62", "6.2"], [" 3 ", "30", "3.0"], ["99", "250", "25.0"], ["-4", "0", "0.0"], ["fast", "0", "0.0"], ["", "0", "0.0"]] as const) {
    await typeValue(page, "Gravity", typed);
    await expect(range).toHaveValue(steps);
    await expect(box).toHaveValue(shown);
  }
  await range.fill("98");
  await expect(box).toHaveValue("9.8");
  // Space right after typing takes the value over and starts the run with it.
  await box.fill("6.2");
  await box.press("Space");
  await expect(page$(page)).toHaveAttribute("data-state", "passed", { timeout: SLOW });
  await expect(range).toHaveValue("62");
});

test("a car that slides out of the yard is not said to have stopped", async ({ page }) => {
  await open(page, "on-the-line");
  await setSlider(page, "Friction", 10);
  await page.keyboard.press("Space");
  await expect(page.locator("#result strong")).toHaveText(/^Left the yard/, { timeout: SLOW });
  await expect(resultRow(page, /Stopped at/)).toHaveText("did not stop");
  await expect(page.locator("#result > span")).toBeEmpty();
});

test("moving a slider after a miss starts the next try", async ({ page }) => {
  await open(page, "over-the-wall");
  await page.keyboard.press("Space");
  await expect(page$(page)).toHaveAttribute("data-state", "failed", { timeout: SLOW });
  await setSlider(page, "Bounciness", 40);
  await expect(page$(page)).toHaveAttribute("data-state", "ready");
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "0.40");
});
