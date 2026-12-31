/*
 * Compares the brightness of areas of a picture with art/reference/target_game.png:
 *   node tools/areas.mjs PICTURE.png [MORE.png ...]
 * The pictures have 1920 x 1080 pixels and no text, see tools/picture.mjs (plain). Brightness is the usual weighting of
 * the colours as they are saved, from 0 to 255.
 */
import sharp from "sharp";

const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** In pixels of 1920 x 1080. The first six are those of prompt G20. */
const AREAS = {
  "floor near": [box(240, 918, 1905, 1071)],
  "floor far": [box(450, 687, 832, 762)],
  wall: [box(300, 323, 525, 424), box(840, 323, 1008, 424), box(1418, 323, 1590, 424), box(1628, 323, 1852, 424), box(1628, 555, 1852, 612)],
  ceiling: [box(387, 3, 520, 117), box(710, 3, 843, 117), box(1029, 3, 1165, 117), box(1350, 3, 1488, 117)],
  "car door": [box(227, 748, 303, 762), box(230, 764, 260, 777), box(198, 785, 307, 795)],
  "car roof": [[[153, 697], [200, 687], [273, 684], [353, 687], [290, 699], [273, 700], [200, 699]]],
  "car bonnet": [[[337, 743], [410, 726], [405, 752], [360, 752]], [[432, 726], [480, 732], [432, 748]]],
  "lane floor": [[[578, 780], [1302, 780], [1340, 838], [465, 838]]],
  "yellow zone": [[[1323, 777], [1449, 777], [1530, 841], [1362, 841]]],
};

async function averages(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== 1920 || info.height !== 1080) throw new Error(`${file} has ${info.width} x ${info.height} pixels`);
  return Object.values(AREAS).map((polygons) => {
    const sum = [0, 0, 0, 0];
    for (const corners of polygons) {
      const [xs, ys] = [0, 1].map((k) => corners.map((corner) => corner[k]));
      for (let y = Math.min(...ys); y < Math.max(...ys); y++) {
        for (let x = Math.min(...xs); x < Math.max(...xs); x++) {
          if (!isInside(corners, x + 0.5, y + 0.5)) continue;
          const i = 3 * (y * info.width + x);
          for (let k = 0; k < 3; k++) sum[k] += data[i + k];
          sum[3]++;
        }
      }
    }
    return sum.slice(0, 3).map((value) => value / sum[3]);
  });
}

function isInside(corners, x, y) {
  let inside = false;
  corners.forEach(([ax, ay], i) => {
    const [bx, by] = corners.at(i - 1);
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

const bright = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const target = await averages(new URL("../art/reference/target_game.png", import.meta.url).pathname.replace(/^\/(\w:)/, "$1").replaceAll("%20", " "));
for (const file of process.argv.slice(2)) {
  console.log(file);
  const rows = (await averages(file)).map((color, i) => {
    const [want, have] = [bright(target[i]), bright(color)];
    const colors = (list) => list.map((value) => value.toFixed(0)).join(" / ");
    return [Object.keys(AREAS)[i], { target: +want.toFixed(1), picture: +have.toFixed(1), "difference %": +((100 * (have - want)) / want).toFixed(1), "target R / G / B": colors(target[i]), "picture R / G / B": colors(color) }];
  });
  console.table(Object.fromEntries(rows));
}
