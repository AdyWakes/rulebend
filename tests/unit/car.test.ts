import { beforeAll, describe, expect, it, vi } from "vitest";
import { CAR, carIds } from "../../src/sim/car.ts";
import { loadPhysics, type MissionObject, type SimWorld } from "../../src/sim/world.ts";
import { bodyOf, create, firstDifference, floor, radians, ramp, record, run, seconds, settingsOf } from "./simHelpers.ts";

/*
 * The car of prompt C6. Why its wheels collide as balls is in PLAN.md section 14, limit 5: every
 * kind of cylinder fails the parked test here by tens of metres.
 */
vi.setConfig({ testTimeout: 30_000 }); // a minute of parking takes a while on a slow machine
beforeAll(loadPhysics);

type Car = Extract<MissionObject, { type: "car" }>;
type Values = Parameters<typeof create>[1];

const NO_AIR = { airDensity: 0 };

/** Turned left by `degrees`, seen from above. */
const heading = (degrees: number) => [0, Math.sin(radians(degrees / 2)), 0, Math.cos(radians(degrees / 2))] as const;

function carOn(ground: readonly MissionObject[], options: Partial<Car> = {}, values: Values = {}) {
  const car: Car = { id: "car", type: "car", position: [0, CAR.rideHeight, 0], ...options };
  const world = create([...ground, car], { ...NO_AIR, ...values });
  return { world, car: bodyOf(world, "car"), parts: carIds("car").map((id) => bodyOf(world, id)) };
}

/** Rotates `v` by the way the car is turned. */
function turnedBy({ x, y, z, w }: { x: number; y: number; z: number; w: number }, [a, b, c]: readonly [number, number, number]) {
  const [p, q, r] = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
  return { x: a + w * p + y * r - z * q, y: b + w * q + z * p - x * r, z: c + w * r + x * q - y * p };
}

/** How far the wheels are from their place on the body: the largest of the four, in metres. */
function hingeGap(world: SimWorld): number {
  const body = bodyOf(world, "car");
  const { x, y, z } = body.translation();
  const gaps = carIds("car").slice(1).map((id, i) => {
    const place = turnedBy(body.rotation(), [
      ((i < 2 ? 1 : -1) * CAR.wheelbase) / 2,
      CAR.wheelRadius - CAR.rideHeight,
      ((i % 2 ? 1 : -1) * CAR.trackWidth) / 2,
    ]);
    const wheel = bodyOf(world, id).translation();
    return Math.hypot(x + place.x - wheel.x, y + place.y - wheel.y, z + place.z - wheel.z);
  });
  return Math.max(...gaps);
}

/** Movement, spin and height energy of the whole car, in joules. */
function energyOf(world: SimWorld): number {
  const gravity = world.physics.gravity.y;
  return carIds("car").reduce((sum, id) => {
    const body = bodyOf(world, id);
    const [v, s, i] = [body.linvel(), body.angvel(), body.effectiveAngularInertia()];
    const spin =
      i.m11 * s.x ** 2 + i.m22 * s.y ** 2 + i.m33 * s.z ** 2 + 2 * (i.m12 * s.x * s.y + i.m13 * s.x * s.z + i.m23 * s.y * s.z);
    return sum + 0.5 * body.mass() * (v.x ** 2 + v.y ** 2 + v.z ** 2) + 0.5 * spin - body.mass() * gravity * body.worldCom().y;
  }, 0);
}

/** Does any part of the first object push against the second one right now? */
function touching(world: SimWorld, a: string, b: string): boolean {
  let touches = false;
  world.physics.contactPair(bodyOf(world, a).collider(0), bodyOf(world, b).collider(0), (manifold) => {
    touches ||= manifold.numSolverContacts() > 0;
  });
  return touches;
}

