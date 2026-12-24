import type { GameMission } from "../sim/mission.ts";

/** 20 degrees, as the rise per metre: tan 20°. */
const SLOPE = 0.36397023426620234;
const HEIGHT = 2;

/**
 * The ground and the ramp in one smooth piece. A parabola of 3.4 m leads into the ramp, turning at
 * most 0.21° per point. It needs no sine, so every device gets the same digits.
 */
function groundAndRamp(): [x: number, y: number][] {
  const [curve, pieces] = [3.4, 100];
  const curveStart = -(curve / 2 + HEIGHT / SLOPE);
  const profile: [number, number][] = [[-15, 0]];
  for (let i = 0; i <= pieces; i++) {
    const x = (curve * i) / pieces;
    profile.push([curveStart + x, (SLOPE * x * x) / (2 * curve)]);
  }
  profile.push([0, HEIGHT]);
  return profile;
}

/** x = 0 is the end of the ramp, so the zone is where the car has to land, in metres of jump. */
export default {
  id: "long-jump",
  title: "Long Jump",
  goal: "Land the car on the painted zone",
  objects: [
    { id: "floor", type: "box", position: [15, -0.51, 0], size: [62, 1, 24] },
    { id: "ramp", type: "track", position: [0, 0, 0], profile: groundAndRamp(), width: 4 },
    { id: "platform", type: "box", position: [28, 1, 0], size: [32, 2, 4] },
    { id: "car", type: "car", position: [-10.5, 0.8, 0], launchSpeed: 16, lockWheelsOnTouching: "platform" },
    // The car needs 14 m or more to brake, so a pane any closer to the zone would break on every win.
    { id: "glass", type: "box", position: [40.5, 2.8, 0], size: [0.08, 1.6, 3], mass: 60 },
    { id: "buffer", type: "box", position: [43.75, 2.75, 0], size: [0.5, 1.5, 4] },
  ],
  zones: { painted: { x: [20, 28], y: [1.9, 2.1] } },
  pass: { type: "firstTouchInZone", object: "car", zone: "painted", ignore: ["ramp"] },
  timeLimit: 15,
  yard: { x: [-15, 45], y: [-1, Infinity], z: [-12, 12] },
  sliders: { gravity: { unlocked: true } },
  sliderTarget: 1,
  bonus: { type: "staysStill", object: "glass", within: 0.05, goal: "Stop before the glass" },
  why: "Half the gravity, about double the distance.",
  look: {
    view: { x: [-13, 44], y: [0, 7] },
    paint: [{ as: "goal", x: [20, 28], y: 2, z: [-2, 2] }],
    // After a short jump the car skids on into the zone, which would look like a win.
    marks: "landing",
    seeThrough: ["glass"],
  },
} satisfies GameMission;
