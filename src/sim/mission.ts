import type { ParamName } from "./params.ts";
import type { PlayableMission } from "./runner.ts";

/** What each file in src/missions exports as its default. */
export interface MissionFile extends PlayableMission {
  readonly id: string;
  /** The sliders the player can move. All others stay locked at their default. */
  readonly sliders: Readonly<Partial<Record<ParamName, { readonly unlocked: boolean }>>>;
  /** Two stars for changing no more sliders than this. */
  readonly sliderTarget: number;
}
