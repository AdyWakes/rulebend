import { readdirSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MISSIONS } from "../../src/missionOrder.ts";
import longJump from "../../src/missions/long-jump.ts";
import onTheLine from "../../src/missions/on-the-line.ts";
import overTheWall from "../../src/missions/over-the-wall.ts";
import { checksOf, watch, type Verdict } from "../../src/sim/checks.ts";
import type { GameMission } from "../../src/sim/mission.ts";
import type { ParamName, Settings } from "../../src/sim/params.ts";
import { Runner } from "../../src/sim/runner.ts";
import { loadPhysics } from "../../src/sim/world.ts";
import { settingsOf, track } from "./simHelpers.ts";

vi.setConfig({ testTimeout: 30_000 });
beforeAll(loadPhysics);

/** Plays until the time limit, because a bonus can still be lost after the mission has passed. */
function playOn(mission: GameMission, values: Partial<Settings> = {}) {
  const runner = track(new Runner(mission, settingsOf(values)));
  const watcher = watch(mission.bonus, mission.zones, runner.world);
  let bonus: Verdict | undefined;
  runner.start();
  for (let last = -1; runner.world.steps > last; ) {
    last = runner.world.steps;
    runner.step();
    if (runner.world.steps > last) bonus ??= watcher.look();
  }
  bonus ??= watcher.finish();
  return { result: runner.miss?.sentence ?? runner.state, bonus: bonus === "passed" };
}

/*
 * `npm run solve` only complains about a mission that is broken. These say which answers are right, so
 * nobody can shift one by accident. Each range is [first, last] winning step, as the tester found it.
 */
interface Expected {
  readonly mission: GameMission;
  readonly slider: ParamName;
  readonly step: number;
  readonly atDefault: string;
  readonly wins: readonly [number, number];
  readonly below: string;
  readonly above: string;
  /** Where in the winning range the bonus is earned too. */
  readonly bonus: readonly [number, number];
}

const missions: Expected[] = [
  {
    mission: longJump,
    slider: "gravity",
    step: 0.1,
    atDefault: "5.7 m short",
    wins: [5.6, 7.4],
    below: "Less than 1 cm too far",
    above: "65 cm short",
    bonus: [6.7, 7.4],
  },
  {
    // The front stops after 144 / (19.6 * friction) metres.
    mission: onTheLine,
    slider: "friction",
    step: 0.01,
    atDefault: "24 cm too far",
    wins: [0.62, 0.73],
    below: "4 cm too far",
    above: "7 cm short",
    bonus: [0.66, 0.68],
  },
  {
    mission: overTheWall,
    slider: "bounciness",
    step: 0.01,
    atDefault: "2.7 m too low",
    wins: [0.81, 0.89],
    below: "2 cm too low",
    above: "5 cm too high",
    bonus: [0.83, 0.85],
  },
];

describe.each(missions)("$mission.id", ({ mission, slider, step, atDefault, wins, below, above, bonus }) => {
  const at = (value: number) => playOn(mission, { [slider]: Number(value.toFixed(2)) });

  it("fails with the default settings and says how close it was", () => {
    expect(playOn(mission).result).toBe(atDefault);
  });

  it("wins from the first to the last step of the range, and not one step further", () => {
    expect([wins[0] - step, ...wins, wins[1] + step].map((value) => at(value).result)).toEqual([below, "passed", "passed", above]);
  });

  it("gives the bonus for one part of the winning range only", () => {
    const steps = Math.round((wins[1] - wins[0]) / step);
    const values = Array.from({ length: steps + 1 }, (_, i) => Number((wins[0] + i * step).toFixed(2)));
    const earned = values.filter((value) => at(value).bonus);
    expect(earned).toEqual(values.filter((value) => value >= bonus[0] && value <= bonus[1]));
    expect(earned.length).toBeLessThan(values.length);
    expect(() => checksOf({ ...mission, pass: mission.bonus })).not.toThrow();
  });
});

describe("over-the-wall: a miss never looks like a win", () => {
  /** Plays until the time limit and notes everything the ball touches, in order. */
  const follow = (bounciness: number) => {
    const runner = track(new Runner(overTheWall, settingsOf({ bounciness })));
    const touched: string[] = [];
    const path: { x: number; y: number }[] = [];
    runner.start();
    for (let last = -1; runner.world.steps > last; ) {
      last = runner.world.steps;
      runner.step();
      touched.push(...runner.world.touches("ball").map(({ object }) => object).filter((id) => !touched.includes(id)));
      const { x, y } = runner.world.bodies.get("ball")!.translation();
      path.push({ x, y });
    }
    return { runner, touched, path };
  };
  const all = Array.from({ length: 96 }, (_, i) => i / 100);

  it("every losing setting touches the wall or the lamp, and says which", () => {
    for (const bounciness of all.filter((value) => value < 0.81 || value > 0.89)) {
      const { runner } = follow(bounciness);
      expect([bounciness, runner.state, runner.hit?.sentence]).toEqual([bounciness, "failed", bounciness < 0.81 ? "Touched the wall" : "Touched the lamp"]);
    }
  });

  it("no winning setting is reported as a touch", () => {
    for (const bounciness of all.filter((value) => value >= 0.81 && value <= 0.89)) {
      const { runner } = follow(bounciness);
      expect([bounciness, runner.state, runner.hit]).toEqual([bounciness, "passed", undefined]);
    }
  });

  it.each([0.83, 0.84, 0.85])("a ball that lands in the bucket stays in it, bounciness %d", (bounciness) => {
    const { path } = follow(bounciness);
    const [left, right, rim] = [3.36, 3.96, 1.8];
    const entered = path.findIndex(({ x, y }) => x > left && x < right && y < rim);
    expect(entered).toBeGreaterThan(0);
    for (const { x, y } of path.slice(entered)) {
      expect(x > left && x < right && y < rim).toBe(true);
    }
  });
});

it("the painted goal is exactly where the checks look for it", () => {
  const goalOf = ({ look }: GameMission) => look.paint.find(({ as }) => as === "goal")!;
  expect(goalOf(longJump).x).toEqual(longJump.zones.painted.x);
  expect(goalOf(onTheLine).x).toEqual(onTheLine.zones.lines.x);
  const gap = overTheWall.pass.find((check) => check.type === "heightBetween")!;
  const radius = 0.15;
  const [bottom, top] = goalOf(overTheWall).y as readonly [number, number];
  expect(bottom).toBeCloseTo(gap.above! - radius, 10);
  expect(top).toBeCloseTo(gap.below! + radius, 10);
});

it("the game plays every mission there is", () => {
  const files = readdirSync("src/missions").filter((name) => name.endsWith(".ts"));
  expect(MISSIONS.map(({ id }) => `${id}.ts`).sort()).toEqual(files.sort());
});

it("every curve in a mission is smooth and wide enough for the car, see limit 6 in PLAN.md section 14", () => {
  for (const { mission } of missions) {
    for (const object of mission.objects) {
      if (object.type !== "track") continue;
      expect(object.width).toBeGreaterThanOrEqual(3);
      const angles = object.profile.slice(1).map(([x, y], i) => (Math.atan2(y - object.profile[i]![1], x - object.profile[i]![0]) * 180) / Math.PI);
      for (const [i, angle] of angles.slice(1).entries()) expect(Math.abs(angle - angles[i]!)).toBeLessThan(0.25);
    }
  }
});
