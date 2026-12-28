/*
 * Opens every web file again and proves that nothing was lost. `npm run art` starts it at its end.
 *
 *   node art/tools/art-check.mjs                 numbers, then GAME and CLOSE of the hall made of the files
 *   node art/tools/art-check.mjs CLOSE           only this view
 *   node art/tools/art-check.mjs --numbers       no pictures
 *
 * 1. The unpacked triangles are the same as those that came out of Blender, byte by byte.
 * 2. The files take the place of all original objects in a copy of the hall in memory, and Cycles renders it.
 *    The originals are rendered twice with different noise, so that the noise itself can be told apart.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { uninstance } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { numbers: { type: "boolean" }, samples: { type: "string", default: "128" }, label: { type: "string", default: "check" } } });
const views = positionals.length ? positionals.map((v) => v.toUpperCase()) : ["GAME", "CLOSE"];
const RAW = "art/cache/export", OUT = "public/models", CHECK = "art/cache/check";
const ktx = process.env.KTX ?? "art/tools/ktx/ktx.exe";
const blender = process.env.BLENDER ?? "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe";
mkdirSync(`${CHECK}/textures`, { recursive: true });

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });

/** The picture of a KTX2 file as the graphics card sees it. */
function unpack(bytes, name) {
  const file = `${CHECK}/textures/${name}_${createHash("sha256").update(bytes).digest("hex").slice(0, 12)}`;
  if (!existsSync(`${file}.png`)) {
    writeFileSync(`${file}.ktx2`, bytes);
    const { status, stderr } = spawnSync(ktx, ["extract", "--transcode", "rgba8", "--level", "0", `${file}.ktx2`, `${file}.png`], { encoding: "utf8" });
    if (status !== 0) throw new Error(`${name}: ${stderr}`);
  }
  return `${file}.png`;
}

/** Every triangle as text, turned to its smallest form, sorted. The order in the file does not matter. */
function triangles(columns, index) {
  const corner = (i) => columns.map(([a, n, used]) => Array.from(a.subarray(i * n, i * n + used)).join(",")).join("|");
  const cache = new Map();
  const at = (i) => { if (!cache.has(i)) cache.set(i, corner(i)); return cache.get(i); };
  const list = [];
  for (let i = 0; i < index.length; i += 3) {
    const t = [at(index[i]), at(index[i + 1]), at(index[i + 2])];
    list.push([0, 1, 2].map((k) => [t[k], t[(k + 1) % 3], t[(k + 2) % 3]].join(" ")).sort()[0]);
  }
  const hash = createHash("sha256");
  for (const l of list.sort()) hash.update(l);
  return hash.digest("hex");
}

