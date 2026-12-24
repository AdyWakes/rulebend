// Draws a run from the side, with the path and the goal, until there is a game to take screenshots of:
//   npm run draw -- src/missions/long-jump.ts gravity=6.3 pictures/long-jump-win.png
// Sliders that are not named stay at their default. The name of the picture can end in .svg or .png.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";
import { CAR, carIds, turned } from "../src/sim/car.ts";
import { watch, type PassCheck, type Verdict, type Zone } from "../src/sim/checks.ts";
import type { GameMission } from "../src/sim/mission.ts";
import { PARAM_NAMES, defaultSettings, isValidSteps, toSteps, toValue, type ParamName, type Settings } from "../src/sim/params.ts";
import { Runner, YARD } from "../src/sim/runner.ts";
import { FIXED_STEP } from "../src/sim/step.ts";
import { loadPhysics, type MissionObject, type Vec3 } from "../src/sim/world.ts";

type Poses = ReadonlyMap<string, Float32Array>;
type Point = readonly [x: number, y: number];
const ORIGIN: Vec3 = [0, 0, 0];

const [file, ...rest] = process.argv.slice(2);
const target = rest.findLast((text) => /\.(svg|png)$/.test(text));
if (!file || !target) throw new Error("Usage: npm run draw -- <mission file> [slider=value ...] <picture.svg or .png>");
const { default: mission } = (await import(pathToFileURL(resolve(file)).href)) as { default: GameMission };
const settings = settingsFrom(rest.filter((text) => text !== target));

