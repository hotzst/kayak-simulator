import type { Course, River, Vec2 } from '../river/types';
import type { ActionFrame } from './actions';
import { resolveObstacleCollisions, type Contact } from './collision';
import { copyKayak, newKayak, type KayakState } from './kayak';
import { newTelemetry, stepKayak, type KayakTelemetry } from './kayakPhysics';
import { PaddleController } from './paddle';
import { DEFAULT_KAYAK, type KayakParams } from './params';

export type RunStatus = 'ready' | 'running' | 'finished';
export type GateStatus = 'pending' | 'passed' | 'missed';

/** Seconds added to the result for every gate that was not passed. */
export const GATE_PENALTY = 20;

/** Drifting this far from the start line starts the clock even without a stroke, m. */
export const START_RADIUS = 3;

/** Fixed simulation rate. Rendering interpolates between steps. */
export const SIM_DT = 1 / 120;

/**
 * The whole game state and its rules: one kayak on one river, a course with
 * a timer, optional gates and a finish line. Pure logic with no rendering or
 * input-device code, so it runs identically in the browser and in tests.
 */
export class Simulation {
  readonly river: River;
  readonly course: Course;
  readonly params: KayakParams;
  readonly kayak: KayakState;
  /** State before the latest step, for render interpolation. */
  readonly previous: KayakState;
  readonly paddle = new PaddleController();
  readonly telemetry: KayakTelemetry = newTelemetry();
  /** Obstacle contacts of the latest step. */
  readonly contacts: Contact[] = [];

  status: RunStatus = 'ready';
  /**
   * Run time in seconds. The clock starts with the first stroke, or when the
   * boat has left the start (a current would otherwise carry it down the
   * course for free), and stops at the finish.
   */
  time = 0;
  /**
   * Free paddling: while set, strokes do not start the run, so there is no
   * timer and no gates. Used for the introduction.
   */
  practice = false;
  /** One entry per gate of the course, in course order. */
  readonly gates: GateStatus[];
  /** Index of the gate to take next; equals `gates.length` when none are left. */
  nextGate = 0;

  /** @param course defaults to the course suggested by the river asset */
  constructor(river: River, course: Course | null = river.course, params: KayakParams = DEFAULT_KAYAK) {
    if (!course) throw new Error(`river "${river.name}" has no course and none was given`);
    this.river = river;
    this.course = course;
    this.params = params;
    this.gates = course.gates.map(() => 'pending');
    this.kayak = newKayak();
    this.previous = newKayak();
    this.reset();
  }

  reset(): void {
    const s = this.course.start;
    copyKayak(newKayak(s.x, s.y, s.heading), this.kayak);
    copyKayak(this.kayak, this.previous);
    this.paddle.reset();
    this.contacts.length = 0;
    this.status = 'ready';
    this.time = 0;
    this.gates.fill('pending');
    this.nextGate = 0;
  }

  get missedGates(): number {
    let n = 0;
    for (const g of this.gates) if (g === 'missed') n++;
    return n;
  }

  /** Time added for missed gates so far, s. */
  get penalty(): number {
    return this.missedGates * GATE_PENALTY;
  }

  /** The result: paddling time plus penalties. */
  get totalTime(): number {
    return this.time + this.penalty;
  }

  step(input: ActionFrame, dt: number = SIM_DT): void {
    const k = this.kayak;
    copyKayak(k, this.previous);

    const paddle = this.paddle.update(dt, input, k, this.river, this.params);
    if (this.status === 'ready' && !this.practice) {
      const s = this.course.start;
      const dx = k.x - s.x;
      const dy = k.y - s.y;
      if (this.paddle.stroke || dx * dx + dy * dy > START_RADIUS * START_RADIUS) this.status = 'running';
    }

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
      this.checkGates();
      const f = this.course.finish;
      if (segmentsCross(this.previous, k, f.a, f.b)) {
        this.status = 'finished';
        this.skipGatesBefore(this.gates.length);
      }
    }
  }

  /**
   * Gates count in course order. Going through a later gate first gives up
   * the ones skipped: they are marked missed and cost a penalty each.
   */
  private checkGates(): void {
    const p0 = this.previous;
    const p1 = this.kayak;
    const gates = this.course.gates;
    for (let i = this.nextGate; i < gates.length; i++) {
      const { left, right } = gates[i];
      if (!segmentsCross(p0, p1, left, right)) continue;
      // Only in the direction that keeps the left buoy on the left.
      if ((p1.x - p0.x) * (left.y - right.y) - (p1.y - p0.y) * (left.x - right.x) <= 0) continue;
      this.skipGatesBefore(i);
      this.gates[i] = 'passed';
      this.nextGate = i + 1;
      return;
    }
  }

  private skipGatesBefore(index: number): void {
    for (let i = this.nextGate; i < index; i++) this.gates[i] = 'missed';
    this.nextGate = index;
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
