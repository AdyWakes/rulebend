import type { GameMission } from "../sim/mission.ts";

const [DROP, WALL, LAMP, RADIUS] = [5, 3, 4, 0.15];
/** The ground is a little lower than the plate, so that the heights above the plate are round numbers. */
const GROUND = -0.15;
const WALL_X = 1.3;

/** x = 0 is the middle of the plate, and y = 0 is where the bottom of the ball bounces. */
export default {
  id: "over-the-wall",
  title: "Over the Wall",
  goal: "Bounce the ball between the wall and the lamp without touching either",
  objects: [
    { id: "floor", type: "box", position: [0, GROUND - 0.5, 0], size: [60, 1, 24] },
    // Tilted by 6 degrees, so the ball bounces towards the wall. At 10 degrees so much of the speed went
    // sideways that h₂ = e² h₁ gave a losing answer. The height lets the ball fall exactly DROP.
    { id: "plate", type: "box", position: [0, -0.02596394, 0], rotation: [0, 0, -0.05233595624294383, 0.9986295347545738], size: [1.2, 0.05, 1.2] },
    // Just past the top of the lowest good bounce, so a ball that is too low says so before it hits.
    { id: "wall", type: "box", position: [WALL_X, (WALL + GROUND) / 2, 0], size: [0.1, WALL - GROUND, 3] },
    { id: "lamp", type: "box", position: [WALL_X, LAMP + 0.1, 0], size: [0.4, 0.2, 0.4] },
    // It only holds the lamp. No ball gets there.
    { id: "lamp-arm", type: "box", position: [WALL_X, LAMP + 0.25, -0.9], size: [0.08, 0.1, 2] },
    { id: "lamp-post", type: "box", position: [WALL_X, (LAMP + 0.3 + GROUND) / 2, -1.85], size: [0.1, LAMP + 0.3 - GROUND, 0.1] },
    // So deep that a ball which lands in it stays in it, although it bounces back to half its height.
    { id: "bucket-left", type: "box", position: [1.98, GROUND + 0.9, 0], size: [0.04, 1.8, 0.68] },
    { id: "bucket-right", type: "box", position: [2.52, GROUND + 0.9, 0], size: [0.04, 1.8, 0.68] },
    { id: "bucket-back", type: "box", position: [2.25, GROUND + 0.9, -0.32], size: [0.5, 1.8, 0.04] },
    { id: "bucket-front", type: "box", position: [2.25, GROUND + 0.9, 0.32], size: [0.5, 1.8, 0.04] },
    { id: "ball", type: "ball", position: [0, DROP + RADIUS, 0], radius: RADIUS, mass: 5 },
  ],
  zones: { behind: { x: [WALL_X + 0.05, 7] }, bucket: { x: [1.99, 2.51], y: [GROUND - 0.1, 1.6] } },
  pass: [
    // The centre of the ball: one radius above the wall, and one below the lamp.
    { type: "heightBetween", object: "ball", above: WALL + RADIUS, below: LAMP - RADIUS },
    { type: "firstTouchInZone", object: "ball", zone: "behind", ignore: ["plate", "lamp"] },
  ],
  hazards: [
    { object: "ball", touching: "wall", sentence: "Touched the wall" },
    { object: "ball", touching: "lamp", sentence: "Touched the lamp" },
  ],
  timeLimit: 8,
  sliders: { bounciness: { unlocked: true } },
  sliderTarget: 1,
  bonus: { type: "firstTouchInZone", object: "ball", zone: "bucket", ignore: ["plate"], goal: "Land in the bucket" },
  why: "The ball keeps the share e of its speed, and so the share e² of its height.",
  data: [
    { symbol: "h₁", label: "Drop height", value: DROP, unit: "m" },
    { label: "Top of the wall", value: WALL, unit: "m" },
    { label: "Bottom of the lamp", value: LAMP, unit: "m" },
    { label: "Ball, across", value: 2 * RADIUS, unit: "m" },
  ],
  // For the bottom of the ball, like the drop height.
  target: { symbol: "h₂", label: "Bounce height", result: "Bounced to", check: "heightBetween", axis: "y", shift: -RADIUS, none: "no bounce" },
  note: "Heights go from the plate to the bottom of the ball.",
  hint: {
    idea: "Bounciness e is the share of its speed that the ball keeps. Height grows with the square of the speed, so the ball keeps the share e² of its height.",
    formula: ["h₂ = e² · h₁", "so  e = √(h₂ ÷ h₁)"],
  },
  look: {
    view: { x: [-1.4, 3], y: [GROUND, 5.5] },
    paint: [{ as: "goal", x: [WALL_X - 0.2, WALL_X + 0.2], y: [WALL, LAMP], z: [-0.2, 0.2] }],
    rulers: [{ axis: "y", from: 0, to: 5, every: 1, minor: 0.25, at: [-1, 0] }],
    stripes: { wall: "top", lamp: "bottom" },
    seeThrough: ["bucket-front"],
  },
} satisfies GameMission;
