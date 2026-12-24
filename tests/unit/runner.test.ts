import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CAR, carIds } from "../../src/sim/car.ts";
import { MAX_STEPS_PER_FRAME, Runner, type PlayableMission } from "../../src/sim/runner.ts";
import type { Settings } from "../../src/sim/params.ts";
import { FIXED_STEP } from "../../src/sim/step.ts";
import { loadPhysics, type MissionObject } from "../../src/sim/world.ts";
import { SLOPE, busyYard, floor, play, ramp, seconds, settingsOf, track } from "./simHelpers.ts";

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

describe("hazards", () => {
  const post: MissionObject = { id: "post", type: "box", position: [3, 0.5, 0], size: [0.2, 1, 1] };
  const hazards = [{ object: "crate", touching: "post", sentence: "Touched the post" }];
  /** The crate passes after 1 m, and hits the post after 2.4 m. */
  const pushed = (distance: number): PlayableMission => ({
    ...slide,
    objects: [...slide.objects, post],
    pass: { type: "movesAway", object: "crate", distance },
    hazards,
  });

  it("a touch fails the run at once and says how close it was", () => {
    const runner = started(pushed(4));
    finish(runner);
    expect(runner.state).toBe("failed");
    expect(runner.hit).toEqual(hazards[0]);
    expect(runner.miss!.sentence).toBe("Moved 1.6 m too little");
    expect(runner.world.touches("crate").some(({ object }) => object === "post")).toBe(true);
  });

  it("a touch fails the run even if the checks have nothing to complain about", () => {
    const runner = started({ ...pushed(4), pass: { type: "staysStill", object: "crate", within: 20 } });
    finish(runner);
    expect([runner.state, runner.miss]).toEqual(["failed", { by: 0, sentence: "Touched the post" }]);
  });

  it("a touch after the mission has passed changes nothing", () => {
    const runner = started(pushed(1));
    while (runner.world.steps < seconds(slide.timeLimit)) runner.step();
    expect([runner.state, runner.hit, runner.miss]).toEqual(["passed", undefined, undefined]);
  });

  it("a touch after the run has failed is still noted, and a reset forgets it", () => {
    // Too far to the side from the first bounce on: failed in the air, long before the post.
    const runner = started({ ...pushed(4), pass: { type: "heightBetween", object: "crate", above: -2, below: -1 } });
    const stateBefore: string[] = [];
    while (!runner.hit && runner.world.steps < seconds(slide.timeLimit)) {
      stateBefore.push(runner.state);
      runner.step();
    }
    expect(runner.hit).toEqual(hazards[0]);
    expect(runner.state).toBe("failed");
    runner.reset();
    expect([runner.state, runner.hit, runner.miss]).toEqual(["ready", undefined, undefined]);
  });

  it("rejects a hazard that does not exist", () => {
    expect(() => new Runner({ ...pushed(4), hazards: [{ ...hazards[0]!, touching: "pots" }] }, settingsOf({}))).toThrow('there is no object "pots"');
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

/*
 * Something can be slow for a moment and still be far from finished. At gravity 0.1, the weakest there
 * is, a turning point lasts longest: the slowest of these stay below 1 cm/s for more than 10 seconds.
 */
describe("a run never ends early", () => {
  /** Never passes and never fails before the time is up, so only an early end can stop the run. */
  const never = (object: string) => ({ type: "movesAway", object, distance: 1000 }) as const;
  /** Would pass if a turning point counted as rest. */
  const rests = (object: string, time: number) => ({ type: "restsInZone", object, zone: "everywhere", seconds: time }) as const;
  const zones = { everywhere: {} };

  /** Must play to the time limit, and must not win by resting on the way. */
  const playsOn = (mission: Omit<PlayableMission, "pass">, values: Partial<Settings>, id: string, prepare?: (runner: Runner) => void) => {
    for (const pass of [never(id), rests(id, 1), rests(id, 0.5)]) {
      const runner = ready({ ...mission, zones, pass }, { airDensity: 0, ...values });
      prepare?.(runner);
      runner.start();
      finish(runner);
      const what = `${JSON.stringify(values)} ${JSON.stringify(pass)}`;
      expect({ what, state: runner.state, steps: runner.world.steps }).toEqual({ what, state: "failed", steps: seconds(mission.timeLimit) });
      expect(runner.miss?.sentence).toMatch(/^Out of time, /);
    }
  };

  it.each([
    { degrees: 15, gravity: 9.8 }, // mission 9
    { degrees: 15, gravity: 0.1 },
    { degrees: 5, gravity: 0.1 },
    { degrees: 1, gravity: 0.1 },
  ])("a pendulum at the top of its swing: $degrees° at gravity $gravity", ({ degrees, gravity }) => {
    const angle = (degrees * Math.PI) / 180;
    const [x, y] = [4 * Math.sin(angle), -4 * Math.cos(angle)];
    const objects: MissionObject[] = [
      { id: "pivot", type: "box", position: [0, 0, 0], size: [0.1, 0.1, 0.1] },
      { id: "ball", type: "ball", position: [x, y, 0], radius: 0.35, mass: 100 },
    ];
    // It hangs on a rigid rod, 4 m long. One swing takes 40 s at gravity 0.1.
    playsOn({ objects, yard: {}, timeLimit: 50 }, { gravity }, "ball", ({ world }) => {
      const rod = RAPIER.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: -x, y: -y, z: 0 });
      world.physics.createImpulseJoint(rod, world.bodies.get("pivot")!, world.bodies.get("ball")!, true);
    });
  });

  it("a ball at the highest point of its flight at gravity 0.1", () => {
    const ball: MissionObject = { id: "ball", type: "ball", position: [0, 1, 0], radius: 0.25, mass: 1, velocity: [0, 0.5, 0] };
    const mission = { objects: [floor, ball], timeLimit: 9 }; // the top is at 5 s, the landing after 10 s
    playsOn(mission, { gravity: 0.1 }, "ball");
    // Even if the goal asks for a very short rest.
    const { state, world } = play({ ...mission, zones, pass: rests("ball", 0.1) }, { gravity: 0.1, airDensity: 0 });
    expect([state, world.steps]).toEqual(["failed", seconds(9)]);
  });

  it.each([1, 2, 5])("a ball that rolls up a slope of %d° and turns round, at gravity 0.1", (gravityAngle) => {
    for (const hollow of [false, true]) {
      const ball: MissionObject = { id: "ball", type: "ball", position: [0, 0.25, 0], radius: 0.25, mass: 1, hollow, velocity: [-0.02, 0, 0] };
      playsOn({ objects: [floor, ball], timeLimit: 40 }, { gravity: 0.1, gravityAngle }, "ball");
    }
  });

  it("resting objects that wait for a later wind change", () => {
    const blown: MissionObject = { ...crate, drag: { coefficient: 1.05, area: 1 } };
    for (const windChanges of [[{ at: 8, wind: 30 }], [{ at: 0, wind: 5 }, { at: 4, wind: 0 }, { at: 8, wind: -30 }]]) {
      const mission = { objects: [floor, blown], windChanges, timeLimit: 12 };
      const { state, world } = play({ ...mission, pass: { type: "movesAway", object: "crate", distance: 2 } });
      expect(state).toBe("passed");
      expect(world.steps).toBeGreaterThan(seconds(8));
      // The other way round: a crate that has to stay must not win before the gust has come.
      const stays = play({ ...mission, pass: { type: "staysStill", object: "crate", within: 0.1 } });
      expect(stays.state).toBe("failed");
      expect(stays.world.steps).toBeGreaterThan(seconds(8));
    }
  });

  it("resting objects that wait for a timed gate, until it has closed", () => {
    const pass = { type: "inZoneDuringTime", object: "crate", zone: "goal", from: 5.3, to: 6 } as const;
    const { state, miss, world } = play({ ...slide, objects: [floor, crate], pass, timeLimit: 20 });
    expect([state, miss?.sentence]).toEqual(["failed", "5.0 m short"]);
    expect(world.steps).toBeGreaterThan(seconds(6));
    expect(world.steps).toBeLessThan(seconds(7.1)); // but it does not wait for the time limit
  });

  it("but it does end when everything really rests, also where the engine trembles", () => {
    const stack = [0, 1, 2, 3, 4, 5].map((i): MissionObject => ({ ...crate, id: `crate-${i}`, position: [0.05 * i, 0.5 + i, 0.03 * i], mass: 60 - 8 * i }));
    const roof = [-1.15, 1.15].map((x): MissionObject => ({ id: `roof ${x}`, type: "box", position: [x, -0.5, 0], size: [2, 1, 4] }));
    const beachBall: MissionObject = {
      id: "ball", type: "ball", position: [-1.5, 0.25, 0], radius: 0.25, mass: 0.15, hollow: true, velocity: [1, 0, 0], drag: { coefficient: 0.47, area: 0.196 },
    };
    const slope: MissionObject = { id: "slope", type: "box", position: [0, 0, 0], rotation: SLOPE, size: [30, 0.4, 8] };
    const lockedCar: MissionObject = { id: "car", type: "car", position: [-0.342, 0.94, 0], rotation: SLOPE, lockedWheels: true };
    const scenes: { name: string; objects: MissionObject[]; id: string; values?: Partial<Settings> }[] = [
      { name: "a stack of 6", objects: [floor, ...stack], id: "crate-5" },
      { name: "a parked car", objects: [floor, { id: "car", type: "car", position: [0, CAR.rideHeight, 0] }], id: "car" },
      { name: "a car with locked wheels on a slope", objects: [slope, lockedCar], id: "car", values: { friction: 1.2 } },
      { name: "a beach ball in a gap", objects: [...roof, beachBall], id: "ball" },
    ];
    for (const { name, objects, id, values } of scenes) {
      const mission = { objects, zones, timeLimit: 60 };
      expect(play({ ...mission, pass: rests(id, 1) }, values).state, name).toBe("passed");
      expect(play({ ...mission, pass: never(id) }, values).world.steps, name).toBeLessThan(seconds(10));
    }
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
