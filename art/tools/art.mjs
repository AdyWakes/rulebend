/*
 * Makes the web files of mission 2 from the Blender files: public/models/*.glb, textures, light maps and lab.json.
 *
 *   npm run art                    export, compress, print the table, open every file again and compare pictures
 *   npm run art -- --no-pictures   the same without the slow comparison (about 6 minutes on the graphics card)
 *   npm run art -- --quick         also no new export from Blender: only the web side again
 *
 * The .blend files are only read. Between results live in art/cache (not in Git).
 *
 * Textures need `ktx` 4.4.2 of the Khronos Group: github.com/KhronosGroup/KTX-Software, release v4.4.2,
 * KTX-Software-4.4.2-Windows-x64.exe. Put ktx.exe and ktx.dll into art/tools/ktx, or the path of ktx into KTX.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Document, Format, NodeIO, TextureInfo } from "@gltf-transform/core";
import {
  ALL_EXTENSIONS, EXTMeshGPUInstancing, EXTMeshoptCompression, KHRMaterialsClearcoat, KHRMaterialsEmissiveStrength, KHRMaterialsSpecular,
  KHRMeshQuantization, KHRTextureBasisu, KHRTextureTransform,
} from "@gltf-transform/extensions";
import { reorder } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const validator = createRequire(import.meta.url)("gltf-validator");
const { values } = parseArgs({ options: { quick: { type: "boolean" }, "no-pictures": { type: "boolean" } } });

const RAW = "art/cache/export", KEEP = "art/cache/ktx", OUT = "public/models", LIGHT = `${OUT}/light/mission_2`;
const blender = process.env.BLENDER ?? "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe";
const ktx = process.env.KTX ?? "art/tools/ktx/ktx.exe";
/** ART.md: the full scene, and the first load. */
const BUDGET = { triangles: 450_000, drawCalls: 180, megabytes: 25, textureMegabytes: 500 };
/** Quality of the light maps for the DWAB compression. 45 is the usual value, higher is smaller. */
const LIGHT_QUALITY = 90;

if (spawnSync(ktx, ["--version"]).status !== 0) {
  console.error(`"${ktx}" is missing. See the top of art/tools/art.mjs for where to get it.`);
  process.exit(1);
}
for (const folder of [RAW, KEEP, OUT, `${OUT}/shared`, LIGHT]) mkdirSync(folder, { recursive: true });

// ------------------------------------------------------------------ 1. numbers out of Blender

function inBlender(file, ...args) {
  return new Promise((done, fail) => {
    let text = "";
    const child = spawn(blender, ["-b", "--factory-startup", ...(file ? [file] : []), "--python-exit-code", "1", "--python", ...args]);
    child.stdout.on("data", (d) => (text += d));
    child.stderr.on("data", (d) => (text += d));
    child.on("error", fail);
    child.on("close", (code) => {
      for (const line of text.split(/\r?\n/)) if (line.startsWith("DONE ")) console.log(line.slice(5));
      if (code === 0) done();
      else fail(new Error(text.split(/\r?\n/).slice(-25).join("\n")));
    });
  });
}

if (!values.quick) {
  await Promise.all([
    inBlender("art/source/lab_bake.blend", "art/tools/export.py", "--", "hall", RAW),
    inBlender("art/source/car.blend", "art/tools/export.py", "--", "car", RAW),
    inBlender("", "art/tools/export.py", "--", "light", RAW, LIGHT, String(LIGHT_QUALITY)),
  ]);
}
const NAMES = ["lab_core", "car", "launcher", "lab_props"];
const raw = Object.fromEntries(NAMES.map((name) => [name, { ...JSON.parse(readFileSync(`${RAW}/${name}.json`, "utf8")), bin: readFileSync(`${RAW}/${name}.bin`) }]));

// ------------------------------------------------------------------ 2. textures

const TEXTURES = "art/textures";
const source = Object.fromEntries(readdirSync(TEXTURES).map((f) => [f.replace(/\.\w+$/, ""), join(TEXTURES, f)]));
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

async function pixels(name, channels = 3) {
  let s = sharp(source[name]);
  s = channels === 4 ? s.ensureAlpha() : s.removeAlpha();
  const { data, info } = await s.toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels };
}

