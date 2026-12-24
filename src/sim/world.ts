import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { CAR, addCar, carIds, type CarOptions } from "./car.ts";
import { applyDrag, type Drag } from "./forces.ts";
import { toValue, type Settings } from "./params.ts";
import { FIXED_STEP } from "./runner.ts";

/** Metres, y is up. */
export type Vec3 = readonly [x: number, y: number, z: number];

interface ObjectBase {
  /** Unique within the mission. */
  readonly id: string;
  /** Centre of the object. */
  readonly position: Vec3;
  /**
   * Quaternion. Write the finished numbers in the mission file: Math.sin and Math.cos can
   * give different digits on different devices.
   */
  readonly rotation?: readonly [x: number, y: number, z: number, w: number];
  /** In kg. An object without a mass is fixed in place. */
  readonly mass?: number;
  /** Speed at the start, in m/s. */
  readonly velocity?: Vec3;
  /** An object without it ignores air and wind. */
  readonly drag?: Drag;
  /**
   * Continuous collision detection against other moving objects, for anything quick or small
   * enough to skip through them between two steps. Fixed objects always stop everything.
   * Mark only the quick one: Rapier lets two marked objects skip through each other.
   */
  readonly fast?: boolean;
}

export type MissionObject = ObjectBase &
  (
    | { readonly type: "box"; /** Full size, not half. */ readonly size: Vec3 }
    | {
        readonly type: "ball";
        readonly radius: number;
        /** A thin shell, which is harder to spin: inertia 2/3 m r² instead of 2/5 m r². */
        readonly hollow?: boolean;
      }
    /** Stands upright along y until it is rotated. */
    | { readonly type: "cylinder"; readonly radius: number; readonly height: number }
    /**
     * A fixed surface to roll on, such as a hill with a curve. Never build one from boxes: a ball
     * catches on every joint and loses about half its jump. See limit 6 in PLAN.md section 14.
     */
    | {
        readonly type: "track";
        /**
         * The line of the surface seen from the side, relative to `position`. It must run towards
         * +x, because only its upper side is solid. Turn a curve by at most about 0.25° per point:
         * each corner takes a little speed.
         */
        readonly profile: readonly (readonly [x: number, y: number])[];
        /** Full size along z. */
        readonly width: number;
        readonly mass?: never;
      }
    /**
     * A box body on four wheels, facing +x, always the same size and weight. `position` is the
     * middle of the body, which is `CAR.rideHeight` above the ground. Drag acts on the body.
     */
    | ({
        readonly type: "car";
        readonly mass?: never;
        readonly velocity?: never;
        readonly fast?: never;
      } & CarOptions)
  );

export interface Mission {
  readonly objects: readonly MissionObject[];
}

/** Loads the physics engine. Await it once before creating a SimWorld. */
export function loadPhysics(): Promise<void> {
  return RAPIER.init();
}

/**
 * A mission turned into a running physics world. The same mission, settings and number of
 * steps always give the same result. Call `free` when done with it, because the garbage
 * collector cannot see the memory Rapier uses.
 */
export class SimWorld {
  readonly #mission: Mission;
  #values: PhysicalValues;
  #physics: RAPIER.World;
  #bodies: ReadonlyMap<string, RAPIER.RigidBody>;

  constructor(mission: Mission, settings: Settings) {
    this.#mission = mission;
    this.#values = physicalValues(settings);
    [this.#physics, this.#bodies] = build(mission, this.#values);
  }

  /** The Rapier world. `reset` replaces it, so do not hold on to it. */
  get physics(): RAPIER.World {
    return this.#physics;
  }

  /**
   * Every object by id, in mission order. A car's four wheels follow it under the names in
   * `carIds`. `reset` replaces them all, so do not hold on to them.
   */
  get bodies(): ReadonlyMap<string, RAPIER.RigidBody> {
    return this.#bodies;
  }

  /** Advances by exactly one fixed step. */
  step(): void {
    for (const object of this.#mission.objects) {
      const body = this.#bodies.get(object.id);
      const mass = object.type === "car" ? CAR.bodyMass : object.mass;
      if (body && object.drag && mass !== undefined) applyDrag(body, object.drag, mass, this.#values.air);
    }
    this.#physics.step();
  }

  /** Changes the sliders, also while objects are moving, touching or asleep. */
  setSettings(settings: Settings): void {
    this.#values = physicalValues(settings);
    const { gravity, friction, bounciness } = this.#values;
    this.#physics.gravity = gravity;
    this.#physics.forEachCollider((collider) => {
      collider.setFriction(friction);
      collider.setRestitution(bounciness);
      // Rapier 0.21 keeps the old values in any contact that is not moving, so a parked
      // crate would ignore the slider for good. Switching the collider off and on makes it
      // work the contact out again. https://github.com/dimforge/rapier/issues/1091
      collider.setEnabled(false);
      collider.setEnabled(true);
    });
    this.#physics.forEachRigidBody((body) => body.wakeUp());
  }

