import { readdirSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MISSIONS } from "../../src/missionOrder.ts";
import longJump from "../../src/missions/long-jump.ts";
import onTheLine from "../../src/missions/on-the-line.ts";
import overTheWall from "../../src/missions/over-the-wall.ts";
import { checksOf, watch, type Verdict } from "../../src/sim/checks.ts";
import type { GameMission } from "../../src/sim/mission.ts";
import { PARAMS, toSteps, type ParamName, type Settings } from "../../src/sim/params.ts";
import { Runner } from "../../src/sim/runner.ts";
import { loadPhysics } from "../../src/sim/world.ts";
import { outcomeOf, targetRange } from "../../src/sim/target.ts";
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
    atDefault: "2.8 m too low",
    wins: [0.8, 0.87],
    below: "3 cm too low",
    above: "Less than 1 cm too high",
    bonus: [0.81, 0.83],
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
    for (const bounciness of all.filter((value) => value < 0.8 || value > 0.87)) {
      const { runner } = follow(bounciness);
      expect([bounciness, runner.state, runner.hit?.sentence]).toEqual([bounciness, "failed", bounciness < 0.8 ? "Touched the wall" : "Touched the lamp"]);
      // The lamp can stop a ball inside the target. "35 cm from the middle" would sound like a win.
      expect(outcomeOf(overTheWall, runner)[1]).not.toContain("middle");
    }
  });

  it("no winning setting is reported as a touch", () => {
    for (const bounciness of all.filter((value) => value >= 0.8 && value <= 0.87)) {
      const { runner } = follow(bounciness);
      expect([bounciness, runner.state, runner.hit]).toEqual([bounciness, "passed", undefined]);
    }
  });

  it.each([0.81, 0.82, 0.83])("a ball that lands in the bucket stays in it, bounciness %d", (bounciness) => {
    const { path } = follow(bounciness);
    const [left, right, rim] = [2, 2.5, 1.65];
    const entered = path.findIndex(({ x, y }) => x > left && x < right && y < rim);
    expect(entered).toBeGreaterThan(0);
    for (const { x, y } of path.slice(entered)) {
      expect(x > left && x < right && y < rim).toBe(true);
    }
  });
});

/** The value behind a letter, taken from what the data panel shows and from nowhere else. */
const shown = (mission: GameMission, symbol: string): number => {
  const datum = mission.data.find((one) => one.symbol === symbol);
  if (!datum) throw new Error(`"${mission.id}" does not show ${symbol}`);
  return "slider" in datum ? PARAMS[datum.slider].default / PARAMS[datum.slider].stepsPerUnit : datum.value;
};
const sin = (degrees: number) => Math.sin((degrees * Math.PI) / 180);

/** The formula in the hint of every mission, for a result of `aim`. A new mission has to add its own. */
const formulas: Record<string, (value: (symbol: string) => number, aim: number) => number> = {
  "long-jump": (value, d) => (value("v₀") ** 2 * sin(2 * value("θ"))) / (d + 2 * value("h") * sin(2 * value("θ"))),
  "on-the-line": (value, d) => value("v") ** 2 / (2 * value("g") * d),
  "over-the-wall": (value, h2) => Math.sqrt(h2 / value("h₁")),
};

describe.each([...MISSIONS])("$id can be calculated", (mission) => {
  const slider = Object.entries(mission.sliders).find(([, { unlocked }]) => unlocked)![0] as ParamName;
  const { from, to, middle } = targetRange(mission);

  it("the textbook formula, with the data shown and aimed at the middle of the target, wins", () => {
    const formula = formulas[mission.id];
    if (!formula) throw new Error(`"${mission.id}" needs its formula in this test`);
    const exact = formula((symbol) => shown(mission, symbol), middle);
    const steps = toSteps(slider, exact);
    const runner = track(new Runner(mission, { ...settingsOf({}), [slider]: steps }));
    runner.start();
    while (runner.state === "running") runner.step();
    console.log(`${mission.id}: formula ${exact.toFixed(3)}, slider ${steps / PARAMS[slider].stepsPerUnit}, ${runner.state}, ${outcomeOf(mission, runner).join(", ")}`);
    expect(runner.state).toBe("passed");
  });

  it("shows a value for every letter of the formula, and never the answer", () => {
    expect(mission.hint.formula.length).toBeGreaterThan(0);
    const texts = [mission.goal, mission.note, mission.hint.idea, ...mission.hint.formula, ...mission.data.map((datum) => ("slider" in datum ? "" : `${datum.label} ${datum.value}`))];
    const { wins } = missions.find((one) => one.mission.id === mission.id)!;
    const numbers = texts.flatMap((text) => text.match(/\d+(\.\d+)?/g) ?? []).map(Number);
    expect(numbers.filter((number) => number >= wins[0] && number <= wins[1])).toEqual([]);
    expect(mission.data.some((datum) => "slider" in datum && datum.slider === slider)).toBe(false);
  });

  it("has a ruler that covers the target", () => {
    expect(mission.look.rulers.some((ruler) => ruler.axis === mission.target.axis && ruler.from <= 0 && ruler.to >= to && from >= 0)).toBe(true);
  });
});

describe("the data agrees with the objects", () => {
  it("long-jump: speed, angle and height", () => {
    const car = longJump.objects.find(({ id }) => id === "car")!;
    expect("launchSpeed" in car && car.launchSpeed).toBe(shown(longJump, "v₀"));
    const slopes = longJump.objects.flatMap((object) =>
      object.type === "track" ? object.profile.slice(1).map(([x, y], i) => (Math.atan2(y - object.profile[i]![1], x - object.profile[i]![0]) * 180) / Math.PI) : [],
    );
    expect(Math.max(...slopes)).toBeCloseTo(shown(longJump, "θ"), 1);
    const heights = longJump.objects.flatMap((object) => (object.type === "track" ? object.profile.map(([, y]) => y + object.position[1]) : []));
    expect(Math.max(...heights)).toBeCloseTo(shown(longJump, "h"), 3);
  });

  it("over-the-wall: the ball really falls the drop height, and heights start where it bounces", () => {
    const runner = track(new Runner(overTheWall, settingsOf({ bounciness: 0.82 })));
    const bottom = () => runner.world.bodies.get("ball")!.translation().y - 0.15;
    expect(bottom()).toBeCloseTo(shown(overTheWall, "h₁"), 5);
    runner.start();
    let lowest = Infinity;
    for (let i = 0; i < 300; i++) {
      runner.step();
      lowest = Math.min(lowest, bottom());
    }
    expect(Math.abs(lowest)).toBeLessThan(0.05);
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
