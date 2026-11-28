// Generates the SYNTHETIC development river in river asset format v0
// (see docs/river-asset-format.md).
//
// This is a stand-in for the output of the separate river generator project
// (rivermap-topo-gen). It is NOT a hydraulic simulation and not a reconstruction
// of any real river: it builds a plausible, smooth, mass-conserving flow field
// from a stream function so the game has something meaningful to consume.
//
// Deliberately standalone plain JS with no imports from src/: the game must only
// know the asset format, never how an asset was produced.
//
// Usage: node tools/generate-synthetic-river.mjs [outDir]

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.argv[2] ?? join(here, '../public/rivers/synthetic-test'));

// ---------------------------------------------------------------- parameters
const CELL = 1.0; // m
const Q = 60; // discharge, m^3/s
const LENGTH = 760; // centreline length, m
const SURFACE_Z0 = 500; // water surface elevation at s = 0, m a.s.l.
const MARGIN = 16; // land margin around the channel, m
const G = 9.81;

const rad = (d) => (d * Math.PI) / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** 1 between a and b, with 25 m smooth ramps at both ends. */
const bump = (a, b, s) => smoothstep(a, a + 25, s) * (1 - smoothstep(b - 25, b, s));

// Reach layout along the centreline coordinate s (m):
//   0-110    start pool
//   110-260  left bend with boulders
//   255-345  wide shallow riffle with a gravel bar
//   330-500  right bend, bridge piers at s = 420
//   500-620  rapid: narrow, steep, boulders and submerged rocks
//   620-760  run-out pool with bank eddies, finish at s = 710
const RIFFLE = [255, 345];
const RAPID = [500, 620];

const heading = (s) => rad(55) * smoothstep(110, 260, s) - rad(95) * smoothstep(330, 500, s);
const halfWidth = (s) => 22 + 9 * bump(...RIFFLE, s) - 7 * bump(...RAPID, s);
const centreDepth = (s) =>
  1.8 - 1.1 * bump(...RIFFLE, s) - 0.7 * bump(...RAPID, s) + 0.5 * bump(640, 800, s);
const surfaceSlope = (s) => 0.0015 + 0.004 * bump(...RIFFLE, s) + 0.016 * bump(...RAPID, s);

// Features, positioned in channel coordinates: s along, n across (+ = river left).
const BOULDERS = [
  [150, -6, 2.2], [185, 8, 1.6], [215, -2, 2.8], [240, 12, 1.5],
  [285, -14, 1.4], [322, -5, 1.2],
  [515, 6, 2.0], [535, -7, 1.8], [555, 2, 2.4], [575, -8, 1.6], [580, 9, 1.8], [600, -1, 1.5],
  [655, 9, 2.0],
];
const PIERS = [
  [420, -9], [420, 9],
];
const PIER_HALF_LENGTH = 4.5;
const PIER_HALF_WIDTH = 1.4;
const GRAVEL_BAR = { s: 300, n: 12, a: 16, b: 6, height: 0.85 };
const SUBMERGED_ROCKS = [
  [525, -2], [545, 8], [565, -9], [590, 4], [610, 7],
];
// Bank eddies below the rapid: [s, n, sigma, sense]. sense -1 = river right.
const BANK_EDDIES = [
  [642, -14, 5, -1], [648, 14, 5, 1],
];