  /** Puts every object back at its start. Keeps the slider values. */
  reset(): void {
    this.free();
    [this.#physics, this.#bodies] = build(this.#mission, this.#values);
  }

  /** Releases Rapier's memory. The world cannot be used, or reset, after this. */
  free(): void {
    this.#physics.free();
  }
}

function build(
  { objects }: Mission,
  { gravity, friction, bounciness }: PhysicalValues,
): [RAPIER.World, ReadonlyMap<string, RAPIER.RigidBody>] {
  // Everything that can throw comes before the world exists, so nothing is left unfreed.
  const ids = new Set<string>();
  for (const id of objects.flatMap(({ id, type }) => (type === "car" ? carIds(id) : id))) {
    if (ids.has(id)) throw new Error(`Two objects have the id "${id}"`);
    ids.add(id);
  }

  const physics = new RAPIER.World(gravity);
  physics.timestep = FIXED_STEP;
  // Rapier stops a fast object where it first touches something and, by default, drops the rest
  // of that step. A ball in a curve touches all the time, so it fell behind while gravity went on
  // pulling, and came out with far too much or too little energy. A second pass plays the rest.
  physics.maxCcdSubsteps = 2;

  // Always in mission order, because Rapier's result depends on the order of creation.
  const bodies = new Map<string, RAPIER.RigidBody>();
  // Both sides of a contact always hold the slider value, and Min returns one of the two
  // unchanged. So the value used in the contact is exactly the slider value.
  const addCollider = (desc: RAPIER.ColliderDesc, body: RAPIER.RigidBody) => {
    desc
      .setFriction(friction)
      .setRestitution(bounciness)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Min);
    physics.createCollider(desc, body);
  };
  for (const object of objects) {
    if (object.type === "car") {
      const parts = addCar(physics, object.position, unitRotation(object), object, addCollider);
      carIds(object.id).forEach((id, i) => bodies.set(id, parts[i]!));
      continue;
    }
    const body = physics.createRigidBody(bodyDesc(object));
    const collider = colliderDesc(object);
    if (object.type === "ball" && object.hollow && object.mass !== undefined) {
      const inertia = (2 / 3) * object.mass * object.radius * object.radius;
      collider.setMassProperties(
        object.mass,
        { x: 0, y: 0, z: 0 },
        { x: inertia, y: inertia, z: inertia },
        { x: 0, y: 0, z: 0, w: 1 },
      );
    } else if (object.mass !== undefined) {
      collider.setMass(object.mass);
    }
    addCollider(collider, body);
    bodies.set(object.id, body);
  }
  return [physics, bodies];
}

/** Rapier bends the shape if the length is not exactly 1, and typed digits are rounded. */
function unitRotation({ rotation: [x, y, z, w] = [0, 0, 0, 1] }: MissionObject): RAPIER.Rotation {
  const length = Math.sqrt(x * x + y * y + z * z + w * w);
  return { x: x / length, y: y / length, z: z / length, w: w / length };
}

function bodyDesc(object: MissionObject): RAPIER.RigidBodyDesc {
  const { position, mass, velocity, fast = false } = object;
  // Rapier puts anything slower than about 0.1 m/s to sleep after half a second, even a ball
  // that has just begun to fall in low gravity, which then hangs in the air. So nothing sleeps.
  const desc =
    mass === undefined
      ? RAPIER.RigidBodyDesc.fixed()
      : RAPIER.RigidBodyDesc.dynamic().setCanSleep(false);
  desc.setTranslation(...position).setRotation(unitRotation(object)).setCcdEnabled(fast);
  if (velocity) desc.setLinvel(...velocity);
  return desc;
}

function colliderDesc(object: Exclude<MissionObject, { type: "car" }>): RAPIER.ColliderDesc {
  switch (object.type) {
    case "box": {
      const [x, y, z] = object.size;
      return RAPIER.ColliderDesc.cuboid(x / 2, y / 2, z / 2);
    }
    case "ball":
      return RAPIER.ColliderDesc.ball(object.radius);
    case "cylinder":
      return RAPIER.ColliderDesc.cylinder(object.height / 2, object.radius);
    case "track": {
      // Two vertices per point, one on each side, and two triangles between neighbours.
      const z = object.width / 2;
      const vertices = object.profile.flatMap(([x, y]) => [x, y, z, x, y, -z]);
      const triangles = object.profile.slice(1).flatMap((_, i) => {
        const a = 2 * i;
        return [a, a + 2, a + 1, a + 1, a + 2, a + 3];
      });
      // Without the flag a ball catches on the edges between the triangles as well.
      return RAPIER.ColliderDesc.trimesh(
        new Float32Array(vertices),
        new Uint32Array(triangles),
        RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
      );
    }
  }
}

type PhysicalValues = ReturnType<typeof physicalValues>;

/** The slider values in real units. Throws on anything that is not an allowed step. */
function physicalValues(settings: Settings) {
  const strength = toValue("gravity", settings.gravity);
  const angle = toValue("gravityAngle", settings.gravityAngle);
  return {
    // A positive angle swings gravity from straight down towards +x.
    gravity: {
      x: strength * sinDegrees(angle),
      y: -strength * sinDegrees(90 - Math.abs(angle)), // cosine
      z: 0,
    },
    friction: toValue("friction", settings.friction),
    bounciness: toValue("bounciness", settings.bounciness),
    air: { density: toValue("airDensity", settings.airDensity), wind: toValue("wind", settings.wind) },
  };
}

/**
 * Sine for -90 to 90 degrees. Math.sin may differ in the last digits between browsers, which
 * would break share links. Plain arithmetic may not, so this adds up the Taylor series.
 */
function sinDegrees(degrees: number): number {
  const x = (degrees * Math.PI) / 180;
  let term = x;
  let sum = x;
  for (let n = 2; n <= 24; n += 2) {
    term *= (-x * x) / (n * (n + 1));
    sum += term;
  }
  return sum;
}
