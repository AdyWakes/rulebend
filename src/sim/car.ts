import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import type { Vec3 } from "./world.ts";

/** The car, the same in every mission. Metres, kilograms and seconds. It faces +x. */
export const CAR = {
  /** Length, height and width. */
  bodySize: [4, 1.2, 1.7],
  bodyMass: 920,
  /** Each. Together with the body that makes 1000 kg. */
  wheelMass: 20,
  wheelRadius: 0.32,
  /** For the picture and the inertia only. The colliders are balls, see `addCar`. */
  wheelWidth: 0.18,
  /** From the front axle to the back axle. */
  wheelbase: 2.5,
  /** Between the middles of the left and right wheel, whose outsides line up with the body. */
  trackWidth: 1.52,
  /** Height of the body's centre when the car stands on flat ground. The gap below it is 0.2 m. */
  rideHeight: 0.8,
  /** How far the body's centre of mass is below its middle, so the car does not tip over. */
  massDrop: 0.3,
  /** In m/s. Without it a motor on ice would spin the wheels faster than Rapier can turn them. */
  motorTopSpeed: 20,
} as const;

export interface CarOptions {
  /** Speed at the start in the direction the car faces, in m/s. */
  readonly launchSpeed?: number;
  /** The wheels cannot turn, so the car slides. */
  readonly lockedWheels?: boolean;
  /** The wheels lock at the end of the step in which any part of the car first touches this object. */
  readonly lockWheelsOnTouching?: string;
  /** Steady push in newtons, shared by all four wheels, until the car reaches its top speed. */
  readonly motorForce?: number;
}

/** Seen from the driver's seat, in the order they are created. */
const WHEELS = [
  { name: "front-left", x: 1, z: -1 },
  { name: "front-right", x: 1, z: 1 },
  { name: "rear-left", x: -1, z: -1 },
  { name: "rear-right", x: -1, z: 1 },
] as const;

/** The body has the id of the car itself. A wheel is "car-front-left" and so on. */
export function carIds(id: string): string[] {
  return [id, ...WHEELS.map(({ name }) => `${id}-${name}`)];
}

/**
 * Adds a box body and four wheels on hinges, and returns them in the order of `carIds`.
 *
 * The wheels collide as balls. Rapier's cylinders, also with rounded edges, roll away by
 * themselves on flat ground. See limit 5 in PLAN.md section 14. So a wheel reaches 23 cm past
 * the side of the body, where the picture shows nothing: leave that much room beside the car.
 */
