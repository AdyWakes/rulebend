import type { MissionFile } from "../../src/sim/mission.ts";
import { slidingCrate } from "../slidingCrate.ts";

/** The mistake: a random number, picked when the file is loaded. Each thread gets another one. */
export default {
  ...slidingCrate(12 + Math.random(), [10, 12]),
  id: "different-every-time",
  sliders: { friction: { unlocked: true } },
  sliderTarget: 1,
} satisfies MissionFile;
