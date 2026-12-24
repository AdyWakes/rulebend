import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CAR, carIds } from "../../src/sim/car.ts";
import { MAX_STEPS_PER_FRAME, Runner, type PlayableMission } from "../../src/sim/runner.ts";
import type { Settings } from "../../src/sim/params.ts";
import { FIXED_STEP } from "../../src/sim/step.ts";
import { loadPhysics, type MissionObject } from "../../src/sim/world.ts";
import { busyYard, floor, play, ramp, seconds, settingsOf, track } from "./simHelpers.ts";

vi.setConfig({ testTimeout: 30_000 });
beforeAll(loadPhysics);

const ready = (mission: PlayableMission, values: Partial<Settings> = {}) => track(new Runner(mission, settingsOf(values)));
const started = (mission: PlayableMission, values: Partial<Settings> = {}) => {
  const runner = ready(mission, values);
  runner.start();
  return runner;
};

const finish = (runner: Runner) => {
  while (runner.state === "running") runner.step();
};

const crate: MissionObject = { id: "crate", type: "box", position: [0, 0.5, 0], size: [1, 1, 1], mass: 60 };
/** A crate that slides v²/2μg = 5.4 m. It has to come to rest between 5 and 6 m. */
const slide: PlayableMission = {
  objects: [floor, { ...crate, velocity: [8, 0, 0] }],
  zones: { goal: { x: [5, 6] } },
  pass: { type: "restsInZone", object: "crate", zone: "goal", seconds: 1 },
  timeLimit: 6,
};

/*
 * The proof that only the number of steps counts. This mission has everything in it that could
 * depend on timing: a car that jumps and locks its wheels when it lands (mission 11), gusts that
 * begin and end at set times (missions 5 and 6), crates and a ball that the wind moves, and hits.
 */