/** Largest and average roughness (green) of a picture, and the average height of its normals (blue). */
const facts = {};
async function look(name) {
  facts[name] ??= (async () => {
    const [, g, b] = (await sharp(source[name]).stats()).channels;
    return { maxG: g.max / 255, meanG: g.mean / 255, meanB: b.mean / 255 };
  })();
  return facts[name];
}

/** The pictures that are not simply a copy of a file in art/textures. Each returns raw pixels. */
const make = {
  /** Vertex colours can be 1.035, but a file holds at most 1: so the vertices are 1.04 times darker and the picture brighter. */
  async colour(name, gain) {
    const p = await pixels(name, (await sharp(source[name]).metadata()).hasAlpha ? 4 : 3);
    const table = Uint8Array.from({ length: 256 }, (_, i) => byte(toSrgb(Math.min(1, toLinear(i / 255) * gain))));
    for (let i = 0; i < p.data.length; i++) if (p.channels === 3 || i % 4 !== 3) p.data[i] = table[p.data[i]];
    return p;
  },
  /** Roughness in green, spread over the full range for precision. Metal in blue: 1, so that the material can switch it. */
  async rough(name, keepMetal) {
    const p = await pixels(name);
    const { maxG } = await look(name);
    for (let i = 0; i < p.data.length; i += 3) {
      p.data[i] = 255;
      p.data[i + 1] = byte(p.data[i + 1] / 255 / maxG);
      if (!keepMetal) p.data[i + 2] = 255;
    }
    return p;
  },
  /** Worn machine paint: dirt over the paint, then chips down to the primer. In Blender these are two mix nodes. */
  async worn({ tint, dirt, chips }, gain) {
    const [p, mask] = await Promise.all([pixels("worn_color"), pixels("worn_mask")]);
    for (let i = 0; i < p.data.length; i += 3) {
      const r = (mask.data[i] / 255) * chips[0], g = (mask.data[i + 1] / 255) * dirt[0];
      for (let c = 0; c < 3; c++) {
        let v = toLinear(p.data[i + c] / 255) * tint[c];
        v += (dirt[1][c] - v) * g;
        v += (chips[1][c] - v) * r;
        p.data[i + c] = byte(toSrgb(v * gain));
      }
    }
    return p;
  },
  /** The stickers above, and the dots at the edge of the windows below, eight times beside each other. */
  async decals() {
    const [s, f] = await Promise.all([pixels("car_stickers", 4), pixels("car_frit", 4)]);
    const data = Buffer.alloc(2048 * 1024 * 4);
    for (let y = 0; y < 1024; y++) {
      for (let x = 0; x < 2048; x++) {
        const to = (y * 2048 + x) * 4;
        if (y < 576) s.data.copy(data, to, (Math.min(y, 511) * 2048 + x) * 4, (Math.min(y, 511) * 2048 + x) * 4 + 4);
        else f.data.copy(data, to, (Math.max(0, Math.min(319, y - 640)) * 256 + (x % 256)) * 4, (Math.max(0, Math.min(319, y - 640)) * 256 + (x % 256)) * 4 + 4);
      }
    }
    return { data, width: 2048, height: 1024, channels: 4 };
  },
  /** A simple pane for normal see-through drawing: the green tint and the dirt in one picture. The exact values are in GLASS. */
  async glass() {
    const p = await pixels("car_glass");
    const data = Buffer.alloc(p.width * p.height * 4);
    const through = (GLASS.tint.reduce((s, v) => s + v, 0) / 3) ** 2; // the browser draws only the outer face of a pane
    for (let i = 0; i < p.width * p.height; i++) {
      const dirt = p.data[i * 3] / 255, cover = 1 - (1 - dirt) * through;
      for (let c = 0; c < 3; c++) data[i * 4 + c] = byte(toSrgb((GLASS.dirt[c] * dirt) / cover));
      data[i * 4 + 3] = byte(cover);
    }
    return { ...p, data, channels: 4 };
  },
};

