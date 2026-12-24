import type RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PARAMS, defaultSettings, toValue, type ParamName, type Settings } from "../../src/sim/params.ts";
import { SimWorld, loadPhysics, type Mission, type MissionObject } from "../../src/sim/world.ts";
import {
  COS_20,
  SIN_20,
  SLOPE,
  bodyOf,
  busyYard,
  create,
  firstDifference,
  floor,
  movingBodies,
  record,
  run,
  seconds,
  settingsOf,
  track,
} from "./simHelpers.ts";

/** All the memory Rapier has. It can grow but never shrinks. */
let rapierMemory: WebAssembly.Memory;

beforeAll(async () => {
  const instantiate = vi.spyOn(WebAssembly, "instantiate");
  await loadPhysics();
  const { instance } = (await instantiate.mock.results[0]?.value) as { instance: WebAssembly.Instance };
  rapierMemory = instance.exports.memory as WebAssembly.Memory;
  instantiate.mockRestore();
});

/** The friction and bounciness Rapier uses in the contact between two objects. */
function contactOf(world: SimWorld, a: string, b: string) {
  let contact: { friction: number; bounciness: number } | undefined;
  const { narrowPhase, bodies } = world.physics;
  const [first, second] = [bodyOf(world, a).collider(0), bodyOf(world, b).collider(0)];
  narrowPhase.contactPair(first.handle, second.handle, bodies, (manifold) => {
    if (manifold.numSolverContacts() === 0) return;
    contact = { friction: manifold.friction(), bounciness: manifold.restitution() };
  });
  if (!contact) throw new Error(`"${a}" and "${b}" are not touching`);
  return contact;
}

describe("same settings, same result", () => {
  const settings = { bounciness: 0.5, gravityAngle: 5 };

  it("two runs give identical positions at every step for 10 seconds", () => {
    const first = record(create(busyYard.objects, settings), seconds(10));
    const second = record(create(busyYard.objects, settings), seconds(10));
    expect(first).toHaveLength(seconds(10));
    expect(firstDifference(first, second)).toBe("none");

    // Proves the comparison can fail: one step of one slider changes the outcome.
    const other = record(create(busyYard.objects, { ...settings, bounciness: 0.51 }), seconds(10));
    expect(firstDifference(first, other)).not.toBe("none");
  });

  it("a reset run repeats the first one", () => {
    const world = create(busyYard.objects, settings);
    const first = record(world, seconds(10));
    world.reset();
    expect(firstDifference(first, record(world, seconds(10)))).toBe("none");
  });

  it("a hollow ball on a track repeats too, also after a reset", () => {
    const profile = [[0, 0], [4, -2], [5, -2.3], [6, -2.4], [7, -2.3], [8, -2]] as const;
    const yard: MissionObject[] = [
      { id: "track", type: "track", position: [0, 0, 0], profile, width: 4 },
      { id: "ball", type: "ball", position: [0.6, 0.1, 0], radius: 0.25, mass: 5, hollow: true },
    ];
    const world = create(yard, settings);
    const first = record(world, seconds(5));
    expect(bodyOf(world, "ball").translation().x).toBeGreaterThan(8); // it rolled off the far end
    expect(firstDifference(first, record(create(yard, settings), seconds(5)))).toBe("none");
    world.reset();
    expect(firstDifference(first, record(world, seconds(5)))).toBe("none");
  });

  it("reset keeps slider values that were changed", () => {
    const world = create(busyYard.objects);
    run(world, seconds(0.4));
    world.setSettings(settingsOf(settings));
    world.reset();
    const expected = record(create(busyYard.objects, settings), seconds(5));
    expect(firstDifference(expected, record(world, seconds(5)))).toBe("none");
  });

  it("setting the sliders before the first step is the same as building with them", () => {
    const world = create(busyYard.objects);
    world.setSettings(settingsOf(settings));
    const expected = record(create(busyYard.objects, settings), seconds(5));
    expect(firstDifference(expected, record(world, seconds(5)))).toBe("none");
  });
});

