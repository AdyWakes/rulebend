import { beforeAll, describe, expect, it } from "vitest";
import { CAR } from "../../src/sim/car.ts";
import type { PassCheck, Zone } from "../../src/sim/checks.ts";
import { Runner, type PlayableMission } from "../../src/sim/runner.ts";
import type { Settings } from "../../src/sim/params.ts";
import { loadPhysics, type MissionObject } from "../../src/sim/world.ts";
import { floor, play, ramp, settingsOf, track } from "./simHelpers.ts";

/*
 * Every pass check of prompt C7 with a clear pass, a clear fail and a near miss, in small versions
 * of the planned missions. A near miss is one slider step away from winning, or close to it. To
 * prove that its number is right, the limit is then moved by that much: 1 mm less must still fail
 * and 1 mm more must pass.
 */
beforeAll(loadPhysics);

type Values = Partial<Settings>;

function passes(mission: PlayableMission, values: Values): void {
  const { state, miss } = play(mission, values);
  expect({ state, miss }).toEqual({ state: "passed", miss: undefined });
}

function fails(mission: PlayableMission, values: Values, sentence: string): number {
  const { state, miss } = play(mission, values);
  expect({ state, sentence: miss?.sentence }).toEqual({ state: "failed", sentence });
  expect(Number.isFinite(miss!.by) && miss!.by >= 0).toBe(true);
  return miss!.by;
}

/** Fails by `sentence`, and by exactly that much: `loosened` moves the limit. */
function justFails(
  mission: PlayableMission,
  values: Values,
  sentence: string,
  loosened: (by: number) => Partial<PlayableMission>,
  margin = 0.001,
): number {
  const by = fails(mission, values, sentence);
  expect(play({ ...mission, ...loosened(by - margin) }, values).state).toBe("failed");
  passes({ ...mission, ...loosened(by + margin) }, values);
  return by;
}

const lowFloor: MissionObject = { ...floor, position: [0, -0.51, 0] };

describe("firstTouchInZone: a car jumps off a ramp and must land 20 to 28 m further (mission 1)", () => {
  const start = ramp();
  const end = start.profile.at(-1)![0] - 16;
  const mission: PlayableMission = {
    objects: [
      lowFloor, // 1 cm below the ramp, or the car would touch both. See limit 6 in PLAN.md section 14.
      { ...start, position: [-16, 0, 0] },
      { id: "platform", type: "box", position: [end + 26, 1.5, 0], size: [20, 1, 6] },
      { id: "car", type: "car", position: [-28, CAR.rideHeight, 0], launchSpeed: 16 },
    ],
    zones: { target: { x: [end + 20, end + 28] } },
    pass: { type: "firstTouchInZone", object: "car", zone: "target", ignore: ["ramp"] },
    timeLimit: 15,
  };

  it("clear pass", () => passes(mission, { gravity: 6.5 }));
  it("clear fail, on both sides", () => {
    fails(mission, { gravity: 20 }, "10.6 m short");
    fails(mission, { gravity: 4.8 }, "4.3 m too far");
  });
  it("near miss: one slider step", () => {
    passes(mission, { gravity: 7.3 });
    justFails(mission, { gravity: 7.4 }, "30 cm short", (by) => ({ zones: { target: { x: [end + 20 - by, end + 28] } } }));
  });
  it("fails when the car never comes down", () => {
    fails(mission, { gravity: 0 }, "Left the yard, 10.8 m too far");
  });
  it("needs every point of the touch inside", () => {
    // A crate lands flat, 1 m wide, with its middle 40 cm inside the zone.
    const crate: MissionObject = { id: "crate", type: "box", position: [0.4, 3, 0], size: [1, 1, 1], mass: 9 };
    const pass: PassCheck = { type: "firstTouchInZone", object: "crate", zone: "target" };
    const landing: PlayableMission = { objects: [floor, crate], zones: { target: { x: [0, 5] } }, pass, timeLimit: 5 };
    fails(landing, {}, "10 cm outside the zone");
    passes({ ...landing, zones: { target: { x: [-0.11, 5] } } }, {});
  });
});

