/** Length of one physics step in seconds. Slow motion must never change this. */
export const FIXED_STEP = 1 / 240;

/** The number of steps that comes closest to a time. Missions give times, the physics counts steps. */
export const stepsIn = (seconds: number): number => Math.round(seconds / FIXED_STEP);
