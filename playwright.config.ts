import { defineConfig, devices } from "@playwright/test";

const repository = process.env.GITHUB_REPOSITORY?.split("/")[1] ?? "rulebend";
const baseURL = `http://localhost:4173/${repository}/`;

// Tests the production build in dist/, so run `npm run build` first.
export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run preview -- --port 4173 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});
