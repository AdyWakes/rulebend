import type RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { turned } from "./car.ts";
import { FIXED_STEP, stepsIn } from "./step.ts";
import type { Mission, SimWorld, Vec3 } from "./world.ts";

type Range = readonly [from: number, to: number];

/** A box-shaped part of the yard, in metres. A direction that is left out has no limits. */
export interface Zone {
  readonly x?: Range;
  readonly y?: Range;
  readonly z?: Range;
}

/**
 * What a mission can ask for. Every `object` is the id of a moving object and every `zone` the
 * name of one in `zones`. An object is where its centre is, unless `at` picks another point of it.
 */
export type PassCheck =
  /**
   * The object first touches something inside the zone, with every point it touches there. Touching
   * what is in `ignore` does not count: name everything it stands on before it takes off.
   */
  | {
      readonly type: "firstTouchInZone";
      readonly object: string;
      readonly zone: string;
      readonly ignore?: readonly string[];
    }
  /**
   * The object lies still in the zone for that long. Being slow at the top of a swing or a flight is
   * not enough, see `isTurning`. `at` is seen from the object itself: [2, 0, 0] is the front of the
   * car. A rolling ball hardly ever lies still, see limit 10 in PLAN.md section 14.
   */
  | {
      readonly type: "restsInZone";
      readonly object: string;
      readonly zone: string;
      readonly seconds: number;
      readonly at?: Vec3;
    }
  /**
   * The top of the first climb is between two heights. For a dropped ball that is its first bounce.
   * If it hits something on the way up, the climb ends there, so hang a lamp well above `below`.
   */
  | {
      readonly type: "heightBetween";
      readonly object: string;
      readonly above: number;
      readonly below: number;
    }
  /** From the first landing to the last one takes at most that many seconds. */
  | { readonly type: "landTogether"; readonly objects: readonly string[]; readonly within: number }
  /** The object is never further than that from its start. At least 1 cm, because crates creep a little. */
  | { readonly type: "staysStill"; readonly object: string; readonly within: number }
  /** The object gets at least that far from its start. */
  | { readonly type: "movesAway"; readonly object: string; readonly distance: number }
  /**
   * The object comes into the zone between two times, in seconds, like a gate that is open only then.
   * Arriving earlier or later fails. An object that starts in the zone has to leave and come back.
   */
  | {
      readonly type: "inZoneDuringTime";
      readonly object: string;
      readonly zone: string;
      readonly from: number;
      readonly to: number;
    }
  /** All objects are in the zone at the same moment, or `atLeast` that many of them. */
  | {
      readonly type: "allInZone";
      readonly objects: readonly string[];
      readonly zone: string;
      readonly atLeast?: number;
    };

/** The goal of a mission. */
export interface Goal {
  readonly zones?: Readonly<Record<string, Zone>>;
  /** With more than one, all of them have to pass. Once a check has passed it stays passed. */
  readonly pass: PassCheck | readonly PassCheck[];
}

/** How a run failed. */
export interface Miss {
  /**
   * How far it was from passing: metres, or seconds where the goal is a time. 0 if the distance was
   * right and something else was missing, such as "Out of time, it was still moving".
   */
  readonly by: number;
  /** The same for the player, such as "4.2 m short". */
  readonly sentence: string;
}

export type Verdict = "passed" | Miss;

/** Follows one check through one run. */
export interface Watcher {
  readonly objects: readonly string[];
  /** The check is lost once fewer of its objects than this are left in the yard. */
  readonly needed: number;
  /** Looks at the world after a step. Stays undecided until the answer cannot change any more. */
  look(): Verdict | undefined;
  /** Decides now, because the run is over. The reason goes in front of the sentence. */
  finish(reason?: string): Verdict;
  /** The place that was judged: the first touch, the point that came to rest, or the top of the climb. */
  readonly judgedAt?: Vec3 | undefined;
}

