import * as THREE from "three";
import { WARM } from "./film.ts";

/**
 * The lamps of the hall as sources of light. Their white covers give only a small part of it: in Blender each lamp
 * also has two narrow lights below its cover, turned outwards. The values are those of art/tools/build/g16_light.py.
 * Together they give the floor the light of its light map, within 4%.
 */
export interface Lamp {
  readonly x: number;
  readonly z: number;
  /** Of each of the two lights. */
  readonly watts: number;
  /** Of the cover, shared between the two. */
  readonly coverWatts: number;
  /** Height of the underside of its cover. */
  readonly bottom: number;
  /** Linear, with an average of about 1. */
  readonly color: THREE.Color;
}

const HEIGHT = 7.485;
const [LENGTH, WIDTH] = [1.45, 0.07];
/** So far each light is from the middle of its lamp, and so far it is turned outwards. */
const [ASIDE, TURN] = [0.045, THREE.MathUtils.degToRad(40)];
/** Watts at full light, before what the cover gives is taken away. */
const WATTS: Readonly<Record<string, number>> = { car: 171, full: 162, mid: 60, half: 39, low: 9, warm_half: 39 };
/** How bright the cover would be without the rule that every cover looks white. */
const PLAIN_COVER: Readonly<Record<string, number>> = { low: 4.2, warm_half: 14.3 };
/** What a cover gives for each step of its brightness. */
const COVER_WATTS = 0.37;

/** Reads the lamps that are on out of the hall. */
export function lampsOf(hall: THREE.Object3D): Lamp[] {
  const lamps: Lamp[] = [];
  const [matrix, middle, box] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Box3()];
  hall.traverse((cover) => {
    const level = /^lamp_cover_(\w+)$/.exec(cover.name)?.[1];
    if (!level || level === "off" || !(cover instanceof THREE.InstancedMesh)) return;
    const watts = WATTS[level];
    if (!watts) throw new Error(`Nobody knows how strong a lamp "${level}" is`);
    const { emissive, emissiveIntensity } = cover.material as THREE.MeshStandardMaterial;
    const lessWatts = ((emissiveIntensity - (PLAIN_COVER[level] ?? emissiveIntensity)) * COVER_WATTS) / 2;
    cover.geometry.computeBoundingBox();
    for (let i = 0; i < cover.count; i++) {
      cover.getMatrixAt(i, matrix);
      box.copy(cover.geometry.boundingBox!).applyMatrix4(matrix.premultiply(cover.matrixWorld)).getCenter(middle);
      lamps.push({ x: middle.x, z: middle.z, bottom: box.min.y, watts: watts - lessWatts, coverWatts: (emissiveIntensity * COVER_WATTS) / 2, color: emissive.clone().multiply(WARM) });
    }
  });
  return lamps;
}

/**
 * The narrow lights as shining bars, for pictures of the surroundings. A wider bar is less bright and gives the same
 * light. `hasCovers`: with the light of the covers too, where these are left out. Otherwise the bars hang just below the
 * covers, or these would hide them.
 */
export function lampBars(lamps: readonly Lamp[], width = WIDTH, hasCovers = false): THREE.InstancedMesh {
  const bars = new THREE.InstancedMesh(new THREE.PlaneGeometry(LENGTH, width).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false }), 2 * lamps.length);
  const [matrix, color] = [new THREE.Matrix4(), new THREE.Color()];
  lamps.forEach((lamp, i) => {
    [-1, 1].forEach((side, k) => {
      const aside = ASIDE + ((width - WIDTH) / 2) * Math.cos(TURN);
      const height = HEIGHT - ((width - WIDTH) / 2) * Math.sin(TURN);
      const below = lamp.bottom - 0.005 - (width / 2) * Math.sin(TURN);
      matrix.makeRotationX(-side * TURN).setPosition(lamp.x, hasCovers ? height : Math.min(height, below), lamp.z + side * aside);
      bars.setMatrixAt(2 * i + k, matrix);
      const brightness = (lamp.watts + (hasCovers ? lamp.coverWatts : 0)) / (Math.PI * LENGTH * width);
      bars.setColorAt(2 * i + k, color.copy(lamp.color).multiplyScalar(brightness));
    });
  });
  bars.frustumCulled = false;
  return bars;
}

/** For the graphics card: the light that a lamp gives to a place on the floor, without its colour. */
export const LAMP_ON_FLOOR = /* glsl */ `
  float lampOnFloor( vec3 lamp, float watts, vec2 place ) {
    vec3 way = vec3( place.x, 0.0, place.y ) - lamp;
    float far = length( way );
    way /= far;
    float down = - way.y * ${Math.cos(TURN).toFixed(5)};
    float aside = way.z * ${Math.sin(TURN).toFixed(5)};
    return watts * ( max( down + aside, 0.0 ) + max( down - aside, 0.0 ) ) * - way.y / ( far * far );
  }
`;

export const LAMP = { height: HEIGHT, length: LENGTH } as const;
