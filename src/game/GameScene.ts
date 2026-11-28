import Phaser from 'phaser';
import type { InputHub } from '../input/InputHub';
import { CameraRig } from '../render/CameraRig';
import { DebugOverlay } from '../render/DebugOverlay';
import { FlowParticles } from '../render/FlowParticles';
import { KayakView } from '../render/KayakView';
import { bakeDepthCanvas, bakeRiverCanvas, textureScale } from '../render/riverTexture';
import { PPM, sx, sy, type WorldRect } from '../render/space';
import { wetnessField, whitewaterField } from '../render/waterFields';
import type { River } from '../river/types';
import { SIM_DT, Simulation } from '../sim/Simulation';
import { Hud } from './Hud';

const deg = (r: number) => (r * 180) / Math.PI;

/**
 * Glue between the three independent parts: input (actions in), simulation
 * (fixed-step physics) and rendering (interpolated views). This scene owns the
 * frame loop and nothing else.
 */
export class GameScene extends Phaser.Scene {
  private sim!: Simulation;
  private hud!: Hud;
  private rig!: CameraRig;
  private particles!: FlowParticles;
  private kayakView!: KayakView;
  private debug!: DebugOverlay;
  private riverImage!: Phaser.GameObjects.Image;
  private depthImage: Phaser.GameObjects.Image | null = null;

  private accumulator = 0;
  private paused = false;
  private stepRequested = false;
  private fps = 60;
  private lastFrame = 0;

  constructor(
    private readonly river: River,
    private readonly hub: InputHub,
    private readonly startInDebug: boolean,
  ) {
    super('game');
  }

  create(): void {
    const river = this.river;
    this.sim = new Simulation(river);
    this.hud = new Hud();

    // Static river picture, baked once from the asset.
    const foam = whitewaterField(river);
    const scale = textureScale(river);
    this.textures.addCanvas('river', bakeRiverCanvas(river, foam, wetnessField(river), scale));
    this.riverImage = this.placeRiverImage('river', scale);
    this.drawCourse();

    this.particles = new FlowParticles(this, river, foam);
    this.kayakView = new KayakView(this);
    this.debug = new DebugOverlay(this, river, this.sim);
    this.rig = new CameraRig(this.cameras.main, river.bounds);
    this.rig.snap(this.sim.kayak.heading);

    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => this.rig.zoomBy(dy > 0 ? 1.1 : 1 / 1.1));

    this.hub.onCommand((command) => {
      switch (command) {
        case 'reset':
          this.sim.reset();
          this.accumulator = 0;
          this.rig.snap(this.sim.kayak.heading);
          break;
        case 'pause':
          this.paused = !this.paused;
          break;
        case 'step':
          if (this.paused) this.stepRequested = true;
          break;
        case 'toggle_debug':
          this.setDebug(!this.debug.visible);
          break;
        case 'toggle_depth':
          this.toggleDepthView();
          break;
        case 'toggle_help':
          this.hud.toggleHelp();
          break;
      }
    });
    if (this.startInDebug) this.setDebug(true);

