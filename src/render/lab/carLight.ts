import * as THREE from "three";
import { LightProbeGridWebGL } from "three/addons/lighting/LightProbeGridWebGL.js";
import { CAR } from "../../sim/car.ts";
import { LAMP, LAMP_ON_FLOOR, type Lamp } from "./lamps.ts";

/** Where the light around the car is measured: the 96 places of "light_probes" in lightmaps.json, along the lane and up to 4 m high. */
export const PLACES = { size: [24, 4.9333, 6], count: [12, 4, 2], middle: [5, 2.15, 0] } as const;

/** The measured light, for the programs of all things that move. */
export const AROUND = {
  aroundLight: { value: null as THREE.Texture | null },
  aroundFrom: { value: new THREE.Vector3() },
  aroundTo: { value: new THREE.Vector3() },
  aroundCount: { value: new THREE.Vector3() },
};

/** Measures the light that comes from everywhere, once. `scene` is the hall with its lamps, without the car. */
export function measureLight(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
  const grid = new LightProbeGridWebGL(...PLACES.size, ...PLACES.count);
  grid.position.set(...PLACES.middle);
  // Some graphics drivers complain about a loop in the programs of Three.js that is right.
  const { checkShaderErrors } = renderer.debug;
  renderer.debug.checkShaderErrors = false;
  grid.bake(renderer, scene, { cubemapSize: 32, near: 0.05, far: 100 });
  renderer.debug.checkShaderErrors = checkShaderErrors;
  AROUND.aroundLight.value = grid.texture;
  AROUND.aroundFrom.value.copy(grid.boundingBox.min);
  AROUND.aroundTo.value.copy(grid.boundingBox.max);
  AROUND.aroundCount.value.copy(grid.resolution);
}

const { lightprobes_pars_fragment: READ } = THREE.ShaderChunk;
const [begin, end] = [READ.indexOf("vec3 getLightProbeGridIrradiance("), READ.lastIndexOf("#endif")];
if (begin < 0 || end < begin) throw new Error("Three.js has changed its light probes");

/** `lightAt( place, normal )`: the light of the grid. Only the car asks for it, so the grid is no part of the scene. */
export const GRID = /* glsl */ `
  uniform highp sampler3D aroundLight;
  uniform vec3 aroundFrom;
  uniform vec3 aroundTo;
  uniform vec3 aroundCount;
  ${READ.slice(begin, end)}
  vec3 lightAt( vec3 place, vec3 normal ) {
    return getLightProbeGridIrradiance( aroundLight, aroundFrom, aroundTo, aroundCount, place, normal );
  }
`;

/** The floor around the car that is worked out, in metres, and its pixels. */
const [LONG, WIDE] = [6.4, 4.4];
const [COLUMNS, ROWS] = [256, 176];
/** The middle of the car at each stop, in metres. The shadow changes as the car passes below the lamps. */
const STOPS = { first: -3, step: 4, count: 6 } as const;
/** Places along each lamp, because a long lamp gives a soft shadow. Far away, further than this, two are enough. */
const ALONG = { near: 5, far: 2, from: 9 } as const;

/**
 * The shadow of the car on the floor: which part of the light of all real lamps the car takes away. It is worked out
 * once, for six places of the car, and is mixed between them. So it costs nothing while the car moves.
 */
export const CAR_SHADOW = {
  carShadow: { value: null as THREE.Texture | null },
  /** The middle of the car, the place in the picture, and the strength. */
  carShadowAt: { value: new THREE.Vector3() },
};

