import * as THREE from "three";
import { CAR } from "../../sim/car.ts";

const [WIDTH, DEPTH] = [192, 96];
/** The floor around the car that is drawn, in metres. */
const [LONG, WIDE] = [5.6, 3.3];

/**
 * The shadow under the car: long lamps give a soft one, dark below the body and the darkest where a tyre
 * stands. It is painted once and moves along.
 */
export function carShadow(): THREE.Mesh {
  const [length, , width] = CAR.bodySize;
  const pixels = new Uint8Array(4 * WIDTH * DEPTH);
  const axles = [-CAR.wheelbase / 2, CAR.wheelbase / 2].flatMap((x) => [-CAR.trackWidth / 2, CAR.trackWidth / 2].map((z) => [x, z] as const));
  for (let row = 0; row < DEPTH; row++) {
    for (let column = 0; column < WIDTH; column++) {
      const [x, z] = [((column + 0.5) / WIDTH - 0.5) * LONG, ((row + 0.5) / DEPTH - 0.5) * WIDE];
      const body = soft(x, length / 2 - 0.16, 0.28) * soft(z, width / 2 - 0.02, 0.28);
      const tyres = axles.reduce((sum, [ax, az]) => sum + soft(x - ax, 0.13, 0.07) * soft(z - az, 0.1, 0.05), 0);
      pixels[4 * (row * WIDTH + column) + 3] = 255 * (1 - (1 - 0.84 * body) * (1 - 0.7 * Math.min(1, tyres)));
    }
  }
  const map = new THREE.DataTexture(pixels, WIDTH, DEPTH);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ color: 0x000000, map, transparent: true, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(LONG, WIDE).rotateX(-Math.PI / 2), material);
  shadow.name = "car_shadow";
  shadow.position.y = 0.002;
  shadow.renderOrder = 6; // on top of all paint, see `Lab`
  return shadow;
}

/** 1 up to `half`, then fading out. `blur` is how far. */
const soft = (at: number, half: number, blur: number) => 1 - THREE.MathUtils.smoothstep(Math.abs(at), half - blur, half + blur);
