import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  PARAMS,
  PARAM_NAMES,
  defaultSettings,
  toSteps,
  toValue,
  type ParamName,
  type Settings,
} from "../../src/sim/params.ts";
import { FIXED_STEP } from "../../src/sim/runner.ts";
import { SimWorld, loadPhysics, type Mission, type MissionObject } from "../../src/sim/world.ts";

/** All the memory Rapier has. It can grow but never shrinks. */
let rapierMemory: WebAssembly.Memory;

beforeAll(async () => {
  const instantiate = vi.spyOn(WebAssembly, "instantiate");
  await loadPhysics();
  const { instance } = (await instantiate.mock.results[0]?.value) as { instance: WebAssembly.Instance };
  rapierMemory = instance.exports.memory as WebAssembly.Memory;
  instantiate.mockRestore();
});

const open: SimWorld[] = [];
afterEach(() => {
  for (const world of open.splice(0)) world.free();
});

/** Builds a world that is freed after the test. Settings are real values, not steps. */
function create(objects: readonly MissionObject[], values: Partial<Settings> = {}): SimWorld {
  const world = new SimWorld({ objects }, settingsOf(values));
  open.push(world);
  return world;
}

function settingsOf(values: Partial<Settings>): Settings {
  const steps = Object.entries(values).map(([name, value]) => [name, toSteps(name as ParamName, value)]);
  return { ...defaultSettings(), ...Object.fromEntries(steps) };
}

function bodyOf(world: SimWorld, id: string) {
  const body = world.bodies.get(id);
  if (!body) throw new Error(`no object "${id}"`);
  return body;
}

function run(world: SimWorld, steps: number): void {
  for (let i = 0; i < steps; i++) world.step();
}

const movingBodies = (world: SimWorld) => [...world.bodies.values()].filter((body) => body.isDynamic());

function runUntilAsleep(world: SimWorld): void {
  for (let i = 0; i < 1200; i++) {
    world.step();
    if (movingBodies(world).every((body) => body.isSleeping())) return;
  }
  throw new Error("still awake after 10 seconds");
}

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

// A turn of 20 degrees about z, so the floor rises towards +x.
const SLOPE = [0, 0, 0.17364817766693033, 0.984807753012208] as const;
const SIN_20 = 0.3420201433256687;
const COS_20 = 0.9396926207859084;

const floor: MissionObject = { id: "floor", type: "box", position: [0, -0.5, 0], size: [200, 1, 200] };

/** A bit of everything: a stack, a slope, fast objects, spinning, and hits between them. */
const busyYard: Mission = {
  objects: [
    floor,
    { id: "slope", type: "box", position: [6, 0.5, 0], rotation: SLOPE, size: [6, 0.4, 6] },
    { id: "crate-1", type: "box", position: [0, 0.5, 0], size: [1, 1, 1], mass: 60 },
    { id: "crate-2", type: "box", position: [0.1, 1.5, 0.1], size: [1, 1, 1], mass: 45 },
    { id: "crate-3", type: "box", position: [0.2, 2.5, 0], size: [1, 1, 1], mass: 30 },
    { id: "ball", type: "ball", position: [-8, 1, 0.2], radius: 0.25, mass: 7, velocity: [14, 2, 0], fast: true },
    { id: "drum", type: "cylinder", position: [6, 4, 0.5], radius: 0.3, height: 0.9, mass: 20 },
    { id: "slider", type: "box", position: [0, 0.2, 6], size: [1, 0.4, 1], mass: 10, velocity: [9, 0, -5] },
  ],
};

/** Position and rotation of every object after every step. */
function record(world: SimWorld, steps: number): number[][] {
  return Array.from({ length: steps }, () => {
    world.step();
    return [...world.bodies.values()].flatMap((body) => {
      const { x, y, z } = body.translation();
      const turn = body.rotation();
      return [x, y, z, turn.x, turn.y, turn.z, turn.w];
    });
  });
}

/** The first step where two recordings differ in any digit, or "none". */
function firstDifference(a: number[][], b: number[][]): number | "none" {
  expect(a.length).toBe(b.length);
  const step = a.findIndex((row, i) => row.some((value, k) => !Object.is(value, b[i]?.[k])));
  return step === -1 ? "none" : step;
}

describe("same settings, same result", () => {
  const settings = { bounciness: 0.5, gravityAngle: 5 };

  it("two runs give identical positions at every one of 1200 steps", () => {
    const first = record(create(busyYard.objects, settings), 1200);
    const second = record(create(busyYard.objects, settings), 1200);
    expect(first).toHaveLength(1200);
    expect(firstDifference(first, second)).toBe("none");

    // Proves the comparison can fail: one step of one slider changes the outcome.
    const other = record(create(busyYard.objects, { ...settings, bounciness: 0.51 }), 1200);
    expect(firstDifference(first, other)).not.toBe("none");
  });

  it("a reset run repeats the first one", () => {
    const world = create(busyYard.objects, settings);
    const first = record(world, 1200);
    world.reset();
    expect(firstDifference(first, record(world, 1200))).toBe("none");
  });

  it("reset keeps slider values that were changed", () => {
    const world = create(busyYard.objects);
    run(world, 50);
    world.setSettings(settingsOf(settings));
    world.reset();
    const expected = record(create(busyYard.objects, settings), 600);
    expect(firstDifference(expected, record(world, 600))).toBe("none");
  });

  it("setting the sliders before the first step is the same as building with them", () => {
    const world = create(busyYard.objects);
    world.setSettings(settingsOf(settings));
    const expected = record(create(busyYard.objects, settings), 600);
    expect(firstDifference(expected, record(world, 600))).toBe("none");
  });
});