/** Every check of a goal. Throws on a mission that can only be a mistake. */
export function checksOf({ objects, zones = {}, pass }: Mission & Goal): readonly PassCheck[] {
  const checks = [pass].flat();
  if (checks.length === 0) throw new Error("A mission needs at least one pass check");
  for (const [name, zone] of Object.entries(zones)) {
    for (const [from, to] of Object.values(zone) as Range[]) {
      if (!(from < to)) throw new Error(`Zone "${name}" goes from ${from} to ${to}`);
    }
  }
  for (const check of checks) {
    const fail = (problem: string) => {
      throw new Error(`${check.type}: ${problem}`);
    };
    for (const id of objectsOf(check)) {
      const object = objects.find((object) => object.id === id);
      if (!object) fail(`there is no object "${id}"`);
      else if (object.type !== "car" && object.mass === undefined) fail(`"${id}" cannot move`);
    }
    if ("zone" in check && !Object.hasOwn(zones, check.zone)) fail(`there is no zone "${check.zone}"`);
    if (check.type === "firstTouchInZone") {
      for (const id of check.ignore ?? []) {
        if (!objects.some((object) => object.id === id)) fail(`there is no object "${id}" to ignore`);
      }
    }
    if (check.type === "staysStill" && !(check.within >= 0.01)) fail("allow at least 1 cm");
    if (check.type === "landTogether" && check.objects.length < 2) fail("it takes two objects");
    if (check.type === "allInZone") {
      const { objects: all, atLeast = all.length } = check;
      if (!(atLeast >= 1 && atLeast <= all.length)) fail(`${atLeast} of ${all.length} objects is not possible`);
    }
  }
  return checks;
}

const objectsOf = (check: PassCheck): readonly string[] => ("objects" in check ? check.objects : [check.object]);

