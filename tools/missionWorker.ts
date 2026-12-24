// One thread of the mission tester. It loads one mission and plays every setting it is sent.
import { parentPort, workerData } from "node:worker_threads";
import type { MissionFile } from "../src/sim/mission.ts";
import type { Settings } from "../src/sim/params.ts";
import { Runner, type Recording } from "../src/sim/runner.ts";
import { loadPhysics } from "../src/sim/world.ts";
import type { Attempt } from "./missionTester.ts";

const { default: mission } = (await import(workerData as string)) as { default: MissionFile };
await loadPhysics();

parentPort!.on("message", (settings: Settings) => parentPort!.postMessage(play(settings)));

function play(settings: Settings): Attempt {
  const runner = new Runner(mission, settings);
  try {
    runner.start();
    while (runner.state === "running") runner.step();
    const { state, miss, recording } = runner;
    return { passed: state === "passed", miss: miss?.sentence, trace: `${state} ${miss?.by} ${checksum(recording)}` };
  } finally {
    runner.free();
  }
}

/** Changes with any digit of any position in the whole run. */
function checksum(recording: Recording): number {
  let sum = 0;
  for (let step = 0; step <= recording.steps; step++) {
    const { buffer, byteOffset, length } = recording.at(step);
    for (const bits of new Uint32Array(buffer, byteOffset, length)) sum = Math.imul(sum ^ bits, 0x01000193) + 1;
  }
  return sum;
}
