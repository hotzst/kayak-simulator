import { newSample, type River, type Vec2 } from '../river/types';
import type { ScalarGrid } from './ScalarGrid';

type RGB = [number, number, number];

const GRAVEL_BED: RGB = [150, 143, 128];
const WATER_SHALLOW: RGB = [112, 172, 165];
const WATER_DEEP: RGB = [30, 92, 108];
const FOAM: RGB = [240, 248, 246];
const GRASS: RGB = [84, 118, 62];
const GRAVEL_BANK: RGB = [182, 174, 156];

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hash(ix: number, iy: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in 0..1. */
function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * fx;
  const b = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * fx;
  return a + (b - a) * fy;
}

/** Texture resolution (pixels per metre) that keeps the river within GPU limits. */
export function textureScale(river: River, maxPixelsPerMetre = 3, maxSize = 4096): number {
  const b = river.bounds;
  return Math.min(maxPixelsPerMetre, maxSize / Math.max(b.maxX - b.minX, b.maxY - b.minY, 1));
}

function newCanvas(river: River, ppm: number): HTMLCanvasElement {
  const b = river.bounds;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round((b.maxX - b.minX) * ppm));
  canvas.height = Math.max(2, Math.round((b.maxY - b.minY) * ppm));
  return canvas;
}

/**
 * Paints the static picture of the river: bed showing through shallow water,
 * water darkening with depth, foam where the flow field says the water is
 * rough, banks, and the obstacles. Covers exactly `river.bounds`, north up.
 */
