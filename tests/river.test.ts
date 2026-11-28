import { describe, expect, it } from 'vitest';
import { loadRiver } from '../src/river/loadRiver';
import { RiverAssetError, type AssetReader } from '../src/river/reader';
import { newSample } from '../src/river/types';
import { fsReader, SYNTHETIC_DIR } from './helpers';

describe('river asset loading', () => {
  it('loads the synthetic v0 asset and exposes the query interface', async () => {
    const river = await loadRiver(fsReader(SYNTHETIC_DIR));
    expect(river.obstacles.length).toBeGreaterThan(5);
    expect(river.obstacles.some((o) => o.kind === 'bridge_pier' && o.shape.type === 'polygon')).toBe(true);
    expect(river.boundaries.map((b) => b.side).sort()).toEqual(['left', 'right']);

    const course = river.course!;
    const { x, y, heading } = course.start;
    const s = river.sample(x, y, newSample());
    expect(s.depth).toBeGreaterThan(1);
    expect(s.surface).toBeCloseTo(s.bed + s.depth, 3);
    expect(river.flowSpeed(x, y)).toBeGreaterThan(0.5);
    // At the start the water runs the way the kayak points.
    expect(Math.abs(river.flowDirection(x, y) - heading)).toBeLessThan(0.1);
    // The river drops towards the finish.
    const f = course.finish;
    expect(river.surfaceElevation((f.a.x + f.b.x) / 2, (f.a.y + f.b.y) / 2)).toBeLessThan(s.surface - 1);
    // Obstacles stand in dry cells.
    const o = river.obstacles[0].bounds;
    expect(river.depth(o.x, o.y)).toBe(0);
  });

  it('interpolates without jumps between cells', async () => {
    const river = await loadRiver(fsReader(SYNTHETIC_DIR));
    const { x, y } = river.course!.start;
    const a = newSample();
    const b = newSample();
    const step = 0.01;
    for (let i = 0; i < 3000; i++) {
      // A diagonal walk that crosses many cell borders, through the first boulder field.
      river.sample(x + i * step * 3, y + Math.sin(i / 200) * 12, a);
      river.sample(x + (i + 1) * step * 3, y + Math.sin((i + 1) / 200) * 12, b);
      expect(Math.abs(a.vx - b.vx)).toBeLessThan(0.15);
      expect(Math.abs(a.vy - b.vy)).toBeLessThan(0.15);
      expect(Math.abs(a.depth - b.depth)).toBeLessThan(0.1);
    }
  });

  it('clamps queries outside the grid instead of failing', async () => {
    const river = await loadRiver(fsReader(SYNTHETIC_DIR));
    const s = river.sample(river.bounds.minX - 500, river.bounds.maxY + 500, newSample());
    expect(Number.isFinite(s.bed + s.depth + s.vx + s.vy)).toBe(true);
  });

  it('rejects unknown formats and malformed layers with a clear error', async () => {
    const real = fsReader(SYNTHETIC_DIR);
    const withManifest = (patch: (m: any) => void): AssetReader => ({
      json: async (p) => {
        const m = (await real.json(p)) as any;
        patch(m);
        return m;
      },
      binary: real.binary,
    });
    await expect(loadRiver(withManifest((m) => (m.version = 99)))).rejects.toThrow(RiverAssetError);
    await expect(loadRiver(withManifest((m) => (m.grid.width += 1)))).rejects.toThrow(/expected \d+/);
    await expect(loadRiver(withManifest((m) => delete m.layers.velocity_x))).rejects.toThrow(/velocity_x/);
    // Wrong shapes are reported as asset errors, not as a crash inside the loader.
    for (const patch of [
      (m: any) => (m.obstacles = {}),
      (m: any) => (m.obstacles = [null]),
      (m: any) => (m.boundaries = 'none'),
      (m: any) => (m.boundaries = [{ id: 'x' }]),
      (m: any) => (m.boundaries = [null]),
      (m: any) => (m.course.gates = 3),
    ]) {
      await expect(loadRiver(withManifest(patch))).rejects.toThrow(RiverAssetError);
    }
  });
});
