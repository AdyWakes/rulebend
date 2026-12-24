import { execFile } from "node:child_process";
import { constants, setPriority } from "node:os";
import { describe, expect, it, vi } from "vitest";
import type { MissionFile } from "../../src/sim/mission.ts";
import { toValue, type ParamName, type Settings } from "../../src/sim/params.ts";
import { rangesOf, shareOf, sweepMission, testMission, type Attempt, type Play, type Report } from "../../tools/missionTester.ts";
import { slidingCrate } from "../slidingCrate.ts";

/*
 * Some of these play thousands of runs on every core, so the other tests go first. CI has only a few
 * cores and needs much longer than the laptop.
 */
setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
vi.setConfig({ testTimeout: 240_000 });

/** The winning ranges of a sweep in real values, slider by slider. */
const ranges = (report: Report, sweep: number) =>
  Object.fromEntries(
    report.sweeps[sweep]!.sliders.map((slider) => [
      slider,
      rangesOf(report.sweeps[sweep]!, slider).map((range) => range.map((steps) => toValue(slider, steps))),
    ]),
  );

/*
 * The missions in tests/missions are not part of the game. The comment in each file says which
 * range has to win, worked out from the formula and not read off the tester.
 */
describe("the test missions", () => {
  const test = (name: string) => testMission(`tests/missions/${name}.ts`);

  it("a good mission: the exact winning range, and nothing to complain about", async () => {
    const report = await test("good");
    expect(ranges(report, 0)).toEqual({ friction: [[0.62, 0.73]] });
    expect(shareOf(report.sweeps[0]!)).toBe(12 / 151);
    expect(report).toMatchObject({ defaultMiss: "24 cm too far", fewest: 1, unexpected: [], errors: [], warnings: [] });
    // Every step was tried, and each one twice.
    expect(report.sweeps).toHaveLength(1);
    expect(report.sweeps[0]).toMatchObject({ tried: 151, complete: true });
    expect(report).toMatchObject({ repeated: 152, different: 0 });
  });

  it("a gap in the winning range: two ranges, not one big one", async () => {
    const report = await test("good-with-a-gap");
    expect(ranges(report, 0)).toEqual({ wind: [[-30, -26.5], [26.5, 30]] });
    expect(shareOf(report.sweeps[0]!)).toBe(16 / 121); // the gap does not count
    expect(report).toMatchObject({ errors: [], warnings: [] });
  });

  it("a mission that needs two sliders: every pair is tried", async () => {
    const report = await test("good-with-two-sliders");
    expect(report.sweeps.map(({ wins, tried, complete }) => [wins.length, tried, complete])).toEqual([
      [0, 96, true],
      [0, 61, true],
      [9 * 8, 95 * 60, true],
    ]);
    expect(ranges(report, 2)).toEqual({ bounciness: [[0.79, 0.87]], airDensity: [[0, 0.35]] });
    expect(report).toMatchObject({ fewest: 2, unexpected: [], errors: [], warnings: [] });
  });

  it("passes with the default settings: an error", async () => {
    const { errors, defaultMiss, fewest } = await test("passes-by-default");
    expect({ errors, defaultMiss, fewest }).toEqual({ errors: ["It passes with the default settings"], defaultMiss: undefined, fewest: 0 });
  });

  it("cannot be won: an error", async () => {
    const { errors, fewest } = await test("cannot-be-won");
    expect({ errors, fewest }).toEqual({ errors: ["It cannot be won: tried 96 settings, which is all there are"], fewest: undefined });
  });

  it("too easy: a warning", async () => {
    const report = await test("too-easy");
    expect(ranges(report, 0)).toEqual({ friction: [[0.14, 0.58]] });
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual(["Too easy: friction wins on 30% of the slider, more than 25%"]);
  });

  it("too hard: a warning, and the only winning step of 151 is found", async () => {
    const report = await test("too-hard");
    expect(ranges(report, 0)).toEqual({ friction: [[0.64, 0.64]] });
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual(["Too hard: friction wins on 0.7% of the slider, less than 4%"]);
  });

  it("a solution with fewer sliders than intended: a warning for each of them", async () => {
    const report = await test("unexpected-solution");
    expect(ranges(report, 0)).toEqual({ gravity: [[10.1, 11.9]] });
    expect(ranges(report, 1)).toEqual({ friction: [[0.62, 0.73]] });
    expect(report).toMatchObject({ fewest: 1, errors: [] });
    expect(report.unexpected.map(({ sliders }) => sliders)).toEqual([["gravity"], ["friction"]]);
    expect(report.warnings).toEqual([
      "Unexpected solution: gravity alone wins, but the target is 2 sliders",
      "Unexpected solution: friction alone wins, but the target is 2 sliders",
    ]);
  });

  it("different results for the same settings: an error, and no claim about what wins", async () => {
    const { errors, different, repeated, fewest } = await test("different-every-time");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^152 of 152 settings gave two different results, such as the default settings: first .+, then .+/);
    expect({ different, repeated, fewest }).toEqual({ different: 152, repeated: 152, fewest: undefined });
  });
});

