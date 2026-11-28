import type { Control, KeyBindings } from '../input/bindings';
import { GATE_PENALTY, type Simulation } from '../sim/Simulation';
import type { TutorialView } from './Tutorial';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function formatTime(seconds: number): string {
  // Round first, so 59.996 s reads 1:00.00 and never 0:60.00.
  const hundredths = Math.round(seconds * 100);
  const m = Math.floor(hundredths / 6000);
  const s = (hundredths - m * 6000) / 100;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Names of the on-screen buttons, used instead of key names on touch devices. */
const TOUCH_NAMES: Partial<Record<Control, string>> = {
  left_stroke: 'Left',
  right_stroke: 'Right',
  left_reverse: 'Back L',
  right_reverse: 'Back R',
};

/** Heads-up display, done in plain DOM on top of the canvas. */
export class Hud {
  private readonly timer = el('timer');
  private readonly speed = el('speed');
  private readonly gates = el('gates');
  private readonly pointer = el('pointer');
  private readonly arrow = el('pointer-arrow');
  private readonly pointerText = el('pointer-text');
  private readonly banner = el('banner');
  private readonly help = el('help');
  private readonly debug = el('debug-panel');
  private readonly intro = el('intro');
  private readonly introBody = el('intro-body');
  private readonly introSkip = el('intro-skip');
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  private lastBanner = '';
  private lastIntro = '';

  constructor(private readonly bindings: KeyBindings) {
    bindings.onChange(() => this.renderHelp());
    this.renderHelp();
  }

  /** How the player triggers `control`, as HTML: a key cap, or the name of a touch button. */
  private key(control: Control): string {
    const touchName = this.touch ? TOUCH_NAMES[control] : undefined;
    return `<kbd>${escapeHtml(touchName ?? this.bindings.label(control))}</kbd>`;
  }

  private renderHelp(): void {
    const k = (c: Control) => this.key(c);
    this.help.innerHTML = [
      `${k('left_stroke')} / ${k('right_stroke')} stroke: tap = forward, hold = turn`,
      `${k('left_reverse')} / ${k('right_reverse')} reverse`,
      `${k('reset')} reset`,
      `${k('pause')} pause`,
      `${k('open_settings')} keys`,
      `${k('toggle_debug')} debug`,
      `${k('toggle_help')} hide`,
    ].join(' &nbsp;&middot;&nbsp; ');
    this.introSkip.innerHTML = `Skip to the course ${k('skip_intro')}`;
    this.lastBanner = this.lastIntro = '\0'; // key names may have changed
  }

  /**
   * @param x,y where the kayak is drawn
   * @param tutorial the introduction's current lesson, or null when it is not running
   */
  update(sim: Simulation, paused: boolean, x: number, y: number, tutorial: TutorialView | null): void {
    this.timer.textContent = formatTime(sim.status === 'finished' ? sim.totalTime : sim.time);
    this.timer.classList.toggle('done', sim.status === 'finished');
    const k = sim.kayak;
    this.speed.textContent = `${(Math.hypot(k.vx, k.vy) * 3.6).toFixed(1)} km/h`;

    const total = sim.gates.length;
    const missed = sim.missedGates;
    this.gates.hidden = total === 0 || tutorial !== null;
    if (total) {
      const passed = sim.gates.reduce((n, g) => n + (g === 'passed' ? 1 : 0), 0);
      this.gates.innerHTML =
        `Gates ${passed} / ${total}` + (missed ? ` <span class="penalty">${missed} missed, +${sim.penalty} s</span>` : '');
    }

    // Where to go next: the next gate, then the finish line.
    const showPointer = total > 0 && sim.status !== 'finished' && tutorial === null;
    this.pointer.hidden = !showPointer;
    if (showPointer) {
      const gate = sim.course.gates[sim.nextGate];
      const f = sim.course.finish;
      const tx = gate ? (gate.left.x + gate.right.x) / 2 : (f.a.x + f.b.x) / 2;
      const ty = gate ? (gate.left.y + gate.right.y) / 2 : (f.a.y + f.b.y) / 2;
      // The view is north-up, so the bearing on screen is the bearing in the world.
      this.arrow.style.transform = `rotate(${-Math.atan2(ty - y, tx - x)}rad)`;
      this.pointerText.textContent = `${gate ? `Gate ${sim.nextGate + 1}` : 'Finish'} · ${Math.hypot(tx - x, ty - y).toFixed(0)} m`;
    }

    this.renderIntro(tutorial);

    let banner = '';
    if (paused) banner = `Paused<small>${this.key('pause')} to resume &middot; ${this.key('step')} to step one tick</small>`;
    else if (tutorial) banner = '';
    else if (sim.status === 'finished') {
      const detail = missed
        ? `${formatTime(sim.time)} + ${sim.penalty} s for ${missed} missed gate${missed > 1 ? 's' : ''} &middot; `
        : total
          ? 'All gates clean &middot; '
          : '';
      banner = `Finished in ${formatTime(sim.totalTime)}<small>${detail}${this.key('reset')} to run it again</small>`;
    } else if (sim.status === 'ready') {
      const gatesHint = total
        ? `<small>Pass the gates in order, red buoy on your left. A missed gate costs ${GATE_PENALTY} s.</small>`
        : '';
      banner =
        `Paddle to start<small>${this.key('left_stroke')} / ${this.key('right_stroke')} &mdash; ` +
        `tap to drive forward, hold to turn</small>${gatesHint}`;
    }
    if (banner !== this.lastBanner) {
      this.lastBanner = banner;
      this.banner.innerHTML = banner;
      this.banner.hidden = banner === '';
    }
  }

  private renderIntro(t: TutorialView | null): void {
    const key = t ? `${t.number}|${t.progress}|${t.hint}` : '';
    if (key === this.lastIntro) return;
    this.lastIntro = key;
    this.intro.hidden = t === null;
    if (!t) return;
    const text = escapeHtml(t.text).replace(/\{(\w+)\}/g, (_, control: Control) => this.key(control));
    const dots = Array.from({ length: t.goal }, (_, i) => `<i class="${i < t.progress ? 'on' : ''}"></i>`).join('');
    this.introBody.innerHTML =
      `<div class="step">Introduction ${t.number} / ${t.count}</div>` +
      `<h2>${escapeHtml(t.title)}</h2><p>${text}</p>` +
      `<div class="dots">${dots}</div>` +
      `<p class="hint">${escapeHtml(t.hint)}</p>`;
  }

  toggleHelp(): void {
    this.help.hidden = !this.help.hidden;
  }

  setDebugText(text: string | null): void {
    this.debug.hidden = text === null;
    if (text !== null) this.debug.textContent = text;
  }
}
