import Phaser from 'phaser';
import type { River, Vec2 } from '../river/types';
import type { Simulation } from '../sim/Simulation';
import { PPM, sx, sy, type WorldRect } from './space';

const COL = {
  current: 0x7fd4ff,
  boundary: 0xffe14a,
  obstacle: 0xff5a4a,
  hull: 0x66ff88,
  contact: 0xff00ff,
  velocity: 0x00ffe1,
  water: 0x3a8dff,
  heading: 0xffffff,
  paddle: 0xff7bf2,
};

/**
 * Physics visualisation for tuning: current vectors, river boundaries,
 * obstacle and hull collision geometry, and the kayak's velocity, heading and
 * paddle force. Everything is drawn from live simulation / river data.
 */
export class DebugOverlay {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly v: Vec2 = { x: 0, y: 0 };

  constructor(
    scene: Phaser.Scene,
    private readonly river: River,
    private readonly sim: Simulation,
  ) {
    this.g = scene.add.graphics().setDepth(20).setVisible(false);
  }

  get visible(): boolean {
    return this.g.visible;
  }

  setVisible(on: boolean): void {
    this.g.setVisible(on);
    if (!on) this.g.clear();
  }

  /** @param x,y,heading the interpolated pose the kayak is drawn at */
  update(view: WorldRect, zoom: number, x: number, y: number, heading: number): void {
    if (!this.g.visible) return;
    const { g, river, sim } = this;
    const px = 1 / zoom; // one screen pixel in scene units
    g.clear();

    // Current vectors on a world-anchored grid whose spacing follows the zoom.
    const span = Math.min(view.maxX - view.minX, view.maxY - view.minY);
    const spacing = Math.max(river.resolution, Math.pow(2, Math.round(Math.log2(span / 22))));
    g.lineStyle(1.2 * px, COL.current, 0.85);
    for (let wy = Math.ceil(view.minY / spacing) * spacing; wy <= view.maxY; wy += spacing) {
      for (let wx = Math.ceil(view.minX / spacing) * spacing; wx <= view.maxX; wx += spacing) {
        if (river.depth(wx, wy) < 0.03) continue;
        const v = river.velocity(wx, wy, this.v);
        // 1 m/s is drawn a quarter of the grid spacing long.
        this.arrow(wx, wy, v.x * spacing * 0.25, v.y * spacing * 0.25, px);
      }
    }

    g.lineStyle(1.5 * px, COL.boundary, 0.9);
    for (const b of river.boundaries) this.polyline(b.points, false);

    g.lineStyle(1.5 * px, COL.obstacle, 1);
    for (const o of river.obstacles) {
      if (o.shape.type === 'circle') g.strokeCircle(sx(o.shape.x), sy(o.shape.y), o.shape.radius * PPM);
      else this.polyline(o.shape.points, true);
    }

    const f = sim.course.finish;
    g.lineStyle(2 * px, 0xffffff, 0.9);
    g.lineBetween(sx(f.a.x), sy(f.a.y), sx(f.b.x), sy(f.b.y));
    if (!sim.practice) for (const gate of sim.course.gates) g.lineBetween(sx(gate.left.x), sy(gate.left.y), sx(gate.right.x), sy(gate.right.y));

    // Hull collision circles.
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    g.lineStyle(1.2 * px, COL.hull, 1);
    for (const h of sim.params.hull) g.strokeCircle(sx(x + c * h.x), sy(y + s * h.x), h.radius * PPM);

    g.fillStyle(COL.contact, 1);
    for (const ct of sim.contacts) {
      g.fillCircle(sx(ct.x), sy(ct.y), 4 * px);
      g.lineStyle(2 * px, COL.contact, 1);
      g.lineBetween(sx(ct.x), sy(ct.y), sx(ct.x + ct.nx), sy(ct.y + ct.ny));
    }

    // Vectors at the kayak: 1 m/s = 1.5 m on screen.
    const k = sim.kayak;
    const t = sim.telemetry;
    g.lineStyle(2 * px, COL.heading, 0.9);
    g.lineBetween(sx(x), sy(y), sx(x + c * 2.4), sy(y + s * 2.4));
    g.lineStyle(2.5 * px, COL.water, 1);
    this.arrow(x, y, t.waterVx * 1.5, t.waterVy * 1.5, px);
    g.lineStyle(2.5 * px, COL.velocity, 1);
    this.arrow(x, y, k.vx * 1.5, k.vy * 1.5, px);

    // Paddle force at the blade: 100 N = 1 m.
    const p = sim.paddle.force;
    if (p) {
      g.lineStyle(3 * px, COL.paddle, 1);
      this.arrow(p.x, p.y, p.fx / 100, p.fy / 100, px);
      g.fillStyle(COL.paddle, 1);
      g.fillCircle(sx(p.x), sy(p.y), 3.5 * px);
    }
  }

  private polyline(points: readonly Vec2[], closed: boolean): void {
    const g = this.g;
    g.beginPath();
    points.forEach((p, i) => (i ? g.lineTo(sx(p.x), sy(p.y)) : g.moveTo(sx(p.x), sy(p.y))));
    if (closed) g.closePath();
    g.strokePath();
  }

  /** Arrow from world (x, y) along world vector (dx, dy), head sized in screen pixels. */
  private arrow(x: number, y: number, dx: number, dy: number, px: number): void {
    const g = this.g;
    const x0 = sx(x);
    const y0 = sy(y);
    const x1 = sx(x + dx);
    const y1 = sy(y + dy);
    g.lineBetween(x0, y0, x1, y1);
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 3 * px) return;
    const ux = (x1 - x0) / len;
    const uy = (y1 - y0) / len;
    const head = Math.min(6 * px, len * 0.45);
    g.lineBetween(x1, y1, x1 - ux * head + uy * head * 0.6, y1 - uy * head - ux * head * 0.6);
    g.lineBetween(x1, y1, x1 - ux * head - uy * head * 0.6, y1 - uy * head + ux * head * 0.6);
  }
}