describe("npm run solve", () => {
  const solve = (...paths: string[]) =>
    new Promise<{ code: number; text: string }>((done) => {
      execFile(process.execPath, ["tools/solve.ts", ...paths], (error, stdout) => done({ code: Number(error?.code ?? 0), text: stdout }));
    });

  it("succeeds with a good mission, and with a warning", async () => {
    const { code, text } = await solve("tests/missions/good.ts", "tests/missions/too-hard.ts");
    expect(text).toMatch(/good +fails: 24 cm too far +friction +0\.62 to 0\.73 +12 of 151 +7\.9% +1 +none +yes, 152 .* ok/);
    expect(text).toContain("2 of 2 missions can be used.");
    expect(code).toBe(0);
  });

  it("fails if one mission has an error, and still tests the others", async () => {
    // The first one is no mission at all.
    const { code, text } = await solve("tests/slidingCrate.ts", "tests/missions/passes-by-default.ts", "tests/missions/good.ts");
    expect(text).toContain("ERROR    slidingCrate: The file does not export a mission as its default");
    expect(text).toContain("ERROR    passes-by-default: It passes with the default settings");
    expect(text).toContain("1 of 3 missions can be used.");
    expect(code).toBe(1);
  });

  it("fails if there is nothing at the path", async () => {
    expect((await solve("tests/missions/not-there.ts")).code).toBe(1);
  });
});

/*
 * The strategy alone. No physics: a made-up rule says which settings win, so that also the rare
 * cases can be tested, and quickly.
 */
