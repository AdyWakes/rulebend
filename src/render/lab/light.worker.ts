import { EXRLoader } from "three/addons/loaders/EXRLoader.js";

/** Unpacks one light map. That takes up to half a second, in which the page would not answer. */
self.addEventListener("message", ({ data: file }: MessageEvent<ArrayBuffer>) => {
  const { data, width, height, format, type } = new EXRLoader().parse(file);
  self.postMessage({ data, width, height, format, type }, { transfer: [data!.buffer as ArrayBuffer] });
});
