import { afterEach, expect } from "vitest";
import { defaultSettings, toSteps, type ParamName, type Settings } from "../../src/sim/params.ts";
import { Runner, type PlayableMission } from "../../src/sim/runner.ts";
import { stepsIn } from "../../src/sim/step.ts";
import { SimWorld, type Mission, type MissionObject } from "../../src/sim/world.ts";

const open: { free(): void }[] = [];
afterEach(() => {
  for (const item of open.splice(0)) item.free();
});

/** Frees it after the test. */
export function track<T extends { free(): void }>(item: T): T {
  open.push(item);
  return item;
}

/** Builds a world that is freed after the test. Settings are real values, not steps. */
export function create(objects: readonly MissionObject[], values: Partial<Settings> = {}): SimWorld {
  return track(new SimWorld({ objects }, settingsOf(values)));
}

/** Plays a mission until it has passed or failed. */
export function play(mission: PlayableMission, values: Partial<Settings> = {}): Runner {
  const runner = track(new Runner(mission, settingsOf(values)));
  runner.start();
  while (runner.state === "running") runner.step();
  return runner;
}

export function settingsOf(values: Partial<Settings>): Settings {
  const steps = Object.entries(values).map(([name, value]) => [name, toSteps(name as ParamName, value)]);
  return { ...defaultSettings(), ...Object.fromEntries(steps) };
}

export function bodyOf(world: SimWorld, id: string) {
  const body = world.bodies.get(id);
  if (!body) throw new Error(`no object "${id}"`);
  return body;
}

/** How many steps that takes. Tests say how long they last, so they do not depend on the step. */
export const seconds = stepsIn;

export function run(world: SimWorld, steps: number): void {
  for (let i = 0; i < steps; i++) world.step();
}

export const movingBodies = (world: SimWorld) => [...world.bodies.values()].filter((body) => body.isDynamic());

// A turn of 20 degrees about z, so the floor rises towards +x.
export const SLOPE = [0, 0, 0.17364817766693033, 0.984807753012208] as const;
export const SIN_20 = 0.3420201433256687;
export const COS_20 = 0.9396926207859084;

export const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Flat ground, a smooth curve of radius 10 m, then straight up at 20 degrees to a height of 2 m. */
export function ramp(): Extract<MissionObject, { type: "track" }> {
  const [radius, degrees, pieces] = [10, 20, 100];
  const profile: [number, number][] = [[-60, 0]];
  for (let i = 0; i <= pieces; i++) {
    const angle = radians((degrees * i) / pieces);
    profile.push([radius * Math.sin(angle), radius * (1 - Math.cos(angle))]);
  }
  const [x, y] = profile.at(-1)!;
  profile.push([x + (2 - y) / Math.tan(radians(degrees)), 2]);
  return { id: "ramp", type: "track", position: [0, 0, 0], profile, width: 6 };
}

export const floor: MissionObject = { id: "floor", type: "box", position: [0, -0.5, 0], size: [200, 1, 200] };

/** A bit of everything: a stack, a slope, fast objects, spinning, a car, and hits between them. */
export const busyYard: Mission = {
  objects: [
    floor,
    { id: "slope", type: "box", position: [6, 0.5, 0], rotation: SLOPE, size: [6, 0.4, 6] },
    { id: "crate-1", type: "box", position: [0, 0.5, 0], size: [1, 1, 1], mass: 60 },
    { id: "crate-2", type: "box", position: [0.1, 1.5, 0.1], size: [1, 1, 1], mass: 45 },
    { id: "crate-3", type: "box", position: [0.2, 2.5, 0], size: [1, 1, 1], mass: 30 },
    { id: "ball", type: "ball", position: [-8, 1, 0.2], radius: 0.25, mass: 7, velocity: [14, 2, 0], fast: true },
    { id: "drum", type: "cylinder", position: [6, 4, 0.5], radius: 0.3, height: 0.9, mass: 20 },
    { id: "slider", type: "box", position: [0, 0.2, 6], size: [1, 0.4, 1], mass: 10, velocity: [9, 0, -5] },
    { id: "car", type: "car", position: [-9, 0.8, -2], rotation: [0, -0.17364817766693033, 0, 0.984807753012208], launchSpeed: 9, motorForce: 2000 },
  ],
};

/** Position and rotation of every object after every step. */
export function record(world: SimWorld, steps: number): number[][] {
  return Array.from({ length: steps }, () => {
    world.step();
    return [...world.bodies.values()].flatMap((body) => {
      const { x, y, z } = body.translation();
      const turn = body.rotation();
      return [x, y, z, turn.x, turn.y, turn.z, turn.w];
    });
  });
}

/** The first step where two recordings differ in any digit, or "none". */
export function firstDifference(a: number[][], b: number[][]): number | "none" {
  expect(a.length).toBe(b.length);
  const step = a.findIndex((row, i) => row.some((value, k) => !Object.is(value, b[i]?.[k])));
  return step === -1 ? "none" : step;
}
