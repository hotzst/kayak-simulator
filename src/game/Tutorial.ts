// The introduction to the strokes: a short series of exercises, each of which
// is ticked off by actually paddling it. Pure logic; the HUD draws it.

import type { Control } from '../input/bindings';
import type { CompletedStroke, PaddleController } from '../sim/paddle';

interface Lesson {
  title: string;
  /** `{control}` placeholders are replaced by the key bound to that control. */
  text: string;
  /** How many good strokes complete the lesson. */
  goal: number;
  /**
   * Judges a finished stroke: true = counts, false = does not count (progress
   * is kept), 'restart' = breaks the exercise (progress starts over), or a
   * string = does not count, with this hint for the player.
   */
  judge(stroke: CompletedStroke, previous: CompletedStroke | null): boolean | 'restart' | string;
  /** If set, each side counts once only: the lesson needs good strokes on both. */
  bothSides?: boolean;
}

const TAP = 0.25; // sweep below this is a power stroke
const SWEEP = 0.75; // sweep above this is a proper sweep

const isTap = (s: CompletedStroke) => s.direction === 1 && s.sweep < TAP;
const tooLong = 'That one was held too long and became a sweep. Just tap the key.';
const tooShort = 'That was a tap. Keep the key down until the paddle is all the way back.';

const LESSONS: Lesson[] = [
  {
    title: 'Power stroke, right',
    text: 'Tap {right_stroke} briefly. A tap pulls the paddle straight back beside the boat: it drives you forward and turns you only a little, away from the paddle.',
    goal: 2,
    judge: (s) => (s.side !== 'right' || s.direction !== 1 ? false : isTap(s) || tooLong),
  },
  {
    title: 'Power stroke, left',
    text: 'Now tap {left_stroke}. Same stroke on the other side, so the boat turns slightly the other way.',
    goal: 2,
    judge: (s) => (s.side !== 'left' || s.direction !== 1 ? false : isTap(s) || tooLong),
  },
  {
    title: 'Paddling straight',
    text: 'Alternate taps: {left_stroke}, {right_stroke}, {left_stroke}, {right_stroke}. The small turns cancel out and the boat runs straight.',
    goal: 6,
    judge: (s, prev) => {
      if (s.direction !== 1) return false;
      if (!isTap(s)) return tooLong;
      return prev && prev.side === s.side ? 'restart' : true;
    },
  },
  {
    title: 'Sweep stroke, right',
    text: 'Hold {right_stroke} down for the whole stroke. Holding swings the paddle out in a wide arc: little drive, a lot of turn. A sweep on the right turns the boat left.',
    goal: 2,
    judge: (s) => (s.side !== 'right' || s.direction !== 1 ? false : s.sweep > SWEEP || tooShort),
  },
  {
    title: 'Sweep stroke, left',
    text: 'Hold {left_stroke} to sweep on the left and turn right. How long you hold decides how much the stroke turns: anything between a tap and a full sweep works.',
    goal: 2,
    judge: (s) => (s.side !== 'left' || s.direction !== 1 ? false : s.sweep > SWEEP || tooShort),
  },
  {
    title: 'Sprinting',
    text: 'Alternate taps again, but faster. Quicker taps mean quicker, harder strokes and more speed, up to a limit.',
    goal: 6,
    judge: (s) => {
      if (!isTap(s)) return false;
      return s.rate >= 1.3 || 'Faster: tap again before the last stroke has finished.';
    },
  },
  {
    title: 'Reverse strokes',
    text: 'Tap {left_reverse} or {right_reverse} to paddle backwards; hold them for a reverse sweep. A reverse sweep on one side and a forward sweep on the other spins the boat on the spot. Do one on each side.',
    goal: 2,
    bothSides: true,
    judge: (s) => s.direction === -1,
  },
];

export interface TutorialView {
  /** 1-based number of the current lesson, and how many there are. */
  number: number;
  count: number;
  title: string;
  text: string;
  progress: number;
  goal: number;
  hint: string;
  /** Controls mentioned in `text`. */
  controls: Control[];
}

export class Tutorial {
  private index = 0;
  private progress = 0;
  private hint = '';
  private seen: number;
  private previous: CompletedStroke | null = null;
  /** Sides already counted in a `bothSides` lesson. */
  private readonly sides = new Set<string>();

  constructor(paddle: PaddleController) {
    this.seen = paddle.completed;
  }

  get done(): boolean {
    return this.index >= LESSONS.length;
  }

  skip(): void {
    this.index = LESSONS.length;
  }

  /** Call every frame; looks at the strokes finished since the last call. */
  update(paddle: PaddleController): void {
    if (paddle.completed < this.seen) this.seen = paddle.completed; // paddle was reset
    if (this.done || paddle.completed === this.seen || !paddle.last) return;
    this.seen = paddle.completed;
    const stroke = paddle.last;
    const lesson = LESSONS[this.index];
    const verdict = lesson.judge(stroke, this.previous);
    this.previous = stroke;

    if (verdict === true && lesson.bothSides && this.sides.has(stroke.side)) {
      this.hint = 'Good. Now the other side.';
    } else if (verdict === true) {
      this.hint = '';
      this.sides.add(stroke.side);
      if (++this.progress >= lesson.goal) {
        this.index++;
        this.progress = 0;
        this.previous = null;
        this.sides.clear();
      }
    } else if (verdict === 'restart') {
      this.progress = 1; // this stroke starts the new run
      this.sides.clear();
      this.hint = 'Same side twice. Keep alternating.';
    } else if (typeof verdict === 'string') {
      this.hint = verdict;
    }
  }

  get view(): TutorialView | null {
    const lesson = LESSONS[this.index];
    if (!lesson) return null;
    return {
      number: this.index + 1,
      count: LESSONS.length,
      title: lesson.title,
      text: lesson.text,
      progress: this.progress,
      goal: lesson.goal,
      hint: this.hint,
      controls: [...lesson.text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as Control),
    };
  }
}
