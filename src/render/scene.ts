import * as THREE from "three";
import { carIds } from "../sim/car.ts";
import type { GameMission, Paint, Target } from "../sim/mission.ts";
import type { Recording, Runner } from "../sim/runner.ts";
import { stepsIn } from "../sim/step.ts";
import type { MissionObject, Vec3 } from "../sim/world.ts";
import { HALL_CAMERAS, standInHall, type HallCamera } from "./cameras.ts";
import { carBody, carWheel } from "./car.ts";
import { COLORS } from "./colors.ts";
import { frame, type Area, type Box } from "./framing.ts";
import { targetRange } from "../sim/target.ts";
import { PathLine } from "./path.ts";
import { RulerLine, declutter } from "./ruler.ts";

type Solid = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

/** After the result the path goes on for that many seconds, for example until the ball hits the wall. */
const PATH_AFTER_RESULT = 0.5;
const FLASH_SECONDS = 1.2;
/** The lens of the missions that are not in the hall yet. */
const FOV = 28;

/** Everything that is drawn. It only looks at the runner, and never changes anything in it. */
export class Scene {
  readonly #renderer: THREE.WebGLRenderer;
  readonly #canvas: HTMLCanvasElement;
  readonly #camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 2000);
  readonly #calm = matchMedia("(prefers-reduced-motion: reduce)");
  #stage: Stage | undefined;
  #free: Area = { left: 0, top: 0, width: 1, height: 1 };
  #below = Infinity;

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    this.#renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.#renderer.shadowMap.enabled = true;
  }

  /** Builds the objects of a mission in place of the last one. */
  show(mission: GameMission, runner: Runner): void {
    this.#stage?.dispose();
    this.#stage = new Stage(mission, runner);
    this.#aim();
  }

  /**
   * Call when the window or the text changes size. `free` is what the text leaves of the canvas. If the
   * controls are beside it, `below` is where they end.
   */
  resize(free: Area, below: number): void {
    this.#free = free;
    this.#below = below;
    const { clientWidth, clientHeight } = this.#canvas;
    this.#renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.#renderer.setSize(clientWidth, clientHeight, false);
    this.#aim();
  }

  /** The run has gone back to its start. Its path stays, as a faint line. */
  reset(): void {
    this.#stage?.reset();
    this.#aim();
  }

  /** Draws the world as it is now. `seconds` is the time since the last frame. */
  draw(seconds: number): void {
    if (!this.#stage) return;
    if (this.#stage.update(seconds, this.#calm.matches)) this.#aim();
    this.#renderer.render(this.#stage.scene, this.#camera);
  }

  /** Whether the picture has a mark at the place that was judged. */
  get hasMark(): boolean {
    return this.#stage?.markedPlace !== undefined;
  }

  /** Is there still something moving that is not part of the run? */
  get isBusy(): boolean {
    return this.#stage?.isFlashing ?? false;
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
  readonly #runner: Runner;
  readonly #solids = new Map<string, Solid>();
  readonly #rulers: readonly RulerLine[];
  readonly #target: Target;
  readonly #ends: readonly [number, number];
  /** In the order of the recording. */
  readonly #moving: { readonly object: THREE.Object3D; readonly offset: number }[] = [];
  readonly #goal: THREE.MeshStandardMaterial;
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

  constructor(mission: GameMission, runner: Runner) {
    this.#runner = runner;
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

    this.#goal = new THREE.MeshStandardMaterial({ color: COLORS.goal, emissive: COLORS.goal, emissiveIntensity: 0.35, transparent: true, depthWrite: false });
    for (const paint of look.paint) scene.add(paintMesh(paint, this.#goal));

    if (look.marks) scene.add((this.#mark = look.marks === "landing" ? cross() : stopLine()));

    const size = look.view.x[1] - look.view.x[0];
    this.#rulers = look.rulers.map((ruler) => new RulerLine(ruler, size));
    scene.add(...this.#rulers.map(({ group }) => group));

    this.#now = new PathLine(COLORS.path, 3, 0.9, size / 250);
    this.#last = new PathLine(COLORS.path, 2.5, 0.35, size / 250);
    scene.add(this.#last.line, this.#now.line);
    this.#followed = this.#findFollowed(mission);

    this.#addGround(mission);
    this.#addLight();
    this.#place(runner.recording, 0, 0);
    this.#addToPath(runner.recording, 0);
  }

  get isFlashing(): boolean {
    return this.#flash !== undefined;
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
        this.#goal.color.set(COLORS.passed);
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
    this.#now.color = COLORS.path;
    this.#goal.color.set(COLORS.goal);
    this.#goal.emissive.set(COLORS.goal);
    this.#goal.emissiveIntensity = 0.35;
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
    this.#addToPath(this.#runner.recording, 0);
  }

  dispose(): void {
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
    this.#mark.position.set(place[0], (this.#target.check === "restsInZone" ? 0 : place[1]) + 0.03, 0);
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

/** Across the ground, a bit wider than the car, so it shows on both sides of it. */
function stopLine(): Solid {
  const mesh: Solid = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 6.6), new THREE.MeshStandardMaterial({ color: COLORS.danger }));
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