describe("memory", () => {
  const megabytes = () => rapierMemory.buffer.byteLength / 1024 / 1024;

  it("200 resets do not grow memory", () => {
    const world = create(busyYard.objects);
    const playAndReset = () => {
      run(world, seconds(0.25));
      world.setSettings(settingsOf({ friction: 0.3 }));
      run(world, seconds(0.25));
      world.reset();
    };
    for (let i = 0; i < 5; i++) playAndReset(); // reach the normal working size
    const before = megabytes();
    for (let i = 0; i < 200; i++) playAndReset();
    expect(megabytes()).toBe(before);
  });

  it("200 resets do not grow memory when a car locks its wheels in every run", () => {
    const car = { id: "car", type: "car", position: [0, 0.8, 0], launchSpeed: 9, lockWheelsOnTouching: "floor" } as const;
    const world = create([floor, car]);
    const playAndReset = () => {
      run(world, seconds(0.1));
      world.reset();
    };
    for (let i = 0; i < 5; i++) playAndReset();
    const before = megabytes();
    for (let i = 0; i < 200; i++) playAndReset();
    expect(megabytes()).toBe(before);
  });

  it("the check above can see a leak: 200 worlds that are not freed do grow it", () => {
    const before = megabytes();
    for (let i = 0; i < 200; i++) run(create(busyYard.objects), seconds(0.25));
    expect(megabytes()).toBeGreaterThan(before + 5);
  });
});

