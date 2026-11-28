# kayak-simulator

A browser white-water kayaking prototype. You steer with left and right paddle strokes through a river
whose shape and current come from a river asset.

This repository is the **game**. Rivers are produced by a separate project,
[rivermap-topo-gen](https://github.com/hotzst/rivermap-topo-gen); the game only loads the resulting
asset. Until that project has output, the game runs on a small synthetic test river.

## Run it

Needs Node 20.19+ (developed on Node 26).

```sh
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm test` | Physics and asset-loader tests (headless) |
| `npx vitest run -t "left stroke"` | Run a single test by name |
| `npm run typecheck` | TypeScript only |
| `npm run build` | Typecheck + production build into `dist/` |
| `npm run gen:river` | Regenerate the synthetic river (also runs before dev/test/build) |

URL parameters: `?debug=1` starts with the physics overlay, `?river=<url of river.json>` loads another asset.

## Controls

| | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Left / right forward stroke | `A` / `D` or `←` / `→` | LB / RB or triggers | on-screen buttons |
| Left / right reverse stroke | `Z` / `C` (or `Q` / `E`) | X / B | on-screen buttons |
| Reset | `R` | Back | button |
| Pause, single-step | `P`, `.` | Start | button |
| Debug overlay, depth map | `G`, `H` | | button |
| Zoom | mouse wheel | | |

How long you keep the key down shapes the stroke. A **tap** is a power stroke
close to the hull: mostly forward drive, a few degrees of turn. **Holding** the key opens the stroke into
a wide sweep: mostly turn (a left sweep turns the boat right). Alternate taps to paddle straight; keep a
key down to keep sweeping on that side. **Tapping faster** speeds the strokes up (to a limit) and makes
the boat faster: an easy rhythm cruises at about 1.5 m/s, a sprint reaches about 2 m/s. The timer starts with your first stroke and stops at the finish
line.

## How it is put together

```
river asset (files)                       docs/river-asset-format.md
      │
src/river/   loader + format adapter  →  River: depth, bed, surface, current, obstacles, boundaries
      │
src/sim/     fixed-step physics (120 Hz), no rendering or device code
      │         actions → paddle strokes → forces on the hull → collisions → timer/finish
      ├── src/input/    keyboard / gamepad / touch → actions (left_stroke, right_reverse, brace, ...)
      └── src/render/   river picture, flow streaks, kayak, camera, debug overlay (Phaser)
src/game/    the Phaser scene: frame loop that connects the three, plus the HUD
```

- **River.** `src/river/types.ts` defines the `River` query interface the game uses; values are
  interpolated bilinearly so nothing jumps at cell borders. The on-disk format is known only to
  `src/river/format/v0.ts`.
- **Kayak.** A rigid body (position, heading, linear and angular velocity, mass, inertia). Water drag
  acts on the velocity *relative to the local current*, separately along and across the hull, at five
  points along the keel — so different current at bow and stern turns the boat, as on an eddy line.
  Paddle force is applied at the blade: close to the hull for a tapped power stroke, on a wide arc for
  a held sweep, which is what makes a stroke turn the boat.
  Shallow water adds drag and the bed can ground the hull. Obstacles are resolved with impulses.
  All tuning numbers are in `src/sim/params.ts`.
- **Input.** Devices only emit actions; the simulation never sees a key. `brace` and `roll` are part of
  the vocabulary but do nothing yet.
- **Rendering.** Water colour comes from depth, foam from the Froude number and velocity gradients, and
  the moving streaks are advected by the velocity field — nothing about the water is hand-placed.

## Status

Prototype. Implemented: asset loading, synthetic river, stroke-based kayak physics, current, shallows
and grounding, rock and pier collisions, follow camera, timer/finish/reset, debug overlay, keyboard,
gamepad and touch input.

Not yet: capsizing, bracing, rolling, swimming; waves and holes as distinct features; sound; real river
data (the Alpine Rhine near Bad Ragaz is the intended first reach).
