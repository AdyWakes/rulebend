import type RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { FIXED_STEP } from "./runner.ts";

/** How strongly the air grips one object. */
export interface Drag {
  /** Cd in the drag formula. About 0.47 for a ball and 1.05 for a box facing the wind. */
  readonly coefficient: number;
  /** The area that faces the wind, in m². It stays the same when the object turns. */
  readonly area: number;
}

export interface Air {
  /** In kg/m³. */
  readonly density: number;
  /** In m/s along x. Positive wind blows towards +x, the way a positive gravity angle leans. */
  readonly wind: number;
}

/** The push of the air in newtons: F = 0.5 * rho * Cd * A * |v| * v, with v = wind - velocity. */
export function dragForce(
  { coefficient, area }: Drag,
  mass: number,
  velocity: RAPIER.Vector,
  { density, wind }: Air,
): RAPIER.Vector {
  const x = wind - velocity.x;
  const y = -velocity.y;
  const z = -velocity.z;
  // Not Math.hypot, which may differ in the last digits between browsers. Math.sqrt may not.
  const speed = Math.sqrt(x * x + y * y + z * z);
  // mass / FIXED_STEP is the force that matches the wind in exactly one step. Any more would
  // throw the object past the wind speed, and it would swing back harder on every step.
  const forcePerSpeed = Math.min(0.5 * density * coefficient * area * speed, mass / FIXED_STEP);
  return { x: forcePerSpeed * x, y: forcePerSpeed * y, z: forcePerSpeed * z };
}

/** Replaces last step's air force on a body with the one for this step. */
export function applyDrag(body: RAPIER.RigidBody, drag: Drag, mass: number, air: Air): void {
  // Rapier keeps a force until it is cleared, so without this they would add up.
  body.resetForces(false);
  // Wind has to wake the body on every step. Otherwise Rapier puts a ball that a light breeze
  // is still speeding up to sleep, and it stops dead. Still air only slows things down, so
  // there objects may rest.
  body.addForce(dragForce(drag, mass, body.linvel(), air), air.wind !== 0);
}
