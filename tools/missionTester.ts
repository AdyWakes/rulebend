import { once } from "node:events";
import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import type { MissionFile } from "../src/sim/mission.ts";
import { PARAM_NAMES, PARAMS, defaultSettings, toValue, type ParamName, type Settings } from "../src/sim/params.ts";

/** The winning range should cover this much of the slider. Less is annoying, more is luck. */
const GOOD_SHARE = { min: 0.04, max: 0.25 };
/** How many random settings to try where trying them all would take too long. */
const SAMPLES = 3000;

/** One setting, played to the end. */
export interface Attempt {
  readonly passed: boolean;
  /** How it failed, in the words the player sees. */
  readonly miss: string | undefined;
  /** The result and a checksum of the whole run. The same settings must always give the same one. */
  readonly trace: string;
}

/**
 * Plays every setting, and every `repeatEvery`th one a second time. Returns [first] or
 * [first, second] for each of them, in the same order.
 */
export type Play = (settings: readonly Settings[], repeatEvery: number) => Promise<readonly Attempt[][]>;

/** Many tries that all changed the same number of sliders. The others stayed at their default. */
export interface Sweep {
  readonly changed: number;
  /** Which sliders were changed. In a random sample each try changed some of these. */
  readonly sliders: readonly ParamName[];
  /** False for a random sample, which can miss a narrow winning range. */
  readonly complete: boolean;
  readonly tried: number;
  readonly wins: readonly Settings[];
}

