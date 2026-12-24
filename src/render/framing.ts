import { MathUtils, Vector3, type PerspectiveCamera } from "three";

export interface Box {
  readonly x: readonly [number, number];
  readonly y: readonly [number, number];
  readonly z: readonly [number, number];
}

/** A part of the canvas in CSS pixels. */
export interface Area {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Moves the camera, without turning it, to the nearest place where the whole box fits into one part
 * of the canvas: the part that the sliders and the text leave free.
 */
export function frame(camera: PerspectiveCamera, box: Box, free: Area, canvas: { width: number; height: number }): void {
  const tanY = Math.tan(MathUtils.degToRad(camera.fov) / 2);
  const tanX = (tanY * free.width) / free.height;
  const [right, up, back] = [new Vector3(), new Vector3(), new Vector3()];
  camera.updateMatrixWorld();
  camera.matrixWorld.extractBasis(right, up, back);

  // How far each side of the view has to be from the origin, so that every corner is inside of it.
  const reach = { right: -Infinity, left: -Infinity, top: -Infinity, bottom: -Infinity };
  const corner = new Vector3();
  for (const x of box.x) {
    for (const y of box.y) {
      for (const z of box.z) {
        corner.set(x, y, z);
        const [across, high, near] = [corner.dot(right), corner.dot(up), corner.dot(back)];
        reach.right = Math.max(reach.right, tanX * near + across);
        reach.left = Math.max(reach.left, tanX * near - across);
        reach.top = Math.max(reach.top, tanY * near + high);
        reach.bottom = Math.max(reach.bottom, tanY * near - high);
      }
    }
  }
  const distance = Math.max((reach.right + reach.left) / (2 * tanX), (reach.top + reach.bottom) / (2 * tanY));
  camera.position
    .set(0, 0, 0)
    .addScaledVector(right, (reach.right - reach.left) / 2)
    .addScaledVector(up, (reach.top - reach.bottom) / 2)
    .addScaledVector(back, distance);

  // The free part gets the picture that was just worked out. The rest of the canvas continues it.
  camera.aspect = free.width / free.height;
  camera.setViewOffset(free.width, free.height, -free.left, -free.top, canvas.width, canvas.height);
}