it("weighs 1000 kg, faces +x and has a low centre of mass", () => {
  const { world, car, parts } = carOn([floor]);
  expect([...world.bodies.keys()]).toEqual([
    "floor", "car", "car-front-left", "car-front-right", "car-rear-left", "car-rear-right",
  ]);
  expect(parts.reduce((sum, part) => sum + part.mass(), 0)).toBeCloseTo(1000, 3);
  expect(car.worldCom().y).toBeCloseTo(0.5, 5);
  const [frontLeft, , , rearRight] = parts.slice(1).map((wheel) => wheel.translation());
  expect([frontLeft!.x, frontLeft!.y, frontLeft!.z].map((n) => +n.toFixed(5))).toEqual([1.25, 0.32, -0.76]);
  expect([rearRight!.x, rearRight!.y, rearRight!.z].map((n) => +n.toFixed(5))).toEqual([-1.25, 0.32, 0.76]);
});

it("refuses an object that has the id of one of its wheels", () => {
  expect(() => carOn([floor, { ...floor, id: "car-rear-left" }])).toThrow('"car-rear-left"');
});

describe("parked for a minute on flat ground", () => {
  it.each([
    { name: "default settings", values: {}, options: {} },
    { name: "turned 23 degrees", values: {}, options: { rotation: heading(23) } },
    { name: "turned 90 degrees", values: {}, options: { rotation: heading(90) } },
    { name: "turned 161 degrees", values: {}, options: { rotation: heading(161) } },
    { name: "locked wheels", values: {}, options: { lockedWheels: true } },
    { name: "friction 0, bounciness 0.95", values: { friction: 0, bounciness: 0.95 }, options: {} },
    { name: "friction 1.5, bounciness 0.95", values: { friction: 1.5, bounciness: 0.95 }, options: {} },
    { name: "gravity 0.1", values: { gravity: 0.1 }, options: {} },
    { name: "gravity 25", values: { gravity: 25 }, options: {} },
  ])("drifts less than 1 cm and does not jitter: $name", ({ values, options }) => {
    const { world, car, parts } = carOn([floor], options, values);
    const start = car.translation();
    run(world, seconds(1)); // settle
    const settled = parts.map((part) => part.translation());
    for (let i = 0; i < seconds(59); i++) {
      world.step();
      parts.forEach((part, k) => {
        if (part.isSleeping()) throw new Error("asleep"); // see limit 4 in PLAN.md section 14
        const [now, then, v] = [part.translation(), settled[k]!, part.linvel()];
        // Plain ifs, because a million calls to expect take longer than the physics.
        if (Math.hypot(now.x - then.x, now.y - then.y, now.z - then.z) > 0.001) throw new Error("moved over 1 mm");
        if (Math.hypot(v.x, v.y, v.z) > 0.001) throw new Error("faster than 1 mm/s");
      });
    }
    const end = car.translation();
    expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(0.01);
  });
});

describe("rolling", () => {
  it.each([5, 16].flatMap((launchSpeed) => [0, 23, 90, 161].map((degrees) => ({ launchSpeed, degrees }))))(
    "stays within 5 cm of a straight line for 30 m: $launchSpeed m/s, turned $degrees degrees",
    ({ launchSpeed, degrees }) => {
      const { world, car } = carOn([floor], { launchSpeed, rotation: heading(degrees) });
      const forward = turnedBy(car.rotation(), [1, 0, 0]);
      let along = 0;
      for (let i = 0; along < 30; i++) {
        if (i > seconds(10)) throw new Error("it never got there");
        world.step();
        const { x, z } = car.translation();
        along = x * forward.x + z * forward.z;
        expect(Math.abs(z * forward.x - x * forward.z)).toBeLessThan(0.05);
      }
      const { x, z } = car.linvel();
      expect(Math.abs(Math.hypot(x, z) / launchSpeed - 1)).toBeLessThan(0.02); // nothing brakes it
    },
  );
});