let same = 0, wrong = 0;
for (const name of ["lab_core", "lab_props", "car", "launcher"]) {
  const doc = await io.read(`${OUT}/${name}.glb`);
  const raw = JSON.parse(readFileSync(`${RAW}/${name}.json`, "utf8")), bin = readFileSync(`${RAW}/${name}.bin`);
  const take = (Type, start, count) => new Type(bin.buffer.slice(bin.byteOffset + start, bin.byteOffset + start + count * Type.BYTES_PER_ELEMENT));
  for (const n of raw.nodes) {
    const node = doc.getRoot().listNodes().find((x) => x.getName() === n.name);
    const prims = node.getMesh().listPrimitives();
    n.prims.forEach((p, i) => {
      const flat = Boolean(raw.materials[p.material].palette);
      const mine = [[take(Float32Array, p.position, p.vertices * 3), 3, 3], [take(Int16Array, p.normal, p.vertices * 4), 4, 3]];
      const file = [[prims[i].getAttribute("POSITION").getArray(), 3, 3], [prims[i].getAttribute("NORMAL").getArray(), 3, 3]];
      const add = (key, Type, start, size) => { mine.push([take(Type, start, p.vertices * size), size, size]); file.push([prims[i].getAttribute(key).getArray(), size, size]); };
      if (!flat) add("TEXCOORD_0", Float32Array, p.uv, 2);
      if (p.color !== undefined) add("COLOR_0", Uint16Array, p.color, 4);
      if (p.light !== undefined) add("TEXCOORD_1", p.light_bits === 16 ? Uint16Array : Float32Array, p.light, 2);
      const ok = triangles(mine, take(Uint32Array, p.index, p.triangles * 3)) === triangles(file, prims[i].getIndices().getArray());
      if (ok) same += p.triangles;
      else { wrong += p.triangles; console.error(`${name} ${n.name} part ${i} is different`); }
    });
    const [x, y, z] = node.getWorldTranslation();
    if (Math.hypot(x - n.origin[0], y - n.origin[1], z - n.origin[2]) > 1e-6) { wrong++; console.error(`${n.name} is not at its place`); }
  }
  const errors = raw.nodes.flatMap((n) => n.prims.map((p) => p.errors));
  console.log(`${name}: largest rounding ${Math.max(...errors.map((e) => e.position_mm)).toFixed(3)} mm, light UV ${(Math.max(...errors.map((e) => e.light_uv ?? 0)) * 2048).toFixed(3)} of a light map pixel`);

  // Plain version for Blender: no compression, and pictures it can read.
  for (const t of doc.getRoot().listTextures()) {
    if (t.getMimeType() !== "image/ktx2") continue;
    t.setImage(new Uint8Array(readFileSync(unpack(t.getImage(), t.getName() || basename(t.getURI(), ".ktx2"))))).setMimeType("image/png").setURI("");
  }
  await doc.transform(uninstance());
  // Blender bends the normals of narrow fans when it opens a file. A second copy lets art_check.py put the exact ones back.
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const normal = prim.getAttribute("NORMAL"), exact = new Float32Array(normal.getCount() * 3), one = [0, 0, 0];
      for (let i = 0; i < normal.getCount(); i++) exact.set(normal.getElement(i, one), i * 3);
      prim.setAttribute("_EXACT", doc.createAccessor().setType("VEC3").setArray(exact).setBuffer(normal.getBuffer()));
    }
  }
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|basisu/.test(e.extensionName)) e.dispose();
  await io.write(`${CHECK}/${name}.glb`, doc);
}
for (const f of ["a_color", "a_orm", "a_normal", "b_color", "b_orm", "b_normal", "hall", "slab", "lane"]) unpack(readFileSync(`${OUT}/shared/floor_${f}.ktx2`), `floor_${f}`);
console.log(`Unpacked: ${same} different triangles are byte for byte those of Blender, ${wrong} are not.`);
if (wrong) process.exit(1);
if (values.numbers) process.exit(0);

const source = createHash("sha256").update(readFileSync("art/source/lab.blend")).update(readFileSync("art/source/car.blend")).update(values.samples).digest("hex").slice(0, 12);
const { status, stdout, stderr } = spawnSync(
  blender,
  ["-b", "--factory-startup", "art/source/lab.blend", "--python-exit-code", "1", "--python", "art/tools/art_check.py", "--", resolve(CHECK), source, values.samples, values.label, ...views],
  { encoding: "utf8", maxBuffer: 1e9 },
);
for (const line of stdout.split(/\r?\n/)) if (line.startsWith("DONE ")) console.log(line.slice(5));
if (status !== 0) {
  console.error((stdout + stderr).split(/\r?\n/).slice(-25).join("\n"));
  process.exit(1);
}
for (const v of views.map((v) => v.toLowerCase())) {
  const before = `${CHECK}/${source}_${v}_0.png`;
  for (const [what, after, out] of [["two renders of the originals", `${CHECK}/${source}_${v}_1.png`, `noise_${v}`], ["the originals and the files", `${CHECK}/${values.label}_${v}.png`, `${values.label}_${v}_compare`]]) {
    console.log(`\n${v}: ${what}`);
    spawnSync(process.execPath, ["art/tools/compare.mjs", before, after, `${CHECK}/${out}.png`], { stdio: "inherit" });
  }
}