/** The glass of art/tools/build/g08_inside.py in numbers. The browser needs them in G19 and G20. */
const GLASS = {
  tint: [0.932, 0.945, 0.938], edgeTint: [0.86, 0.935, 0.895], edgeFacing: 0.35, ior: 1.5, roughness: 0.02,
  dirt: [0.55, 0.54, 0.51], dirtMask: "red of car_glass.jpg, about 0.02 on average",
  note: "One pane is a closed body with an outer and an inner face. Each face tints once, so a pane takes away 12 percent. It reflects with Fresnel and casts no shadow.",
  lenses: { clear: [0.97, 0.975, 0.975], blinker: [1.0, 0.6, 0.1], amber: [0.98, 0.36, 0.03], red: [0.86, 0.03, 0.018] },
};
/** How the floor in Blender mixes its pictures. x and y are metres in Blender's directions: the browser uses x and -z. */
const FLOOR = {
  textures: { a: "floor_a", b: "floor_b", hall: "floor_hall", slab: "floor_slab", lane: "floor_lane" },
  uv: {
    a: "(x, y) / 3", b: "turn((x, y) / 3.7, 31 degrees)", hall: "((x + 30) / 90, (y + 14) / 26), clamped",
    slab: "(x / 6, (y + 3.5) / 6)", lane: "((x + 6) / 22, (y + 14) / 26), clamped",
  },
  colour: "mix(a, b, hall.r) * slab.r * lane.r * (hall.b * 1.5 + 0.25)",
  roughness: "clamp(mix(a.g, b.g, hall.r) + (hall.g - 0.5) * 0.36 + (slab.g - 0.5) * 0.5 + (lane.g - 0.5) * 0.6, 0.18, 0.45)",
  normal: "mix(a, b, hall.r), strength 0.04",
};

/** New width. Fine grain that acts with only 4 to 30 percent of its strength, and the large soft patches of the hall floor. */
const SMALLER = { floor_a_normal: 512, floor_b_normal: 512, coat_normal: 512, rubber_normal: 512, steel_normal: 512, kick_normal: 1024, props_normal: 1024, floor_hall: 1024 };
/** The grain of the worn machine paint is the grain of all painted metal, at 5 percent strength. One picture is enough. */
const SAME = { worn_normal: "coat_normal" };
/** Each texture of the web: how it is made and how it is packed. */
const jobs = new Map();
function texture(name, kind, build) {
  if (!jobs.has(name)) jobs.set(name, { name, kind, build, users: new Set() });
  if (jobs.get(name).kind !== kind) throw new Error(`${name} is used as ${jobs.get(name).kind} and as ${kind}`);
  return jobs.get(name);
}
const UASTC = (l) => ["--encode", "uastc", "--uastc-quality", "2", "--uastc-rdo", "--uastc-rdo-l", String(l), "--zstd", "20"];
const ETC1S = (q) => ["--encode", "basis-lz", "--clevel", "3", "--qlevel", String(q)];
const PACK = {
  colour: (c) => ["--format", c === 4 ? "R8G8B8A8_SRGB" : "R8G8B8_SRGB", "--assign-tf", "srgb", ...ETC1S(200)],
  rough: () => ["--format", "R8G8B8_UNORM", "--assign-tf", "linear", "--assign-primaries", "none", ...ETC1S(200)],
  normal: () => ["--format", "R8G8B8_UNORM", "--assign-tf", "linear", "--assign-primaries", "none", ...UASTC(1.5)],
  mask: () => ["--format", "R8G8B8_UNORM", "--assign-tf", "linear", "--assign-primaries", "none", ...UASTC(1.5)],
};

async function pack(job) {
  const p = job.build ? await job.build() : await pixels(job.name, job.kind === "colour" && (await sharp(source[job.name]).metadata()).hasAlpha ? 4 : 3);
  let s = sharp(p.data, { raw: { width: p.width, height: p.height, channels: p.channels } });
  if (SMALLER[job.name]) s = s.resize(SMALLER[job.name], null, { kernel: "lanczos3" });
  const png = await s.png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  const args = [...PACK[job.kind](p.channels), "--generate-mipmap", "--mipmap-wrap", "wrap"];
  const key = createHash("sha256").update(png.data).update(args.join(" ")).digest("hex").slice(0, 20);
  const file = `${KEEP}/${job.name}_${key}.ktx2`;
  if (!existsSync(file)) {
    const input = `${KEEP}/${job.name}_${key}.png`;
    writeFileSync(input, png.data);
    await new Promise((done, fail) => {
      let text = "";
      const child = spawn(ktx, ["create", ...args, input, `${file}.part`]);
      child.stderr.on("data", (d) => (text += d));
      child.on("error", fail);
      child.on("close", (code) => (code === 0 ? done() : fail(new Error(`${job.name}: ${text}`))));
    });
    rmSync(input);
    renameSync(`${file}.part`, file); // so that a stopped run leaves no half file
  }
  Object.assign(job, { file, width: png.info.width, height: png.info.height, bytes: statSync(file).size });
}