describe("the same result however the frames fall", () => {
  const start = ramp();
  const end = start.profile.at(-1)![0] - 16;
  const everything: PlayableMission = {
    objects: [
      { ...floor, position: [0, -0.51, 0] },
      { ...start, position: [-16, 0, 0] },
      { id: "platform", type: "box", position: [end + 28, 1.5, 0], size: [16, 1, 6] },
      { id: "car", type: "car", position: [-28, CAR.rideHeight, 0], launchSpeed: 16, lockWheelsOnTouching: "platform" },
      { ...crate, position: [-10, 0.49, 6], drag: { coefficient: 1.05, area: 1 } },
      { id: "top crate", type: "box", position: [-10, 1.49, 6.1], size: [1, 1, 1], mass: 20, drag: { coefficient: 1.05, area: 1 } },
      { id: "beach-ball", type: "ball", position: [-16, 0.24, 6], radius: 0.25, mass: 0.15, hollow: true, drag: { coefficient: 0.47, area: 0.196 } },
    ],
    windChanges: [{ at: 0.7, wind: 28 }, { at: 1.9, wind: -12.5 }, { at: 3.31, wind: 0 }],
    zones: { platform: { x: [end + 20, end + 36], y: [2, 4] } },
    pass: [
      { type: "restsInZone", object: "car", zone: "platform", seconds: 1 },
      { type: "movesAway", object: "beach-ball", distance: 3 },
    ],
    timeLimit: 8,
    yard: { x: [-40, 40] },
  };
  const wins = { gravity: 7, friction: 1 };
  const loses = { gravity: 7, friction: 0.6 };

  /** What the screen does: how long each frame takes, and how fast the game runs in it. */
  type Frame = readonly [frameSeconds: number, speed: number];
  const steady = (fps: number, speed = 1) => (): Frame => [1 / fps, speed];
  /** A small random generator, so that the uneven frames are the same in every test run. */
  const uneven = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const screens: Record<string, () => (frame: number) => Frame> = {
    "30 fps": () => steady(30),
    "60 fps": () => steady(60),
    "144 fps": () => steady(144),
    "60 fps, slow motion x0.25": () => steady(60, 0.25),
    "144 fps, slow motion x0.1": () => steady(144, 0.1),
    "slow motion on and off": () => (frame) => [1 / 60, frame % 90 < 40 ? 0.25 : 1],
    // While paused the frames go on at speed 0. After a hidden tab, one frame takes 40 seconds.
    "paused 3 times": () => (frame) => [1 / 60, [50, 130, 210].some((at) => frame >= at && frame < at + 60) ? 0 : 1],
    "tab hidden for 40 s": () => (frame) => [frame === 100 ? 40 : 1 / 60, 1],
    "uneven frames, 4 to 60 ms": () => {
      const random = uneven(7);
      return () => [0.004 + 0.056 * random(), 1];
    },
    "slow device, 8 fps": () => steady(8),
    "all of it at once": () => {
      const random = uneven(99);
      return () => [0.004 + 0.12 * random() ** 3, [0, 0.1, 0.25, 1, 1, 1][Math.floor(random() * 6)]!];
    },
  };

  /** Notes the exact steps of the wheel lock and of the result, also when they fall inside a frame. */
  const watched = (mission: PlayableMission, values: Partial<Settings>) => {
    const runner = started(mission, values);
    const events = { locked: 0, decided: 0 };
    const step = runner.step.bind(runner);
    runner.step = () => {
      step();
      const joint = runner.world.physics.impulseJoints.getAll()[0]!;
      if (!events.locked && joint.type() === RAPIER.JointType.Fixed) events.locked = runner.world.steps;
      if (!events.decided && runner.state !== "running") events.decided = runner.world.steps;
    };
    return { runner, events };
  };

  /** Everything there is to know about a finished run. The checksum covers every recorded digit. */
  const summary = ({ runner, events }: ReturnType<typeof watched>) => {
    const { recording, state, miss } = runner;
    const hash = createHash("sha256");
    for (let step = 0; step <= recording.steps; step++) hash.update(recording.at(step));
    return { state, miss, ...events, steps: recording.steps, digits: hash.digest("hex").slice(0, 16) };
  };

  /** The reference: one step after the other, without any frames. */
  const plain = (mission: PlayableMission, values: Partial<Settings>) => {
    const run = watched(mission, values);
    while (run.runner.world.steps < seconds(mission.timeLimit)) run.runner.step();
    return summary(run);
  };

  const table: string[][] = [["Screen", "Frames", "Steps", "Wheels lock", "Decided", "Result", "Checksum of all positions"]];
  afterAll(() => {
    const widths = table[0]!.map((_, i) => Math.max(...table.map((row) => row[i]!.length)));
    const lines = table.map((row) => row.map((cell, i) => cell.padEnd(widths[i]!)).join("  "));
    lines.splice(1, 0, widths.map((width) => "-".repeat(width)).join("  "));
    console.log(`One mission with a wheel lock and 3 wind changes, played on different screens\n\n${lines.join("\n")}\n`);
  });
  const addLine = (name: string, frames: string, { state, miss, locked, decided, steps, digits }: ReturnType<typeof summary>) =>
    table.push([name, frames, `${steps}`, `step ${locked}`, `step ${decided}`, miss ? `${state}: ${miss.sentence}` : state, digits]);

  it.each([
    { name: "a winning run", values: wins, state: "passed" },
    { name: "a losing run", values: loses, state: "failed" },
  ])("$name", ({ values, state }) => {
    const expected = plain(everything, values);
    addLine("no frames, step by step", "-", expected);
    expect(expected.state).toBe(state);
    expect(expected.steps).toBe(seconds(everything.timeLimit));
    // The lock and all wind changes came before the result, or this would prove nothing about them.
    expect(expected.locked).toBeGreaterThan(seconds(1));
    expect(expected.locked).toBeLessThan(expected.decided);
    expect(seconds(3.31)).toBeLessThan(expected.decided);

    for (const [name, screen] of Object.entries(screens)) {
      const run = watched(everything, values);
      const { runner } = run;
      const nextFrame = screen();
      let frames = 0;
      while (runner.world.steps < expected.steps) {
        if (frames > 100_000) throw new Error("it never ended");
        runner.advance(...nextFrame(frames++));
      }
      expect(runner.world.physics.timestep).toBe(Math.fround(1 / 240)); // also in slow motion
      const result = summary(run);
      addLine(name, `${frames}`, result);
      expect(result, name).toEqual(expected);
    }
  });

  it("the comparison can fail: one slider step, one wind step or no lock changes the digits", () => {
    const { digits } = plain(everything, wins);
    expect(plain(everything, wins).digits).toBe(digits);
    expect(plain(everything, { ...wins, bounciness: 0.21 }).digits).not.toBe(digits);
    const oneStepLater = everything.windChanges!.map(({ at, wind }, i) => ({ at: i === 0 ? at + FIXED_STEP : at, wind }));
    expect(plain({ ...everything, windChanges: oneStepLater }, wins).digits).not.toBe(digits);
    const objects = everything.objects.map((object) => (object.type === "car" ? { ...object, lockWheelsOnTouching: "floor" } : object));
    expect(plain({ ...everything, objects }, wins).digits).not.toBe(digits);
  });

  it("a reset run repeats the first one, also when it was reset halfway", () => {
    const expected = plain(everything, wins);
    const run = watched(everything, wins);
    // Reset once before and once after the wheels lock, then play to the end.
    for (const steps of [seconds(1), seconds(4), expected.steps]) {
      while (run.runner.recording.steps < steps) run.runner.advance(1 / 60);
      if (steps === expected.steps) break;
      run.runner.reset();
      run.runner.start();
      Object.assign(run.events, { locked: 0, decided: 0 });
    }
    expect(summary(run)).toEqual(expected);
  });

  it("locks all four wheels in that mission, in the same step", () => {
    const runner = started(everything, wins);
    const seen: string[] = [];
    let firstTouch = 0;
    while (runner.state === "running") {
      runner.step();
      const kinds = runner.world.physics.impulseJoints.getAll().map((joint) => RAPIER.JointType[joint.type()]).join();
      if (seen.at(-1) !== kinds) seen.push(kinds);
      firstTouch ||= runner.world.touches("car").some(({ object }) => object === "platform") ? runner.world.steps : 0;
    }
    expect(seen).toEqual(["Revolute,Revolute,Revolute,Revolute", "Fixed,Fixed,Fixed,Fixed"]);
    expect(firstTouch).toBe(plain(everything, wins).locked);
  });
});

