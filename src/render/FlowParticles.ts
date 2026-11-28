import Phaser from 'phaser';
import { newSample, type River } from '../river/types';
import type { ScalarGrid } from './ScalarGrid';
import { PPM, sx, sy, type WorldRect } from './space';

const MAX = 1600;
/** Streaks per square metre of view. */
const DENSITY = 0.13;

/**
 * The moving part of the water: short streaks and foam flecks that are carried
 * by the asset's velocity field. Fast water gets long, bright streaks, slack
 * water almost none, and in an eddy they visibly travel back upstream. They
 * only live around the camera.
 */
export class FlowParticles {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly x = new Float32Array(MAX);
  private readonly y = new Float32Array(MAX);
  private readonly age = new Float32Array(MAX);
  private readonly life = new Float32Array(MAX); // 0 = waiting for a spawn
  private readonly foamy = new Uint8Array(MAX);
  private readonly s = newSample();

  constructor(
    scene: Phaser.Scene,
    private readonly river: River,
    private readonly foam: ScalarGrid,
  ) {
    this.g = scene.add.graphics().setDepth(1);
  }

  /** `dt` = 0 freezes the water (paused) but still redraws it. */
  update(dt: number, view: WorldRect): void {
    const { river, foam, g, s } = this;
    const pad = 4;
    const w = view.maxX - view.minX;
    const h = view.maxY - view.minY;
    const count = Math.min(MAX, Math.max(200, Math.round(w * h * DENSITY)));

    g.clear();
    for (let i = 0; i < count; i++) {
      if (this.life[i] <= 0) {
        // Try one spot per frame; reject dry ground and thin out slow water.
        const x = view.minX + Math.random() * w;
        const y = view.minY + Math.random() * h;
        river.sample(x, y, s);
        if (s.depth < 0.1) continue;
        const speed = Math.hypot(s.vx, s.vy);
        const rough = foam.at(x, y);
        if (Math.random() > 0.15 + 0.85 * Math.min(1, speed / 2.5) + rough) continue;
        this.x[i] = x;
        this.y[i] = y;
        this.age[i] = 0;
        this.life[i] = 1.4 + Math.random() * 2.2;
        this.foamy[i] = Math.random() < rough * 0.9 ? 1 : 0;
        if (dt === 0) continue;
      }

      river.sample(this.x[i], this.y[i], s);
      this.x[i] += s.vx * dt;
      this.y[i] += s.vy * dt;
      this.age[i] += dt;
      const x = this.x[i];
      const y = this.y[i];
      if (
        this.age[i] >= this.life[i] ||
        s.depth < 0.05 ||
        x < view.minX - pad ||
        x > view.maxX + pad ||
        y < view.minY - pad ||
        y > view.maxY + pad
      ) {
        this.life[i] = 0;
        continue;
      }

      const speed = Math.hypot(s.vx, s.vy);
      const fade = Math.sin((Math.PI * this.age[i]) / this.life[i]);
      if (this.foamy[i]) {
        g.fillStyle(0xf4fbf9, fade * 0.55);
        g.fillCircle(sx(x), sy(y), (0.12 + 0.2 * ((i % 7) / 7)) * PPM);
      } else {
        const tail = 0.12 + speed * 0.38;
        const ux = speed > 1e-3 ? s.vx / speed : 1;
        const uy = speed > 1e-3 ? s.vy / speed : 0;
        g.lineStyle(2, 0xe6f6f4, fade * (0.1 + 0.42 * Math.min(1, speed / 3)));
        g.lineBetween(sx(x - ux * tail), sy(y - uy * tail), sx(x), sy(y));
      }
    }
  }
}
