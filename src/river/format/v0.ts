// Adapter for river asset format v0 (docs/river-asset-format.md).
//
// This file is the ONLY place that knows the v0 on-disk layout. When the river
// generator settles on a real format, add a sibling adapter that produces the
// same `RiverData` and register it in ../loadRiver.ts.

import { parseCourse, type CourseJson } from '../course';
import type { Boundary, Obstacle, ObstacleShape, RiverData, Vec2 } from '../types';
import { RiverAssetError, type AssetReader } from '../reader';

type Pair = [number, number];

interface LayerRef {
  file: string;
  encoding?: 'f32le';
}

export interface RiverAssetManifestV0 {
  format: 'rivermap-river-asset';
  version: 0;
  name?: string;
  metadata?: Record<string, unknown>;
  crs?: Record<string, unknown>;
  grid: { origin: Pair; cell_size: number; width: number; height: number };
  layers: {
    bed_elevation: LayerRef;
    water_depth: LayerRef;
    velocity_x: LayerRef;
    velocity_y: LayerRef;
    /** Optional; derived as bed + depth when absent. */
    water_surface_elevation?: LayerRef;
  };
  boundaries?: { id?: string; side?: string; points: Pair[] }[];
  obstacles?: {
    id?: string;
    kind?: string;
    shape:
      | { type: 'circle'; center: Pair; radius: number }
      | { type: 'polygon'; points: Pair[] };
  }[];
  /** Optional: a course suggested for this river. */
  course?: CourseJson;
}

const fail = (msg: string): never => {
  throw new RiverAssetError(`river asset v0: ${msg}`);
};

const vec = (p: Pair, what: string): Vec2 => {
  if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
    fail(`${what} must be an [x, y] pair of numbers`);
  }
  return { x: p[0], y: p[1] };
};

async function readLayer(reader: AssetReader, ref: LayerRef | undefined, name: string, cells: number) {
  if (!ref || typeof ref.file !== 'string') fail(`missing layer "${name}"`);
  const layer = ref as LayerRef;
  if (layer.encoding && layer.encoding !== 'f32le') fail(`layer "${name}": unsupported encoding "${layer.encoding}"`);
  const buf = await reader.binary(layer.file);
  if (buf.byteLength !== cells * 4) {
    fail(`layer "${name}" has ${buf.byteLength} bytes, expected ${cells * 4} (width x height x 4)`);
  }
  // The format is little-endian; decode explicitly on the rare big-endian host.
  const littleEndianHost = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
  let out: Float32Array;
  if (littleEndianHost) {
    out = new Float32Array(buf.slice(0));
  } else {
    out = new Float32Array(cells);
    const view = new DataView(buf);
    for (let i = 0; i < cells; i++) out[i] = view.getFloat32(i * 4, true);
  }
  for (let i = 0; i < cells; i++) {
    if (!Number.isFinite(out[i])) fail(`layer "${name}" contains a non-finite value at cell ${i}`);
  }
  return out;
}

function boundsOf(shape: ObstacleShape): Obstacle['bounds'] {
  if (shape.type === 'circle') return { x: shape.x, y: shape.y, radius: shape.radius };
  let cx = 0;
  let cy = 0;
  for (const p of shape.points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= shape.points.length;
  cy /= shape.points.length;
  let r = 0;
  for (const p of shape.points) r = Math.max(r, Math.hypot(p.x - cx, p.y - cy));
  return { x: cx, y: cy, radius: r };
}

export async function loadV0(manifest: RiverAssetManifestV0, reader: AssetReader): Promise<RiverData> {
  const g = manifest.grid;
  if (!g || !Number.isInteger(g.width) || !Number.isInteger(g.height) || g.width < 2 || g.height < 2) {
    fail('grid.width and grid.height must be integers >= 2');
  }
  if (!(g.cell_size > 0)) fail('grid.cell_size must be > 0');
  const origin = vec(g.origin, 'grid.origin');
  const cells = g.width * g.height;

  const L = manifest.layers ?? fail('missing "layers"');
  const [bed, depth, velX, velY] = await Promise.all([
    readLayer(reader, L.bed_elevation, 'bed_elevation', cells),
    readLayer(reader, L.water_depth, 'water_depth', cells),
    readLayer(reader, L.velocity_x, 'velocity_x', cells),
    readLayer(reader, L.velocity_y, 'velocity_y', cells),
  ]);
  for (let i = 0; i < cells; i++) if (depth[i] < 0) depth[i] = 0;

  let surface: Float32Array;
  if (L.water_surface_elevation) {
    surface = await readLayer(reader, L.water_surface_elevation, 'water_surface_elevation', cells);
  } else {
    surface = new Float32Array(cells);
    for (let i = 0; i < cells; i++) surface[i] = bed[i] + depth[i];
  }

  const list = <T>(value: T[] | undefined, name: string): T[] => {
    if (value === undefined) return [];
    return Array.isArray(value) ? value : fail(`"${name}" must be an array`);
  };

  const obstacles: Obstacle[] = list(manifest.obstacles, 'obstacles').map((o, i) => {
    if (!o || typeof o !== 'object') fail(`obstacle ${i} must be an object`);
    let shape: ObstacleShape;
    if (o.shape?.type === 'circle') {
      const c = vec(o.shape.center, `obstacle ${i} center`);
      if (!(o.shape.radius > 0)) fail(`obstacle ${i}: radius must be > 0`);
      shape = { type: 'circle', x: c.x, y: c.y, radius: o.shape.radius };
    } else if (o.shape?.type === 'polygon') {
      if (!Array.isArray(o.shape.points) || o.shape.points.length < 3) fail(`obstacle ${i}: polygon needs >= 3 points`);
      shape = { type: 'polygon', points: o.shape.points.map((p) => vec(p, `obstacle ${i} point`)) };
    } else {
      return fail(`obstacle ${i}: unknown shape type`);
    }
    return { id: o.id ?? `obstacle-${i}`, kind: o.kind ?? 'other', shape, bounds: boundsOf(shape) };
  });

  const sides = ['left', 'right', 'island', 'shore'];
  const boundaries: Boundary[] = list(manifest.boundaries, 'boundaries').map((b, i) => ({
    id: b?.id ?? `boundary-${i}`,
    side: (sides.includes(b?.side ?? '') ? b.side : 'unknown') as Boundary['side'],
    points: (Array.isArray(b?.points) ? b.points : fail(`boundary ${i}: "points" must be an array`)).map((p) =>
      vec(p, `boundary ${i} point`),
    ),
  }));

  return {
    name: manifest.name ?? 'Unnamed river',
    metadata: { ...(manifest.metadata ?? {}), crs: manifest.crs },
    grid: { originX: origin.x, originY: origin.y, cellSize: g.cell_size, width: g.width, height: g.height },
    bed,
    depth,
    surface,
    velX,
    velY,
    obstacles,
    boundaries,
    course: manifest.course ? parseCourse(manifest.course, 'river asset v0: course') : null,
  };
}