describe("advance", () => {
  it.each([
    { fps: 30, speed: 1, steps: 8 },
    { fps: 60, speed: 1, steps: 4 },
    { fps: 60, speed: 0.25, steps: 1 },
    { fps: 10, speed: 1, steps: 16 }, // it would need 24
    { fps: 1, speed: 1, steps: 16 },
  ])("plays $steps steps per frame at $fps fps and speed $speed", ({ fps, speed, steps }) => {
    const runner = started(slide);
    let played = 0;
    for (let frame = 0; frame < 30; frame++) {
      const now = runner.advance(1 / fps, speed);
      expect(Math.abs(now - steps)).toBeLessThanOrEqual(1); // rounding can move one step to the next frame
      played += now;
    }
    expect(Math.abs(played - 30 * steps)).toBeLessThanOrEqual(1);
  });

  it("drops the time that did not fit, instead of rushing to catch up", () => {
    const runner = started(slide);
    expect(runner.advance(5)).toBe(MAX_STEPS_PER_FRAME);
    expect(runner.advance(1 / 60)).toBeLessThanOrEqual(4);
  });

  it("does nothing when paused, before the start, or with a time that makes no sense", () => {
    const runner = ready(slide);
    expect(runner.advance(1)).toBe(0);
    runner.start();
    for (const [time, speed] of [[1 / 60, 0], [0, 1], [-1, 1], [NaN, 1], [1 / 60, NaN], [1 / 60, -1]] as const) {
      expect(runner.advance(time, speed)).toBe(0);
    }
    expect(runner.world.steps).toBe(0);
    expect(runner.advance(1 / 60)).toBeGreaterThan(0); // and it is not stuck
  });

  it("shows the rest of the scene after the result, which stays as it is", () => {
    const late = play({ ...slide, pass: { type: "movesAway", object: "crate", distance: 1 } });
    const [decided, x] = [late.world.steps, late.world.bodies.get("crate")!.translation().x];
    expect(late.state).toBe("passed");
    while (late.advance(1 / 60) > 0) expect(late.state).toBe("passed");
    expect(decided).toBeLessThan(seconds(0.2));
    expect(late.world.bodies.get("crate")!.translation().x).toBeGreaterThan(x + 4); // it slid on
    expect(late.world.steps).toBe(seconds(slide.timeLimit)); // and ends at the time limit
  });
});

