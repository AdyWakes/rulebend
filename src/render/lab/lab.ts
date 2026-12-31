import * as THREE from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import type { Level } from "../../quality.ts";
import { CAR } from "../../sim/car.ts";
import { makeCarShadow, measureLight, moveCarShadow } from "./carLight.ts";
import { Download, readList, type LabList } from "./files.ts";
import { lampBars, lampsOf } from "./lamps.ts";
import { LIGHT_BEHIND_PROPS, carMaterial, floorMaterial, glassMaterial, hallMaterial, paintMaterial, setRich, type FloorPiece, type FloorTextures } from "./materials.ts";
import { FloorMirror, MIRROR, type MirrorSize } from "./mirror.ts";
import { PlainHall } from "./plain.ts";
import { BigScreen } from "./screen.ts";
import { carShadow } from "./shadow.ts";
import { FROM_DUCT, FROM_LANE, hallAround, surroundings } from "./surroundings.ts";

type Standard = THREE.MeshStandardMaterial;
type Part = THREE.Mesh<THREE.BufferGeometry, Standard>;

/** How bright the lamps are in the mirror image of the hall, compared with their covers in the picture. */
const LAMPS = 1;
/** The narrow lights beside each lamp, wide enough to be seen in small pictures of the surroundings. Metres. */
const BARS = { inLight: 1, inMirror: 0.1 } as const;
/** The mirror image in the floor. Low has none. */
const MIRRORS: Readonly<Record<Exclude<Level, "low">, MirrorSize>> = { medium: { share: 0.25, looks: 6 }, high: { share: 0.5, looks: 9 } };
/** In the order of `carIds`. */
const WHEELS = ["wheel_front_left", "wheel_front_right", "wheel_rear_left", "wheel_rear_right"] as const;
const FIRST = ["lab_core", "car", "launcher"] as const;
const LATER = "lab_props";
/** The relief of the second concrete. The browser draws the floor without relief, see `floorMaterial`. */
const NOT_USED = "floor_b_normal";

/** How far the model is from the physics, in metres. */
export interface Measured {
  readonly what: string;
  readonly model: number;
  readonly physics: number;
}

export interface Progress {
  /** Bytes. */
  readonly got: number;
  readonly all: number;
  /** All files are there, and the graphics card gets ready. */
  readonly isLast: boolean;
}

/** The test hall of mission 2 with the car, made of the files in public/models. */
export class Lab {
  readonly group = new THREE.Group();
  /** The body with the wheels after it, in the order of `carIds`. */
  readonly car: readonly THREE.Object3D[];
  /** Its front touches the rear of the car. */
  readonly sled: THREE.Object3D;
  readonly shadow = carShadow();
  readonly goal: Standard;
  readonly screen: BigScreen;
  readonly surroundings: THREE.Texture;
  readonly #renderer: THREE.WebGLRenderer;
  readonly #parts: Parts;
  #props: THREE.Object3D | undefined;
  #level: Level = "low";
  /** Only there from the first time that Medium or High is used. */
  #plain: PlainHall | undefined;
  readonly #mirror = new FloorMirror();
  #around: readonly THREE.WebGLRenderTarget[] = [];
  /** The graphics card has its programs. */
  #isPrepared = false;

  private constructor(renderer: THREE.WebGLRenderer, parts: Parts, files: Record<(typeof FIRST)[number], GLTF>) {
    this.#renderer = renderer;
    this.#parts = parts;
    this.screen = parts.screen;
    const { lab_core: hall, car, launcher } = files;
    this.surroundings = surroundings(renderer, hall.scene, LAMPS);
    const body = new THREE.Group();
    body.add(...["car_body", "car_lens", "car_glass"].map((name) => found(car.scene, name)));
    for (const part of body.children) part.position.set(0, 0, 0);
    this.car = [body, ...WHEELS.map((name) => found(car.scene, name))];
    this.sled = found(launcher.scene, "launcher_sled");
    parts.dress(body, "body");
    for (const part of [...this.car.slice(1), this.sled]) parts.dress(part);
    for (const { scene } of [hall, launcher]) parts.dress(scene);
    freeze(hall.scene);
    launcher.scene.remove(this.sled);
    freeze(launcher.scene);
    this.group.add(hall.scene, launcher.scene, this.sled, this.shadow, ...this.car);
    this.goal = (found(hall.scene, "goal_zone_fill") as Part).material;
  }

