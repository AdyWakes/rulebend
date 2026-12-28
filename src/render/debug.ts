import * as THREE from "three";
import type { SimWorld } from "../sim/world.ts";

/**
 * What really collides, drawn over the models: the lines come from Rapier itself. Green lines are the limits
 * of the target.
 */
export class DebugShapes {
  readonly group = new THREE.Group();
  readonly #lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, toneMapped: false }));

  constructor(ends: readonly [number, number], axis: "x" | "y") {
    this.#lines.frustumCulled = false;
    this.#lines.renderOrder = 20;
    this.group.add(this.#lines);
    const corners = ends.flatMap((at) => (axis === "x" ? [[at, 0.01, -2.5], [at, 0.01, 3.4], [at, 0.01, 0], [at, 1.2, 0]] : [[-1, at, 0], [30, at, 0]])).flat();
    const limits = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x00ff66, depthTest: false, toneMapped: false }));
    limits.geometry.setAttribute("position", new THREE.Float32BufferAttribute(corners, 3));
    limits.renderOrder = 21;
    this.group.add(limits);
  }

  update({ physics }: SimWorld): void {
    const { vertices, colors } = physics.debugRender();
    const { geometry } = this.#lines;
    const places = geometry.getAttribute("position");
    if (places?.count === vertices.length / 3) {
      (places.array as Float32Array).set(vertices);
      places.needsUpdate = true;
      return;
    }
    geometry.dispose();
    geometry.setAttribute("position", new THREE.BufferAttribute(vertices.slice(), 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors.slice(), 4));
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((object) => {
      if (!(object instanceof THREE.LineSegments)) return;
      object.geometry.dispose();
      (object.material as THREE.Material).dispose();
    });
  }
}
