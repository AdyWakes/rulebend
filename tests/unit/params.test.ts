import { describe, expect, it } from "vitest";
import {
  PARAMS,
  PARAM_NAMES,
  clampSteps,
  defaultSettings,
  isValidSettings,
  isValidSteps,
  resetParam,
  toSteps,
  toValue,
} from "../../src/sim/params.ts";

// Real values copied from PLAN.md section 2. The one difference is gravity's default:
// the plan says 9.81, which is not a multiple of its 0.1 step.
const plan = [
  { name: "gravity", min: 0, max: 25, default: 9.8, step: 0.1 },
  { name: "gravityAngle", min: -90, max: 90, default: 0, step: 1 },
  { name: "friction", min: 0, max: 1.5, default: 0.6, step: 0.01 },
  { name: "bounciness", min: 0, max: 0.95, default: 0.2, step: 0.01 },
  { name: "airDensity", min: 0, max: 3, default: 1.2, step: 0.05 },
  { name: "wind", min: -30, max: 30, default: 0, step: 0.5 },
] as const;

it("has exactly the six sliders in the plan", () => {
  expect(PARAM_NAMES).toEqual(plan.map((row) => row.name));
});

describe.each(plan)("$name", ({ name, min, max, default: normal, step }) => {
  const spec = PARAMS[name];

  it("has the range, default and step from the plan", () => {
    expect(toValue(name, spec.min)).toBe(min);
    expect(toValue(name, spec.max)).toBe(max);
    expect(toValue(name, spec.default)).toBe(normal);
    expect(1 / spec.stepsPerUnit).toBe(step);
  });

  it("converts every step to a clean decimal and back", () => {
    for (let steps = spec.min; steps <= spec.max; steps++) {
      const value = toValue(name, steps);
      expect(value).toBe(Number(value.toFixed(2)));
      expect(toSteps(name, value)).toBe(steps);
    }
  });

  it("clamps at both limits", () => {
    expect(clampSteps(name, spec.min - 1)).toBe(spec.min);
    expect(clampSteps(name, spec.max + 1)).toBe(spec.max);
    expect(clampSteps(name, spec.min)).toBe(spec.min);
    expect(clampSteps(name, spec.max)).toBe(spec.max);
    expect(toSteps(name, -Infinity)).toBe(spec.min);
    expect(toSteps(name, Infinity)).toBe(spec.max);
  });

  it("accepts the limits and rejects one step past them", () => {
    expect(isValidSteps(name, spec.min)).toBe(true);
    expect(isValidSteps(name, spec.max)).toBe(true);
    expect(isValidSteps(name, spec.min - 1)).toBe(false);
    expect(isValidSteps(name, spec.max + 1)).toBe(false);
  });
});

describe("rounding", () => {
  it.each([
    ["gravity", 9.81, 98],
    ["gravity", 9.86, 99],
    ["friction", 0.614, 61],
    ["airDensity", 0.38, 8],
    ["wind", 4.3, 9],
    ["wind", 0.25, 1],
    ["wind", -0.25, -1],
  ] as const)("%s %d becomes %d steps", (name, value, steps) => {
    expect(toSteps(name, value)).toBe(steps);
  });

  it("clamps after rounding, so a value just past the limit stays inside", () => {
    expect(clampSteps("bounciness", 95.4)).toBe(95);
    expect(clampSteps("bounciness", 95.6)).toBe(95);
  });

  it("never gives negative zero", () => {
    expect(clampSteps("wind", -0.2)).toBe(0);
    expect(toSteps("wind", -0)).toBe(0);
    expect(toValue("wind", -0)).toBe(0);
  });
});

describe("bad input", () => {
  it.each([[NaN], [Infinity], [9.8], ["98"], [""], [null], [undefined], [true], [[98]], [{}], [98n]])(
    "isValidSteps rejects %s",
    (input) => {
      expect(isValidSteps("gravity", input)).toBe(false);
    },
  );

  it("throws on NaN instead of guessing", () => {
    expect(() => clampSteps("gravity", NaN)).toThrow(RangeError);
    expect(() => toSteps("gravity", NaN)).toThrow(RangeError);
  });

  it("toValue throws when given a decimal or a step out of range", () => {
    expect(() => toValue("gravity", 9.8)).toThrow(RangeError);
    expect(() => toValue("gravity", 251)).toThrow(RangeError);
    expect(() => toValue("gravity", NaN)).toThrow(RangeError);
  });

  it.each([
    ["null", null],
    ["text", "gravity"],
    ["an array", [98, 0, 60, 20, 24, 0]],
    ["an empty object", {}],
    ["one bad value", { ...defaultSettings(), friction: 0.6 }],
    ["an unknown slider", { ...defaultSettings(), magnetism: 1 }],
    ["a misspelt slider", { gravty: 98, gravityAngle: 0, friction: 60, bounciness: 20, airDensity: 24, wind: 0 }],
    ["inherited values", Object.create(defaultSettings())],
  ])("isValidSettings rejects %s", (_, input) => {
    expect(isValidSettings(input)).toBe(false);
  });
});

describe("reset", () => {
  it("gives valid defaults, as a new object each time", () => {
    expect(defaultSettings()).toEqual({
      gravity: 98,
      gravityAngle: 0,
      friction: 60,
      bounciness: 20,
      airDensity: 24,
      wind: 0,
    });
    expect(isValidSettings(defaultSettings())).toBe(true);
    expect(defaultSettings()).not.toBe(defaultSettings());
  });

  it("resets one slider and leaves the others and the original alone", () => {
    const before = { ...defaultSettings(), gravity: 16, wind: -12 };
    expect(resetParam(before, "gravity")).toEqual({ ...defaultSettings(), wind: -12 });
    expect(before.gravity).toBe(16);
  });
});

it("settings survive a trip through JSON unchanged", () => {
  const settings = { ...defaultSettings(), gravity: 54, friction: 61, wind: -9 };
  const back: unknown = JSON.parse(JSON.stringify(settings));
  expect(isValidSettings(back)).toBe(true);
  expect(back).toEqual(settings);
});