  /** Medium and High have more light and shadow than Low. The first time this takes a moment, so never during a run. */
  set level(level: Level) {
    const isRich = level !== "low";
    const wasRich = this.#level !== "low";
    this.#level = level;
    if (isRich === wasRich) return;
    if (isRich && !this.#plain) this.#copyHall();
    this.#parts.isRich = isRich;
    this.shadow.visible = !isRich;
  }

  /** Call before every picture: what the floor mirrors now. */
  drawMirror(camera: THREE.PerspectiveCamera): void {
    if (this.#plain && this.#level !== "low") this.#mirror.draw(this.#renderer, camera, this.#plain, MIRRORS[this.#level]);
  }

  /** What the floor and the car get to see of the hall. */
  #copyHall(): void {
    const lamps = lampsOf(this.group);
    const moving = new Set<THREE.Object3D>([...this.car, this.sled, this.shadow]);
    const hall = new PlainHall();
    hall.add(this.group.children.filter((part) => !moving.has(part)));
    for (const part of [...this.car, this.sled]) hall.addMoving(part);
    hall.addBars("wide bars", lampBars(lamps, BARS.inLight, true));
    this.#plain = hall;
    hall.addBars("narrow bars", lampBars(lamps, BARS.inMirror));
    // The real pictures need the programs of the hall. Until then there are simple ones of the same size.
    this.#parts.mirrored = surroundings(this.#renderer, this.group, LAMPS, FROM_LANE.size);
    this.#parts.byDuct = this.surroundings;
    MIRROR.mirrorBend.value = this.#parts.relief!;
    // While loading, the programs are made first, see `prepare`.
    if (this.#isPrepared) this.#measureLight();
  }

  /** What the car gets of the hall: soft light from everywhere, and the lamps that it hides from the floor. */
  #measureLight(): void {
    const start = performance.now();
    this.#plain!.show("floor", "walls", "roof", "wide bars");
    measureLight(this.#renderer, this.#plain!.scene);
    performance.measure("light grid", { start });
    const next = performance.now();
    makeCarShadow(this.#renderer, this.car, lampsOf(this.group));
    performance.measure("shadow of the car", { start: next });
    this.#lookAround();
  }

  /** What the car, all glass and the metal of the hall mirror. Only when the hall itself changes, never in a run. */
  #lookAround(): void {
    const start = performance.now();
    const before = this.#around;
    this.#around = [FROM_LANE, FROM_DUCT].map((from) => hallAround(this.#renderer, this.#plain!, from));
    [this.#parts.mirrored, this.#parts.byDuct] = this.#around.map(({ texture }) => texture);
    this.#parts.isRich = this.#level !== "low";
    for (const target of before) target.dispose();
    performance.measure("what the car mirrors", { start });
  }

  /** Where the car is, for its shadow. */
  placeShadow({ x, z }: THREE.Vector3Like): void {
    this.shadow.position.x = x;
    this.shadow.position.z = z;
    moveCarShadow(x);
  }

  /** Fetches what the first picture needs. The props come later, see `addProps`. */
  static async load(renderer: THREE.WebGLRenderer, signal: AbortSignal, onProgress: (progress: Progress) => void): Promise<Lab> {
    const list = await readList(signal);
    const pictures = Object.entries(list.shared).filter(([name]) => name !== NOT_USED);
    const all = [...FIRST.map((name) => list.files[name]!), ...pictures.map(([, { bytes }]) => bytes), ...Object.values(list.light.files)].reduce((a, b) => a + b, 0);
    let got = 0;
    onProgress({ got, all, isLast: false });
    const download = new Download(list, signal, (count) => {
      got += count;
      onProgress({ got, all, isLast: got >= all });
    });
    const parts = new Parts(renderer, list);
    const files = FIRST.map((name) => download.get(`${name}.glb`, list.files[name]!));
    const shared = pictures.map(([name, { bytes }]) => download.get(`shared/${name}.ktx2`, bytes).then((file) => parts.addTexture(name, file)));
    const lights = Object.entries(list.light.files).map(([name, bytes]) => download.get(`light/mission_2/${name}.exr`, bytes).then((file) => parts.addLight(name, file)));
    await Promise.all([...files, ...shared, ...lights]);
    // Only now, because all textures have to be there.
    const [lab_core, car, launcher] = (await Promise.all(files.map(async (file) => parts.parse(await file)))) as [GLTF, GLTF, GLTF];
    await parts.addFloor();
    const lab = new Lab(renderer, parts, { lab_core, car, launcher });
    signal.throwIfAborted();
    return lab;
  }

  /** Hands everything to the graphics card, so that the first picture does not stop the page. */
  async prepare(object: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene): Promise<void> {
    const begin = performance.now();
    const isHall = object === this.group;
    await Promise.all([this.#renderer.compileAsync(object, camera, scene), isHall && this.#plain ? this.#mirror.prepare(this.#renderer, camera, this.#plain) : undefined]);
    performance.measure(isHall ? "programs of the hall" : "programs of the small things", { start: begin });
    if (isHall) {
      this.#isPrepared = true;
      if (this.#plain) this.#measureLight();
    }
    const textures = new Set<THREE.Texture>();
    object.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      for (const material of [part.material].flat()) for (const value of Object.values(material)) if (value instanceof THREE.Texture && !value.isRenderTargetTexture) textures.add(value);
    });
    for (const texture of this.#parts.floorTextures) textures.add(texture);
    // As many as fit into a frame, so that the page still answers.
    let start = performance.now();
    for (const texture of textures) {
      this.#renderer.initTexture(texture);
      if (performance.now() - start < 8) continue;
      await new Promise(requestAnimationFrame);
      start = performance.now();
    }
  }

  /** Fetches the props and gets them ready. `waiting` is set when they can be added. */
  async loadProps(camera: THREE.Camera, scene: THREE.Scene, signal: AbortSignal): Promise<void> {
    const { list } = this.#parts;
    const file = await new Download(list, signal, () => {}).get(`${LATER}.glb`, list.files[LATER]!);
    const { scene: props } = await this.#parts.parse(file);
    this.#parts.dress(props);
    freeze(props);
    await this.prepare(props, camera, scene);
    this.#props = props;
  }

  /** Fresh paint for a mark that can lie anywhere on the floor. */
  paint(color: number): Standard {
    return this.#parts.paint(color, piecesOf(found(this.group, "floor") as Part));
  }

  /** The props are loaded, but not in the picture yet. */
  get hasNews(): boolean {
    return this.#props !== undefined;
  }

  addProps(): void {
    if (this.#props) {
      this.group.add(this.#props);
      if (this.#plain) {
        this.#plain.add([this.#props]);
        this.#lookAround();
      }
    }
    this.#props = undefined;
    LIGHT_BEHIND_PROPS.value = 0;
  }

  /**
   * Compares the real corners of the models with the physics. Everything is seen with the car at its start.
   * `lines` are the limits of the mission.
   */
  measure(bodyAt: THREE.Vector3Like, lines: readonly [number, number]): Measured[] {
    const [body, ...wheels] = this.car as [THREE.Object3D, ...THREE.Object3D[]];
    const own = (object: THREE.Object3D) => boxOf(object, object);
    const world = (name: string) => boxOf(found(this.group, name), this.group);
    const [length] = CAR.bodySize;
    const rows: Measured[] = [
      { what: "car nose, x", model: bodyAt.x + own(body).max.x, physics: bodyAt.x + length / 2 },
      { what: "car rear, x", model: bodyAt.x + own(body).min.x, physics: bodyAt.x - length / 2 },
      { what: "sled, front of its pad, x", model: -length + own(this.sled).max.x, physics: bodyAt.x - length / 2 },
      { what: "floor, height", model: world("floor").max.y, physics: 0 },
    ];
    WHEELS.forEach((name, i) => {
      const { min, max } = own(wheels[i]!);
      const label = name.replace("wheel_", "").replace("_", " ");
      // Seen from the axle, which the game puts at the middle of the ball that collides.
      rows.push(
        { what: `${label} wheel, lowest point`, model: bodyAt.y + CAR.wheelRadius - CAR.rideHeight + min.y, physics: 0 },
        { what: `${label} wheel, axle, x`, model: (min.x + max.x) / 2, physics: 0 },
      );
    });
    const [a, b] = [world("goal_zone_line_a"), world("goal_zone_line_b")];
    rows.push(
      { what: "first line of the zone, x", model: (a.min.x + a.max.x) / 2, physics: lines[0] },
      { what: "second line of the zone, x", model: (b.min.x + b.max.x) / 2, physics: lines[1] },
    );
    return rows;
  }
}

/** Reads the files and gives every surface its material. */
class Parts {
  readonly list: LabList;
  readonly screen = new BigScreen();
  readonly #loader: GLTFLoader;
  readonly #textures: SharedTextures;
  readonly #lights = new Map<string, THREE.Texture>();
  readonly #dressed = new Map<string, Standard>();
  /** What moves, the floor below it, and the metal of the hall. */
  readonly #changing = new Map<Standard, "car" | "floor" | "metal">();
  /** What the car and the metal of the hall mirror on Medium and High, and the same for the duct. */
  mirrored: THREE.Texture | undefined;
  byDuct: THREE.Texture | undefined;
  #isRich = false;
  #floor: FloorTextures | undefined;
  /** The relief of the concrete, see `MIRROR`. */
  relief: THREE.Texture | undefined;

  constructor(renderer: THREE.WebGLRenderer, list: LabList) {
    this.list = list;
    this.#textures = new SharedTextures().detectSupport(renderer) as SharedTextures;
    this.#loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(this.#textures);
  }

  set isRich(isRich: boolean) {
    this.#isRich = isRich;
    for (const material of this.#changing.keys()) this.#enrich(material);
  }

  #enrich(material: Standard): void {
    if (this.#changing.get(material) !== "floor") material.envMap = this.#isRich ? (material.name === "duct_steel" ? this.byDuct! : this.mirrored!) : null;
    setRich(material, this.#isRich);
  }

  /** From now on this material follows the level. */
  #follow(material: Standard, what: "car" | "floor" | "metal"): void {
    this.#changing.set(material, what);
    material.addEventListener("dispose", () => this.#changing.delete(material));
    if (this.#isRich) this.#enrich(material);
  }

  get floorTextures(): THREE.Texture[] {
    return Object.values(this.#floor ?? {});
  }

  addTexture(name: string, file: ArrayBuffer): void {
    this.#textures.files.set(name, file);
  }

  async addLight(name: string, file: ArrayBuffer): Promise<void> {
    const { data, width, height, format, type } = await unpack(file);
    const texture = new THREE.DataTexture(data, width, height, format, type);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.colorSpace = THREE.LinearSRGBColorSpace;
    texture.channel = 1;
    texture.needsUpdate = true;
    this.#lights.set(name, texture);
  }

  async addFloor(): Promise<void> {
    const names = ["a_color", "a_orm", "b_color", "b_orm", "hall", "slab", "lane"] as const;
    const textures = await Promise.all(names.map((name) => this.#textures.get(`floor_${name}`)));
    names.forEach((name, i) => {
      const texture = textures[i]!;
      texture.wrapS = texture.wrapT = name === "hall" || name === "lane" ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      // The floor fills half of the picture. On a weak graphics card, 8 for all of them costs 3 ms more. Only the
      // thin joints between the slabs need it.
      texture.anisotropy = name === "slab" ? 8 : 2;
    });
    this.relief = await this.#textures.get("floor_a_normal");
    this.relief.wrapS = this.relief.wrapT = THREE.RepeatWrapping;
    this.#floor = Object.fromEntries(names.map((name, i) => [name, textures[i]!])) as unknown as FloorTextures;
  }

  paint(color: number, pieces: readonly [FloorPiece, FloorPiece]): Standard {
    const paint = paintMaterial(color, this.#lights.get("floor")!, this.list.light.intensity, pieces);
    this.#follow(paint, "floor");
    return paint;
  }

  parse(file: ArrayBuffer): Promise<GLTF> {
    return this.#loader.parseAsync(file, "");
  }

  /** Every mesh gets the material for its place. The same material can lie in two light maps. */
  dress(object: THREE.Object3D, place?: "body"): void {
    object.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const mesh = part as Part;
      const { material } = mesh;
      const light = lightOf(mesh);
      const key = `${material.uuid} ${light ?? place ?? "wheel"}`;
      let dressed = this.#dressed.get(key);
      if (!dressed) this.#dressed.set(key, (dressed = this.#make(material, light, place)));
      mesh.material = dressed;
      if (!dressed.transparent) return;
      // Layers of paint and dirt on the floor, from the lowest to the highest. Glass comes after them.
      const { max } = boxOf(mesh, mesh);
      mesh.renderOrder = light === "floor" ? 1 + 1000 * max.y : dressed.name.includes("glass") ? 8 : dressed.name === "car_lens" ? 7 : 0;
    });
  }

  #make(material: Standard, light: string | undefined, place: "body" | undefined): Standard {
    for (const picture of [material.map, material.normalMap, material.roughnessMap, material.emissiveMap]) if (picture) picture.anisotropy = 4;
    if (material.transparent) material.depthWrite = false;
    const { intensity } = this.list.light;
    let made: Standard;
    if (material.name.endsWith("_glass")) {
      made = glassMaterial(material, material.name === "car_glass" ? 0.88 : 0.85);
      this.#follow(made, "car");
    } else if (light) {
      const map = this.#lights.get(light);
      if (!map) throw new Error(`There is no light map "${light}"`);
      made = material.name === "floor_concrete" ? floorMaterial(material, map, intensity, this.#floor!) : hallMaterial(material, map, intensity, light !== "props");
      if (light === "floor") this.#follow(made, "floor");
      else if (material.metalness > 0) this.#follow(made, "metal");
    } else {
      made = carMaterial(material, place === "body");
      this.#follow(made, "car");
    }
    const screen = material.userData.screen as number | undefined;
    if (screen) {
      made.emissive.set(0xffffff);
      made.emissiveIntensity = screen;
      made.emissiveMap = this.screen.texture;
    }
    return made;
  }
}

type LightMap = Pick<THREE.DataTexture["image"], "width" | "height"> & { data: Uint16Array<ArrayBuffer>; format: THREE.PixelFormat; type: THREE.TextureDataType };

function unpack(file: ArrayBuffer): Promise<LightMap> {
  const worker = new Worker(new URL("./light.worker.ts", import.meta.url), { type: "module" });
  return new Promise<LightMap>((resolve, reject) => {
    worker.addEventListener("message", ({ data }: MessageEvent<LightMap>) => resolve(data));
    worker.addEventListener("error", (event) => reject(new Error(`A light map is broken: ${event.message}`)));
    worker.postMessage(file, [file]);
  }).finally(() => worker.terminate());
}

/** Textures that several files use are read once, and are only once on the graphics card. */
class SharedTextures extends KTX2Loader {
  readonly files = new Map<string, ArrayBuffer>();
  readonly #made = new Map<string, Promise<THREE.CompressedTexture>>();

  get(name: string): Promise<THREE.CompressedTexture> {
    let texture = this.#made.get(name);
    if (!texture) {
      const file = this.files.get(name);
      texture = file ? new Promise((resolve, reject) => void this.parse(file, resolve, reject)) : Promise.reject(new Error(`There is no texture "${name}"`));
      this.#made.set(name, texture);
      this.files.delete(name);
    }
    return texture;
  }

  override load(url: string, onLoad: (texture: THREE.CompressedTexture) => void, onProgress?: (event: ProgressEvent) => void, onError?: (error: unknown) => void): void {
    const name = /shared\/(\w+)\.ktx2$/.exec(url)?.[1];
    if (name) this.get(name).then(onLoad, onError);
    else super.load(url, onLoad, onProgress, onError);
  }
}

/** The floor is too long for its light map, so it was cut in two. Both pieces lie straight in it. */
function piecesOf({ geometry }: Part): readonly [FloorPiece, FloorPiece] {
  const [places, uvs, index] = [geometry.getAttribute("position"), geometry.getAttribute("uv1"), geometry.getIndex()!];
  const pieces = new Map<string, FloorPiece>();
  for (let i = 0; i < index.count; i += 3) {
    const corners = [0, 1, 2].map((k) => index.getX(i + k)).sort((a, b) => places.getX(a) - places.getX(b));
    const [a, b] = [corners[0]!, corners[2]!];
    const scale = (uvs.getX(b) - uvs.getX(a)) / (places.getX(b) - places.getX(a));
    const move = [uvs.getX(a) - scale * places.getX(a), uvs.getY(a) - scale * places.getZ(a)] as const;
    const from = places.getX(a);
    const key = move.map((value) => value.toFixed(2)).join();
    pieces.set(key, { from: Math.min(from, pieces.get(key)?.from ?? Infinity), scale, move });
  }
  const list = [...pieces.values()].sort((a, b) => a.from - b.from);
  if (list.length !== 2) throw new Error(`The floor has ${list.length} pieces, expected 2`);
  return list as unknown as readonly [FloorPiece, FloorPiece];
}

/** The name of the light map of a mesh. The files write it at the node, which can have several meshes. */
function lightOf(mesh: THREE.Object3D): string | undefined {
  for (let object: THREE.Object3D | null = mesh; object; object = object.parent) if (object.userData.light) return object.userData.light as string;
  return undefined;
}

function found(object: THREE.Object3D, name: string): THREE.Object3D {
  const part = object.getObjectByName(name);
  if (!part) throw new Error(`The files have no "${name}"`);
  return part;
}

/** The hall never moves, so nobody has to calculate its places again. */
function freeze(object: THREE.Object3D): void {
  object.updateMatrixWorld(true);
  object.traverse((part) => (part.matrixAutoUpdate = part.matrixWorldAutoUpdate = false));
}

/** The box around all corners, seen from another object. */
function boxOf(object: THREE.Object3D, from: THREE.Object3D): THREE.Box3 {
  object.updateWorldMatrix(true, true);
  from.updateWorldMatrix(true, false);
  const toFrom = from.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  object.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const places = part.geometry.getAttribute("position");
    const matrix = toFrom.clone().multiply(part.matrixWorld);
    for (let i = 0; i < places.count; i++) box.expandByPoint(point.fromBufferAttribute(places, i).applyMatrix4(matrix));
  });
  return box;
}
