import { GATE_PENALTY, type Simulation } from '../sim/Simulation';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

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
  private lastBanner = '';

  /** @param x,y where the kayak is drawn */
  update(sim: Simulation, paused: boolean, x: number, y: number): void {
    this.timer.textContent = formatTime(sim.status === 'finished' ? sim.totalTime : sim.time);
    this.timer.classList.toggle('done', sim.status === 'finished');
    const k = sim.kayak;
    this.speed.textContent = `${(Math.hypot(k.vx, k.vy) * 3.6).toFixed(1)} km/h`;

    const total = sim.gates.length;
    const missed = sim.missedGates;
    this.gates.hidden = total === 0;
    if (total) {
      const passed = sim.gates.reduce((n, g) => n + (g === 'passed' ? 1 : 0), 0);
      this.gates.innerHTML =
        `Gates ${passed} / ${total}` + (missed ? ` <span class="penalty">${missed} missed, +${sim.penalty} s</span>` : '');
    }

    // Where to go next: the next gate, then the finish line.
    const showPointer = total > 0 && sim.status !== 'finished';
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

    let banner = '';
    if (paused) banner = 'Paused<small>P to resume &middot; . to step one tick</small>';
    else if (sim.status === 'finished') {
      const detail = missed
        ? `${formatTime(sim.time)} + ${sim.penalty} s for ${missed} missed gate${missed > 1 ? 's' : ''} &middot; `
        : total
          ? 'All gates clean &middot; '
          : '';
      banner = `Finished in ${formatTime(sim.totalTime)}<small>${detail}R to run it again</small>`;
    } else if (sim.status === 'ready') {
      const gatesHint = total
        ? `<small>Pass the gates in order, red buoy on your left. A missed gate costs ${GATE_PENALTY} s.</small>`
        : '';
      banner = `Paddle to start<small>A / D &mdash; tap to drive forward, hold to turn</small>${gatesHint}`;
    }
    if (banner !== this.lastBanner) {
      this.lastBanner = banner;
      this.banner.innerHTML = banner;
      this.banner.hidden = banner === '';
    }
  }

  toggleHelp(): void {
    this.help.hidden = !this.help.hidden;
  }

  setDebugText(text: string | null): void {
    this.debug.hidden = text === null;
    if (text !== null) this.debug.textContent = text;
  }
}