describe("objects at rest", () => {
  const TEN_SECONDS = seconds(10);
  const parked: MissionObject[] = [
    floor,
    { id: "crate", type: "box", position: [0, 0.5, 0], size: [1, 1, 1], mass: 60 },
    { id: "top crate", type: "box", position: [0, 1.5, 0], size: [1, 1, 1], mass: 30 },
    { id: "drum", type: "cylinder", position: [4, 0.45, 0], radius: 0.3, height: 0.9, mass: 20 },
    { id: "ball", type: "ball", position: [-4, 0.25, 0], radius: 0.25, mass: 7 },
  ];
  const onSlope: MissionObject[] = [
    { id: "slope", type: "box", position: [0, 0, 0], rotation: SLOPE, size: [40, 1, 10] },
    { id: "crate", type: "box", position: [-SIN_20, COS_20, 0], rotation: SLOPE, size: [1, 1, 1], mass: 60 },
  ];
  const distance = (a: RAPIER.Vector, b: RAPIER.Vector) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  // Without a drum on its side: it rolls away by itself. See limit 5 in PLAN.md section 14.
  it.each([
    { name: "on flat ground", objects: parked, friction: 0.6 },
    { name: "on a 20 degree slope that slips below friction 0.364", objects: onSlope, friction: 0.37 },
  ])("never sleep, jitter or creep in a minute $name", ({ objects, friction }) => {
    const world = create(objects, { friction });
    run(world, seconds(1)); // settle
    const start = movingBodies(world).map((body) => body.translation());
    for (let i = 0; i < seconds(60); i++) {
      world.step();
      movingBodies(world).forEach((body, k) => {
        if (body.isSleeping()) throw new Error("asleep");
        expect(distance(body.linvel(), { x: 0, y: 0, z: 0 })).toBeLessThan(0.001); // 1 mm/s
        expect(distance(body.translation(), start[k]!)).toBeLessThan(0.001); // 1 mm
      });
    }
  });

  describe("react to one step of a slider after 10 seconds", () => {
    const ball: MissionObject = {
      id: "ball", type: "ball", position: [0, 0.25, 0], radius: 0.25, mass: 0.15,
      drag: { coefficient: 0.47, area: 0.196 },
    };
    /** Rests with `before`, then moves one slider by one step. Returns the move along x and y. */
    const nudge = (objects: MissionObject[], id: string, before: Partial<Settings>, name: ParamName, by = 1) => {
      const world = create(objects, before);
      const body = bodyOf(world, id);
      run(world, TEN_SECONDS);
      const start = body.translation();
      const settings = settingsOf(before);
      world.setSettings({ ...settings, [name]: settings[name] + by });
      run(world, seconds(4));
      const end = body.translation();
      return { world, x: end.x - start.x, y: end.y - start.y };
    };

    it("gravity: a floating ball begins to fall", () => {
      const { y } = nudge([ball], "ball", { gravity: 0, airDensity: 0 }, "gravity");
      expect(Math.abs(-y / (0.5 * 0.1 * 16) - 1)).toBeLessThan(0.02); // half g t², after 4 seconds
    });

    it("gravity angle: a ball begins to roll", () => {
      const { x } = nudge([floor, ball], "ball", { airDensity: 0 }, "gravityAngle");
      const expected = (0.5 * 9.8 * Math.sin(Math.PI / 180) * 16) / 1.4; // a rolling solid ball
      expect(Math.abs(x / expected - 1)).toBeLessThan(0.02);
    });

    it("friction: a crate that only just held begins to slide", () => {
      const { x } = nudge(onSlope, "crate", { friction: 0.37 }, "friction", -1);
      expect(x).toBeLessThan(-0.1); // downhill
    });

    it("bounciness: the contact takes the new value", () => {
      const { world } = nudge(parked, "crate", {}, "bounciness");
      expect(contactOf(world, "crate", "floor").bounciness).toBe(Math.fround(0.21));
    });

    it("air density: a ball in wind begins to roll", () => {
      expect(nudge([floor, ball], "ball", { airDensity: 0, wind: 10 }, "airDensity").x).toBeGreaterThan(0.1);
    });

    it("wind: a ball begins to roll", () => {
      expect(nudge([floor, ball], "ball", {}, "wind").x).toBeGreaterThan(0.1);
    });
  });

  it("a ball that floated in zero gravity for 10 seconds falls when gravity comes back", () => {
    const world = create([{ id: "ball", type: "ball", position: [0, 9, 0], radius: 0.25, mass: 1 }], {
      gravity: 0,
    });
    run(world, TEN_SECONDS);
    world.setSettings(settingsOf({ gravity: 9.8 }));
    run(world, seconds(1));
    const fallen = 9 - bodyOf(world, "ball").translation().y;
    expect(Math.abs(fallen / 4.9 - 1)).toBeLessThan(0.02); // half g t², after one second
  });

  // Rapier ignores new friction in a contact that is not moving. See setSettings.
  it.each(["after 10 seconds", "just settled", "put to sleep by hand"])(
    "a crate parked on a slope slides when friction goes to 0 (%s)",
    (state) => {
      const world = create(onSlope, { friction: 1, bounciness: 0 });
      const crate = bodyOf(world, "crate");
      run(world, state === "after 10 seconds" ? TEN_SECONDS : seconds(1 / 6));
      if (state === "put to sleep by hand") crate.sleep();

      const start = crate.translation();
      world.setSettings(settingsOf({ friction: 0, bounciness: 0 }));
      run(world, seconds(1));
      const slid = distance(crate.translation(), start);
      const expected = 0.5 * 9.8 * SIN_20; // half g sin(20°) t², after one second
      expect(Math.abs(slid / expected - 1)).toBeLessThan(0.02);
    },
  );
});

describe("very slow movement never freezes", () => {
  const shapes = [
    { id: "ball", type: "ball", position: [0, 0, 0], radius: 0.25, mass: 7 },
    { id: "crate", type: "box", position: [3, 0, 0], size: [1, 1, 1], mass: 60 },
    { id: "drum", type: "cylinder", position: [6, 0, 0], radius: 0.3, height: 0.9, mass: 20 },
  ] satisfies MissionObject[];

  it.each([0.1, 0.2])("objects dropped at gravity %d fall by the formula for 10 seconds", (gravity) => {
    const world = create(shapes, { gravity, airDensity: 0 });
    for (let second = 1; second <= 10; second++) {
      run(world, seconds(1));
      for (const body of movingBodies(world)) {
        expect(Math.abs(-body.translation().y / (0.5 * gravity * second ** 2) - 1)).toBeLessThan(0.02);
      }
    }
  });

  it("objects drifting at 5 cm/s in zero gravity keep their speed for 20 seconds", () => {
    const world = create(shapes.map((shape) => ({ ...shape, velocity: [0, 0, 0.05] as const })), { gravity: 0 });
    run(world, seconds(20));
    for (const body of movingBodies(world)) {
      expect(body.linvel().z).toBe(Math.fround(0.05));
      expect(Math.abs(body.translation().z / 1 - 1)).toBeLessThan(0.02);
    }
  });
});

