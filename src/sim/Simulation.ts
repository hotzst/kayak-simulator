import type { River, Vec2 } from '../river/types';
import type { ActionFrame } from './actions';
import { resolveObstacleCollisions, type Contact } from './collision';
import { copyKayak, newKayak, type KayakState } from './kayak';
import { newTelemetry, stepKayak, type KayakTelemetry } from './kayakPhysics';
import { PaddleController } from './paddle';
import { DEFAULT_KAYAK, type KayakParams } from './params';

export type RunStatus = 'ready' | 'running' | 'finished';

/** Fixed simulation rate. Rendering interpolates between steps. */
export const SIM_DT = 1 / 120;

/**
 * The whole game state and its rules: one kayak on one river, a timer and a
 * finish line. Pure logic with no rendering or input-device code, so it runs
 * identically in the browser and in tests.
 */
export class Simulation {
  readonly river: River;
  readonly params: KayakParams;
  readonly kayak: KayakState;
  /** State before the latest step, for render interpolation. */
  readonly previous: KayakState;
  readonly paddle = new PaddleController();
  readonly telemetry: KayakTelemetry = newTelemetry();
  /** Obstacle contacts of the latest step. */
  readonly contacts: Contact[] = [];

  status: RunStatus = 'ready';
  /** Run time in seconds; starts with the first stroke, stops at the finish. */
  time = 0;

  constructor(river: River, params: KayakParams = DEFAULT_KAYAK) {
    this.river = river;
    this.params = params;
    this.kayak = newKayak();
    this.previous = newKayak();
    this.reset();
  }

  reset(): void {
    const s = this.river.course.start;
    copyKayak(newKayak(s.x, s.y, s.heading), this.kayak);
    copyKayak(this.kayak, this.previous);
    this.paddle.reset();
    this.contacts.length = 0;
    this.status = 'ready';
    this.time = 0;
  }

  step(input: ActionFrame, dt: number = SIM_DT): void {
    const k = this.kayak;
    copyKayak(k, this.previous);

    const paddle = this.paddle.update(dt, input, k, this.river, this.params);
    if (this.status === 'ready' && this.paddle.stroke) this.status = 'running';

    stepKayak(k, paddle, this.river, this.params, dt, this.telemetry);
    resolveObstacleCollisions(k, this.params, this.river.obstacles, this.contacts);
    this.keepInBounds();

    if (!Number.isFinite(k.x + k.y + k.heading + k.vx + k.vy + k.omega)) {
      // Should never happen; recover instead of rendering garbage forever.
      console.error('kayak state became non-finite, resetting');
      this.reset();
      return;
    }

    if (this.status === 'running') {
      this.time += dt;
      const f = this.river.course.finish;
      if (segmentsCross(this.previous, k, f.a, f.b)) this.status = 'finished';
    }
  }

  /** The asset ends somewhere; treat its edge as a soft wall. */
  private keepInBounds(): void {
    const k = this.kayak;
    const b = this.river.bounds;
    if (k.x < b.minX) {
      k.x = b.minX;
      if (k.vx < 0) k.vx = 0;
    } else if (k.x > b.maxX) {
      k.x = b.maxX;
      if (k.vx > 0) k.vx = 0;
    }
    if (k.y < b.minY) {
      k.y = b.minY;
      if (k.vy < 0) k.vy = 0;
    } else if (k.y > b.maxY) {
      k.y = b.maxY;
      if (k.vy > 0) k.vy = 0;
    }
  }
}

function segmentsCross(p0: Vec2, p1: Vec2, a: Vec2, b: Vec2): boolean {
  const side = (o: Vec2, d: Vec2, q: Vec2) => (d.x - o.x) * (q.y - o.y) - (d.y - o.y) * (q.x - o.x);
  const s1 = side(a, b, p0);
  const s2 = side(a, b, p1);
  if (s1 === s2 || s1 > 0 === s2 > 0) return false;
  return side(p0, p1, a) > 0 !== side(p0, p1, b) > 0;
}
