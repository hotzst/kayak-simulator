// Generates the SYNTHETIC practice lake in river asset format v0
// (see docs/river-asset-format.md): still water, a bowl-shaped bed, an islet
// and a few rocks. No current at all, so the only thing moving the boat is the
// paddle. Development asset only; like the synthetic river it shares no code
// with src/.
//
// The slalom course that is paddled on it is NOT part of the asset; it lives
// in public/levels/levels.json.
//
// Usage: node tools/generate-lake.mjs [outDir]

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.argv[2] ?? join(here, '../public/rivers/lake'));

const CELL = 1.0; // m
const SURFACE_Z = 480; // m a.s.l., flat
const HALF_LENGTH = 85; // lake half-axes, m
const HALF_WIDTH = 58;
const MAX_DEPTH = 4;
const MARGIN = 15;

const ISLET = { x: 24, y: 15, height: 6, sigma: 6 };
const ROCKS = [
  [15, 3, 1.4],
  [-30, 31, 1.6],
  [0, -24, 1.5],
];

/** Shore distance from the centre in direction theta, as a factor on the ellipse. */
const shoreFactor = (theta) => 1 + 0.07 * Math.sin(3 * theta + 1) + 0.05 * Math.sin(5 * theta + 2.2);

const originX = -(HALF_LENGTH + MARGIN);
const originY = -(HALF_WIDTH + MARGIN);
const NX = Math.round((2 * (HALF_LENGTH + MARGIN)) / CELL) + 1;
const NY = Math.round((2 * (HALF_WIDTH + MARGIN)) / CELL) + 1;
const N = NX * NY;

const bed = new Float32Array(N);
const depth = new Float32Array(N);
const zero = new Float32Array(N);

for (let j = 0; j < NY; j++) {
  const y = originY + j * CELL;
  for (let i = 0; i < NX; i++) {
    const x = originX + i * CELL;
    // rho = 1 on the shoreline.
    const k = shoreFactor(Math.atan2(y, x));
    const rho = Math.hypot(x / HALF_LENGTH, y / HALF_WIDTH) / k;
    let z;
    if (rho <= 1) {
      z = SURFACE_Z - MAX_DEPTH * Math.pow(1 - rho * rho, 0.8);
    } else {
      // Bank: rises at ~0.35 m/m, levelling off 3 m above the water.
      const out = (rho - 1) * HALF_WIDTH * k;
      z = SURFACE_Z + 3 * (1 - Math.exp((-0.35 * out) / 3));
    }
    {
      const dx = x - ISLET.x, dy = y - ISLET.y;
      z += ISLET.height * Math.exp(-(dx * dx + dy * dy) / (2 * ISLET.sigma * ISLET.sigma));
    }
    for (const [rx, ry, r] of ROCKS) {
      const r2 = ((x - rx) * (x - rx) + (y - ry) * (y - ry)) / (r * r);
      if (r2 < 1) z = Math.max(z, SURFACE_Z + 0.9 * (1 - 0.6 * r2));
    }
    bed[j * NX + i] = z;
    depth[j * NX + i] = Math.max(0, SURFACE_Z - z);
  }
}

const round = (v) => Math.round(v * 1000) / 1000;
const shore = [];
for (let a = 0; a <= 360; a += 3) {
  const t = (a * Math.PI) / 180;
  shore.push([round(HALF_LENGTH * shoreFactor(t) * Math.cos(t)), round(HALF_WIDTH * shoreFactor(t) * Math.sin(t))]);
}

const manifest = {
  format: 'rivermap-river-asset',
  version: 0,
  name: 'Practice lake',
  metadata: {
    synthetic: true,
    generator: 'kayak-simulator/tools/generate-lake.mjs',
    description: 'Development-only still-water lake with an islet and a few rocks. No current.',
  },
  crs: { type: 'local', units: 'm', axes: 'x=east, y=north, z=up' },
  grid: { origin: [originX, originY], cell_size: CELL, width: NX, height: NY },
  layers: {
    bed_elevation: { file: 'bed_elevation.f32', encoding: 'f32le' },
    water_depth: { file: 'water_depth.f32', encoding: 'f32le' },
    velocity_x: { file: 'velocity_x.f32', encoding: 'f32le' },
    velocity_y: { file: 'velocity_y.f32', encoding: 'f32le' },
  },
  boundaries: [{ id: 'shore', side: 'shore', points: shore }],
  obstacles: ROCKS.map(([x, y, r], k) => ({
    id: `rock-${k + 1}`,
    kind: 'boulder',
    shape: { type: 'circle', center: [x, y], radius: r },
  })),
};

mkdirSync(outDir, { recursive: true });
const writeLayer = (name, arr) => writeFileSync(join(outDir, name), Buffer.from(arr.buffer));
writeLayer('bed_elevation.f32', bed);
writeLayer('water_depth.f32', depth);
writeLayer('velocity_x.f32', zero);
writeLayer('velocity_y.f32', zero);
writeFileSync(join(outDir, 'river.json'), JSON.stringify(manifest, null, 1));

console.log(`practice lake: ${NX}x${NY} cells @ ${CELL} m, ${ROCKS.length} rocks -> ${outDir}`);
