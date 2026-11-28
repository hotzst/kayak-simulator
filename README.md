# kayak-simulator

A browser white-water kayaking prototype. You steer with left and right paddle strokes through a river
whose shape and current come from a river asset.

This repository is the **game**. Rivers are produced by a separate project,
[rivermap-topo-gen](https://github.com/hotzst/rivermap-topo-gen); the game only loads the resulting
asset. Until that project has output, the game runs on two small synthetic assets: a still-water
practice lake with a slalom course, and a test river.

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
| `npm run gen:assets` | Regenerate the synthetic lake and river (also runs before dev/test/build) |

The start page lists the levels. URL parameters: `?level=lake` or `?level=river` goes straight to one,
`?river=<url of river.json>` plays any asset on its own course, `&debug=1` starts with the physics overlay.

## Deployment

`.github/workflows/pages.yml` tests, builds and publishes the game to GitHub Pages on every push to
`main` (or on a manual run from the Actions tab). It needs Pages switched on once: repository Settings →
Pages → Source: **GitHub Actions**. The game is then served at `https://hotzst.github.io/kayak-simulator/`.

## Controls

| | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Left / right forward stroke | `A` / `D` or `←` / `→` | LB / RB or triggers | on-screen buttons |
| Left / right reverse stroke | `Z` / `C` (or `Q` / `E`) | X / B | on-screen buttons |
| Reset | `R` | Back | button |
| Pause, single-step | `P`, `.` | Start | button |
| Debug overlay, depth map | `G`, `H` | | button |
| Key bindings | `K` | | button |
| Skip / replay the introduction | `Enter` / — | | button |
| Zoom | mouse wheel | | |

The keys above are the defaults. The **Keys** dialog rebinds any of them (two keys per function); the
choice is remembered in the browser. Ctrl, Alt and the system key cannot be bound. Keys are bound by position, and shown as they are labelled on your
keyboard layout. Gamepad buttons are fixed for now.

How long you keep the key down shapes the stroke. A **tap** is a power stroke
close to the hull: mostly forward drive, a few degrees of turn. **Holding** the key opens the stroke into
a wide sweep: mostly turn (a left sweep turns the boat right). Alternate taps to paddle straight; keep a
key down to keep sweeping on that side. **Tapping faster** speeds the strokes up (to a limit) and makes
the boat faster: an easy rhythm cruises at about 5 km/h, a sprint reaches about 7 km/h. The timer starts
with your first stroke, or as soon as the current has carried you 3 m from the start, and stops at the
finish line.

The practice lake opens with an **introduction**: seven short exercises (power strokes, paddling straight,
sweeps, sprinting, reverse strokes), each ticked off by paddling it on open water: the gates only appear
once it is done. **Skip to the course** (or `Enter`) jumps straight to the slalom. It runs every
time the level is opened; the **Intro** button replays it, and `&intro=0` in the URL leaves it out.

On a slalom course, pass the numbered gates in order with the red buoy on your left and the green one on
your right. Going through a later gate first, or finishing with gates open, counts the skipped ones as
missed at 20 s each. The arrow at the top points at the next gate.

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
src/game/    the Phaser scene: frame loop that connects the three, plus the HUD and level loading
public/levels/levels.json   the levels: which asset, and the course (start, gates, finish) on it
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

Prototype. Implemented: asset loading, practice lake with a stroke introduction and slalom gates, synthetic river, level menu,
stroke-based kayak physics, current, shallows
and grounding, rock and pier collisions, follow camera, timer/finish/reset, debug overlay, keyboard,
gamepad and touch input, rebindable keys.

Not yet: capsizing, bracing, rolling, swimming; waves and holes as distinct features; sound; real river
data (the Alpine Rhine near Bad Ragaz is the intended first reach).