/** Starts to follow a check. The world must be at its start. */
export function watch(check: PassCheck, zones: Goal["zones"] = {}, world: SimWorld): Watcher {
  const objects = objectsOf(check);
  const bodies = objects.map((id) => world.bodies.get(id)!);
  const starts = bodies.map((body) => body.translation());
  const [body, start] = [bodies[0]!, starts[0]!];
  const common = { objects, needed: objects.length };

  switch (check.type) {
    case "firstTouchInZone": {
      const zone = zones[check.zone]!;
      let judgedAt: Vec3 | undefined;
      return {
        ...common,
        get judgedAt() {
          return judgedAt;
        },
        look() {
          const points = world
            .touches(check.object)
            .filter(({ object }) => !check.ignore?.includes(object))
            .map(({ point: [x, y, z] }) => ({ x, y, z }));
          if (points.length === 0) return undefined;
          const misses = points.map((point) => ({ point, miss: missOf(zone, point, start) }));
          const { point, miss } = misses.reduce((a, b) => ((b.miss?.by ?? 0) > (a.miss?.by ?? 0) ? b : a));
          judgedAt = [point.x, point.y, point.z];
          return miss ?? "passed";
        },
        finish: (reason) =>
          because(reason, missOf(zone, body.translation(), start) ?? { by: 0, sentence: "it never touched down" }),
      };
    }

    case "restsInZone": {
      const zone = zones[check.zone]!;
      const point = () => pointOf(body, check.at);
      const from = point();
      const steps = stepsIn(check.seconds);
      /** Where it was after each step since it became still. */
      let path: Pose[] = [];
      return {
        ...common,
        get judgedAt(): Vec3 | undefined {
          const { x, y, z } = point();
          return isStill(body, 0.01) ? [x, y, z] : undefined;
        },
        look() {
          if (!isStill(body, 0.01) || missOf(zone, point(), from)) path = [];
          else path.push(poseOf(body));
          return path.length >= steps && !isTurning((ago) => path.at(-1 - ago)!, steps) ? "passed" : undefined;
        },
        finish: (reason) =>
          because(reason, missOf(zone, point(), from) ?? { by: 0, sentence: "it was still moving" }),
      };
    }

    case "heightBetween": {
      const { above, below } = check;
      let lowest = start.y;
      let top: number | undefined;
      let judgedAt: Vec3 | undefined;
      const miss = (height: number): Miss | undefined =>
        height < above
          ? { by: above - height, sentence: `${metres(above - height)} too low` }
          : height > below
            ? { by: height - below, sentence: `${metres(height - below)} too high` }
            : undefined;
      return {
        ...common,
        get judgedAt() {
          return judgedAt;
        },
        look() {
          const { x, y, z } = body.translation();
          if (top === undefined) {
            lowest = Math.min(lowest, y);
            // Something at rest can tremble a little. That is not a climb.
            if (y > lowest + 0.01) {
              top = y;
              judgedAt = [x, y, z];
            }
            return undefined;
          }
          if (y < top) return miss(top) ?? "passed";
          top = y;
          judgedAt = [x, y, z];
          return undefined;
        },
        finish(reason) {
          if (top === undefined && lowest >= above) return because(reason, { by: 0, sentence: "it never bounced" });
          return because(reason, miss(top ?? lowest) ?? { by: 0, sentence: "it was still climbing" });
        },
      };
    }

    case "landTogether": {
      const landings: (number | undefined)[] = objects.map(() => undefined);
      return {
        ...common,
        look() {
          objects.forEach((id, i) => {
            const landed = () => world.touches(id).some(({ object }) => !objects.includes(object));
            if (landings[i] === undefined && landed()) landings[i] = world.steps;
          });
          const times = landings.filter((step) => step !== undefined);
          if (times.length < objects.length) return undefined;
          const tooMany = Math.max(...times) - Math.min(...times) - stepsIn(check.within);
          if (tooMany <= 0) return "passed";
          const by = tooMany * FIXED_STEP;
          return { by, sentence: `${seconds(by)} too far apart` };
        },
        finish(reason) {
          const times = landings.filter((step) => step !== undefined);
          const waited = times.length === 0 ? 0 : world.steps - Math.min(...times);
          return because(reason, {
            by: Math.max(0, waited - stepsIn(check.within)) * FIXED_STEP,
            sentence: times.length === 0 ? "nothing landed" : "not everything landed",
          });
        },
      };
    }

    case "staysStill": {
      let furthest = 0;
      return {
        ...common,
        look() {
          furthest = Math.max(furthest, distance(body.translation(), start));
          return undefined; // it can still move until the very end
        },
        // The reason is left out: running out of time is how this one passes.
        finish() {
          const by = furthest - check.within;
          return by <= 0 ? "passed" : { by, sentence: `moved ${metres(by)} too far` };
        },
      };
    }

    case "movesAway": {
      let furthest = 0;
      return {
        ...common,
        look() {
          furthest = Math.max(furthest, distance(body.translation(), start));
          return furthest >= check.distance ? "passed" : undefined;
        },
        finish(reason) {
          const by = check.distance - furthest;
          return because(reason, { by, sentence: `moved ${metres(by)} too little` });
        },
      };
    }

    case "inZoneDuringTime": {
      const zone = zones[check.zone]!;
      const [from, to] = [stepsIn(check.from), stepsIn(check.to)];
      const miss = () => missOf(zone, body.translation(), start);
      let wasOutside = miss() !== undefined;
      return {
        ...common,
        look() {
          if (miss()) wasOutside = true;
          else if (wasOutside) {
            const by = Math.max(from - world.steps, world.steps - to) * FIXED_STEP;
            return by <= 0 ? "passed" : { by, sentence: `${seconds(by)} too ${world.steps < from ? "early" : "late"}` };
          }
          return undefined;
        },
        finish: (reason) => because(reason, miss() ?? { by: 0, sentence: "it never left" }),
      };
    }

    case "allInZone": {
      const zone = zones[check.zone]!;
      const needed = check.atLeast ?? objects.length;
      /** How far each object is from the zone, the nearest one first. */
      const gaps = () =>
        bodies.map((body, i) => missOf(zone, body.translation(), starts[i]!)?.by ?? 0).sort((a, b) => a - b);
      return {
        objects,
        needed,
        look: () => (gaps()[needed - 1] === 0 ? "passed" : undefined),
        finish(reason) {
          const all = gaps();
          const inside = all.filter((gap) => gap === 0).length;
          const next = metres(all[inside]!);
          return because(reason, { by: all[needed - 1]!, sentence: `${inside} of ${needed} inside, the next ${next} away` });
        },
      };
    }
  }
}

