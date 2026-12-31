import * as THREE from "three";
import { CAR, carIds } from "../sim/car.ts";
import type { GameMission, Paint, Target } from "../sim/mission.ts";
import type { Recording, Runner } from "../sim/runner.ts";
import { stepsIn } from "../sim/step.ts";
import type { MissionObject, Vec3 } from "../sim/world.ts";
import { HALL_CAMERAS, standInHall, type HallCamera } from "./cameras.ts";
import { carBody, carWheel } from "./car.ts";
import { COLORS } from "./colors.ts";
import { DebugShapes } from "./debug.ts";
import { frame, type Area, type Box } from "./framing.ts";
import { LAB_FILM } from "./lab/film.ts";
import { Lab, type Measured, type Progress } from "./lab/lab.ts";
import type { ScreenText } from "./lab/screen.ts";
import type { Level } from "../quality.ts";
import { targetRange } from "../sim/target.ts";
import { PathLine } from "./path.ts";
import { RulerLine, declutter } from "./ruler.ts";

type Solid = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

/** After the result the path goes on for that many seconds, for example until the ball hits the wall. */
const PATH_AFTER_RESULT = 0.5;
const FLASH_SECONDS = 1.2;
/** The lens of the missions that are not in the hall yet. */
const FOV = 28;
/**
 * Every pixel of the lab costs a lot. On a laptop with two graphics cards, Chrome takes the weak one, and that one
 * can draw 1920 x 1080 of them 60 times per second. A larger window shows the same picture enlarged.
 */
const MOST_PIXELS: Readonly<Record<Level, number>> = { low: 1920 * 1080, medium: 1920 * 1080, high: 2560 * 1440 };
/** Before the run the sled pulls the car back, and then pushes it up to its launch point. Metres and seconds. */
const PULL = { distance: 0.9, back: 0.28 } as const;

