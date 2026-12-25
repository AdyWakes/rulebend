/*
 * Compares two renders of the same view, and puts them beside each other with their difference.
 *
 *   node art/tools/compare.mjs BEFORE.png AFTER.png OUT.png
 *
 * OUT has the first picture, the second one, and the difference made 8 times stronger.
 */
import sharp from "sharp";

const [before, after, out] = process.argv.slice(2);
const read = (path) => sharp(path).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const [a, b] = await Promise.all([read(before), read(after)]);
const { width, height } = a.info;
if (width !== b.info.width || height !== b.info.height) throw new Error("the pictures have different sizes");
const diff = Buffer.alloc(a.data.length);
const over = { 4: 0, 8: 0, 16: 0, 40: 0 };
let [sum, most, where] = [0, 0, [0, 0]];
for (let i = 0; i < a.data.length; i += 3) {
  let d = 0;
  for (let k = 0; k < 3; k++) {
    const one = Math.abs(a.data[i + k] - b.data[i + k]);
    diff[i + k] = Math.min(255, one * 8);
    d = Math.max(d, one);
  }
  sum += d;
  for (const limit in over) if (d > limit) over[limit]++;
  if (d > most) [most, where] = [d, [(i / 3) % width, Math.floor(i / 3 / width)]];
}
const pixels = width * height;
console.log(`average ${(sum / pixels).toFixed(2)} of 255, most ${most} at ${where.join(", ")}`);
for (const limit in over) console.log(`more than ${limit}: ${((100 * over[limit]) / pixels).toFixed(3)}% of the pixels`);
await sharp({ create: { width, height: height * 3 + 16, channels: 3, background: "#ffffff" } })
  .composite([
    { input: before, left: 0, top: 0 },
    { input: after, left: 0, top: height + 8 },
    { input: diff, raw: { width, height, channels: 3 }, left: 0, top: 2 * height + 16 },
  ])
  .png()
  .toFile(out);
