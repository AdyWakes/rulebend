import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Drag } from "../../src/sim/forces.ts";
import { FIXED_STEP } from "../../src/sim/runner.ts";
import { loadPhysics, type MissionObject, type SimWorld, type Vec3 } from "../../src/sim/world.ts";
import { bodyOf, create, run } from "./simHelpers.ts";

/*
 * The 7 accuracy tests of PLAN.md section 7 and the two facts of prompt C5.
 *
 * What happens between two steps depends on luck: a ball may touch the floor just before a step
 * or just after it. One run could pass by lucky timing, so every line is measured 16 times from
 * slightly different starts. All 16 must be within 2%, and the table shows the worst one.
 *
 * Nothing is corrected: expected values are the plain formula, measured ones are plain positions,
 * speeds and step counts. A jump is measured from the point where the ball really leaves the lip.
 */
const LIMIT = 0.02;
const RUNS = 16;

vi.setConfig({ testTimeout: 30_000 }); // 16 long rolls in low gravity, also on a slow machine
beforeAll(loadPhysics);

interface Result {
  readonly expected: number;
  readonly measured: number;
}
const errorOf = ({ expected, measured }: Result) => measured / expected - 1;

const table: string[][] = [["Test", "Setup", "Expected", "Measured", "Error"]];
afterAll(() => {
  const widths = table[0]!.map((_, column) => Math.max(...table.map((row) => row[column]!.length)));
  const lines = table.map((row) => row.map((cell, i) => (i < 2 ? cell.padEnd(widths[i]!) : cell.padStart(widths[i]!))).join("  "));
  lines.splice(1, 0, widths.map((width) => "-".repeat(width)).join("  "));
  console.log(`Worst of ${RUNS} runs per line, limit ${LIMIT * 100}%\n\n${lines.join("\n")}\n`);
});

/** Adds a line to the table and holds every run to the limit. `shift` goes from 0 up to 1. */
function check(test: string, setup: string, unit: string, measure: (shift: number) => Result): void {
  const results = Array.from({ length: RUNS }, (_, i) => measure(i / RUNS));
  const worst = results.reduce((a, b) => (Math.abs(errorOf(b)) > Math.abs(errorOf(a)) ? b : a));
  const error = errorOf(worst) * 100;
  table.push([
    test,
    setup,
    `${worst.expected.toFixed(3)} ${unit}`,
    `${worst.measured.toFixed(3)} ${unit}`,
    `${error < 0 ? "" : "+"}${error.toFixed(2)}%`,
  ]);
  expect(results).toHaveLength(RUNS);
  for (const result of results) expect(Math.abs(errorOf(result))).toBeLessThan(LIMIT);
}

/** Steps until `done`, and fails instead of hanging. */
function runUntil(world: SimWorld, done: () => boolean): void {
  for (let steps = 0; !done(); steps++) {
    if (steps > 100_000) throw new Error("it never happened");
    world.step();
  }
}

/** Where between two steps a value passed `target`, as a share of the step. */
const crossing = (before: number, after: number, target: number) => (target - before) / (after - before);

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const longFloor: MissionObject = { id: "floor", type: "box", position: [0, -0.5, 0], size: [1000, 1, 20] };

