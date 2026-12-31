import * as THREE from "three";
import type { PlainHall } from "./plain.ts";

/** What the polished floor mirrors, for the programs of everything that lies on it. */
export const MIRROR = {
  mirror: { value: null as THREE.Texture | null },
  /** 1 / width and 1 / height of the picture, how many pictures high one radian is, and how often each pixel looks. */
  mirrorView: { value: new THREE.Vector4() },
  /** How far the mirror image lies below the picture, in heights of the picture. */
  mirrorBelow: { value: 0 },
  /** The relief of the concrete. It is too weak to be seen itself, but it bends the mirror image a little. */
  mirrorBend: { value: null as THREE.Texture | null },
};

/** How large the mirror image is, compared with the picture, and how often each pixel of the floor looks into it. */
export interface MirrorSize {
  readonly share: number;
  readonly looks: number;
}

const MOVE = new THREE.Matrix4();
/** Where the floor meets the wall. */
const BACK_EDGE = { point: new THREE.Vector3(), setX(x: number) { return this.point.set(x, 0, -12); } };
/** Where nothing stands, the floor mirrors the dark roof. */
const DARK = new THREE.Color(0.007, 0.006, 0.0055);

/**
 * The hall upside down below the floor, seen by the same camera. So every pixel of the floor finds its mirror image at
 * its own place in this picture. The hall in it is plain: only what is large, without wires, roof and small things.
 * The picture reaches from the back edge of the floor to far below the window, because the lamps are mirrored there.
 */
export class FloorMirror {
  readonly #target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  readonly #size = new THREE.Vector2();
  readonly #camera = new THREE.PerspectiveCamera();

  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, hall: PlainHall, { share, looks }: MirrorSize): void {
    const { width, height } = renderer.getDrawingBufferSize(this.#size);
    this.#target.setSize(Math.max(1, Math.ceil(width * share)), Math.max(1, Math.ceil(height * share)));
    MIRROR.mirror.value = this.#target.texture;
    MIRROR.mirrorView.value.set(1 / width, 1 / height, camera.projectionMatrix.elements[5]! / 2, looks);
    MIRROR.mirrorBelow.value = this.#aim(camera);
    this.#with(renderer, hall, () => renderer.render(hall.scene, this.#camera));
  }

  /** The same view, but moved down. Returns how far. */
  #aim(camera: THREE.PerspectiveCamera): number {
    this.#camera.copy(camera, false);
    this.#camera.matrixAutoUpdate = this.#camera.matrixWorldAutoUpdate = false;
    const edge = BACK_EDGE.setX(camera.position.x).project(camera).y / 2 + 0.5;
    const below = 1 - THREE.MathUtils.clamp(edge + 0.06, 0.1, 1);
    this.#camera.projectionMatrix.premultiply(MOVE.makeTranslation(0, 2 * below, 0));
    this.#camera.projectionMatrixInverse.copy(this.#camera.projectionMatrix).invert();
    return below;
  }

  /** Builds the programs before the first picture needs them. */
  async prepare(renderer: THREE.WebGLRenderer, camera: THREE.Camera, hall: PlainHall): Promise<void> {
    let done: Promise<unknown> | undefined;
    this.#with(renderer, hall, () => {
      hall.scene.traverse((part) => (part.visible = true));
      done = renderer.compileAsync(hall.scene, camera);
    });
    await done;
  }

  #with(renderer: THREE.WebGLRenderer, hall: PlainHall, work: () => void): void {
    const before = renderer.getRenderTarget();
    hall.show("walls", "duct", "things", "covers", "moving");
    hall.follow();
    hall.scene.scale.y = -1;
    hall.scene.background = DARK;
    renderer.setRenderTarget(this.#target);
    work();
    renderer.setRenderTarget(before);
    hall.scene.scale.y = 1;
  }
}

/**
 * `inFloor( roughness, left )`: the light that the floor mirrors here, where the car leaves this share of the lamps. Rough concrete spreads it, and more so the higher the
 * mirrored thing stands: tyres stay clear, lamps become long soft streaks. Seen from the side the streaks are much
 * longer than wide. `bend` moves the image a little.
 */
export const IN_FLOOR = /* glsl */ `
  uniform sampler2D mirror;
  uniform vec4 mirrorView;
  uniform float mirrorBelow;
  uniform sampler2D mirrorBend;
  vec2 bend = vec2( 0.0 );
  vec3 inFloor( float roughness, float left ) {
    vec2 at = gl_FragCoord.xy * mirrorView.xy + vec2( 0.0, mirrorBelow );
    float rows = float( textureSize( mirror, 0 ).y );
    float high = 10.0 * textureLod( mirror, at, 3.0 ).a;
    float share = high / ( high + cameraPosition.y );
    at += bend * mirrorView.z * share;
    float spread = 1.4 * roughness * roughness * mirrorView.z;
    float far = max( 3.5 * spread * share, 1.0 / rows );
    float level = log2( max( 1.0, 2.0 * far * rows / mirrorView.w ) );
    vec4 sum = vec4( 0.0 );
    for ( int i = 0; i < 12; i ++ ) {
      if ( float( i ) >= mirrorView.w ) break;
      float t = ( 2.0 * float( i ) + 1.0 ) / mirrorView.w - 1.0;
      vec4 one = textureLod( mirror, at + vec2( 0.0, far * t ), level );
      // Something low is hardly spread, so it does not reach pixels far away from it.
      float reach = 3.5 * spread * one.a / ( one.a + 0.1 * cameraPosition.y );
      sum += vec4( one.rgb, 1.0 ) * pow( 1.0 + 12.0 * t * t, - 1.5 ) * clamp( reach / ( far * abs( t ) + 0.0001 ), 0.02, 1.0 );
    }
    // A small part of the light comes from everywhere above, so dark things are never quite black in the floor.
    vec3 haze = textureLod( mirror, at - vec2( 0.0, 0.2 ), log2( rows ) - 2.0 ).rgb;
    return mix( sum.rgb / sum.a, haze * left, 0.35 );
  }
`;
