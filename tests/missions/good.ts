import type { MissionFile } from "../../src/sim/mission.ts";
import { slidingCrate } from "../slidingCrate.ts";

/** 144 / (19.6 * friction) is between 10 and 12 m from 0.612 to 0.735, so 0.62 to 0.73 wins. */
export default {
  ...slidingCrate(12, [10, 12]),
  id: "good",
  sliders: { friction: { unlocked: true } },
  sliderTarget: 1,
} satisfies MissionFile;
