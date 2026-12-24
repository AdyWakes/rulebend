import { expect, test } from "@playwright/test";

test("the page loads with no errors or missing files", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("response", (response) => {
    if (!response.ok()) problems.push(`${response.status()} ${response.url()}`);
  });

  await page.goto("./");

  await expect(page).toHaveTitle("Rulebend");
  await expect(page.locator("#app")).toBeAttached();
  await expect(page.locator("body")).toHaveCSS("margin", "0px"); // the stylesheet loaded
  expect(problems).toEqual([]);
});
