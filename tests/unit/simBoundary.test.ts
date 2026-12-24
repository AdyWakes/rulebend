import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findSimViolations } from "../../tools/simBoundary.ts";

it("src/sim never touches three or the page", () => {
  expect(findSimViolations(resolve("src/sim"))).toEqual([]);
});

describe("the rule itself", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "rulebend-"));
    mkdirSync(join(root, "sim"));
    mkdirSync(join(root, "render"));
    writeFileSync(join(root, "render/scene.ts"), `import "three";`);
  });
  afterEach(() => rmSync(root, { recursive: true }));

  const check = (code: string) => {
    writeFileSync(join(root, "sim/a.ts"), code);
    return findSimViolations(join(root, "sim"));
  };

  it.each([
    [`import { Vector3 } from "three";`],
    [`import type { Vector3 } from "three";`],
    [`import "three/addons/loaders/GLTFLoader.js";`],
    [`export * from "three";`],
    [`export { Vector3 } from "three";`],
    [`const t = await import("three");`],
    [`const name = "three"; await import(name);`],
    [`type V = import("three").Vector3;`],
    [`import t = require("three");`],
    [`const t = require("three");`],
    [`import { Effect } from "postprocessing";`],
    [`import "../render/scene.ts";`],
    [`window.alert("hi");`],
    [`const wide = typeof window !== "undefined";`],
    [`const { body } = document;`],
    [`const page = { document };`],
    [`globalThis.document.title = "hi";`],
    [`(globalThis as any)["window"].alert();`],
  ])("rejects %s", (code) => {
    expect(check(code)).toHaveLength(1);
  });

  it.each([
    [`import RAPIER from "@dimforge/rapier3d-deterministic-compat";`],
    [`// three, window and document in a comment\nexport const text = "window";`],
    [`const gate = { window: 0.7 }; export const open = gate.window;`],
  ])("allows %s", (code) => {
    expect(check(code)).toEqual([]);
  });

  it("names the file and line", () => {
    expect(check(`\nimport "three";`)).toEqual([`sim/a.ts:2 imports "three"`]);
  });
});