// ---------------------------------------------------------------- centreline
const DS = 0.5;
const S_MIN = -80;
const S_MAX = LENGTH + 80;
const NS = Math.round((S_MAX - S_MIN) / DS) + 1;
const cx = new Float64Array(NS);
const cy = new Float64Array(NS);
const ctx = new Float64Array(NS);
const cty = new Float64Array(NS);
const ceta = new Float64Array(NS); // water surface elevation along s
{
  const i0 = Math.round(-S_MIN / DS);
  // Integrate forwards and backwards from s = 0 at the origin.
  for (let dir of [1, -1]) {
    let x = 0, y = 0, eta = SURFACE_Z0;
    for (let i = i0; i >= 0 && i < NS; i += dir) {
      const s = S_MIN + i * DS;
      cx[i] = x; cy[i] = y; ceta[i] = eta;
      ctx[i] = Math.cos(heading(s)); cty[i] = Math.sin(heading(s));
      const sm = s + (dir * DS) / 2;
      x += dir * DS * Math.cos(heading(sm));
      y += dir * DS * Math.sin(heading(sm));
      eta -= dir * DS * surfaceSlope(sm);
    }
  }
}
const sIndex = (s) => clamp((s - S_MIN) / DS, 0, NS - 1);
const lerpArr = (arr, s) => {
  const f = sIndex(s);
  const i = Math.min(NS - 2, Math.floor(f));
  return arr[i] + (arr[i + 1] - arr[i]) * (f - i);
};
/** Channel coordinates -> world position and flow tangent. */
function toWorld(s, n) {
  const tx = Math.cos(heading(s)), ty = Math.sin(heading(s));
  return { x: lerpArr(cx, s) - n * ty, y: lerpArr(cy, s) + n * tx, tx, ty };
}

// ---------------------------------------------------------------- grid
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (let s = 0; s <= LENGTH; s += 2) {
  const r = halfWidth(s) + MARGIN;
  const x = lerpArr(cx, s), y = lerpArr(cy, s);
  minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r);
  minY = Math.min(minY, y - r); maxY = Math.max(maxY, y + r);
}
// The river enters and leaves through the domain edge.
minX = Math.max(minX, lerpArr(cx, 0));
const originX = Math.floor(minX), originY = Math.floor(minY);
const NX = Math.ceil((maxX - originX) / CELL) + 1;
const NY = Math.ceil((maxY - originY) / CELL) + 1;
const N = NX * NY;

// Channel coordinates (s, n) of every grid node.
const gridS = new Float32Array(N);
const gridN = new Float32Array(N);
{
  const COARSE = 4;
  for (let j = 0; j < NY; j++) {
    const py = originY + j * CELL;
    for (let i = 0; i < NX; i++) {
      const px = originX + i * CELL;
      let best = 0, bestD = Infinity;
      for (let k = 0; k < NS; k += COARSE) {
        const dx = px - cx[k], dy = py - cy[k];
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = k; }
      }
      const lo = Math.max(0, best - COARSE), hi = Math.min(NS - 1, best + COARSE);
      for (let k = lo; k <= hi; k++) {
        const dx = px - cx[k], dy = py - cy[k];
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = k; }
      }
      const dx = px - cx[best], dy = py - cy[best];
      const along = dx * ctx[best] + dy * cty[best];
      gridS[j * NX + i] = S_MIN + best * DS + clamp(along, -DS, DS);
      gridN[j * NX + i] = ctx[best] * dy - cty[best] * dx;
    }
  }
}

// ---------------------------------------------------------------- cross-section
// Parabolic depth d = d0 (1 - xi^2); Manning-like unit discharge q ~ d^(5/3).
// F(xi) is the cumulative discharge fraction from the right bank (xi = -1).
const FT = 1024;
const Ftab = new Float64Array(FT + 1);
const qShape = (xi) => Math.pow(Math.max(0, 1 - xi * xi), 5 / 3);
{
  let acc = 0;
  for (let k = 1; k <= FT; k++) {
    const a = -1 + (2 * (k - 1)) / FT, b = -1 + (2 * k) / FT;
    acc += ((qShape(a) + qShape(b)) / 2) * (b - a);
    Ftab[k] = acc;
  }
  for (let k = 0; k <= FT; k++) Ftab[k] /= acc;
}
const qShapeIntegral = (() => {
  let acc = 0;
  for (let k = 0; k < FT; k++) acc += qShape(-1 + (2 * (k + 0.5)) / FT) * (2 / FT);
  return acc;
})();
const F = (xi) => {
  const f = ((clamp(xi, -1, 1) + 1) / 2) * FT;
  const k = Math.min(FT - 1, Math.floor(f));
  return Ftab[k] + (Ftab[k + 1] - Ftab[k]) * (f - k);
};
/** Unit discharge (m^2/s) of the undisturbed channel at (s, n). */
const unitDischarge = (s, n) => (Q * qShape(n / halfWidth(s))) / (qShapeIntegral * halfWidth(s));