describe("restsInZone: the front of a sliding car must stop between two lines (mission 2)", () => {
  const front = CAR.bodySize[0] / 2;
  const mission: PlayableMission = {
    objects: [floor, { id: "car", type: "car", position: [0, CAR.rideHeight, 0], launchSpeed: 12, lockedWheels: true }],
    zones: { lines: { x: [front + 10, front + 12] } },
    pass: { type: "restsInZone", object: "car", zone: "lines", at: [front, 0, 0], seconds: 1 },
    timeLimit: 10,
  };

  it("clear pass", () => passes(mission, { friction: 0.67 }));
  it("clear fail, on both sides", () => {
    fails(mission, { friction: 0.3 }, "12.5 m too far"); // it did cross the zone
    fails(mission, { friction: 1 }, "2.7 m short");
  });
  it("near miss: one slider step", () => {
    passes(mission, { friction: 0.62 });
    justFails(mission, { friction: 0.61 }, "4 cm too far", (by) => ({ zones: { lines: { x: [front + 10, front + 12 + by] } } }));
  });
  it("must rest as long as asked, and says so when time runs out first", () => {
    const { world } = play(mission, { friction: 0.67 });
    const stopped = 12 / (0.67 * 9.8);
    expect(world.steps / 240 - stopped).toBeGreaterThan(0.95);
    expect(world.steps / 240 - stopped).toBeLessThan(1.05);
    fails({ ...mission, timeLimit: 2.5 }, { friction: 0.67 }, "Out of time, it was still moving");
    passes({ ...mission, pass: { ...(mission.pass as Extract<PassCheck, { type: "restsInZone" }>), seconds: 3 } }, { friction: 0.67 });
  });
});

describe("heightBetween: a dropped ball must bounce above 3 m and below 4 m (mission 3)", () => {
  const radius = 0.15;
  const pass = { type: "heightBetween", object: "ball", above: 3 + radius, below: 4 - radius } as const;
  const mission: PlayableMission = {
    objects: [floor, { id: "ball", type: "ball", position: [0, 5, 0], radius, mass: 1 }],
    pass,
    timeLimit: 10,
  };

  it("clear pass", () => passes(mission, { bounciness: 0.83 }));
  it("clear fail, on both sides", () => {
    fails(mission, { bounciness: 0.5 }, "1.8 m too low");
    fails(mission, { bounciness: 0.95 }, "67 cm too high");
  });
  it("near miss: one slider step, on both sides", () => {
    passes(mission, { bounciness: 0.79 });
    justFails(mission, { bounciness: 0.78 }, "6 cm too low", (by) => ({ pass: { ...pass, above: pass.above - by } }));
    passes(mission, { bounciness: 0.87 });
    justFails(mission, { bounciness: 0.88 }, "4 cm too high", (by) => ({ pass: { ...pass, below: pass.below + by } }));
  });
  it("fails when it never bounces", () => {
    fails(mission, { gravity: 0, bounciness: 0.83 }, "It never bounced");
    fails(mission, { bounciness: 0 }, "3.0 m too low");
  });
});