/** Everything that is drawn. It only looks at the runner, and never changes anything in it. */
export class Scene {
  readonly #renderer: THREE.WebGLRenderer;
  readonly #canvas: HTMLCanvasElement;
  readonly #camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 2000);
  readonly #calm = matchMedia("(prefers-reduced-motion: reduce)");
  #stage: Stage | undefined;
  #free: Area = { left: 0, top: 0, width: 1, height: 1 };
  #below = Infinity;
  #lab: Lab | undefined;
  #screenText: ScreenText | undefined;
  #level: Level = "low";

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    // A laptop with two graphics cards should take the fast one.
    this.#renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.#renderer.shadowMap.enabled = true;
    // One picture can take several drawings, see `#render`.
    this.#renderer.info.autoReset = false;
  }

  /** Builds the objects of a mission in place of the last one. In the lab only if it is loaded. */
  show(mission: GameMission, runner: Runner, inLab: boolean): void {
    this.#stage?.dispose();
    const lab = inLab ? this.#lab : undefined;
    this.#stage = new Stage(mission, runner, lab);
    // The light in the lab is as strong as in reality. The film of a camera makes a picture of it.
    this.#renderer.toneMapping = lab ? LAB_FILM : THREE.NoToneMapping;
    if (lab && this.#screenText) lab.screen.show(this.#screenText);
    this.#aim();
    if (lab) this.#stage.drawPathOnce(() => this.#render());
  }

  /** Whether a mission has a lab at all. */
  static hasLab({ id }: GameMission): boolean {
    return id === "on-the-line";
  }

  /** Is the lab in the picture now? */
  get isLab(): boolean {
    return this.#stage?.isLab ?? false;
  }

  get isLabReady(): boolean {
    return this.#lab !== undefined;
  }

  /** Without a graphics card the lab would be a slide show. */
  get isSlow(): boolean {
    const gl = this.#renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return /swiftshader|llvmpipe|software|basic render/i.test(`${gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}`);
  }

  /** Fetches the lab and gets it ready behind the scenes. After that `show` can use it. */
  async loadLab(signal: AbortSignal, onProgress: (progress: Progress) => void): Promise<void> {
    if (this.#lab) return;
    const lab = await Lab.load(this.#renderer, signal, onProgress);
    lab.level = this.#level;
    await this.#prepare((camera, scene) => {
      scene.add(lab.group);
      return lab.prepare(lab.group, camera, scene);
    }, lab);
    signal.throwIfAborted();
    this.#lab = lab;
  }

  /** The small things in the lab. They come in when nothing moves, see `draw`. */
  async loadProps(signal: AbortSignal): Promise<void> {
    const lab = this.#lab;
    if (lab) await this.#prepare((camera, scene) => lab.loadProps(camera, scene, signal), lab);
  }

  /** How much the picture of the lab may cost. Changes it at once, so never during a run. */
  get level(): Level {
    return this.#level;
  }

  set level(level: Level) {
    this.#level = level;
    if (this.#lab) this.#lab.level = level;
    this.#fit();
  }

  /** The words on the big screen of the lab. */
  set screenText(text: ScreenText) {
    this.#screenText = text;
    if (this.#stage?.isLab) this.#lab?.screen.show(text);
  }

  /** The programs of the graphics card depend on the light, so they are made in a scene like the real one. */
  async #prepare(work: (camera: THREE.Camera, scene: THREE.Scene) => Promise<void>, lab: Lab): Promise<void> {
    const scene = new THREE.Scene();
    scene.environment = lab.surroundings;
    const { toneMapping } = this.#renderer;
    this.#renderer.toneMapping = LAB_FILM;
    const done = work(this.#camera, scene);
    this.#renderer.toneMapping = toneMapping;
    await done;
  }

  /**
   * Call when the window or the text changes size. `free` is what the text leaves of the canvas. If the
   * controls are beside it, `below` is where they end.
   */
  resize(free: Area, below: number): void {
    this.#free = free;
    this.#below = below;
    this.#fit();
  }

  #fit(): void {
    const { clientWidth, clientHeight } = this.#canvas;
    const most = this.isLab ? Math.sqrt(MOST_PIXELS[this.#level] / Math.max(1, clientWidth * clientHeight)) : Infinity;
    this.#renderer.setPixelRatio(Math.min(devicePixelRatio, 2, most));
    this.#renderer.setSize(clientWidth, clientHeight, false);
    this.#aim();
  }

  /** The run has gone back to its start. Its path stays, as a faint line. */
  reset(): void {
    this.#stage?.reset();
    this.#aim();
  }

  /**
   * The start of a run in the lab: the sled takes the car back and pushes it up to the launch point. Only the
   * picture moves, the physics waits. Returns whether there is such a start.
   */
  pull(): boolean {
    return !this.#calm.matches && (this.#stage?.pull() ?? false);
  }

  /** Shows what collides, on top of the models, or hides it. */
  toggleShapes(): boolean {
    return this.#stage?.toggleShapes() ?? false;
  }

  /** How well the models fit the physics, and what one picture costs. */
  report(): { readonly fit: Measured[]; readonly picture: Readonly<Record<string, number | string>> } {
    const { render, memory } = this.#renderer.info;
    const gl = this.#renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      fit: this.#stage?.measure() ?? [],
      picture: {
        level: this.#level, milliseconds: this.#cost(gl),
        triangles: render.triangles, drawCalls: render.calls, textures: memory.textures,
        textureMegabytes: Math.round(this.#stage ? bytesOfTextures(this.#stage.scene) / 1e5 : 0) / 10,
        pixels: `${this.#canvas.width} x ${this.#canvas.height}`, card: `${gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}`,
      },
    };
  }

  /** What one picture costs the graphics card and the processor together, without waiting for the screen. */
  #cost(gl: WebGLRenderingContext | WebGL2RenderingContext): number {
    const pixel = new Uint8Array(4);
    const draw = (count: number) => {
      for (let i = 0; i < count; i++) this.draw(0);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // this waits until everything is drawn
    };
    draw(20);
    const start = performance.now();
    draw(60);
    return Math.round((performance.now() - start) / 0.6) / 100;
  }

  /** Draws the world as it is now. `seconds` is the time since the last frame. */
  draw(seconds: number): void {
    if (!this.#stage) return;
    if (this.#stage.isLab && this.#stage.isResting && this.#lab!.hasNews) this.#bringIn(this.#lab!);
    if (this.#stage.update(seconds, this.#calm.matches)) this.#aim();
    this.#render();
  }

  #render(): void {
    this.#renderer.info.reset();
    if (this.isLab) this.#lab!.drawMirror(this.#camera);
    this.#renderer.render(this.#stage!.scene, this.#camera);
  }

  /** Whether the picture has a mark at the place that was judged. */
  get hasMark(): boolean {
    return this.#stage?.markedPlace !== undefined;
  }

  /** Is there still something moving that is not part of the run? */
  get isBusy(): boolean {
    return (this.#stage?.isFlashing ?? false) || this.isPulling || (this.#stage?.isLab === true && this.#stage.isResting && this.#lab!.hasNews);
  }

  /** Is the sled still pushing? */
  get isPulling(): boolean {
    return this.#stage?.isPulling ?? false;
  }

  /** The last picture without the props lies on top of the first one with them, and fades out. */
  #bringIn(lab: Lab): void {
    this.#render();
    if (!this.#calm.matches) {
      const last = document.createElement("canvas");
      [last.width, last.height, last.className] = [this.#canvas.width, this.#canvas.height, "last-picture"];
      last.getContext("2d")!.drawImage(this.#canvas, 0, 0);
      last.addEventListener("animationend", () => last.remove());
      this.#canvas.after(last);
    }
    lab.addProps();
  }

  #aim(): void {
    if (!this.#stage) return;
    const { width, height } = this.#free;
    if (!(width > 0 && height > 0)) return;
    const { clientWidth, clientHeight } = this.#canvas;
    const canvas = { width: clientWidth, height: clientHeight };
    const { hall } = this.#stage;
    if (hall) standInHall(this.#camera, hall, this.#stage.furthest, this.#free, this.#below, canvas);
    else this.#aimAtBox(this.#stage.box, canvas);
    this.#camera.updateMatrixWorld();
    this.#stage.resizeRulers(this.#camera, clientWidth, clientHeight);
  }

  #aimAtBox(box: Box, canvas: { width: number; height: number }): void {
    const { width, height } = this.#free;
    // From the side heights and distances are easiest to judge. On a phone that would make a long
    // yard tiny, so there it is seen more along its length.
    const { x, y } = box;
    const fits = Math.min(1, width / height / ((x[1] - x[0]) / (y[1] - y[0] + 4)));
    const turn = THREE.MathUtils.degToRad(-10 - 65 * (1 - fits) ** 2);
    const tilt = THREE.MathUtils.degToRad(12 + 16 * (1 - fits) ** 2);
    this.#camera.position.set(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt));
    this.#camera.lookAt(0, 0, 0);
    this.#camera.fov = FOV;
    frame(this.#camera, box, this.#free, canvas);
  }
}

/** The picture of one mission. */
class Stage {
  readonly scene = new THREE.Scene();
  /** Set if the mission is seen from inside the hall. */
  readonly hall: HallCamera | undefined;
  /** Set if it is drawn with the models of the lab, and not in grey. */
  readonly #lab: Lab | undefined;
  readonly #runner: Runner;
  readonly #solids = new Map<string, Solid>();
  readonly #rulers: readonly RulerLine[];
  readonly #target: Target;
  readonly #ends: readonly [number, number];
  /** In the order of the recording. */
  readonly #moving: { readonly object: THREE.Object3D; readonly offset: number }[] = [];
  readonly #goal: THREE.MeshStandardMaterial;
  /** Its colours before the result and after a win. */
  readonly #goalLook: { readonly color: THREE.Color; readonly glow: number; readonly passed: THREE.Color };
  readonly #followed: { readonly offset: number; readonly at: THREE.Vector3 };
  readonly #view: Box;
  readonly #now: PathLine;
  readonly #last: PathLine;
  /** The step after which the path of this run ends. */
  #pathEnd = Infinity;
  #drawnSteps = 0;
  #flash: { readonly material: THREE.MeshStandardMaterial; age: number } | undefined;
  #state = "ready";
  #hit: string | undefined;
  /** The mark at the place that was judged. It stays for the next try, like the path. */
  readonly #mark: Solid | undefined;
  /** How high and how far the object got, if that is outside the usual view. */
  #furthest: Vec3 | undefined;
  /** Seconds since the sled began to pull. */
  #pull: number | undefined;
  /** Of the car at its start, in m/s. */
  #speed = 0;
  #shapes: DebugShapes | undefined;

  constructor(mission: GameMission, runner: Runner, lab?: Lab) {
    this.#runner = runner;
    this.#lab = lab;
    this.#target = mission.target;
    this.hall = HALL_CAMERAS[mission.id];
    const { from, to } = targetRange(mission);
    this.#ends = [from, to];
    const { look } = mission;
    const { scene } = this;
    scene.background = new THREE.Color(COLORS.sky);
    this.#view = { ...look.view, z: [-2, Math.max(2, ...look.rulers.map(({ at }) => at[1]))] };

    for (const object of mission.objects) this.#add(object, look.seeThrough?.includes(object.id) ?? false);
    for (const [id, edge] of Object.entries(look.stripes ?? {})) this.#addStripe(mission.objects.find((one) => one.id === id)!, edge);

    if (lab) {
      // The paint has its own yellow. This colour makes a green of it.
      this.#goal = lab.goal;
      this.#goalLook = { color: new THREE.Color(0xffffff), glow: 0, passed: new THREE.Color(0.05, 1, 2) };
    } else {
      this.#goal = new THREE.MeshStandardMaterial({ color: COLORS.goal, emissive: COLORS.goal, emissiveIntensity: 0.35, transparent: true, depthWrite: false });
      this.#goalLook = { color: new THREE.Color(COLORS.goal), glow: 0.35, passed: new THREE.Color(COLORS.passed) };
      for (const paint of look.paint) scene.add(paintMesh(paint, this.#goal));
    }

    if (look.marks) scene.add((this.#mark = look.marks === "landing" ? cross() : stopLine(lab)));

    const size = look.view.x[1] - look.view.x[0];
    // In the lab the numbers are painted on the floor.
    this.#rulers = lab ? [] : look.rulers.map((ruler) => new RulerLine(ruler, size));
    for (const { group } of this.#rulers) scene.add(group);

    this.#now = new PathLine(this.#pathColor, 3, 0.9, size / 250);
    this.#last = new PathLine(this.#pathColor, 2.5, 0.35, size / 250);
    scene.add(this.#last.line, this.#now.line);
    this.#followed = this.#findFollowed(mission);

    if (lab) {
      scene.background = new THREE.Color(0x05070a);
      scene.environment = lab.surroundings;
      scene.add(lab.group);
      this.#restGoal();
    } else {
      this.#addGround(mission);
      this.#addLight();
    }
    this.#place(runner.recording, 0, 0);
    this.#addToPath(runner.recording, 0);
  }

  get isFlashing(): boolean {
    return this.#flash !== undefined;
  }

  get isLab(): boolean {
    return this.#lab !== undefined;
  }

  get isPulling(): boolean {
    return this.#pull !== undefined;
  }

  /** Nothing is on its way, so something in the picture may change. */
  get isResting(): boolean {
    return !this.isPulling && this.#runner.state !== "running";
  }

  get #pathColor(): number {
    return this.#lab ? COLORS.pathInLab : COLORS.path;
  }

  /**
   * The graphics card builds the program of the path line when it draws one for the first time. In the lab that
   * would stop the picture just when the sled lets go. So this draws one, and the next picture has none.
   */
  drawPathOnce(draw: () => void): void {
    this.#last.add(0, 1, 0);
    this.#last.add(1, 1, 0);
    draw();
    this.#last.clear();
  }

  /** See `Scene.pull`. */
  pull(): boolean {
    if (!this.#lab) return false;
    this.#pull = 0;
    return true;
  }

  toggleShapes(): boolean {
    if (this.#shapes) {
      this.#shapes.dispose();
      this.#shapes = undefined;
      return false;
    }
    this.#shapes = new DebugShapes(this.#ends, this.#target.axis);
    this.#shapes.update(this.#runner.world);
    this.scene.add(this.#shapes.group);
    return true;
  }

  measure(): Measured[] {
    const [x, y, z] = this.#runner.recording.at(0) as unknown as Vec3;
    return this.#lab?.measure({ x, y, z }, this.#ends) ?? [];
  }

  /** What has to be in the picture: the view of the mission, and the object if it flies out of it. */
  get box(): Box {
    const { x, y, z } = this.#view;
    if (!this.#furthest) return this.#view;
    const [px, py] = this.#furthest;
    return { x: [Math.min(x[0], px), Math.max(x[1], px)], y: [y[0], Math.max(y[1], py)], z };
  }

  get furthest(): Vec3 | undefined {
    return this.#furthest;
  }

  resizeRulers(camera: THREE.PerspectiveCamera, width: number, height: number): void {
    for (const ruler of this.#rulers) ruler.resize(2 / (height * camera.projectionMatrix.elements[5]!));
    // The ends of the target matter most, so they keep their numbers.
    const isEnd = ({ userData }: THREE.Sprite) => userData.value === this.#ends[0] || userData.value === this.#ends[1];
    const labels = this.#rulers.flatMap((ruler) => ruler.labels);
    declutter([...labels.filter(isEnd), ...labels.filter((label) => !isEnd(label))], camera, width, height);
  }

  /** Returns whether the camera has to move. */
  update(seconds: number, calm: boolean): boolean {
    const { state, hit, recording, fraction } = this.#runner;
    if (state !== this.#state) {
      this.#state = state;
      if (state === "passed" || state === "failed") {
        this.#pathEnd = recording.steps + stepsIn(PATH_AFTER_RESULT);
        this.#setMark(state === "passed");
      }
      if (state === "passed") {
        this.#goal.color.copy(this.#goalLook.passed);
        this.#now.color = COLORS.passed;
        this.#startFlash(this.#goal, COLORS.passed);
      }
    }
    if (hit && hit.touching !== this.#hit) {
      this.#hit = hit.touching;
      const { material } = this.#solids.get(hit.touching)!;
      material.color.set(COLORS.danger);
      this.#startFlash(material, COLORS.danger);
    }
    this.#updateFlash(seconds, calm);

    // One step behind the physics, so there is always a next step to move towards.
    this.#place(recording, Math.max(0, recording.steps - 1), fraction);
    this.#pushCar(seconds);
    this.#shapes?.update(this.#runner.world);
    const end = Math.min(recording.steps, this.#pathEnd);
    while (this.#drawnSteps < end) this.#addToPath(recording, ++this.#drawnSteps);
    return this.#widen(recording);
  }

  reset(): void {
    // Without a result there is nothing to compare with, so the older path stays.
    if (this.#state === "passed" || this.#state === "failed") {
      this.#last.copy(this.#now);
    }
    this.#now.clear();
    this.#now.color = this.#pathColor;
    this.#restGoal();
    this.#pull = undefined;
    if (this.#hit) {
      const { material } = this.#solids.get(this.#hit)!;
      material.color.set(COLORS.object);
      material.emissive.set(0);
    }
    this.#hit = undefined;
    this.#flash = undefined;
    this.#furthest = undefined;
    this.#pathEnd = Infinity;
    this.#drawnSteps = 0;
    this.#state = "ready";
    this.#place(this.#runner.recording, 0, 0);
    this.#pushCar(0);
    this.#addToPath(this.#runner.recording, 0);
    this.#shapes?.update(this.#runner.world);
  }

  dispose(): void {
    // The lab stays for the next time. Only what belongs to this mission goes.
    if (this.#lab) {
      this.#restGoal();
      this.scene.remove(this.#lab.group);
    }
    this.#shapes?.dispose();
    for (const ruler of this.#rulers) ruler.dispose();
    this.#now.dispose();
    this.#last.dispose();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        for (const material of [object.material].flat()) material.dispose();
      }
      if (object instanceof THREE.DirectionalLight) object.dispose();
    });
  }

  #restGoal(): void {
    const { color, glow } = this.#goalLook;
    this.#goal.color.copy(color);
    this.#goal.emissive.copy(color);
    this.#goal.emissiveIntensity = glow;
  }

  /** Moves the car and the sled together, until the car is back at its start with the speed of the mission. */
  #pushCar(seconds: number): void {
    if (!this.#lab) return;
    const { car, sled } = this.#lab;
    let back = 0;
    if (this.#pull !== undefined) {
      this.#pull += seconds;
      // Steady acceleration from standing still, up to the speed that the physics starts with.
      const push = (2 * PULL.distance) / this.#speed;
      const left = 1 - (this.#pull - PULL.back) / push;
      if (this.#pull < PULL.back) back = PULL.distance * THREE.MathUtils.smootherstep(this.#pull, 0, PULL.back);
      else if (left > 0) back = PULL.distance * (1 - (1 - left) ** 2);
      else this.#pull = undefined;
    }
    for (const part of car) part.position.x -= back;
    sled.position.x = SLED - back;
    this.#lab.placeShadow(car[0]!.position);
  }

  #startFlash(material: THREE.MeshStandardMaterial, color: number): void {
    material.emissive.set(color);
    this.#flash = { material, age: 0 };
  }

  /** Three quick pulses that end in a steady glow, or only the glow. */
  #updateFlash(seconds: number, calm: boolean): void {
    if (!this.#flash) return;
    this.#flash.age += seconds;
    const done = calm || this.#flash.age >= FLASH_SECONDS;
    const pulse = 0.5 + 0.5 * Math.cos((this.#flash.age / FLASH_SECONDS) * 6 * Math.PI);
    this.#flash.material.emissiveIntensity = done ? 0.45 : 0.2 + 1.2 * pulse;
    if (done) this.#flash = undefined;
  }

  #place(recording: Recording, step: number, fraction: number): void {
    const from = recording.at(step);
    const to = recording.at(Math.min(step + 1, recording.steps));
    for (const { object, offset } of this.#moving) {
      object.position.fromArray(from, offset).lerp(POINT.fromArray(to, offset), fraction);
      object.quaternion.fromArray(from, offset + 3).slerp(TURN.fromArray(to, offset + 3), fraction);
    }
  }

  /** The place that was judged, unless the object never landed or never stopped. */
  get markedPlace(): Vec3 | undefined {
    return this.#mark && this.#runner.judgedAt(this.#target.check);
  }

  #setMark(passed: boolean): void {
    if (!this.#mark) return;
    const place = this.markedPlace;
    this.#mark.visible = place !== undefined;
    if (!place) return;
    // The front that stopped is above the ground, but its mark belongs on it.
    // Just above the paint of the zone. In the grey view that paint is 18 mm thick.
    this.#mark.position.set(place[0], this.#target.check === "restsInZone" ? (this.#lab ? 0.0016 : 0.02) : place[1] + 0.03, 0);
    this.#mark.material.color.set(passed ? COLORS.dark : COLORS.danger);
  }

  /** Where the followed point was after a step. */
  #pointAt(recording: Recording, step: number): THREE.Vector3 {
    const numbers = recording.at(step);
    const { offset, at } = this.#followed;
    TURN.fromArray(numbers, offset + 3);
    const point = POINT.copy(at).applyQuaternion(TURN).add(OTHER.fromArray(numbers, offset));
    point[this.#target.axis] += this.#target.shift ?? 0; // so that it can be read off the ruler
    return point;
  }

  #addToPath(recording: Recording, step: number): void {
    const { x, y, z } = this.#pointAt(recording, step);
    this.#now.add(x, y, z);
  }

  /** The camera goes back if the object leaves the view before there is a result. */
  #widen(recording: Recording): boolean {
    if (this.#state !== "running") return false;
    const [px, py] = recording.at(recording.steps).subarray(this.#followed.offset) as unknown as Vec3;
    if (this.hall) {
      if (px + CAR.bodySize[0] / 2 <= this.hall.follow) return false;
      this.#furthest = [px, 0, 0];
      return true;
    }
    const { x, y } = this.box;
    const margin = Math.min(1, 0.04 * (this.#view.x[1] - this.#view.x[0]));
    const isOutside = px - margin < x[0] || px + margin > x[1] || py + margin > y[1];
    if (!isOutside) return false;
    this.#furthest = [px < x[0] + margin ? px - margin : Math.max(px + margin, this.#furthest?.[0] ?? -Infinity), Math.max(py + margin, y[1]), 0];
    return true;
  }

  /** The path belongs to the point that is judged: the middle of the object, or the front of the car. */
  #findFollowed({ pass }: GameMission): { offset: number; at: THREE.Vector3 } {
    const checks = [pass].flat();
    const check = checks.find((one) => "object" in one);
    const id = check && "object" in check ? check.object : this.#runner.recording.ids[0]!;
    const at = check && "at" in check ? (check.at ?? [0, 0, 0]) : [0, 0, 0];
    return { offset: 7 * this.#runner.recording.ids.indexOf(id), at: new THREE.Vector3(...at) };
  }

  #add(object: MissionObject, seeThrough: boolean): void {
    const { ids } = this.#runner.recording;
    const add = (shape: THREE.Object3D, id: string) => {
      shape.position.set(...object.position);
      shape.quaternion.set(...(object.rotation ?? [0, 0, 0, 1])).normalize();
      shape.traverse((part) => {
        part.castShadow = !seeThrough;
        part.receiveShadow = true;
      });
      this.scene.add(shape);
      const index = ids.indexOf(id);
      if (index >= 0) this.#moving.push({ object: shape, offset: 7 * index });
    };
    if (object.type === "car" && this.#lab) {
      this.#speed = object.launchSpeed ?? 0;
      carIds(object.id).forEach((id, i) => this.#moving.push({ object: this.#lab!.car[i]!, offset: 7 * ids.indexOf(id) }));
      return;
    }
    if (object.type === "car") {
      carIds(object.id).forEach((id, i) => add(i === 0 ? carBody() : carWheel(), id));
      return;
    }
    if (object.id === "floor") return; // see `#addGround`
    const color = object.mass !== undefined && !seeThrough ? COLORS.hero : COLORS.object;
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.85, transparent: seeThrough, depthWrite: !seeThrough, opacity: seeThrough ? 0.3 : 1 });
    const mesh: Solid = new THREE.Mesh(geometryOf(object), material);
    this.#solids.set(object.id, mesh);
    add(mesh, object.id);
  }

  /** Stands out by 4 mm, so it is on the surface and not in it. */
  #addStripe(object: MissionObject, edge: "top" | "bottom"): void {
    if (object.type !== "box") throw new Error(`"${object.id}" is no box, so it cannot have a stripe`);
    const [width, height, depth] = object.size;
    const thickness = 0.09;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.008, thickness, depth + 0.008),
      new THREE.MeshStandardMaterial({ color: COLORS.danger, roughness: 0.8 }),
    );
    mesh.position.set(...object.position);
    mesh.position.y += (edge === "top" ? 1 : -1) * (height / 2 + 0.004 - thickness / 2);
    this.scene.add(mesh);
  }

  /** The top of the floor, but up to the horizon. */
  #addGround({ objects }: GameMission): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: COLORS.ground, roughness: 0.85 }),
    );
    const floor = objects.find(({ id }) => id === "floor");
    ground.position.y = floor?.type === "box" ? floor.position[1] + floor.size[1] / 2 : 0;
    ground.receiveShadow = true;
    this.scene.add(ground);
    const width = this.#view.x[1] - this.#view.x[0];
    this.scene.fog = new THREE.Fog(COLORS.sky, width * 3 + 40, width * 8 + 200);
  }

  #addLight(): void {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9da0, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    const { x, y } = this.#view;
    const middle = (x[0] + x[1]) / 2;
    const half = (x[1] - x[0]) / 2 + 3;
    sun.target.position.set(middle, 0, 0);
    sun.position.set(middle - half * 0.25, half + y[1], half * 0.45);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: Math.min(half, 14), bottom: -Math.min(half, 14), near: 0.1, far: 3 * half + y[1] });
    this.scene.add(sun, sun.target);
  }
}

/** Where the front of the sled stands: at the rear of a car whose front is at 0. */
const SLED = -CAR.bodySize[0];

/** Memory on the graphics card for all pictures of a scene, with their smaller copies. */
function bytesOfTextures(scene: THREE.Scene): number {
  const textures = new Set<THREE.Texture>();
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of [object.material].flat()) {
      for (const value of [...Object.values(material), ...Object.values(material.userData.textures ?? {})]) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  const sources = new Map([...textures].map((texture) => [texture.source, texture]));
  let bytes = 0;
  for (const texture of sources.values()) {
    const levels = (texture.mipmaps ?? []) as { data?: ArrayBufferView }[];
    const image = texture.image as { width?: number; height?: number; data?: ArrayBufferView } | null;
    if (levels.length > 0) bytes += levels.reduce((sum, { data }) => sum + (data?.byteLength ?? 0), 0);
    else if (image?.data) bytes += image.data.byteLength;
    else bytes += ((image?.width ?? 0) * (image?.height ?? 0) * 4 * 4) / 3;
  }
  return bytes;
}

const [POINT, OTHER, TURN] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];

function geometryOf(object: Exclude<MissionObject, { type: "car" }>): THREE.BufferGeometry {
  switch (object.type) {
    case "box":
      return new THREE.BoxGeometry(...object.size);
    case "ball":
      return new THREE.SphereGeometry(object.radius, 40, 24);
    case "cylinder":
      return new THREE.CylinderGeometry(object.radius, object.radius, object.height, 40);
    case "track": {
      // Filled down to its lowest point, so that a ramp looks solid.
      const bottom = Math.min(...object.profile.map(([, y]) => y)) - 0.02;
      const shape = new THREE.Shape(object.profile.map(([x, y]) => new THREE.Vector2(x, y)));
      shape.lineTo(object.profile.at(-1)![0], bottom);
      shape.lineTo(object.profile[0]![0], bottom);
      return new THREE.ExtrudeGeometry(shape, { depth: object.width, bevelEnabled: false }).translate(0, 0, -object.width / 2);
    }
  }
}

/** A thin line of paint across the lane, up to the numbers, so it shows on both sides of the car. */
function stopLine(lab: Lab | undefined): Solid {
  const [far, near] = [-2.5, 3.4];
  const geometry = new THREE.PlaneGeometry(0.05, near - far).rotateX(-Math.PI / 2).translate(0, 0, (near + far) / 2);
  const material = lab?.paint(COLORS.danger) ?? new THREE.MeshStandardMaterial({ color: COLORS.danger });
  const mesh: Solid = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 5; // after the paint of the zone and before the shadow of the car, see `Lab`
  mesh.visible = false;
  return mesh;
}

/** Lies flat, 2.4 m across. */
function cross(): Solid {
  const shape = new THREE.Shape();
  const [long, thick] = [1.2, 0.18];
  const corners = [[thick, thick], [thick, long], [-thick, long], [-thick, thick], [-long, thick], [-long, -thick], [-thick, -thick], [-thick, -long], [thick, -long], [thick, -thick], [long, -thick], [long, thick]];
  corners.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x!, y!) : shape.lineTo(x!, y!)));
  const geometry = new THREE.ShapeGeometry(shape).rotateZ(Math.PI / 4).rotateX(-Math.PI / 2);
  const mesh: Solid = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: COLORS.danger }));
  mesh.visible = false;
  return mesh;
}

function paintMesh({ as, x, y, z }: Paint, goal: THREE.MeshStandardMaterial): THREE.Mesh {
  const isFlat = typeof y === "number";
  const [bottom, top] = isFlat ? [y, y + (as === "goal" ? 0.012 : 0.018)] : y;
  const geometry = new THREE.BoxGeometry(x[1] - x[0], top - bottom, z[1] - z[0]);
  geometry.translate((x[0] + x[1]) / 2, (bottom + top) / 2, (z[0] + z[1]) / 2);
  let material = goal;
  if (as !== "goal") material = new THREE.MeshStandardMaterial({ color: as === "line" ? 0xffffff : COLORS.dark });
  goal.opacity = Math.min(goal.opacity, isFlat ? 1 : 0.5);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = isFlat;
  return mesh;
}