describe("the 7 formulas", () => {
  it.each([1.6, 9.8, 25])("free fall at gravity %d: t = √(2h/g)", (gravity) => {
    check("1 Free fall", `5 m drop, gravity ${gravity}`, "s", (shift) => {
      const height = 5 + shift * 0.1;
      const world = create([{ id: "ball", type: "ball", position: [0, height, 0], radius: 0.25, mass: 1 }], {
        gravity,
        airDensity: 0,
      });
      const ball = bodyOf(world, "ball");
      let [before, after, steps] = [height, height, 0];
      while (after > 0) {
        world.step();
        steps++;
        [before, after] = [after, ball.translation().y];
      }
      return {
        expected: Math.sqrt((2 * height) / gravity),
        measured: (steps - 1 + crossing(before, after, 0)) * FIXED_STEP,
      };
    });
  });

  it.each([
    { gravity: 1.6, angle: 20 },
    { gravity: 9.8, angle: 20 },
    { gravity: 9.8, angle: 45 },
    { gravity: 25, angle: 20 },
  ])("projectile at $angle degrees and gravity $gravity: R = v² sin(2θ)/g", ({ gravity, angle }) => {
    check("2 Projectile", `16 m/s at ${angle}°, gravity ${gravity}`, "m", (shift) => {
      const speed = 16 + shift * 0.1;
      const velocity: Vec3 = [speed * Math.cos(radians(angle)), speed * Math.sin(radians(angle)), 0];
      const world = create([{ id: "ball", type: "ball", position: [0, 0, 0], radius: 0.25, mass: 1, velocity }], {
        gravity,
        airDensity: 0,
      });
      return {
        expected: (speed ** 2 * Math.sin(radians(2 * angle))) / gravity,
        measured: flight(world, "ball", { x: 0, y: 0 }, 0),
      };
    });
  });

  it.each([
    { friction: 0.05, gravity: 9.8 },
    { friction: 0.6, gravity: 9.8 },
    { friction: 1.5, gravity: 9.8 },
    { friction: 0.6, gravity: 1.6 },
    { friction: 0.6, gravity: 25 },
  ])("sliding stop at friction $friction and gravity $gravity: d = v²/(2μg)", ({ friction, gravity }) => {
    check("3 Sliding stop", `12 m/s, friction ${friction}, gravity ${gravity}`, "m", (shift) => {
      const speed = 12 + shift * 0.1;
      const world = create(
        [
          longFloor,
          { id: "slab", type: "box", position: [0, 0.1, 0], size: [2, 0.2, 2], mass: 50, velocity: [speed, 0, 0] },
        ],
        { gravity, friction, airDensity: 0 },
      );
      const slab = bodyOf(world, "slab");
      runUntil(world, () => slab.linvel().x < 1e-3);
      return { expected: speed ** 2 / (2 * friction * gravity), measured: slab.translation().x };
    });
  });

  // Below a bounciness of about 0.5 the error grows past 2%. See limit 7 in PLAN.md section 14.
  it.each([
    { bounciness: 0.5, gravity: 9.8 },
    { bounciness: 0.7, gravity: 9.8 },
    { bounciness: 0.8, gravity: 9.8 },
    { bounciness: 0.95, gravity: 9.8 },
    { bounciness: 0.8, gravity: 1.6 },
    { bounciness: 0.8, gravity: 25 },
  ])("bounce at bounciness $bounciness and gravity $gravity: h₂ = e² h₁", ({ bounciness, gravity }) => {
    const radius = 0.15;
    check("4 Bounce height", `5 m drop, bounciness ${bounciness}, gravity ${gravity}`, "m", (shift) => {
      const height = 5 + shift * 0.15;
      const world = create([longFloor, { id: "ball", type: "ball", position: [0, height + radius, 0], radius, mass: 1 }], {
        gravity,
        bounciness,
        airDensity: 0,
      });
      const ball = bodyOf(world, "ball");
      runUntil(world, () => ball.linvel().y > 0);
      let top = 0;
      runUntil(world, () => {
        top = Math.max(top, ball.translation().y - radius);
        return ball.linvel().y <= 0;
      });
      return { expected: bounciness ** 2 * height, measured: top };
    });
  });

  it.each([1.6, 9.8, 25])("small pendulum at gravity %d: T = 2π √(L/g)", (gravity) => {
    check("5 Small pendulum", `about 4 m, from 5°, gravity ${gravity}`, "s", (shift) => {
      const length = 4 + shift * 0.1;
      const start = { x: length * Math.sin(radians(5)), y: -length * Math.cos(radians(5)) };
      const world = create(
        [
          { id: "pivot", type: "box", position: [0, 0, 0], size: [0.1, 0.1, 0.1] },
          { id: "ball", type: "ball", position: [start.x, start.y, 0], radius: 0.35, mass: 100 },
        ],
        { gravity, airDensity: 0 },
      );
      const ball = bodyOf(world, "ball");
      // A rigid rod: the ball turns about a point fixed in it, one length away.
      const rod = RAPIER.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: -start.x, y: -start.y, z: 0 });
      world.physics.createImpulseJoint(rod, bodyOf(world, "pivot"), ball, true);

      // One full swing: from the first pass through the middle to the next one in that direction.
      const passes: number[] = [];
      let [before, after] = [start.x, start.x];
      for (let steps = 0; passes.length < 2; steps++) {
        if (steps > 100_000) throw new Error("it never swung");
        if (before > 0 && after <= 0) passes.push((steps - 1 + crossing(before, after, 0)) * FIXED_STEP);
        world.step();
        [before, after] = [after, ball.translation().x];
      }
      return { expected: 2 * Math.PI * Math.sqrt(length / gravity), measured: passes[1]! - passes[0]! };
    });
  });

  const ballDrag = (radius: number): Drag => ({ coefficient: 0.47, area: Math.PI * radius * radius });
  it.each([
    { name: "beach ball", radius: 0.25, mass: 0.15, gravity: 9.8, airDensity: 1.2 },
    { name: "beach ball", radius: 0.25, mass: 0.15, gravity: 25, airDensity: 3 },
    { name: "bowling ball", radius: 0.108, mass: 7, gravity: 9.8, airDensity: 1.2 },
  ])("terminal speed of a $name at gravity $gravity: v = √(2mg/(ρCA))", ({ name, radius, mass, gravity, airDensity }) => {
    check("6 Terminal speed", `${name}, gravity ${gravity}, air ${airDensity}`, "m/s", (shift) => {
      const drag = ballDrag(radius);
      const heavier = mass * (1 + shift * 0.1);
      const expected = Math.sqrt((2 * heavier * gravity) / (airDensity * drag.coefficient * drag.area));
      const world = create([{ id: "ball", type: "ball", position: [0, 0, 0], radius, mass: heavier, drag }], {
        gravity,
        airDensity,
      });
      run(world, Math.ceil((5 * expected) / gravity / FIXED_STEP)); // then 0.01% below it in theory
      return { expected, measured: -bodyOf(world, "ball").linvel().y };
    });
  });

  it.each([0.1, 1.6, 9.8, 25])("rolling hollow ball on a 30 degree slope at gravity %d: v² = 1.2 g h", (gravity) => {
    check("7 Rolling hollow ball", `down a slope, gravity ${gravity}`, "m²/s²", (shift) => {
      const slope = [[0, 0], [20 * Math.cos(radians(30)), -20 * Math.sin(radians(30))]] as const;
      const { world, start } = hollowBallOn(slope, 0.25, 0.4 + shift * 0.3, { gravity });
      const ball = bodyOf(world, "ball");
      runUntil(world, () => start.y - ball.translation().y >= 3);
      const { x, y } = ball.linvel();
      return { expected: 1.2 * gravity * (start.y - ball.translation().y), measured: x * x + y * y };
    });
  });

  it("rolling hollow ball through a curve, fast: v² = 1.2 g h", () => {
    check("7 Rolling hollow ball", "through a curve, gravity 25", "m²/s²", (shift) => {
      const { speedSquared, height } = jump({ gravity: 25, friction: 0.6, shift });
      return { expected: 1.2 * 25 * height, measured: speedSquared };
    });
  });

  // This one moves more than a quarter of its radius per step, which is when Rapier starts to cut
  // steps short. It fails without maxCcdSubsteps in world.ts. See limit 6 in PLAN.md section 14.
  it("small ball sliding through a curve, very fast: v² = 2 g h", () => {
    check("Sliding ball", "radius 0.1 m, through a curve, gravity 25", "m²/s²", (shift) => {
      const { speedSquared, height } = jump({ gravity: 25, friction: 0, radius: 0.1, shift });
      return { expected: 2 * 25 * height, measured: speedSquared };
    });
  });
});

