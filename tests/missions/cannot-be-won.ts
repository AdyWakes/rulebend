import type { MissionFile } from "../../src/sim/mission.ts";
import { slidingCrate } from "../slidingCrate.ts";

/** The same as `good`, but with the wrong slider unlocked: bounciness does not stop a sliding crate. */
export default {
  ...slidingCrate(12, [10, 12]),
  id: "cannot-be-won",
  sliders: { bounciness: { unlocked: true } },
  sliderTarget: 1,
} satisfies MissionFile;
