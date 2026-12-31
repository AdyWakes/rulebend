import * as THREE from "three";
import { AROUND, CAR_SHADOW, GRID, SHADOW } from "./carLight.ts";
import { IN_FLOOR, MIRROR } from "./mirror.ts";
import { IN_BOX } from "./surroundings.ts";

type Shader = THREE.WebGLProgramParametersWithUniforms;
type Standard = THREE.MeshStandardMaterial;

/**
 * What only Medium and High show is behind this word in the programs, so Low stays as it is and costs nothing more.
 * Both programs of a material are kept, so going back is quick.
 */
export function setRich(material: THREE.Material, isRich: boolean): void {
  const defines = (material.defines ??= {});
  if (isRich) defines.RICH = "";
  else delete defines.RICH;
  material.needsUpdate = true;
}

/** The place of a pixel in the hall. */
const PLACE = "( cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz )";

export function put(source: string, at: string, code: string): string {
  if (!source.includes(at)) throw new Error(`Three.js has no "${at}" any more`);
  return source.replace(at, () => code);
}

const INTO_HALL = "reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );";

/** On Medium and High the mirror image of the hall is at its right place wherever the car is. The duct has its own. */
function mirrorHall(shader: Shader): void {
  const reading = put(THREE.ShaderChunk.envmap_physical_pars_fragment, INTO_HALL, `${INTO_HALL}\n#if defined( RICH ) && ! defined( IS_DUCT )\nreflectVec = inBox( ${PLACE}, reflectVec );\n#endif`);
  shader.fragmentShader = put(shader.fragmentShader, "#include <envmap_physical_pars_fragment>", `#ifdef RICH\n${IN_BOX}\n#endif\n${reading}`);
}

/** The lights of the scene are only for the car and the sled: all other light is in the light maps. */
const NO_LAMPS = THREE.ShaderChunk.lights_fragment_begin
  .replace(/NUM_(?:DIR|SUN|POINT|SPOT|RECT_AREA|HEMI)_LIGHTS\b/g, "0")
  .replace("getAmbientLightIrradiance( ambientLightColor )", "vec3( 0.0 )");

/**
 * All diffuse light comes from the map. Reflections come from the simple surroundings and are as strong as
 * the light at this place, or dark corners would shine.
 */
const BAKED = /* glsl */ `
  vec3 baked = texture2D( lightMap, vLightMapUv ).rgb;
  baked = mix( baked, max( baked, vec3( 0.13, 0.105, 0.08 ) ), lightBehindProps * ( 1.0 - smoothstep( 0.0, 0.05, baked.g ) ) );
  float left = 1.0;
  #if defined( RICH ) && ! defined( IS_METAL )
    left = leftByCar( PLACE );
    baked *= left;
  #endif
  irradiance += baked * lightMapIntensity;
  #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
    // Metal has only reflections. In the shade it still mirrors the lamps.
    float lit = mix( clamp( dot( baked, vec3( 0.3, 0.5, 0.2 ) ) / BRIGHT, 0.0, 1.0 ), 1.0, metalnessFactor );
    #if defined( RICH ) && defined( IS_METAL )
      // The sheets of the roof hang above the lamps, and what they mirror is as dark as they are.
      if ( IS_METAL == 1 ) lit *= 1.0 - 0.98 * smoothstep( 8.0, 8.8, PLACE.y );
      #ifdef IS_DUCT
        lit *= 0.78; // dust on the metal, by eye beside the Blender picture
      #endif
    #endif
    // Light that a surface mirrors cannot come out of its colour too.
    vec3 mirrored = EnvironmentBRDF( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness );
    irradiance *= 1.0 - max( mirrored.r, max( mirrored.g, mirrored.b ) );
    #if defined( RICH ) && ! defined( IS_METAL )
      radiance += inFloor( material.roughness, left );
    #else
      radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * lit;
    #endif
  #endif
`;

/**
 * Behind a door or a cabinet the light map is black. As long as these small things are missing, this is 1, and such
 * places on the walls and the floor get as much light as those around them.
 */
export const LIGHT_BEHIND_PROPS = { value: 1 };

/** From this light on, as on the walls, reflections are at full strength. */
const BRIGHT = "0.2";