    // Handle for poking at the game from the browser console.
    (window as unknown as { kayakDebug: unknown }).kayakDebug = { sim: this.sim, river, scene: this };
  }

  update(): void {
    // Our own wall clock: Phaser's delta is smoothed and under-reports slow
    // frames, which would make the river run in slow motion on a slow device.
    const now = performance.now();
    const elapsed = this.lastFrame ? (now - this.lastFrame) / 1000 : 0;
    this.lastFrame = now;
    const frameDt = Math.min(elapsed, 0.1); // don't spiral after a stall
    if (elapsed > 0) this.fps += (1 / elapsed - this.fps) * 0.1;
    const sim = this.sim;

    this.hub.poll();
    if (this.paused) {
      if (this.stepRequested) {
        sim.step(this.hub.consume());
        this.accumulator = 0;
      }
    } else {
      this.accumulator += frameDt;
      while (this.accumulator >= SIM_DT) {
        sim.step(this.hub.consume());
        this.accumulator -= SIM_DT;
      }
    }
    this.stepRequested = false;

    // Draw the state between the last two physics steps.
    const a = this.paused ? 1 : this.accumulator / SIM_DT;
    const k = sim.kayak;
    const p = sim.previous;
    const x = p.x + (k.x - p.x) * a;
    const y = p.y + (k.y - p.y) * a;
    const heading = p.heading + Phaser.Math.Angle.Wrap(k.heading - p.heading) * a;

    const view = this.rig.update(frameDt, x, y, k.vx, k.vy, heading);
    this.particles.update(this.paused ? 0 : frameDt, view);
    this.kayakView.update(x, y, heading, sim.paddle.stroke, sim.paddle.phase());
    this.debug.update(view, this.cameras.main.zoom, x, y, heading);
    this.hud.update(sim, this.paused);
    if (this.debug.visible) this.hud.setDebugText(this.debugText(view));
  }

  private placeRiverImage(key: string, texturePpm: number): Phaser.GameObjects.Image {
    const b = this.river.bounds;
    return this.add
      .image(sx(b.minX), sy(b.maxY), key)
      .setOrigin(0, 0)
      .setScale(PPM / texturePpm)
      .setDepth(0);
  }

  private drawCourse(): void {
    const { a, b } = this.river.course.finish;
    const g = this.add.graphics().setDepth(2);
    // Checkered finish line: alternating light and dark dashes.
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
      g.fillStyle(0xd23a2a, 1);
      g.fillCircle(sx(post.x), sy(post.y), 0.6 * PPM);
      g.lineStyle(2, 0xffffff, 1);
      g.strokeCircle(sx(post.x), sy(post.y), 0.6 * PPM);
    }
  }

  private setDebug(on: boolean): void {
    this.debug.setVisible(on);
    if (!on) {
      this.hud.setDebugText(null);
      this.depthImage?.setVisible(false);
      this.riverImage.setVisible(true);
    }
  }

  /** Swap the river picture for a water-depth map (baked on first use). */
  private toggleDepthView(): void {
    if (!this.depthImage) {
      const scale = Math.min(1 / this.river.resolution, textureScale(this.river));
      this.textures.addCanvas('river-depth', bakeDepthCanvas(this.river, scale));
      this.depthImage = this.placeRiverImage('river-depth', scale).setVisible(false);
    }
    const show = !this.depthImage.visible;
    if (show && !this.debug.visible) this.setDebug(true);
    this.depthImage.setVisible(show);
    this.riverImage.setVisible(!show);
  }

  private debugText(view: WorldRect): string {
    const sim = this.sim;
    const k = sim.kayak;
    const t = sim.telemetry;
    const c = Math.cos(k.heading);
    const s = Math.sin(k.heading);
    const relX = k.vx - t.waterVx;
    const relY = k.vy - t.waterVy;
    const stroke = sim.paddle.stroke;
    const force = sim.paddle.force;
    const f = (v: number, d = 2) => v.toFixed(d).padStart(7);
    return [
      `${this.river.name}   ${this.fps.toFixed(0)} fps   sim ${Math.round(1 / SIM_DT)} Hz   ${sim.status}`,
      `pos        ${f(k.x, 1)} ${f(k.y, 1)} m     heading ${f(deg(k.heading), 0)} deg`,
      `v ground   ${f(Math.hypot(k.vx, k.vy))} m/s            yaw ${f(deg(k.omega), 0)} deg/s`,
      `v water    ${f(Math.hypot(t.waterVx, t.waterVy))} m/s   (current at hull centre)`,
      `v relative ${f(relX * c + relY * s)} fwd ${f(-relX * s + relY * c)} left m/s`,
      `depth      ${f(t.depth)} m   min under hull ${f(t.minDepth)} m${t.grounded ? '   GROUNDED' : ''}`,
      `stroke     ${stroke ? `${stroke.side} ${stroke.direction > 0 ? 'forward' : 'reverse'} ${f(force ? Math.hypot(force.fx, force.fy) : 0, 0)} N   sweep ${f(stroke.sweep * 100, 0)} %   tempo ${stroke.rate.toFixed(2)}` : '-'}`,
      `contacts   ${sim.contacts.map((ct) => ct.obstacleId).join(', ') || '-'}`,
      `view       ${(view.maxX - view.minX).toFixed(0)} x ${(view.maxY - view.minY).toFixed(0)} m`,
      '',
      'cyan  kayak velocity     blue  current at kayak',
      'white heading            pink  paddle force (100 N = 1 m)',
      'green hull circles       red   obstacle outlines',
      'yellow river boundaries  light blue  current field',
      'G overlay  H depth map  P pause  . step  R reset  wheel zoom',
    ].join('\n');
  }
}
