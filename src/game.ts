import { MISSIONS } from "./missionOrder.ts";
import { Progress, browserStore, starsFor } from "./progress.ts";
import { Finder, Pace, choiceFrom, lower, readChoice, saveChoice, type Choice, type Level } from "./quality.ts";
import { Scene } from "./render/scene.ts";
import type { GameMission } from "./sim/mission.ts";
import { defaultSettings } from "./sim/params.ts";
import { Runner, type RunState } from "./sim/runner.ts";
import { outcomeOf } from "./sim/target.ts";
import { loadPhysics } from "./sim/world.ts";
import { dataList, lockedList, row, screenRows, targetText } from "./ui/data.ts";
import { Sliders, element, settingsText, titled } from "./ui/sliders.ts";

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Shown one after the other by the Hint button. The label says what the next press does. */
const HINTS = ["Hint", "Show formula", "Hide hint"] as const;

/** Mission 2 is seen in the lab unless the address ends in ?lab=0. If this is false, only ?lab=1 shows it. */
const LAB_IS_NORMAL = true;

/**
 * Milliseconds between two pictures of the lab, at least. A screen with 120 Hz asks for more pictures than a weak
 * graphics card can draw, and then some of them come late. Every second one is slower but even, and looks smoother.
 * At 120 Hz the pictures are 8.3 ms apart, at 100 Hz 10 ms: a slower screen gets every picture.
 */
const SHORTEST_FRAME = 9.3;

/**
 * The browser translates the code of the physics when it runs for the first time. That takes long enough to see
 * the car stop just when the sled lets go. So a world that nobody sees goes first. It has nothing to do with the
 * one of the player.
 */
function rehearse(mission: GameMission): void {
  const runner = new Runner(mission, defaultSettings());
  runner.start();
  runner.advance(0.05);
  runner.free();
}

/** Connects the page, the physics and the picture. */
export class Game {
  readonly #page = byId("app");
  readonly #stage = byId("stage");
  readonly #result = byId("result");
  readonly #go = byId<HTMLButtonElement>("go");
  readonly #ask = byId<HTMLButtonElement>("ask");
  readonly #next = byId<HTMLButtonElement>("next");
  readonly #scene = new Scene(byId<HTMLCanvasElement>("scene"));
  readonly #sliders = new Sliders(byId("sliders"), () => this.#sliderMoved());
  readonly #progress = new Progress(browserStore());
  #index = 0;
  #runner!: Runner;
  /** What the page shows at the moment. */
  #shown: { state: RunState; hit: string | undefined } = { state: "ready", hit: undefined };
  #lastTry = "";
  /** How often Go was pressed. It goes on after a win, or Reset and Go would earn 3 stars. */
  #goes = 0;
  /** Whether the mission was won since it was opened. */
  #isWon = false;
  /** How many hints are open: the idea, then the formula too. */
  #hints = 0;
  /** Whether missions that have a lab are played there. It stays off after a file was lost. */
  #wantsLab: boolean;
  #loading: AbortController | undefined;
  /** A file of the lab did not arrive. */
  #isLost = false;
  /** What the player asked for. An address with ?quality=high counts more, and is not saved. */
  #choice: Choice = choiceFrom(new URLSearchParams(location.search).get("quality")) ?? readChoice(browserStore());
  /** Set while the best level is looked for. */
  #finder: Finder | undefined;
  /** A level that comes as soon as nothing moves. */
  #nextLevel: Level | undefined;
  /** Milliseconds between two pictures on this screen when there is nothing to draw. */
  #usual = 1000 / 60;
  /** Of the run that is played now. */
  #pace: Pace | undefined;
  /** Go was pressed, but the sled is still pushing. The physics has not started. */
  #isLaunching = false;
  #isDirty = true;
  #lastFrame = 0;

  static async start(): Promise<void> {
    await loadPhysics();
    new Game();
  }

