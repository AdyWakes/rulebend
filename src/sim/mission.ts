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
}
