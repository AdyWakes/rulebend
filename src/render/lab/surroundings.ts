import * as THREE from "three";
import { WARM } from "./film.ts";

/** Colours of large surfaces as light, measured in the light maps and the Blender picture: linear, not sRGB. */
const FLOOR = new THREE.Color(0.24, 0.245, 0.25).multiply(WARM);
const WALL = new THREE.Color(0.2, 0.2, 0.2).multiply(WARM);
const BAND = new THREE.Color(0.008, 0.03, 0.035).multiply(WARM);
const ROOF = new THREE.Color(0.006, 0.006, 0.007).multiply(WARM);
/** The covers are too narrow for this small picture, so here they are wider and less bright. Same amount of light. */
const WIDER = 3;

/**
 * What the car mirrors: plain walls, a floor, a roof, and the lamps at their real places. It stands still, so it
 * is made once. It is no picture of the real hall, that comes later. `more` is what only Medium and High mirror.
 */
export function surroundings(renderer: THREE.WebGLRenderer, hall: THREE.Object3D, lampStrength: number, ...more: THREE.Object3D[]): THREE.Texture {
  const scene = new THREE.Scene();
  for (const object of more) scene.add(object);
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
  const { texture } = maker.fromScene(scene, 0, 0.1, 100, { size: 256, position: new THREE.Vector3(3, 0.9, 0) });
  renderer.toneMapping = toneMapping;
  maker.dispose();
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    (object.material as THREE.Material).dispose();
    object.geometry.dispose();
  });
  return texture;
}