/** How far a point is outside a zone, in the direction where it is furthest out. */
export function missOf(zone: Zone, point: RAPIER.Vector, start: RAPIER.Vector): Miss | undefined {
  let worst: Miss | undefined;
  for (const axis of ["x", "y", "z"] as const) {
    const [from, to] = zone[axis] ?? [-Infinity, Infinity];
    const by = Math.max(from - point[axis], point[axis] - to);
    if (by <= 0 || by <= (worst?.by ?? 0)) continue;
    const isBefore = point[axis] < from;
    let where: string;
    if (axis === "y") where = isBefore ? "too low" : "too high";
    else if (start[axis] >= from && start[axis] <= to) where = "outside the zone";
    // Short is on the side it came from.
    else where = isBefore === (start[axis] < from) ? "short" : "too far";
    worst = { by, sentence: `${metres(by)} ${where}` };
  }
  return worst;
}

/** Slower than `limit`, both in m/s and in rad/s. */
export function isStill(body: RAPIER.RigidBody, limit: number): boolean {
  const [v, spin] = [body.linvel(), body.angvel()];
  return distance(v, ZERO) < limit && distance(spin, ZERO) < limit;
}

/** Position and rotation: x, y, z, then the quaternion x, y, z, w. */
export type Pose = ArrayLike<number>;

export function poseOf(body: RAPIER.RigidBody): number[] {
  const { x, y, z } = body.translation();
  const turn = body.rotation();
  return [x, y, z, turn.x, turn.y, turn.z, turn.w];
}

/**
 * Is a slow object only turning round, or just setting off? At the top of a swing or a flight it is
 * as slow as one at rest: at gravity 0.1 a ball that turns round on a slope of 1° counts as still for
 * 4 seconds. But a push bends its path, so it moves differently in the second half of the time.
 *
 * Measured over one second, the weakest push that the sliders can give (0.001 m/s²) makes a
 * difference of 0.26 mm. Objects at rest tremble and creep by 0.02 mm at most.
 */
export function isTurning(poseAt: (stepsAgo: number) => Pose, steps: number): boolean {
  const half = Math.floor((steps - 1) / 2);
  const [now, middle, start] = [poseAt(0), poseAt(half), poseAt(2 * half)];
  const time = steps * FIXED_STEP;
  // The difference grows with the square of the time. Below 0.01 mm it is only trembling.
  const limit = Math.max(1e-5, 1e-4 * time * time);
  return Array.from(now).some((value, i) => Math.abs(value - 2 * middle[i]! + start[i]!) > limit);
}

const ZERO = { x: 0, y: 0, z: 0 };

function distance(a: RAPIER.Vector, b: RAPIER.Vector): number {
  const [x, y, z] = [a.x - b.x, a.y - b.y, a.z - b.z];
  return Math.sqrt(x * x + y * y + z * z); // see `dragForce` for why this is not Math.hypot
}

/** A point given as seen from the object, in the yard. */
function pointOf(body: RAPIER.RigidBody, at: Vec3 = [0, 0, 0]): RAPIER.Vector {
  const { x, y, z } = body.translation();
  const [dx, dy, dz] = turned(body.rotation(), at);
  return { x: x + dx, y: y + dy, z: z + dz };
}

function because(reason: string | undefined, { by, sentence }: Miss): Miss {
  return { by, sentence: reason ? `${reason}, ${sentence}` : sentence };
}

export function metres(length: number): string {
  if (length >= 0.995) return `${length.toFixed(1)} m`;
  return length >= 0.01 ? `${Math.round(length * 100)} cm` : "less than 1 cm";
}

function seconds(time: number): string {
  return time >= 0.01 ? `${time.toFixed(2)} s` : "less than 0.01 s";
}