describe("a hollow ball rolls down a hill and jumps", () => {
  /** R = v² sin(2θ)/g with v² = 1.2 g h when it rolls, or 2 g h when it slides. The g cancels. */
  const distance = (share: number, height: number) => share * height * Math.sin(radians(2 * LIP));

  it.each(
    [0.25, 0.5].flatMap((radius) => [0.1, 1.6, 5, 9.8, 15, 25].map((gravity) => ({ radius, gravity }))),
  )("and goes the same distance at any gravity: radius $radius, gravity $gravity", ({ radius, gravity }) => {
    check("Fact 1: same jump", `radius ${radius} m, gravity ${gravity}`, "m", (shift) => {
      const { range, height } = jump({ gravity, friction: 0.6, radius, shift });
      return { expected: distance(1.2, height), measured: range };
    });
  });

  it("and goes 67% further without friction, from an upward lip to the same height", () => {
    check("Fact 2: friction 0", `lip ${LIP}° up, friction 0`, "m", (shift) => {
      const { range, height } = jump({ gravity: 9.8, friction: 0, shift });
      return { expected: distance(2, height), measured: range };
    });
    check("Fact 2: friction 0", `lip ${LIP}° up, sliding / rolling`, "x", (shift) => ({
      expected: 2 / 1.2,
      measured:
        jump({ gravity: 9.8, friction: 0, shift }).range / jump({ gravity: 9.8, friction: 0.6, shift }).range,
    }));
  });

  it("but only 29% further from a level lip", () => {
    const level = { gravity: 9.8, lip: 0, drop: 2 };
    check("Fact 2: friction 0", "level lip, 2 m drop, sliding / rolling", "x", (shift) => ({
      expected: Math.sqrt(2 / 1.2),
      measured: jump({ ...level, friction: 0, shift }).range / jump({ ...level, friction: 0.6, shift }).range,
    }));
  });
});

