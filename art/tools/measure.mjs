/*
 * Measures the brightness of a GAME picture in the areas of brightness_areas.json, and compares it with the targets of G16.
 *
 *   node art/tools/measure.mjs art/reference/target_game.png [more.png ...]
 *   node art/tools/measure.mjs --map OUT.png PICTURE.png    also draws the areas in white and the lamp centres in red
 *
 * Brightness is the usual weighting of the colours as they are saved (0.2126 R + 0.7152 G + 0.0722 B), from 0 to 255.
 * A lamp that is on must look white: its centre is a strip 12 pixels wide, on its brightest line.
 * Contrast is the one of the web rules (WCAG): 3 is enough for large signs, 4.5 for text.
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { map: { type: "string" } } });
const { areas, lamps, signs } = JSON.parse(readFileSync(new URL("brightness_areas.json", import.meta.url), "utf8"));

function inside(polygon, x, y) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [[ax, ay], [bx, by]] = [polygon[i], polygon[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}
const linear = (v) => (v / 255 > 0.04045 ? ((v / 255 + 0.055) / 1.055) ** 2.4 : v / 255 / 12.92);
const table = [];
for (const path of positionals) {
  const { data, info } = await sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  if (Math.abs(width / height - 16 / 9) > 0.01) throw new Error("the areas only fit a 16:9 picture of the GAME camera");
  const at = (i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  const light = Float32Array.from({ length: width * height }, (_, i) => at(i * 3));
  const find = (polygons) => {
    const found = [];
    const [xs, ys] = [0, 1].map((k) => polygons.flat().map((point) => point[k]));
    const [left, right] = [Math.min(...xs), Math.max(...xs)].map((x) => (x * width) / 1280);
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)].map((y) => (y * height) / 720);
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(height, bottom); y++)
      for (let x = Math.max(0, Math.floor(left)); x < Math.min(width, right); x++)
        if (polygons.some((p) => inside(p, ((x + 0.5) * 1280) / width, ((y + 0.5) * 720) / height))) found.push(y * width + x);
    return found;
  };
  const mean = (list) => list.reduce((sum, i) => sum + light[i], 0) / list.length;
  const row = { picture: basename(path) };
  const drawn = [];
  for (const [name, { target: [low, high], polygons }] of Object.entries(areas)) {
    const found = find(polygons);
    for (const i of found) drawn.push(i);
    const value = mean(found);
    row[`${name} (${high === 255 ? `${low}+` : `${low}-${high}`})`] = `${value.toFixed(1)}${value < low ? " LOW" : value > high ? " HIGH" : ""}`;
  }
  const zoom = width / 1280;
  const centre = ([x, y]) => {
    const [from, to] = [Math.round((x - 6) * zoom), Math.round((x + 6) * zoom)];
    const line = (v) => light.subarray(v * width + from, v * width + to).reduce((sum, l) => sum + l, 0) / (to - from);
    let best = 0;
    for (let v = Math.round((y - 4) * zoom); v < (y + 5) * zoom; v++) best = Math.max(best, line(v));
    return best;
  };
  const [on, off] = [lamps.on.map(centre), lamps.off.map(centre)];
  row["lamps that are on, darkest centre (240+)"] = `${Math.min(...on).toFixed(1)}${Math.min(...on) < 240 ? " LOW" : ""}`;
  row["lamps that are off, brightest centre"] = Math.max(...off).toFixed(1);
  for (const [name, { box: [x0, y0, x1, y1], dark }] of Object.entries(signs)) {
    const list = find([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]).map((i) => light[i]).sort((a, b) => a - b);
    const pick = (share) => linear(list[Math.floor((list.length - 1) * share)]) + 0.05;
    const [sign, behind] = [pick(dark ? 0.02 : 0.98), pick(0.5)];
    row[`contrast of ${name}`] = Math.max(sign / behind, behind / sign).toFixed(1);
  }
  table.push(row);
  if (values.map) {
    const out = Buffer.from(data);
    for (const i of drawn) for (let k = 0; k < 3; k++) out[i * 3 + k] = (data[i * 3 + k] + 255) / 2;
    for (const i of find([...lamps.on, ...lamps.off].map(([x, y]) => [[x - 6, y - 4], [x + 6, y - 4], [x + 6, y + 5], [x - 6, y + 5]]))) out.set([255, 0, 0], i * 3);
    await sharp(out, { raw: { width, height, channels: 3 } }).png().toFile(values.map);
  }
}
const names = Object.keys(table[0]);
const wide = Math.max(...names.map((n) => n.length));
const columns = table.map((row) => Math.max(...Object.values(row).map((v) => String(v).length)));
for (const name of names) console.log(name.padEnd(wide), ...table.map((row, i) => ` ${String(row[name]).padEnd(columns[i])}`));
