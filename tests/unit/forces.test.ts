import { beforeAll, describe, expect, it } from "vitest";
import { dragForce, type Air, type Drag } from "../../src/sim/forces.ts";
import type { Settings } from "../../src/sim/params.ts";
import { FIXED_STEP } from "../../src/sim/runner.ts";
import { loadPhysics, type MissionObject, type SimWorld, type Vec3 } from "../../src/sim/world.ts";
import {
  bodyOf,
  busyYard,
  create,
  firstDifference,
  floor,
  record,
  run,
  runUntilAsleep,
  settingsOf,
} from "./simHelpers.ts";

beforeAll(loadPhysics);

const ballDrag = (radius: number): Drag => ({ coefficient: 0.47, area: Math.PI * radius * radius });

const bowlingBall = { id: "bowling ball", type: "ball", radius: 0.108, mass: 7, drag: ballDrag(0.108) } as const;
const beachBall = { id: "beach ball", type: "ball", radius: 0.25, mass: 0.15, drag: ballDrag(0.25) } as const;
const crate = {
  id: "crate", type: "box", size: [1.5, 1, 1], mass: 45, drag: { coefficient: 1.05, area: 1 },
} as const;

/** One object alone in the air, without gravity unless asked for. */
function flying(
  object: typeof bowlingBall | typeof beachBall | typeof crate,
  velocity: Vec3,
  values: Partial<Settings>,
): SimWorld {
  return create([{ ...object, position: [0, 0, 0], velocity }], { gravity: 0, ...values });
}

/** How far off `measured` is, as a share of `expected`. */
const error = (measured: number, expected: number) => Math.abs(measured / expected - 1);

describe("the force", () => {
  const drag = { coefficient: 0.5, area: 2 };
  const force = (velocity: Vec3, air: Air, mass = 1000) => {
    const [x, y, z] = velocity;
    const result = dragForce(drag, mass, { x, y, z }, air);
    return [result.x, result.y, result.z];
  };
  const expectClose = (actual: number[], expected: number[]) =>
    actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i] ?? NaN, 10));

  // The air passes at 5 m/s in both, so the size is 0.5 * 1.2 * 0.5 * 2 * 5² = 15 N.
  it("is 0.5 * rho * Cd * A * v², against the movement through the air", () => {
    expectClose(force([3, 4, 0], { density: 1.2, wind: 0 }), [-9, -12, 0]);
    expectClose(force([2, 0, 4], { density: 1.2, wind: 5 }), [9, 0, -12]);
  });

  it("is 4 times as strong at twice the speed, and twice as strong in twice the air", () => {
    expectClose(force([6, 8, 0], { density: 1.2, wind: 0 }), [-36, -48, 0]);
    expectClose(force([3, 4, 0], { density: 2.4, wind: 0 }), [-18, -24, 0]);
  });

  it("is zero without air, and when the object moves with the wind", () => {
    expectClose(force([3, 4, 5], { density: 0, wind: 30 }), [0, 0, 0]);
    expectClose(force([-7.5, 0, 0], { density: 3, wind: -7.5 }), [0, 0, 0]);
  });

  it("never takes away more than the whole speed through the air in one step", () => {
    const mass = 0.001;
    const [x = 0, y = 0, z = 0] = force([3, 4, -2], { density: 3, wind: 30 }, mass);
    const after = [3, 4, -2].map((speed, i) => speed + ([x, y, z][i]! / mass) * FIXED_STEP);
    expectClose(after, [30, 0, 0]); // exactly as fast as the wind, not past it
  });
});