describe("landTogether: a bowling ball and a beach ball must land within 0.1 s (mission 4)", () => {
  const pass = { type: "landTogether", objects: ["bowling-ball", "beach-ball"], within: 0.1 } as const;
  const mission: PlayableMission = {
    objects: [
      floor,
      { id: "bowling-ball", type: "ball", position: [0, 5.108, 0], radius: 0.108, mass: 7, drag: { coefficient: 0.47, area: 0.0366 } },
      { id: "beach-ball", type: "ball", position: [2, 5.25, 0], radius: 0.25, mass: 0.15, hollow: true, drag: { coefficient: 0.47, area: 0.196 } },
    ],
    pass,
    timeLimit: 10,
  };

  it("clear pass", () => passes(mission, { airDensity: 0.1 }));
  it("clear fail", () => void fails(mission, {}, "0.22 s too far apart"));
  it("near miss: one slider step, and only one physics step too late", () => {
    passes(mission, { airDensity: 0.35 });
    const loosened = (by: number) => ({ pass: { ...pass, within: pass.within + by } });
    const by = justFails(mission, { airDensity: 0.4 }, "Less than 0.01 s too far apart", loosened, 1 / 400);
    expect(by).toBeCloseTo(1 / 240, 10);
  });
  it("fails when one ball or both never land", () => {
    fails(mission, { gravity: 0 }, "Nothing landed");
    fails({ ...mission, timeLimit: 1.05 }, {}, "Out of time, not everything landed");
  });
  it("does not count a hit between the two as a landing", () => {
    const [ground, bowling, beach] = mission.objects as [MissionObject, MissionObject, MissionObject];
    const above = { ...mission, objects: [ground, { ...bowling, position: [0.05, 6, 0] }, { ...beach, position: [0, 5, 0] }] } as PlayableMission;
    const runner = track(new Runner(above, settingsOf({ airDensity: 3 }))); // the heavy ball catches up in the air
    runner.start();
    let hits = 0;
    const landed = new Set<string>();
    while (runner.state === "running") {
      runner.step();
      for (const id of pass.objects) {
        for (const { object } of runner.world.touches(id)) {
          if (object === "floor") landed.add(id);
          else if (landed.size === 0) hits++;
        }
      }
    }
    expect(hits).toBeGreaterThan(0);
    expect(landed).toEqual(new Set(pass.objects)); // it was decided by the floor
  });
});

/** Two crates in a gust of 28 m/s that ends after 4 s. */
const crates = (["anchor", "feather"] as const).map((id, i): MissionObject => ({
  id, type: "box", position: [0, 0.5, 4 * i], size: [1.5, 1, 1], mass: id === "anchor" ? 60 : 45, drag: { coefficient: 1.05, area: 1 },
}));
const gust = { objects: [floor, ...crates], windChanges: [{ at: 0, wind: 28 }, { at: 4, wind: 0 }], timeLimit: 10 };
const holds = { type: "staysStill", object: "anchor", within: 0.1 } as const;
const slides = { type: "movesAway", object: "feather", distance: 2 } as const;

describe("staysStill: the heavy crate must move less than 10 cm in a gust (mission 6)", () => {
  const mission: PlayableMission = { ...gust, pass: holds };

  it("clear pass", () => passes(mission, { friction: 1 }));
  it("clear fail", () => void fails(mission, { friction: 0.6 }, "Moved 11.2 m too far"));
  it("near miss: one slider step", () => {
    passes(mission, { friction: 0.84 });
    justFails(mission, { friction: 0.83 }, "Moved 32 cm too far", (by) => ({ pass: { ...holds, within: holds.within + by } }));
  });
  it("counts the furthest point, also when the object comes back", () => {
    const ball: MissionObject = { id: "ball", type: "ball", position: [0, 0.2, 0], radius: 0.2, mass: 1, velocity: [0, 6, 0] };
    const pass: PassCheck = { type: "staysStill", object: "ball", within: 1 };
    // Thrown straight up it gets v²/2g = 1.84 m away, and ends up where it began.
    const runner = play({ objects: [floor, ball], pass, timeLimit: 10 }, { bounciness: 0 });
    expect(Math.abs((runner.miss!.by + 1) / (36 / 19.6) - 1)).toBeLessThan(0.02);
    expect(runner.world.bodies.get("ball")!.translation().y).toBeCloseTo(0.2, 2);
  });
});

