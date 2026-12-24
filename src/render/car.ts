import * as THREE from "three";
import { CAR } from "../sim/car.ts";
import { COLORS } from "./colors.ts";

const grey = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.7 });

/**
 * The body of a made-up car, within the box that collides: 4 x 1.2 x 1.7 m, facing +x. Everything is
 * seen from its middle, 0.8 m above the ground.
 */
export function carBody(): THREE.Group {
  const [length, height, width] = CAR.bodySize;
  const [front, top] = [length / 2, height / 2];
  const axle = CAR.wheelbase / 2;
  const hub = CAR.wheelRadius - CAR.rideHeight;
  const arch = CAR.wheelRadius + 0.06;
  // Where the arch meets the underside.
  const reach = Math.sqrt(arch * arch - (hub + top) * (hub + top));
  const angle = Math.atan2(-top - hub, reach);

  const side = new THREE.Shape();
  side.moveTo(-front, -0.48);
  side.lineTo(-front + 0.1, -top);
  for (const x of [-axle, axle]) {
    side.lineTo(x - reach, -top);
    side.absarc(x, hub, arch, Math.PI - angle, angle, true);
  }
  side.lineTo(front - 0.1, -top);
  side.lineTo(front, -0.48);
  side.lineTo(front, -0.1);
  side.lineTo(front - 0.12, 0.04);
  side.lineTo(0.95, 0.14);
  side.lineTo(0.3, top);
  side.lineTo(-1.05, top);
  side.lineTo(-1.7, 0.18);
  side.lineTo(-front, 0.14);

  const paint = grey(COLORS.hero);
  const dark = grey(COLORS.dark);
  const shell = new THREE.Mesh(new THREE.ExtrudeGeometry(side, { depth: width, bevelEnabled: false, curveSegments: 20 }), paint);
  shell.position.z = -width / 2;

  // Fills the inside, so nobody looks through the arches from one side to the other.
  const inside = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.5, 1.3), dark);
  inside.position.y = -0.3;

  const body = new THREE.Group();
  body.add(shell, inside);

  const window = (points: readonly (readonly [number, number])[]) =>
    new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
  const sideWindows = [
    window([[-1.42, 0.2], [-0.4, 0.2], [-0.4, 0.52], [-1.03, 0.52]]),
    window([[-0.3, 0.2], [0.74, 0.2], [0.27, 0.52], [-0.3, 0.52]]),
  ];
  for (const geometry of sideWindows) {
    const right = new THREE.Mesh(geometry, dark);
    right.position.z = width / 2 + 0.004;
    const left = right.clone();
    left.position.z *= -1;
    left.material = dark.clone();
    left.material.side = THREE.BackSide;
    body.add(right, left);
  }
  body.add(pane([0.91, 0.18], [0.35, top - 0.04], width - 0.25, dark), pane([-1.66, 0.22], [-1.1, top - 0.04], width - 0.25, dark));
  return body;
}

/** A window in a sloping surface that runs from one point to another, seen from the side. */
function pane([x1, y1]: readonly [number, number], [x2, y2]: readonly [number, number], width: number, material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(x2 - x1, y2 - y1), 0.012, width), material);
  mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
  mesh.rotation.z = Math.atan2(y2 - y1, x2 - x1);
  return mesh;
}

/** A round wheel as wide as a real one. The ball that collides in its place is never drawn. */
export function carWheel(): THREE.Group {
  const { wheelRadius: radius, wheelWidth: width } = CAR;
  const alongAxle = (geometry: THREE.CylinderGeometry) => geometry.rotateX(Math.PI / 2);
  const tyre = new THREE.Mesh(alongAxle(new THREE.CylinderGeometry(radius, radius, width, 48)), grey(COLORS.dark));
  const wheel = new THREE.Group();
  wheel.add(tyre);

  // Five spokes on each side, so everyone can see it turn, and see it locked.
  const rim = grey(0xc9cdd0);
  const depth = width + 0.008;
  const middle = new THREE.Mesh(alongAxle(new THREE.CylinderGeometry(0.06, 0.06, depth, 20)), rim);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.018, 8, 40), rim);
  ring.position.z = width / 2 - 0.012;
  const backRing = ring.clone();
  backRing.position.z *= -1;
  wheel.add(middle, ring, backRing);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, depth), rim);
    const angle = (i * 2 * Math.PI) / 5;
    spoke.position.set(0.11 * Math.cos(angle), 0.11 * Math.sin(angle), 0);
    spoke.rotation.z = angle;
    wheel.add(spoke);
  }
  return wheel;
}