await loadPhysics();
const run = play();
const { svg, width, height } = draw();
mkdirSync(dirname(resolve(target)), { recursive: true });
if (target.endsWith(".svg")) writeFileSync(target, svg);
else {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<body style="margin:0">${svg}</body>`);
  await page.screenshot({ path: target });
  await browser.close();
}
console.log(`${target}: ${run.result}. ${run.bonus}`);

function settingsFrom(texts: readonly string[]): Settings {
  const changed = texts.map((text) => {
    const [name, value] = text.split("=") as [ParamName, string];
    if (!PARAM_NAMES.includes(name)) throw new Error(`"${name}" is no slider`);
    const steps = toSteps(name, Number(value));
    if (!isValidSteps(name, steps) || toValue(name, steps) !== Number(value)) throw new Error(`${text} is not on the slider`);
    if (!mission.sliders[name]?.unlocked) throw new Error(`${name} is locked in this mission`);
    return [name, steps];
  });
  return { ...defaultSettings(), ...Object.fromEntries(changed) };
}

/** Plays until the time limit, as the game does, and notes what the picture has to show. */
function play() {
  const runner = new Runner(mission, settings);
  const bonusWatcher = watch(mission.bonus, mission.zones, runner.world);
  const checks = [mission.pass].flat();
  // The path belongs to the point that is judged: the centre, or for example the front of the car.
  const followed = checks.map((check) => ("object" in check ? { id: check.object, at: ("at" in check && check.at) || ORIGIN } : undefined)).find((one) => one)!;
  const pointNow = (): Point => {
    const body = runner.world.bodies.get(followed.id)!;
    const { x, y } = body.translation();
    const [dx, dy] = turned(body.rotation(), followed.at);
    return [x + dx, y + dy];
  };

  runner.start();
  const path: Point[] = [pointNow()];
  let decided = 0;
  let bonus: Verdict | undefined;
  let touches: Point[] = [];
  const firstTouch = checks.find((check) => check.type === "firstTouchInZone");
  for (let last = -1; runner.world.steps > last; ) {
    last = runner.world.steps;
    runner.step();
    if (runner.world.steps === last) break;
    path.push(pointNow());
    bonus ??= bonusWatcher.look();
    if (firstTouch && !decided) {
      const found = runner.world.touches(firstTouch.object).filter(({ object }) => !firstTouch.ignore?.includes(object));
      touches = found.map(({ point: [x, y] }) => [x, y]);
    }
    if (!decided && runner.state !== "running") decided = runner.world.steps;
  }
  bonus ??= bonusWatcher.finish();
  const { recording, state, miss } = runner;
  const poses = (step: number): Poses => {
    const numbers = recording.at(step);
    return new Map(recording.ids.map((id, i) => [id, numbers.slice(7 * i, 7 * i + 7)]));
  };
  const played = {
    path,
    decided,
    marks: touches.length > 0 ? touches : [path[decided]!],
    passed: state === "passed",
    result: state === "passed" ? "PASSED" : `FAILED: ${miss!.sentence}`,
    bonus: `Bonus (${mission.bonus.goal}): ${state !== "passed" ? "needs a win" : bonus === "passed" ? "yes" : `no, ${bonus.sentence}`}`,
    poses: [poses(0), poses(decided), poses(recording.steps)] as const,
  };
  runner.free();
  return played;
}

function draw() {
  const yard = mission.yard ?? YARD;
  const [left, right] = viewAcross(yard.x ?? [-30, 30]);
  const inView = run.path.filter(([x]) => x >= left && x <= right);
  const bottom = -0.6;
  const top = Math.min(14, Math.max(4, ...outlines().flat().map(([, y]) => y), ...inView.map(([, y]) => y)) + 0.8);

  const width = 1600;
  const scale = Math.min((width - 40) / (right - left), 760 / (top - bottom));
  const margin = (width - scale * (right - left)) / 2;
  const head = 118;
  const height = Math.ceil(head + scale * (top - bottom) + 44);
  const X = (x: number) => (margin + scale * (x - left)).toFixed(1);
  const Y = (y: number) => (head + scale * (top - y)).toFixed(1);
  const line = (points: readonly Point[]) => points.map(([x, y]) => `${X(x)},${Y(y)}`).join(" ");
  const box = ({ x = [left, right], y = [bottom, top] }: Zone, style: string) => {
    const [from, to] = [Math.max(x[0], left), Math.min(x[1], right)];
    const [low, high] = [Math.max(y[0], bottom), Math.min(y[1], top)];
    return `<rect x="${X(from)}" y="${Y(high)}" width="${(scale * (to - from)).toFixed(1)}" height="${(scale * (high - low)).toFixed(1)}" ${style}/>`;
  };

  /** A moving object where it was at that moment. */
  const shape = (object: MissionObject, poses: Poses, style: string) => {
    const pose = poses.get(object.id)!;
    const [x, y] = [pose[0]!, pose[1]!];
    if (object.type === "ball") return `<circle cx="${X(x)}" cy="${Y(y)}" r="${(scale * object.radius).toFixed(1)}" ${style}/>`;
    if (object.type === "track") return "";
    const turn = { x: pose[3]!, y: pose[4]!, z: pose[5]!, w: pose[6]! };
    const body = `<polygon points="${line(corners([x, y, 0], turn, ...halfSize(object)))}" ${style}/>`;
    if (object.type !== "car") return body;
    const wheels = carIds(object.id).slice(1).map((id) => poses.get(id)!);
    return body + wheels.map((wheel) => `<circle cx="${X(wheel[0]!)}" cy="${Y(wheel[1]!)}" r="${(scale * CAR.wheelRadius).toFixed(1)}" ${style}/>`).join("");
  };

  const parts: string[] = [];
  const goalOf = (check: PassCheck, style: string) => {
    if ("zone" in check) parts.push(box(mission.zones![check.zone]!, style));
    if (check.type === "heightBetween") parts.push(box({ y: [check.above, check.below] }, style));
  };
  for (const check of [mission.pass].flat()) goalOf(check, 'fill="#2e9e5b" fill-opacity="0.22" stroke="#2e9e5b" stroke-width="2"');
  goalOf(mission.bonus, 'fill="none" stroke="#b07a00" stroke-width="2" stroke-dasharray="6 4"');

  const [start, decided, end] = run.poses;
  const color = run.passed ? "#1c7c43" : "#c0392b";
  for (const object of mission.objects) {
    if (start.has(object.id)) {
      parts.push(shape(object, start, 'fill="none" stroke="#8a8f98" stroke-width="1.5"'));
      parts.push(shape(object, end, 'fill="#8a8f98" fill-opacity="0.18" stroke="#8a8f98" stroke-width="1.5" stroke-dasharray="5 4"'));
      parts.push(shape(object, decided, 'fill="#e8c35a" fill-opacity="0.75" stroke="#5b4a12" stroke-width="1.5"'));
    } else if (object.type === "track") {
      const { profile, position } = object;
      const surface = profile.map(([x, y]): Point => [x + position[0], y + position[1]]);
      const [first, final] = [surface[0]!, surface.at(-1)!];
      parts.push(`<polygon points="${line([...surface, [final[0], 0], [first[0], 0]])}" fill="#c9cdd3"/>`);
      parts.push(`<polyline points="${line(surface)}" fill="none" stroke="#3d434c" stroke-width="3"/>`);
    } else {
      parts.push(`<polygon points="${line(outline(object))}" fill="#c9cdd3" stroke="#3d434c" stroke-width="1.5"/>`);
    }
  }
  parts.push(`<polyline points="${line(run.path.slice(run.decided))}" fill="none" stroke="#8a8f98" stroke-width="2" stroke-dasharray="3 5"/>`);
  parts.push(`<polyline points="${line(run.path.slice(0, run.decided + 1))}" fill="none" stroke="${color}" stroke-width="3"/>`);
  for (const mark of run.marks) parts.push(`<circle cx="${X(mark[0])}" cy="${Y(mark[1])}" r="7" fill="${color}" stroke="white" stroke-width="2"/>`);

  for (let x = Math.ceil(left); x <= right; x++) {
    const every = right - left > 30 ? 5 : right - left > 12 ? 2 : 1;
    if (x % every === 0) parts.push(text(+X(x), height - 14, `${x} m`, 'text-anchor="middle" font-size="15" fill="#555"'));
  }
  if (top < 9) for (let y = 1; y < top; y++) parts.push(text(6, +Y(y) + 5, `${y} m`, 'font-size="14" fill="#555"'));

  const changed = PARAM_NAMES.filter((name) => mission.sliders[name]?.unlocked).map((name) => `${name} ${toValue(name, settings[name])}`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Segoe UI, Arial, sans-serif">
<defs><clipPath id="view"><rect x="${X(left)}" y="${Y(top)}" width="${scale * (right - left)}" height="${scale * (top - bottom)}"/></clipPath></defs>
<rect width="${width}" height="${height}" fill="#f7f7f5"/>
${text(20, 36, `${mission.title}: ${mission.goal}`, 'font-size="25" font-weight="600" fill="#222"')}
${text(20, 68, `${changed.join(", ")}:  ${run.result}  (after ${(run.decided * FIXED_STEP).toFixed(1)} s)`, `font-size="22" font-weight="600" fill="${color}"`)}
${text(20, 96, `${run.bonus}.  Green: goal.  Yellow: when it was decided.  Dashed: what happened afterwards.`, 'font-size="16" fill="#555"')}
<g clip-path="url(#view)">${parts.filter((part) => !part.startsWith("<text")).join("\n")}</g>
${parts.filter((part) => part.startsWith("<text")).join("\n")}
</svg>`;
  return { svg, width, height };
}