export interface Report {
  readonly id: string;
  /** How the default settings fail, or undefined if they win. */
  readonly defaultMiss: string | undefined;
  readonly sweeps: readonly Sweep[];
  /** How many sliders have to be changed to win. Undefined if nothing won. */
  readonly fewest: number | undefined;
  /** The sweeps that won with fewer sliders than the target. */
  readonly unexpected: readonly Sweep[];
  readonly repeated: number;
  readonly different: number;
  readonly attempts: number;
  /** Each of these makes `npm run solve` fail. */
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

/** Tests one mission file on all real cores of the processor. */
export async function testMission(file: string): Promise<Report> {
  const url = pathToFileURL(resolve(file)).href;
  const { default: mission } = (await import(url)) as { default?: MissionFile };
  if (!mission?.sliders) throw new Error("The file does not export a mission as its default");
  // Most processors count each core twice. On the laptop (8 cores, 16 threads) 15 workers were no
  // faster than 8. At least two, because a repeat has to be played by another worker.
  const count = Math.max(2, Math.ceil(availableParallelism() / 2));
  const workers = Array.from(
    { length: count },
    () => new Worker(new URL("./missionWorker.ts", import.meta.url), { workerData: url }),
  );
  try {
    return await sweepMission(mission, (settings, repeatEvery) => playOn(workers, settings, repeatEvery));
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
}

/**
 * Every repeat goes to a different worker than the first play. Each worker loads the mission file for
 * itself and has another history behind it. So this also finds a mission that picks a random number
 * when it is loaded, which would repeat perfectly inside one worker.
 */
async function playOn(workers: readonly Worker[], settings: readonly Settings[], repeatEvery: number): Promise<Attempt[][]> {
  const results: Attempt[][] = settings.map(() => []);
  const firstWorker: Worker[] = [];
  const repeats = settings.map((_, i) => i).filter((i) => i % repeatEvery === 0);
  await Promise.all(
    workers.map(async (worker) => {
      while (firstWorker.length < settings.length) {
        const i = firstWorker.push(worker) - 1;
        results[i]![0] = await ask(worker, settings[i]!);
      }
      for (;;) {
        // If only its own ones are left, another worker is still busy and will take them.
        const next = repeats.findIndex((i) => firstWorker[i] !== worker);
        if (next === -1) return;
        const [i] = repeats.splice(next, 1);
        results[i!]![1] = await ask(worker, settings[i!]!);
      }
    }),
  );
  return results;
}

async function ask(worker: Worker, settings: Settings): Promise<Attempt> {
  worker.postMessage(settings);
  try {
    // Also rejects when the worker fails.
    const [attempt] = (await once(worker, "message")) as [Attempt];
    return attempt;
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : error} (with ${describe(settings)})`, { cause: error });
  }
}

/**
 * Decides which settings to play and what the results mean.
 *
 * - One slider: every step of it, because a narrow winning range can lie between two samples.
 * - Two sliders: every combination, if no slider wins alone. Otherwise the pairs cannot change the
 *   verdict any more, and a random sample is enough to see how easily luck wins.
 * - Three: a random sample. More than three only while nothing has won yet.
 */
export async function sweepMission(mission: MissionFile, play: Play): Promise<Report> {
  const sliders = PARAM_NAMES.filter((name) => mission.sliders[name]?.unlocked);
  const target = mission.sliderTarget;
  if (sliders.length === 0) throw new Error("The mission unlocks no slider");
  if (!(Number.isInteger(target) && target >= 1 && target <= sliders.length)) {
    throw new Error(`The slider target is ${target}, but the mission unlocks ${sliders.length}`);
  }

  const start = defaultSettings();
  const sweeps: Sweep[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  let [attempts, repeated, different] = [0, 0, 0];
  let firstDifference = "";

  const playAll = async (settings: readonly Settings[], repeatEvery: number) => {
    const results = await play(settings, repeatEvery);
    results.forEach(([first, second], i) => {
      attempts += second ? 2 : 1;
      if (!second) return;
      repeated++;
      if (first!.trace === second.trace) return;
      different++;
      firstDifference ||= `${describe(settings[i]!)}: first ${resultOf(first!)}, then ${resultOf(second)}`;
    });
    return results.map(([first]) => first!);
  };
  const sweep = async (tries: readonly Settings[], repeatEvery: number, about: Omit<Sweep, "tried" | "wins">) => {
    const results = await playAll(tries, repeatEvery);
    sweeps.push({ ...about, tried: tries.length, wins: tries.filter((_, i) => results[i]!.passed) });
  };
  const hasWin = () => sweeps.some(({ wins }) => wins.length > 0);

  const [atDefault] = await playAll([start], 1);
  for (const slider of sliders) {
    const tries = stepsOf(slider).map((value) => ({ ...start, [slider]: value }));
    await sweep(tries, 1, { changed: 1, sliders: [slider], complete: true });
  }
  if (atDefault!.passed) errors.push("It passes with the default settings");

  // A mission that is already broken has to change anyway, so its pairs would tell nothing.
  if (errors.length === 0 && different === 0) {
    const random = randomNumbers(1);
    for (let changed = 2; changed <= sliders.length && (changed <= 3 || !hasWin()); changed++) {
      if (changed === 2 && !hasWin()) {
        for (const [a, b] of pairsOf(sliders)) {
          const tries = changesOf(a).flatMap((x) => changesOf(b).map((y) => ({ ...start, [a]: x, [b]: y })));
          await sweep(tries, 20, { changed, sliders: [a, b], complete: true });
        }
      } else {
        const tries = Array.from({ length: SAMPLES }, () => randomChange(start, sliders, changed, random));
        await sweep(tries, 20, { changed, sliders, complete: false });
      }
    }
  }

  // Results that change from one time to the next say nothing about what wins.
  const winning = different > 0 ? [] : sweeps.filter(({ wins }) => wins.length > 0);
  const fewest = atDefault!.passed ? 0 : winning[0]?.changed;
  if (different > 0) {
    errors.push(`${different} of ${repeated} settings gave two different results, such as ${firstDifference}`);
  } else if (fewest === undefined) {
    const tried = sweeps.reduce((sum, sweep) => sum + sweep.tried, 0);
    const isProven = sweeps.every(({ complete }) => complete);
    errors.push(`It cannot be won: tried ${tried} settings, ${isProven ? "which is all there are" : `${SAMPLES} of them at random`}`);
  }

  for (const one of winning.filter(({ changed }) => changed === fewest)) {
    const share = shareOf(one);
    if (share >= GOOD_SHARE.min && share <= GOOD_SHARE.max) continue;
    const isLow = share < GOOD_SHARE.min;
    warnings.push(
      `Too ${isLow ? "hard" : "easy"}: ${namesOf(one)} wins on ${percent(share)} of ${one.changed === 1 ? "the slider" : "each slider on average"}, ` +
        `${isLow ? `less than ${percent(GOOD_SHARE.min)}` : `more than ${percent(GOOD_SHARE.max)}`}`,
    );
  }
  const unexpected = fewest === 0 ? [] : winning.filter(({ changed }) => changed < target);
  for (const one of unexpected) {
    warnings.push(`Unexpected solution: ${namesOf(one)}${one.changed === 1 ? " alone" : ""} wins, but the target is ${target} sliders`);
  }
  if (fewest !== undefined && fewest > target) {
    warnings.push(`Nobody can get the second star: the target is ${target} and it takes ${fewest} sliders`);
  }
  return { id: mission.id, defaultMiss: atDefault!.miss, sweeps, fewest, unexpected, repeated, different, attempts, errors, warnings };
}

/**
 * How much of a slider wins. For several sliders it is the size that each range has on average: two
 * sliders that win on 10% each win together on 1% of all pairs, and are as hard as 10% of one slider.
 */
export function shareOf({ wins, tried, changed }: Sweep): number {
  return (wins.length / tried) ** (1 / changed);
}

/** The winning values of one slider in steps, as [from, to]. Every gap begins a new range. */
export function rangesOf({ wins }: Sweep, slider: ParamName): [from: number, to: number][] {
  const ranges: [number, number][] = [];
  for (const value of [...new Set(wins.map((settings) => settings[slider]))].sort((a, b) => a - b)) {
    const last = ranges.at(-1);
    if (last && value === last[1] + 1) last[1] = value;
    else ranges.push([value, value]);
  }
  return ranges;
}

export const percent = (share: number): string => `${(share * 100).toFixed(share < 0.1 ? 1 : 0).replace(/\.0$/, "")}%`;

/** "airDensity" becomes "air density". */
export const nameOf = (slider: ParamName): string => slider.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);

export function namesOf({ sliders, changed }: Sweep): string {
  return changed === sliders.length ? sliders.map(nameOf).join(" + ") : `any ${changed} of ${sliders.length} sliders`;
}

function describe(settings: Settings): string {
  const changed = PARAM_NAMES.filter((name) => settings[name] !== PARAMS[name].default);
  return changed.map((name) => `${nameOf(name)} ${toValue(name, settings[name])}`).join(", ") || "the default settings";
}

const resultOf = ({ passed, miss }: Attempt) => (passed ? "passed" : `failed (${miss})`);

function stepsOf(slider: ParamName): number[] {
  const { min, max } = PARAMS[slider];
  return Array.from({ length: max - min + 1 }, (_, i) => min + i);
}

/** Every value but the default, because a slider at its default has not been changed. */
const changesOf = (slider: ParamName) => stepsOf(slider).filter((value) => value !== PARAMS[slider].default);

const pairsOf = (sliders: readonly ParamName[]) => sliders.flatMap((a, i) => sliders.slice(i + 1).map((b) => [a, b] as const));

function randomChange(start: Settings, sliders: readonly ParamName[], changed: number, random: () => number): Settings {
  const left = [...sliders];
  const settings: Record<ParamName, number> = { ...start };
  for (let i = 0; i < changed; i++) {
    const [slider] = left.splice(Math.floor(random() * left.length), 1);
    const values = changesOf(slider!);
    settings[slider!] = values[Math.floor(random() * values.length)]!;
  }
  return settings;
}

/** From 0 up to 1, and the same ones every time, so the tester never changes its mind by itself. */
function randomNumbers(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