export function bakeRiverCanvas(river: River, foam: ScalarGrid, wetness: ScalarGrid, ppm: number): HTMLCanvasElement {
  const canvas = newCanvas(river, ppm);
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(width, height);
  const px = image.data;
  const b = river.bounds;
  const s = newSample();
  const grad: Vec2 = { x: 0, y: 0 };

  for (let j = 0; j < height; j++) {
    const y = b.maxY - (j + 0.5) / ppm;
    for (let i = 0; i < width; i++) {
      const x = b.minX + (i + 0.5) / ppm;
      river.sample(x, y, s);
      const fine = noise(x * 1.9, y * 1.9);
      const grain = 0.94 + 0.12 * hash(i, j);
      let r: number, g: number, bl: number;

      if (s.depth > 0.02) {
        const bedTone = (0.72 + 0.3 * fine) * grain;
        const tint = 1 - Math.exp(-s.depth / 1.4);
        const cover = 0.2 + 0.8 * (1 - Math.exp(-s.depth / 0.55));
        r = GRAVEL_BED[0] * bedTone * (1 - cover) + (WATER_SHALLOW[0] + (WATER_DEEP[0] - WATER_SHALLOW[0]) * tint) * cover;
        g = GRAVEL_BED[1] * bedTone * (1 - cover) + (WATER_SHALLOW[1] + (WATER_DEEP[1] - WATER_SHALLOW[1]) * tint) * cover;
        bl = GRAVEL_BED[2] * bedTone * (1 - cover) + (WATER_SHALLOW[2] + (WATER_DEEP[2] - WATER_SHALLOW[2]) * tint) * cover;

        // Foam, broken up by two octaves of noise.
        const f = foam.at(x, y);
        if (f > 0.01) {
          const streak = 0.6 * noise(x * 0.9, y * 0.9) + 0.4 * fine;
          const white = clamp01(f * (0.35 + 1.3 * streak)) * 0.85;
          r += (FOAM[0] - r) * white;
          g += (FOAM[1] - g) * white;
          bl += (FOAM[2] - bl) * white;
        }
        // Lighter rim at the waterline.
        if (s.depth < 0.12) {
          const rim = 0.3 * (1 - s.depth / 0.12);
          r += (205 - r) * rim;
          g += (218 - g) * rim;
          bl += (208 - bl) * rim;
        }
      } else {
        const bank = smoothstep(0.05, 0.32, wetness.at(x, y));
        const coarse = noise(x * 0.3, y * 0.3);
        const grassTone = (0.78 + 0.4 * coarse) * grain;
        const gravelTone = (0.84 + 0.22 * fine) * grain;
        river.bedGradient(x, y, grad);
        // Light from the north-west.
        const shade = Math.min(1.25, Math.max(0.72, 1 + 0.55 * (0.7 * grad.x - 0.7 * grad.y)));
        r = (GRASS[0] * grassTone * (1 - bank) + GRAVEL_BANK[0] * gravelTone * bank) * shade;
        g = (GRASS[1] * grassTone * (1 - bank) + GRAVEL_BANK[1] * gravelTone * bank) * shade;
        bl = (GRASS[2] * grassTone * (1 - bank) + GRAVEL_BANK[2] * gravelTone * bank) * shade;
      }

      const k = (j * width + i) * 4;
      px[k] = r;
      px[k + 1] = g;
      px[k + 2] = bl;
      px[k + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  drawObstacles(ctx, river, ppm);
  return canvas;
}

function drawObstacles(ctx: CanvasRenderingContext2D, river: River, ppm: number): void {
  const b = river.bounds;
  const cx = (x: number) => (x - b.minX) * ppm;
  const cy = (y: number) => (b.maxY - y) * ppm;
  const shadow = 0.45 * ppm;

  for (const o of river.obstacles) {
    const trace = (dx: number, dy: number) => {
      ctx.beginPath();
      if (o.shape.type === 'circle') {
        ctx.arc(cx(o.shape.x) + dx, cy(o.shape.y) + dy, o.shape.radius * ppm, 0, Math.PI * 2);
      } else {
        o.shape.points.forEach((p, i) => (i ? ctx.lineTo(cx(p.x) + dx, cy(p.y) + dy) : ctx.moveTo(cx(p.x) + dx, cy(p.y) + dy)));
        ctx.closePath();
      }
    };

    trace(shadow, shadow);
    ctx.fillStyle = 'rgba(10, 25, 30, 0.35)';
    ctx.fill();

    trace(0, 0);
    const ox = cx(o.bounds.x);
    const oy = cy(o.bounds.y);
    const rad = o.bounds.radius * ppm;
    if (o.kind === 'bridge_pier') {
      ctx.fillStyle = '#c9c8c0';
      ctx.fill();
      ctx.lineWidth = Math.max(1, 0.12 * ppm);
      ctx.strokeStyle = '#7d7c76';
      ctx.stroke();
    } else {
      const light = ctx.createRadialGradient(ox - rad * 0.35, oy - rad * 0.35, rad * 0.1, ox, oy, rad * 1.05);
      light.addColorStop(0, '#a9a59c');
      light.addColorStop(0.7, '#77736b');
      light.addColorStop(1, '#4f4c47');
      ctx.fillStyle = light;
      ctx.fill();
    }
  }
}

/** Debug view: water depth as a colour ramp, dry ground in grey. */
export function bakeDepthCanvas(river: River, ppm: number): HTMLCanvasElement {
  const canvas = newCanvas(river, ppm);
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(width, height);
  const px = image.data;
  const b = river.bounds;
  // dry, then 0 m .. 2.5 m
  const ramp: RGB[] = [
    [253, 231, 37],
    [94, 201, 98],
    [33, 145, 140],
    [59, 82, 139],
    [68, 1, 84],
  ];
  for (let j = 0; j < height; j++) {
    const y = b.maxY - (j + 0.5) / ppm;
    for (let i = 0; i < width; i++) {
      const d = river.depth(b.minX + (i + 0.5) / ppm, y);
      const k = (j * width + i) * 4;
      if (d <= 0.005) {
        px[k] = px[k + 1] = px[k + 2] = 58;
      } else {
        const t = clamp01(d / 2.5) * (ramp.length - 1);
        const n = Math.min(ramp.length - 2, Math.floor(t));
        const f = t - n;
        px[k] = ramp[n][0] + (ramp[n + 1][0] - ramp[n][0]) * f;
        px[k + 1] = ramp[n][1] + (ramp[n + 1][1] - ramp[n][1]) * f;
        px[k + 2] = ramp[n][2] + (ramp[n + 1][2] - ramp[n][2]) * f;
      }
      px[k + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