describe("a real contact uses the slider values", () => {
  const touching: MissionObject[] = [
    floor,
    { id: "crate", type: "box", position: [0, 0.5, 0], size: [1, 1, 1], mass: 60 },
    { id: "top crate", type: "box", position: [0, 1.5, 0], size: [1, 1, 1], mass: 30 },
    { id: "drum", type: "cylinder", position: [4, 0.45, 0], radius: 0.3, height: 0.9, mass: 20 },
    { id: "ball", type: "ball", position: [-4, 0.25, 0], radius: 0.25, mass: 7 },
  ];
  const pairs = [["crate", "floor"], ["top crate", "crate"], ["drum", "floor"], ["ball", "floor"]] as const;

  // Rapier stores 32-bit numbers, so 0.6 reads back as 0.6000000238. Math.fround does the same.
  it("exactly, at every friction and bounciness step, while the objects keep touching", () => {
    const world = create(touching);
    run(world, seconds(1 / 6));
    for (let steps = 0; steps <= PARAMS.friction.max; steps++) {
      const settings = {
        ...defaultSettings(),
        friction: steps,
        bounciness: Math.min(steps, PARAMS.bounciness.max),
      };
      world.setSettings(settings);
      world.step();
      for (const [a, b] of pairs) {
        expect(contactOf(world, a, b), `${a} on ${b}`).toEqual({
          friction: Math.fround(toValue("friction", settings.friction)),
          bounciness: Math.fround(toValue("bounciness", settings.bounciness)),
        });
      }
    }
  });

  it.each([0, 0.05, 0.3, 0.6, 1, 1.5])("friction %d slows a sliding slab by that much gravity", (friction) => {
    const world = create(
      [
        floor,
        { id: "slab", type: "box", position: [0, 0.1, 0], size: [2, 0.2, 2], mass: 50, velocity: [8, 0, 0] },
      ],
      { friction, bounciness: 0 },
    );
    const slab = bodyOf(world, "slab");
    run(world, seconds(0.05));
    const before = slab.linvel().x;
    run(world, seconds(0.4));
    const measured = (before - slab.linvel().x) / 0.4 / 9.8;
    expect(slab.linvel().x).toBeGreaterThan(0); // still sliding, so friction acted all along
    expect(Math.abs(measured - friction)).toBeLessThanOrEqual(0.02 * friction);
  });

  it.each([0, 0.2, 0.5, 0.8, 0.95])("bounciness %d keeps that share of the speed", (bounciness) => {
    const world = create([floor, { id: "ball", type: "ball", position: [0, 3, 0], radius: 0.25, mass: 2 }], {
      bounciness,
    });
    const ball = bodyOf(world, "ball");
    let impact = 0;
    let rebound = 0;
    do {
      impact = rebound;
      world.step();
      rebound = ball.linvel().y;
    } while (rebound < impact); // while it is still speeding up downwards
    expect(impact).toBeLessThan(-7); // a real fall of 2.75 m
    expect(Math.abs(rebound / -impact - bounciness)).toBeLessThanOrEqual(0.02 * bounciness + 1e-6);
  });
});