// ------------------------------------------------------------------ 3. materials

/** Blender counts a picture from the bottom, glTF from the top. */
function transform({ scale: [sx, sy], move: [mx, my] }) {
  const wrap = (v) => ((v % 1) + 1) % 1;
  return { scale: [sx, sy], offset: [wrap(mx), wrap(1 - sy - my)] };
}
/** Blender mixes a weak normal map with the face, glTF only shortens its sideways part. This gives the same slope on average. */
const slope = (strength, meanB) => { const z = meanB * 2 - 1; return (strength * z) / (1 - strength + strength * z); };

async function plan(m) {
  const d = { name: m.name, from: m.from, slots: {}, base: [1, 1, 1, 1], rough: 1, metal: 0, extras: {} };
  const slot = (key, job, xf, scale) => (d.slots[key] = { job, ...(xf ? transform(xf) : {}), sampler: scale });
  if (m.palette) return Object.assign(d, { palette: m.palette, metal: 1 });
  if (m.special === "car_glass") return Object.assign(d, { blend: true, rough: GLASS.roughness, extras: { glass: GLASS }, slots: { base: { job: texture("car_glass", "colour", make.glass) } } });
  if (m.special === "car_lens") return Object.assign(d, { blend: true, rough: GLASS.roughness, extras: { lenses: GLASS.lenses } });
  if (m.special === "car_decals") return Object.assign(d, { blend: true, rough: 0.41, slots: { base: { job: texture("car_decals", "colour", make.decals) } } });
  if (m.special === "window_glass") {
    const through = m.tint.reduce((s, v) => s + v, 0) / 3;
    return Object.assign(d, { blend: true, rough: 0.02, base: [0, 0, 0, 1 - through], extras: { glass: { tint: m.tint, ior: 1.5, reflection: "twice Fresnel times 0.75" } } });
  }
  const c = m.colour;
  if (c.worn) slot("base", texture(`${m.name}_color`, "colour", () => make.worn(c.worn, 1.04)), c.picture);
  else if (c.picture) slot("base", texture(c.picture.image, "colour", c.gain ? () => make.colour(c.picture.image, c.gain) : undefined), c.picture);
  if (c.tint && !c.vertex) d.base = [...c.tint, 1];
  if (m.rough.picture) {
    const { image } = m.rough.picture;
    const f = await look(image);
    const keepMetal = Boolean(m.metal.picture) && f.meanB > 0.003 * 2;
    slot("rough", texture(image, "rough", () => (m.special === "floor" ? pixels(image) : make.rough(image, keepMetal))), m.rough.picture);
    d.rough = Math.min(1, ((f.meanG + (m.rough.add ?? 0)) / f.meanG) * f.maxG);
    d.metal = m.metal.picture ? Number(keepMetal) : m.metal.value;
  } else Object.assign(d, { rough: m.rough.value, metal: m.metal.value ?? 0 });
  if (m.normal) {
    m.normal.picture.image = SAME[m.normal.picture.image] ?? m.normal.picture.image;
    slot("normal", texture(m.normal.picture.image, "normal"), m.normal.picture);
    d.extras.bump = m.normal.strength; // as Blender counts it
    d.normalScale = slope(m.normal.strength, (await look(m.normal.picture.image)).meanB);
  }
  if (m.alpha) d.blend = true;
  if (m.glow) {
    if (m.glow.picture && m.glow.picture.image !== "screen_mission_2") slot("glow", texture(m.glow.picture.image, "colour"), m.glow.picture);
    d.glow = m.glow.tint ?? [1, 1, 1];
    d.glowStrength = m.glow.strength;
    if (m.glow.picture?.image === "screen_mission_2") Object.assign(d, { glow: [0, 0, 0], glowStrength: 1, extras: { screen: m.glow.strength } }); // the game draws this picture
  }
  d.shine = m.shine; // the base layer of the car paint reflects in its own colour
  if (m.coat) {
    const { image } = m.coat.weight.picture;
    d.coat = { job: texture(image, "rough", () => pixels(image)), normal: { job: texture(m.coat.normal.picture.image, "normal"), ...transform(m.coat.normal.picture) } };
  }
  if (m.special === "floor") {
    d.extras.floor = FLOOR;
    for (const l of ["a", "b"]) {
      texture(`floor_${l}_color`, "colour").users.add("floor").add("floor2");
      texture(`floor_${l}_orm`, "rough", () => pixels(`floor_${l}_orm`)).users.add("floor").add("floor2");
      texture(`floor_${l}_normal`, "normal").users.add("floor").add("floor2");
    }
    for (const l of ["hall", "slab", "lane"]) texture(`floor_${l}`, "mask").users.add("floor").add("floor2");
    d.rough = 1;
  }
  return d;
}

