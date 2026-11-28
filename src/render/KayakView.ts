import Phaser from 'phaser';
import type { Stroke } from '../sim/paddle';
import { PPM, sRot, sx, sy } from './space';

const LENGTH = 2.7;
const BEAM = 0.66;
const SHAFT = 1.05; // half length of the paddle, m

// Hull-frame (x forward, y left, metres) -> local pixels of the container.
const lx = (x: number) => x * PPM;
const ly = (y: number) => -y * PPM;

/** Draws the kayak, the paddler and the paddle. Knows nothing about physics. */
export class KayakView {
  private readonly root: Phaser.GameObjects.Container;
  private readonly paddle: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    const hull = scene.add.graphics();
    const outline: Phaser.Math.Vector2[] = [];
    const N = 18;
    for (let side of [1, -1]) {
      for (let i = 0; i <= N; i++) {
        const t = side === 1 ? i / N : 1 - i / N;
        const x = LENGTH / 2 - t * LENGTH;
        const u = (2 * x) / LENGTH;
        const y = side * (BEAM / 2) * Math.pow(Math.max(0, 1 - u * u), 0.62);
        outline.push(new Phaser.Math.Vector2(lx(x), ly(y)));
      }
    }
    // Shadow on the water, then the hull.
    hull.fillStyle(0x0a1c22, 0.3);
    hull.fillPoints(
      outline.map((p) => new Phaser.Math.Vector2(p.x * 1.03, p.y * 1.25)),
      true,
    );
    hull.fillStyle(0xe8502a, 1);
    hull.fillPoints(outline, true);
    hull.lineStyle(1.5, 0x8c2a12, 1);
    hull.strokePoints(outline, true);
    // Deck line and bow marker so the heading is readable at a glance.
    hull.lineStyle(1.5, 0xffc9a8, 0.9);
    hull.lineBetween(lx(0.45), 0, lx(LENGTH / 2 - 0.12), 0);
    hull.fillStyle(0xfff2d0, 1);
    hull.fillTriangle(lx(LENGTH / 2 - 0.05), 0, lx(LENGTH / 2 - 0.42), ly(0.11), lx(LENGTH / 2 - 0.42), ly(-0.11));
    // Cockpit and paddler.
    hull.fillStyle(0x24282c, 1);
    hull.fillEllipse(lx(-0.05), 0, 0.82 * PPM, 0.46 * PPM);
    hull.fillStyle(0x2f6fb5, 1);
    hull.fillEllipse(lx(-0.05), 0, 0.3 * PPM, 0.5 * PPM);
    hull.fillStyle(0xf2d23c, 1);
    hull.fillCircle(lx(0), 0, 0.13 * PPM);

    this.paddle = scene.add.graphics();
    this.root = scene.add.container(0, 0, [hull, this.paddle]).setDepth(5);
  }

  /**
   * @param phase progress of `stroke`, 0..1
   */
  update(x: number, y: number, heading: number, stroke: Stroke | null, phase: number): void {
    this.root.setPosition(sx(x), sy(y)).setRotation(sRot(heading));

    // Shaft angle in the hull frame: 90 deg = square across the boat. During a
    // stroke the working blade sweeps from ahead of the paddler to behind.
    let angle = Math.PI / 2;
    let splashX = 0;
    let splashY = 0;
    let splash = 0;
    if (stroke) {
      const swing = 0.62 * (1 - 2 * phase) * stroke.direction; // + = working blade forward
      const sideSign = stroke.side === 'left' ? 1 : -1;
      angle = Math.PI / 2 - swing * sideSign;
      splash = Math.sin(Math.PI * phase);
      splashX = 0.1 + sideSign * SHAFT * Math.cos(angle);
      splashY = sideSign * SHAFT * Math.sin(angle);
    }
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const cx = 0.1;

    const g = this.paddle;
    g.clear();
    if (splash > 0.05) {
      g.fillStyle(0xffffff, 0.55 * splash);
      g.fillCircle(lx(splashX), ly(splashY), (0.16 + 0.22 * splash) * PPM);
    }
    g.lineStyle(2, 0x2b2b2b, 1);
    g.lineBetween(lx(cx - c * SHAFT), ly(-s * SHAFT), lx(cx + c * SHAFT), ly(s * SHAFT));
    g.lineStyle(5, 0xf4f1e6, 1);
    for (const end of [1, -1]) {
      g.lineBetween(
        lx(cx + end * c * (SHAFT - 0.3)),
        ly(end * s * (SHAFT - 0.3)),
        lx(cx + end * c * SHAFT),
        ly(end * s * SHAFT),
      );
    }
  }
}
