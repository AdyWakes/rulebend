/*
 * Checks of the baked light, used by bake.mjs.
 *
 * checkFiles: opens the maps with the loader of Three.js and looks for bad numbers.
 * compareLight: the diffuse light of a camera, computed by Cycles and read from the maps, area by area.
 * A difference of more than 5% in the amount of light fails.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { FloatType } from "three";
import { EXRLoader } from "three/examples/jsm/loaders/EXRLoader.js";
import { LightProbeGridWebGL } from "three/examples/jsm/lighting/LightProbeGridWebGL.js";

const LIMIT = 5; // percent

export async function checkFiles(folder) {
  const about = JSON.parse(readFileSync(resolve(folder, "lightmaps.json"), "utf8"));
  for (const [name, map] of Object.entries(about.maps)) {
    const file = readFileSync(resolve(folder, map.file));
    const { data, width, height } = new EXRLoader().setDataType(FloatType).parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
    let [bad, dark] = [0, 0];
    for (let i = 0; i < data.length; i += 4) {
      const v = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      if (!Number.isFinite(v) || v < 0) bad++;
      if (v < 1e-4) dark++;
    }
    const { pixel: [x, y], value } = map.probe;
    const at = (row) => [0, 1, 2].map((k) => data[(row * width + x) * 4 + k]);
    const same = (row) => at(row).every((v, k) => Math.abs(v - value[k]) < 1e-3 * Math.max(1, value[k]));
    const order = same(y) ? "first line = bottom of the UV map" : same(height - 1 - y) ? "first line = top of the UV map" : "WRONG VALUES";
    console.log(`${name}: Three.js reads ${width}x${height}, ${bad} bad numbers, ${dark} black pixels, ${order}`);
    if (width !== map.size || height !== map.size || bad || dark || order.startsWith("WRONG")) throw new Error(`${name} is broken`);
  }
  const light = about.light_probes;
  if (light) {
    const grid = new LightProbeGridWebGL(...light.grid.size, ...light.grid.probes);
    grid.position.fromArray(light.grid.center);
    const [nx, ny, nz] = light.grid.probes;
    const places = [];
    const spot = grid.position.clone();
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) places.push(grid.getProbePosition(x, y, z, spot).toArray());
    const far = Math.max(...light.positions.map((p) => Math.min(...places.map((q) => Math.hypot(...p.map((v, k) => v - q[k]))))));
    console.log(`light samples: ${light.positions.length}, at most ${(far * 1000).toFixed(1)} mm from the grid of Three.js`);
    if (far > 0.001 || places.length !== light.positions.length) throw new Error("the light samples do not fit the grid");
  }
}

function inside(polygon, x, y) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [[ax, ay], [bx, by]] = [polygon[i], polygon[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

export async function compareLight(raw, label, camera, [width, height], { areas, bake }) {
  const stem = resolve(raw, `${label}_${camera}`);
  const floats = (kind) => {
    const file = readFileSync(`${stem}_${kind}.f32`);
    const data = new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
    return Float32Array.from({ length: width * height }, (_, i) => 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2]);
  };
  const shown = async (kind) => {
    const data = await sharp(`${stem}_${kind}.png`).removeAlpha().raw().toBuffer();
    return Float32Array.from({ length: width * height }, (_, i) => 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2]);
  };
  const [real, maps, seen, seenMaps] = [floats("computed"), floats("maps"), await shown("computed"), await shown("maps")];
  const mean = (values, list) => list.reduce((sum, i) => sum + values[i], 0) / list.length;
  const rows = [];
  if (camera === "game") {
    const all = { ...Object.fromEntries(Object.entries(areas).map(([name, { polygons }]) => [name, polygons])), ...bake };
    delete all["car side"]; // the car is hidden for the bake
    for (const [name, polygons] of Object.entries(all)) {
      const list = [];
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (polygons.some((p) => inside(p, ((x + 0.5) * 1280) / width, ((y + 0.5) * 720) / height))) list.push(y * width + x);
      rows.push([name, list]);
    }
  }
  rows.push(["whole picture", Array.from({ length: width * height }, (_, i) => i)]);
  console.log(`\n${camera.toUpperCase()}: diffuse light only, without the car\n${"area".padEnd(24)}computed  from maps  difference | amount of light: difference`);
  let worst = 0;
  for (const [name, list] of rows) {
    const [a, b] = [mean(seen, list), mean(seenMaps, list)];
    const off = (100 * mean(maps, list)) / mean(real, list) - 100;
    worst = Math.max(worst, Math.abs(off));
    console.log(`${name.padEnd(24)}${a.toFixed(1).padStart(8)}${b.toFixed(1).padStart(11)}${`${((100 * b) / a - 100).toFixed(1)}%`.padStart(12)} |${`${off.toFixed(1)}%`.padStart(12)}${Math.abs(off) > LIMIT ? "  TOO MUCH" : ""}`);
  }
  // Everywhere: squares of 1/32 of the width, so that a fault in one place cannot hide in an average.
  const side = width / 32;
  const squares = [];
  for (let y = 0; y + side <= height; y += side)
    for (let x = 0; x + side <= width; x += side) {
      const list = [];
      for (let v = 0; v < side; v++) for (let u = 0; u < side; u++) list.push((y + v) * width + x + u);
      const [a, b] = [mean(real, list), mean(maps, list)];
      if (mean(seen, list) > 8) squares.push([(100 * b) / a - 100, x / side, y / side, mean(seenMaps, list) - mean(seen, list)]);
    }
  const sorted = squares.map(([off]) => Math.abs(off)).sort((a, b) => a - b);
  const at = (share) => sorted[Math.floor((sorted.length - 1) * share)].toFixed(1);
  console.log(`${squares.length} squares of ${side} pixels: half of them within ${at(0.5)}%, 90% within ${at(0.9)}%, 98% within ${at(0.98)}%`);
  for (const [off, x, y, step] of squares.sort((a, b) => Math.abs(b[3]) - Math.abs(a[3])).slice(0, 6)) console.log(`  largest: square ${x}, ${y} (pixel ${x * side}, ${y * side}): light ${off.toFixed(1)}%, brightness ${step.toFixed(1)} of 255`);
  const diff = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const d = (seenMaps[i] - seen[i]) * 8; // red: the maps are brighter, blue: darker
    diff[i * 3] = Math.min(255, Math.max(0, d));
    diff[i * 3 + 2] = Math.min(255, Math.max(0, -d));
  }
  await sharp({ create: { width, height: height * 3 + 16, channels: 3, background: "#ffffff" } })
    .composite([
      { input: `${stem}_computed.png`, left: 0, top: 0 },
      { input: `${stem}_maps.png`, left: 0, top: height + 8 },
      { input: diff, raw: { width, height, channels: 3 }, left: 0, top: 2 * height + 16 },
    ])
    .png()
    .toFile(`${stem}_beside.png`);
  console.log(`computed, from maps, and 8 times their difference (red: maps brighter): ${stem}_beside.png`);
  if (worst > LIMIT) process.exitCode = 1;
}
