import { MathUtils, Vector3, type PerspectiveCamera } from "three";
import type { Area } from "./framing.ts";

type Point = readonly [x: number, y: number, z: number];

/** Where someone stands in the hall, and what they look at, in metres. */
interface Stand {
  readonly from: Point;
  readonly to: Point;
  /** How far down the picture the horizon is, from 0 to 1. It decides between more roof and more floor. */
  readonly horizon: number;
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
  /** What has to be in the picture and beside the controls. */
  readonly points: readonly Point[];
  /** So far the front of the car may go before the camera follows it. Up to there `points` keep it in the picture. */
  readonly follow: number;
  /** The end of the marks on the floor. It may also be below the controls, which makes everything larger. */
  readonly end: Point;
  /** The right edge of the goal zone, from its far to its near corner. It may reach below the controls, but not behind them. */
  readonly edge: readonly [Point, Point];
  /** From here on the camera turns to the view along the lane, until the second x. */
  readonly far: readonly [from: number, to: number];
}

/**
 * By the id of the mission. The other missions still use `frame`. art/tools/game-camera.mjs copies the
 * result into Blender, where the hall runs from z = -12 to 14.
 */
export const HALL_CAMERAS: Readonly<Record<string, HallCamera>> = {
  "on-the-line": {
    wide: { from: [8.2, 3.1, 12.5], to: [8.2, 3.1, 0], horizon: 0.5 },
    tall: { from: [-11, 4.6, 9], to: [6, 0.8, -1], horizon: 0.56 },
    points: [
      ...[-4.1, 0].flatMap((x) => [-0.85, 0.85].flatMap((z) => [0, 1.45].map((y) => [x, y, z] as const))),
      // The zone, and a car that stops at its end: the bonnet and the roof.
      [12.15, 0, -2.5],
      [12, 1, 0.85],
      [11, 1.45, 0.85],
    ],
    follow: 12,
    end: [14.2, 0, 3.4],
    edge: [
      [12.15, 0, -2.5],
      [12.15, 0, 3.4],
    ],
    far: [14.5, 30],
  },
};

/** The numbers of a ruler hang so many metres below its line. */
const NUMBERS = 0.6;
/** So many CSS pixels between the controls and marks below them. */
const GAP = 24;

/** How much a picture of this shape is seen along the lane: 0 from the side, 1 from behind the start. */
const alongLane = (aspect: number) => 1 - MathUtils.smoothstep(aspect, 0.75, 1.25);

/**
 * `furthest` is where the middle of the car is, once its front has passed `follow`. `below` is where the
 * controls beside the free part end. The window goes on under them.
 */
export function standInHall(
  camera: PerspectiveCamera,
  { wide, tall, points, end, edge: zone, far }: HallCamera,
  furthest: Point | undefined,
  free: Area,
  below: number,
  canvas: { width: number; height: number },
): void {
  const gone = furthest ? MathUtils.smoothstep(furthest[0], ...far) : 0;
  const share = Math.max(alongLane(canvas.width / canvas.height), gone);
  const between = (from: Point, to: Point) => new Vector3(...from).lerp(new Vector3(...to), share);
  camera.position.copy(between(wide.from, tall.from));
  camera.lookAt(between(wide.to, tall.to));
  camera.updateMatrixWorld();

  // The sides of the view as slopes: how far to the right or up, one metre in front of the camera.
  const toCamera = camera.matrixWorld.clone().invert();
  const slope = (point: Point) => {
    const { x, y, z } = new Vector3(...point).applyMatrix4(toCamera);
    return [x / -z, y / -z] as const;
  };
  const start = slope([0, -NUMBERS, end[2]]);
  // The whole car stays beside the controls: 2 m in front of its middle, 1.7 m wide, with its bonnet and its roof.
  const car = furthest ? ([[2, 0], [2, 1], [1, 1.45]] as const).flatMap(([x, y]) => [-0.85, 0.85].map((z) => slope([furthest[0] + x, y, furthest[2] + z]))) : [];
  const beside = [...points.map(slope), start, ...car];
  const [line, numbers] = [slope(end), slope([end[0], end[1] - NUMBERS, end[2]])];
  const [zoneFar, zoneNear] = [slope(zone[0]), slope(zone[1])];
  const floor = [line, numbers];
  const all = [...beside, ...floor];
  const left = Math.min(...all.map(([x]) => x));
  const [bottom, top] = [Math.min(...all.map(([, y]) => y)), Math.max(...all.map(([, y]) => y))];

  // The picture with the end of the marks beside the controls (`under` is 0) or below them (1).
  const air = 0.015 * free.width;
  const [first, last, edge] = [free.left + air, free.left + free.width - air, canvas.width - free.left - air];
  const place = (under: number, smaller = 1) => {
    const reach = MathUtils.lerp(last, edge, under);
    const [besideRight, floorRight] = [beside, floor].map((part) => Math.max(...part.map(([x]) => x))) as [number, number];
    const perPixel = smaller * Math.max((besideRight - left) / (last - first), (floorRight - left) / (reach - first), (1.03 * (top - bottom)) / free.height);
    // Sideways everything goes to the middle of its room.
    const x = (first - left / perPixel + Math.min(last - besideRight / perPixel, reach - floorRight / perPixel)) / 2;
    // Up and down the camera keeps its horizon, unless something would end up under the text or the controls.
    const lowest = free.top + free.height + bottom / perPixel;
    const highest = free.top + top / perPixel;
    // Where the edge of the zone goes in under the controls, it has to be below them already.
    const inside = MathUtils.clamp(((last - x) * perPixel - zoneFar[0]) / (zoneNear[0] - zoneFar[0]), 0, 1);
    const cleared = below + GAP + MathUtils.lerp(zoneFar[1], zoneNear[1], inside) / perPixel;
    const horizon = canvas.height * MathUtils.lerp(wide.horizon, tall.horizon, share);
    // Without controls beside the free part, `below` is infinite.
    const wanted = under > 0 ? Math.max(horizon, MathUtils.lerp(horizon, cleared, under)) : horizon;
    const y = MathUtils.clamp(wanted, highest, Math.max(highest, lowest));
    return { perPixel, x, y, isClear: y >= wanted - GAP / 2 };
  };
  // Seen along the lane, the marks go up in the picture, so there they are always beside the controls.
  const hasRoom = free.top + free.height - below >= 2 * GAP && alongLane(canvas.width / canvas.height) === 0;
  const under = hasRoom ? 1 - MathUtils.smoothstep(gone, 0, 0.15) : 0;
  let placed = place(under);
  // Long controls in a low window: everything gets a little smaller until the marks are out from behind them.
  for (let smaller = 1.02; under > 0 && !placed.isClear && smaller < 1.5; smaller += 0.02) placed = place(under, smaller);
  if (under > 0 && !placed.isClear) placed = place(0);
  const { perPixel, x, y } = placed;

  camera.fov = 2 * MathUtils.radToDeg(Math.atan((perPixel * canvas.height) / 2));
  camera.aspect = canvas.width / canvas.height;
  camera.setViewOffset(canvas.width, canvas.height, canvas.width / 2 - x, canvas.height / 2 - y, canvas.width, canvas.height);
}
