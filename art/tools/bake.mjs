/*
 * Bakes the light of the hall into maps (prompt G17). lab.blend is only read. The work is in art/source/lab_bake.blend.
 *
 *   npm run bake                                everything for mission 2: uv, floor, walls, props, probes, check
 *   npm run bake -- walls check                 only these steps
 *   npm run bake -- --quick                     the same with 32 samples, into art/lightmaps/quick_mission_2 (not in Git)
 *   npm run bake -- --mission mission_1         another mission, once it is in MISSIONS of bake.py
 *
 * For a new light plan: add it to SETUPS in art/tools/build/g16_light.py, name it in MISSIONS of art/tools/bake.py with the
 * part of the lane where the car can be, and run this. The second UV map stays the same for all plans.
 *
 * Also --samples 1024, --cameras GAME,HERO and --size 1280x720 for the check, --again to use its last computed picture.
 * --cpu does not use the graphics card at all. Without it, a map that fails there is done by the processor.
 * finish:floor (or walls, props) repeats only what comes after the bake: covered pixels, noise, gaps, file.
 * cover:floor does the same, but first measures again which pixels are covered by something.
 * If Blender is not in its usual folder, put the path of blender.exe into BLENDER.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkFiles, compareLight } from "./lightmaps.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    mission: { type: "string", default: "mission_2" },
    quick: { type: "boolean", default: false },
    samples: { type: "string", default: "1024" },
    cameras: { type: "string", default: "GAME" },
    size: { type: "string", default: "1280x720" },
    label: { type: "string", default: "bake" },
    again: { type: "boolean", default: false },
    cpu: { type: "boolean", default: false },
  },
});
const all = ["uv", "floor", "walls", "props", "probes", "check"];
const steps = positionals.length ? positionals : all;
const wrong = steps.filter((step) => !all.includes(step.replace(/^(finish|cover):/, "")));
const size = /^(\d+)x(\d+)$/.exec(values.size);
if (wrong.length || !size || !/^\d+$/.test(values.samples)) throw new Error(`steps: ${all.join(", ")}. Also --samples 1024 and --size 1280x720`);

const folder = resolve("art/lightmaps", `${values.quick ? "quick_" : ""}${values.mission}`);
const raw = resolve(tmpdir(), "rulebend-bake", `${values.quick ? "quick_" : ""}${values.mission}`);
mkdirSync(raw, { recursive: true });
const samples = values.quick ? 32 : Number(values.samples);
const job = {
  mission: values.mission, steps, folder, raw, label: values.label, again: values.again, cpu: values.cpu,
  // Small pieces cannot be denoised, so the small map gets four times the samples. It has a quarter of the pixels.
  samples: { all: samples, props: samples * 4 },
  cameras: values.cameras.split(","), size: [Number(size[1]), Number(size[2])], checkSamples: values.quick ? 96 : 512,
};

const blender = process.env.BLENDER ?? "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe";
const child = spawn(blender, ["-b", "--factory-startup", "--python-exit-code", "1", "--python", "art/tools/bake.py", "--", JSON.stringify(job)]);
let log = "";
let rest = "";
const read = (part) => {
  log += part;
  const lines = (rest + part).split(/\r?\n/);
  rest = lines.pop();
  for (const line of lines) if (line.startsWith("DONE ") || line.startsWith("UV ")) console.log(line.replace("DONE ", ""));
};
child.stdout.setEncoding("utf8").on("data", read);
child.stderr.setEncoding("utf8").on("data", read);
const status = await new Promise((done, fail) => child.on("close", done).on("error", fail));
if (status !== 0) {
  console.error(log.split(/\r?\n/).slice(-25).join("\n"));
  process.exit(1);
}
const maps = steps.filter((step) => /^((finish|cover):)?(floor|walls|props)$/.test(step));
if (maps.length) await checkFiles(folder);
if (steps.includes("check")) for (const name of job.cameras) await compareLight(raw, values.label, name.toLowerCase(), job.size, JSON.parse(readFileSync(resolve("art/tools/brightness_areas.json"), "utf8")));