// ---------------------------------------------------------------- flow blockers
// Each blocker forces the stream function to a constant on an ellipse, which is
// exactly "no flow through the obstacle" and speeds the water up along its sides.
const blockers = [];
function addBlocker(s, n, a, b, wake) {
  const w = toWorld(s, n);
  blockers.push({ ...w, a, b, psi0: Q * F(n / halfWidth(s)), q0: unitDischarge(s, n), wake });
}
for (const [s, n, r] of BOULDERS) addBlocker(s, n, r * 1.1, r * 1.1, true);
for (const [s, n] of PIERS) addBlocker(s, n, PIER_HALF_LENGTH * 1.05, PIER_HALF_WIDTH * 1.15, true);
addBlocker(GRAVEL_BAR.s, GRAVEL_BAR.n, GRAVEL_BAR.a * 0.75, GRAVEL_BAR.b * 0.75, false);

const eddies = BANK_EDDIES.map(([s, n, sigma, sense]) => ({
  ...toWorld(s, n), sigma, amp: sense * 2.7 * unitDischarge(s, n) * sigma,
}));

function streamFunction(px, py, s, n) {
  const xi = n / halfWidth(s);
  let psi = Q * F(xi);
  for (const b of blockers) {
    const dx = px - b.x, dy = py - b.y;
    const lt = (dx * b.tx + dy * b.ty) / b.a;
    const ln = (-dx * b.ty + dy * b.tx) / b.b;
    const rho2 = lt * lt + ln * ln;
    if (rho2 >= 25) continue;
    if (rho2 <= 1) { psi = b.psi0; continue; }
    const fade = 1 - smoothstep(2.5, 5, Math.sqrt(rho2));
    psi = b.psi0 + (psi - b.psi0) * (1 - fade / rho2);
  }
  // Recirculation: counter-rotating vortex pair in the lee of each obstacle,
  // single vortices for the bank eddies. Faded out at the banks so no water
  // is pushed through them.
  const bankMask = smoothstep(0, 0.3, 1 - xi * xi);
  if (bankMask > 0) {
    let add = 0;
    for (const b of blockers) {
      if (!b.wake) continue;
      const off = 0.6 * b.b, sig = 0.6 * b.b, down = b.a + 0.7 * b.b;
      const dx = px - (b.x + b.tx * down), dy = py - (b.y + b.ty * down);
      if (dx * dx + dy * dy > 36 * b.b * b.b) continue;
      const lt = dx * b.tx + dy * b.ty, ln = -dx * b.ty + dy * b.tx;
      const gauss = (dn) => Math.exp(-(lt * lt + (ln - dn) * (ln - dn)) / (2 * sig * sig));
      add += 0.45 * b.q0 * b.b * (gauss(-off) - gauss(off));
    }
    for (const e of eddies) {
      const dx = px - e.x, dy = py - e.y;
      add += e.amp * Math.exp(-(dx * dx + dy * dy) / (2 * e.sigma * e.sigma));
    }
    psi += add * bankMask;
  }
  return psi;
}

