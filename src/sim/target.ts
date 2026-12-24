import { checksOf, metres } from "./checks.ts";
import type { GameMission } from "./mission.ts";
import type { Runner } from "./runner.ts";

export interface TargetRange {
  readonly from: number;
  readonly to: number;
  /** What the player should aim at. */
  readonly middle: number;
}

/** The limits of the target, taken from the pass check, so they cannot say anything else than the judge. */
export function targetRange(mission: GameMission): TargetRange {
  const { check: type, axis, shift = 0 } = mission.target;
  const check = checksOf(mission).find((one) => one.type === type);
  let range: readonly [number, number] | undefined;
  if (check?.type === "heightBetween") range = axis === "y" ? [check.above, check.below] : undefined;
  else if (check && "zone" in check) range = mission.zones?.[check.zone]?.[axis];
  if (!range) throw new Error(`"${mission.id}" has no ${type} check with limits along ${axis}`);
  // Whole millimetres, or 3 + 0.15 - 0.15 would not be 3.
  const [from, to] = range.map((value) => Math.round((value + shift) * 1000) / 1000) as [number, number];
  return { from, to, middle: (from + to) / 2 };
}

/** What came out of a finished run, measured like the target. Undefined if it never got that far. */
export function resultOf({ target }: GameMission, runner: Runner): number | undefined {
  const place = runner.judgedAt(target.check);
  return place && place[target.axis === "x" ? 0 : 1] + (target.shift ?? 0);
}

/**
 * The result and how far it is from the target, as the player reads them. After hitting something, the
 * place where the object stopped can be inside the target, but it must never read like a win.
 */
export function outcomeOf(mission: GameMission, runner: Runner): readonly [actual: string, difference: string] {
  const result = resultOf(mission, runner);
  if (result === undefined) return [mission.target.none, "–"];
  const range = targetRange(mission);
  const actual = `${result.toFixed(2)} m`;
  // Whatever stopped it, it would have gone further. How much further, nobody knows.
  if (runner.hit && result > range.to - 0.02) return [actual, `${mission.target.axis === "x" ? "too far" : "too high"}, stopped on the way`];
  return [actual, differenceText(mission, range, result)];
}

/** How far a result is from the target. Inside of it, how far from its middle. */
export function differenceText({ target }: GameMission, { from, to, middle }: TargetRange, result: number): string {
  if (result < from) return `${metres(from - result)} ${target.axis === "x" ? "short" : "too low"}`;
  if (result > to) return `${metres(result - to)} ${target.axis === "x" ? "too far" : "too high"}`;
  return `${metres(Math.abs(result - middle))} from the middle`;
}
