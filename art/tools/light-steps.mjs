/*
 * Shows how softly the light changes along the lane, in one or more GAME pictures of the same scene.
 *
 *   node art/tools/light-steps.mjs EVEN.png PICTURE.png [more.png ...]
 *
 * EVEN is a picture with the same light everywhere (art/reviews/g15_round3_game.png). Both are turned back into linear light
 * and divided, so paint, marks and dirt drop out and only the light is left. The numbers are relative to x = 5.5.
 * "biggest step" is the largest change from one metre to the next. An edge that one can see is far above 25%.
 */
import { basename } from "node:path";
import sharp from "sharp";

const [even, ...pictures] = process.argv.slice(2);
// AgX has no simple way back, so this is read from the view of lab.blend: brightness 0 to 255, and the grey light that gives it.
const curve = [[0, 0.0005], [1, 0.00108], [8, 0.0046], [16, 0.00837], [32, 0.0195], [48, 0.0366], [64, 0.0586], [80, 0.0853], [96, 0.118], [112, 0.161], [128, 0.213], [144, 0.286], [160, 0.396], [176, 0.571], [192, 0.871], [208, 1.42], [224, 2.56], [240, 5.69], [250, 10.9], [255, 20]];
const back = (v) => {
  const i = Math.max(1, curve.findIndex(([b]) => b >= v));
  const [[a, x], [b, y]] = [curve[i - 1], curve[i]];
  return Math.exp(Math.log(x) + ((v - a) / (b - a)) * (Math.log(y) - Math.log(x)));
};
const load = async (path) => {
  const { data, info } = await sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return (px, py) => {
    const list = [];
    for (let y = Math.round(((py - 3) * info.height) / 720); y <= ((py + 3) * info.height) / 720; y++)
      for (let x = Math.round(((px - 6) * info.width) / 1280); x <= ((px + 6) * info.width) / 1280; x++) {
        const i = (y * info.width + x) * 3;
        if (x >= 0 && x < info.width && y >= 0 && y < info.height) list.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
      }
    return back(list.sort((a, b) => a - b)[Math.floor(list.length / 2)]);
  };
};
// A point of the hall in pixels of 1280 x 720, from game_camera.json.
const pixel = (x, y, z) => [640 * (1 + (1.1136637926 * (x - 8.2)) / (y + 12.5) + 0.220757857), 360 * (1 - (1.9798467159 * (z - 3.1)) / (y + 12.5))];
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i + 0.5); // half metres miss the painted lines and the columns
const lines = { "lane, y = -1.2": [range(1, 15), -1.2, 0], "in front of the numbers, y = -5": [range(1, 13), -5, 0], "wall, 6.3 m high": [range(-16, 22), 11.9, 6.3] };
const flat = await load(even);
for (const path of pictures) {
  const look = await load(path);
  console.log(basename(path));
  for (const [name, [xs, y, z]] of Object.entries(lines)) {
    const light = xs.map((x) => look(...pixel(x, y, z)) / flat(...pixel(x, y, z)));
    const steps = light.slice(1).map((v, i) => Math.max(v / light[i], light[i] / v) - 1);
    const most = steps.indexOf(Math.max(...steps));
    console.log(`  ${name.padEnd(32)} ${light.map((v) => (v / light[xs.indexOf(5.5)]).toFixed(2)).join(" ")}\n${"".padEnd(35)}biggest step ${(steps[most] * 100).toFixed(0)}% between x = ${xs[most]} and ${xs[most + 1]}`);
  }
}
