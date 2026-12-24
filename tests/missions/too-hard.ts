import type { MissionFile } from "../../src/sim/mission.ts";
import { slidingCrate } from "../slidingCrate.ts";

/** Only one single step wins: 0.63 stops after 11.66 m, 0.64 after 11.48 m and 0.65 after 11.30 m. */
export default {
  ...slidingCrate(12, [11.4, 11.55]),
  id: "too-hard",
  sliders: { friction: { unlocked: true } },
  sliderTarget: 1,
} satisfies MissionFile;
