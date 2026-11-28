import type { River, Vec2 } from '../river/types';
import type { Action, ActionFrame } from './actions';
import type { KayakState } from './kayak';
import type { KayakParams } from './params';

export type Side = 'left' | 'right';

export interface Stroke {
  side: Side;
  /** +1 forward stroke, -1 reverse stroke. */
  direction: 1 | -1;
  /** Progress from catch to exit, 0..1. */
  progress: number;
  /** Tempo of this stroke: 1 = unhurried, higher = quicker and harder. */
  rate: number;
  /** The action that started the stroke. */
  action: Action;
  /** How long that action stayed down after the catch, s. Stops at release. */
  held: number;
  /** False once the action has been let go during this stroke. */
  holding: boolean;
  /** 0 = power stroke along the hull, 1 = full sweep. Follows `held`. */
  sweep: number;
}

/** What a finished stroke was like. */
export interface CompletedStroke {
  side: Side;
  direction: 1 | -1;
  /** 0 = power stroke, 1 = full sweep. */
  sweep: number;
  /** Tempo it was paddled at, 1..maxTempo. */
  rate: number;
}

/** Force the paddle puts on the hull during one step, in world coordinates. */
export interface PaddleForce {
  /** Where the blade is, m. */
  x: number;
  y: number;
  /** Force on the kayak, N. */
  fx: number;
  fy: number;
}

const STROKES: Partial<Record<Action, { side: Side; direction: 1 | -1 }>> = {
  left_stroke: { side: 'left', direction: 1 },
  right_stroke: { side: 'right', direction: 1 },
  left_reverse: { side: 'left', direction: -1 },
  right_reverse: { side: 'right', direction: -1 },
};
const STROKE_ACTIONS = Object.keys(STROKES) as Action[];

const smooth01 = (x: number) => {
  const t = x < 0 ? 0 : x > 1 ? 1 : x;
  return t * t * (3 - 2 * t);
};

/**
 * Turns stroke actions into paddle forces.
 *
 * A stroke is a commitment: once the blade is in the water it runs to the
 * exit, followed by a short recovery, and only one blade can be in the water
 * at a time. The player controls two things.
 *
 * Tempo, through how quickly the presses follow each other. Unhurried presses
 * give strokes of `strokeDuration`; pressing faster than that rhythm speeds
 * the strokes up (to at most `maxTempo`). A quicker stroke moves the blade
 * faster through the water, so it pulls proportionally harder: more strokes
 * per second, each worth the same push, is more power and a higher top speed.
 *
 * Shape, through how long the key stays down:
 *
 *  - a tap is a power stroke: the blade is pulled straight back close to the
 *    hull, which mostly drives the boat forward and turns it only a little;
 *  - keeping the key down opens the stroke into a sweep: the blade travels a
 *    wide arc from bow to stern and the force follows that arc, which mostly
 *    turns the boat.
 *
 * Holding a key through the end of a stroke starts the next one on that side;
 * holding both sides alternates.
 *
 * Thrust depends on how fast the blade moves relative to the water it is in.
 */
export class PaddleController {
  /** The stroke in progress, if any. */
  stroke: Stroke | null = null;
  /** Force applied in the last step, or null. Kept for rendering / debugging. */
  force: PaddleForce | null = null;

  private readonly out: PaddleForce = { x: 0, y: 0, fx: 0, fy: 0 };
  private readonly water: Vec2 = { x: 0, y: 0 };
  private recovery = 0;
  private buffered: Action | null = null;
  private bufferAge = 0;
  private lastSide: Side = 'right';
  /** Number of strokes finished since the last reset. */
  completed = 0;
  /** The most recently finished stroke. */
  last: CompletedStroke | null = null;
  /** Current paddling tempo, 1..maxTempo, from the rhythm of the presses. */
  tempo = 1;
  private sincePress = Infinity;

  reset(): void {
    this.completed = 0;
    this.last = null;
    this.tempo = 1;
    this.sincePress = Infinity;
    this.stroke = null;
    this.force = null;
    this.recovery = 0;
    this.buffered = null;
    this.lastSide = 'right';
  }

  /** Progress of the current stroke, 0..1. */
  phase(): number {
    return this.stroke ? Math.min(1, this.stroke.progress) : 0;
  }

