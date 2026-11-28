# River asset format v0 (provisional)

The game does not create rivers. It loads a **river asset** produced elsewhere — eventually by
[rivermap-topo-gen](https://github.com/hotzst/rivermap-topo-gen). That project has not defined its
output yet, so this document defines a **temporary** format that the game can read today and that the
synthetic assets (`tools/generate-synthetic-river.mjs`, `tools/generate-lake.mjs`) are written in.

It is a proposal, not a contract. When the generator settles on its own format, only
`src/river/format/` changes: add an adapter that converts the new format into the game's internal
`RiverData` (`src/river/types.ts`) and register it in `src/river/loadRiver.ts`. Nothing else in the
game reads asset files.

## Files

An asset is a directory:

```
river.json            manifest (this document)
bed_elevation.f32     one binary file per grid layer
water_depth.f32
velocity_x.f32
velocity_y.f32
```

Layer paths are relative to the manifest.

## Coordinates and units

- A local metric frame: **x = east, y = north, z = up, all in metres**. A real asset would be a
  projected CRS (e.g. LV95) shifted to a local origin; `crs` is free-form metadata and is not
  interpreted by the game.
- Velocities in m/s, angles in degrees **counter-clockwise from east** (so 90 = north).
- Grid layers are **row-major, row 0 is the southernmost row**, values are at cell centres.
  Cell `(i, j)` is centred at `(origin[0] + i * cell_size, origin[1] + j * cell_size)`.
- Layer encoding `f32le`: raw little-endian 32-bit floats, `width * height` of them, no header.

## Manifest

```jsonc
{
  "format": "rivermap-river-asset",   // required, selects the adapter
  "version": 0,                       // required
  "name": "Synthetic test river",
  "metadata": { "discharge_m3s": 60 },// free-form; shown in tools, never interpreted
  "crs": { "type": "local", "units": "m" },

  "grid": { "origin": [0, -138], "cell_size": 1.0, "width": 656, "height": 277 },

  "layers": {
    "bed_elevation":  { "file": "bed_elevation.f32", "encoding": "f32le" },  // m, required
    "water_depth":    { "file": "water_depth.f32",   "encoding": "f32le" },  // m, 0 = dry, required
    "velocity_x":     { "file": "velocity_x.f32",    "encoding": "f32le" },  // m/s east, required
    "velocity_y":     { "file": "velocity_y.f32",    "encoding": "f32le" },  // m/s north, required
    "water_surface_elevation": { "file": "..." }     // m, optional; default bed + depth
  },

  // River boundaries as polylines. Used for display/debugging; the wet area
  // itself is defined by water_depth.
  "boundaries": [
    { "id": "left-bank", "side": "left", "points": [[x, y], ...] }   // side: left | right | island | shore
  ],

  // Solid things that stick out of the water. Polygons should be simple
  // (non self-intersecting); winding does not matter.
  "obstacles": [
    { "id": "boulder-1", "kind": "boulder",     "shape": { "type": "circle",  "center": [x, y], "radius": 2.2 } },
    { "id": "pier-1",    "kind": "bridge_pier", "shape": { "type": "polygon", "points": [[x, y], ...] } }
  ],

  // Optional: a course suggested for this river. Levels can bring their own
  // instead (public/levels/levels.json uses the same shape), so an asset
  // without a course is fine.
  "course": {
    "start":  { "position": [x, y], "heading_deg": 0 },
    "gates":  [                                      // optional, passed in order
      { "center": [x, y], "heading_deg": 0, "width": 6 },   // across the direction of travel
      { "left": [x, y], "right": [x, y] }                    // or the two buoys directly
    ],
    "finish": { "a": [x, y], "b": [x, y] }          // line segment across the river
  }
}
```

## How the game uses it

| Asset data | Used for |
| --- | --- |
| `velocity_x/y` | Current acting on the hull and paddle; flow streaks; debug vectors |
| `water_depth` | Where the kayak floats, shallow-water drag, grounding; water colour |
| `bed_elevation` | Direction a grounded hull slides (bed slope); bank shading |
| water surface | Downhill pull on the kayak |
| depth + velocity | Whitewater/foam (Froude number and velocity gradients) |
| `obstacles` | Collision geometry and drawing |
| `boundaries` | Debug overlay |
| `course` | Start pose, gates, finish line — unless the level defines its own |

Conventions the generator should follow so the two agree:

- Velocity is depth-averaged and is 0 in dry cells.
- Obstacles should also be dry in the grids (bed above water), with the flow going around them.
- Bilinear interpolation is applied between cell centres, so fields should be reasonably smooth at
  the cell scale; features smaller than about two cells are lost.

## Open questions for the real format

- Large reaches: one grid, tiles, or multiple resolutions? (The renderer currently bakes one texture.)
- Hydraulic features that a depth-averaged field cannot express — standing waves, holes, pour-overs —
  probably need their own annotated geometry.
- Several discharge levels per river.
- Binary container and compression (the synthetic river is 2.9 MB uncompressed).
- Whether assets should carry a `course` at all. Levels already define their own (the practice lake's
  asset has none); the synthetic river still uses the one in its asset.
