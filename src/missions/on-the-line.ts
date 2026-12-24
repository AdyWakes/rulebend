import type { GameMission } from "../sim/mission.ts";

const SPEED = 12;
const LINES = [10, 12] as const;

/** x = 0 is the front of the car at the start, so the lines are where it has to stop. */
export default {
  id: "on-the-line",
  title: "On the Line",
  goal: "Stop the front of the car between the two lines",
  objects: [
    { id: "floor", type: "box", position: [0, -0.5, 0], size: [60, 1, 24] },
    { id: "car", type: "car", position: [-2, 0.8, 0], launchSpeed: SPEED, lockedWheels: true },
  ],
  zones: { lines: { x: LINES }, centre: { x: [10.75, 11.25] } },
  pass: { type: "restsInZone", object: "car", zone: "lines", at: [2, 0, 0], seconds: 0.5 },
  timeLimit: 15,
  sliders: { friction: { unlocked: true } },
  sliderTarget: 1,
  bonus: { type: "restsInZone", object: "car", zone: "centre", at: [2, 0, 0], seconds: 0.5, goal: "Stop within 25 cm of the centre mark" },
  why: "More grip, shorter stop. Double the friction halves the distance.",
  data: [
    { symbol: "v", label: "Speed at the start", value: SPEED, unit: "m/s" },
    { symbol: "g", slider: "gravity" },
  ],
  target: { symbol: "d", label: "Stopping distance", result: "Stopped at", check: "restsInZone", axis: "x", none: "did not stop" },
  note: "All wheels are locked, so the car only slides. Its front starts at 0 m.",
  hint: {
    idea: "Friction is the only thing that slows the car. More grip means a shorter slide, and twice the speed needs four times the distance. The mass does not matter.",
    formula: ["d = v² ÷ (2 · μ · g)", "so  μ = v² ÷ (2 · g · d)"],
  },
  look: {
    view: { x: [-4.5, 14.5], y: [0, 2.5] },
    marks: "stop",
    // The lines lie just outside, so their inner edges are the limits. They reach as far as the ruler.
    paint: [
      { as: "goal", x: LINES, y: 0, z: [-2.5, 3.4] },
      { as: "line", x: [LINES[0] - 0.15, LINES[0]], y: 0, z: [-2.5, 3.4] },
      { as: "line", x: [LINES[1], LINES[1] + 0.15], y: 0, z: [-2.5, 3.4] },
      { as: "mark", x: [10.97, 11.03], y: 0, z: [-2.5, 3.4] },
    ],
    rulers: [{ axis: "x", from: 0, to: 14, every: 2, minor: 0.5, at: [0, 3.4] }],
  },
} satisfies GameMission;
