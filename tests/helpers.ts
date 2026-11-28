import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GridRiver } from '../src/river/GridRiver';
import type { AssetReader } from '../src/river/reader';
import type { Obstacle, ObstacleShape, RiverData } from '../src/river/types';
import { actionFrame, NO_INPUT, type Action } from '../src/sim/actions';
import { SIM_DT, type Simulation } from '../src/sim/Simulation';

export const SYNTHETIC_DIR = join(__dirname, '../public/rivers/synthetic-test');

export function fsReader(dir: string): AssetReader {
  return {
    json: async (path) => JSON.parse(await readFile(join(dir, path), 'utf8')),
    binary: async (path) => {
      const buf = await readFile(join(dir, path));
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    },
  };
}

/** A flat rectangular lake/flume: uniform depth and current, start in the middle. */
export function uniformRiver(opts: {
  size?: number;
  depth?: number;
  vx?: number;
  vy?: number;
  obstacles?: ObstacleShape[];
}): GridRiver {
  const size = opts.size ?? 200;
  const n = size + 1;
  const fill = (v: number) => new Float32Array(n * n).fill(v);
  const depth = opts.depth ?? 2;
  const obstacles: Obstacle[] = (opts.obstacles ?? []).map((shape, i) => ({
    id: `o${i}`,
    kind: 'boulder',
    shape,
    bounds:
      shape.type === 'circle'
        ? { x: shape.x, y: shape.y, radius: shape.radius }
        : { x: shape.points[0].x, y: shape.points[0].y, radius: 50 },
  }));
  const data: RiverData = {
    name: 'uniform',
    metadata: {},
    grid: { originX: -size / 2, originY: -size / 2, cellSize: 1, width: n, height: n },
    bed: fill(-depth),
    depth: fill(depth),
    surface: fill(0),
    velX: fill(opts.vx ?? 0),
    velY: fill(opts.vy ?? 0),
    obstacles,
    boundaries: [],
    course: { start: { x: 0, y: 0, heading: 0 }, gates: [], finish: { a: { x: 1e6, y: 0 }, b: { x: 1e6, y: 1 } } },
  };
  return new GridRiver(data);
}

/** Runs the simulation for `seconds` with the given actions held down. */
export function run(sim: Simulation, seconds: number, held: Action[] = []): void {
  const frame = held.length ? actionFrame(held) : NO_INPUT;
  for (let i = 0, n = Math.round(seconds / SIM_DT); i < n; i++) sim.step(frame);
}

/** Number of simulation steps a key stays down for a tap (about 40 ms). */
export const TAP_STEPS = 5;

/**
 * Runs the simulation for `seconds`, tapping the given actions in turn at the
 * unhurried stroke rate times `tempo`. `runTaps(sim, 10, ['left_stroke',
 * 'right_stroke'])` is "paddle straight ahead".
 */
export function runTaps(sim: Simulation, seconds: number, cycle: Action[], tempo = 1): void {
  const period = Math.ceil((sim.params.strokeDuration + sim.params.strokeRecovery) / tempo / SIM_DT) + 1;
  for (let i = 0, n = Math.round(seconds / SIM_DT); i < n; i++) {
    const action = cycle[Math.floor(i / period) % cycle.length];
    const k = i % period;
    sim.step(k < TAP_STEPS ? actionFrame([action], k === 0 ? [action] : []) : NO_INPUT);
  }
}
