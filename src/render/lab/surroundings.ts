import * as THREE from "three";
import { WARM } from "./film.ts";
import type { PlainHall } from "./plain.ts";

/** Colours of large surfaces as light, measured in the light maps and the Blender picture: linear, not sRGB. */
const FLOOR = new THREE.Color(0.24, 0.245, 0.25).multiply(WARM);
const WALL = new THREE.Color(0.2, 0.2, 0.2).multiply(WARM);
const BAND = new THREE.Color(0.008, 0.03, 0.035).multiply(WARM);
const ROOF = new THREE.Color(0.006, 0.006, 0.007).multiply(WARM);
/** The covers are too narrow for this small picture, so here they are wider and less bright. Same amount of light. */
const WIDER = 3;

/**
 * What the car mirrors: plain walls, a floor, a roof, and the lamps at their real places. It stands still, so it
 * is made once. It is no picture of the real hall: that one is only for Medium and High, see `hallAround`.
 */
export function surroundings(renderer: THREE.WebGLRenderer, hall: THREE.Object3D, lampStrength: number, size = 256): THREE.Texture {
  const scene = new THREE.Scene();
  const box = (color: THREE.Color, size: THREE.Vector3Tuple, at: THREE.Vector3Tuple) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    mesh.position.set(...at);
    scene.add(mesh);
  };
  box(FLOOR, [90, 0.1, 26], [15, -0.05, 1]);
  box(ROOF, [90, 0.1, 26], [15, 9.5, 1]);
  for (const z of [-12, 14]) {
    box(BAND, [90, 1.2, 0.2], [15, 0.6, z]);
    box(WALL, [90, 8.3, 0.1], [15, 5.35, z]);
  }
  for (const x of [-30, 60]) box(WALL, [0.1, 9.5, 26], [x, 4.75, 1]);
  hall.updateMatrixWorld(true);
  hall.traverse((object) => {
    if (!(object instanceof THREE.InstancedMesh) || !object.name.startsWith("lamp_cover_")) return;
    const { emissive, emissiveIntensity } = object.material as THREE.MeshStandardMaterial;
    if (!(emissiveIntensity > 1)) return;
    const color = emissive.clone().multiplyScalar((emissiveIntensity * lampStrength) / WIDER).multiply(WARM);
    const lamp = new THREE.InstancedMesh(object.geometry.clone().scale(1, 1, WIDER), new THREE.MeshBasicMaterial({ color, toneMapped: false }), object.count);
    lamp.instanceMatrix = object.instanceMatrix;
    lamp.matrixAutoUpdate = false;
    lamp.matrix.copy(object.matrixWorld);
    scene.add(lamp);
  });
  const maker = new THREE.PMREMGenerator(renderer);
  const { toneMapping } = renderer;
  renderer.toneMapping = THREE.NoToneMapping;
  const { texture } = maker.fromScene(scene, 0, 0.1, 100, { size, position: new THREE.Vector3(3, 0.9, 0) });
  renderer.toneMapping = toneMapping;
  maker.dispose();
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    (object.material as THREE.Material).dispose();
    object.geometry.dispose();
  });
  return texture;
}

/** The middle of the lane, as high as the middle of the car. */
const MIDDLE = new THREE.Vector3(5, 0.8, 0);
/** The hall as a box: the floor, the walls and the lamps. */
const [FROM, TO] = [new THREE.Vector3(-30, 0, -12), new THREE.Vector3(60, 7.5, 14)];
/** From where the pictures are taken, and their pixels along each side. The duct is far away from the car, and long and thin. */
export const FROM_LANE = { at: MIDDLE, size: 512, isDuct: false } as const;
export const FROM_DUCT = { at: new THREE.Vector3(5, 8.95, -9.75), size: 256, isDuct: true } as const;

/** The real hall without the car: what the car, all glass and the metal of the hall mirror. */
export function hallAround(renderer: THREE.WebGLRenderer, hall: PlainHall, { at, size, isDuct }: typeof FROM_LANE | typeof FROM_DUCT): THREE.WebGLRenderTarget {
  hall.show("floor", "walls", "roof", "things", "small", "covers", "narrow bars", ...(isDuct ? [] : (["duct"] as const)));
  hall.scene.background = null;
  const maker = new THREE.PMREMGenerator(renderer);
  const target = maker.fromScene(hall.scene, 0, 0.05, 100, { size, position: at }) as THREE.WebGLRenderTarget;
  maker.dispose();
  return target;
}

const vec3 = ({ x, y, z }: THREE.Vector3) => `vec3( ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)} )`;

/**
 * `inBox( place, way )`: the pictures are taken at one place, but the car moves. So the ray goes on until it meets the
 * box of the hall, and that point is looked up. Without this the lamps would stick to the car.
 */
export const IN_BOX = /* glsl */ `
  vec3 inBox( vec3 place, vec3 way ) {
    place = clamp( place, ${vec3(FROM)} + 0.02, ${vec3(TO)} - 0.02 );
    vec3 far = ( mix( ${vec3(FROM)}, ${vec3(TO)}, step( 0.0, way ) ) - place ) / ( way + sign( way ) * 0.00001 + 0.000001 );
    return place + way * min( far.x, min( far.y, far.z ) ) - ${vec3(MIDDLE)};
  }
`;