const plans = {};
for (const name of NAMES) {
  plans[name] = await Promise.all(raw[name].materials.map(plan));
  for (const p of plans[name]) {
    for (const s of [...Object.values(p.slots), p.coat, p.coat?.normal]) s?.job.users.add(name);
  }
}
// The wide pictures first, so that three packers are busy until the end.
const queue = [...jobs.values()];
const started = Date.now();
await Promise.all(Array.from({ length: 3 }, async () => { for (let j; (j = queue.shift()); ) await pack(j); }));
console.log(`${jobs.size} textures ready after ${((Date.now() - started) / 1000).toFixed(0)} s`);
/** Pictures that more than one file needs lie beside the files, so that they are downloaded once. */
const shared = [...jobs.values()].filter((j) => j.users.size > 1);
const wanted = new Set(shared.map((j) => `${j.name}.ktx2`));
for (const f of readdirSync(`${OUT}/shared`)) if (f.endsWith(".ktx2") && !wanted.has(f)) rmSync(`${OUT}/shared/${f}`);
for (const j of shared) copyFileSync(j.file, `${OUT}/shared/${j.name}.ktx2`);

// ------------------------------------------------------------------ 4. the files

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });

/** Small pictures with one 4x4 block for each kind of plain surface. */
async function palettePictures(entries) {
  const width = entries.length * 4;
  const strongest = Math.max(1e-6, ...entries.flatMap((e) => e.glow));
  const paint = async (colour) => {
    const data = Buffer.alloc(width * 4 * 3);
    for (let i = 0; i < width * 4; i++) colour(entries[Math.floor((i % width) / 4)]).forEach((v, c) => (data[i * 3 + c] = byte(v)));
    return new Uint8Array(await sharp(data, { raw: { width, height: 4, channels: 3 } }).png().toBuffer());
  };
  return {
    width, strongest: strongest > 1e-5 ? strongest : 0,
    rough: await paint((e) => [1, e.rough, e.metal]),
    glow: await paint((e) => e.glow.map((g) => toSrgb(g / strongest))),
    coat: await paint((e) => [...e.coat, 0]),
  };
}