describe("ready, running, passed, failed", () => {
  it("goes through the states of a winning and a losing run", () => {
    const runner = ready(slide);
    expect([runner.state, runner.miss]).toEqual(["ready", undefined]);
    runner.start();
    expect(runner.state).toBe("running");
    finish(runner);
    expect([runner.state, runner.miss]).toEqual(["passed", undefined]);

    runner.reset();
    expect([runner.state, runner.world.steps]).toEqual(["ready", 0]);
    runner.setSettings(settingsOf({ friction: 0.9 })); // 3.6 m
    runner.start();
    finish(runner);
    expect([runner.state, runner.miss?.sentence]).toEqual(["failed", "1.4 m short"]);

    runner.reset(); // keeps the sliders, forgets the result
    expect([runner.state, runner.miss]).toEqual(["ready", undefined]);
    runner.start();
    finish(runner);
    expect(runner.miss?.sentence).toBe("1.4 m short");
  });

  it("the player cannot touch the sliders during a run, or start it twice", () => {
    const runner = ready(slide);
    expect(() => runner.step()).toThrow("start");
    runner.start();
    expect(() => runner.start()).toThrow("running");
    expect(() => runner.setSettings(settingsOf({}))).toThrow("running");
    finish(runner);
    expect(() => runner.setSettings(settingsOf({}))).toThrow("passed");
  });

  it("resets a busy yard in under 100 ms", () => {
    const runner = started({ ...busyYard, pass: { type: "staysStill", object: "crate-1", within: 1 }, timeLimit: 60 });
    for (let i = 0; i < 100; i++) runner.step();
    const before = performance.now();
    runner.reset();
    expect(performance.now() - before).toBeLessThan(100);
  });
});

