import { PARAMS, PARAM_NAMES } from "../sim/params.ts";
import type { ScreenRow } from "../render/lab/screen.ts";
import type { GameMission } from "../sim/mission.ts";
import type { Settings } from "../sim/params.ts";
import type { Runner } from "../sim/runner.ts";
import { outcomeOf, targetRange } from "../sim/target.ts";
import { LABELS, element, titled, valueText } from "./sliders.ts";

/** At most three decimals, and none that are only zeros. */
export const plain = (value: number) => `${Number(value.toFixed(3))}`;

export function targetText(mission: GameMission): string {
  const { from, to } = targetRange(mission);
  return `${plain(from)} to ${plain(to)} m`;
}

/** Every value that the calculation needs, and the target. All of it comes from the mission file. */
export function dataList(mission: GameMission): HTMLElement[] {
  const list = element("dl");
  for (const datum of mission.data) {
    if ("slider" in datum) list.append(row(titled(LABELS[datum.slider].name, datum.symbol), valueText(datum.slider, PARAMS[datum.slider].default)));
    else list.append(row(titled(datum.label, datum.symbol), `${plain(datum.value)}${datum.unit === "°" ? "" : " "}${datum.unit}`));
  }
  if (!hasAir(mission)) list.append(row(titled("Air resistance"), "none"));
  const target = row(titled(mission.target.label, mission.target.symbol), targetText(mission));
  target.className = "target";
  list.append(target);
  return [element("h2", "", "What you know"), list, element("p", "", mission.note)];
}

/** The same values on the big screen of the lab. After the run its result takes the place of the target. */
export function screenRows(mission: GameMission, settings: Settings, runner: Runner): ScreenRow[] {
  const rows: ScreenRow[] = mission.data.map((datum) =>
    "slider" in datum
      ? { name: LABELS[datum.slider].name, value: valueText(datum.slider, settings[datum.slider]) }
      : { name: datum.label.split(" ")[0]!, value: `${plain(datum.value)} ${datum.unit}` },
  );
  const { state } = runner;
  if (state === "passed" || state === "failed") rows.push({ name: mission.target.result, value: outcomeOf(mission, runner)[0], tone: state });
  else rows.push({ name: mission.target.check === "restsInZone" ? "Stop at" : mission.target.label, value: targetText(mission), tone: "goal" });
  return rows;
}

/** What the player cannot change here. Values that are in the data already are left out. */
export function lockedList(mission: GameMission): HTMLElement[] {
  const inData = mission.data.flatMap((datum) => ("slider" in datum ? datum.slider : []));
  const locked = PARAM_NAMES.filter((name) => !mission.sliders[name]?.unlocked && !inData.includes(name));
  const list = element("dl");
  for (const name of locked) {
    const isAir = name === "airDensity" || name === "wind";
    list.append(row(titled(LABELS[name].name), isAir && !hasAir(mission) ? "no effect here" : valueText(name, PARAMS[name].default)));
  }
  return [element("h2", "", "Locked in this mission"), list];
}

/** Air only pushes objects that have a drag. */
const hasAir = ({ objects }: GameMission) => objects.some(({ drag }) => drag !== undefined);

export function row(name: HTMLElement, value: string): HTMLElement {
  const line = element("div");
  const term = element("dt");
  term.append(name);
  line.append(term, element("dd", "", value));
  return line;
}
