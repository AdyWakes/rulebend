/** How much the picture of the test hall costs, from the least to the most. Low is the hall without any effects. */
export const LEVELS = ["low", "medium", "high"] as const;
export type Level = (typeof LEVELS)[number];
/** What the player asks for. "auto" measures, and goes down if pictures come late. */
export type Choice = Level | "auto";

type Store = Pick<Storage, "getItem" | "setItem">;
const KEY = "rulebend.quality.1";

const isChoice = (value: unknown): value is Choice => value === "auto" || LEVELS.includes(value as Level);

/** Anybody can change what is saved or what stands in the address, so only known words count. */
export const choiceFrom = (value: unknown): Choice | undefined => (isChoice(value) ? value : undefined);

export function readChoice(store: Store | undefined): Choice {
  try {
    return choiceFrom(store?.getItem(KEY)) ?? "auto";
  } catch {
    return "auto";
  }
}

export function saveChoice(store: Store | undefined, choice: Choice): void {
  try {
    store?.setItem(KEY, choice);
  } catch {
    // Full or blocked. Then the choice holds until the page is closed.
  }
}

export const lower = (level: Level): Level => LEVELS[Math.max(0, LEVELS.indexOf(level) - 1)]!;

/** A picture that takes longer than this is late, in milliseconds: at 60 Hz it has missed its place on the screen. */
const LATE = 20;
/** Longer than this, nobody was looking: the window was hidden, or the computer slept. */
const AWAY = 250;

/** Counts the pictures of one run that came late. */
export class Pace {
  #count = 0;
  #late = 0;
  /** Milliseconds between two pictures on this screen when there is nothing to draw. */
  readonly #usual: number;

  constructor(usual: number) {
    this.#usual = usual;
  }

  add(milliseconds: number): void {
    if (milliseconds > AWAY) return;
    this.#count++;
    // Some screens are slower than 60 Hz, and so is every screen when Chrome saves energy.
    if (milliseconds > Math.max(LATE, 1.3 * this.#usual)) this.#late++;
  }

  get count(): number {
    return this.#count;
  }

  get late(): number {
    return this.#late;
  }

  /** One of 20 comes late. Fewer than that, and nobody sees it. */
  get isLate(): boolean {
    return this.#count >= 30 && this.#late > this.#count / 20;
  }
}

/** Pictures without any drawing, to see how fast the screen is. */
const EMPTY = 8;
/** The graphics card wakes up during the first ones of a level, so they do not count. */
const WARM_UP = 12;
const TRIAL = 45;

/**
 * Finds the highest level that this computer draws in time, from the real times between pictures. Feed it with
 * every picture. While `isEmpty`, the page has to draw nothing.
 */
export class Finder {
  #level: Level = "high";
  #empty: number[] = [];
  #usual: number;
  #seen = 0;
  #pace: Pace;

  /** `usual` is known if the screen was measured before. */
  constructor(usual?: number) {
    this.#usual = usual ?? 0;
    if (usual) this.#empty = Array.from({ length: EMPTY }, () => usual);
    this.#pace = new Pace(this.#usual);
  }

  get level(): Level {
    return this.#level;
  }

  get isEmpty(): boolean {
    return this.#empty.length < EMPTY;
  }

  /** Milliseconds between two pictures when nothing is drawn. */
  get usual(): number {
    return this.#usual;
  }

  /** Returns "next" when the picture has to change to the new `level`, and "found" when it can stay. */
  add(milliseconds: number): "more" | "next" | "found" {
    if (milliseconds > AWAY) return "more";
    if (this.isEmpty) {
      this.#empty.push(milliseconds);
      if (!this.isEmpty) this.#usual = this.#empty.toSorted((a, b) => a - b)[EMPTY / 2]!;
      this.#pace = new Pace(this.#usual);
      return "more";
    }
    if (this.#seen++ < WARM_UP) return "more";
    this.#pace.add(milliseconds);
    const most = TRIAL / 15;
    if (this.#pace.late > most) {
      this.#level = lower(this.#level);
      this.#seen = 0;
      this.#pace = new Pace(this.#usual);
      // Nothing is below Low, so nobody has to measure it.
      return this.#level === "low" ? "found" : "next";
    }
    return this.#pace.count < TRIAL ? "more" : "found";
  }
}
