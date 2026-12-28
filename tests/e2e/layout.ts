import { expect, type Page } from "@playwright/test";

/** Nothing on the page may cover anything else, or stick out of the window. */
export async function expectNoOverlap(page: Page) {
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
