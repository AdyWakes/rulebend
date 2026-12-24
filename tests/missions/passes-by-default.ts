import type { MissionFile } from "../../src/sim/mission.ts";
import { slidingCrate } from "../slidingCrate.ts";

/** At the default friction of 0.6 the crate stops after 12.2 m, which is inside. */
export default {
  ...slidingCrate(12, [11.5, 13]),
  id: "passes-by-default",
  sliders: { friction: { unlocked: true } },
  sliderTarget: 1,
} satisfies MissionFile;