describe("locked wheels", () => {
  it.each([
    { friction: 0.3, gravity: 9.8 },
    { friction: 0.6, gravity: 9.8 },
    { friction: 1, gravity: 9.8 },
    { friction: 1.5, gravity: 9.8 },
    { friction: 0.6, gravity: 1.6 },
    { friction: 0.6, gravity: 25 },
  ])("stop it within 2% of v²/(2μg): friction $friction, gravity $gravity", ({ friction, gravity }) => {
    for (const launchSpeed of [12, 12.4, 13]) {
      const { world, car } = carOn([floor], { launchSpeed, lockedWheels: true }, { friction, gravity });
      for (let i = 0; car.linvel().x > 0.01; i++) {
        if (i > seconds(60)) throw new Error("it never stopped");
        world.step();
      }
      const { x, z } = car.translation();
      expect(Math.abs(x / (launchSpeed ** 2 / (2 * friction * gravity)) - 1)).toBeLessThan(0.02);
      expect(Math.abs(z)).toBeLessThan(0.05);
    }
  });
});

describe("wheels that lock on touching an object", () => {
  /** A road 1 m above a long pad. The car drives off its end and lands on the pad. */
  const road: MissionObject = { id: "road", type: "box", position: [-50, 0.5, 0], size: [100, 1, 6] };
  const pad: MissionObject = { id: "pad", type: "box", position: [100, -0.5, 0], size: [200, 1, 6] };
  const jump = { position: [-10, 1 + CAR.rideHeight, 0], launchSpeed: 16, lockWheelsOnTouching: "pad" } as const;
  /** How far each wheel has turned about its axle, seen from the body, in degrees. */
  const turns = ([body, ...wheels]: ReturnType<typeof carOn>["parts"]) =>
    wheels.map((wheel) => {
      const [a, b] = [body!.rotation(), wheel.rotation()];
      const [z, w] = [a.w * b.z - a.z * b.w - a.x * b.y + a.y * b.x, a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z];
      return (2 * Math.atan2(z, w) * 180) / Math.PI;
    });
  /** The largest of the four, also when a wheel passes 360 degrees. */
  const turnedSince = (before: number[], after: number[]) =>
    Math.max(...after.map((turn, i) => Math.abs(((turn - before[i]! + 540) % 360) - 180)));

  it.each([
    { name: "a normal landing", values: {} },
    { name: "a hard landing with full grip and bounce", values: { friction: 1.5, bounciness: 0.95, gravity: 25 } },
  ])("turn freely until the very step of the first touch, and never again: $name", ({ values }) => {
    const { world, parts } = carOn([road, pad], jump, values);
    const touchesPad = () => world.touches("car").some(({ object }) => object === "pad");
    let before = turns(parts);
    for (world.step(); !touchesPad(); world.step()) {
      if (world.steps > seconds(5)) throw new Error("it never landed");
      const now = turns(parts);
      if (world.steps > 1) expect(turnedSince(before, now)).toBeGreaterThan(8); // 50 rad/s is 12 degrees a step
      before = now;
    }
    expect(world.steps).toBeGreaterThan(seconds(0.5)); // it rolled on the road first, which did not lock them

    const locked = turns(parts);
    for (let i = 0; i < seconds(5); i++) {
      world.step();
      expect(turnedSince(locked, turns(parts))).toBeLessThan(0.1);
      expect(hingeGap(world)).toBeLessThan(0.03);
      for (const wheel of carIds("car").slice(1)) if (touching(world, "car", wheel)) throw new Error("a wheel touches the body");
    }
    expect(hingeGap(world)).toBeLessThan(0.001);
  });

  it.each([0.3, 0.6, 1.5])("then stop it within 2%% of v²/(2μg): friction %d", (friction) => {
    for (const launchSpeed of [12, 16]) {
      const { world, car } = carOn([floor], { launchSpeed, lockWheelsOnTouching: "floor" }, { friction });
      run(world, seconds(8));
      expect(Math.abs(car.linvel().x)).toBeLessThan(0.001);
      expect(Math.abs(car.translation().x / (launchSpeed ** 2 / (2 * friction * 9.8)) - 1)).toBeLessThan(0.02);
    }
  });

  it("never lock when the car touches something else", () => {
    const { world, parts } = carOn([road, { ...pad, id: "other" }, { ...pad, position: [100, -9, 0] }], jump);
    run(world, seconds(1.5));
    expect(world.touches("car").map(({ object }) => object)).toContain("other");
    const before = turns(parts);
    world.step();
    expect(turnedSince(before, turns(parts))).toBeGreaterThan(8);
  });

  it("are free again after a reset, and the second run is identical", () => {
    const { world } = carOn([road, pad], jump);
    const first = record(world, seconds(3));
    world.reset();
    expect(firstDifference(first, record(world, seconds(3)))).toBe("none");
  });

  it("need an object that exists", () => {
    expect(() => carOn([road, pad], { lockWheelsOnTouching: "pda" })).toThrow('"pda"');
    expect(() => carOn([road, pad], { lockWheelsOnTouching: "car" })).toThrow('"car"');
  });
});

