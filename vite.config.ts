import { defineConfig } from "vitest/config";

// GitHub Pages serves a project page from /<repository name>/.
const repository = process.env.GITHUB_REPOSITORY?.split("/")[1] ?? "rulebend";

// The mission tester keeps every core busy, which would make the timed tests fail. So it goes last.
const missionTester = "tests/unit/solve.test.ts";

export default defineConfig({
  base: `/${repository}/`,
  test: {
    environment: "node",
    projects: [
      { extends: true, test: { name: "sim", include: ["tests/unit/**/*.test.ts"], exclude: [missionTester], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: "mission tester", include: [missionTester], sequence: { groupOrder: 1 } } },
    ],
  },
});
