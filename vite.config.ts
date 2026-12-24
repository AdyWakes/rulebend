import { defineConfig } from "vitest/config";

// GitHub Pages serves a project page from /<repository name>/.
const repository = process.env.GITHUB_REPOSITORY?.split("/")[1] ?? "rulebend";

export default defineConfig({
  base: `/${repository}/`,
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
  },
});