describe("movesAway: the light crate must slide more than 2 m in a gust (mission 6)", () => {
  const mission: PlayableMission = { ...gust, pass: slides };

  it("clear pass", () => passes(mission, { friction: 0.9 }));
  it("clear fail", () => void fails(mission, { friction: 1.2 }, "Moved 2.0 m too little"));
  it("near miss: one slider step", () => {
    passes(mission, { friction: 1.06 });
    justFails(mission, { friction: 1.07 }, "Moved 23 cm too little", (by) => ({ pass: { ...slides, distance: slides.distance - by } }));
  });
});

describe("inZoneDuringTime: a ball must be back at a gate that is open from 5.3 to 6 s (mission 9)", () => {
  const pass = { type: "inZoneDuringTime", object: "ball", zone: "gate", from: 5.3, to: 6 } as const;
  const gate: Zone = { y: [0.8, 1.2] };
  const mission: PlayableMission = {
    // It starts in the gate, goes up and comes back after 2v/g, like the pendulum after a full swing.
    objects: [floor, { id: "ball", type: "ball", position: [0, 1, 0], radius: 0.2, mass: 5, velocity: [0, 14, 0] }],
    zones: { gate },
    pass,
    timeLimit: 10,
  };

  it("clear pass", () => passes(mission, { gravity: 5 }));
  it("clear fail, on both sides", () => {
    fails(mission, {}, "2.45 s too early");
    fails(mission, { gravity: 4 }, "0.99 s too late");
  });
  it("near miss: one slider step, on both sides", () => {
    passes(mission, { gravity: 5.2 });
    justFails(mission, { gravity: 5.3 }, "0.03 s too early", (by) => ({ pass: { ...pass, from: pass.from - by } }), 1 / 400);
    passes(mission, { gravity: 4.7 });
    justFails(mission, { gravity: 4.6 }, "0.07 s too late", (by) => ({ pass: { ...pass, to: pass.to + by } }), 1 / 400);
  });
  it("an object that never leaves the gate has not arrived in it", () => {
    const [ground, ball] = mission.objects as [MissionObject, Extract<MissionObject, { type: "ball" }>];
    const still: PlayableMission = { ...mission, objects: [ground, { ...ball, velocity: [0, 0, 0] }], pass: { ...pass, from: 0.5 } };
    fails(still, { gravity: 0 }, "It never left");
    fails(mission, { gravity: 0 }, "Out of time, 139.8 m too high");
  });
});

describe("allInZone: three crates must slide into a zone (mission 12)", () => {
  const pass = { type: "allInZone", objects: ["slow", "middle", "quick"], zone: "skip" } as const;
  const mission: PlayableMission = {
    objects: [
      floor,
      ...pass.objects.map((id, i): MissionObject => ({
        id, type: "box", position: [0, 0.5, 3 * i - 3], size: [1, 1, 1], mass: 30, velocity: [[6.2, 7, 8][i]!, 0, 0],
      })),
    ],
    zones: { skip: { x: [3, 6] } },
    pass,
    timeLimit: 10,
  };

  it("clear pass", () => passes(mission, { friction: 0.6 }));
  it("clear fail", () => void fails(mission, { friction: 0.9 }, "1 of 3 inside, the next 22 cm away"));
  it("near miss: one slider step", () => {
    passes(mission, { friction: 0.65 });
    justFails(mission, { friction: 0.66 }, "2 of 3 inside, the next 3 cm away", (by) => ({ zones: { skip: { x: [3 - by, 6] } } }));
  });
  it("can ask for only some of them", () => {
    passes({ ...mission, pass: { ...pass, atLeast: 2 } }, { friction: 0.66 });
    fails({ ...mission, pass: { ...pass, atLeast: 2 } }, { friction: 0.9 }, "1 of 2 inside, the next 22 cm away");
  });
});

describe("more than one check", () => {
  const mission: PlayableMission = { ...gust, pass: [holds, slides] }; // the whole of mission 6

  it("passes only when all of them do", () => {
    passes(mission, { friction: 0.95 });
    fails(mission, { friction: 0.6 }, "Moved 11.2 m too far"); // both crates slide
    fails(mission, { friction: 1.2 }, "Moved 2.0 m too little"); // neither does
  });
  it("the default settings fail", () => expect(play(mission).state).toBe("failed"));
});