async function build(name) {
  const { nodes, palette, bin } = raw[name];
  const doc = new Document();
  const buffer = doc.createBuffer();
  const root = doc.createScene(name);
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const use = {};
  const extension = (E) => (use[E.EXTENSION_NAME] ??= doc.createExtension(E));
  const textures = new Map();
  const pictureOf = (job) => {
    if (!textures.has(job)) {
      extension(KHRTextureBasisu).setRequired(true);
      const stub = job.users.size > 1 ? new Uint8Array([0xab, 0x4b, 0x54, 0x58]) : new Uint8Array(readFileSync(job.file)); // see `finish`
      textures.set(job, doc.createTexture(job.name).setMimeType("image/ktx2").setImage(stub));
    }
    return textures.get(job);
  };
  const place = (info, s) => {
    if (s.scale && (s.scale[0] !== 1 || s.scale[1] !== 1 || s.offset[0] || s.offset[1])) {
      info.setExtension("KHR_texture_transform", extension(KHRTextureTransform).createTransform().setScale(s.scale).setOffset(s.offset));
    }
  };
  const small = palette.length ? await palettePictures(palette) : null;
  const png = (key) => (small[`${key}Texture`] ??= doc.createTexture(`palette_${key}`).setMimeType("image/png").setImage(small[key]));
  const exact = (info) => info.setMagFilter(TextureInfo.MagFilter.NEAREST).setMinFilter(TextureInfo.MinFilter.NEAREST);

  const materials = plans[name].map((d) => {
    const m = doc.createMaterial(d.name).setBaseColorFactor(d.base).setRoughnessFactor(d.rough).setMetallicFactor(d.metal);
    if (d.blend) m.setAlphaMode("BLEND");
    if (d.name === "car_glass" || d.name === "window_glass") m.setDoubleSided(d.name === "window_glass");
    const { base, rough, normal, glow } = d.slots;
    if (base) place(m.setBaseColorTexture(pictureOf(base.job)).getBaseColorTextureInfo(), base);
    if (rough) place(m.setMetallicRoughnessTexture(pictureOf(rough.job)).getMetallicRoughnessTextureInfo(), rough);
    if (normal) place(m.setNormalTexture(pictureOf(normal.job)).setNormalScale(d.normalScale).getNormalTextureInfo(), normal);
    if (glow) place(m.setEmissiveTexture(pictureOf(glow.job)).getEmissiveTextureInfo(), glow);
    let strength = d.glowStrength ?? 0;
    if (strength) m.setEmissiveFactor(d.glow);
    if (d.palette) {
      exact(m.setMetallicRoughnessTexture(png("rough")).getMetallicRoughnessTextureInfo());
      if (small.strongest && (d.palette === "flat" || d.palette === "car_parts")) {
        exact(m.setEmissiveTexture(png("glow")).setEmissiveFactor([1, 1, 1]).getEmissiveTextureInfo());
        strength = small.strongest;
      }
      if (d.palette === "car_wheel" || d.palette === "car_lamps") {
        const coat = extension(KHRMaterialsClearcoat).createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(1).setClearcoatTexture(png("coat")).setClearcoatRoughnessTexture(png("coat"));
        exact(coat.getClearcoatTextureInfo());
        exact(coat.getClearcoatRoughnessTextureInfo());
        m.setExtension("KHR_materials_clearcoat", coat);
      }
    }
    if (strength > 1) m.setExtension("KHR_materials_emissive_strength", extension(KHRMaterialsEmissiveStrength).createEmissiveStrength().setEmissiveStrength(strength));
    else if (strength) m.setEmissiveFactor(m.getEmissiveFactor().map((v) => v * strength));
    if (d.shine) m.setExtension("KHR_materials_specular", extension(KHRMaterialsSpecular).createSpecular().setSpecularColorFactor(d.shine));
    if (d.coat) {
      const coat = extension(KHRMaterialsClearcoat).createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(1)
        .setClearcoatTexture(pictureOf(d.coat.job)).setClearcoatRoughnessTexture(pictureOf(d.coat.job)).setClearcoatNormalTexture(pictureOf(d.coat.normal.job));
      place(coat.getClearcoatNormalTextureInfo(), d.coat.normal);
      m.setExtension("KHR_materials_clearcoat", coat);
    }
    m.setExtras({ from: d.from, ...d.extras });
    return m;
  });

  const array = (Type, start, count) => new Type(bin.buffer.slice(bin.byteOffset + start, bin.byteOffset + start + count * Type.BYTES_PER_ELEMENT));
  const accessor = (type, data, normalized = false) => doc.createAccessor().setBuffer(buffer).setType(type).setArray(data).setNormalized(normalized);
  const parents = {};
  const parent = (n, origin) => (parents[n] ??= (() => { const p = doc.createNode(n).setTranslation(origin); root.addChild(p); return p; })());
  for (const n of nodes) {
    const mesh = doc.createMesh(n.name);
    for (const p of n.prims) {
      const v = p.vertices;
      const normals = array(Int16Array, p.normal, v * 4);
      const uv = array(Float32Array, p.uv, v * 2);
      if (plans[name][p.material].palette) for (let i = 0; i < v; i++) uv.set([uv[i * 2] / small.width, 0.5], i * 2);
      const index = array(Uint32Array, p.index, p.triangles * 3);
      const prim = doc.createPrimitive().setMaterial(materials[p.material])
        .setIndices(accessor("SCALAR", v < 65535 ? Uint16Array.from(index) : index))
        .setAttribute("POSITION", accessor("VEC3", array(Float32Array, p.position, v * 3)))
        .setAttribute("NORMAL", accessor("VEC3", normals.filter((_, i) => i % 4 !== 3), true))
        .setAttribute("TEXCOORD_0", accessor("VEC2", uv));
      if (p.color !== undefined) prim.setAttribute("COLOR_0", accessor("VEC4", array(Uint16Array, p.color, v * 4), true));
      if (p.light !== undefined) prim.setAttribute("TEXCOORD_1", accessor("VEC2", array(p.light_bits === 16 ? Uint16Array : Float32Array, p.light, v * 2), p.light_bits === 16));
      mesh.addPrimitive(prim);
    }
    const node = doc.createNode(n.name).setMesh(mesh).setExtras(n.extras);
    if (n.instances) {
      const all = (key) => new Float32Array(n.instances.flatMap((i) => i[key]));
      node.setExtension("EXT_mesh_gpu_instancing", extension(EXTMeshGPUInstancing).setRequired(true).createInstancedMesh()
        .setAttribute("TRANSLATION", accessor("VEC3", all("move"))).setAttribute("ROTATION", accessor("VEC4", all("turn"))).setAttribute("_LIGHT_OFFSET", accessor("VEC2", all("light"))));
      node.setExtras({ ...n.extras, parts: n.instances.map((i) => i.name) });
    }
    if (n.parent) {
      const origin = nodes[0].origin; // the origin of the physics body
      node.setTranslation(n.origin.map((v, i) => v - origin[i]));
      parent(n.parent, origin).addChild(node);
    } else {
      node.setTranslation(n.origin);
      root.addChild(node);
    }
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: "size" }));
  return finish(name, await io.writeJSON(doc, { format: Format.GLB }));
}

