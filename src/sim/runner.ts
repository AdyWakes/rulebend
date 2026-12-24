import type RAPIER from "@dimforge/rapier3d-deterministic-compat";
import {
  checksOf,
  isStill,
  isTurning,
  missOf,
  poseOf,
  watch,
  type Goal,
  type Miss,
  type PassCheck,
  type Watcher,
  type Zone,
} from "./checks.ts";
import type { Settings } from "./params.ts";
import { FIXED_STEP, stepsIn } from "./step.ts";
import { SimWorld, type Mission, type Vec3 } from "./world.ts";

/** Everything needed to play a mission and to judge it. */
export interface PlayableMission extends Mission, Goal {
  /** The run ends after that many seconds. */
  readonly timeLimit: number;
  /** An object outside it is lost. Left out, it is `YARD`. */
  readonly yard?: Zone;
  /** Touching one of these before the mission has passed fails the run, whatever the checks say. */
  readonly hazards?: readonly Hazard[];
}

/** Something that an object must not touch, such as the wall that it has to jump over. */
export interface Hazard {
  /** The id of the moving object. */
  readonly object: string;
  /** The id of what it must not touch. */
  readonly touching: string;
  /** For the player, such as "Touched the wall". */
  readonly sentence: string;
}

/** 60 x 24 m with the ground at height 0 and open to the sky. */
export const YARD: Zone = { x: [-30, 30], y: [-1, Infinity], z: [-12, 12] };

/** A slow device plays in slow motion rather than falling behind for ever. */
export const MAX_STEPS_PER_FRAME = 16;

export type RunState = "ready" | "running" | "passed" | "failed";

/** The length of a `Pose`. */
const NUMBERS_PER_OBJECT = 7;

/** Where every moving object was after each step. */
export interface Recording {
  /** In mission order. The wheels of a car are listed too. Everything else never moves. */
  readonly ids: readonly string[];
  /** How many steps are recorded. */
  readonly steps: number;
  /** Seven numbers per object: x, y, z and the quaternion x, y, z, w. Step 0 is the start. */
  at(step: number): Float32Array;
}

/**
 * Plays one mission: ready, then running, then passed or failed. What happens depends only on the
 * mission, the settings and the number of steps. Time on the screen only decides when those steps
 * are played, so frame rate, slow motion and pauses can never change a result.
 */
export class Runner {
  readonly #mission: PlayableMission;
  readonly #checks: readonly PassCheck[];
  readonly #world: SimWorld;
  readonly #lastStep: number;
  /** Until then everything may lie still and the run goes on: a gust or an open gate is still to come. */
  readonly #lastEvent: number;
  /** How many still steps in a row end a run early. */
  readonly #patience: number;

  #state: RunState = "ready";
  #miss: Miss | undefined;
  #hit: Hazard | undefined;
  #watching: readonly Watcher[] = [];
  #judged: readonly (Vec3 | undefined)[] = [];
  #undecided: readonly Watcher[] = [];
  #recording: Tape;
  /** Seconds that were shown but not played yet. */
  #owed = 0;
  #stillSteps = 0;

