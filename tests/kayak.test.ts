import { describe, expect, it } from 'vitest';
import { loadRiver } from '../src/river/loadRiver';
import { actionFrame, type Action } from '../src/sim/actions';
import { circleVsShape } from '../src/sim/collision';
import { SIM_DT, Simulation } from '../src/sim/Simulation';
import { fsReader, run, runTaps, SYNTHETIC_DIR, TAP_STEPS, uniformRiver } from './helpers';

const speed = (sim: Simulation) => Math.hypot(sim.kayak.vx, sim.kayak.vy);

describe('paddle strokes', () => {
  it('a tapped left stroke drives the kayak forward and turns it a little right; a right stroke mirrors it', () => {
    const left = new Simulation(uniformRiver({}));
    const right = new Simulation(uniformRiver({}));
    left.step(actionFrame([], ['left_stroke']));
    right.step(actionFrame([], ['right_stroke']));
    run(left, 3);
    run(right, 3);

    expect(left.kayak.x).toBeGreaterThan(0.6);
    expect(left.kayak.heading).toBeLessThan(-0.03);
    expect(left.kayak.heading).toBeGreaterThan(-0.2);
    expect(right.kayak.x).toBeCloseTo(left.kayak.x, 6);
    expect(right.kayak.heading).toBeCloseTo(-left.kayak.heading, 6);
    expect(right.kayak.y).toBeCloseTo(-left.kayak.y, 6);
  });

  it('keeping the key down turns the same stroke into a sweep: much more turn, less drive', () => {
    const one = (holdSeconds: number) => {
      const sim = new Simulation(uniformRiver({}));
      sim.step(actionFrame(['right_stroke'], ['right_stroke']));
      run(sim, holdSeconds, ['right_stroke']);
      run(sim, 4 - holdSeconds);
      return sim;
    };
    const tap = one(0.04);
    const half = one(0.17);
    const sweep = one(0.5);
    expect(sweep.kayak.heading).toBeGreaterThan(tap.kayak.heading * 5);
    expect(sweep.kayak.heading).toBeGreaterThan(0.45);
    // In between is in between: the hold time is a continuous control.
    expect(half.kayak.heading).toBeGreaterThan(tap.kayak.heading * 1.5);
    expect(half.kayak.heading).toBeLessThan(sweep.kayak.heading * 0.8);
    // The tap is the better way to get going.
    expect(tap.kayak.x).toBeGreaterThan(Math.hypot(sweep.kayak.x, sweep.kayak.y) * 1.15);
  });

  it('every stroke lasts the same time however long the key is held', () => {
    const strokeSteps = (holdSteps: number) => {
      const sim = new Simulation(uniformRiver({}));
      let steps = 0;
      for (let i = 0; i < 200; i++) {
        sim.step(i < holdSteps ? actionFrame(['left_stroke'], i === 0 ? ['left_stroke'] : []) : actionFrame());
        if (sim.paddle.stroke) steps++;
      }
      return steps;
    };
    expect(strokeSteps(TAP_STEPS)).toBe(strokeSteps(60));
  });

  it('alternating taps accelerate to a paddling speed and hold a course', () => {
    const sim = new Simulation(uniformRiver({}));
    runTaps(sim, 12, ['left_stroke', 'right_stroke']);
    expect(speed(sim)).toBeGreaterThan(1.2);
    expect(speed(sim)).toBeLessThan(2.2);
    expect(Math.abs(sim.kayak.heading)).toBeLessThan(0.15);
    const heading = sim.kayak.heading;
    runTaps(sim, 6, ['left_stroke', 'right_stroke']);
    expect(Math.abs(sim.kayak.heading - heading)).toBeLessThan(0.08);
  });

  it('tapping faster means quicker, harder strokes and a higher top speed', () => {
    const cruise = new Simulation(uniformRiver({ size: 400 }));
    const sprint = new Simulation(uniformRiver({ size: 400 }));
    const frantic = new Simulation(uniformRiver({ size: 400 }));
    runTaps(cruise, 15, ['left_stroke', 'right_stroke']);
    runTaps(sprint, 15, ['left_stroke', 'right_stroke'], 1.6);
    runTaps(frantic, 15, ['left_stroke', 'right_stroke'], 4);
    expect(sprint.paddle.tempo).toBeGreaterThan(1.5);
    expect(speed(sprint)).toBeGreaterThan(speed(cruise) * 1.25);
    expect(Math.abs(sprint.kayak.heading)).toBeLessThan(0.15);
    // There is a limit to how fast anyone can paddle; mashing buys nothing more.
    expect(frantic.paddle.tempo).toBe(cruise.params.maxTempo);
    expect(speed(frantic)).toBeLessThan(speed(sprint) * 1.05);
    // Slow down again and the strokes relax.
    runTaps(sprint, 3, ['left_stroke', 'right_stroke']);
    expect(sprint.paddle.tempo).toBeLessThan(1.05);
  });

  it('strokes on one side keep turning the kayak', () => {
    const sim = new Simulation(uniformRiver({}));
    run(sim, 4, ['right_stroke']);
    const turned = sim.kayak.omega;
    expect(turned).toBeGreaterThan(0.3);
  });

  it('the kayak glides on after the last stroke', () => {
    const sim = new Simulation(uniformRiver({}));
    run(sim, 8, ['left_stroke', 'right_stroke']);
    const before = speed(sim);
    run(sim, 1.5);
    expect(speed(sim)).toBeGreaterThan(before * 0.45);
    expect(speed(sim)).toBeLessThan(before * 0.95);
    run(sim, 30);
    expect(speed(sim)).toBeLessThan(0.15);
  });

  it('a reverse stroke pushes backwards', () => {
    const sim = new Simulation(uniformRiver({}));
    run(sim, 2, ['left_reverse', 'right_reverse']);
    expect(sim.kayak.x).toBeLessThan(-0.3);
  });

  it('reserved actions are accepted and do nothing yet', () => {
    const sim = new Simulation(uniformRiver({}));
    run(sim, 1, ['brace', 'roll']);
    expect(speed(sim)).toBe(0);
    expect(sim.status).toBe('ready');
  });
});