describe("touches", () => {
  const ball = { id: "ball", type: "ball", position: [0, 0.25, 0], radius: 0.25, mass: 1 } as const;

  it("nothing while falling, then the exact spot on the ground", () => {
    const world = create([floor, { ...ball, position: [3, 2, -1], velocity: [4, 0, 0] }], { airDensity: 0 });
    let centre = bodyOf(world, "ball").translation();
    while (world.touches("ball").length === 0) {
      expect(centre.y).toBeGreaterThan(0.25);
      centre = bodyOf(world, "ball").translation();
      world.step();
    }
    expect(world.steps * (1 / 240)).toBeCloseTo(Math.sqrt((2 * 1.75) / 9.8), 1);
    const [{ object, point }] = world.touches("ball") as [ReturnType<typeof world.touches>[number]];
    expect(object).toBe("floor");
    expect([point[0], point[1], point[2]].map((n) => +n.toFixed(3))).toEqual([+centre.x.toFixed(3), 0, -1]);
  });

  // Rapier already lists a contact at a distance of 2 cm.
  it.each([
    { gap: 0.001, touched: false },
    { gap: -0.001, touched: true },
  ])("a ball that rolls past a wall with a gap of $gap m: $touched", ({ gap, touched }) => {
    const wall: MissionObject = { id: "wall", type: "box", position: [2, 0.5, -0.75 - gap], size: [1, 1, 1] };
    const world = create([floor, wall, { ...ball, velocity: [5, 0, 0] }], { airDensity: 0 });
    let touches = false;
    for (let i = 0; i < seconds(1); i++) {
      world.step();
      touches ||= world.touches("ball").some(({ object }) => object === "wall");
    }
    expect(bodyOf(world, "ball").translation().x).toBeGreaterThan(3); // it got past
    expect(touches).toBe(touched);
  });

  it("the wheels of a car count as the car, from both sides", () => {
    const world = create([floor, { id: "car", type: "car", position: [0, 0.8, 0] }, { ...ball, position: [1.25, 0.25, -1.32] }]);
    run(world, 2);
    expect(new Set(world.touches("car").map(({ object }) => object))).toEqual(new Set(["floor", "ball"]));
    expect(world.touches("ball").map(({ object }) => object)).toContain("car");
  });

  it("refuses an object that does not exist", () => {
    expect(() => create([floor]).touches("ball")).toThrow('"ball"');
  });
});

describe("wind that changes at set times", () => {
  const ball: MissionObject = {
    id: "ball", type: "ball", position: [0, 0, 0], radius: 0.25, mass: 1, drag: { coefficient: 0.47, area: 0.196 },
  };
  const windy = (windChanges: Mission["windChanges"], values: Partial<Settings> = {}) =>
    track(new SimWorld({ objects: [ball], windChanges: windChanges! }, settingsOf({ gravity: 0, ...values })));
  /** The change of speed in every step. */
  const pushes = (world: SimWorld, steps: number) =>
    Array.from({ length: steps }, () => {
      const before = bodyOf(world, "ball").linvel().x;
      world.step();
      return Math.sign(bodyOf(world, "ball").linvel().x - before);
    });

  it("a gust begins and ends on the exact step", () => {
    const sign = pushes(windy([{ at: 0.5, wind: 20 }, { at: 1, wind: -20 }]), seconds(1.5));
    expect(sign.slice(0, 120)).toEqual(Array(120).fill(0)); // the slider says no wind
    expect(sign.slice(120, 240)).toEqual(Array(120).fill(1));
    expect(sign.slice(240, 360)).toEqual(Array(120).fill(-1));
  });

  it("the slider counts until the first change, and not after it", () => {
    const sign = pushes(windy([{ at: 0.5, wind: 0 }], { wind: 20 }), seconds(1));
    expect(sign.slice(0, 120)).toEqual(Array(120).fill(1));
    expect(sign.slice(120)).toEqual(Array(120).fill(-1)); // still air slows it down

    const gust = windy([{ at: 0, wind: 20 }]); // from the first step, whatever the slider does
    gust.setSettings(settingsOf({ gravity: 0, wind: -30 }));
    expect(pushes(gust, 10)).toEqual(Array(10).fill(1));
  });

  it("gives the same digits as moving the slider by hand at that step, also after a reset", () => {
    const world = windy([{ at: 0.5, wind: 20 }, { at: 1, wind: 0 }]);
    const first = record(world, seconds(2));
    const byHand = windy([]);
    const expected = [0, 20, 0, 0].flatMap((wind) => {
      byHand.setSettings(settingsOf({ gravity: 0, wind }));
      return record(byHand, seconds(0.5));
    });
    expect(firstDifference(expected, first)).toBe("none");
    world.reset();
    expect(firstDifference(expected, record(world, seconds(2)))).toBe("none");
  });

  it("refuses times that go back, and a wind that is no number", () => {
    expect(() => windy([{ at: 2, wind: 5 }, { at: 1, wind: 0 }])).toThrow("Wind change 2");
    expect(() => windy([{ at: -1, wind: 5 }])).toThrow("Wind change 1");
    expect(() => windy([{ at: 1, wind: NaN }])).toThrow("Wind change 1");
  });
});

