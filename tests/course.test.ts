import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCourse, type Course, type CourseJson } from '../src/river/course';
import { loadRiver } from '../src/river/loadRiver';
import { RiverAssetError } from '../src/river/reader';
import { actionFrame, NO_INPUT, type Action } from '../src/sim/actions';
import { GATE_PENALTY, SIM_DT, Simulation } from '../src/sim/Simulation';
import { fsReader, run, TAP_STEPS, uniformRiver } from './helpers';

const PUBLIC = join(__dirname, '../public');

/** Three gates in a row along +x, 6 m wide, then a finish line at x = 50. */
const straight: CourseJson = {
  start: { position: [0, 0], heading_deg: 0 },
  gates: [10, 20, 30].map((x) => ({ center: [x, 0] as [number, number], heading_deg: 0, width: 6 })),
  finish: { a: [50, 20], b: [50, -20] },
};

/** Puts the kayak at (x, y) and lets it coast along `heading` for `metres`. */
function glide(sim: Simulation, x: number, y: number, headingDeg: number, metres: number): void {
  const h = (headingDeg * Math.PI) / 180;
  Object.assign(sim.kayak, { x, y, heading: h, vx: 0, vy: 0, omega: 0 });
  sim.status = 'running';
  const steps = 60;
  for (let i = 0; i < steps; i++) {
    // Hold the speed so drag does not stop it short.
    sim.kayak.vx = (Math.cos(h) * metres) / (steps * SIM_DT);
    sim.kayak.vy = (Math.sin(h) * metres) / (steps * SIM_DT);
    sim.step(NO_INPUT);
  }
}

describe('course parsing', () => {
  it('puts the left buoy on the left of the direction of travel', () => {
    const c = parseCourse({
      start: { position: [1, 2], heading_deg: 90 },
      gates: [
        { center: [0, 0], heading_deg: 0, width: 6 }, // travelling east: left is north
        { center: [0, 0], heading_deg: 90, width: 4 }, // travelling north: left is west
        { left: [5, 6], right: [7, 8] },
      ],
      finish: { a: [0, 1], b: [2, 3] },
    });
    expect(c.start.heading).toBeCloseTo(Math.PI / 2);
    expect(c.gates[0].left.y).toBeCloseTo(3);
    expect(c.gates[0].right.y).toBeCloseTo(-3);
    expect(c.gates[1].left.x).toBeCloseTo(-2);
    expect(c.gates[2]).toEqual({ left: { x: 5, y: 6 }, right: { x: 7, y: 8 } });
  });

  it('reports what is wrong with a bad course', () => {
    expect(() => parseCourse({ ...straight, gates: {} as never })).toThrow(RiverAssetError);
    expect(() => parseCourse({ ...straight, gates: [null] as never })).toThrow(/gate 1 must be an object/);
    expect(() => parseCourse({ ...straight, gates: [{ center: [0, 0], heading_deg: 0, width: 0 }] })).toThrow(/gate 1 width/);
    expect(() => parseCourse({ ...straight, finish: { a: [0, 0] } as never })).toThrow(/finish\.b/);
  });
});

describe('gates', () => {
  const newSim = () => new Simulation(uniformRiver({}), parseCourse(straight));

  it('count when passed in order between the buoys', () => {
    const sim = newSim();
    glide(sim, 8, 1, 0, 4);
    expect(sim.gates).toEqual(['passed', 'pending', 'pending']);
    expect(sim.nextGate).toBe(1);
    glide(sim, 18, -2, 0, 4);
    glide(sim, 28, 2.5, 0, 4);
    expect(sim.gates).toEqual(['passed', 'passed', 'passed']);
    expect(sim.penalty).toBe(0);
  });

  it('do not count from the wrong side or outside the buoys', () => {
    const sim = newSim();
    glide(sim, 12, 0, 180, 4); // against the direction
    glide(sim, 8, 4.5, 0, 4); // past the outside of the left buoy
    expect(sim.gates).toEqual(['pending', 'pending', 'pending']);
    expect(sim.nextGate).toBe(0);
  });

  it('skipping ahead gives up the gates in between, at a penalty each', () => {
    const sim = newSim();
    glide(sim, 28, 0, 0, 4); // straight to gate 3
    expect(sim.gates).toEqual(['missed', 'missed', 'passed']);
    expect(sim.penalty).toBe(2 * GATE_PENALTY);
    // Going back for a missed gate does not undo it.
    glide(sim, 8, 0, 0, 4);
    expect(sim.gates).toEqual(['missed', 'missed', 'passed']);
  });

  it('gates still open at the finish are missed, and the result includes the penalties', () => {
    const sim = newSim();
    glide(sim, 8, 0, 0, 4);
    glide(sim, 48, 10, 0, 4);
    expect(sim.status).toBe('finished');
    expect(sim.gates).toEqual(['passed', 'missed', 'missed']);
    expect(sim.totalTime).toBeCloseTo(sim.time + 2 * GATE_PENALTY, 6);

    sim.reset();
    expect(sim.gates).toEqual(['pending', 'pending', 'pending']);
    expect(sim.nextGate).toBe(0);
    expect(sim.totalTime).toBe(0);
  });
});

