import { MISSIONS } from "./missionOrder.ts";
import { Scene } from "./render/scene.ts";
import type { GameMission } from "./sim/mission.ts";
import { Runner, type RunState } from "./sim/runner.ts";
import { loadPhysics } from "./sim/world.ts";
import { Sliders, settingsText } from "./ui/sliders.ts";

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Connects the page, the physics and the picture. */
export class Game {
  readonly #page = element("app");
  readonly #stage = element("stage");
  readonly #result = element("result");
  readonly #go = element<HTMLButtonElement>("go");
  readonly #next = element<HTMLButtonElement>("next");
  readonly #scene = new Scene(element<HTMLCanvasElement>("scene"));
  readonly #sliders = new Sliders(element("sliders"), () => this.#sliderMoved());
  #index = 0;
  #runner!: Runner;
  /** What the page shows at the moment. */
  #shown: { state: RunState; hit: string | undefined } = { state: "ready", hit: undefined };
  #lastTry = "";
  #isDirty = true;
  #lastFrame = 0;

  static async start(): Promise<void> {
    await loadPhysics();
    new Game();
  }

  private constructor() {
    this.#go.addEventListener("click", () => this.#goOrReset());
    this.#next.addEventListener("click", () => {
      location.hash = MISSIONS[(this.#index + 1) % MISSIONS.length]!.id;
    });
    window.addEventListener("hashchange", () => this.#open());
    window.addEventListener("keydown", (event) => {
      if (event.code !== "Space" || event.ctrlKey || event.altKey || event.metaKey) return;
      // A focused button answers to Space by itself.
      if (event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      if (!event.repeat) this.#goOrReset();
    });
    const observer = new ResizeObserver(() => this.#resize());
    observer.observe(this.#stage);
    observer.observe(this.#page);

    this.#open();
    this.#go.disabled = false;
    requestAnimationFrame((time) => this.#frame(time));
  }

  get #mission(): GameMission {
    return MISSIONS[this.#index]!;
  }

  /** Opens the mission in the address, or else the first one. So reloading the page keeps the mission. */
  #open(): void {
    this.#index = Math.max(0, MISSIONS.findIndex(({ id }) => id === location.hash.slice(1)));
    const mission = this.#mission;
    this.#sliders.show(mission.sliders);
    this.#runner?.free();
    this.#runner = new Runner(mission, this.#sliders.settings);
    this.#scene.show(mission, this.#runner);
    this.#lastTry = "";
    element("number").textContent = `Mission ${this.#index + 1} of ${MISSIONS.length}: ${mission.title}`;
    element("goal").textContent = mission.goal;
    this.#next.textContent = this.#index + 1 < MISSIONS.length ? "Next mission" : "Back to mission 1";
    this.#page.dataset.mission = mission.id;
    this.#showState();
    this.#resize();
  }

  #goOrReset(): void {
    if (this.#runner.state === "ready") this.#runner.start();
    else this.#reset();
    this.#showState();
  }

  #reset(): void {
    const { state } = this.#runner;
    if (state === "passed" || state === "failed") {
      const how = state === "passed" ? "passed" : this.#howClose();
      this.#lastTry = `Last try: ${settingsText(this.#sliders.settings, this.#mission.sliders)} – ${how}`;
    }
    this.#runner.reset();
    this.#scene.reset();
  }

  /** After a result, moving a slider is the start of the next try. */
  #sliderMoved(): void {
    if (this.#runner.state !== "ready") {
      this.#reset();
      this.#showState();
    }
    this.#runner.setSettings(this.#sliders.settings);
  }

  #hint(): string {
    const { marks } = this.#mission.look;
    if (!this.#scene.hasMark) return "Move the slider and try again.";
    if (marks === "landing") return "The red cross is where it touched down.";
    return "The red line is where the front stopped.";
  }

  /** The result in one line, such as "touched the wall, 2 cm too low". */
  #howClose(): string {
    const { miss, hit } = this.#runner;
    const parts = [hit?.sentence, miss?.sentence].filter((text) => text !== undefined);
    return [...new Set(parts)].map((text) => text[0]!.toLowerCase() + text.slice(1)).join(", ");
  }

  #showState(): void {
    const { state, miss, hit } = this.#runner;
    this.#shown = { state, hit: hit?.sentence };
    this.#page.dataset.state = state;
    this.#go.textContent = state === "ready" ? "Go" : "Reset";
    this.#next.hidden = state !== "passed";
    this.#sliders.isLocked = state === "running";
    const [title, text] = {
      ready: ["", this.#lastTry],
      running: ["", ""],
      passed: ["Mission complete!", this.#mission.why],
      failed: hit && miss?.sentence !== hit.sentence ? [hit.sentence, miss?.sentence ?? ""] : [miss?.sentence ?? "", this.#hint()],
    }[state] as [string, string];
    this.#result.replaceChildren(
      ...([["strong", title], ["span", text]] as const).filter(([, words]) => words).map(([tag, words]) => {
        const line = document.createElement(tag);
        line.textContent = words;
        return line;
      }),
    );
    this.#isDirty = true;
  }

  /** Tells the camera which part of the canvas the text and the sliders leave free. */
  #resize(): void {
    const { left, top, width, height } = this.#stage.getBoundingClientRect();
    this.#scene.resize({ left, top, width, height });
    this.#isDirty = true;
  }

  #frame(time: number): void {
    const seconds = (time - this.#lastFrame) / 1000;
    this.#lastFrame = time;
    const played = this.#runner.advance(seconds);
    const { state, hit } = this.#runner;
    if (state !== this.#shown.state || hit?.sentence !== this.#shown.hit) this.#showState();
    // With nothing to show, the graphics card gets a rest.
    if (played > 0 || this.#isDirty || this.#scene.isBusy) {
      this.#isDirty = false;
      this.#scene.draw(seconds);
    }
    requestAnimationFrame((next) => this.#frame(next));
  }
}