/** How steeply the hill points up at its end, in degrees. */
const LIP = 40;

/** A 30 degree hill of 8 m, then a smooth curve of radius 8 m, then half a metre straight at `lip`. */
function hill(lip: number): [x: number, y: number][] {
  let [x, y] = [0, 0];
  const profile: [number, number][] = [[x, y]];
  const go = (degrees: number, length: number) => {
    x += length * Math.cos(radians(degrees));
    y += length * Math.sin(radians(degrees));
    profile.push([x, y]);
  };
  const pieces = 300;
  const turn = (lip + 30) / pieces;
  go(-30, 8);
  for (let i = 0; i < pieces; i++) go(-30 + (i + 0.5) * turn, 2 * 8 * Math.sin(radians(turn / 2)));
  go(lip, 0.5);
  return profile;
}

/** A hollow ball at rest on the first piece of `profile`, `along` metres from its top. */
function hollowBallOn(
  profile: readonly (readonly [number, number])[],
  radius: number,
  along: number,
  values: Parameters<typeof create>[1],
) {
  const [[x0, y0], [x1, y1]] = [profile[0]!, profile[1]!];
  const length = Math.hypot(x1 - x0, y1 - y0);
  const [cos, sin] = [(x1 - x0) / length, (y1 - y0) / length];
  const start = { x: x0 + along * cos - radius * sin, y: y0 + along * sin + radius * cos };
  const world = create(
    [
      { id: "hill", type: "track", position: [0, 0, 0], profile, width: 4 },
      { id: "ball", type: "ball", position: [start.x, start.y, 0], radius, mass: 5, hollow: true },
    ],
    { ...values, airDensity: 0 },
  );
  return { world, start };
}

/** Lets a hollow ball roll down the hill and jump. */
function jump({ gravity, friction, shift, radius = 0.25, lip = LIP, drop = 0 }: {
  gravity: number;
  friction: number;
  shift: number;
  radius?: number;
  lip?: number;
  /** How far below the point where it leaves the lip the landing is. */
  drop?: number;
}) {
  const profile = hill(lip);
  const { world, start } = hollowBallOn(profile, radius, 0.4 + shift * 0.3, { gravity, friction });
  const ball = bodyOf(world, "ball");
  const endOfLip = profile.at(-1)![0] - radius * Math.sin(radians(lip));

  // It has left the lip after the last step in which anything but gravity changed its speed.
  let left = { ...ball.translation() };
  let speed = { ...ball.linvel() };
  runUntil(world, () => {
    const now = ball.linvel();
    const touched = Math.abs(now.x - speed.x) > 1e-4 || Math.abs(now.y - speed.y + gravity * FIXED_STEP) > 1e-3 * gravity * FIXED_STEP;
    if (touched) left = { ...ball.translation() };
    speed = { ...now };
    return !touched && ball.translation().x > endOfLip;
  });
  // `speed` is one step of gravity later than `left`.
  const speedSquared = speed.x ** 2 + (speed.y + gravity * FIXED_STEP) ** 2;
  return { range: flight(world, "ball", left, drop), speedSquared, height: start.y - left.y };
}

/** Distance along x from `from` to where a flying object comes down to `drop` below it. */
function flight(world: SimWorld, id: string, from: { x: number; y: number }, drop: number): number {
  const body = bodyOf(world, id);
  let before = body.translation();
  let after = before;
  runUntil(world, () => {
    [before, after] = [after, body.translation()];
    return after.y < from.y - drop && body.linvel().y < 0;
  });
  return before.x + crossing(before.y, after.y, from.y - drop) * (after.x - before.x) - from.x;
}