/** Copies of a mesh share their places in the light map, and each one moves them by its own offset. */
export function placeInLightMap(shader: Shader): void {
  shader.vertexShader = put(shader.vertexShader, "#include <common>", "#include <common>\n#ifdef USE_INSTANCING\n attribute vec2 _LIGHT_OFFSET;\n#endif");
  shader.vertexShader = put(
    shader.vertexShader,
    "#include <uv_vertex>",
    `#include <uv_vertex>
    #ifdef USE_INSTANCING
      vLightMapUv += _LIGHT_OFFSET;
    #endif
    vLightMapUv.y = 1.0 - vLightMapUv.y; // the files count from the top, and EXRLoader from the bottom`,
  );
}

function bake(shader: Shader, hasPropsBefore: boolean): void {
  placeInLightMap(shader);
  mirrorHall(shader);
  shader.uniforms.lightBehindProps = hasPropsBefore ? LIGHT_BEHIND_PROPS : { value: 0 };
  Object.assign(shader.uniforms, CAR_SHADOW, MIRROR);
  shader.fragmentShader = put(shader.fragmentShader, "#include <common>", `#include <common>\nuniform float lightBehindProps;\n#ifdef RICH\n${SHADOW}\n${IN_FLOOR}\n#endif`);
  shader.fragmentShader = put(shader.fragmentShader, "#include <lights_fragment_begin>", NO_LAMPS);
  shader.fragmentShader = put(shader.fragmentShader, "#include <lights_fragment_maps>", BAKED.replace("BRIGHT", BRIGHT).replaceAll("PLACE", PLACE));
}

/** A surface of the hall: lit by its light map alone. Walls and floor have props before them, see above. */
export function hallMaterial(from: Standard, light: THREE.Texture, intensity: number, hasPropsBefore: boolean): Standard {
  const material = from.clone();
  material.lightMap = light;
  material.lightMapIntensity = intensity;
  material.onBeforeCompile = (shader) => bake(shader, hasPropsBefore);
  if (material.metalness > 0) (material.defines ??= {}).IS_METAL = material.name === "duct_steel" ? 0 : 1;
  if (material.name === "duct_steel") material.defines!.IS_DUCT = "";
  material.customProgramCacheKey = () => "hall";
  return material;
}

/** How a piece of the floor lies in its light map: this many times x and z, and then moved. It begins at `from`. */
export interface FloorPiece {
  readonly from: number;
  readonly scale: number;
  readonly move: readonly [number, number];
}

/** Paint on the floor that can lie anywhere, so it finds its light by its place in the hall. */
export function paintMaterial(color: number, light: THREE.Texture, intensity: number, [first, second]: readonly [FloorPiece, FloorPiece]): Standard {
  const material = hallMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.7, transparent: true, depthWrite: false }), light, intensity, true);
  material.onBeforeCompile = (shader) => {
    bake(shader, true);
    const at = ({ scale, move }: FloorPiece) => `place * ${scale.toFixed(6)} + vec2( ${move.map((value) => value.toFixed(6)).join(", ")} )`;
    shader.vertexShader = put(shader.vertexShader, "vLightMapUv.y = 1.0 - vLightMapUv.y;", `vec2 place = ( modelMatrix * vec4( position, 1.0 ) ).xz;
    vLightMapUv = place.x < ${second.from.toFixed(3)} ? ${at(first)} : ${at(second)};
    vLightMapUv.y = 1.0 - vLightMapUv.y;`);
  };
  material.customProgramCacheKey = () => "paint";
  return material;
}

/** The pictures of the floor, by the names in lab.json. */
export type FloorTextures = Readonly<Record<"a_color" | "a_orm" | "b_color" | "b_orm" | "hall" | "slab" | "lane", THREE.Texture>>;

/**
 * Two kinds of concrete, mixed by a mask, with the joints of the slabs and the marks of use on top. The
 * formula is the one of the Blender file, see "floor" in lab.json. x and y are those of Blender: y is -z.
 * Its relief is left out: with a strength of 0.04 nobody sees it, and it costs time on every pixel of the floor.
 */
export function floorMaterial(from: Standard, light: THREE.Texture, intensity: number, textures: FloorTextures): Standard {
  const material = hallMaterial(from, light, intensity, true);
  material.map = material.normalMap = material.roughnessMap = material.metalnessMap = null;
  material.color.set(0xffffff);
  material.metalness = 0;
  delete material.defines!.IS_METAL;
  material.onBeforeCompile = (shader) => {
    bake(shader, true);
    colorFloor(shader, textures);
    shader.fragmentShader = put(
      shader.fragmentShader,
      "#include <roughnessmap_fragment>",
      `float roughnessFactor = clamp( mix( floorAt( floor_a_orm, uvA ).g, floorAt( floor_b_orm, uvB ).g, hall.r )
        + ( hall.g - 0.5 ) * 0.36 + ( slab.g - 0.5 ) * 0.5 + ( lane.g - 0.5 ) * 0.6, 0.18, 0.45 );
      #ifdef RICH
        bend = ( floorAt( mirrorBend, uvA ).xy * 2.0 - 1.0 ) * 0.03;
      #endif`,
    );
  };
  material.userData.textures = textures;
  material.customProgramCacheKey = () => "floor";
  return material;
}

