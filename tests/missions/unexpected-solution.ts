import type { MissionFile } from "../../src/sim/mission.ts";
import { slidingCrate } from "../slidingCrate.ts";

/** Meant for two sliders, but friction 0.62 to 0.73 wins alone, and so does gravity 10.1 to 11.9. */
export default {
  ...slidingCrate(12, [10.05, 11.95]),
  id: "unexpected-solution",
  sliders: { friction: { unlocked: true }, gravity: { unlocked: true } },
  sliderTarget: 2,
} satisfies MissionFile;
