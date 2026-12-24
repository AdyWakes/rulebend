import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { InterleavedBufferAttribute } from "three";

const MOST_PIECES = 1000;

/** The way an object has come. It grows without making new buffers. */
export class PathLine {
  readonly line: Line2;
  readonly #numbers: Float32Array;
  readonly #spacing: number;
  #points: number[] = [];

  /** Points closer together than `spacing`, in metres, are left out. */
  constructor(color: number, width: number, opacity: number, spacing: number) {
    const geometry = new LineGeometry();
    geometry.setPositions(new Float32Array(3 * (MOST_PIECES + 1)));
    this.#numbers = (geometry.attributes.instanceStart as InterleavedBufferAttribute).data.array as Float32Array;
    this.line = new Line2(geometry, new LineMaterial({ color, linewidth: width, opacity, transparent: true, depthWrite: false }));
    this.line.frustumCulled = false;
    this.line.renderOrder = 10;
    this.#spacing = spacing;
    this.clear();
  }

  set color(color: number) {
    this.line.material.color.set(color);
  }

  get points(): readonly number[] {
    return this.#points;
  }

  clear(): void {
    this.#points = [];
    this.line.geometry.instanceCount = 0;
  }

  add(x: number, y: number, z: number): void {
    const points = this.#points;
    const pieces = points.length / 3 - 1;
    if (pieces >= MOST_PIECES) return;
    const [lastX, lastY, lastZ] = points.slice(-3);
    if (lastX !== undefined && Math.hypot(x - lastX, y - lastY!, z - lastZ!) < this.#spacing) return;
    points.push(x, y, z);
    if (lastX === undefined) return;
    this.#numbers.set([lastX, lastY!, lastZ!, x, y, z], 6 * pieces);
    this.line.geometry.instanceCount = pieces + 1;
    (this.line.geometry.attributes.instanceStart as InterleavedBufferAttribute).data.needsUpdate = true;
  }

  /** Shows the same way as another one. */
  copy(other: PathLine): void {
    this.clear();
    const { points } = other;
    for (let i = 0; i < points.length; i += 3) this.add(points[i]!, points[i + 1]!, points[i + 2]!);
  }

  dispose(): void {
    this.line.geometry.dispose();
    this.line.material.dispose();
  }
}
