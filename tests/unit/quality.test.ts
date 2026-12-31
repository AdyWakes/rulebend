import { describe, expect, it } from "vitest";
import { Finder, Pace, choiceFrom, lower, readChoice, saveChoice, type Level } from "../../src/quality.ts";

const store = (start: Record<string, string> = {}) => {
  const saved = new Map(Object.entries(start));
  return { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value) };
};

/** A computer that needs so many milliseconds for each level, on a screen of so many Hz. */
function find(cost: Record<Level, number>, hertz = 60, usual?: number) {
  const refresh = 1000 / hertz;
  const finder = new Finder(usual);
  for (let i = 0; i < 1000; i++) {
    const work = finder.isEmpty ? 0 : cost[finder.level];
    if (finder.add(Math.max(1, Math.ceil(work / refresh - 1e-9)) * refresh) === "found") return finder.level;
  }
  throw new Error("it never ends");
}

describe("the level that a computer gets", () => {
  it("is the highest one that comes in time", () => {
    expect(find({ low: 5, medium: 8, high: 14 })).toBe("high");
    expect(find({ low: 5, medium: 14, high: 18 })).toBe("medium");
    expect(find({ low: 14, medium: 18, high: 30 })).toBe("low");
    expect(find({ low: 40, medium: 60, high: 90 })).toBe("low");
  });

  it("does not suffer from a slow screen, or from Chrome saving energy", () => {
    expect(find({ low: 5, medium: 8, high: 14 }, 50)).toBe("high");
    expect(find({ low: 5, medium: 8, high: 14 }, 30)).toBe("high");
    expect(find({ low: 5, medium: 30, high: 50 }, 30)).toBe("medium");
  });

  it("does not count the first pictures of a level, or a time when nobody looked", () => {
    const finder = new Finder(16.7);
    for (let i = 0; i < 12; i++) expect(finder.add(90)).toBe("more");
    expect(finder.add(4000)).toBe("more");
    let answer = "more";
    for (let i = 0; i < 45; i++) answer = finder.add(i % 15 === 0 ? 34 : 16.7);
    expect([answer, finder.level]).toEqual(["found", "high"]);
  });
});

describe("the pictures of a run", () => {
  const run = (late: number, all: number) => {
    const pace = new Pace(16.7);
    for (let i = 0; i < all; i++) pace.add(i < late ? 33.4 : 16.7);
    return pace.isLate;
  };

  it("are late if more than one of 20 is", () => {
    expect(run(40, 214)).toBe(true); // the first version of G19
    expect(run(6, 214)).toBe(false);
    expect(run(8, 20)).toBe(false); // too short to judge
  });
});

describe("the choice of the player", () => {
  it("is saved", () => {
    const place = store();
    expect(readChoice(place)).toBe("auto");
    saveChoice(place, "medium");
    expect(readChoice(place)).toBe("medium");
  });

  it("is automatic if somebody changed the saved word, or if nothing can be saved", () => {
    expect(readChoice(store({ "rulebend.quality.1": "ultra" }))).toBe("auto");
    expect(readChoice(undefined)).toBe("auto");
    const broken = () => { throw new Error("blocked"); };
    expect(readChoice({ getItem: broken, setItem: broken })).toBe("auto");
    expect(() => saveChoice({ getItem: broken, setItem: broken }, "low")).not.toThrow();
    expect(choiceFrom("constructor")).toBeUndefined();
  });

  it("goes down one level at a time, and never below Low", () => {
    expect(lower("high")).toBe("medium");
    expect(lower("medium")).toBe("low");
    expect(lower("low")).toBe("low");
  });
});
