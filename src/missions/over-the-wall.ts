import type { GameMission } from "../sim/mission.ts";

/** x = 0 is the middle of the plate. All heights are above the ground. */
export default {
  id: "over-the-wall",
  title: "Over the Wall",
  goal: "Bounce the ball between the wall and the lamp without touching either",
  objects: [
    { id: "floor", type: "box", position: [0, -0.5, 0], size: [60, 1, 24] },
    // Tilted by 10 degrees, so the ball bounces towards the wall.
    { id: "plate", type: "box", position: [0, 0.13, 0], rotation: [0, 0, -0.08715574274765817, 0.9961946980917455], size: [1.2, 0.05, 1.2] },
    // Just past the top of the lowest good bounce, so a ball that is too low says so before it hits.
    { id: "wall", type: "box", position: [2.15, 1.5, 0], size: [0.1, 3, 3] },
    // 5 cm above the 4 m that count, so the ball fails before it can hit the lamp.
    { id: "lamp", type: "box", position: [2.15, 4.15, 0], size: [0.4, 0.2, 0.4] },
    // It only holds the lamp. No ball gets there.
    { id: "lamp-arm", type: "box", position: [2.15, 4.3, -0.9], size: [0.08, 0.1, 2] },
    { id: "lamp-post", type: "box", position: [2.15, 2.175, -1.85], size: [0.1, 4.35, 0.1] },
    // So deep that a ball which lands in it stays in it, although it bounces back to half its height.
    { id: "bucket-left", type: "box", position: [3.34, 0.9, 0], size: [0.04, 1.8, 0.68] },
    { id: "bucket-right", type: "box", position: [3.98, 0.9, 0], size: [0.04, 1.8, 0.68] },
    { id: "bucket-back", type: "box", position: [3.66, 0.9, -0.32], size: [0.6, 1.8, 0.04] },
    { id: "bucket-front", type: "box", position: [3.66, 0.9, 0.32], size: [0.6, 1.8, 0.04] },
    // Falls 5 m until it touches the plate.
    { id: "ball", type: "ball", position: [0, 5.31, 0], radius: 0.15, mass: 5 },
  ],
  zones: { behind: { x: [2.2, 7] }, bucket: { x: [3.35, 3.97], y: [-0.1, 1.75] } },
  pass: [
    // The centre of the ball: its radius of 15 cm above the wall of 3 m, and as far below 4 m.
    { type: "heightBetween", object: "ball", above: 3.15, below: 3.85 },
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
  why: "Each bounce keeps part of the energy. At 0.8 the ball keeps 64% of it, so it comes back to about 64% of the height.",
  look: {
    view: { x: [-1, 4.6], y: [0, 5.7] },
    paint: [{ as: "goal", x: [1.95, 2.35], y: [3, 4], z: [-0.2, 0.2] }],
    stripes: { wall: "top", lamp: "bottom" },
    seeThrough: ["bucket-front"],
  },
} satisfies GameMission;
