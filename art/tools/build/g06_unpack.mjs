/*
 * Unpacks the CC0 Rally Car for Blender: no compression and no textures. Its two pictures (shading of the
 * body, tyre tread) are KTX2 files, which Blender cannot read, and this project does not use them.
 *
 *   node art/tools/build/g06_unpack.mjs art/source/import/rally-car-v1-lod0.glb out.glb
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dequantize } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";

const [from, to] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const document = await io.read(from);
for (const texture of document.getRoot().listTextures()) texture.dispose();
await document.transform(dequantize());
for (const extension of document.getRoot().listExtensionsUsed()) {
  if (["EXT_meshopt_compression", "KHR_texture_basisu", "KHR_mesh_quantization"].includes(extension.extensionName)) extension.dispose();
}
await io.write(to, document);