  update(dt: number, input: ActionFrame, k: KayakState, river: River, p: KayakParams): PaddleForce | null {
    const rhythm = p.strokeDuration + p.strokeRecovery;
    this.sincePress += dt;
    let pressed = false;
    for (const a of STROKE_ACTIONS) {
      if (input.pressed.has(a)) {
        this.buffered = a;
        this.bufferAge = 0;
        pressed = true;
      }
    }
    if (pressed && this.sincePress > 0.05) {
      // The time since the previous press sets the tempo, and the stroke
      // already in the water picks it up straight away.
      this.tempo = Math.min(p.maxTempo, Math.max(1, rhythm / this.sincePress));
      this.sincePress = 0;
      if (this.stroke) this.stroke.rate = this.tempo;
    } else if (this.sincePress > rhythm * 1.3) {
      this.tempo = 1;
    }
    if (this.buffered && (this.bufferAge += dt) > p.inputBuffer + p.strokeRecovery) this.buffered = null;

    const s = this.stroke;
    if (s) {
      s.progress += (dt * s.rate) / p.strokeDuration;
      if (s.holding && input.held.has(s.action)) s.held += dt;
      else s.holding = false;
      s.sweep = smooth01((s.held - p.sweepHoldStart) / (p.sweepHoldFull - p.sweepHoldStart));
      if (s.progress >= 1) {
        this.completed++;
        this.last = { side: s.side, direction: s.direction, sweep: s.sweep, rate: s.rate };
        this.lastSide = s.side;
        this.stroke = null;
        this.recovery = p.strokeRecovery / s.rate;
      }
    } else if (this.recovery > 0) {
      this.recovery -= dt;
    }

    if (!this.stroke && this.recovery <= 0) {
      const next = this.chooseNext(input);
      if (next) {
        // A stroke started from a buffered tap whose key is already up stays a tap.
        this.stroke = {
          ...STROKES[next]!,
          action: next,
          progress: 0,
          rate: this.tempo,
          held: 0,
          holding: input.held.has(next),
          sweep: 0,
        };
        this.buffered = null;
      }
    }

    this.force = this.stroke && k.condition === 'upright' ? this.computeForce(this.stroke, k, river, p) : null;
    return this.force;
  }

  private chooseNext(input: ActionFrame): Action | null {
    if (this.buffered) return this.buffered;
    const held = STROKE_ACTIONS.filter((a) => input.held.has(a));
    if (held.length === 0) return null;
    // Several held: take the one on the other side from the last stroke.
    return held.find((a) => STROKES[a]!.side !== this.lastSide) ?? held[0];
  }

  private computeForce(stroke: Stroke, k: KayakState, river: River, p: KayakParams): PaddleForce {
    const u = Math.min(1, stroke.progress);
    const side = stroke.side === 'left' ? 1 : -1;
    const w = stroke.sweep;
    // Progress from bow to stern; a reverse stroke runs the same path backwards.
    const along = stroke.direction === 1 ? u : 1 - u;

    // Hull frame: x forward, y to the left.
    // Power stroke: straight line close to the hull, force along the keel.
    const powerX = p.bladeCatchX + (p.bladeExitX - p.bladeCatchX) * along;
    const powerY = side * p.bladeOffset;
    // Sweep: arc around the paddler, force along the arc (tangential).
    const phi = p.sweepStartAngle + (Math.PI - 2 * p.sweepStartAngle) * along;
    const sweepX = p.sweepRadius * Math.cos(phi);
    const sweepY = side * p.sweepRadius * Math.sin(phi);

    const bx = powerX + (sweepX - powerX) * w;
    const by = powerY + (sweepY - powerY) * w;
    let dx = 1 + (Math.sin(phi) - 1) * w;
    let dy = -side * Math.cos(phi) * w;
    const len = Math.hypot(dx, dy);
    dx = (stroke.direction * dx) / len;
    dy = (stroke.direction * dy) / len;

    const c = Math.cos(k.heading);
    const s = Math.sin(k.heading);
    const rx = c * bx - s * by;
    const ry = s * bx + c * by;
    const fwx = c * dx - s * dy;
    const fwy = s * dx + c * dy;
    const out = this.out;
    out.x = k.x + rx;
    out.y = k.y + ry;

    // The blade is driven against the force direction at bladeSpeed relative to
    // the boat (faster in a quick stroke). The faster the water there already
    // streams that way (seen from the hull), the less the blade bites.
    const water = river.velocity(out.x, out.y, this.water);
    const rel = (k.vx - k.omega * ry - water.x) * fwx + (k.vy + k.omega * rx - water.y) * fwy;
    const bite = Math.min(1.6, Math.max(0, 1 - rel / (p.bladeSpeed * stroke.rate)));
    const envelope = Math.sin(Math.PI * u);
    const peak = stroke.direction === 1 ? p.strokePeakForce : p.reversePeakForce;
    const f = peak * stroke.rate * envelope * bite;
    out.fx = f * fwx;
    out.fy = f * fwy;
    return out;
  }
}
