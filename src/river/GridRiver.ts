import type { Bounds, River, RiverData, RiverSample, Vec2 } from './types';

/**
 * `River` backed by regular grids, sampled with bilinear interpolation so that
 * every quantity is continuous across cell borders. Gradients use central
 * differences of the interpolated field, which keeps them continuous too.
 * Positions outside the grid clamp to the nearest edge value.
 */
export class GridRiver implements River {
  readonly name: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly bounds: Bounds;
  readonly resolution: number;
  readonly obstacles;
  readonly boundaries;
  readonly course;

  private readonly data: RiverData;
  // Scratch state written by locate().
  private i00 = 0;
  private i10 = 0;
  private i01 = 0;
  private i11 = 0;
  private fx = 0;
  private fy = 0;

  constructor(data: RiverData) {
    this.data = data;
    this.name = data.name;
    this.metadata = data.metadata;
    this.obstacles = data.obstacles;
    this.boundaries = data.boundaries;
    this.course = data.course;
    const g = data.grid;
    this.resolution = g.cellSize;
    this.bounds = {
      minX: g.originX,
      minY: g.originY,
      maxX: g.originX + (g.width - 1) * g.cellSize,
      maxY: g.originY + (g.height - 1) * g.cellSize,
    };
  }

  private locate(x: number, y: number): void {
    const g = this.data.grid;
    let u = (x - g.originX) / g.cellSize;
    let v = (y - g.originY) / g.cellSize;
    const maxU = g.width - 1;
    const maxV = g.height - 1;
    u = u < 0 ? 0 : u > maxU ? maxU : u;
    v = v < 0 ? 0 : v > maxV ? maxV : v;
    let i = Math.floor(u);
    let j = Math.floor(v);
    if (i >= maxU) i = maxU - 1;
    if (j >= maxV) j = maxV - 1;
    this.fx = u - i;
    this.fy = v - j;
    this.i00 = j * g.width + i;
    this.i10 = this.i00 + 1;
    this.i01 = this.i00 + g.width;
    this.i11 = this.i01 + 1;
  }

  private lerp(layer: Float32Array): number {
    const a = layer[this.i00] + (layer[this.i10] - layer[this.i00]) * this.fx;
    const b = layer[this.i01] + (layer[this.i11] - layer[this.i01]) * this.fx;
    return a + (b - a) * this.fy;
  }

  private at(layer: Float32Array, x: number, y: number): number {
    this.locate(x, y);
    return this.lerp(layer);
  }

  private gradient(layer: Float32Array, x: number, y: number, out: Vec2): Vec2 {
    const h = this.data.grid.cellSize;
    out.x = (this.at(layer, x + h, y) - this.at(layer, x - h, y)) / (2 * h);
    out.y = (this.at(layer, x, y + h) - this.at(layer, x, y - h)) / (2 * h);
    return out;
  }

  sample(x: number, y: number, out: RiverSample): RiverSample {
    const d = this.data;
    this.locate(x, y);
    out.bed = this.lerp(d.bed);
    out.depth = this.lerp(d.depth);
    out.surface = this.lerp(d.surface);
    out.vx = this.lerp(d.velX);
    out.vy = this.lerp(d.velY);
    return out;
  }

  bedElevation(x: number, y: number): number {
    return this.at(this.data.bed, x, y);
  }

  depth(x: number, y: number): number {
    return this.at(this.data.depth, x, y);
  }

  surfaceElevation(x: number, y: number): number {
    return this.at(this.data.surface, x, y);
  }

  velocity(x: number, y: number, out: Vec2): Vec2 {
    this.locate(x, y);
    out.x = this.lerp(this.data.velX);
    out.y = this.lerp(this.data.velY);
    return out;
  }

  flowSpeed(x: number, y: number): number {
    this.locate(x, y);
    return Math.hypot(this.lerp(this.data.velX), this.lerp(this.data.velY));
  }

  flowDirection(x: number, y: number): number {
    this.locate(x, y);
    return Math.atan2(this.lerp(this.data.velY), this.lerp(this.data.velX));
  }

  bedGradient(x: number, y: number, out: Vec2): Vec2 {
    return this.gradient(this.data.bed, x, y, out);
  }

  surfaceGradient(x: number, y: number, out: Vec2): Vec2 {
    return this.gradient(this.data.surface, x, y, out);
  }
}