describe("the motor", () => {
  /** Speeding up the car also means spinning up its wheels, which adds half their mass. */
  const inertia = 1000 + (4 * CAR.wheelMass) / 2;

  it.each([1000, 6000])("pushes steadily with %d N", (motorForce) => {
    const { world, car } = carOn([floor], { motorForce }, { friction: 1.5 });
    for (let second = 1; second <= 3; second++) {
      run(world, seconds(1));
      expect(Math.abs(car.linvel().x / ((motorForce / inertia) * second) - 1)).toBeLessThan(0.02);
    }
  });

  it("stops pushing at its top speed", () => {
    const { world, car } = carOn([floor], { motorForce: 6000 }, { friction: 1.5 });
    run(world, seconds(6));
    expect(Math.abs(car.linvel().x / CAR.motorTopSpeed - 1)).toBeLessThan(0.02);
  });

  it("only spins the wheels when friction is 0, and never too fast for Rapier", () => {
    const { world, car, parts } = carOn([floor], { motorForce: 6000 }, { friction: 0 });
    run(world, seconds(5));
    expect(Math.abs(car.translation().x)).toBeLessThan(0.01);
    const topSpin = CAR.motorTopSpeed / CAR.wheelRadius;
    for (const wheel of parts.slice(1)) expect(Math.abs(wheel.angvel().z / -topSpin - 1)).toBeLessThan(0.02);
  });
});

describe("zero gravity", () => {
  it.each([
    { name: "standing on the ground", options: {} },
    { name: "floating", options: { position: [0, 5, 0] as const } },
    { name: "launched along the ground", options: { launchSpeed: 9 } },
    { name: "launched in the air", options: { position: [0, 5, 0] as const, launchSpeed: 9 } },
    { name: "launched with locked wheels", options: { launchSpeed: 9, lockedWheels: true } },
  ])("keeps its speed, height and direction for 10 seconds: $name", ({ options }) => {
    const { world, car } = carOn([floor], options, { gravity: 0 });
    const [start, speed] = [car.translation(), car.linvel().x];
    run(world, seconds(10));
    const end = car.translation();
    expect(Math.abs(end.x - start.x - 10 * speed)).toBeLessThan(0.01 + 0.002 * 10 * speed);
    expect(Math.abs(end.y - start.y)).toBeLessThan(0.01);
    expect(Math.abs(end.z - start.z)).toBeLessThan(0.01);
    expect(turnedBy(car.rotation(), [0, 1, 0]).y).toBeGreaterThan(0.9999); // still upright
    expect(hingeGap(world)).toBeLessThan(0.001);
  });
});

describe("no wheel touches the body", () => {
  it("while it drives, after a slider changes, and after a reset", () => {
    const { world } = carOn([floor], { launchSpeed: 9 });
    const check = () => {
      for (let i = 0; i < seconds(1); i++) {
        world.step();
        for (const wheel of carIds("car").slice(1)) expect(touching(world, "car", wheel), wheel).toBe(false);
      }
    };
    check();
    expect(touching(world, "car-front-left", "floor")).toBe(true); // proves that `touching` works
    world.setSettings(settingsOf({ friction: 1.5, bounciness: 0.95 }));
    check();
    world.reset();
    check();
  });
});