describe('current', () => {
  it('carries an idle kayak along at the speed of the water', () => {
    const sim = new Simulation(uniformRiver({ vx: 0.6, vy: 2 }));
    run(sim, 30);
    expect(sim.kayak.vx).toBeCloseTo(0.6, 1);
    expect(sim.kayak.vy).toBeCloseTo(2, 1);
  });

  it('adds to paddling downstream and subtracts upstream', () => {
    const down = new Simulation(uniformRiver({ vx: 1 }));
    const up = new Simulation(uniformRiver({ vx: -1 }));
    const still = new Simulation(uniformRiver({}));
    for (const sim of [down, up, still]) runTaps(sim, 12, ['left_stroke', 'right_stroke']);
    expect(down.kayak.vx).toBeGreaterThan(still.kayak.vx + 0.7);
    expect(up.kayak.vx).toBeLessThan(still.kayak.vx - 0.7);
    expect(up.kayak.vx).toBeGreaterThan(0); // still makes headway against 1 m/s
  });

  it('turns a kayak that straddles a velocity gradient', () => {
    // Current along +y that grows with x: the bow sits in faster water than the stern.
    const river = uniformRiver({});
    const sim = new Simulation(river);
    const raw = (river as any).data;
    for (let j = 0; j < raw.grid.height; j++) {
      for (let i = 0; i < raw.grid.width; i++) raw.velY[j * raw.grid.width + i] = 1 + 0.5 * (i - 100);
    }
    run(sim, 0.5);
    expect(sim.kayak.omega).toBeGreaterThan(0.2);
  });
});

describe('shallow water', () => {
  it('slows the kayak down and grounds it without trapping it', () => {
    const deep = new Simulation(uniformRiver({ depth: 2 }));
    const shallow = new Simulation(uniformRiver({ depth: 0.2 }));
    const aground = new Simulation(uniformRiver({ depth: 0.04 }));
    for (const sim of [deep, shallow, aground]) run(sim, 8, ['left_stroke', 'right_stroke']);
    expect(speed(shallow)).toBeLessThan(speed(deep) * 0.85);
    expect(aground.telemetry.grounded).toBe(true);
    expect(speed(aground)).toBeLessThan(speed(deep) * 0.35);
    expect(aground.kayak.x).toBeGreaterThan(0.5); // can still be scraped across
  });
});

