import type { PlayableMission } from "../src/sim/runner.ts";

/**
 * The scene of most test missions in tests/missions, chosen because the right answer is known: a crate
 * that slides in at `speed` stops after v² / (2 * friction * gravity) metres.
 */
export function slidingCrate(speed: number, mustStopBetween: readonly [from: number, to: number]): PlayableMission {
  return {
    objects: [
      { id: "floor", type: "box", position: [0, -0.5, 0], size: [80, 1, 24] },
      { id: "crate", type: "box", position: [0, 0.25, 0], size: [1, 0.5, 1], mass: 60, velocity: [speed, 0, 0] },
    ],
    zones: { target: { x: mustStopBetween } },
    pass: { type: "restsInZone", object: "crate", zone: "target", seconds: 0.5 },
    timeLimit: 10,
  };
}