describe("in the world", () => {
  it("no air means no force, however strong the wind", () => {
    const world = flying(beachBall, [3, 4, 5], { airDensity: 0, wind: 30 });
    const ball = bodyOf(world, "beach ball");
    for (let i = 0; i < 1200; i++) {
      world.step();
      expect(ball.userForce()).toEqual({ x: 0, y: 0, z: 0 });
      expect(ball.linvel()).toEqual({ x: 3, y: 4, z: 5 });
    }
  });

  it("still air slows a moving object by the exact formula", () => {
    const world = flying(beachBall, [0, 0, 14], { airDensity: 1.2 });
    const ball = bodyOf(world, "beach ball");
    // m dv/dt = -k v² gives v = v0 / (1 + k v0 t / m).
    const k = 0.5 * 1.2 * 0.47 * Math.PI * 0.25 ** 2;
    let last = 14;
    for (let step = 1; step <= 600; step++) {
      world.step();
      const speed = ball.linvel().z;
      expect(speed).toBeLessThan(last);
      expect(error(speed, 14 / (1 + (k * 14 * step * FIXED_STEP) / 0.15))).toBeLessThan(0.02);
      last = speed;
    }
    expect(last).toBeLessThan(1); // it really lost most of its speed
  });

  it("an object moving with the wind feels nothing", () => {
    const world = flying(beachBall, [12, 0, 0], { airDensity: 3, wind: 12 });
    const ball = bodyOf(world, "beach ball");
    for (let i = 0; i < 1200; i++) {
      world.step();
      expect(ball.userForce()).toEqual({ x: 0, y: 0, z: 0 });
      expect(ball.linvel()).toEqual({ x: 12, y: 0, z: 0 });
    }
  });

  it.each([
    { object: beachBall, gravity: 9.8, airDensity: 1.2 },
    { object: bowlingBall, gravity: 9.8, airDensity: 1.2 },
    { object: crate, gravity: 9.8, airDensity: 1.2 },
    { object: beachBall, gravity: 25, airDensity: 3 },
    { object: beachBall, gravity: 1.6, airDensity: 0.05 },
    { object: bowlingBall, gravity: 25, airDensity: 3 },
  ])("terminal speed: $object.id at gravity $gravity and air $airDensity", ({ object, gravity, airDensity }) => {
    const { coefficient, area } = object.drag;
    const expected = Math.sqrt((2 * object.mass * gravity) / (airDensity * coefficient * area));
    const world = flying(object, [0, 0, 0], { gravity, airDensity });
    run(world, Math.ceil((5 * expected) / gravity / FIXED_STEP)); // then 0.01% below it in theory
    expect(error(-bodyOf(world, object.id).linvel().y, expected)).toBeLessThan(0.02);
  });

  it("forces never build up: each step holds only its own", () => {
    const world = flying(beachBall, [0, 9, 0], { airDensity: 1.2, wind: 8, gravity: 9.8 });
    const ball = bodyOf(world, "beach ball");
    for (let i = 0; i < 600; i++) {
      const expected = dragForce(beachBall.drag, beachBall.mass, ball.linvel(), { density: 1.2, wind: 8 });
      world.step();
      const { x, y, z } = ball.userForce();
      // Rapier stores 32-bit numbers. Adding 0 turns -0 into 0, which toEqual tells apart.
      expect([x, y, z]).toEqual([expected.x, expected.y, expected.z].map((n) => Math.fround(n) + 0));
    }
    world.setSettings(settingsOf({ airDensity: 0, wind: 8, gravity: 0 }));
    world.step();
    expect(ball.userForce()).toEqual({ x: 0, y: 0, z: 0 });
  });

  // Without the limit, the first step alone would fling this sheet to thousands of m/s.
  it("a sheet as light as a leaf never overshoots the wind", () => {
    const world = create(
      [
        {
          id: "sheet", type: "box", position: [0, 0, 0], size: [1, 1, 0.01], mass: 0.001,
          velocity: [-30, 20, 0], drag: { coefficient: 1.2, area: 1 },
        },
      ],
      { gravity: 0, airDensity: 3, wind: 30 },
    );
    for (let i = 0; i < 240; i++) {
      world.step();
      const { x, y } = bodyOf(world, "sheet").linvel();
      expect(x).toBeCloseTo(30, 4);
      expect(y).toBeCloseTo(0, 4);
    }
  });

  it("an object without drag ignores the air", () => {
    const world = create(
      [{ id: "ball", type: "ball", position: [0, 0, 0], radius: 0.25, mass: 1, velocity: [5, 0, 0] }],
      { gravity: 0, airDensity: 3, wind: -30 },
    );
    run(world, 600);
    expect(bodyOf(world, "ball").linvel()).toEqual({ x: 5, y: 0, z: 0 });
  });
});

describe("a bowling ball and a beach ball dropped 5 m", () => {
  /** Seconds until each ball hits the floor. The 5 m is measured from the bottom of the ball. */
  function landingTimes(airDensity: number) {
    const world = create(
      [
        floor,
        { ...bowlingBall, position: [-1, 5 + bowlingBall.radius, 0] },
        { ...beachBall, position: [1, 5 + beachBall.radius, 0] },
      ],
      { airDensity },
    );
    const landing = (id: string) => ({ body: bodyOf(world, id), speed: 0, time: 0 });
    const [bowling, beach] = [landing("bowling ball"), landing("beach ball")];
    for (let step = 1; bowling.time === 0 || beach.time === 0; step++) {
      if (step > 600) throw new Error("a ball never landed");
      world.step();
      for (const ball of [bowling, beach]) {
        const speed = ball.body.linvel().y;
        // A falling ball only gets faster downwards, until the floor stops it.
        if (ball.time === 0 && speed > ball.speed) ball.time = step * FIXED_STEP;
        ball.speed = speed;
      }
    }
    return { bowling: bowling.time, beach: beach.time };
  }

  /** The exact fall time with drag: (vt / g) acosh(exp(g h / vt²)). */
  function exactTime({ mass, drag }: { mass: number; drag: Drag }, airDensity: number): number {
    const terminal = Math.sqrt((2 * mass * 9.8) / (airDensity * drag.coefficient * drag.area));
    return (terminal / 9.8) * Math.acosh(Math.exp((9.8 * 5) / terminal ** 2));
  }

  it("land about 0.32 s apart in normal air", () => {
    const { bowling, beach } = landingTimes(1.2);
    expect(Math.abs(beach - bowling - 0.32)).toBeLessThan(0.01);
    expect(error(bowling, exactTime(bowlingBall, 1.2))).toBeLessThan(0.02);
    expect(error(beach, exactTime(beachBall, 1.2))).toBeLessThan(0.02);
  });

  it("land together without air", () => {
    const { bowling, beach } = landingTimes(0);
    expect(beach).toBe(bowling); // on the very same step
    expect(error(beach, Math.sqrt((2 * 5) / 9.8))).toBeLessThan(0.02);
  });
});

