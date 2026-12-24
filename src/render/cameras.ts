import { MathUtils, Vector3, type PerspectiveCamera } from "three";
import type { Area } from "./framing.ts";

/** Where someone stands in the hall, and what they look at, in metres. */
interface Stand {
  readonly from: readonly [x: number, y: number, z: number];
  readonly to: readonly [x: number, y: number, z: number];
}

/**
 * The camera of a mission that is played in the lab. It has to stay between the walls, so it cannot
 * go back until everything fits, as `frame` does. It stands still and takes a wider lens.
 */
export interface HallCamera {
  /** For a picture that is much wider than high: from the side, where distances are easiest to judge. */
  readonly wide: Stand;
  /** For a phone held upright: from behind the start, along the lane. */
  readonly tall: Stand;
  /** What has to be in the picture, besides the object if it goes further. */
  readonly points: readonly (readonly [x: number, y: number, z: number])[];
  /** From here on the camera turns to the view along the lane, until the second x. */
  readonly far: readonly [from: number, to: number];
}

/**
 * By the id of the mission. The other missions still use `frame`. art/tools/game-camera.mjs copies the
 * result into Blender, where the hall runs from z = -12 to 14.
 */
export const HALL_CAMERAS: Readonly<Record<string, HallCamera>> = {
  "on-the-line": {
    wide: { from: [5.6, 3.5, 13.4], to: [5.6, 2.35, 0] },
    tall: { from: [-11, 4.6, 9], to: [6, 0.8, -1] },
    points: [
      ...[-4.1, 0].flatMap((x) => [-0.85, 0.85].flatMap((z) => [0, 1.45].map((y) => [x, y, z] as const))),
      // The ruler, with room for its numbers.
      [0, -0.6, 3.4],
      [14.1, -0.6, 3.4],
      [12.15, 0, -2.5],
    ],
    far: [14.5, 30],
  },
};

/** How far down the picture the camera looks straight ahead. Lower than the middle, so the floor in front stays small. */
const HORIZON = 0.56;

/** How much a picture of this shape is seen along the lane: 0 from the side, 1 from behind the start. */
const alongLane = (aspect: number) => 1 - MathUtils.smoothstep(aspect, 0.75, 1.25);

/** `furthest` is how far the object has gone, if that is outside the usual view. */
export function standInHall(
  camera: PerspectiveCamera,
  { wide, tall, points, far }: HallCamera,
  furthest: readonly [x: number, y: number, z: number] | undefined,
  free: Area,
  canvas: { width: number; height: number },
): void {
  const share = Math.max(alongLane(canvas.width / canvas.height), furthest ? MathUtils.smoothstep(furthest[0], ...far) : 0);
  const between = (from: Stand["from"], to: Stand["from"]) => new Vector3(...from).lerp(new Vector3(...to), share);
  camera.position.copy(between(wide.from, tall.from));
  camera.lookAt(between(wide.to, tall.to));
  camera.updateMatrixWorld();

  // The sides of the view as slopes: how far to the right or up, one metre in front of the camera.
  const toCamera = camera.matrixWorld.clone().invert();
  // `furthest` is its middle. A car has 2 m in front of that, and is 1.7 m wide.
  const ahead = furthest ? [-0.85, 0.85].map((z) => [furthest[0] + 2, 0, furthest[2] + z] as const) : [];
  const slopes = [...points, ...ahead].map((point) => {
    const { x, y, z } = new Vector3(...point).applyMatrix4(toCamera);
    return [x / -z, y / -z] as const;
  });
  const [left, right] = [Math.min(...slopes.map(([x]) => x)), Math.max(...slopes.map(([x]) => x))];
  const [bottom, top] = [Math.min(...slopes.map(([, y]) => y)), Math.max(...slopes.map(([, y]) => y))];
  // A little air on all sides.
  const perPixel = 1.03 * Math.max((right - left) / free.width, (top - bottom) / free.height);

  // The middle of the points goes sideways to the middle of the free part. Up and down the camera
  // keeps its horizon, unless a point would end up under the text.
  camera.fov = 2 * MathUtils.radToDeg(Math.atan((perPixel * canvas.height) / 2));
  camera.aspect = canvas.width / canvas.height;
  const middleX = free.left + free.width / 2 - (left + right) / 2 / perPixel;
  const lowest = free.top + free.height + bottom / perPixel; // the horizon at most that far down
  const highest = free.top + top / perPixel;
  const middleY = MathUtils.clamp(canvas.height * HORIZON, highest, Math.max(highest, lowest));
  camera.setViewOffset(canvas.width, canvas.height, canvas.width / 2 - middleX, canvas.height / 2 - middleY, canvas.width, canvas.height);
}
