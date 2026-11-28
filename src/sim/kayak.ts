export interface KayakState {
  /** Position of the hull centre, m. */
  x: number;
  y: number;
  /** Radians, counter-clockwise from east. */
  heading: number;
  /** Velocity over ground, m/s. */
  vx: number;
  vy: number;
  /** Yaw rate, rad/s (+ = turning left). */
  omega: number;
  /**
   * Only 'upright' is simulated so far. The other values reserve room for
   * capsizing, rolling and swimming without changing the state shape.
   */
  condition: 'upright' | 'capsized' | 'swimming';
}

export const newKayak = (x = 0, y = 0, heading = 0): KayakState => ({
  x,
  y,
  heading,
  vx: 0,
  vy: 0,
  omega: 0,
  condition: 'upright',
});

export function copyKayak(from: KayakState, to: KayakState): void {
  to.x = from.x;
  to.y = from.y;
  to.heading = from.heading;
  to.vx = from.vx;
  to.vy = from.vy;
  to.omega = from.omega;
  to.condition = from.condition;
}
