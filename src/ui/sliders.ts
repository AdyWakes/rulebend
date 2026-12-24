import { PARAMS, PARAM_NAMES, clampSteps, defaultSettings, toSteps, toValue, type ParamName, type Settings } from "../sim/params.ts";
import type { GameMission } from "../sim/mission.ts";

/** The symbol is the letter that the formulas use. */
export const LABELS: Readonly<Record<ParamName, { readonly name: string; readonly symbol: string; readonly unit: string }>> = {
  gravity: { name: "Gravity", symbol: "g", unit: "m/s²" },
  gravityAngle: { name: "Gravity angle", symbol: "α", unit: "°" },
  friction: { name: "Friction", symbol: "μ", unit: "" },
  bounciness: { name: "Bounciness", symbol: "e", unit: "" },
  airDensity: { name: "Air density", symbol: "ρ", unit: "kg/m³" },
  wind: { name: "Wind", symbol: "w", unit: "m/s" },
};

const withUnit = (number: string, unit: string) => `${number}${unit && unit !== "°" ? " " : ""}${unit}`;

/** Always with the same number of decimals, so that the text does not jump while it changes. */
const numberText = (name: ParamName, steps: number) => toValue(name, steps).toFixed(Math.ceil(Math.log10(PARAMS[name].stepsPerUnit)));

export const valueText = (name: ParamName, steps: number) => withUnit(numberText(name, steps), LABELS[name].unit);

const unlockedOf = (sliders: GameMission["sliders"]) => PARAM_NAMES.filter((name) => sliders[name]?.unlocked);

/** The sliders that the player can move, such as "Gravity 6.5 m/s²". */
export function settingsText(settings: Settings, sliders: GameMission["sliders"]): string {
  return unlockedOf(sliders).map((name) => `${LABELS[name].name} ${valueText(name, settings[name])}`).join(", ");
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
  show({ sliders }: GameMission): void {
    this.#settings = defaultSettings();
    this.#inputs = [];
    this.#place.replaceChildren(...unlockedOf(sliders).map((name) => this.#slider(name)));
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

  /** To drag, or to type the exact value. Both always show the same. */
  #slider(name: ParamName): HTMLElement {
    const { min, max } = PARAMS[name];
    const { name: title, symbol, unit } = LABELS[name];

    const range = document.createElement("input");
    Object.assign(range, { type: "range", min: `${min}`, max: `${max}`, step: "1" });
    range.setAttribute("aria-label", title);

    const box = document.createElement("input");
    // Not type="number": it hides what it cannot read, and in some countries refuses the point.
    Object.assign(box, { type: "text", autocomplete: "off", enterKeyHint: "done" });
    box.inputMode = min < 0 ? "text" : "decimal"; // the number pad of a phone may have no minus
    box.setAttribute("aria-label", `${title}, exact value${unit && ` in ${unit}`}`);

    const show = () => {
      const steps = this.#settings[name];
      range.value = `${steps}`;
      range.setAttribute("aria-valuetext", valueText(name, steps));
      range.style.setProperty("--filled", `${(100 * (steps - min)) / (max - min)}%`);
      box.value = numberText(name, steps);
    };
    const set = (steps: number) => {
      const changed = steps !== this.#settings[name];
      this.#settings = { ...this.#settings, [name]: steps };
      show();
      if (changed) this.#onChange(this.#settings);
    };
    range.addEventListener("input", () => set(clampSteps(name, Number(range.value))));
    box.addEventListener("focus", () => box.select());
    // "change" comes with Enter, and with a click anywhere else, so also just before Go.
    box.addEventListener("change", () => {
      const typed = box.value.trim().replace(",", ".");
      const value = typed === "" ? NaN : Number(typed);
      if (Number.isNaN(value)) show();
      else set(toSteps(name, value));
    });
    show();
    this.#inputs.push(range, box);

    const slider = element("div", "slider");
    const exact = element("span", "exact");
    exact.append(box, unit);
    slider.append(
      titled(title, symbol),
      exact,
      range,
      element("small", "", `${numberText(name, min)} to ${valueText(name, max)}, in steps of ${1 / PARAMS[name].stepsPerUnit}`),
    );
    return slider;
  }
}

/** A name and, in italics, the letter that stands for it in the formula. */
export function titled(name: string, symbol?: string): HTMLElement {
  const title = element("span", "title", name);
  if (symbol) title.append(" ", element("i", "", symbol));
  return title;
}

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (className) made.className = className;
  made.textContent = text;
  return made;
}
