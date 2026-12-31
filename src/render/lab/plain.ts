import * as THREE from "three";
import { AROUND, GRID } from "./carLight.ts";
import { WARM } from "./film.ts";
import { colorFloor, placeInLightMap, put, type FloorTextures } from "./materials.ts";

type Standard = THREE.MeshStandardMaterial;

/** What a copy belongs to, by "name of the part/name of its material". The first one that fits counts, the rest is left out. */
const KINDS = {
  floor: /^(floor|goal_zone_fill|goal_zone_line_[ab]|lane_edges|lane_numbers)\//,
  covers: /^lamp_cover_(?!off)/,
  walls: /^(core_walls\/(wall_panel|wall_panel_upper|kick_plate|paint_pale|paint_yellow)|screen_face\/.*|status_bar\/.*)$/,
  roof: /^(core_walls\/zinc|roof_truss\/.*)$/,
  duct: /^core_props\/duct_steel$/,
  things: /^(core_props\/(screen_frame|paint_pale)|concrete_barrier\/.*|props_props\/paint_teal|launcher_static\/(machine_teal|machine_grey|rail_side|paint_yellow))$/,
  small: /^props_props\/props_atlas$/,
  moving: /\/(car_paint|car_bumper|car_tyre|machine_teal|hazard_stripes|push_pad)$/,
} as const;
/** The bars are the narrow lights beside each lamp: wide ones to measure light, narrow ones to look at. */
export type Kind = keyof typeof KINDS | "wide bars" | "narrow bars";

/**
 * The hall without any gloss, for pictures that nobody sees directly: the light around the car, and what the car and the
 * floor mirror. The shapes and textures are the same ones, so this needs hardly any memory. The alpha of such a picture
 * is the height above the floor, in tens of metres.
 */
export class PlainHall {
  readonly scene = new THREE.Scene();
  readonly #copies = new Map<Kind, THREE.Object3D[]>();
  readonly #moving: { readonly copy: THREE.Object3D; readonly part: THREE.Object3D }[] = [];
  readonly #made = new Map<Standard, THREE.MeshBasicMaterial>();

  /** Things that stand still. */
  add(objects: readonly THREE.Object3D[]): void {
    for (const object of objects) {
      object.updateWorldMatrix(true, true);
      object.traverse((part) => {
        const copy = this.#copy(part, ["floor", "covers", "walls", "roof", "duct", "things", "small"]);
        if (copy) this.scene.add(place(copy, part.matrixWorld));
      });
    }
  }

  /** Something that moves. `follow` takes its copy along. */
  addMoving(part: THREE.Object3D): void {
    part.updateWorldMatrix(true, true);
    const toPart = part.matrixWorld.clone().invert();
    const group = new THREE.Group();
    part.traverse((mesh) => {
      const copy = this.#copy(mesh, ["moving"]);
      if (copy) group.add(place(copy, toPart.clone().multiply(mesh.matrixWorld)));
    });
    group.matrixAutoUpdate = false;
    this.scene.add(group);
    this.#moving.push({ copy: group, part });
  }

  addBars(kind: "wide bars" | "narrow bars", bars: THREE.Object3D): void {
    this.scene.add(bars);
    this.#copies.set(kind, [bars]);
  }

  /** What the next picture shows. */
  show(...kinds: Kind[]): void {
    for (const [kind, copies] of this.#copies) for (const copy of copies) copy.visible = kinds.includes(kind);
  }

  follow(): void {
    for (const { copy, part } of this.#moving) {
      part.updateWorldMatrix(true, false);
      place(copy, part.matrixWorld);
    }
  }

  #copy(part: THREE.Object3D, kinds: readonly (keyof typeof KINDS)[]): THREE.Mesh | undefined {
    if (!(part instanceof THREE.Mesh)) return undefined;
    const material = part.material as Standard;
    // A part with several materials is a group of meshes, and only the group has its name.
    const names = [part.name, part.parent?.name].map((name) => `${name}/${material.name}`);
    const kind = kinds.find((one) => names.some((name) => KINDS[one].test(name)));
    if (!kind) return undefined;
    let plain = this.#made.get(material);
    if (!plain) this.#made.set(material, (plain = plainMaterial(material, kind === "moving")));
    const geometry = part.geometry as THREE.BufferGeometry;
    const copy = part instanceof THREE.InstancedMesh ? new THREE.InstancedMesh(geometry, plain, part.count) : new THREE.Mesh(geometry, plain);
    if (part instanceof THREE.InstancedMesh) (copy as THREE.InstancedMesh).instanceMatrix = part.instanceMatrix;
    copy.renderOrder = part.renderOrder;
    copy.matrixAutoUpdate = false;
    this.#copies.set(kind, [...(this.#copies.get(kind) ?? []), copy]);
    return copy;
  }
}

