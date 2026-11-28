import type { Simulation } from '../sim/Simulation';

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
  private readonly banner = el('banner');
  private readonly help = el('help');
  private readonly debug = el('debug-panel');
  private lastBanner = '';

  update(sim: Simulation, paused: boolean): void {
    this.timer.textContent = formatTime(sim.time);
    this.timer.classList.toggle('done', sim.status === 'finished');
    const k = sim.kayak;
    this.speed.textContent = `${(Math.hypot(k.vx, k.vy) * 3.6).toFixed(1)} km/h`;

    let banner = '';
    if (paused) banner = 'Paused<small>P to resume &middot; . to step one tick</small>';
    else if (sim.status === 'finished') banner = `Finished in ${formatTime(sim.time)}<small>R to run it again</small>`;
    else if (sim.status === 'ready') banner = 'Paddle to start<small>A / D &mdash; tap to drive forward, hold to turn</small>';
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