/** Points the shared pictures to their own files, and writes the .glb. */
function finish(name, { json, resources }) {
  for (const image of json.images ?? []) {
    const job = jobs.get(image.name);
    if (!job || job.users.size < 2) continue;
    delete image.bufferView;
    image.uri = `shared/${job.name}.ktx2`;
  }
  const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const text = pad(Buffer.from(JSON.stringify(json)), 0x20), data = pad(Buffer.from(resources["@glb.bin"]), 0);
  const head = Buffer.alloc(20), next = Buffer.alloc(8);
  head.write("glTF"), head.writeUInt32LE(2, 4), head.writeUInt32LE(28 + text.length + data.length, 8), head.writeUInt32LE(text.length, 12), head.write("JSON", 16);
  next.writeUInt32LE(data.length), next.write("BIN\0", 4, "latin1");
  writeFileSync(`${OUT}/${name}.glb`, Buffer.concat([head, text, next, data]));
  return json;
}

const chain = (j) => (j.width * j.height * 4) / 3; // one byte per pixel on the graphics card, with the smaller copies
const table = [];
for (const name of NAMES) {
  const json = await build(name);
  const bytes = statSync(`${OUT}/${name}.glb`).size;
  const report = await validator.validateBytes(new Uint8Array(readFileSync(`${OUT}/${name}.glb`)), {
    ignoredIssues: ["UNUSED_OBJECT", "IMAGE_UNRECOGNIZED_FORMAT", "UNSUPPORTED_EXTENSION"],
    externalResourceFunction: async (uri) => new Uint8Array(readFileSync(`${OUT}/${uri}`)),
  });
  const errors = report.issues.messages.filter((m) => m.severity === 0);
  if (errors.length) console.error(name, errors.slice(0, 5)), (process.exitCode = 1);
  const own = [...jobs.values()].filter((j) => j.users.size === 1 && j.users.has(name));
  const all = raw[name].nodes.flatMap((n) => n.prims.map((p) => p.triangles * (n.instances?.length ?? 1)));
  table.push({ file: `${name}.glb`, bytes, triangles: all.reduce((a, b) => a + b, 0), drawCalls: all.length, materials: json.materials.length, texture: own.reduce((s, j) => s + chain(j), 0) });
}
const sum = (list, key) => list.reduce((s, j) => s + j[key], 0);
table.push({ file: `shared/ (${shared.length} textures)`, bytes: sum(shared, "bytes"), triangles: 0, drawCalls: 0, materials: 0, texture: shared.reduce((s, j) => s + chain(j), 0) });
const light = JSON.parse(readFileSync(`${RAW}/light.json`, "utf8"));
const lights = Object.entries(light).map(([name, l]) => ({ name, bytes: statSync(`${LIGHT}/${name}.exr`).size, ...l }));
table.push({ file: "light/ (3 HDR light maps)", bytes: sum(lights, "bytes"), triangles: 0, drawCalls: 0, materials: 0, texture: lights.reduce((s, l) => s + l.size[0] * l.size[1] * 8, 0) });

// ------------------------------------------------------------------ 5. what the game needs to know

