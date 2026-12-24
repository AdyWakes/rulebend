import type { GameMission } from "../sim/mission.ts";

/** x = 0 is the front of the car at the start, so the lines are where it has to stop. */
export default {
  id: "on-the-line",
  title: "On the Line",
  goal: "Stop the front of the car between the two lines",
  objects: [
    { id: "floor", type: "box", position: [0, -0.5, 0], size: [60, 1, 24] },
    { id: "car", type: "car", position: [-2, 0.8, 0], launchSpeed: 12, lockedWheels: true },
  ],
  zones: { lines: { x: [10, 12] }, centre: { x: [10.75, 11.25] } },
  pass: { type: "restsInZone", object: "car", zone: "lines", at: [2, 0, 0], seconds: 0.5 },
  timeLimit: 15,
  sliders: { friction: { unlocked: true } },
  sliderTarget: 1,
  bonus: { type: "restsInZone", object: "car", zone: "centre", at: [2, 0, 0], seconds: 0.5, goal: "Stop within 25 cm of the centre mark" },
  why: "More grip, shorter stop. Double the friction halves the distance.",
} satisfies GameMission;
