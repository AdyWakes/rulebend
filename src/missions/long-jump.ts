import type { GameMission } from "../sim/mission.ts";

/** 20 degrees, as the rise per metre: tan 20°. */
const SLOPE = 0.36397023426620234;
const HEIGHT = 2;
const SPEED = 16;
const ZONE = [20, 28] as const;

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
    { id: "car", type: "car", position: [-10.5, 0.8, 0], launchSpeed: SPEED, lockWheelsOnTouching: "platform" },
    // The car needs 14 m or more to brake, so a pane any closer to the zone would break on every win.
    { id: "glass", type: "box", position: [40.5, 2.8, 0], size: [0.08, 1.6, 3], mass: 60 },
    { id: "buffer", type: "box", position: [43.75, 2.75, 0], size: [0.5, 1.5, 4] },
  ],
  zones: { painted: { x: ZONE, y: [1.9, 2.1] } },
  pass: { type: "firstTouchInZone", object: "car", zone: "painted", ignore: ["ramp"] },
  timeLimit: 15,
  yard: { x: [-15, 45], y: [-1, Infinity], z: [-12, 12] },
  sliders: { gravity: { unlocked: true } },
  sliderTarget: 1,
  bonus: { type: "staysStill", object: "glass", within: 0.05, goal: "Stop before the glass" },
  why: "Half the gravity, about double the distance.",
  data: [
    { symbol: "v₀", label: "Speed before the ramp", value: SPEED, unit: "m/s" },
    { symbol: "θ", label: "Ramp angle", value: 20, unit: "°" },
    { symbol: "h", label: "Ramp and platform height", value: HEIGHT, unit: "m" },
  ],
  target: { symbol: "d", label: "Landing distance", result: "Landed at", check: "firstTouchInZone", axis: "x", none: "did not land" },
  note: "Distances go from the end of the ramp to the first touch.",
  hint: {
    idea: "Less gravity means a longer flight. But climbing the ramp costs the car some speed, so first find how fast it is at the end of the ramp.",
    formula: ["v² = v₀² − 2 · g · h", "d = v² · sin(2θ) ÷ g", "so  g = v₀² · sin(2θ) ÷ (d + 2 · h · sin(2θ))"],
  },
  look: {
    view: { x: [-13, 44], y: [0, 7] },
    paint: [{ as: "goal", x: ZONE, y: HEIGHT, z: [-2, 2] }],
    rulers: [
      { axis: "x", from: 0, to: 32, every: 4, minor: 1, at: [HEIGHT, 2.03] },
      { axis: "y", from: 0, to: 6, every: 2, minor: 1, at: [0, 2.03] },
    ],
    // After a short jump the car skids on into the zone, which would look like a win.
    marks: "landing",
    seeThrough: ["glass"],
  },
} satisfies GameMission;