describe('practice lake level', () => {
  const levels = JSON.parse(readFileSync(join(PUBLIC, 'levels/levels.json'), 'utf8')).levels as {
    id: string;
    river: string;
    course?: CourseJson;
  }[];
  const lake = levels.find((l) => l.id === 'lake')!;
  const load = async () => {
    const river = await loadRiver(fsReader(join(PUBLIC, 'levels', lake.river, '..')));
    return { river, course: parseCourse(lake.course!) };
  };

  it('every level points at an asset that loads and has a course', async () => {
    for (const level of levels) {
      const river = await loadRiver(fsReader(join(PUBLIC, 'levels', level.river, '..')));
      expect(level.course ? parseCourse(level.course) : river.course, level.id).toBeTruthy();
    }
  });

  it('is still water with the whole course afloat and clear of the rocks', async () => {
    const { river, course } = await load();
    expect(river.course).toBeNull(); // the course comes from the level, not the asset
    const points = [course.start, course.finish.a, course.finish.b, ...course.gates.flatMap((g) => [g.left, g.right])];
    for (const p of points) {
      expect(river.depth(p.x, p.y)).toBeGreaterThan(0.8);
      expect(river.flowSpeed(p.x, p.y)).toBe(0);
      for (const o of river.obstacles) {
        expect(Math.hypot(p.x - o.bounds.x, p.y - o.bounds.y)).toBeGreaterThan(o.bounds.radius + 4);
      }
    }
    // Nothing moves a kayak that is not paddled.
    const sim = new Simulation(river, course);
    run(sim, 20);
    expect(Math.hypot(sim.kayak.x - course.start.x, sim.kayak.y - course.start.y)).toBeLessThan(0.01);
  });

  /** Aims the bow at the next gate (then the finish): sweeps to turn, taps to drive. */
  function autopilot(sim: Simulation, course: Course, step: number): Action[] {
    const k = sim.kayak;
    const gate = course.gates[sim.nextGate];
    const tx = gate ? (gate.left.x + gate.right.x) / 2 : (course.finish.a.x + course.finish.b.x) / 2;
    const ty = gate ? (gate.left.y + gate.right.y) / 2 : (course.finish.a.y + course.finish.b.y) / 2;
    let err = Math.atan2(ty - k.y, tx - k.x) - k.heading;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    const lead = err - k.omega * 0.6;
    if (lead > 0.2) return ['right_stroke'];
    if (lead < -0.2) return ['left_stroke'];
    const period = Math.ceil((sim.params.strokeDuration + sim.params.strokeRecovery) / SIM_DT) + 1;
    if (step % period >= TAP_STEPS) return [];
    return [Math.floor(step / period) % 2 ? 'left_stroke' : 'right_stroke'];
  }

  it('skipping the gates is slower than taking them', async () => {
    const { course } = await load();
    // Straight from the start to the finish line at an optimistic sprint...
    const shortcut = Math.hypot(course.start.x + 58, course.start.y - 18) / 2;
    // ...against a clean run by a paddler well ahead of the test autopilot.
    const cleanRun = 120;
    expect(shortcut + course.gates.length * GATE_PENALTY).toBeGreaterThan(cleanRun * 1.5);
  });

  it('can be paddled clean through every gate', async () => {
    const { river, course } = await load();
    const sim = new Simulation(river, course);
    let before: Action[] = [];
    for (let i = 0; i < 600 / SIM_DT && sim.status !== 'finished'; i++) {
      const held = autopilot(sim, course, i);
      sim.step(
        actionFrame(
          held,
          held.filter((a) => !before.includes(a)),
        ),
      );
      before = held;
    }
    expect(sim.status).toBe('finished');
    expect(sim.gates.every((g) => g === 'passed')).toBe(true);
    expect(sim.contacts.length).toBe(0);
    console.log(`lake autopilot: ${sim.gates.length} gates clean in ${sim.time.toFixed(1)} s`);
  });
});
