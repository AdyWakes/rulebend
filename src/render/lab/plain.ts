import * as THREE from "three";
import { WARM } from "./film.ts";
import { colorFloor, placeInLightMap, type FloorTextures } from "./materials.ts";

type Standard = THREE.MeshStandardMaterial;

/**
 * The hall without any gloss, for pictures that nobody sees directly: the light around the car, and later what the car
 * and the floor mirror. The shapes and textures are the same ones, so this needs hardly any memory. Lamps and glass
 * are left out. `names` are the parts that are taken.
 */
export function plainCopy(objects: readonly THREE.Object3D[], names: RegExp): THREE.Scene {
  const scene = new THREE.Scene();
  const made = new Map<Standard, THREE.MeshBasicMaterial>();
  for (const object of objects) {
    object.updateWorldMatrix(true, true);
    object.traverseVisible((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const material = part.material as Standard;
      if (!names.test(part.name) && !names.test(part.parent!.name)) return;
      if (part.name.startsWith("lamp_cover_") || material.name.endsWith("_glass")) return;
      let plain = made.get(material);
      if (!plain) made.set(material, (plain = plainMaterial(material)));
      const geometry = part.geometry as THREE.BufferGeometry;
      const copy = part instanceof THREE.InstancedMesh ? new THREE.InstancedMesh(geometry, plain, part.count) : new THREE.Mesh(geometry, plain);
      if (part instanceof THREE.InstancedMesh) (copy as THREE.InstancedMesh).instanceMatrix = part.instanceMatrix;
      copy.name = part.name;
      copy.renderOrder = part.renderOrder;
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(part.matrixWorld);
      copy.matrixWorldNeedsUpdate = true;
      scene.add(copy);
    });
  }
  return scene;
}

/** Colour times baked light, and nothing else. What shines by itself has no light map. */
function plainMaterial(from: Standard): THREE.MeshBasicMaterial {
  const { map, vertexColors, side, transparent, depthWrite, alphaTest, opacity, polygonOffset, polygonOffsetFactor, polygonOffsetUnits } = from;
  const plain = new THREE.MeshBasicMaterial({ name: from.name, side, transparent, depthWrite, alphaTest, opacity, vertexColors, polygonOffset, polygonOffsetFactor, polygonOffsetUnits, toneMapped: false });
  const shine = from.emissive.clone().multiplyScalar(from.emissiveIntensity);
  if (Math.max(shine.r, shine.g, shine.b) > 0.05) {
    plain.color.copy(shine).multiply(WARM);
    plain.map = from.emissiveMap;
    return plain;
  }
  Object.assign(plain, { map, lightMap: from.lightMap, lightMapIntensity: from.lightMapIntensity });
  plain.color.copy(from.color);
  const floor = from.userData.textures as FloorTextures | undefined;
  if (!from.lightMap) return plain;
  plain.onBeforeCompile = (shader) => {
    placeInLightMap(shader);
    if (floor) colorFloor(shader, floor);
  };
  plain.customProgramCacheKey = () => (floor ? "plain floor" : "plain");
  return plain;
}
