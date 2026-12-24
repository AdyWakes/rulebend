/*
 * Renders cameras of art/source/lab.blend into art/reviews.
 *
 *   npm run render                             all cameras
 *   npm run render -- GAME CLOSE               only these
 *   npm run render -- GAME --label g3_round1   art/reviews/g3_round1_game.png
 *
 * Also --size 1920x1080 and --samples 512. Usually 1280x720 and 128. It renders the saved file.
 * If Blender is not in its usual folder, put the path of blender.exe into BLENDER.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    label: { type: "string", default: "" },
    size: { type: "string", default: "1280x720" },
    samples: { type: "string", default: "128" },
  },
});
const size = /^(\d+)x(\d+)$/.exec(values.size);
if (!size || !/^\d+$/.test(values.samples)) throw new Error("use --size 1280x720 and --samples 128");

const blender = process.env.BLENDER ?? "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe";
const folder = resolve("art/reviews");
mkdirSync(folder, { recursive: true });
const { status, error, stdout, stderr } = spawnSync(
  blender,
  ["-b", "--factory-startup", "art/source/lab.blend", "--python-exit-code", "1", "--python", "art/tools/render.py", "--",
    folder, values.label && `${values.label}_`, size[1], size[2], values.samples, ...positionals.map((name) => name.toUpperCase())],
  { encoding: "utf8", maxBuffer: 1e9 },
);
if (error) throw error;
const done = stdout.split(/\r?\n/).filter((line) => line.startsWith("DONE "));
console.log(done.map((line) => line.slice(5)).join("\n"));
if (status !== 0 || done.length === 0) {
  console.error((stdout + stderr).split(/\r?\n/).slice(-25).join("\n"));
  process.exit(1);
}