describe("which settings are tried", () => {
  const mission = (sliders: ParamName[], sliderTarget: number): MissionFile => ({
    ...slidingCrate(12, [10, 12]),
    id: "made-up",
    sliders: Object.fromEntries(sliders.map((slider) => [slider, { unlocked: true }])),
    sliderTarget,
  });
  const attempt = (passed: boolean, trace = `${passed}`): Attempt => ({ passed, miss: passed ? undefined : "1.0 m short", trace });
  const rule =
    (wins: (settings: Settings) => boolean): Play =>
    async (settings, repeatEvery) =>
      settings.map((one, i) => Array.from({ length: i % repeatEvery === 0 ? 2 : 1 }, () => attempt(wins(one))));

  it("finds single winning steps at both ends of a slider and beside the default", async () => {
    const report = await sweepMission(mission(["friction"], 1), rule(({ friction }) => [0, 1, 59, 61, 150].includes(friction)));
    expect(rangesOf(report.sweeps[0]!, "friction")).toEqual([[0, 1], [59, 59], [61, 61], [150, 150]]);
  });

  it("finds one winning pair among 37,500", async () => {
    const report = await sweepMission(mission(["gravity", "friction"], 2), rule((s) => s.gravity === 17 && s.friction === 149));
    expect(report.sweeps[2]).toMatchObject({ changed: 2, complete: true, tried: 250 * 150 });
    expect(report.sweeps[2]!.wins).toHaveLength(1);
    expect(report).toMatchObject({ fewest: 2, errors: [] });
    expect(report.warnings).toEqual(["Too hard: gravity + friction wins on 0.5% of each slider on average, less than 4%"]);
  });

  it("only samples the pairs when one slider wins alone, because then they cannot change the verdict", async () => {
    const report = await sweepMission(mission(["gravity", "friction", "wind"], 1), rule(({ gravity }) => gravity >= 50 && gravity <= 74));
    expect(report.sweeps.map(({ changed, complete, tried }) => [changed, complete, tried])).toEqual([
      [1, true, 251],
      [1, true, 151],
      [1, true, 121],
      [2, false, 3000],
      [3, false, 3000],
    ]);
    // Gravity is one of the two changed sliders in 2 of 3 tries, and then wins 25 times in 250.
    expect(report.sweeps[3]!.wins.length / 3000).toBeCloseTo((2 / 3) * 0.1, 1);
    expect(report.sweeps[4]!.wins.length / 3000).toBeCloseTo(0.1, 1);
    expect(report).toMatchObject({ fewest: 1, unexpected: [], errors: [], warnings: [] });
  });

  it("knows when it takes three sliders, and that a random sample proves nothing", async () => {
    const three: ParamName[] = ["bounciness", "airDensity", "wind"];
    const wins = (s: Settings) => s.bounciness > 50 && s.airDensity < 12 && s.wind > 20;
    const report = await sweepMission(mission(three, 3), rule(wins));
    expect(report.sweeps.map(({ changed, complete }) => [changed, complete])).toEqual([
      [1, true], [1, true], [1, true], [2, true], [2, true], [2, true], [3, false],
    ]);
    expect(report).toMatchObject({ fewest: 3, unexpected: [], errors: [] });
    const lower = await sweepMission(mission(three, 2), rule(wins));
    expect(lower.warnings).toContain("Nobody can get the second star: the target is 2 and it takes 3 sliders");
    const never = await sweepMission(mission(three, 3), rule(() => false));
    expect(never.errors[0]).toMatch(/^It cannot be won: tried \d+ settings, 3000 of them at random$/);
  });

  it("changes exactly as many sliders as it says, and tries the same ones every time", async () => {
    const seen: Settings[][] = [];
    const watch: Play = (settings, repeatEvery) => {
      seen.push([...settings]);
      return rule(({ gravity }) => gravity === 40)(settings, repeatEvery);
    };
    const three = mission(["gravity", "airDensity", "wind"], 1);
    await sweepMission(three, watch);
    const [atDefault] = seen[0]!;
    const changed = (settings: Settings) => Object.entries(settings).filter(([name, value]) => value !== atDefault![name as ParamName]).length;
    expect(new Set(seen[4]!.map(changed))).toEqual(new Set([2]));
    expect(new Set(seen[5]!.map(changed))).toEqual(new Set([3]));
    const before = seen.splice(0);
    await sweepMission(three, watch);
    expect(seen).toEqual(before);
  });

  it("notices one single setting that gives another result the second time", async () => {
    const play: Play = async (settings) => settings.map(({ friction }) => [attempt(friction === 70, "a"), attempt(friction === 70, friction === 90 ? "b" : "a")]);
    const { errors, different } = await sweepMission(mission(["friction"], 1), play);
    expect(different).toBe(1);
    expect(errors[0]).toMatch(/^1 of 152 settings gave two different results, such as friction 0.9: /);
  });

  it.each([
    { sliders: [], target: 1, message: "unlocks no slider" },
    { sliders: ["friction"], target: 2, message: "target is 2, but the mission unlocks 1" },
    { sliders: ["friction"], target: 0, message: "target is 0" },
  ] satisfies { sliders: ParamName[]; target: number; message: string }[])("refuses a mission: $message", async ({ sliders, target, message }) => {
    await expect(sweepMission(mission(sliders, target), rule(() => false))).rejects.toThrow(message);
  });
});
