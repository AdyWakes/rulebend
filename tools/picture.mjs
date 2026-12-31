/*
 * Takes pictures of mission 2 in the lab, always in the same way, to compare them:
 *   npm run build
 *   node tools/picture.mjs OUT.png [level=high] [size=1920x1080] [friction=0.6] [at=slide] [plain] [dist=dist] [wait=ms] [saving] [+ NEXT.png ...]
 * With friction it presses Go and waits for the end of the run, or takes the picture in the middle of it with at=slide.
 * plain leaves out the text and the controls, as in art/reference/target_game.png. Pictures are separated by +, and
 * two of them are taken at the same time.
 */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { chromium } from "@playwright/test";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json" };
const words = process.argv.slice(2);
const shots = words.join(" ").split(" + ").map((text) => {
  const [out, ...options] = text.split(" ");
  return { level: "high", size: "1920x1080", dist: "dist", wait: 2500, ...Object.fromEntries(options.map((option) => option.split("=")).map(([name, value = true]) => [name, value])), out };
});

const serve = (folder) =>
  new Promise((done) => {
    const server = createServer(async ({ url }, response) => {
      const path = decodeURIComponent(new URL(url, "http://localhost").pathname).replace("/rulebend/", "") || "index.html";
      const file = await readFile(join(folder, path)).catch(() => undefined);
      response.writeHead(file ? 200 : 404, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(file);
    }).listen(0, () => done(server));
  });

async function take(browser, { out, level, size, dist, friction, at, plain, wait }) {
  const server = await serve(dist);
  const [width, height] = size.split("x").map(Number);
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(90_000);
  page.on("console", (message) => ["error", "warning"].includes(message.type()) && console.log(out, message.type(), message.text().slice(0, 2500)));
  page.on("pageerror", (error) => console.log(out, "error", error.stack));
  try {
    await page.goto(`http://localhost:${server.address().port}/rulebend/?lab=1&quality=${level}#on-the-line`);
    await page.waitForFunction(() => document.querySelector("#go:enabled") && ["lab", "grey"].includes(document.getElementById("app").dataset.view));
    await page.waitForTimeout(Number(wait)); // the small things come in
    if (plain) await page.addStyleTag({ content: "#app > :not(#scene) { visibility: hidden !important; }" });
    if (friction) {
      await page.evaluate((value) => {
        const box = document.querySelector('.exact input');
        box.value = value;
        box.dispatchEvent(new Event("change", { bubbles: true }));
        document.getElementById("go").click();
      }, friction);
      if (at === "slide") await page.waitForTimeout(1100);
      else await page.waitForFunction(() => ["passed", "failed"].includes(document.getElementById("app").dataset.state)), await page.waitForTimeout(1500);
    }
    await page.screenshot({ path: out });
  } finally {
    await page.close();
    server.close();
  }
}

const browser = await chromium.launch({ args: ["--enable-gpu", "--use-angle=default", ...(shots.some(({ saving }) => saving) ? [] : ["--force_high_performance_gpu"])] });
try {
  const left = [...shots];
  await Promise.all([0, 1].map(async () => { for (let shot = left.shift(); shot; shot = left.shift()) await take(browser, shot); }));
} finally {
  await browser.close();
}
