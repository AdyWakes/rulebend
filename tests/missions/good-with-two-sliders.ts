import type { MissionFile } from "../../src/sim/mission.ts";

/**
 * Two halves that need one slider each. The rubber ball has to bounce above 3 m but below 4 m, which
 * takes bounciness 0.79 to 0.87. The other two have to land within 0.1 s of each other, which takes
 * air below about 0.38. No slider wins alone.
 */
export default {
  id: "good-with-two-sliders",
  objects: [
    { id: "floor", type: "box", position: [0, -0.5, 0], size: [80, 1, 24] },
    { id: "rubber-ball", type: "ball", position: [-3, 5, 0], radius: 0.15, mass: 1 },
    { id: "bowling-ball", type: "ball", position: [0, 5.108, 0], radius: 0.108, mass: 7, drag: { coefficient: 0.47, area: 0.0366 } },
    { id: "beach-ball", type: "ball", position: [3, 5.25, 0], radius: 0.25, mass: 0.15, hollow: true, drag: { coefficient: 0.47, area: 0.196 } },
  ],
  pass: [
    { type: "heightBetween", object: "rubber-ball", above: 3.15, below: 3.85 },
    { type: "landTogether", objects: ["bowling-ball", "beach-ball"], within: 0.1 },
  ],
  timeLimit: 5,
  sliders: { bounciness: { unlocked: true }, airDensity: { unlocked: true } },
  sliderTarget: 2,
} satisfies MissionFile;