  private constructor() {
    const asked = new URLSearchParams(location.search).get("lab");
    const { connection } = navigator as { connection?: { saveData?: boolean } };
    this.#wantsLab = asked === "1" || (asked !== "0" && LAB_IS_NORMAL && !this.#scene.isSlow && connection?.saveData !== true);
    byId("simple").addEventListener("click", () => {
      this.#wantsLab = false;
      this.#loading?.abort();
      this.#showScene();
    });
    this.#go.addEventListener("click", () => this.#goOrReset());
    this.#ask.addEventListener("click", () => {
      this.#hints = (this.#hints + 1) % HINTS.length;
      this.#showHints();
      // Also during a run, when the camera does not react to the controls: a hint may not cover the marks.
      this.#resize();
    });
    byId<HTMLSelectElement>("level").addEventListener("change", ({ target }) => this.#choose((target as HTMLSelectElement).value as Choice));
    this.#next.addEventListener("click", () => {
      location.hash = MISSIONS[(this.#index + 1) % MISSIONS.length]!.id;
    });
    window.addEventListener("hashchange", () => this.#open());
    window.addEventListener("keydown", (event) => {
      if (event.code === "KeyP" && !event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) this.#showShapes();
      if (event.code !== "Space" || event.ctrlKey || event.altKey || event.metaKey) return;
      // A focused button answers to Space by itself.
      if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLSelectElement) return;
      event.preventDefault();
      if (event.repeat) return;
      // Leaving the box is what takes over a typed value.
      if (event.target instanceof HTMLInputElement && event.target.type === "text") event.target.blur();
      this.#goOrReset();
    });
    const observer = new ResizeObserver(() => this.#resize());
    observer.observe(this.#stage);
    observer.observe(this.#page);
    // A hint makes the controls longer, and so does the button after a win. While something moves the camera
    // stays where it is, unless the player asks for a hint.
    new ResizeObserver(() => this.#state !== "running" && this.#resize()).observe(byId("panel"));

    this.#open();
    requestAnimationFrame((time) => this.#frame(time));
  }

  get #mission(): GameMission {
    return MISSIONS[this.#index]!;
  }

  /** Opens the mission in the address, or else the first one. So reloading the page keeps the mission. */
  #open(): void {
    this.#index = Math.max(0, MISSIONS.findIndex(({ id }) => id === location.hash.slice(1)));
    const mission = this.#mission;
    this.#sliders.show(mission);
    this.#runner?.free();
    this.#runner = new Runner(mission, this.#sliders.settings);
    this.#isLaunching = false;
    this.#lastTry = "";
    this.#goes = this.#progress.goes(mission.id);
    this.#isWon = false;
    this.#hints = 0;
    byId("number").textContent = `Mission ${this.#index + 1} of ${MISSIONS.length}: ${mission.title}`;
    byId("goal").textContent = mission.goal;
    byId("data").replaceChildren(...dataList(mission));
    byId("locked").replaceChildren(...lockedList(mission));
    this.#next.textContent = this.#index + 1 < MISSIONS.length ? "Next mission" : "Back to mission 1";
    this.#page.dataset.mission = mission.id;
    this.#showHints();
    this.#showScene();
    this.#showState();
  }

  /** As the player sees it: the run begins when the sled does. */
  get #state(): RunState {
    return this.#isLaunching ? "running" : this.#runner.state;
  }

  /** The lab, the grey room, or how much of the lab is loaded. */
  #showScene(): void {
    const wantsLab = this.#wantsLab && Scene.hasLab(this.#mission);
    this.#finder = undefined;
    const isWaiting = wantsLab && !this.#scene.isLabReady;
    this.#page.dataset.view = isWaiting ? "loading" : wantsLab ? "lab" : "grey";
    byId("loading").hidden = !isWaiting;
    byId("quality").hidden = !wantsLab || isWaiting;
    byId("note").hidden = !(this.#isLost && Scene.hasLab(this.#mission));
    this.#go.disabled = isWaiting;
    this.#scene.show(this.#mission, this.#runner, wantsLab);
    this.#showScreen();
    this.#resize();
    if (isWaiting && !this.#loading) void this.#loadLab();
  }

  async #loadLab(): Promise<void> {
    const { signal } = (this.#loading = new AbortController());
    const mission = this.#mission;
    try {
      // The programs of the graphics card depend on the level, so it is known before they are made.
      this.#scene.level = this.#choice === "auto" ? "high" : this.#choice;
      await this.#scene.loadLab(signal, ({ got, all, isLast }) => {
        const megabytes = (bytes: number) => (bytes / 1e6).toFixed(1);
        byId("loaded").textContent = isLast ? "Getting the test hall ready …" : `Loading the test hall: ${megabytes(got)} of ${megabytes(all)} MB`;
        Object.assign(byId<HTMLProgressElement>("bar"), { max: all, value: got });
      });
      rehearse(mission);
      if (this.#page.dataset.view === "loading") await this.#measure();
      if (signal.aborted) return;
    } catch (error) {
      if (signal.aborted) return;
      console.warn("The lab could not be loaded.", error);
      this.#wantsLab = false;
      this.#isLost = true;
    } finally {
      this.#loading = undefined;
    }
    // In the meantime the player may have opened another mission.
    if (["loading", "measuring"].includes(this.#page.dataset.view!)) this.#showScene();
    if (!this.#wantsLab) return;
    try {
      await this.#scene.loadProps(new AbortController().signal);
    } catch (error) {
      console.warn("The small things in the lab could not be loaded.", error);
    }
    this.#isDirty = true;
  }

  /** Draws the hall behind the loading bar, and finds out how good the picture can be. */
  async #measure(): Promise<void> {
    this.#page.dataset.view = "measuring";
    this.#scene.show(this.#mission, this.#runner, true);
    this.#resize();
    if (this.#choice !== "auto") {
      this.#scene.level = this.#choice;
      this.#showLevel();
      return;
    }
    this.#scene.level = "high";
    this.#finder = new Finder();
    while (this.#finder) await new Promise(requestAnimationFrame);
  }

  /** One more picture for the search. A run that begins in the meantime ends it. */
  #look(milliseconds: number): void {
    const finder = this.#finder!;
    const answer = finder.add(milliseconds);
    if (answer === "more") return;
    this.#usual = finder.usual;
    this.#scene.level = finder.level;
    if (answer === "found") this.#finder = undefined;
    this.#showLevel();
  }

  /** The player chooses. During a run the new picture waits for its end. */
  #choose(choice: Choice): void {
    this.#choice = choice;
    saveChoice(browserStore(), choice);
    this.#finder = undefined;
    this.#nextLevel = choice === "auto" ? "high" : choice;
    this.#showLevel();
  }

  #showLevel(): void {
    const list = byId<HTMLSelectElement>("level");
    const level = this.#nextLevel ?? this.#scene.level;
    list.value = this.#choice;
    list.options[0]!.text = this.#choice === "auto" && !this.#finder ? `Automatic (${level[0]!.toUpperCase()}${level.slice(1)})` : "Automatic";
    this.#page.dataset.level = this.#scene.level;
    this.#isDirty = true;
  }

  /** Between runs: the new level, if there is one. */
  #changeLevel(level: Level): void {
    this.#nextLevel = undefined;
    this.#scene.level = level;
    if (this.#choice === "auto" && level === "high") this.#finder = new Finder(this.#usual);
    this.#showLevel();
  }

  /** A run is over. If its pictures came late, the next one gets a simpler picture, unless the player wants this one. */
  #judgePace(): void {
    const pace = this.#pace;
    this.#pace = undefined;
    if (this.#choice !== "auto" || !pace?.isLate || this.#scene.level === "low") return;
    console.info(`${pace.late} of ${pace.count} pictures came late. The next run gets a simpler picture.`);
    this.#nextLevel = lower(this.#scene.level);
  }

  #showScreen(): void {
    const mission = this.#mission;
    this.#scene.screenText = { title: mission.title, number: `Test ${this.#index + 1}`, rows: screenRows(mission, this.#sliders.settings, this.#runner) };
  }

  /** The key P: what really collides, and how well the models fit it. */
  #showShapes(): void {
    this.#isDirty = true;
    if (!this.#scene.toggleShapes()) return;
    const { fit, picture } = this.#scene.report();
    const millimetres = (metres: number) => Number((metres * 1000).toFixed(2));
    console.table(fit.map(({ what, model, physics }) => ({ what, "model (m)": Number(model.toFixed(4)), "physics (m)": Number(physics.toFixed(4)), "difference (mm)": millimetres(model - physics) })));
    console.info(JSON.stringify({ fit: fit.map(({ what, model, physics }) => [what, model, physics, millimetres(model - physics)]), picture }));
  }

  #goOrReset(): void {
    if (this.#go.disabled) return;
    if (this.#state === "ready") {
      this.#goes++;
      if (!this.#isWon) this.#progress.went(this.#mission.id, this.#goes);
      // Who presses Go while the best level is looked for plays with the one that is on trial.
      this.#finder = undefined;
      this.#pace = this.#scene.isLab ? new Pace(this.#usual) : undefined;
      this.#showLevel();
      this.#isLaunching = this.#scene.pull();
      if (!this.#isLaunching) this.#runner.start();
      this.#hints = 0;
      this.#showHints();
    } else this.#reset();
    this.#showState();
  }

  #reset(): void {
    const { state } = this.#runner;
    if (state === "passed" || state === "failed") {
      this.#lastTry = `Last try: ${settingsText(this.#sliders.settings, this.#mission.sliders)} → ${outcomeOf(this.#mission, this.#runner).join(", ")}`;
    }
    this.#judgePace();
    this.#isLaunching = false;
    this.#runner.reset();
    this.#scene.reset();
    this.#resize();
  }

  /** After a result, moving a slider is the start of the next try. */
  #sliderMoved(): void {
    if (this.#state !== "ready") {
      this.#reset();
      this.#showState();
    }
    this.#runner.setSettings(this.#sliders.settings);
    this.#showScreen();
    this.#isDirty = true;
  }

  #showHints(): void {
    const { idea, formula } = this.#mission.hint;
    const hint = byId("hint");
    hint.hidden = this.#hints === 0;
    hint.replaceChildren(element("p", "idea", idea));
    if (this.#hints > 1) {
      hint.append(...formula.map((line) => element("p", "formula", line)), element("p", "", "Aim at the middle of the target."));
    }
    this.#ask.textContent = HINTS[this.#hints]!;
    // The panel scrolls in a low window.
    if (this.#hints > 0) hint.scrollIntoView({ block: "nearest" });
    else byId("panel").scrollTop = 0;
  }

  #showState(): void {
    const { miss, hit } = this.#runner;
    const state = this.#state;
    const { id, why } = this.#mission;
    if (state === "passed" && this.#shown.state !== "passed") {
      this.#isWon = true;
      this.#progress.won(id, this.#goes);
    }
    this.#shown = { state, hit: hit?.sentence };
    this.#page.dataset.state = state;
    this.#go.textContent = state === "ready" ? "Go" : "Reset";
    this.#sliders.isLocked = state === "running";
    this.#next.hidden = state !== "passed";
    this.#ask.hidden = state === "passed";

    const best = this.#progress.best(id);
    byId("best").replaceChildren(...(best ? ["· Best ", stars(best.stars)] : []));
    const go = this.#goes + (state === "ready" || state === "failed" ? 1 : 0);
    byId("chance").replaceChildren(...(state === "passed" ? [`Won on Go ${go}`] : [`Go ${go}: a win earns `, stars(starsFor(go))]));

    if (state === "ready") this.#result.replaceChildren(element("span", "", this.#lastTry));
    else if (state === "running") this.#result.replaceChildren();
    else {
      const title = element("strong", "", state === "passed" ? "Mission complete! " : (hit?.sentence ?? miss!.sentence));
      if (state === "passed") title.append(stars(starsFor(this.#goes)));
      this.#result.replaceChildren(title, this.#comparison(), element("span", "", state === "passed" ? why : this.#markText()));
    }
    this.#showScreen();
    this.#isDirty = true;
  }

  /** Target, result and difference, side by side. */
  #comparison(): HTMLElement {
    const mission = this.#mission;
    const [actual, difference] = outcomeOf(mission, this.#runner);
    const list = element("dl");
    list.append(row(titled("Target"), targetText(mission)), row(titled(mission.target.result), actual), row(titled("Difference"), difference));
    return list;
  }

  #markText(): string {
    if (!this.#scene.hasMark) return "";
    return this.#mission.look.marks === "landing" ? "The red cross is where it touched down." : "The red line is where the front stopped.";
  }

  /** Tells the camera which part of the canvas the text and the sliders leave free. */
  #resize(): void {
    const { left, top, width, height } = this.#stage.getBoundingClientRect();
    const panel = byId("panel").getBoundingClientRect();
    this.#scene.resize({ left, top, width, height }, panel.left >= left + width ? panel.bottom : Infinity);
    this.#isDirty = true;
  }

  #frame(time: number): void {
    if (this.#scene.isLab && time - this.#lastFrame < SHORTEST_FRAME) {
      requestAnimationFrame((next) => this.#frame(next));
      return;
    }
    const seconds = (time - this.#lastFrame) / 1000;
    this.#lastFrame = time;
    if (this.#nextLevel && this.#state === "ready") this.#changeLevel(this.#nextLevel);
    if (this.#finder) this.#look(1000 * seconds);
    // The first picture of a run also has the time before it.
    if (this.#state === "running" && this.#shown.state === "running") this.#pace?.add(1000 * seconds);
    const played = this.#runner.advance(seconds);
    const { hit } = this.#runner;
    if (this.#state !== this.#shown.state || hit?.sentence !== this.#shown.hit) this.#showState();
    // With nothing to show, the graphics card gets a rest.
    const isNeeded = this.#finder ? !this.#finder.isEmpty : played > 0 || this.#isDirty || this.#scene.isBusy;
    if (isNeeded) {
      this.#isDirty = false;
      this.#scene.draw(seconds);
    }
    if (this.#isLaunching && !this.#scene.isPulling) {
      this.#isLaunching = false;
      this.#runner.start();
    }
    requestAnimationFrame((next) => this.#frame(next));
  }
}

/** Three stars, of which some are filled. Read out as a number. */
function stars(count: number): HTMLElement {
  const text = element("span", "stars", "★".repeat(count) + "☆".repeat(3 - count));
  text.setAttribute("role", "img");
  text.setAttribute("aria-label", `${count} of 3 stars`);
  return text;
}