describe("the sentence", () => {
  const goal = (objects: readonly MissionObject[], zone: Zone): PlayableMission => ({
    objects: [floor, ...objects],
    zones: { goal: zone },
    pass: { type: "restsInZone", object: "crate", zone: "goal", seconds: 0.5 },
    timeLimit: 5,
  });
  const crate: MissionObject = { id: "crate", type: "box", position: [0, 0.5, 0], size: [1, 1, 1], mass: 9 };

  it.each([
    { zone: { x: [4.2, 5] }, sentence: "4.2 m short" },
    { zone: { x: [-6, -1.5] }, sentence: "1.5 m short" }, // the goal is on the other side
    { zone: { z: [0.3, 5] }, sentence: "30 cm short" },
    { zone: { y: [2, 3] }, sentence: "1.5 m too low" },
    { zone: { y: [-1, 0.1] }, sentence: "40 cm too high" },
    { zone: { x: [0.004, 5] }, sentence: "Less than 1 cm short" },
    { zone: { x: [1, 5], y: [3, 4] }, sentence: "2.5 m too low" }, // the larger of the two
  ] satisfies { zone: Zone; sentence: string }[])("$sentence", ({ zone, sentence }) => {
    fails(goal([crate], zone), {}, sentence);
  });

  it("knows which side it came from", () => {
    const thrown = (x: number, speed: number): MissionObject => ({ ...crate, position: [x, 0.5, 0], velocity: [speed, 0, 0] });
    const zone: Zone = { x: [-1, 1] };
    const far = 8 ** 2 / (2 * 0.6 * 9.8); // 5.44 m
    fails(goal([thrown(-3, 8)], zone), {}, `${(far - 4).toFixed(1)} m too far`);
    fails(goal([thrown(3, -8)], zone), {}, `${(far - 4).toFixed(1)} m too far`);
    fails(goal([thrown(0, 8)], zone), {}, `${(far - 1).toFixed(1)} m outside the zone`);
  });
});

describe("a mission with a mistake is refused", () => {
  const ball: MissionObject = { id: "ball", type: "ball", position: [0, 1, 0], radius: 0.2, mass: 1 };
  const mission = (pass: PassCheck | PassCheck[], zones: Record<string, Zone> = { goal: {} }): PlayableMission => ({
    objects: [floor, ball], zones, pass, timeLimit: 5,
  });
  const rests: PassCheck = { type: "restsInZone", object: "ball", zone: "goal", seconds: 1 };

  it.each([
    { name: "no checks", bad: mission([]), message: "at least one" },
    { name: "unknown object", bad: mission({ ...rests, object: "bal" }), message: 'no object "bal"' },
    { name: "fixed object", bad: mission({ ...rests, object: "floor" }), message: '"floor" cannot move' },
    { name: "unknown zone", bad: mission({ ...rests, zone: "gaol" }), message: 'no zone "gaol"' },
    { name: "zone from right to left", bad: mission(rests, { goal: { x: [5, 1] } }), message: "from 5 to 1" },
    {
      name: "unknown object to ignore",
      bad: mission({ type: "firstTouchInZone", object: "ball", zone: "goal", ignore: ["rmap"] }),
      message: 'no object "rmap"',
    },
    { name: "too strict about creeping", bad: mission({ type: "staysStill", object: "ball", within: 0.001 }), message: "1 cm" },
    { name: "one object landing together", bad: mission({ type: "landTogether", objects: ["ball"], within: 1 }), message: "two" },
    { name: "more objects than there are", bad: mission({ type: "allInZone", objects: ["ball"], zone: "goal", atLeast: 2 }), message: "2 of 1" },
    { name: "no time limit", bad: { ...mission(rests), timeLimit: 0 }, message: "time limit" },
  ])("$name", ({ bad, message }) => {
    expect(() => play(bad)).toThrow(message);
  });
});