/** `car` is the body and its wheels, in the order of `carIds`. */
export function makeCarShadow(renderer: THREE.WebGLRenderer, car: readonly THREE.Object3D[], lamps: readonly Lamp[]): void {
  const target = new THREE.WebGLRenderTarget(COLUMNS, ROWS * STOPS.count, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false });
  const shape = new THREE.WebGLRenderTarget(COLUMNS, ROWS, { depthBuffer: false });
  const uniforms = { lamp: { value: new THREE.Vector3() }, watts: { value: 0 }, middle: { value: 0 }, shape: { value: shape.texture } };
  // Every corner of the car goes along the ray of light until it hits the floor.
  const onFloor = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    vertexShader: /* glsl */ `
      uniform vec3 lamp;
      uniform float middle;
      void main() {
        vec3 place = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
        place.x += middle;
        vec3 hit = lamp + ( place - lamp ) * lamp.y / ( lamp.y - max( place.y, 0.0 ) );
        gl_Position = vec4( ( hit.x - middle ) * ${(2 / LONG).toFixed(5)}, - hit.z * ${(2 / WIDE).toFixed(5)}, 0.0, 1.0 );
      }`,
    fragmentShader: "void main() { gl_FragColor = vec4( 1.0 ); }",
  });
  // Red: the light that is taken away. Green: all light.
  const adding = new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
    fragmentShader: /* glsl */ `
      uniform vec3 lamp;
      uniform float watts;
      uniform float middle;
      uniform sampler2D shape;
      varying vec2 at;
      ${LAMP_ON_FLOOR}
      void main() {
        float light = lampOnFloor( lamp, watts, vec2( middle + ( at.x - 0.5 ) * ${LONG.toFixed(3)}, ( 0.5 - at.y ) * ${WIDE.toFixed(3)} ) );
        gl_FragColor = vec4( texture2D( shape, at ).r * light, light, 0.0, 1.0 );
      }`,
  });
  const [shapes, quads] = [new THREE.Scene(), new THREE.Scene()];
  quads.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), adding));
  quads.children[0]!.frustumCulled = false;
  const [front, side] = [CAR.wheelbase / 2, CAR.trackWidth / 2];
  const places = [[0, CAR.rideHeight, 0], ...[front, -front].flatMap((x) => [-side, side].map((z) => [x, CAR.wheelRadius, z]))] as [number, number, number][];
  car.forEach((part, i) => {
    part.updateWorldMatrix(true, true);
    // The files give some parts a size, and the game never changes it. So only the place and the turn are taken away.
    const [at, turn] = [new THREE.Vector3(), new THREE.Quaternion()];
    part.matrixWorld.decompose(at, turn, new THREE.Vector3());
    const toPart = new THREE.Matrix4().compose(at, turn, new THREE.Vector3(1, 1, 1)).invert();
    part.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh) || !/paint|bumper|tyre|wheel/.test((mesh.material as THREE.Material).name)) return;
      const copy = new THREE.Mesh(mesh.geometry as THREE.BufferGeometry, onFloor);
      copy.matrixAutoUpdate = copy.frustumCulled = false;
      copy.matrixWorldNeedsUpdate = true;
      copy.matrix.multiplyMatrices(toPart, mesh.matrixWorld).premultiply(new THREE.Matrix4().makeTranslation(...places[i]!));
      shapes.add(copy);
    });
  });
  // Its floor and its inside are only a box here, so that no light falls through the windows and out again below.
  const inside = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.62, 1.5).translate(0, CAR.rideHeight - 0.2, 0), onFloor);
  inside.frustumCulled = false;
  shapes.add(inside);
  const camera = new THREE.Camera();
  const { autoClear } = renderer;
  const before = renderer.getRenderTarget();
  const clear = { color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(target);
  renderer.clear();
  for (let stop = 0; stop < STOPS.count; stop++) {
    uniforms.middle.value = STOPS.first + stop * STOPS.step;
    target.viewport.set(0, stop * ROWS, COLUMNS, ROWS);
    target.scissor.copy(target.viewport);
    target.scissorTest = true;
    for (const { x, z, watts, coverWatts } of lamps) {
      const count = Math.hypot(x - uniforms.middle.value, z) < ALONG.from ? ALONG.near : ALONG.far;
      uniforms.watts.value = (watts + coverWatts) / count;
      for (let i = 0; i < count; i++) {
        uniforms.lamp.value.set(x + ((i + 0.5) / count - 0.5) * LAMP.length, LAMP.height, z);
        renderer.setRenderTarget(shape);
        renderer.clear();
        renderer.render(shapes, camera);
        renderer.setRenderTarget(target);
        renderer.render(quads, camera);
      }
    }
  }
  renderer.setRenderTarget(before);
  renderer.autoClear = autoClear;
  renderer.setClearColor(clear.color, clear.alpha);
  shape.dispose();
  onFloor.dispose();
  adding.dispose();
  inside.geometry.dispose();
  (quads.children[0] as THREE.Mesh).geometry.dispose();
  CAR_SHADOW.carShadow.value = target.texture;
}

/** Where the middle of the car is. */
export function moveCarShadow(x: number): void {
  CAR_SHADOW.carShadowAt.value.set(x, THREE.MathUtils.clamp((x - STOPS.first) / STOPS.step, 0, STOPS.count - 1), 1);
}

/** `leftByCar( place )`: how much of the light on the floor the car leaves. A little always gets below it from the sides. */
export const SHADOW = /* glsl */ `
  uniform sampler2D carShadow;
  uniform vec3 carShadowAt;
  float takenByCar( vec2 at, float stop ) {
    vec2 light = textureLod( carShadow, vec2( at.x, ( stop + clamp( at.y, ${(0.5 / ROWS).toFixed(5)}, ${(1 - 0.5 / ROWS).toFixed(5)} ) ) / ${STOPS.count.toFixed(1)} ), 0.0 ).rg;
    return light.r / max( light.g, 0.0001 );
  }
  float leftByCar( vec3 place ) {
    vec2 at = vec2( place.x - carShadowAt.x, - place.z ) / vec2( ${LONG.toFixed(3)}, ${WIDE.toFixed(3)} );
    vec2 inside = 1.0 - smoothstep( 0.4, 0.5, abs( at ) );
    if ( carShadowAt.z * inside.x * inside.y <= 0.0 ) return 1.0;
    float stop = min( floor( carShadowAt.y ), ${(STOPS.count - 2).toFixed(1)} );
    return 1.0 - 0.97 * inside.x * inside.y * mix( takenByCar( at + 0.5, stop ), takenByCar( at + 0.5, stop + 1.0 ), carShadowAt.y - stop );
  }
`;