describe("wind on a resting object", () => {
  const resting = [
    { object: { ...beachBall, position: [0, 0.25, 0] }, wind: 5 },
    { object: { ...crate, position: [0, 0.5, 0] }, wind: 28 },
  ] satisfies { object: MissionObject; wind: number }[];
  const cases = resting.flatMap(({ object, wind }) => [
    { object, id: object.id, wind },
    { object, id: object.id, wind: -wind },
  ]);

  it.each(cases)("$wind m/s wakes a sleeping $id and pushes it that way", ({ object, id, wind }) => {
    const world = create([floor, object]);
    const body = bodyOf(world, id);
    runUntilAsleep(world);
    const start = body.translation().x;

    world.setSettings(settingsOf({ wind }));
    run(world, 120);
    expect(body.isSleeping()).toBe(false);
    expect((body.translation().x - start) * Math.sign(wind)).toBeGreaterThan(0.5);
    expect(body.linvel().x * Math.sign(wind)).toBeGreaterThan(0);
  });

  // setSettings wakes everything itself, so this puts the object to sleep in the wind instead.
  it.each(cases)("$wind m/s wakes a $id that fell asleep while it was blowing", ({ object, id, wind }) => {
    const world = create([floor, object], { wind });
    const body = bodyOf(world, id);
    run(world, 2); // Rapier wakes every new body on its first step
    body.sleep();
    expect(body.isSleeping()).toBe(true);
    const start = body.translation().x;
    run(world, 120);
    expect(body.isSleeping()).toBe(false);
    expect((body.translation().x - start) * Math.sign(wind)).toBeGreaterThan(0.5);
  });

  // Rapier puts anything this slow to sleep after half a second, even while it speeds up.
  it("a light breeze keeps a ball rolling, at the speed the formula gives", () => {
    const world = create([floor, { ...beachBall, position: [0, 0.25, 0] }], { wind: 0.5 });
    const ball = bodyOf(world, "beach ball");
    // A rolling solid ball resists like 1.4 times its mass: v = w (c w t) / (1 + c w t).
    const c = (0.5 * 1.2 * 0.47 * Math.PI * 0.25 ** 2) / (1.4 * 0.15);
    for (const seconds of [2, 4, 6, 8, 10]) {
      run(world, 240);
      const gained = c * 0.5 * seconds;
      expect(error(ball.linvel().x, (0.5 * gained) / (1 + gained))).toBeLessThan(0.02);
    }
  });

  it("lets objects sleep when there is no air to push them", () => {
    const world = create([floor, { ...beachBall, position: [0, 0.25, 0] }], { airDensity: 0, wind: 30 });
    runUntilAsleep(world);
    run(world, 120);
    expect(bodyOf(world, "beach ball").isSleeping()).toBe(true);
  });
});

describe("same settings, same result, with wind on", () => {
  const windyYard = busyYard.objects.map((object) =>
    object.mass === undefined ? object : { ...object, drag: { coefficient: 0.8, area: 0.6 } },
  );
  const settings = { wind: 12.5, bounciness: 0.5 };

  it("two runs give identical positions at every one of 1200 steps, and so does a reset", () => {
    const world = create(windyYard, settings);
    const first = record(world, 1200);
    expect(first).toHaveLength(1200);
    expect(firstDifference(first, record(create(windyYard, settings), 1200))).toBe("none");
    world.reset();
    expect(firstDifference(first, record(world, 1200))).toBe("none");

    // Proves the comparison can fail: one step of the wind slider changes the outcome.
    const other = record(create(windyYard, { ...settings, wind: 13 }), 1200);
    expect(firstDifference(first, other)).not.toBe("none");
  });
});
