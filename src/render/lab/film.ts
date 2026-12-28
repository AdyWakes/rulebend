import * as THREE from "three";

/**
 * The lamps give a warm light, and the camera in Blender takes light of 5050 K (tint 4) for white, as a real one
 * would. These numbers turn its white point (1.1905, 0.9680, 0.7562) into 1, 1, 1 (Bradford). Column by column.
 */
const WHITE_BALANCE = [0.93554, 0.00504, 0.00704, -0.1052, 1.03098, 0.02448, -0.01582, -0.00522, 1.28006];

/** What a grey surface looks like in this light, before the camera: linear, not sRGB. */
export const WARM = new THREE.Color(1.1905, 0.968, 0.7562);

// This is the place that Three.js keeps free for a film of one's own. Nothing else in the game uses it.
const EMPTY = "vec3 CustomToneMapping( vec3 color ) { return color; }";
if (!THREE.ShaderChunk.tonemapping_pars_fragment.includes(EMPTY)) throw new Error("Three.js has changed its tone mapping");
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  EMPTY,
  `vec3 CustomToneMapping( vec3 color ) { return AgXToneMapping( mat3( ${WHITE_BALANCE.map((value) => value.toFixed(5)).join(", ")} ) * color ); }`,
);

/** White balance, then AgX: the same steps as in the Blender pictures. */
export const LAB_FILM = THREE.CustomToneMapping;