describe('obstacle collisions', () => {
  const shapes = [
    { type: 'circle' as const, x: 12, y: 0.4, radius: 2 },
    {
      type: 'polygon' as const,
      points: [
        { x: 10, y: -3 },
        { x: 14, y: -3 },
        { x: 14, y: 3.5 },
        { x: 10, y: 3.5 },
      ],
    },
  ];

  for (const [shape, held] of [
    [shapes[0], ['left_stroke', 'right_stroke']],
    [shapes[1], ['right_stroke']], // head-on into a flat wall is a real pin; turn off it
  ] as const) {
    it(`a ${shape.type} stops the hull, never lets it in, and lets it slide off`, () => {
      const sim = new Simulation(uniformRiver({ vx: 3, obstacles: [shape] }));
      const out = { depth: 0, nx: 0, ny: 0 };
      let hits = 0;
      for (let i = 0; i < 40 / SIM_DT; i++) {
        sim.step(actionFrame([...held]));
        if (sim.contacts.length) hits++;
        const c = Math.cos(sim.kayak.heading);
        const s = Math.sin(sim.kayak.heading);
        for (const h of sim.params.hull) {
          const overlapping = circleVsShape(sim.kayak.x + c * h.x, sim.kayak.y + s * h.x, h.radius, shape, out);
          if (overlapping) expect(out.depth).toBeLessThan(0.02);
        }
      }
      expect(hits).toBeGreaterThan(0);
      // Pushed onto it by a 3 m/s current, the boat still works its way around.
      expect(Math.hypot(sim.kayak.x - 12, sim.kayak.y)).toBeGreaterThan(8);
    });
  }
});

describe('synthetic river run', () => {
  /**
   * Paddles downstream by pointing the bow where the water goes: sweeps (key
   * held) to correct the heading, alternating taps to drive ahead.
   */
  function autopilot(sim: Simulation, step: number): Action[] {
    const k = sim.kayak;
    let err = sim.river.flowDirection(k.x, k.y) - k.heading;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    const lead = err - k.omega * 0.6;
    if (lead > 0.2) return ['right_stroke'];
    if (lead < -0.2) return ['left_stroke'];
    const period = Math.ceil((sim.params.strokeDuration + sim.params.strokeRecovery) / SIM_DT) + 1;
    if (step % period >= TAP_STEPS) return [];
    return [Math.floor(step / period) % 2 ? 'left_stroke' : 'right_stroke'];
  }

  it('an idle kayak drifts with the river and stays well-behaved', async () => {
    const sim = new Simulation(await loadRiver(fsReader(SYNTHETIC_DIR)));
    const x0 = sim.kayak.x;
    run(sim, 180);
    const k = sim.kayak;
    expect(Number.isFinite(k.x + k.y + k.heading + k.vx + k.vy + k.omega)).toBe(true);
    expect(k.x).toBeGreaterThan(x0 + 100);
    expect(Math.hypot(k.vx, k.vy)).toBeLessThan(8);
    // The current carried it off the start, so the clock is running: drifting
    // down to the finish before the first stroke does not buy a short time.
    expect(sim.status).toBe('running');
    expect(sim.time).toBeGreaterThan(170);
  });

  it('starts the clock with the first stroke or on leaving the start, whichever is first', async () => {
    const river = await loadRiver(fsReader(SYNTHETIC_DIR));
    const drift = new Simulation(river);
    run(drift, 0.5);
    expect(drift.status).toBe('ready');
    while (drift.status === 'ready') drift.step(actionFrame());
    const s = drift.course.start;
    expect(Math.hypot(drift.kayak.x - s.x, drift.kayak.y - s.y)).toBeCloseTo(3, 1);

    const paddled = new Simulation(river);
    paddled.step(actionFrame(['left_stroke'], ['left_stroke']));
    expect(paddled.status).toBe('running');

    // On still water nothing starts it but a stroke.
    const still = new Simulation(uniformRiver({}));
    run(still, 60);
    expect(still.status).toBe('ready');
  });

  it('can be paddled from start to finish', async () => {
    const sim = new Simulation(await loadRiver(fsReader(SYNTHETIC_DIR)));
    let maxSpeed = 0;
    let before: Action[] = [];
    for (let i = 0; i < 600 / SIM_DT && sim.status !== 'finished'; i++) {
      const held = autopilot(sim, i);
      sim.step(
        actionFrame(
          held,
          held.filter((a) => !before.includes(a)),
        ),
      );
      before = held;
      maxSpeed = Math.max(maxSpeed, Math.hypot(sim.kayak.vx, sim.kayak.vy));
    }
    expect(sim.status).toBe('finished');
    expect(sim.time).toBeGreaterThan(60);
    expect(sim.time).toBeLessThan(400);
    expect(maxSpeed).toBeLessThan(10);
    console.log(`autopilot finished in ${sim.time.toFixed(1)} s, top speed ${maxSpeed.toFixed(1)} m/s`);
  });
});
