// Fields the renderer derives from the river asset. Nothing here is authored:
// where the water looks white or calm follows from the asset's depth and
// velocity, so the picture cannot disagree with the physics.

import { newSample, type River, type Vec2 } from '../river/types';
import { ScalarGrid } from './ScalarGrid';

const G = 9.81;
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Whitewater intensity, 0 (smooth) .. 1 (white).
 *
 * Two ingredients, both read off the flow field:
 *  - Froude number v / sqrt(g d): fast, shallow water breaks into waves.
 *  - Velocity gradient (strain and vorticity): water tearing past obstacles
 *    and along eddy lines is turbulent.
 */
export function whitewaterField(river: River): ScalarGrid {
  const s = newSample();
  const a: Vec2 = { x: 0, y: 0 };
  const b: Vec2 = { x: 0, y: 0 };
  const h = river.resolution;
  return ScalarGrid.fromRiver(river, h, (x, y) => {
    river.sample(x, y, s);
    if (s.depth < 0.03) return 0;
    const froude = Math.hypot(s.vx, s.vy) / Math.sqrt(G * Math.max(s.depth, 0.05));
    river.velocity(x + h, y, a);
    river.velocity(x - h, y, b);
    const dudx = (a.x - b.x) / (2 * h);
    const dvdx = (a.y - b.y) / (2 * h);
    river.velocity(x, y + h, a);
    river.velocity(x, y - h, b);
    const dudy = (a.x - b.x) / (2 * h);
    const dvdy = (a.y - b.y) / (2 * h);
    const strain = Math.hypot(dudx - dvdy, dudy + dvdx);
    const curl = Math.abs(dvdx - dudy);
    const rough = smoothstep(0.8, 1.6, froude) * 0.9 + smoothstep(0.35, 1.4, strain + 0.5 * curl) * 0.7;
    return Math.min(1, rough) * smoothstep(0.03, 0.25, s.depth);
  }).blur(1);
}

/** How close a point is to water: ~0.5 at the waterline, falling to 0 inland. */
export function wetnessField(river: River): ScalarGrid {
  const radius = Math.max(1, Math.round(5 / river.resolution));
  return ScalarGrid.fromRiver(river, river.resolution, (x, y) => (river.depth(x, y) > 0.02 ? 1 : 0))
    .blur(radius)
    .blur(radius);
}
