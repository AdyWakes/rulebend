/*
 * Measures mission 2 in the lab on the graphics card of this computer: npm run measure
 * A laptop can have two cards. Chrome takes the one that saves power: npm run measure saving
 * The game chooses its level by itself. For another one: npm run measure high
 * Only some of the windows: npm run measure window (or laptop, phone). Another build: npm run measure dist=FOLDER
 * Needs `npm run build` first. Takes about 20 seconds for each window. Every row has whole runs: launch, sliding, result.
 * Other programs that work at the same time make the times worse, so the first line says how busy the computer is.
 */
import { execFileSync, spawn } from "node:child_process";
import { cpus } from "node:os";
import { chromium } from "@playwright/test";

const PORT = 4174;
const isSaving = process.argv.includes("saving");
const level = ["low", "medium", "high"].find((name) => process.argv.includes(name));
const address = `http://localhost:${PORT}/rulebend/?lab=1&quality=${level ?? "auto"}#on-the-line`;
const laptop = { size: "laptop", width: 1536, height: 864, scale: 1.25 }; // 1920 x 1080 with Windows at 125 %
const phone = { size: "phone size", width: 390, height: 844, scale: 2 };
const CARD = ["--enable-gpu", "--use-angle=default", ...(isSaving ? [] : ["--force_high_performance_gpu"])];
const all = [
  { ...laptop, limit: "60 Hz", args: CARD, runs: 2 },
  // The Chrome of this computer with an empty profile. Its window opens for some seconds, with the size and the speed of this screen. This is what a player gets.
  { size: "whole screen", limit: "the screen", args: [...CARD, "--start-maximized"], isWindow: true, runs: 3 },
  { ...phone, limit: "60 Hz", args: CARD, runs: 2 },
];
const names = ["laptop", "window", "phone"];
const wanted = names.filter((name) => process.argv.includes(name));
const plans = all.filter((_, i) => wanted.length === 0 || wanted.includes(names[i]));

const times = () => cpus().reduce(([idle, sum], { times: t }) => [idle + t.idle, sum + t.idle + t.user + t.sys + t.irq], [0, 0]);
const [before] = [times(), await new Promise((done) => setTimeout(done, 2000))];
const busy = Math.round(100 * (1 - (times()[0] - before[0]) / (times()[1] - before[1])));
const power = process.platform === "win32" ? execFileSync("powershell", ["-NoProfile", "-Command", "(Get-CimInstance Win32_Battery).BatteryStatus"]).toString().trim() : "";
console.log(`other programs use ${busy}% of the processor${busy > 30 ? " (too much for a fair measurement)" : ""} | ${{ 1: "on battery", "": "power unknown" }[power] ?? "plugged in"}`);

const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", `${PORT}`, "--strictPort", "--outDir", process.argv.find((word) => word.startsWith("dist="))?.slice(5) ?? "dist"], { stdio: "ignore" });
for (let i = 0; i < 100; i++) {
  if (await fetch(address).then(({ ok }) => ok, () => false)) break;
  await new Promise((done) => setTimeout(done, 100));
}

async function open(browser, { width, height, scale, isWindow }) {
  const page = await browser.newPage(isWindow ? { viewport: null } : { viewport: { width, height }, deviceScaleFactor: scale });
  // The game can leave out refreshes of the screen. What counts are the pictures that it draws.
  await page.addInitScript(() => {
    const { drawElements } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      window.hasDrawn = true;
      return drawElements.apply(this, args);
    };
  });
  const network = await page.context().newCDPSession(page);
  await network.send("Network.enable");
  let bytes = 0;
  network.on("Network.loadingFinished", ({ encodedDataLength }) => (bytes += encodedDataLength));
  const start = performance.now();
  await page.goto(address);
  await page.waitForFunction(() => document.querySelector("#go:enabled") && ["lab", "grey"].includes(document.getElementById("app").dataset.view), null, { timeout: 60_000 });
  const ready = performance.now() - start;
  await page.waitForTimeout(3000); // the small things come in
  return { page, ready, bytes: () => bytes };
}

/** Milliseconds between the pictures of one run. */
async function frames(page) {
  const list = await page.evaluate(
    () =>
      new Promise((done) => {
        const app = document.getElementById("app");
        const list = [];
        let last = 0;
        const step = (now) => {
          if (window.hasDrawn) {
            if (last) list.push(now - last);
            last = now;
            window.hasDrawn = false;
          }
          if (app.dataset.state === "ready" || app.dataset.state === "running") requestAnimationFrame(step);
          else done(list);
        };
        document.getElementById("go").click();
        requestAnimationFrame(step);
      }),
  );
  await page.waitForTimeout(400);
  const reset = await page.evaluate(() => {
    const start = performance.now();
    document.getElementById("go").click();
    return performance.now() - start;
  });
  await page.waitForTimeout(200);
  const sorted = list.toSorted((a, b) => a - b);
  return { count: list.length, average: list.reduce((a, b) => a + b, 0) / list.length, late: sorted[Math.floor(sorted.length * 0.99)], worst: sorted.at(-1), worstAt: list.indexOf(sorted.at(-1)), slow: list.filter((ms) => ms > 20).length, reset };
}

try {
  for (const plan of plans) {
    const browser = await chromium.launch({ args: plan.args, ...(plan.isWindow && { headless: false, channel: "chrome" }) });
    try {
      const { page, ready, bytes } = await open(browser, plan);
      const runs = [];
      while (runs.length < plan.runs) runs.push(await frames(page));
      const line = page.waitForEvent("console", (message) => message.type() === "info");
      await page.keyboard.press("p");
      const { picture } = JSON.parse((await line).text());
      const mean = (key) => runs.reduce((sum, run) => sum + run[key], 0) / runs.length;
      const row = {
        size: plan.size, limit: plan.limit, level: `${picture.level}${level ? "" : " (its own choice)"}`, "level after the runs": await page.evaluate(() => document.getElementById("app").dataset.level), pixels: picture.pixels, "one picture ms": picture.milliseconds, "average ms": +mean("average").toFixed(2), "fps": +(1000 / mean("average")).toFixed(1), "99% under ms": +Math.max(...runs.map((run) => run.late)).toFixed(1), "worst ms": +Math.max(...runs.map((run) => run.worst)).toFixed(1),
        "over 20 ms": `${runs.reduce((sum, run) => sum + run.slow, 0)} of ${runs.reduce((sum, run) => sum + run.count, 0)}`, "worst picture of each run": runs.map((run) => `${run.worst.toFixed(0)} ms at ${run.worstAt}`).join(", "), "reset ms": +Math.max(...runs.map((run) => run.reset)).toFixed(1),
        "draw calls": picture.drawCalls, triangles: picture.triangles, "texture MB": picture.textureMegabytes, "download MB": +(bytes() / 1e6).toFixed(2), "ready s": +(ready / 1000).toFixed(1), card: picture.card,
      };
      console.log(Object.entries(row).map(([name, value]) => `${name}: ${value}`).join(" | "));
    } finally {
      await browser.close();
    }
  }
} finally {
  server.kill();
}