describe("building", () => {
  it("uses the full sizes and masses from the mission, in mission order", () => {
    const world = create(
      [
        floor,
        { id: "box", type: "box", position: [0, 0.6, 0], size: [1, 0.8, 1], mass: 60 },
        { id: "ball", type: "ball", position: [3, 0.5, 0], radius: 0.3, mass: 7 },
        { id: "drum", type: "cylinder", position: [6, 0.6, 0], radius: 0.3, height: 0.9, mass: 20 },
      ],
      { bounciness: 0 },
    );
    run(world, seconds(2));
    expect([...world.bodies.keys()]).toEqual(["floor", "box", "ball", "drum"]);
    expect(bodyOf(world, "floor").isFixed()).toBe(true);
    for (const [id, height, mass] of [["box", 0.4, 60], ["ball", 0.3, 7], ["drum", 0.45, 20]] as const) {
      expect(bodyOf(world, id).translation().y).toBeCloseTo(height, 2);
      expect(bodyOf(world, id).mass()).toBeCloseTo(mass, 3);
    }
  });

  it("steps by exactly 1/240 s", () => {
    expect(create([]).physics.timestep).toBe(Math.fround(1 / 240));
  });

  it("turns gravity by the angle: 0 is down, positive leans towards +x", () => {
    for (let angle = PARAMS.gravityAngle.min; angle <= PARAMS.gravityAngle.max; angle++) {
      const { x, y, z } = create([], { gravity: 10, gravityAngle: angle }).physics.gravity;
      expect(x).toBeCloseTo(10 * Math.sin((angle * Math.PI) / 180), 12);
      expect(y).toBeCloseTo(-10 * Math.cos((angle * Math.PI) / 180), 12);
      expect(z).toBe(0);
    }
    const down = create([]).physics.gravity;
    expect([down.x, Math.fround(down.y)]).toEqual([0, Math.fround(-9.8)]);
  });

  it("corrects rounded rotation digits, which would bend the shape", () => {
    const [, , z, w] = SLOPE;
    const world = create([
      { id: "slope", type: "box", position: [0, 0, 0], rotation: [0, 0, z * 1.05, w * 1.05], size: [9, 1, 9] },
    ]);
    const turn = bodyOf(world, "slope").rotation();
    expect(turn.z).toBeCloseTo(z, 6);
    expect(turn.w).toBeCloseTo(w, 6);
  });

  describe("fast objects", () => {
    // It moves 0.83 m a step: from x = 4.57 straight to 5.40, clear of the panel both times.
    const ball = {
      id: "ball", type: "ball", position: [0.4, 0, 0], radius: 0.1, mass: 1, velocity: [200, 0, 0],
    } as const;
    const panel = { id: "panel", type: "box", position: [5, 0, 0], size: [0.05, 4, 4] } as const;
    const ballEndsBeyondPanel = (objects: MissionObject[]) => {
      const world = create(objects, { gravity: 0 });
      run(world, seconds(0.25));
      return bodyOf(world, "ball").translation().x > bodyOf(world, "panel").translation().x;
    };

    it("never skip through a fixed panel, marked fast or not", () => {
      expect(ballEndsBeyondPanel([panel, ball])).toBe(false);
      expect(ballEndsBeyondPanel([panel, { ...ball, fast: true }])).toBe(false);
    });

    it("do not skip through a loose panel when marked fast, and do when not", () => {
      const loose = { ...panel, mass: 1000 };
      expect(ballEndsBeyondPanel([loose, { ...ball, fast: true }])).toBe(false);
      expect(ballEndsBeyondPanel([loose, ball])).toBe(true);
    });
  });

  it("refuses two objects with one id, and settings that are not allowed steps", () => {
    expect(() => create([floor, floor])).toThrow('"floor"');
    expect(() => new SimWorld({ objects: [] }, { ...defaultSettings(), friction: 0.6 })).toThrow(RangeError);
    const world = create([]);
    expect(() => world.setSettings({ ...defaultSettings(), gravity: 251 })).toThrow(RangeError);
  });
});