function place<T extends THREE.Object3D>(copy: T, matrix: THREE.Matrix4): T {
  copy.matrix.copy(matrix);
  copy.matrixWorldNeedsUpdate = true;
  return copy;
}

/** Colour times light, and nothing else. The light is baked, or the one around the car. What shines by itself has none. */
function plainMaterial(from: Standard, isMoving: boolean): THREE.MeshBasicMaterial {
  const { map, vertexColors, side, transparent, depthWrite, alphaTest, opacity, polygonOffset, polygonOffsetFactor, polygonOffsetUnits } = from;
  const plain = new THREE.MeshBasicMaterial({ name: from.name, side, transparent, depthWrite, alphaTest, opacity, vertexColors, polygonOffset, polygonOffsetFactor, polygonOffsetUnits, toneMapped: false });
  const shine = from.emissive.clone().multiplyScalar(from.emissiveIntensity);
  const isShining = Math.max(shine.r, shine.g, shine.b) > 0.05;
  if (isShining) {
    plain.color.copy(shine).multiply(WARM);
    plain.map = from.emissiveMap;
  } else {
    Object.assign(plain, { map, lightMap: from.lightMap, lightMapIntensity: from.lightMapIntensity });
    plain.color.copy(from.color);
  }
  const floor = isShining ? undefined : (from.userData.textures as FloorTextures | undefined);
  plain.onBeforeCompile = (shader) => {
    if (plain.lightMap) placeInLightMap(shader);
    if (floor) colorFloor(shader, floor);
    shader.vertexShader = put(shader.vertexShader, "#include <common>", "#include <common>\nvarying vec3 vInHall;\nvarying vec3 vFacing;");
    // In the picture for the floor the hall stands on its head.
    shader.vertexShader = put(
      shader.vertexShader,
      "#include <project_vertex>",
      `#include <project_vertex>
      vec4 inHall = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        inHall = instanceMatrix * inHall;
      #endif
      vInHall = ( modelMatrix * inHall ).xyz;
      vFacing = mat3( modelMatrix ) * normal;
      if ( vInHall.y < 0.0 ) { vInHall.y = - vInHall.y; vFacing.y = - vFacing.y; }`,
    );
    shader.fragmentShader = put(shader.fragmentShader, "#include <common>", `#include <common>\nvarying vec3 vInHall;\nvarying vec3 vFacing;\n${isMoving ? GRID : ""}`);
    if (isMoving) {
      Object.assign(shader.uniforms, AROUND);
      // Below its bumpers the car gets less light, see `carMaterial`.
      shader.fragmentShader = put(
        shader.fragmentShader,
        "#include <opaque_fragment>",
        `outgoingLight *= lightAt( vInHall, normalize( vFacing ) ) * RECIPROCAL_PI * ( 1.0 - 0.6 * ( 1.0 - smoothstep( 0.18, 0.6, vInHall.y ) ) );
        #include <opaque_fragment>`,
      );
    }
    if (!transparent) shader.fragmentShader = put(shader.fragmentShader, "#include <dithering_fragment>", "#include <dithering_fragment>\ngl_FragColor.a = min( 0.1 * vInHall.y, 1.0 );");
  };
  plain.customProgramCacheKey = () => `plain ${floor ? "floor" : isMoving ? "moving" : ""} ${plain.lightMap !== null} ${transparent}`;
  return plain;
}
