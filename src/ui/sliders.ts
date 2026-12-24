import { PARAMS, PARAM_NAMES, defaultSettings, toValue, type ParamName, type Settings } from "../sim/params.ts";
import type { GameMission } from "../sim/mission.ts";

const LABELS: Readonly<Record<ParamName, { readonly name: string; readonly unit: string }>> = {
  gravity: { name: "Gravity", unit: "m/s²" },
  gravityAngle: { name: "Gravity angle", unit: "°" },
  friction: { name: "Friction", unit: "" },
  bounciness: { name: "Bounciness", unit: "" },
  airDensity: { name: "Air density", unit: "kg/m³" },
  wind: { name: "Wind", unit: "m/s" },
};

/** Always with the same number of decimals, so that the text does not jump while it changes. */
export function valueText(name: ParamName, steps: number): string {
  const decimals = Math.ceil(Math.log10(PARAMS[name].stepsPerUnit));
  const { unit } = LABELS[name];
  return `${toValue(name, steps).toFixed(decimals)}${unit && unit !== "°" ? " " : ""}${unit}`;
}

/** The sliders that the player has moved, such as "Gravity 6.5 m/s²". */
export function settingsText(settings: Settings, sliders: GameMission["sliders"]): string {
  const unlocked = PARAM_NAMES.filter((name) => sliders[name]?.unlocked);
  return unlocked.map((name) => `${LABELS[name].name} ${valueText(name, settings[name])}`).join(", ");
}

/** The sliders of one mission. They count in whole steps, exactly like the physics. */
export class Sliders {
  readonly #place: HTMLElement;
  readonly #onChange: (settings: Settings) => void;
  #settings = defaultSettings();
  #inputs: HTMLInputElement[] = [];

  constructor(place: HTMLElement, onChange: (settings: Settings) => void) {
    this.#place = place;
    this.#onChange = onChange;
  }

  get settings(): Settings {
    return this.#settings;
  }

  /** Every slider back at its default, and only those of the mission can move. */
  show(sliders: GameMission["sliders"]): void {
    this.#settings = defaultSettings();
    const unlocked = PARAM_NAMES.filter((name) => sliders[name]?.unlocked);
    this.#inputs = [];
    this.#place.replaceChildren(...unlocked.map((name) => this.#slider(name)), lockedList(PARAM_NAMES.filter((name) => !unlocked.includes(name))));
  }

  /** The sliders rest during a run. A disabled slider would lose the keyboard focus. */
  set isLocked(locked: boolean) {
    for (const input of this.#inputs) {
      const hadFocus = document.activeElement === input;
      input.disabled = locked;
      if (locked && hadFocus) input.dataset.focus = "";
      if (!locked && input.dataset.focus !== undefined) {
        delete input.dataset.focus;
        if (document.activeElement === document.body) input.focus({ preventScroll: true });
      }
    }
  }

  #slider(name: ParamName): HTMLElement {
    const { min, max } = PARAMS[name];
    const label = document.createElement("label");
    label.className = "slider";
    const title = document.createElement("span");
    title.textContent = LABELS[name].name;
    const value = document.createElement("output");
    const input = document.createElement("input");
    Object.assign(input, { type: "range", min: `${min}`, max: `${max}`, step: "1", value: `${this.#settings[name]}` });
    input.setAttribute("aria-label", LABELS[name].name);
    const showValue = () => {
      value.textContent = valueText(name, this.#settings[name]);
      input.setAttribute("aria-valuetext", value.textContent);
      input.style.setProperty("--filled", `${(100 * (this.#settings[name] - min)) / (max - min)}%`);
    };
    input.addEventListener("input", () => {
      this.#settings = { ...this.#settings, [name]: Number(input.value) };
      showValue();
      this.#onChange(this.#settings);
    });
    showValue();
    label.append(title, value, input);
    this.#inputs.push(input);
    return label;
  }
}

/** What the player cannot change here, and what it is set to. */
function lockedList(names: readonly ParamName[]): HTMLElement {
  const list = document.createElement("dl");
  list.className = "locked";
  list.setAttribute("aria-label", "Locked in this mission");
  for (const name of names) {
    const row = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = LABELS[name].name;
    const value = document.createElement("dd");
    value.textContent = valueText(name, PARAMS[name].default);
    row.append(term, value);
    list.append(row);
  }
  return list;
}
