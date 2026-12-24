/**
 * The six sliders. A setting is always stored as a whole number of steps, never as a
 * decimal, so share links and replays are exact. Convert with `toValue` only at the
 * moment the physics or the screen needs the real number.
 */
interface ParamSpec {
  /** Limits and default, in steps. */
  readonly min: number;
  readonly max: number;
  readonly default: number;
  /**
   * How many steps make one unit. Kept as a whole number because dividing by it gives
   * the exact decimal (3 / 10 is 0.3), while multiplying by the step does not
   * (3 * 0.1 is 0.30000000000000004).
   */
  readonly stepsPerUnit: number;
}

export const PARAMS = {
  /** 0 to 25 m/s², step 0.1. Earth is 9.8 here, because 9.81 is not a whole step. */
  gravity: { min: 0, max: 250, default: 98, stepsPerUnit: 10 },
  /** -90 to 90 degrees, step 1. 0 is straight down. */
  gravityAngle: { min: -90, max: 90, default: 0, stepsPerUnit: 1 },
  /** 0 to 1.5, step 0.01. */
  friction: { min: 0, max: 150, default: 60, stepsPerUnit: 100 },
  /** 0 to 0.95, step 0.01. At 1.0 small errors can add energy on every bounce. */
  bounciness: { min: 0, max: 95, default: 20, stepsPerUnit: 100 },
  /** 0 to 3 kg/m³, step 0.05. */
  airDensity: { min: 0, max: 60, default: 24, stepsPerUnit: 20 },
  /** -30 to 30 m/s, step 0.5. */
  wind: { min: -60, max: 60, default: 0, stepsPerUnit: 2 },
} as const satisfies Record<string, ParamSpec>;

export type ParamName = keyof typeof PARAMS;

/** One whole number of steps for every slider. */
export type Settings = Readonly<Record<ParamName, number>>;

export const PARAM_NAMES = Object.keys(PARAMS) as readonly ParamName[];

/** The nearest allowed whole step. Throws on NaN, which has no nearest step. */
export function clampSteps(name: ParamName, steps: number): number {
  if (Number.isNaN(steps)) throw new RangeError(`${name}: not a number`);
  const { min, max } = PARAMS[name];
  return Math.min(max, Math.max(min, roundHalfAwayFromZero(steps)));
}

/** Converts a real value, such as 9.8 m/s², to the nearest allowed step. */
export function toSteps(name: ParamName, value: number): number {
  return clampSteps(name, value * PARAMS[name].stepsPerUnit);
}

/** Converts steps to the real value. Throws if given anything but an allowed step. */
export function toValue(name: ParamName, steps: number): number {
  if (!isValidSteps(name, steps)) throw new RangeError(`${name}: ${steps} is not an allowed step`);
  return withoutNegativeZero(steps / PARAMS[name].stepsPerUnit);
}

/** Every slider at its default. */
export function defaultSettings(): Settings {
  return Object.fromEntries(
    PARAM_NAMES.map((name) => [name, PARAMS[name].default]),
  ) as Record<ParamName, number>;
}

/** A copy of `settings` with one slider back at its default. */
export function resetParam(settings: Settings, name: ParamName): Settings {
  return { ...settings, [name]: PARAMS[name].default };
}

/** Checks one untrusted value, for example from a share link. Never changes it. */
export function isValidSteps(name: ParamName, steps: unknown): steps is number {
  const { min, max } = PARAMS[name];
  return Number.isInteger(steps) && (steps as number) >= min && (steps as number) <= max;
}

/** Checks untrusted settings: every slider present and allowed, and nothing else. */
export function isValidSettings(input: unknown): input is Settings {
  if (typeof input !== "object" || input === null) return false;
  const settings = input as Record<string, unknown>;
  return (
    Object.keys(settings).length === PARAM_NAMES.length &&
    PARAM_NAMES.every((name) => Object.hasOwn(settings, name) && isValidSteps(name, settings[name]))
  );
}

/** Math.round sends -0.5 to 0 but 0.5 to 1, which would favour wind from one side. */
function roundHalfAwayFromZero(n: number): number {
  return withoutNegativeZero(Math.sign(n) * Math.round(Math.abs(n)));
}

function withoutNegativeZero(n: number): number {
  return n === 0 ? 0 : n;
}
