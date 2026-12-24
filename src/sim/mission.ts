import type { PassCheck } from "./checks.ts";
import type { ParamName } from "./params.ts";
import type { PlayableMission } from "./runner.ts";

/** What the mission tester needs to know about a mission. */
export interface MissionFile extends PlayableMission {
  readonly id: string;
  /** The sliders the player can move. All others stay locked at their default. */
  readonly sliders: Readonly<Partial<Record<ParamName, { readonly unlocked: boolean }>>>;
  /** How many sliders the player should need. The mission tester warns if fewer are enough. */
  readonly sliderTarget: number;
}

/** What each file in src/missions exports as its default: also the words that the player reads. */
export interface GameMission extends MissionFile {
  readonly title: string;
  /** One sentence, shown at the top of the screen. */
  readonly goal: string;
  /** An extra goal that earns no star. It is judged until the time limit, not only until the mission has passed. */
  readonly bonus: PassCheck & { readonly goal: string };
  /** Why the right answer works, for after a win. */
  readonly why: string;
  /**
   * Everything that the player needs to work out the answer, besides the target. Use the constants that
   * build the objects, so that what is shown is what is played. Never the answer itself.
   */
  readonly data: readonly Datum[];
  /** What has to come out. The numbers come from the pass check. */
  readonly target: Target;
  /** One sentence about the data, such as where the distances start. */
  readonly note: string;
  /** For the Hint button: first the idea, then the formula. Neither may contain the answer. */
  readonly hint: { readonly idea: string; readonly formula: readonly string[] };
  /** What the picture shows on top of the objects. None of it changes the physics. */
  readonly look: Look;
}

type Range = readonly [from: number, to: number];

/** One value, with the letter that the formula uses for it. A slider has its default, because it is locked. */
export type Datum =
  | { readonly symbol?: string; readonly label: string; readonly value: number; readonly unit: string }
  | { readonly symbol?: string; readonly slider: ParamName };

/** One number that the run is about, in metres. See `target.ts`. */
export interface Target {
  readonly symbol: string;
  readonly label: string;
  /** What the result is called, such as "Landed at". */
  readonly result: string;
  /** The pass check that has the limits, and judges the place. */
  readonly check: "firstTouchInZone" | "restsInZone" | "heightBetween";
  readonly axis: "x" | "y";
  /** Added to the place that the check looks at. -radius turns the centre of a ball into its bottom. */
  readonly shift?: number;
  /** The result if the run never got that far. */
  readonly none: string;
}

export interface Look {
  /** The part of the yard, seen from the side, that has to fit on every screen: start and goal. */
  readonly view: { readonly x: Range; readonly y: Range };
  /** Where the goal is. It has to agree with the zones that the pass checks use. */
  readonly paint: readonly Paint[];
  /** Distances and heights, to read off how far it went. */
  readonly rulers: readonly Ruler[];
  /**
   * Marks the place that was judged, for the case that the object itself hides it: a cross where it
   * first touched down, or a line across the ground where it stopped.
   */
  readonly marks?: "landing" | "stop";
  /** A red stripe along the top or the bottom edge of a box that must not be touched, by id. */
  readonly stripes?: Readonly<Record<string, "top" | "bottom">>;
  /** The ids of glass, and of anything that would hide what happens behind it. */
  readonly seeThrough?: readonly string[];
}

/** A line with numbers, in metres. Its zero has to be the zero of the data. */
export interface Ruler {
  readonly axis: "x" | "y";
  readonly from: number;
  readonly to: number;
  /** A number at every so many metres, and a small mark in between. */
  readonly every: number;
  readonly minor: number;
  /** Where the line is in the two other directions: height and depth, or distance and depth. */
  readonly at: readonly [number, z: number];
}

export interface Paint {
  /** The goal itself, a line at the edge of it, or a thinner mark for the bonus. */
  readonly as: "goal" | "line" | "mark";
  readonly x: Range;
  /** One height for paint on a surface, or two for a gap in the air. */
  readonly y: number | Range;
  readonly z: Range;
}
