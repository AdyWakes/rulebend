import { readFileSync, readdirSync, statSync } from "node:fs";
import { NodeIO, type Document, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { beforeAll, describe, expect, it } from "vitest";
import mission from "../../src/missions/on-the-line.ts";
import { CAR } from "../../src/sim/car.ts";
import { defaultSettings } from "../../src/sim/params.ts";
import { Runner } from "../../src/sim/runner.ts";
import { targetRange } from "../../src/sim/target.ts";
import { loadPhysics } from "../../src/sim/world.ts";
import { screenRows } from "../../src/ui/data.ts";

/*
 * The files of the test hall against the physics of mission 2. The physics is what counts: if a model
 * does not fit, the model is wrong. The same numbers come up in the game with the key P.
 */
const FOLDER = "public/models/";
const CENTIMETRE = 0.01;

const files = new Map<string, Document>();
beforeAll(async () => {
  await Promise.all([loadPhysics(), MeshoptDecoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  for (const name of ["lab_core", "car", "launcher"]) files.set(name, await io.read(`${FOLDER}${name}.glb`));
});

/** The box around a part, where it stands in the hall. The hall and the game have the same axes and zero. */
function boxOf(file: string, name: string) {
  const node = files.get(file)!.getRoot().listNodes().find((other) => other.getName() === name);
  if (!node) throw new Error(`${file}.glb has no "${name}"`);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const add = (part: Node) => {
    const m = part.getWorldMatrix();
    for (const shape of part.getMesh()?.listPrimitives() ?? []) {
      const places = shape.getAttribute("POSITION")!;
      for (let i = 0; i < places.getCount(); i++) {
        const [x, y, z] = places.getElement(i, [0, 0, 0]) as [number, number, number];
        for (const axis of [0, 1, 2]) {
          const at = m[axis]! * x + m[axis + 4]! * y + m[axis + 8]! * z + m[axis + 12]!;
          min[axis] = Math.min(min[axis]!, at);
          max[axis] = Math.max(max[axis]!, at);
        }
      }
    }
    part.listChildren().forEach(add);
  };
  add(node);
  return { min, max } as { min: [number, number, number]; max: [number, number, number] };
}

const settings = defaultSettings();
const expectNear = (model: number, physics: number) => expect(Math.abs(model - physics)).toBeLessThan(CENTIMETRE);

describe("the models of mission 2", () => {
  const car = mission.objects.find(({ type }) => type === "car")!;
  const [x, y] = car.position;

  it("the front and the rear of the car are where the body collides", () => {
    const body = boxOf("car", "car_body");
    expectNear(body.max[0], x + CAR.bodySize[0] / 2);
    expectNear(body.min[0], x - CAR.bodySize[0] / 2);
  });

  it.each([["front_left", 1, -1], ["front_right", 1, 1], ["rear_left", -1, -1], ["rear_right", -1, 1]] as const)("the %s wheel stands on the ground, around its axle", (name, front, side) => {
    const wheel = boxOf("car", `wheel_${name}`);
    expectNear(wheel.min[1], 0);
    expectNear((wheel.min[1] + wheel.max[1]) / 2, y - CAR.rideHeight + CAR.wheelRadius);
    expectNear((wheel.min[0] + wheel.max[0]) / 2, x + (front * CAR.wheelbase) / 2);
    expectNear((wheel.min[2] + wheel.max[2]) / 2, (side * CAR.trackWidth) / 2);
  });

  it("the middles of the white lines are the limits of the zone", () => {
    const { from, to } = targetRange(mission);
    for (const [name, at] of [["goal_zone_line_a", from], ["goal_zone_line_b", to]] as const) {
      const line = boxOf("lab_core", name);
      expectNear((line.min[0] + line.max[0]) / 2, at);
    }
  });

  it("the sled ends at the rear of the car", () => expectNear(boxOf("launcher", "launcher_sled").max[0], x - CAR.bodySize[0] / 2));
});

it("the list has the size of every file, and all of them stay under 25 MB", () => {
  const list = JSON.parse(readFileSync(`${FOLDER}lab.json`, "utf8")) as { files: Record<string, number>; shared: Record<string, { bytes: number }>; light: { files: Record<string, number> } };
  const sizes = [
    ...Object.entries(list.files).map(([name, bytes]) => [`${name}.glb`, bytes] as const),
    ...Object.entries(list.shared).map(([name, { bytes }]) => [`shared/${name}.ktx2`, bytes] as const),
    ...Object.entries(list.light.files).map(([name, bytes]) => [`light/mission_2/${name}.exr`, bytes] as const),
  ];
  for (const [path, bytes] of sizes) expect(statSync(FOLDER + path).size, path).toBe(bytes);
  expect(readdirSync(`${FOLDER}shared`)).toHaveLength(Object.keys(list.shared).length);
  expect(sizes.reduce((sum, [, bytes]) => sum + bytes, 0)).toBeLessThan(25e6 - 2.5e6); // the game itself needs the rest
});

describe("the big screen", () => {
  it("shows the values of the mission, then what the player set, then the result", () => {
    const runner = new Runner(mission, settings);
    expect(screenRows(mission, settings, runner)).toEqual([
      { name: "Speed", value: "12 m/s" },
      { name: "Gravity", value: "9.8 m/s²" },
      { name: "Stop at", value: "10 to 12 m", tone: "goal" },
    ]);
    expect(screenRows(mission, { ...settings, gravity: 30 }, runner)[1]!.value).toBe("3.0 m/s²");
    runner.start();
    while (runner.state === "running") runner.advance(1 / 60);
    expect(screenRows(mission, settings, runner).at(-1)).toEqual({ name: "Stopped at", value: "12.24 m", tone: "failed" });
  });
});
