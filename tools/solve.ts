// Placeholder for the mission tester (PROMPTS.md C8).
// It fails as soon as a mission exists, so CI can never go green on an untested mission.
import { readdirSync } from "node:fs";

const missions = readdirSync(new URL("../src/missions/", import.meta.url)).filter((name) =>
  name.endsWith(".ts"),
);

if (missions.length > 0) {
  console.error(`${missions.length} mission file(s) found, but the mission tester is not built yet.`);
  process.exit(1);
}
console.log("solve: no missions yet, nothing to test.");
