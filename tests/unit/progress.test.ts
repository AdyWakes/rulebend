import { describe, expect, it } from "vitest";
import { Progress, starsFor } from "../../src/progress.ts";

/** A store like the one in the browser. */
function fakeStore(text?: string) {
  let saved = text ?? null;
  return { getItem: () => saved, setItem: (_key: string, value: string) => void (saved = value) };
}

it("gives 3 stars for the first Go, 2 within three, and 1 after that", () => {
  expect([1, 2, 3, 4, 50].map(starsFor)).toEqual([3, 2, 2, 1, 1]);
});

describe("Progress", () => {
  it("keeps the best result, also after reloading the page", () => {
    const store = fakeStore();
    const progress = new Progress(store);
    progress.won("a", 4);
    expect(progress.best("a")).toEqual({ stars: 1, goes: 4 });
    progress.won("a", 2);
    progress.won("a", 7);
    expect(new Progress(store).best("a")).toEqual({ stars: 2, goes: 2 });
    expect(new Progress(store).best("b")).toBeUndefined();
  });

  it("remembers Goes without a win, and forgets them after one", () => {
    const store = fakeStore();
    new Progress(store).went("a", 2);
    expect(new Progress(store).goes("a")).toBe(2);
    new Progress(store).won("a", 3);
    expect(new Progress(store).goes("a")).toBe(0);
  });

  it.each(["", "{", "null", "7", '"text"', "[1]", '{"a":null}', '{"a":{"best":7,"goes":"x"}}', '{"a":{"best":{"goes":-1},"goes":1.5}}'])("ignores damaged data: %s", (text) => {
    const progress = new Progress(fakeStore(text));
    expect(progress.best("a")).toBeUndefined();
    expect(progress.goes("a")).toBe(0);
    progress.won("a", 1);
    expect(progress.best("a")).toEqual({ stars: 3, goes: 1 });
  });

  it("works out the stars itself instead of believing the store", () => {
    expect(new Progress(fakeStore('{"a":{"best":{"stars":3,"goes":9}}}')).best("a")).toEqual({ stars: 1, goes: 9 });
  });

  it("works without a store, and with one that refuses everything", () => {
    const refuse = () => {
      throw new Error("blocked");
    };
    for (const store of [undefined, { getItem: refuse, setItem: refuse }]) {
      const progress = new Progress(store);
      progress.won("a", 2);
      expect(progress.best("a")).toEqual({ stars: 2, goes: 2 });
    }
  });
});