describe("the end of a run", () => {
  const thrown = (id: string, z: number, speed: number): MissionObject => ({ ...crate, id, position: [0, 0.5, z], velocity: [speed, 0, 0] });

  it("time runs out on the exact step", () => {
    const { state, miss, world } = play({ ...slide, timeLimit: 0.5 });
    expect([state, miss?.sentence]).toEqual(["failed", "Out of time, 1.7 m short"]);
    expect(world.steps).toBe(120);
  });

  it("everything lies still: it does not wait for the time limit", () => {
    const { world, miss } = play({ ...slide, timeLimit: 60 }, { friction: 0.9 });
    expect(miss?.sentence).toBe("1.4 m short");
    expect(world.steps * FIXED_STEP).toBeLessThan(8 / (0.9 * 9.8) + 1.1); // one second after it stopped
  });

  it("but it does wait while a wind change is still to come", () => {
    const pass = { type: "movesAway", object: "crate", distance: 2 } as const;
    const mission: PlayableMission = {
      objects: [floor, { ...crate, drag: { coefficient: 1.05, area: 1 } }], windChanges: [{ at: 4, wind: 30 }], pass, timeLimit: 10,
    };
    const { state, world } = play(mission);
    expect(state).toBe("passed");
    expect(world.steps).toBeGreaterThan(seconds(4));
  });

  it("and while something still sets off very slowly", () => {
    // The smallest push there is: 0.0012 m/s², from gravity 0.1 at 1 degree.
    const ball: MissionObject = { id: "ball", type: "ball", position: [0, 0.25, 0], radius: 0.25, mass: 1 };
    const pass = { type: "movesAway", object: "ball", distance: 0.05 } as const;
    expect(play({ objects: [floor, ball], pass, timeLimit: 15 }, { gravity: 0.1, gravityAngle: 1 }).state).toBe("passed");
  });

  it("an object that the goal needs leaves the yard, on any side", () => {
    const runs = [[40, 0, 0], [-40, 0, 0], [0, 0, 40], [0, 0, -40]] as const;
    for (const velocity of runs) {
      const { miss, world } = play({ ...slide, objects: [floor, { ...crate, velocity }], timeLimit: 60 }, { friction: 0.1 });
      expect(miss?.sentence).toMatch(/^Left the yard, /);
      expect(world.steps).toBeLessThan(seconds(3));
    }
    const small: MissionObject = { id: "floor", type: "box", position: [0, -0.5, 0], size: [2, 1, 2] };
    const { miss } = play({ ...slide, objects: [small, { ...crate, velocity: [4, 0, 0] }] });
    expect(miss?.sentence).toMatch(/^Left the yard, \d\.\d m short$/); // it fell off the edge of the world
  });

  it("other objects may leave", () => {
    const others = [thrown("crate", 0, 8), thrown("lost", 3, 40)];
    const mission: PlayableMission = { ...slide, objects: [floor, ...others] };
    const { state, world } = play(mission);
    expect(state).toBe("passed");
    while (world.steps < seconds(slide.timeLimit)) world.step();
    expect(world.bodies.get("lost")!.translation().x).toBeGreaterThan(30);
  });

  it("allInZone fails once too few are left, and not before", () => {
    const pass = { type: "allInZone", objects: ["a", "b", "c"], zone: "goal" } as const;
    const mission: PlayableMission = {
      ...slide, objects: [floor, thrown("a", -3, 8), thrown("b", 0, 8.2), thrown("c", 3, 60)], pass, timeLimit: 20,
    };
    expect(play(mission).miss?.sentence).toMatch(/^Left the yard, \d of 3 inside/);
    expect(play({ ...mission, pass: { ...pass, atLeast: 2 } }).state).toBe("passed");
  });

  it("a mission can have a yard of its own", () => {
    const { miss } = play({ ...slide, yard: { x: [-5, 4] } });
    expect(miss?.sentence).toMatch(/^Left the yard, /);
    expect(Math.abs(miss!.by - 1)).toBeLessThan(0.02); // one step at 4 m/s
  });
});

describe("the recording", () => {
  it("has every digit of every moving object at every step, from the start", () => {
    const runner = started({ ...busyYard, pass: { type: "staysStill", object: "drum", within: 0.5 }, timeLimit: 3 });
    const { recording, world } = runner;
    const now = () =>
      recording.ids.flatMap((id) => {
        const [p, r] = [world.bodies.get(id)!.translation(), world.bodies.get(id)!.rotation()];
        return [p.x, p.y, p.z, r.x, r.y, r.z, r.w];
      });
    expect(recording.ids).toEqual(["crate-1", "crate-2", "crate-3", "ball", "drum", "slider", ...carIds("car")]);
    const expected = [now()];
    while (runner.advance(1 / 240) > 0) expected.push(now());

    expect(recording.steps).toBe(seconds(3));
    expect(expected).toHaveLength(seconds(3) + 1);
    expected.forEach((numbers, step) => expect([...recording.at(step)]).toEqual(numbers));
    expect(() => recording.at(recording.steps + 1)).toThrow(RangeError);
    expect(() => recording.at(-1)).toThrow(RangeError);
  });

  it("of the last run survives a reset, and even freeing the world", () => {
    const runner = new Runner(slide, settingsOf({}));
    runner.start();
    finish(runner);
    const { recording } = runner;
    const [steps, last] = [recording.steps, [...recording.at(recording.steps)]];
    runner.reset();
    expect(runner.recording.steps).toBe(0);
    runner.start();
    runner.step();
    runner.free();
    expect(recording.steps).toBe(steps);
    expect([...recording.at(steps)]).toEqual(last);
  });
});
