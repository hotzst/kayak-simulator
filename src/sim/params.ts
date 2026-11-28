// All tunable physics numbers live here. Units are SI.

export interface HullPoint {
  /** Position along the keel, m (+ = towards the bow). */
  x: number;
  /** Collision radius, m. */
  radius: number;
  /** Share of the hull's water / ground forces acting here (sums to 1). */
  weight: number;
}

export interface KayakParams {
  /** Boat + paddler + entrained water, kg. */
  mass: number;
  /** Yaw moment of inertia, kg m^2. */
  inertia: number;
  /** Points along the keel where water, ground and obstacles act on the hull. */
  hull: HullPoint[];

  // Water resistance on the velocity RELATIVE to the local current,
  // F = -(linear + quadratic * |u|) * u, separately along and across the hull.
  forwardDragLinear: number;
  forwardDragQuadratic: number;
  lateralDragLinear: number;
  lateralDragQuadratic: number;
  /** Extra yaw damping on top of what the lateral drag at bow/stern gives, N m s. */
  angularDamping: number;
  /** Fraction of the downhill pull along the water surface that is applied. */
  surfaceSlopeFactor: number;

  // Depth effects.
  /** Below this depth the hull starts to lose contact with the water, m. */
  floatDepth: number;
  /** Below this depth the hull touches the bed, m. */
  groundDepth: number;
  /** Below this depth hull drag starts to rise, m. */
  shallowDepth: number;
  /** Drag multiplier added at the grounding depth. */
  shallowDragGain: number;
  /** Vertical stiffness of the bed under a grounded hull, N/m. */
  groundStiffness: number;
  /** Viscous drag of a fully grounded hull, N s/m. */
  groundDrag: number;

  // Paddle.
  /** Time in the water and in the air of an unhurried stroke, s. */
  strokeDuration: number;
  strokeRecovery: number;
  /** How much faster than that the strokes can get when the presses come quickly. */
  maxTempo: number;
  strokePeakForce: number;
  reversePeakForce: number;
  /** Blade speed relative to the boat, m/s. Thrust fades as the water catches up. */
  bladeSpeed: number;
  // Power stroke (a tap): the blade runs parallel to the keel.
  /** Lateral distance of the blade from the keel, m. */
  bladeOffset: number;
  /** Blade position along the keel at the catch and exit of a forward stroke, m. */
  bladeCatchX: number;
  bladeExitX: number;
  // Sweep stroke (key kept down): the blade runs an arc around the paddler.
  sweepRadius: number;
  /** Angle off the bow where the arc starts; it ends the same angle off the stern. rad. */
  sweepStartAngle: number;
  /** Hold time after the catch at which the stroke starts / finishes opening into a sweep, s. */
  sweepHoldStart: number;
  sweepHoldFull: number;
  /** How long a tap is remembered while another stroke is still in the water, s. */
  inputBuffer: number;

  // Obstacle collisions.
  restitution: number;
  friction: number;
}

export const DEFAULT_KAYAK: KayakParams = {
  mass: 100,
  inertia: 34,
  hull: [
    { x: 1.1, radius: 0.22, weight: 0.15 },
    { x: 0.55, radius: 0.3, weight: 0.2 },
    { x: 0, radius: 0.33, weight: 0.3 },
    { x: -0.55, radius: 0.3, weight: 0.2 },
    { x: -1.1, radius: 0.22, weight: 0.15 },
  ],

  forwardDragLinear: 22,
  forwardDragQuadratic: 14,
  lateralDragLinear: 100,
  lateralDragQuadratic: 40,
  angularDamping: 15,
  surfaceSlopeFactor: 1,

  floatDepth: 0.15,
  groundDepth: 0.12,
  shallowDepth: 0.45,
  shallowDragGain: 1.5,
  groundStiffness: 18000,
  groundDrag: 600,

  strokeDuration: 0.55,
  strokeRecovery: 0.15,
  maxTempo: 1.6,
  strokePeakForce: 170,
  reversePeakForce: 140,
  bladeSpeed: 5,
  bladeOffset: 0.1,
  bladeCatchX: 0.85,
  bladeExitX: -0.35,
  sweepRadius: 1.2,
  sweepStartAngle: 0.6,
  sweepHoldStart: 0.12,
  sweepHoldFull: 0.3,
  inputBuffer: 0.25,

  restitution: 0.2,
  friction: 0.05,
};

export const GRAVITY = 9.81;