describe("memory", () => {
  const megabytes = () => rapierMemory.buffer.byteLength / 1024 / 1024;

  it("200 resets do not grow memory", () => {
    const world = create(busyYard.objects);
    const playAndReset = () => {
      run(world, 30);
      world.setSettings(settingsOf({ friction: 0.3 }));
      run(world, 30);
      world.reset();
    };
    for (let i = 0; i < 5; i++) playAndReset(); // reach the normal working size
    const before = megabytes();
    for (let i = 0; i < 200; i++) playAndReset();
    expect(megabytes()).toBe(before);
  });

  it("the check above can see a leak: 200 worlds that are not freed do grow it", () => {
    const before = megabytes();
    for (let i = 0; i < 200; i++) run(create(busyYard.objects), 30);
    expect(megabytes()).toBeGreaterThan(before + 5);
  });
});

describe("changing a slider wakes sleeping objects", () => {
  const parked: MissionObject[] = [
    floor,
    { id: "crate", type: "box", position: [0, 0.5, 0], size: [1, 1, 1], mass: 60 },
    { id: "top crate", type: "box", position: [0, 1.5, 0], size: [1, 1, 1], mass: 30 },
    { id: "drum", type: "cylinder", position: [4, 0.45, 0], radius: 0.3, height: 0.9, mass: 20 },
    { id: "ball", type: "ball", position: [-4, 0.25, 0], radius: 0.25, mass: 7 },
  ];

  it.each(PARAM_NAMES)("%s, by a single step", (name) => {
    const world = create(parked);
    runUntilAsleep(world);

    world.setSettings({ ...defaultSettings(), [name]: PARAMS[name].default + 1 });
    expect(movingBodies(world).map((body) => body.isSleeping())).toEqual([false, false, false, false]);
    world.step();
    expect(movingBodies(world).map((body) => body.isSleeping())).toEqual([false, false, false, false]);
  });

  it("a ball asleep in zero gravity falls when gravity comes back", () => {
    const world = create([{ id: "ball", type: "ball", position: [0, 9, 0], radius: 0.25, mass: 1 }], {
      gravity: 0,
    });
    runUntilAsleep(world);
    world.setSettings(settingsOf({ gravity: 9.8 }));
    run(world, 120);
    const fallen = 9 - bodyOf(world, "ball").translation().y;
    expect(Math.abs(fallen / 4.9 - 1)).toBeLessThan(0.02); // half g t², after one second
  });

  // Rapier ignores new friction in a contact that is not moving. See setSettings.
  it.each(["asleep", "just settled"])("a crate parked on a slope slides when friction goes to 0 (%s)", (state) => {
    const world = create(
      [
        { id: "slope", type: "box", position: [0, 0, 0], rotation: SLOPE, size: [40, 1, 10] },
        { id: "crate", type: "box", position: [-SIN_20, COS_20, 0], rotation: SLOPE, size: [1, 1, 1], mass: 60 },
      ],
      { friction: 1, bounciness: 0 },
    );
    const crate = bodyOf(world, "crate");
    if (state === "asleep") runUntilAsleep(world);
    else run(world, 20);

    const start = crate.translation();
    world.setSettings(settingsOf({ friction: 0, bounciness: 0 }));
    run(world, 120);
    const end = crate.translation();
    const slid = Math.hypot(end.x - start.x, end.y - start.y);
    const expected = 0.5 * 9.8 * SIN_20; // half g sin(20°) t², after one second
    expect(Math.abs(slid / expected - 1)).toBeLessThan(0.02);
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
    run(world, 20);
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
    run(world, 6);
    const before = slab.linvel().x;
    run(world, 48);
    const measured = (before - slab.linvel().x) / (48 * FIXED_STEP) / 9.8;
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
    run(world, 240);
    expect([...world.bodies.keys()]).toEqual(["floor", "box", "ball", "drum"]);
    expect(bodyOf(world, "floor").isFixed()).toBe(true);
    for (const [id, height, mass] of [["box", 0.4, 60], ["ball", 0.3, 7], ["drum", 0.45, 20]] as const) {
      expect(bodyOf(world, id).translation().y).toBeCloseTo(height, 2);
      expect(bodyOf(world, id).mass()).toBeCloseTo(mass, 3);
    }
  });

  it("steps by exactly 1/120 s", () => {
    expect(create([]).physics.timestep).toBe(Math.fround(FIXED_STEP));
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
      id: "ball", type: "ball", position: [0.4, 0, 0], radius: 0.1, mass: 1, velocity: [100, 0, 0],
    } as const;
    const panel = { id: "panel", type: "box", position: [5, 0, 0], size: [0.05, 4, 4] } as const;
    const ballEndsBeyondPanel = (objects: MissionObject[]) => {
      const world = create(objects, { gravity: 0 });
      run(world, 30);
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