// ---------------------------------------------------------------- obstacles (asset geometry)
const obstacles = [];
BOULDERS.forEach(([s, n, r], k) => {
  const w = toWorld(s, n);
  obstacles.push({
    id: `boulder-${k + 1}`, kind: 'boulder',
    shape: { type: 'circle', center: [round(w.x), round(w.y)], radius: r },
    _x: w.x, _y: w.y, _r: r,
  });
});
PIERS.forEach(([s, n], k) => {
  const w = toWorld(s, n);
  const pts = [];
  const ARC = 6;
  for (const end of [1, -1]) {
    for (let a = 0; a <= ARC; a++) {
      const ang = (end === 1 ? -Math.PI / 2 : Math.PI / 2) + (Math.PI * a) / ARC;
      const lt = end * (PIER_HALF_LENGTH - PIER_HALF_WIDTH) + PIER_HALF_WIDTH * Math.cos(ang);
      const ln = PIER_HALF_WIDTH * Math.sin(ang);
      pts.push([round(w.x + lt * w.tx - ln * w.ty), round(w.y + lt * w.ty + ln * w.tx)]);
    }
  }
  obstacles.push({ id: `pier-${k + 1}`, kind: 'bridge_pier', shape: { type: 'polygon', points: pts }, _w: w });
});
function round(v) { return Math.round(v * 1000) / 1000; }

// ---------------------------------------------------------------- layers
const bed = new Float32Array(N);
const depth = new Float32Array(N);
const psi = new Float32Array(N);
const velX = new Float32Array(N);
const velY = new Float32Array(N);

const bar = toWorld(GRAVEL_BAR.s, GRAVEL_BAR.n);
const rocks = SUBMERGED_ROCKS.map(([s, n]) => toWorld(s, n));

for (let j = 0; j < NY; j++) {
  const py = originY + j * CELL;
  for (let i = 0; i < NX; i++) {
    const px = originX + i * CELL;
    const idx = j * NX + i;
    const s = gridS[idx], n = gridN[idx];
    const hw = halfWidth(s), eta = lerpArr(ceta, s);
    const xi = n / hw;

    let z;
    if (Math.abs(xi) <= 1) {
      z = eta - centreDepth(s) * (1 - xi * xi);
    } else {
      // Bank: rises at ~0.35 m/m, levelling off 3 m above the water.
      z = eta + 3 * (1 - Math.exp((-0.35 * (Math.abs(n) - hw)) / 3));
    }
    // Gravel bar in the riffle.
    {
      const dx = px - bar.x, dy = py - bar.y;
      const lt = (dx * bar.tx + dy * bar.ty) / GRAVEL_BAR.a;
      const ln = (-dx * bar.ty + dy * bar.tx) / GRAVEL_BAR.b;
      z += GRAVEL_BAR.height * Math.exp(-(lt * lt + ln * ln));
    }
    // Submerged rocks in the rapid.
    for (const r of rocks) {
      const dx = px - r.x, dy = py - r.y;
      z += 0.55 * Math.exp(-(dx * dx + dy * dy) / (2 * 1.8 * 1.8));
    }
    // Emergent obstacles stick out of the water.
    for (const o of obstacles) {
      if (o.kind === 'boulder') {
        const dx = px - o._x, dy = py - o._y;
        const r2 = (dx * dx + dy * dy) / (o._r * o._r);
        if (r2 < 1) z = Math.max(z, eta + 0.9 * (1 - 0.6 * r2));
      } else {
        const dx = px - o._w.x, dy = py - o._w.y;
        const lt = dx * o._w.tx + dy * o._w.ty, ln = -dx * o._w.ty + dy * o._w.tx;
        const core = PIER_HALF_LENGTH - PIER_HALF_WIDTH;
        const along = Math.max(0, Math.abs(lt) - core);
        if (along * along + ln * ln < PIER_HALF_WIDTH * PIER_HALF_WIDTH) z = eta + 5;
      }
    }
    bed[idx] = z;
    depth[idx] = Math.max(0, eta - z);
    psi[idx] = streamFunction(px, py, s, n);
  }
}

