import * as THREE from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { Ruler } from "../sim/mission.ts";
import { COLORS } from "./colors.ts";

/** In CSS pixels, the same on every screen and at every distance. */
const TEXT_HEIGHT = 17;

/** A line with a mark every so many metres, and numbers that always face the camera. */
export class RulerLine {
  readonly group = new THREE.Group();
  readonly labels: THREE.Sprite[] = [];
  readonly #line: LineSegments2;

  /** `size` is the width of the whole view, so that the marks are in proportion. */
  constructor({ axis, from, to, every, minor, at: [other, z] }: Ruler, size: number) {
    const place = (along: number, aside: number): [number, number, number] => (axis === "x" ? [along, other + aside, z] : [other + aside, along, z]);
    // Marks go up from a line on the ground, down from one along an edge, and left from an upright one.
    const side = axis === "x" && other <= 0 ? 1 : -1;
    const points = [...place(from, 0), ...place(to, 0)];
    const count = Math.round((to - from) / minor);
    for (let i = 0; i <= count; i++) {
      const value = from + i * minor;
      const isMajor = Number.isInteger(Math.round((value / every) * 1e6) / 1e6);
      points.push(...place(value, 0), ...place(value, side * size * (isMajor ? 0.014 : 0.006)));
      if (!isMajor) continue;
      const label = sprite(i === 0 || i === count ? `${value} m` : `${value}`);
      label.position.set(...place(value, axis === "y" || side < 0 ? side * size * 0.014 : 0));
      label.center.set(axis === "x" ? 0.5 : 1.1, axis === "x" ? 1.1 : 0.5);
      label.userData.value = value;
      this.labels.push(label);
    }
    this.#line = new LineSegments2(new LineSegmentsGeometry().setPositions(points), new LineMaterial({ color: COLORS.dark, linewidth: 2 }));
    this.group.add(this.#line, ...this.labels);
  }

  /** `metresPerPixel` is for something one metre in front of the camera. */
  resize(metresPerPixel: number): void {
    for (const label of this.labels) {
      const height = TEXT_HEIGHT * metresPerPixel;
      label.scale.set(height * (label.userData.aspect as number), height, 1);
    }
  }

  dispose(): void {
    this.#line.geometry.dispose();
    this.#line.material.dispose();
    for (const { material } of this.labels) {
      material.map?.dispose();
      material.dispose();
    }
  }
}

/** Hides the numbers that would cover another one. The first in the list win. */
export function declutter(labels: readonly THREE.Sprite[], camera: THREE.Camera, width: number, height: number): void {
  const shown: { left: number; right: number; top: number; bottom: number }[] = [];
  for (const label of labels) {
    const { x, y } = new THREE.Vector3().copy(label.position).project(camera);
    const wide = TEXT_HEIGHT * (label.userData.aspect as number);
    const left = ((x + 1) / 2) * width - label.center.x * wide;
    const top = ((1 - y) / 2) * height - (1 - label.center.y) * TEXT_HEIGHT;
    const box = { left, right: left + wide, top, bottom: top + TEXT_HEIGHT };
    label.visible = shown.every((other) => box.left >= other.right || box.right <= other.left || box.top >= other.bottom || box.bottom <= other.top);
    if (label.visible) shown.push(box);
  }
}

function sprite(text: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  const font = "600 48px system-ui, sans-serif";
  context.font = font;
  canvas.width = Math.ceil(context.measureText(text).width) + 16;
  canvas.height = 64;
  context.font = font;
  context.textBaseline = "middle";
  context.lineJoin = "round";
  // A light edge keeps the numbers readable on any grey.
  context.lineWidth = 12;
  context.strokeStyle = "rgb(235 238 240 / 0.9)";
  context.strokeText(text, 8, 34);
  context.fillStyle = "#1d2226";
  context.fillText(text, 8, 34);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthTest: false, fog: false }));
  label.userData.aspect = canvas.width / canvas.height;
  label.renderOrder = 20;
  return label;
}