export function addCar(
  physics: RAPIER.World,
  position: Vec3,
  rotation: RAPIER.Rotation,
  { launchSpeed = 0, lockedWheels = false, motorForce = 0 }: CarOptions,
  addCollider: (desc: RAPIER.ColliderDesc, body: RAPIER.RigidBody) => void,
): RAPIER.RigidBody[] {
  const [length, height, width] = CAR.bodySize;
  const { bodyMass, wheelMass, wheelRadius, wheelWidth } = CAR;

  const addBody = (offset: Vec3) => {
    const [x, y, z] = turned(rotation, offset);
    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setCanSleep(false) // see limit 4 in PLAN.md section 14
      .setTranslation(position[0] + x, position[1] + y, position[2] + z)
      .setRotation(rotation)
      .setLinvel(...turned(rotation, [launchSpeed, 0, 0]));
    return physics.createRigidBody(desc);
  };

  const body = addBody([0, 0, 0]);
  // Rapier's docs: this also counts for everything joined to the body or touching it. Without it a
  // hard crash pushes a wheel up to 7 cm off its hinge for a moment, with it about 1.5 cm.
  body.setAdditionalSolverIterations(4);
  addCollider(
    withMass(RAPIER.ColliderDesc.cuboid(length / 2, height / 2, width / 2), bodyMass, -CAR.massDrop, [
      (bodyMass * (height * height + width * width)) / 12,
      (bodyMass * (length * length + width * width)) / 12,
      (bodyMass * (length * length + height * height)) / 12,
    ]),
    body,
  );

  // The inertia of a real wheel, a cylinder lying along z, so that only the contact is a ball's.
  const alongAxle = (wheelMass * wheelRadius * wheelRadius) / 2;
  const acrossAxle = (wheelMass * (3 * wheelRadius * wheelRadius + wheelWidth * wheelWidth)) / 12;
  const wheels = WHEELS.map(({ x, z }) => {
    const mount: Vec3 = [(x * CAR.wheelbase) / 2, wheelRadius - CAR.rideHeight, (z * CAR.trackWidth) / 2];
    const wheel = addBody(mount);
    addCollider(
      withMass(RAPIER.ColliderDesc.ball(wheelRadius), wheelMass, 0, [acrossAxle, acrossAxle, alongAxle]),
      wheel,
    );
    const anchor = { x: mount[0], y: mount[1], z: mount[2] };
    if (lockedWheels) {
      const joint = RAPIER.JointData.fixed(anchor, NO_TURN, CENTRE, NO_TURN);
      physics.createImpulseJoint(joint, body, wheel, true).setContactsEnabled(false);
      return wheel;
    }
    const [spinX, spinY, spinZ] = turned(rotation, [0, 0, -launchSpeed / wheelRadius]);
    wheel.setAngvel({ x: spinX, y: spinY, z: spinZ }, true);
    const joint = RAPIER.JointData.revolute(anchor, CENTRE, { x: 0, y: 0, z: 1 });
    const hinge = physics.createImpulseJoint(joint, body, wheel, true) as RAPIER.RevoluteImpulseJoint;
    // The wheels sit inside the box of the body, as in the arches of a real car.
    hinge.setContactsEnabled(false);
    if (motorForce > 0) {
      // It always wants the top speed, and the limit on its torque makes the push a steady one.
      hinge.configureMotorVelocity(-CAR.motorTopSpeed / wheelRadius, 10_000);
      hinge.setMotorMaxForce((motorForce / WHEELS.length) * wheelRadius);
    }
    return wheel;
  });
  return [body, ...wheels];
}

/** Locks the wheels of a moving car at the angle they have now. Takes the parts from `addCar`. */
export function lockWheels(physics: RAPIER.World, [body, ...wheels]: readonly RAPIER.RigidBody[]): void {
  for (const wheel of wheels) {
    const hinges: number[] = [];
    physics.impulseJoints.forEachJointHandleAttachedToRigidBody(wheel.handle, (handle) => hinges.push(handle));
    const hinge = physics.getImpulseJoint(hinges[0]!);
    const anchor = hinge.anchor1();
    physics.removeImpulseJoint(hinge, true);

    // How far the wheel has turned about its axle, seen from the body. A hard landing can tilt it
    // a little as well. That part is left out, so the lock holds the wheel straight.
    const [a, b] = [body!.rotation(), wheel.rotation()];
    const z = a.w * b.z - a.z * b.w - a.x * b.y + a.y * b.x;
    const w = a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z;
    const length = Math.sqrt(z * z + w * w);
    const turn = { x: 0, y: 0, z: z / length, w: w / length };
    physics
      .createImpulseJoint(RAPIER.JointData.fixed(anchor, turn, CENTRE, NO_TURN), body!, wheel, true)
      .setContactsEnabled(false);
  }
}

const CENTRE = { x: 0, y: 0, z: 0 };
const NO_TURN = { x: 0, y: 0, z: 0, w: 1 };

function withMass(collider: RAPIER.ColliderDesc, mass: number, centreY: number, [x, y, z]: Vec3) {
  return collider.setMassProperties(mass, { x: 0, y: centreY, z: 0 }, { x, y, z }, NO_TURN);
}

/** Turns `v` by the quaternion `q`, with plain arithmetic so every device gets the same digits. */
export function turned(q: RAPIER.Rotation, [x, y, z]: Vec3): [number, number, number] {
  const a = 2 * (q.y * z - q.z * y);
  const b = 2 * (q.z * x - q.x * z);
  const c = 2 * (q.x * y - q.y * x);
  return [x + q.w * a + q.y * c - q.z * b, y + q.w * b + q.z * a - q.x * c, z + q.w * c + q.x * b - q.y * a];
}
