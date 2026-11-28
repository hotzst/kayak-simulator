// The game's own view of a river. Nothing in here knows about the on-disk
// asset format: adapters in ./format convert an asset into `RiverData`, and the
// rest of the game only talks to the `River` query interface.
//
// World frame: metres, x = east, y = north (so angles are counter-clockwise
// from east). Elevations are metres, z up.

import type { Course } from './course';

export type { Course, Gate } from './course';

export interface Vec2 {
  x: number;
  y: number;
}

export type ObstacleShape =
  | { type: 'circle'; x: number; y: number; radius: number }
  | { type: 'polygon'; points: Vec2[] };

export interface Obstacle {
  id: string;
  /** e.g. 'boulder', 'bridge_pier'. Open-ended: unknown kinds still collide. */
  kind: string;
  shape: ObstacleShape;
  /** Bounding circle, derived on load. */
  bounds: { x: number; y: number; radius: number };
}

export interface Boundary {
  id: string;
  side: 'left' | 'right' | 'island' | 'shore' | 'unknown';
  points: Vec2[];
}

export interface RiverGrid {
  /** World position of the centre of cell (0, 0). */
  originX: number;
  originY: number;
  cellSize: number;
  width: number;
  height: number;
}

/** Normalised, format-independent river data. Layers are row-major, row 0 = south. */
export interface RiverData {
  name: string;
  metadata: Record<string, unknown>;
  grid: RiverGrid;
  bed: Float32Array;
  depth: Float32Array;
  surface: Float32Array;
  velX: Float32Array;
  velY: Float32Array;
  obstacles: Obstacle[];
  boundaries: Boundary[];
  /** A course suggested by the asset, if it has one. */
  course: Course | null;
}

export interface RiverSample {
  /** Riverbed elevation, m. */
  bed: number;
  /** Water depth, m (0 on dry ground). */
  depth: number;
  /** Water surface elevation, m. */
  surface: number;
  /** Depth-averaged current, m/s. */
  vx: number;
  vy: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Everything the game may ask of a river. All queries are smooth in position. */
export interface River {
  readonly name: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly bounds: Bounds;
  /** Resolution of the underlying data, m. A hint for sampling density only. */
  readonly resolution: number;
  readonly obstacles: readonly Obstacle[];
  readonly boundaries: readonly Boundary[];
  /** A course suggested by the asset, if it has one. Levels may bring their own. */
  readonly course: Course | null;

  /** All fields at once; fills and returns `out`. */
  sample(x: number, y: number, out: RiverSample): RiverSample;
  bedElevation(x: number, y: number): number;
  depth(x: number, y: number): number;
  surfaceElevation(x: number, y: number): number;
  velocity(x: number, y: number, out: Vec2): Vec2;
  flowSpeed(x: number, y: number): number;
  /** Direction the water moves towards, radians CCW from east. */
  flowDirection(x: number, y: number): number;
  bedGradient(x: number, y: number, out: Vec2): Vec2;
  surfaceGradient(x: number, y: number, out: Vec2): Vec2;
}

export const newSample = (): RiverSample => ({ bed: 0, depth: 0, surface: 0, vx: 0, vy: 0 });
