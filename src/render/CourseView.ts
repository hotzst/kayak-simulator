import Phaser from 'phaser';
import type { Course } from '../river/types';
import type { GateStatus } from '../sim/Simulation';
import { PPM, sx, sy } from './space';

const RED = 0xe0392b;
const GREEN = 0x2fb457;
const GREY = 0x9aa3a6;
const BUOY = 0.45; // radius, m

/**
 * Draws the course: finish line and slalom gates. A gate is a red buoy (keep
 * it on your left) and a green one (on your right). The gate to take next is
 * highlighted, passed ones fade, missed ones turn grey.
 */
export class CourseView {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly finish: Phaser.GameObjects.Graphics;
  private readonly labels: Phaser.GameObjects.Text[];
  private drawn = '';

  constructor(
    scene: Phaser.Scene,
    private readonly course: Course,
  ) {
    this.finish = scene.add.graphics().setDepth(2);
    this.drawFinish(this.finish);
    this.g = scene.add.graphics().setDepth(3);
    this.labels = course.gates.map((gate, i) => {
      // Number just outside the left buoy.
      const dx = gate.left.x - gate.right.x;
      const dy = gate.left.y - gate.right.y;
      const len = Math.hypot(dx, dy) || 1;
      return scene.add
        .text(sx(gate.left.x + (dx / len) * 1.6), sy(gate.left.y + (dy / len) * 1.6), String(i + 1), {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '22px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#0c1c22',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(3);
    });
  }

  /** Show or hide the whole course: gates, numbers and finish line. */
  setVisible(on: boolean): void {
    this.g.setVisible(on);
    this.finish.setVisible(on);
    for (const label of this.labels) label.setVisible(on);
  }

  update(gates: readonly GateStatus[], nextGate: number): void {
    const key = `${gates.join()}|${nextGate}`;
    if (key === this.drawn) return;
    this.drawn = key;

    const g = this.g;
    g.clear();
    this.course.gates.forEach((gate, i) => {
      const status = gates[i];
      const next = i === nextGate;
      const alpha = status === 'passed' ? 0.3 : status === 'missed' ? 0.55 : 1;
      this.labels[i].setAlpha(next ? 1 : alpha * 0.8).setScale(next ? 1.25 : 1);

      const lx = sx(gate.left.x);
      const ly = sy(gate.left.y);
      const rx = sx(gate.right.x);
      const ry = sy(gate.right.y);
      if (next) {
        // The line to cross.
        g.lineStyle(3, 0xffffff, 0.55);
        g.lineBetween(lx, ly, rx, ry);
      }
      const r = BUOY * PPM * (next ? 1.3 : 1);
      for (const [x, y, colour] of [
        [lx, ly, RED],
        [rx, ry, GREEN],
      ] as const) {
        g.fillStyle(0x0a1c22, 0.3 * alpha);
        g.fillCircle(x + 3, y + 3, r);
        g.fillStyle(status === 'missed' ? GREY : colour, alpha);
        g.fillCircle(x, y, r);
        g.lineStyle(2, 0xffffff, alpha);
        g.strokeCircle(x, y, r);
      }
    });
  }

  private drawFinish(g: Phaser.GameObjects.Graphics): void {
    const { a, b } = this.course.finish;
    // Checkered: alternating light and dark dashes.
    const n = Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 1.5));
    for (let i = 0; i < n; i++) {
      g.lineStyle(6, i % 2 ? 0x1c1c1c : 0xffffff, 0.8);
      g.lineBetween(
        sx(a.x + ((b.x - a.x) * i) / n),
        sy(a.y + ((b.y - a.y) * i) / n),
        sx(a.x + ((b.x - a.x) * (i + 1)) / n),
        sy(a.y + ((b.y - a.y) * (i + 1)) / n),
      );
    }
    for (const post of [a, b]) {
      g.fillStyle(0x1c1c1c, 1);
      g.fillCircle(sx(post.x), sy(post.y), 0.6 * PPM);
      g.lineStyle(2, 0xffffff, 1);
      g.strokeCircle(sx(post.x), sy(post.y), 0.6 * PPM);
    }
  }
}
