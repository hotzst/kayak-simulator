import type { River } from '../river/types';

/** A derived scalar field over a river's extent, for rendering only. */
export class ScalarGrid {
  readonly values: Float32Array;

  private constructor(
    readonly originX: number,
    readonly originY: number,
    readonly cell: number,
    readonly width: number,
    readonly height: number,
  ) {
    this.values = new Float32Array(width * height);
  }

  static fromRiver(river: River, cell: number, fn: (x: number, y: number) => number): ScalarGrid {
    const b = river.bounds;
    const w = Math.floor((b.maxX - b.minX) / cell) + 1;
    const h = Math.floor((b.maxY - b.minY) / cell) + 1;
    const grid = new ScalarGrid(b.minX, b.minY, cell, w, h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) grid.values[j * w + i] = fn(b.minX + i * cell, b.minY + j * cell);
    }
    return grid;
  }

  /** Bilinear lookup, clamped at the edges. */
  at(x: number, y: number): number {
    const maxU = this.width - 1;
    const maxV = this.height - 1;
    let u = (x - this.originX) / this.cell;
    let v = (y - this.originY) / this.cell;
    u = u < 0 ? 0 : u > maxU ? maxU : u;
    v = v < 0 ? 0 : v > maxV ? maxV : v;
    const i = Math.min(maxU - 1, Math.floor(u));
    const j = Math.min(maxV - 1, Math.floor(v));
    const fx = u - i;
    const fy = v - j;
    const k = j * this.width + i;
    const a = this.values[k] + (this.values[k + 1] - this.values[k]) * fx;
    const b = this.values[k + this.width] + (this.values[k + this.width + 1] - this.values[k + this.width]) * fx;
    return a + (b - a) * fy;
  }

  /** In-place box blur with the given radius in cells. */
  blur(radius: number): this {
    const { width: w, height: h, values } = this;
    const tmp = new Float32Array(values.length);
    const pass = (src: Float32Array, dst: Float32Array, n: number, stride: number, lines: number, lineStride: number) => {
      for (let l = 0; l < lines; l++) {
        const base = l * lineStride;
        let sum = 0;
        let count = 0;
        for (let k = 0; k <= radius && k < n; k++) {
          sum += src[base + k * stride];
          count++;
        }
        for (let k = 0; k < n; k++) {
          dst[base + k * stride] = sum / count;
          const add = k + radius + 1;
          const drop = k - radius;
          if (add < n) {
            sum += src[base + add * stride];
            count++;
          }
          if (drop >= 0) {
            sum -= src[base + drop * stride];
            count--;
          }
        }
      }
    };
    pass(values, tmp, w, 1, h, w);
    pass(tmp, values, h, w, w, 1);
    return this;
  }
}