// Velocity = (unit discharge from the stream function) / depth.
let maxSpeed = 0;
for (let j = 0; j < NY; j++) {
  for (let i = 0; i < NX; i++) {
    const idx = j * NX + i;
    const d = depth[idx];
    if (d < 0.03) continue;
    const il = Math.max(0, i - 1), ir = Math.min(NX - 1, i + 1);
    const jl = Math.max(0, j - 1), jr = Math.min(NY - 1, j + 1);
    const qx = (psi[jr * NX + i] - psi[jl * NX + i]) / ((jr - jl) * CELL);
    const qy = -(psi[j * NX + ir] - psi[j * NX + il]) / ((ir - il) * CELL);
    let vx = qx / d, vy = qy / d;
    const speed = Math.hypot(vx, vy);
    // Keep thin water plausible: cap the Froude number and absolute speed.
    const cap = Math.min(7, 1.6 * Math.sqrt(G * d));
    if (speed > cap) { vx *= cap / speed; vy *= cap / speed; }
    velX[idx] = vx; velY[idx] = vy;
    maxSpeed = Math.max(maxSpeed, Math.min(speed, cap));
  }
}

// ---------------------------------------------------------------- vectors & course
const boundaries = ['left', 'right'].map((side) => {
  const sign = side === 'left' ? 1 : -1;
  const points = [];
  for (let s = 0; s <= LENGTH; s += 4) {
    const w = toWorld(s, sign * halfWidth(s));
    points.push([round(w.x), round(w.y)]);
  }
  return { id: `${side}-bank`, side, points };
});

const START_S = 40, FINISH_S = 710;
const start = toWorld(START_S, 0);
const finA = toWorld(FINISH_S, halfWidth(FINISH_S) + 2);
const finB = toWorld(FINISH_S, -halfWidth(FINISH_S) - 2);

const manifest = {
  format: 'rivermap-river-asset',
  version: 0,
  name: 'Synthetic test river',
  metadata: {
    synthetic: true,
    generator: 'kayak-simulator/tools/generate-synthetic-river.mjs',
    description:
      'Development-only river: sloping channel, two bends, riffle with gravel bar, bridge piers, a rapid and a run-out pool. Not a hydraulic simulation.',
    discharge_m3s: Q,
  },
  crs: { type: 'local', units: 'm', axes: 'x=east, y=north, z=up' },
  grid: { origin: [originX, originY], cell_size: CELL, width: NX, height: NY },
  layers: {
    bed_elevation: { file: 'bed_elevation.f32', encoding: 'f32le' },
    water_depth: { file: 'water_depth.f32', encoding: 'f32le' },
    velocity_x: { file: 'velocity_x.f32', encoding: 'f32le' },
    velocity_y: { file: 'velocity_y.f32', encoding: 'f32le' },
  },
  boundaries,
  obstacles: obstacles.map(({ id, kind, shape }) => ({ id, kind, shape })),
  course: {
    start: { position: [round(start.x), round(start.y)], heading_deg: round((heading(START_S) * 180) / Math.PI) },
    finish: { a: [round(finA.x), round(finA.y)], b: [round(finB.x), round(finB.y)] },
  },
};

mkdirSync(outDir, { recursive: true });
const writeLayer = (name, arr) => writeFileSync(join(outDir, name), Buffer.from(arr.buffer));
writeLayer('bed_elevation.f32', bed);
writeLayer('water_depth.f32', depth);
writeLayer('velocity_x.f32', velX);
writeLayer('velocity_y.f32', velY);
writeFileSync(join(outDir, 'river.json'), JSON.stringify(manifest, null, 1));

console.log(
  `synthetic river: ${NX}x${NY} cells @ ${CELL} m, drop ${(SURFACE_Z0 - lerpArr(ceta, LENGTH)).toFixed(2)} m, ` +
    `max speed ${maxSpeed.toFixed(2)} m/s, ${obstacles.length} obstacles -> ${outDir}`,
);
