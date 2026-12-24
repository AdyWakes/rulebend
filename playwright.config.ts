import { defineConfig, devices } from "@playwright/test";

const repository = process.env.GITHUB_REPOSITORY?.split("/")[1] ?? "rulebend";
const baseURL = `http://localhost:4173/${repository}/`;

// Tests the production build in dist/, so run `npm run build` first.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // Without a graphics card, as on GitHub, the game plays in slow motion.
  timeout: process.env.CI ? 180_000 : 40_000,
  use: { baseURL, launchOptions: { args: process.env.CI ? [] : ["--enable-gpu", "--use-angle=default"] } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run preview -- --port 4173 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});
