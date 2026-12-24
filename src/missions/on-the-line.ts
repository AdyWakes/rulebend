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
  look: {
    view: { x: [-4.5, 14.5], y: [0, 2.5] },
    marks: "stop",
    // The lines lie just outside, so their inner edges are the limits.
    paint: [
      { as: "goal", x: [10, 12], y: 0, z: [-2.5, 2.5] },
      { as: "line", x: [9.85, 10], y: 0, z: [-2.5, 2.5] },
      { as: "line", x: [12, 12.15], y: 0, z: [-2.5, 2.5] },
      { as: "mark", x: [10.97, 11.03], y: 0, z: [-2.5, 2.5] },
    ],
  },
} satisfies GameMission;