const TURN = THREE.MathUtils.degToRad(31);

export function colorFloor(shader: Shader, textures: FloorTextures): void {
  for (const [name, value] of Object.entries(textures)) shader.uniforms[`floor_${name}`] = { value };
  shader.vertexShader = put(shader.vertexShader, "#include <common>", "#include <common>\nvarying vec2 vFloor;");
  shader.vertexShader = put(shader.vertexShader, "#include <begin_vertex>", "#include <begin_vertex>\nvFloor = vec2( position.x, - position.z );");
  const names = Object.keys(textures).map((name) => `uniform sampler2D floor_${name};`).join("\n");
  shader.fragmentShader = put(shader.fragmentShader, "#include <common>", `#include <common>\nvarying vec2 vFloor;\n${names}\nvec4 floorAt( sampler2D picture, vec2 uv ) { return texture2D( picture, vec2( uv.x, 1.0 - uv.y ) ); }`);
  shader.fragmentShader = put(
    shader.fragmentShader,
    "#include <map_fragment>",
    `vec2 uvA = vFloor / 3.0;
    vec2 uvB = mat2( ${Math.cos(TURN)}, ${Math.sin(TURN)}, ${-Math.sin(TURN)}, ${Math.cos(TURN)} ) * ( vFloor / 3.7 );
    vec4 hall = floorAt( floor_hall, ( vFloor + vec2( 30.0, 14.0 ) ) / vec2( 90.0, 26.0 ) );
    vec4 slab = floorAt( floor_slab, vec2( vFloor.x, vFloor.y + 3.5 ) / 6.0 );
    vec4 lane = floorAt( floor_lane, ( vFloor + vec2( 6.0, 14.0 ) ) / vec2( 22.0, 26.0 ) );
    diffuseColor.rgb *= mix( floorAt( floor_a_color, uvA ).rgb, floorAt( floor_b_color, uvB ).rgb, hall.r ) * slab.r * lane.r * ( hall.b * 1.5 + 0.25 );`,
  );
}

/**
 * Glass without a second look through it: the picture behind gets a little darker, and the reflection is put on
 * top. Usual blending would weaken the reflection as much as the glass itself.
 */
export function glassMaterial(from: Standard, through: number): Standard {
  const material = from.clone();
  Object.assign(material, { transparent: true, depthWrite: false, opacity: 1 - through, premultipliedAlpha: true, side: THREE.FrontSide });
  material.onBeforeCompile = (shader) => {
    mirrorHall(shader);
    // Three.js blurs what curved surfaces mirror, against flicker. On these small windows no lamp would be left of it.
    shader.fragmentShader = put(shader.fragmentShader, "#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n#ifdef RICH\n material.roughness = roughnessFactor;\n#endif");
    // The reflection is there at full strength. Only the dirt film counts by how much of it there is.
    shader.fragmentShader = put(shader.fragmentShader, "#include <premultiplied_alpha_fragment>", "");
    shader.fragmentShader = put(
      shader.fragmentShader,
      "#include <opaque_fragment>",
      `float flat_ = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 5.0 );
      float covers = mix( diffuseColor.a, 1.0, flat_ );
      gl_FragColor = vec4( totalSpecular + totalDiffuse * diffuseColor.a, covers );`,
    );
    // The canvas adds finished colours, and there a faint reflection would look much too bright. So this is the
    // step that it makes on a grey behind the glass.
    shader.fragmentShader = put(shader.fragmentShader, "#include <tonemapping_fragment>", "");
    shader.fragmentShader = put(
      shader.fragmentShader,
      "#include <colorspace_fragment>",
      `#ifdef TONE_MAPPING
        vec3 behind = vec3( 0.14, 0.12, 0.1 );
        gl_FragColor.rgb = linearToOutputTexel( vec4( toneMapping( behind + gl_FragColor.rgb ), 1.0 ) ).rgb - linearToOutputTexel( vec4( toneMapping( behind ), 1.0 ) ).rgb;
      #endif`,
    );
  };
  material.customProgramCacheKey = () => "glass";
  return material;
}