/** What to show of the yard: everything but the floor, and some room beside it. */
function viewAcross(yard: readonly [number, number]): readonly [number, number] {
  const xs = [...outlines().flat().map(([x]) => x), ...run.path.slice(0, run.decided + 1).map(([x]) => x)];
  for (const { x } of Object.values(mission.zones ?? {})) if (x) xs.push(...x.filter(Number.isFinite));
  return [Math.max(yard[0], Math.min(...xs) - 1), Math.min(yard[1], Math.max(...xs) + 1)];
}

/** Around every object at its start, without the floor, which reaches past the picture. */
function outlines(): Point[][] {
  return mission.objects.filter(({ id }) => id !== "floor").map(outline);
}

function outline(object: MissionObject): Point[] {
  const { position, rotation: [x, y, z, w] = [0, 0, 0, 1] } = object;
  if (object.type === "track") return object.profile.map(([px, py]) => [px + position[0], py + position[1]]);
  const [halfX, halfY] = halfSize(object);
  return corners(position, { x, y, z, w }, halfX, halfY);
}

function halfSize(object: Exclude<MissionObject, { type: "track" }>): Point {
  switch (object.type) {
    case "box": return [object.size[0] / 2, object.size[1] / 2];
    case "ball": return [object.radius, object.radius];
    case "cylinder": return [object.radius, object.height / 2];
    case "car": return [CAR.bodySize[0] / 2, CAR.bodySize[1] / 2];
  }
}

function corners([px, py]: Vec3, turn: { x: number; y: number; z: number; w: number }, a: number, b: number): Point[] {
  return ([[-a, -b], [a, -b], [a, b], [-a, b]] as const).map(([x, y]) => {
    const [dx, dy] = turned(turn, [x, y, 0]);
    return [px + dx, py + dy];
  });
}

function text(x: number, y: number, words: string, style: string): string {
  const safe = words.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<text x="${x}" y="${y}" ${style}>${safe}</text>`;
}
