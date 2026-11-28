# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

A browser white-water kayaking game (prototype). Stack: TypeScript, Vite, Phaser 4 for rendering only,
Vitest. Physics and river sampling are plain TypeScript with no Phaser or DOM dependency.

## Commands

```sh
npm run dev          # dev server (regenerates the synthetic assets first)
npm test             # all tests
npx vitest run -t "left stroke"      # single test by name
npx vitest run tests/river.test.ts   # single file
npm run typecheck    # tsc --noEmit (there is no separate linter)
npm run build        # typecheck + production build
npm run gen:assets   # regenerate public/rivers/{synthetic-test,lake} (gitignored)
```

## Architecture

Three parts that must stay independent; `src/game/GameScene.ts` is the only place they meet.

- `src/river/` — `River` query interface (`types.ts`), grid implementation with bilinear
  interpolation (`GridRiver.ts`), loader (`loadRiver.ts`). The on-disk asset format is known **only**
  to `src/river/format/v0.ts`.
- `src/sim/` — fixed-step simulation at 120 Hz (`Simulation.ts`): paddle strokes (`paddle.ts`), hull
  forces (`kayakPhysics.ts`), obstacle collisions (`collision.ts`). Tuning constants: `params.ts`.
  No rendering, no input devices; it consumes `ActionFrame`s (`actions.ts`).
- `src/river/course.ts` — a course (start, gates, finish) and its JSON form. Courses are game content:
  levels in `public/levels/levels.json` (loaded by `src/game/levels.ts`) pair a river asset with a
  course; an asset may also suggest one. Gate and penalty rules are in `Simulation.ts`.
- `src/input/` — devices translate keys/buttons/touches into actions via `InputHub`. Keyboard keys come
  from `bindings.ts` (rebindable, stored in localStorage); on-screen text must take key names from the
  bindings, never hard-code them.
- `src/game/Tutorial.ts` — the stroke introduction (levels with `"intro": true`); it judges finished
  strokes reported by the paddle controller while the simulation is in `practice` mode.
- `src/render/` — everything drawn, derived from river data and simulation state. `space.ts` holds the
  only world (metres, y north) ↔ scene (pixels, y down) conversion.

Rules that are easy to break:

- The kayak moves only through forces. Never set its velocity or heading from input.
- The simulation must not read keys or pointers; add new controls as actions.
- Water visuals must be derived from the river's depth/velocity, not hand-placed.
- `GameScene` measures frame time with its own clock; Phaser's `delta` is smoothed and makes the
  simulation run slow at low frame rates.

## Map data

River assets are not authored here. They come from a separate project,
[rivermap-topo-gen](https://github.com/hotzst/rivermap-topo-gen), which reconstructs a riverbed and
flow field from geographic data. This repository must not contain terrain import, riverbed
reconstruction or hydraulic simulation code.

As of 2026-11-28 that repository is still a stub with no defined output. The game therefore reads a
**provisional** format, v0, specified in `docs/river-asset-format.md` and produced for development by
`tools/generate-synthetic-river.mjs` and `tools/generate-lake.mjs` (deliberately standalone scripts that
share no code with `src/`).
Treat v0 as a placeholder: check the upstream repository before relying on it, and support a real
format by adding an adapter next to `format/v0.ts` rather than changing the game.