/** Low has no measured light around the car. The lamps shine on it more than their covers show, so this is by eye. */
const CAR_LIGHT = "2.7";

/**
 * Light around the car comes from everywhere, also from where the car itself is in the way. So its underside, and
 * everything behind its paint and glass, gets less of it. Places are seen from the middle of the car.
 */
export function carMaterial(from: Standard, isBody: boolean): Standard {
  const material = from.clone();
  // Some small parts of the car were made inside out, such as the strips on its doors. Blender shows both sides.
  Object.assign(material, { side: THREE.DoubleSide, forceSinglePass: true });
  if (!isBody) {
    material.onBeforeCompile = (shader) => lightAround(shader, from.name.startsWith("car_"));
    material.customProgramCacheKey = () => (from.name.startsWith("car_") ? "car wheel" : "sled");
    return material;
  }
  const isOutside = ["car_paint", "car_bumper", "car_decals"].includes(from.name);
  material.onBeforeCompile = (shader) => {
    lightAround(shader);
    shader.vertexShader = put(shader.vertexShader, "#include <common>", "#include <common>\nvarying vec3 vOnCar;");
    shader.vertexShader = put(shader.vertexShader, "#include <begin_vertex>", "#include <begin_vertex>\nvOnCar = position;");
    shader.fragmentShader = put(shader.fragmentShader, "#include <common>", "#include <common>\nvarying vec3 vOnCar;");
    shader.fragmentShader = put(
      shader.fragmentShader,
      AFTER_LIGHT,
      `// Behind its glass the car is dark. The simple light of Low is weaker there already.
      #ifdef RICH
        // Through the windscreen more of it falls on the dashboard.
        #define INSIDE ( 0.92 - 0.35 * smoothstep( 0.3, 0.8, vOnCar.x ) )
      #else
        #define INSIDE 0.8
      #endif
      float hidden = 0.6 * ( 1.0 - smoothstep( -0.62, -0.2, vOnCar.y ) );
      ${isOutside ? "" : "hidden = max( hidden, INSIDE * smoothstep( 0.05, 0.25, 0.85 - abs( vOnCar.z ) ) * smoothstep( 0.05, 0.3, 2.0 - abs( vOnCar.x ) ) );\n      hidden = max( hidden, 0.85 * ( 1.0 - smoothstep( 0.36, 0.46, distance( vec2( abs( vOnCar.x ), vOnCar.y ), vec2( 1.25, -0.48 ) ) ) ) ); // the wheel arches"}
      #ifndef RICH
        iblIrradiance *= ${CAR_LIGHT};
      #endif
      iblIrradiance *= 1.0 - hidden;
      radiance *= 1.0 - hidden;
      #ifdef RICH
        // Below the clear coat the paint has no surface of its own that mirrors, only the flakes in it.
        // The coat mirrors the lamps at full strength. The rest counts less, because the car stands in its own shadow, and
        // that is not in the picture of the hall. How much less was found by comparing with the Blender picture.
        radiance *= 0.25;
        clearcoatRadiance *= mix( 0.4, 1.0, smoothstep( 0.6, 2.0, max( clearcoatRadiance.r, max( clearcoatRadiance.g, clearcoatRadiance.b ) ) ) );
      #endif`,
    );
  };
  material.customProgramCacheKey = () => (isOutside ? "car outside" : "car inside");
  return material;
}

const AFTER_LIGHT = "// after the light around the car";

/** The soft light of the hall at this place, from the measured grid. The reflections still come from the surroundings.
 * A wheel stands in its arch, which takes about half of the light away. */
function lightAround(shader: Shader, inArch = false): void {
  Object.assign(shader.uniforms, AROUND);
  mirrorHall(shader);
  shader.fragmentShader = put(shader.fragmentShader, "#include <common>", `#include <common>\n#ifdef RICH\n${GRID}\n#endif`);
  shader.fragmentShader = put(
    shader.fragmentShader,
    "#include <lights_fragment_maps>",
    `#include <lights_fragment_maps>
    #ifdef RICH
      iblIrradiance = lightAt( ${PLACE}, inverseTransformDirection( geometryNormal, viewMatrix ) );
      IN_THE_ARCH
    #endif
    ${AFTER_LIGHT}`.replace("IN_THE_ARCH", inArch ? "iblIrradiance *= 0.55;\n radiance *= 0.55;" : ""),
  );
}
