import type { MissionFile } from "../../src/sim/mission.ts";

/**
 * Wind moves the crate once 0.63 * wind² is more than 0.6 * 9.8 * 74 kg, from 26.3 m/s on. That works
 * in both directions, so there are two winning ranges: -30 to -26.5 and 26.5 to 30.
 */
export default {
  id: "good-with-a-gap",
  objects: [
    { id: "floor", type: "box", position: [0, -0.5, 0], size: [80, 1, 24] },
    { id: "crate", type: "box", position: [0, 0.5, 0], size: [1, 1, 1], mass: 74, drag: { coefficient: 1.05, area: 1 } },
  ],
  pass: { type: "movesAway", object: "crate", distance: 0.5 },
  timeLimit: 10,
  sliders: { wind: { unlocked: true } },
  sliderTarget: 1,
} satisfies MissionFile;
