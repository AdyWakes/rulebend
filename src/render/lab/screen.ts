import * as THREE from "three";

/** The words on the big screen. All of them come from the mission and the run that is played. */
export interface ScreenText {
  readonly title: string;
  readonly number: string;
  readonly rows: readonly ScreenRow[];
}

export interface ScreenRow {
  readonly name: string;
  readonly value: string;
  readonly tone?: "goal" | "passed" | "failed";
}

const [WIDTH, HEIGHT] = [1024, 410];
const MARGIN = 36;
const HEAD = 78;
const TONES = { goal: "#ffb92e", passed: "#5fe08d", failed: "#ff7a66" } as const;

/** The big screen on the wall. It is drawn anew whenever its text changes. */
export class BigScreen {
  readonly texture: THREE.CanvasTexture;
  readonly #pen: CanvasRenderingContext2D;
  #shown = "";

  constructor() {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [WIDTH, HEIGHT];
    this.#pen = canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = false; // as in the files
    this.texture.anisotropy = 4;
  }

  show(text: ScreenText): void {
    const key = JSON.stringify(text);
    if (key === this.#shown) return;
    this.#shown = key;
    const pen = this.#pen;
    pen.fillStyle = "#0b141b";
    pen.fillRect(0, 0, WIDTH, HEIGHT);
    pen.fillStyle = "#23566b";
    pen.fillRect(0, 0, WIDTH, HEAD);
    this.#line(text.title.toUpperCase(), text.number.toUpperCase(), HEAD / 2, 46, "#e9f1f4", "#b9d3dd");
    const step = (HEIGHT - HEAD) / text.rows.length;
    text.rows.forEach(({ name, value, tone }, i) => {
      const middle = HEAD + (i + 0.5) * step;
      if (i > 0) {
        pen.fillStyle = "#24333d";
        pen.fillRect(MARGIN, HEAD + i * step - 1, WIDTH - 2 * MARGIN, 2);
      }
      const color = tone && TONES[tone];
      this.#line(name.toUpperCase(), value, middle, 62, color ?? "#8fb2c1", color ?? "#eef4f6");
    });
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }

  #line(left: string, right: string, y: number, size: number, leftColor: string, rightColor: string): void {
    const pen = this.#pen;
    pen.textBaseline = "middle";
    pen.font = `600 ${size}px system-ui, "Segoe UI", Roboto, sans-serif`;
    pen.textAlign = "right";
    pen.fillStyle = rightColor;
    pen.fillText(right, WIDTH - MARGIN, y + 3);
    pen.textAlign = "left";
    pen.fillStyle = leftColor;
    // Never into the value.
    pen.fillText(left, MARGIN, y + 3, WIDTH - 2 * MARGIN - pen.measureText(right).width - 40);
  }
}