  constructor(mission: PlayableMission, settings: Settings) {
    this.#checks = checksOf(mission);
    this.#lastStep = stepsIn(mission.timeLimit);
    if (!(this.#lastStep > 0 && Number.isFinite(this.#lastStep))) throw new Error("A mission needs a time limit");
    const gatesClose = this.#checks.map((check) => (check.type === "inZoneDuringTime" ? check.to : 0));
    this.#lastEvent = stepsIn(Math.max(mission.windChanges?.at(-1)?.at ?? 0, ...gatesClose));
    // At least as long as an object has to rest in a zone, or the run would end just before it passes.
    this.#patience = stepsIn(Math.max(1, ...this.#checks.map((check) => (check.type === "restsInZone" ? check.seconds : 0))));
    for (const { object, touching } of mission.hazards ?? []) {
      const missing = [object, touching].find((id) => !mission.objects.some((one) => one.id === id));
      if (missing !== undefined) throw new Error(`Hazard: there is no object "${missing}"`);
    }
    this.#mission = mission;
    this.#world = new SimWorld(mission, settings);
    this.#recording = new Tape(this.#world, this.#lastStep);
    this.#undecided = this.#watching = this.#watchers();
  }

  get state(): RunState {
    return this.#state;
  }

  /** How close it was. Only there once the run has failed. */
  get miss(): Miss | undefined {
    return this.#miss;
  }

  /**
   * The first hazard that was touched. It can come after the run has failed: a ball that bounces too
   * low has failed at the top of its flight, and touches the wall a moment later.
   */
  get hit(): Hazard | undefined {
    return this.#hit;
  }

  /** The place that the first check of this type has judged, once the run has a result. */
  judgedAt(type: PassCheck["type"]): Vec3 | undefined {
    if (this.#state !== "passed" && this.#state !== "failed") return undefined;
    return this.#judged[this.#checks.findIndex((check) => check.type === type)];
  }

  /** How far the screen is between the last two steps, from 0 to 1, so that it can move smoothly. */
  get fraction(): number {
    return Math.min(1, this.#owed / FIXED_STEP);
  }

  /** The world as it is after the last step. Look, but do not touch. */
  get world(): SimWorld {
    return this.#world;
  }

  /** The current run so far. `reset` begins a new one and leaves this one as it is. */
  get recording(): Recording {
    return this.#recording;
  }

  /** The player sets the sliders before pressing Go, never during a run. */
  setSettings(settings: Settings): void {
    this.#mustBeReady("change the sliders");
    this.#world.setSettings(settings);
  }

  /** Go. */
  start(): void {
    this.#mustBeReady("start");
    this.#state = "running";
  }

  /**
   * Call once per frame with the time since the last one. `speed` 0.25 is slow motion and 0 is a
   * pause. Returns the number of steps it played. After the result the scene plays on until the time
   * limit, so the car rolls to a stop, but the result stays as it is.
   */
  advance(frameSeconds: number, speed = 1): number {
    const seconds = frameSeconds * speed;
    if (this.#state === "ready" || !(seconds > 0)) return 0;
    this.#owed += seconds;
    let played = 0;
    while (this.#owed >= FIXED_STEP && played < MAX_STEPS_PER_FRAME && this.#world.steps < this.#lastStep) {
      this.step();
      this.#owed -= FIXED_STEP;
      played++;
    }
    // What did not fit in this frame is dropped. Saving it up would make the next frames slower still.
    if (this.#owed >= FIXED_STEP) this.#owed = 0;
    return played;
  }

  /** Plays exactly one step, for the mission tester. The game calls `advance`. */
  step(): void {
    if (this.#state === "ready") throw new Error("Call start first");
    if (this.#world.steps >= this.#lastStep) return;
    this.#world.step();
    this.#recording.record();
    if (this.#state !== "passed") this.#hit ??= this.#findHit();
    if (this.#state === "running") this.#judge();
  }

  /** Back to the start in an instant. Keeps the sliders. */
  reset(): void {
    this.#world.reset();
    this.#state = "ready";
    this.#miss = undefined;
    this.#hit = undefined;
    this.#owed = 0;
    this.#stillSteps = 0;
    this.#recording = new Tape(this.#world, this.#lastStep);
    this.#undecided = this.#watching = this.#watchers();
  }

  /** Releases the memory of the physics. Nothing works after this, except the recording. */
  free(): void {
    this.#world.free();
  }

  #mustBeReady(what: string): void {
    if (this.#state !== "ready") throw new Error(`Cannot ${what} while the run is ${this.#state}. Reset it first`);
  }

  #watchers(): Watcher[] {
    return this.#checks.map((check) => watch(check, this.#mission.zones, this.#world));
  }

  #findHit(): Hazard | undefined {
    return this.#mission.hazards?.find(({ object, touching }) =>
      this.#world.touches(object).some((touch) => touch.object === touching),
    );
  }

  #judge(): void {
    const outOfTime = this.#world.steps >= this.#lastStep;
    const isOver = this.#hit !== undefined || outOfTime || this.#hasStopped();
    this.#undecided = this.#undecided.filter((watcher) => {
      let verdict = watcher.look();
      if (!verdict && this.#hasLeft(watcher)) verdict = watcher.finish("Left the yard");
      if (!verdict && isOver) verdict = watcher.finish(outOfTime ? "Out of time" : undefined);
      if (verdict && verdict !== "passed") this.#miss ??= { ...verdict, sentence: capitalised(verdict.sentence) };
      return !verdict;
    });
    // The checks say how close it was. If they have nothing to complain about, the touch alone counts.
    if (this.#hit) this.#miss ??= { by: 0, sentence: this.#hit.sentence };
    if (this.#miss) this.#state = "failed";
    else if (this.#undecided.length === 0) this.#state = "passed";
    // Kept as it is now, because the scene plays on after the result.
    if (this.#state !== "running") this.#judged = this.#watching.map((watcher) => watcher.judgedAt);
  }

  /** Has everything been lying still for a while, with nothing left that could move it? */
  #hasStopped(): boolean {
    const isStopped =
      this.#world.steps > this.#lastEvent &&
      // Far below the 1 cm/s of `restsInZone`, so that a slow roll counts as moving.
      this.#recording.bodies.every((body) => isStill(body, 0.001));
    this.#stillSteps = isStopped ? this.#stillSteps + 1 : 0;
    return this.#stillSteps >= this.#patience && !this.#recording.isTurning(this.#patience);
  }

  /** Has the check lost too many of its objects to be passed? */
  #hasLeft({ objects, needed }: Watcher): boolean {
    const { yard = YARD } = this.#mission;
    const left = objects.filter((id) => {
      const position = this.#world.bodies.get(id)!.translation();
      return missOf(yard, position, position) !== undefined;
    });
    return objects.length - left.length < needed;
  }
}

const capitalised = (text: string) => text[0]!.toUpperCase() + text.slice(1);

class Tape implements Recording {
  readonly ids: readonly string[];
  readonly bodies: readonly RAPIER.RigidBody[];
  /** Rapier's numbers have 32 bits, so this holds them exactly. */
  readonly #numbers: Float32Array;
  #frames = 0;

  constructor(world: SimWorld, lastStep: number) {
    const moving = [...world.bodies].filter(([, body]) => body.isDynamic());
    this.ids = moving.map(([id]) => id);
    this.bodies = moving.map(([, body]) => body);
    this.#numbers = new Float32Array((lastStep + 1) * this.ids.length * NUMBERS_PER_OBJECT);
    this.record();
  }

  get steps(): number {
    return this.#frames - 1;
  }

  record(): void {
    let i = this.#frames * this.ids.length * NUMBERS_PER_OBJECT;
    for (const body of this.bodies) {
      for (const n of poseOf(body)) this.#numbers[i++] = n;
    }
    this.#frames++;
  }

  /** Is any object only turning round, judged by the last `steps` steps? */
  isTurning(steps: number): boolean {
    return isTurning((ago) => this.at(this.steps - ago), steps);
  }

  at(step: number): Float32Array {
    if (!(Number.isInteger(step) && step >= 0 && step <= this.steps)) throw new RangeError(`Step ${step} is not recorded`);
    const length = this.ids.length * NUMBERS_PER_OBJECT;
    return this.#numbers.subarray(step * length, (step + 1) * length);
  }
}
