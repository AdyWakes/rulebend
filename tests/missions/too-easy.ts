import type { MissionFile } from "../../src/sim/mission.ts";
import { slidingCrate } from "../slidingCrate.ts";

/** 64 / (19.6 * friction) is between 5.6 and 25 m from 0.131 to 0.583: 0.14 to 0.58, or 30%. */
export default {
  ...slidingCrate(8, [5.6, 25]),
  id: "too-easy",
  sliders: { friction: { unlocked: true } },
  sliderTarget: 1,
} satisfies MissionFile;
