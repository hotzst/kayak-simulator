import { newSample, type River, type Vec2 } from '../river/types';
import type { KayakState } from './kayak';
import type { PaddleForce } from './paddle';
import { GRAVITY, type KayakParams } from './params';

const sample = newSample();
const grad: Vec2 = { x: 0, y: 0 };

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth01 = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** Quantities worth looking at while tuning; filled in by `stepKayak`. */
export interface KayakTelemetry {
  /** Current at the hull centre, m/s. */
  waterVx: number;
  waterVy: number;
  /** Depth at the hull centre, m. */
  depth: number;
  /** Shallowest depth under any hull point, m. */
  minDepth: number;
  /** True if any hull point is touching the bed. */
  grounded: boolean;
}

export const newTelemetry = (): KayakTelemetry => ({
  waterVx: 0,
  waterVy: 0,
  depth: 0,
  minDepth: 0,
  grounded: false,
});

/**
 * Advances the kayak by `dt` under paddle, water and ground forces
 * (semi-implicit Euler). Obstacle collisions are resolved separately.
 *
 * Water and ground act at several points along the keel rather than at the
 * centre. That is what makes the river interesting: when bow and stern sit in
 * different current (an eddy line, the cushion beside a rock) the hull is
 * turned, and sideways motion is resisted much more than forward motion.
 */
export function stepKayak(
  k: KayakState,
  paddle: PaddleForce | null,
  river: River,
  p: KayakParams,
  dt: number,
  telemetry?: KayakTelemetry,
): void {
  const c = Math.cos(k.heading);
  const s = Math.sin(k.heading);
  let fx = 0;
  let fy = 0;
  let torque = 0;
  let minDepth = Infinity;
  let grounded = false;
  let wetShare = 0;

  for (const h of p.hull) {
    const rx = c * h.x;
    const ry = s * h.x;
    river.sample(k.x + rx, k.y + ry, sample);
    const depth = sample.depth;
    if (depth < minDepth) minDepth = depth;

    // Velocity of this hull point over ground, and relative to the water.
    const pvx = k.vx - k.omega * ry;
    const pvy = k.vy + k.omega * rx;
    const relX = pvx - sample.vx;
    const relY = pvy - sample.vy;
    const along = relX * c + relY * s;
    const across = -relX * s + relY * c;

    // Water resistance, fading out where there is too little water to float in
    // and rising in the shallows.
    const wet = smooth01(depth / p.floatDepth);
    wetShare += wet * h.weight;
    const shallowness = 1 - clamp01((depth - p.groundDepth) / (p.shallowDepth - p.groundDepth));
    const scale = h.weight * wet * (1 + p.shallowDragGain * shallowness * shallowness);
    const fAlong = -scale * (p.forwardDragLinear + p.forwardDragQuadratic * Math.abs(along)) * along;
    const fAcross = -scale * (p.lateralDragLinear + p.lateralDragQuadratic * Math.abs(across)) * across;
    let px = fAlong * c - fAcross * s;
    let py = fAlong * s + fAcross * c;

    // Grounding: the bed carries the hull. Its reaction has a horizontal
    // component down the bed slope, which slides a beached boat back towards
    // deeper water, plus a viscous scrape (no static friction, so the boat can
    // never be trapped on the bank).
    const deficit = Math.min(p.groundDepth, p.groundDepth - depth);
    if (deficit > 0) {
      grounded = true;
      river.bedGradient(k.x + rx, k.y + ry, grad);
      const slope = Math.hypot(grad.x, grad.y);
      const limit = slope > 2 ? 2 / slope : 1;
      const normal = h.weight * p.groundStiffness * deficit * limit;
      const scrape = h.weight * p.groundDrag * (deficit / p.groundDepth);
      px += -normal * grad.x - scrape * pvx;
      py += -normal * grad.y - scrape * pvy;
    }

    fx += px;
    fy += py;
    torque += rx * py - ry * px;
  }

  // Pull down the slope of the water surface (the same thing that drives the
  // current). Limited so noisy surface data cannot fling the boat.
  river.surfaceGradient(k.x, k.y, grad);
  const slope = Math.hypot(grad.x, grad.y);
  const limit = slope > 0.1 ? 0.1 / slope : 1;
  const pull = -p.mass * GRAVITY * p.surfaceSlopeFactor * wetShare * limit;
  fx += pull * grad.x;
  fy += pull * grad.y;

  if (paddle) {
    fx += paddle.fx;
    fy += paddle.fy;
    torque += (paddle.x - k.x) * paddle.fy - (paddle.y - k.y) * paddle.fx;
  }

  torque -= p.angularDamping * wetShare * k.omega;

  k.vx += (fx / p.mass) * dt;
  k.vy += (fy / p.mass) * dt;
  k.omega += (torque / p.inertia) * dt;
  k.x += k.vx * dt;
  k.y += k.vy * dt;
  k.heading += k.omega * dt;
  if (k.heading > Math.PI) k.heading -= 2 * Math.PI;
  else if (k.heading < -Math.PI) k.heading += 2 * Math.PI;

  if (telemetry) {
    river.sample(k.x, k.y, sample);
    telemetry.waterVx = sample.vx;
    telemetry.waterVy = sample.vy;
    telemetry.depth = sample.depth;
    telemetry.minDepth = minDepth;
    telemetry.grounded = grounded;
  }
}
