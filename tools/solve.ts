// The mission tester. `npm run solve` tests every mission in src/missions. To test others, name the
// files or folders: `npm run solve -- src/missions/long-jump.ts`.
import { readdirSync, statSync } from "node:fs";
import { constants, setPriority } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PARAMS, toValue, type ParamName } from "../src/sim/params.ts";
import { nameOf, namesOf, percent, rangesOf, shareOf, testMission, type Report, type Sweep } from "./missionTester.ts";

const paths = process.argv.slice(2);
const files = (paths.length > 0 ? paths : [fileURLToPath(new URL("../src/missions", import.meta.url))]).flatMap((path) =>
  statSync(path).isDirectory()
    ? readdirSync(path).filter((name) => name.endsWith(".ts")).map((name) => join(path, name))
    : [path],
);
if (files.length === 0) {
  console.log("solve: no missions yet, nothing to test.");
  process.exit(paths.length > 0 ? 1 : 0); // whoever names a folder expects missions in it
}

// It keeps every core busy for a while. This way everything else on the computer goes first.
setPriority(constants.priority.PRIORITY_BELOW_NORMAL);

const table = [
  ["Mission", "Default", "Sliders changed", "Winning range", "Wins", "% of slider", "Fewest", "Unexpected", "Same twice", "Time", "Result"],
];
const notes: string[] = [];
const charts: string[] = [];
let failed = 0;

for (const file of files) {
  const name = basename(file, ".ts");
  console.error(`testing ${name} ...`);
  const start = performance.now();
  try {
    const report = await testMission(file);
    addRows(report, `${((performance.now() - start) / 1000).toFixed(1)} s`);
    if (report.errors.length > 0) failed++;
    notes.push(...report.errors.map((text) => `ERROR    ${report.id}: ${text}`));
    notes.push(...report.warnings.map((text) => `warning  ${report.id}: ${text}`));
    const pairs = report.sweeps.filter(({ changed, complete, wins }) => changed === 2 && complete && wins.length > 0);
    charts.push(...pairs.map((sweep) => `${report.id}: ${chart(sweep)}`));
  } catch (error) {
    failed++;
    table.push([name, ...table[0]!.slice(2).map(() => "-"), "ERROR"]);
    notes.push(`ERROR    ${name}: ${error instanceof Error ? error.message : error}`);
  }
}

const widths = table[0]!.map((_, i) => Math.max(...table.map((row) => row[i]!.length)));
const lines = table.map((row) => row.map((cell, i) => cell.padEnd(widths[i]!)).join("  ").trimEnd());
lines.splice(1, 0, widths.map((width) => "-".repeat(width)).join("  "));
console.log(`\n${lines.join("\n")}\n`);
if (notes.length > 0) console.log(`${notes.join("\n")}\n`);
for (const text of charts) console.log(`${text}\n`);
console.log(`${files.length - failed} of ${files.length} missions can be used.`);
if (failed > 0) process.exitCode = 1;

/** One row per sweep. What is true for the whole mission is only in the first one. */
function addRows(report: Report, time: string): void {
  const { id, defaultMiss, sweeps, fewest, unexpected, repeated, different, errors, warnings } = report;
  sweeps.forEach((sweep, i) => {
    const isFirst = i === 0;
    table.push([
      isFirst ? id : "",
      isFirst ? (defaultMiss === undefined ? "PASSES" : `fails: ${defaultMiss}`) : "",
      namesOf(sweep),
      different > 0 ? "unclear" : winningRange(sweep),
      different > 0 ? "-" : `${sweep.wins.length} of ${sweep.tried}${sweep.complete ? "" : " random"}`,
      different > 0 ? "-" : percent(shareOf(sweep)),
      isFirst ? `${fewest ?? "-"}` : "",
      isFirst ? unexpected.map(namesOf).join(", ") || "none" : "",
      isFirst ? (different > 0 ? `NO, ${different} of ${repeated}` : `yes, ${repeated}`) : "",
      isFirst ? time : "",
      isFirst ? (errors.length > 0 ? "ERROR" : warnings.length > 0 ? "warning" : "ok") : "",
    ]);
  });
}

function winningRange(sweep: Sweep): string {
  if (sweep.wins.length === 0) return "never";
  if (!sweep.complete) return "-"; // a sample does not show where a range begins and ends
  return sweep.sliders.map((slider) => rangesText(sweep, slider)).join(" + ");
}

function rangesText(sweep: Sweep, slider: ParamName): string {
  return rangesOf(sweep, slider)
    .map((range) => [...new Set(range)].map((steps) => toValue(slider, steps)).join(" to "))
    .join(" and ");
}

/** Which pairs win, with one slider across and the other upwards. No win is too small to be seen. */
function chart({ sliders, wins }: Sweep): string {
  const [across, up] = sliders as [ParamName, ParamName];
  const [columns, rows] = [60, 16];
  const cell = (slider: ParamName, steps: number, cells: number) => {
    const { min, max } = PARAMS[slider];
    return Math.floor(((steps - min) / (max - min + 1)) * cells);
  };
  const picture = Array.from({ length: rows }, () => Array.from({ length: columns }, () => "."));
  for (const win of wins) picture[rows - 1 - cell(up, win[up], rows)]![cell(across, win[across], columns)] = "#";
  const ends = (slider: ParamName) => `${nameOf(slider)} from ${toValue(slider, PARAMS[slider].min)} to ${toValue(slider, PARAMS[slider].max)}`;
  return `${ends(across)} across, ${ends(up)} upwards. At least one pair wins at each #.\n${picture.map((row) => `  ${row.join("")}`).join("\n")}`;
}
