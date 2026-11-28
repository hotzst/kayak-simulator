import type { Obstacle, ObstacleShape, Vec2 } from '../river/types';
import type { KayakState } from './kayak';
import type { KayakParams } from './params';

export interface Contact {
  /** Contact point on the obstacle surface, m. */
  x: number;
  y: number;
  /** Unit normal pointing from the obstacle towards the hull. */
  nx: number;
  ny: number;
  obstacleId: string;
}

interface Hit {
  /** How far the circle overlaps the shape, m (> 0 means touching). */
  depth: number;
  nx: number;
  ny: number;
}
const hit: Hit = { depth: 0, nx: 0, ny: 0 };

/** Overlap of a circle with an obstacle shape. Returns false if they are apart. */
export function circleVsShape(cx: number, cy: number, radius: number, shape: ObstacleShape, out: Hit): boolean {
  if (shape.type === 'circle') {
    const dx = cx - shape.x;
    const dy = cy - shape.y;
    const dist = Math.hypot(dx, dy);
    const depth = radius + shape.radius - dist;
    if (depth <= 0) return false;
    out.depth = depth;
    // Dead centre: any direction gets us out.
    out.nx = dist > 1e-9 ? dx / dist : 1;
    out.ny = dist > 1e-9 ? dy / dist : 0;
    return true;
  }

  // Polygon: closest point on the outline, plus an inside test so a circle
  // whose centre has ended up inside is still pushed out the short way.
  const pts = shape.points;
  let bestD2 = Infinity;
  let bx = 0;
  let by = 0;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a: Vec2 = pts[j];
    const b: Vec2 = pts[i];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const len2 = ex * ex + ey * ey;
    let t = len2 > 0 ? ((cx - a.x) * ex + (cy - a.y) * ey) / len2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = a.x + ex * t;
    const qy = a.y + ey * t;
    const d2 = (cx - qx) * (cx - qx) + (cy - qy) * (cy - qy);
    if (d2 < bestD2) {
      bestD2 = d2;
      bx = qx;
      by = qy;
    }
    if (a.y > cy !== b.y > cy && cx < a.x + ((cy - a.y) / (b.y - a.y)) * ex) inside = !inside;
  }
  const dist = Math.sqrt(bestD2);
  const depth = inside ? radius + dist : radius - dist;
  if (depth <= 0) return false;
  let nx = cx - bx;
  let ny = cy - by;
  if (dist > 1e-9) {
    nx /= dist;
    ny /= dist;
  } else {
    nx = 1;
    ny = 0;
  }
  if (inside) {
    nx = -nx;
    ny = -ny;
  }
  out.depth = depth;
  out.nx = nx;
  out.ny = ny;
  return true;
}

/**
 * Pushes the hull out of any obstacle it overlaps and applies a rigid-body
 * impulse at the contact (with a little bounce and friction), so a hit both
 * deflects and spins the boat. The position fix is exact, so the hull cannot
 * sink into or tunnel through an obstacle at the speeds a river produces.
 */
export function resolveObstacleCollisions(
  k: KayakState,
  p: KayakParams,
  obstacles: readonly Obstacle[],
  contacts?: Contact[],
): void {
  if (contacts) contacts.length = 0;
  const reach = Math.abs(p.hull[0].x) + p.hull[0].radius + 0.5;

  for (let pass = 0; pass < 3; pass++) {
    let touched = false;
    for (const o of obstacles) {
      const far = reach + o.bounds.radius;
      const ox = o.bounds.x - k.x;
      const oy = o.bounds.y - k.y;
      if (ox * ox + oy * oy > far * far) continue;

      const c = Math.cos(k.heading);
      const s = Math.sin(k.heading);
      for (const h of p.hull) {
        const rx = c * h.x;
        const ry = s * h.x;
        if (!circleVsShape(k.x + rx, k.y + ry, h.radius, o.shape, hit)) continue;
        touched = true;
        const { nx, ny, depth } = hit;

        k.x += nx * depth;
        k.y += ny * depth;

        // Lever arm from the hull centre to the contact point.
        const ax = rx - nx * h.radius;
        const ay = ry - ny * h.radius;
        const vx = k.vx - k.omega * ay;
        const vy = k.vy + k.omega * ax;
        const vn = vx * nx + vy * ny;
        if (vn < 0) {
          const armN = ax * ny - ay * nx;
          const jn = (-(1 + p.restitution) * vn) / (1 / p.mass + (armN * armN) / p.inertia);
          const tx = -ny;
          const ty = nx;
          const vt = vx * tx + vy * ty;
          const armT = ax * ty - ay * tx;
          let jt = -vt / (1 / p.mass + (armT * armT) / p.inertia);
          const maxJt = p.friction * jn;
          jt = jt > maxJt ? maxJt : jt < -maxJt ? -maxJt : jt;
          const ix = jn * nx + jt * tx;
          const iy = jn * ny + jt * ty;
          k.vx += ix / p.mass;
          k.vy += iy / p.mass;
          k.omega += (ax * iy - ay * ix) / p.inertia;
        }
        if (contacts && pass === 0) {
          contacts.push({ x: k.x + ax, y: k.y + ay, nx, ny, obstacleId: o.id });
        }
      }
    }
    if (!touched) break;
  }
}