describe("from flat ground onto a smooth 20 degree ramp, 2 m high", () => {
  it.each([
    { launchSpeed: 16, values: {} },
    { launchSpeed: 8, values: {} },
    { launchSpeed: 16, values: { friction: 0 } },
    { launchSpeed: 16, values: { friction: 1.5, bounciness: 0.95 } },
    { launchSpeed: 16, values: { gravity: 1.6 } },
    { launchSpeed: 16, values: { gravity: 25 } },
  ])("drives up smoothly at $launchSpeed m/s with $values", ({ launchSpeed, values }) => {
    const ground = ramp();
    const { world, car, parts } = carOn([ground], { launchSpeed, position: [-14, CAR.rideHeight, 0] }, values);
    const massHeight = () => parts.reduce((sum, part) => sum + part.mass() * part.worldCom().y, 0) / 1000;
    const bottom = massHeight();
    const endOfRamp = ground.profile.at(-1)![0];
    for (let i = 0; parts[1]!.translation().x < endOfRamp - 0.15; i++) {
      if (i > seconds(10)) throw new Error("it never reached the top");
      world.step();
      expect(touching(world, "car", "ramp"), "the body scrapes").toBe(false);
      expect(Math.abs(car.translation().z)).toBeLessThan(0.05);
    }
    const nose = turnedBy(car.rotation(), [1, 0, 0]);
    expect(Math.abs(Math.asin(nose.y) - radians(20))).toBeLessThan(radians(0.5));

    // Climbing costs m g h. Rolling wheels give back their spin as well, sliding ones keep it.
    const { gravity = 9.8, friction = 0.6 } = values as { gravity?: number; friction?: number };
    const share = friction === 0 ? 1 : 1000 / (1000 + (4 * CAR.wheelMass) / 2);
    const expected = Math.sqrt(launchSpeed ** 2 - 2 * gravity * (massHeight() - bottom) * share);
    const { x, y } = car.linvel();
    expect(Math.abs(Math.hypot(x, y) / expected - 1)).toBeLessThan(0.02);
  });
});

describe("survives without exploding", () => {
  const box = (id: string, x: number, y: number, z: number, sx: number, sy: number, sz: number): MissionObject => ({
    id, type: "box", position: [x, y, z], size: [sx, sy, sz],
  });
  /** As big as the real yard, and closed on all sides. */
  const yard = [
    box("floor", 0, -0.5, 0, 62, 1, 26), box("roof", 0, 13, 0, 62, 1, 26),
    box("front", 30.5, 6, 0, 1, 14, 26), box("back", -30.5, 6, 0, 1, 14, 26),
    box("left", 0, 6, -12.5, 62, 14, 1), box("right", 0, 6, 12.5, 62, 14, 1),
  ];
  const starts = {
    "into a wall": {},
    "dropped 5 m, turned": { position: [0, CAR.rideHeight + 5, 0] as const, rotation: heading(17) },
  };

  it.each(
    [0, 1.5].flatMap((friction) =>
      [0.2, 0.95].flatMap((bounciness) =>
        [0, 9.8, 25].flatMap((gravity) =>
          (["into a wall", "dropped 5 m, turned"] as const).map((start) => ({ friction, bounciness, gravity, start })),
        ),
      ),
    ),
  )("16 m/s $start: friction $friction, bounciness $bounciness, gravity $gravity", ({ start, ...values }) => {
    const { world, parts } = carOn(yard, { launchSpeed: 16, ...starts[start] }, values);
    const before = energyOf(world);
    // Rapier returns too much of a flat hit at high bounciness. See limit 9 in PLAN.md section 14.
    const most = values.bounciness > 0.9 ? 1.3 : 1.01;
    for (let i = 0; i < seconds(20); i++) {
      world.step();
      if (!(energyOf(world) < most * before)) throw new Error(`energy ${energyOf(world) / before} times the start`);
      if (!(hingeGap(world) < 0.03)) throw new Error(`a wheel is ${hingeGap(world)} m from its place`);
      for (const part of parts) {
        const { x, y, z } = part.translation();
        if (!(Math.abs(x) < 30 && Math.abs(z) < 12 && y > 0 && y < 12.5)) throw new Error("it left the yard");
      }
    }
    expect(energyOf(world)).toBeLessThan(before);
    expect(hingeGap(world)).toBeLessThan(0.002);
  });
});
