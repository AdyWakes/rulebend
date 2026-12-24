import type { PassCheck } from "./checks.ts";
import type { ParamName } from "./params.ts";
import type { PlayableMission } from "./runner.ts";

/** What the mission tester needs to know about a mission. */
export interface MissionFile extends PlayableMission {
  readonly id: string;
  /** The sliders the player can move. All others stay locked at their default. */
  readonly sliders: Readonly<Partial<Record<ParamName, { readonly unlocked: boolean }>>>;
  /** Two stars for changing no more sliders than this. */
  readonly sliderTarget: number;
}

/** What each file in src/missions exports as its default: also the words that the player reads. */
export interface GameMission extends MissionFile {
  readonly title: string;
  /** One sentence, shown at the top of the screen. */
  readonly goal: string;
  /** For the last star. It is judged until the time limit, not only until the mission has passed. */
  readonly bonus: PassCheck & { readonly goal: string };
  /** Why the right answer works, for after a win. */
  readonly why: string;
  /** What the picture shows on top of the objects. None of it changes the physics. */
  readonly look: Look;
}

type Range = readonly [from: number, to: number];

export interface Look {
  /** The part of the yard, seen from the side, that has to fit on every screen: start and goal. */
  readonly view: { readonly x: Range; readonly y: Range };
  /** Where the goal is. It has to agree with the zones that the pass checks use. */
  readonly paint: readonly Paint[];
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

export interface Paint {
  /** The goal itself, a line at the edge of it, or a thinner mark for the bonus. */
  readonly as: "goal" | "line" | "mark";
  readonly x: Range;
  /** One height for paint on a surface, or two for a gap in the air. */
  readonly y: number | Range;
  readonly z: Range;
}