const contents = createHash("sha256");
for (const path of [...NAMES.map((n) => `${n}.glb`), ...shared.map((j) => `shared/${j.name}.ktx2`)]) contents.update(readFileSync(`${OUT}/${path}`));
for (const l of lights) contents.update(readFileSync(`${LIGHT}/${l.name}.exr`));
const manifest = {
  note: "Made by `npm run art`. Do not edit.",
  version: contents.digest("hex").slice(0, 10), // goes behind every address, so a browser never mixes old and new files
  files: Object.fromEntries(NAMES.map((name) => [name, statSync(`${OUT}/${name}.glb`).size])),
  shared: Object.fromEntries(shared.map((j) => [j.name, { bytes: j.bytes, files: [...j.users].filter((u) => u !== "floor2") }])),
  light: {
    files: Object.fromEntries(lights.map((l) => [l.name, l.bytes])),
    scale: 1, intensity: Math.PI,
    note: "Light = picture x scale. Three.js divides light maps by pi, so lightMapIntensity is pi. Second UV set (uv1), counted from the top; copies add _LIGHT_OFFSET.",
  },
  floor: FLOOR, glass: GLASS,
};
writeFileSync(`${OUT}/lab.json`, `${JSON.stringify(manifest, null, 1)}\n`);

const total = { file: "Together", ...Object.fromEntries(["bytes", "triangles", "drawCalls", "materials", "texture"].map((k) => [k, sum(table, k)])) };
const mb = (v) => (v / 1e6).toFixed(2);
const rows = [["File", "MB", "Triangles", "Draw calls", "Materials", "Texture memory MB"], ...[...table, total].map((t) => [t.file, mb(t.bytes), t.triangles.toLocaleString("en"), t.drawCalls, t.materials, mb(t.texture)])];
const wide = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
console.log(rows.map((r) => `| ${r.map((c, i) => (i ? String(c).padStart(wide[i]) : String(c).padEnd(wide[i]))).join(" | ")} |`).toSpliced(1, 0, `|${wide.map((w) => "-".repeat(w + 2)).join("|")}|`).join("\n"));
console.log("Largest textures:", [...jobs.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 12).map((j) => `${j.name} ${mb(j.bytes)}`).join(", "));
for (const l of lights) console.log(`light ${l.name}: ${mb(l.bytes)} MB, usual error ${(l.error.half * 100).toFixed(2)}%, 95% below ${(l.error["95%"] * 100).toFixed(1)}%, average ${(l.average_change * 100).toFixed(3)}%`);
writeFileSync(`${RAW}/table.json`, JSON.stringify([...table, total]));

const problems = [];
if (total.triangles > BUDGET.triangles) problems.push(`${total.triangles} triangles, the limit is ${BUDGET.triangles}`);
if (total.drawCalls > BUDGET.drawCalls) problems.push(`${total.drawCalls} draw calls, the limit is ${BUDGET.drawCalls}`);
if (total.bytes > BUDGET.megabytes * 1e6) problems.push(`${mb(total.bytes)} MB, the limit is ${BUDGET.megabytes} MB`);
if (total.texture > BUDGET.textureMegabytes * 1e6) problems.push(`${mb(total.texture)} MB of texture memory, the limit is ${BUDGET.textureMegabytes} MB`);
if (plans.car.length > 10) problems.push(`car.glb has ${plans.car.length} materials, the limit is 10`);
const names = (file) => raw[file].nodes.flatMap((n) => [n.name, ...(n.extras.parts ?? []), ...(n.instances ?? []).map((i) => i.name)]);
for (const file of ["lab_core", "lab_props"]) {
  const wrong = names(file).filter((n) => /^(block_car|car_|tyre|wheel_|brake_|launcher_)/.test(n));
  if (wrong.length) problems.push(`${file} contains ${wrong.join(", ")}`);
}
for (const n of ["wheel_front_left", "wheel_front_right", "wheel_rear_left", "wheel_rear_right", "car_glass"]) if (!names("car").includes(n)) problems.push(`car.glb has no ${n}`);
if (!names("launcher").includes("launcher_sled")) problems.push("launcher.glb has no launcher_sled");
if (problems.length) {
  console.error(`Over the budget of ART.md or wrong:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("Inside the budget of ART.md.");

// ------------------------------------------------------------------ 6. open them again

if (!values["no-pictures"] && existsSync("art/tools/art-check.mjs")) {
  const { status } = spawnSync(process.execPath, ["art/tools/art-check.mjs"], { stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}
