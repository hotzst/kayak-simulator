// A course is what is paddled on a river: where to start, an optional series
// of gates, and the finish line. It is game design, not geography, so it can
// come from a level file as well as (optionally) from a river asset. Both use
// the JSON shape parsed here.

import { RiverAssetError } from './reader';
import type { Vec2 } from './types';

/**
 * A slalom gate: two buoys. It counts when the kayak passes between them with
 * `left` on its left-hand side.
 */
export interface Gate {
  left: Vec2;
  right: Vec2;
}

export interface Course {
  start: { x: number; y: number; heading: number };
  /** To be passed in this order. May be empty. */
  gates: Gate[];
  /** Finish line segment; crossing it (either way) ends the run. */
  finish: { a: Vec2; b: Vec2 };
}

type Pair = [number, number];

/** JSON form of a course. Angles are degrees counter-clockwise from east. */
export interface CourseJson {
  start: { position: Pair; heading_deg: number };
  gates?: (
    | { left: Pair; right: Pair }
    /** Gate across the direction of travel `heading_deg`, `width` metres wide. */
    | { center: Pair; heading_deg: number; width: number }
  )[];
  finish: { a: Pair; b: Pair };
}

export function parseCourse(json: CourseJson, where = 'course'): Course {
  const fail = (msg: string): never => {
    throw new RiverAssetError(`${where}: ${msg}`);
  };
  const vec = (p: unknown, what: string): Vec2 => {
    if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
      return fail(`${what} must be an [x, y] pair of numbers`);
    }
    return { x: p[0], y: p[1] };
  };
  const num = (v: unknown, what: string): number => (typeof v === 'number' && Number.isFinite(v) ? v : fail(`${what} must be a number`));

  if (!json || typeof json !== 'object') fail('must be an object');
  const start = vec(json.start?.position, 'start.position');
  const heading = (num(json.start?.heading_deg, 'start.heading_deg') * Math.PI) / 180;

  if (json.gates !== undefined && !Array.isArray(json.gates)) fail('gates must be an array');
  const gates = (json.gates ?? []).map((g, i): Gate => {
    if (!g || typeof g !== 'object') return fail(`gate ${i + 1} must be an object`);
    if ('center' in g) {
      const c = vec(g.center, `gate ${i + 1} center`);
      const h = (num(g.heading_deg, `gate ${i + 1} heading_deg`) * Math.PI) / 180;
      const half = num(g.width, `gate ${i + 1} width`) / 2;
      if (!(half > 0)) fail(`gate ${i + 1} width must be > 0`);
      // Left of the direction of travel is the heading turned 90 degrees CCW.
      const lx = -Math.sin(h) * half;
      const ly = Math.cos(h) * half;
      return { left: { x: c.x + lx, y: c.y + ly }, right: { x: c.x - lx, y: c.y - ly } };
    }
    return { left: vec(g.left, `gate ${i + 1} left`), right: vec(g.right, `gate ${i + 1} right`) };
  });

  return {
    start: { x: start.x, y: start.y, heading },
    gates,
    finish: { a: vec(json.finish?.a, 'finish.a'), b: vec(json.finish?.b, 'finish.b') },
  };
}
