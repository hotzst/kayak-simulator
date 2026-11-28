import type Phaser from 'phaser';
import { PPM, sx, sy, type WorldRect } from './space';

/**
 * Follows the kayak from straight above, north up, looking ahead in the
 * direction of travel so the player sees what is coming. Only the look-ahead
 * offset is smoothed; the kayak itself is tracked exactly, which keeps it
 * rock-steady on screen while the view glides.
 */
export class CameraRig {
  /** Metres visible along the shorter screen side. */
  visible = 52;
  private offX = 0;
  private offY = 0;
  private readonly rect: WorldRect = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

  /** @param limits the view is kept inside this area where it fits */
  constructor(
    private readonly cam: Phaser.Cameras.Scene2D.Camera,
    private readonly limits: WorldRect,
  ) {}

  zoomBy(factor: number): void {
    this.visible = Math.min(260, Math.max(25, this.visible * factor));
  }

  /** Jump straight to the target, e.g. after a reset. */
  snap(heading: number): void {
    const lead = this.visible * 0.18;
    this.offX = Math.cos(heading) * lead;
    this.offY = Math.sin(heading) * lead;
  }

  update(dt: number, x: number, y: number, vx: number, vy: number, heading: number): WorldRect {
    const cam = this.cam;
    const speed = Math.hypot(vx, vy);
    // Aim along the motion; when nearly still, along the bow.
    let dx = vx + Math.cos(heading) * 1.2;
    let dy = vy + Math.sin(heading) * 1.2;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const lead = Math.min(this.visible * 0.3, this.visible * 0.1 + speed * 5);
    const blend = 1 - Math.exp(-dt / 0.9);
    this.offX += (dx * lead - this.offX) * blend;
    this.offY += (dy * lead - this.offY) * blend;

    const zoom = Math.min(cam.width, cam.height) / (this.visible * PPM);
    cam.setZoom(zoom);
    const halfW = cam.width / (2 * zoom * PPM);
    const halfH = cam.height / (2 * zoom * PPM);
    const l = this.limits;
    const cx = fit(x + this.offX, l.minX + halfW, l.maxX - halfW);
    const cy = fit(y + this.offY, l.minY + halfH, l.maxY - halfH);
    cam.centerOn(sx(cx), sy(cy));
    this.rect.minX = cx - halfW;
    this.rect.maxX = cx + halfW;
    this.rect.minY = cy - halfH;
    this.rect.maxY = cy + halfH;
    return this.rect;
  }
}

/** Clamp to [lo, hi]; if the range is inverted (view larger than the limits), centre on it. */
function fit(v: number, lo: number, hi: number): number {
  return lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
}
