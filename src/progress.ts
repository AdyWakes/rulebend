/** 3 stars for winning on the first Go, 2 within three, 1 after that. */
export function starsFor(goes: number): 1 | 2 | 3 {
  if (goes <= 1) return 3;
  return goes <= 3 ? 2 : 1;
}

export interface Best {
  readonly stars: 1 | 2 | 3;
  /** How many times Go was pressed, up to and with the win. */
  readonly goes: number;
}

interface Saved {
  readonly best?: Best;
  /** Goes without a win so far. Saved, so that reloading the page does not give a new first Go. */
  readonly goes?: number;
}

type Store = Pick<Storage, "getItem" | "setItem">;
const KEY = "rulebend.progress.1";

/** Remembers the best result of every mission. Works without a store too, until the page is closed. */
export class Progress {
  readonly #store: Store | undefined;
  readonly #missions: Map<string, Saved>;

  constructor(store: Store | undefined) {
    this.#store = store;
    this.#missions = read(store);
  }

  best(id: string): Best | undefined {
    return this.#missions.get(id)?.best;
  }

  /** How many Goes were already used on a mission that is not won yet. */
  goes(id: string): number {
    return this.#missions.get(id)?.goes ?? 0;
  }

  /** Go was pressed for the nth time. */
  went(id: string, goes: number): void {
    this.#save(id, { ...this.#missions.get(id), goes });
  }

  /** The mission was won on the nth Go. Only a better result replaces the saved one. */
  won(id: string, goes: number): void {
    const best = this.best(id);
    this.#save(id, { best: best && best.goes <= goes ? best : { stars: starsFor(goes), goes } });
  }

  #save(id: string, saved: Saved): void {
    this.#missions.set(id, saved);
    try {
      this.#store?.setItem(KEY, JSON.stringify(Object.fromEntries(this.#missions)));
    } catch {
      // Full or blocked. The game goes on without it.
    }
  }
}

/** The browser's own store, or nothing if it is blocked. */
export function browserStore(): Store | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** Anybody can change what is saved, so nothing in it is trusted. */
function read(store: Store | undefined): Map<string, Saved> {
  const missions = new Map<string, Saved>();
  try {
    const data: unknown = JSON.parse(store?.getItem(KEY) ?? "{}");
    for (const [id, saved] of Object.entries(data as Record<string, { best?: { goes?: unknown }; goes?: unknown } | null>)) {
      const bestGoes = count(saved?.best?.goes);
      const goes = count(saved?.goes);
      missions.set(id, {
        ...(bestGoes ? { best: { stars: starsFor(bestGoes), goes: bestGoes } } : {}),
        ...(goes ? { goes } : {}),
      });
    }
  } catch {
    // Damaged. Start again.
  }
  return missions;
}

const count = (value: unknown): number | undefined => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : undefined);
