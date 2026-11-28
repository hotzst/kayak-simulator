import { describe, expect, it } from 'vitest';
import { Tutorial } from '../src/game/Tutorial';
import { DEFAULT_BINDINGS, KeyBindings, keyLabel, noteKey } from '../src/input/bindings';
import { actionFrame, NO_INPUT, type Action } from '../src/sim/actions';
import { SIM_DT, Simulation } from '../src/sim/Simulation';
import { uniformRiver } from './helpers';

/** Presses `action` for `hold` seconds and lets `total` seconds pass altogether. */
function stroke(sim: Simulation, tutorial: Tutorial, action: Action, hold: number, total: number): void {
  for (let i = 0, n = Math.round(total / SIM_DT); i < n; i++) {
    sim.step(i * SIM_DT < hold ? actionFrame([action], i === 0 ? [action] : []) : NO_INPUT);
    tutorial.update(sim.paddle);
  }
}
const tap = (sim: Simulation, t: Tutorial, a: Action, total = 0.9) => stroke(sim, t, a, 0.04, total);
const sweep = (sim: Simulation, t: Tutorial, a: Action) => stroke(sim, t, a, 0.6, 0.9);

function setup() {
  const sim = new Simulation(uniformRiver({ size: 400 }));
  sim.practice = true;
  return { sim, tutorial: new Tutorial(sim.paddle) };
}

describe('stroke introduction', () => {
  it('walks through every lesson when the strokes are paddled as asked', () => {
    const { sim, tutorial: t } = setup();
    const titles: string[] = [];
    const at = () => {
      const v = t.view!;
      if (titles.at(-1) !== v.title) titles.push(v.title);
      return v;
    };

    expect(at().number).toBe(1);
    tap(sim, t, 'right_stroke');
    expect(at().progress).toBe(1);
    tap(sim, t, 'right_stroke');

    expect(at().title).toMatch(/left/);
    tap(sim, t, 'left_stroke');
    tap(sim, t, 'left_stroke');

    expect(at().title).toMatch(/straight/i);
    for (let i = 0; i < 6; i++) tap(sim, t, i % 2 ? 'right_stroke' : 'left_stroke');

    expect(at().title).toMatch(/Sweep.*right/);
    sweep(sim, t, 'right_stroke');
    sweep(sim, t, 'right_stroke');
    expect(at().title).toMatch(/Sweep.*left/);
    sweep(sim, t, 'left_stroke');
    sweep(sim, t, 'left_stroke');

    expect(at().title).toMatch(/Sprint/);
    for (let i = 0; i < 8 && t.view?.title === 'Sprinting'; i++) tap(sim, t, i % 2 ? 'right_stroke' : 'left_stroke', 0.45);

    expect(at().title).toMatch(/Reverse/);
    expect(at().controls).toEqual(['left_reverse', 'right_reverse']);
    tap(sim, t, 'left_reverse');
    tap(sim, t, 'right_reverse');

    expect(t.done).toBe(true);
    expect(t.view).toBeNull();
    expect(titles).toHaveLength(7);
    // Nothing of this started the clock.
    expect(sim.status).toBe('ready');
    expect(sim.time).toBe(0);
  });

  it('explains what was wrong instead of counting a stroke of the wrong kind', () => {
    const { sim, tutorial: t } = setup();
    sweep(sim, t, 'right_stroke'); // lesson 1 wants a tap
    expect(t.view!.progress).toBe(0);
    expect(t.view!.hint).toMatch(/held too long/);
    tap(sim, t, 'left_stroke'); // wrong side: ignored
    expect(t.view!.progress).toBe(0);
    tap(sim, t, 'right_stroke');
    expect(t.view!.progress).toBe(1);
    expect(t.view!.hint).toBe('');
  });

  it('restarts the alternating exercise when a side is repeated', () => {
    const { sim, tutorial: t } = setup();
    for (const a of ['right_stroke', 'right_stroke', 'left_stroke', 'left_stroke'] as const) tap(sim, t, a);
    expect(t.view!.title).toMatch(/straight/i);
    tap(sim, t, 'left_stroke');
    tap(sim, t, 'right_stroke');
    tap(sim, t, 'left_stroke');
    expect(t.view!.progress).toBe(3);
    tap(sim, t, 'left_stroke');
    expect(t.view!.progress).toBe(1);
    expect(t.view!.hint).toMatch(/alternating/);
  });

  it('wants a reverse stroke on each side, whatever is paddled in between', () => {
    const { sim, tutorial: t } = setup();
    for (let i = 0; i < 40 && t.view!.number < 7; i++) {
      // Whatever gets through the first six lessons quickly.
      const n = t.view!.number;
      if (n === 4 || n === 5) sweep(sim, t, n === 4 ? 'right_stroke' : 'left_stroke');
      else tap(sim, t, n === 1 ? 'right_stroke' : n === 2 ? 'left_stroke' : i % 2 ? 'right_stroke' : 'left_stroke', n === 6 ? 0.45 : 0.9);
    }
    expect(t.view!.title).toMatch(/Reverse/);
    tap(sim, t, 'left_reverse');
    expect(t.view!.progress).toBe(1);
    tap(sim, t, 'left_stroke'); // a forward stroke in between changes nothing
    tap(sim, t, 'left_reverse');
    expect(t.view!.progress).toBe(1);
    expect(t.view!.hint).toMatch(/other side/);
    tap(sim, t, 'right_reverse');
    expect(t.done).toBe(true);
  });

  it('can be skipped, and survives the kayak being reset', () => {
    const { sim, tutorial: t } = setup();
    tap(sim, t, 'right_stroke');
    sim.reset();
    t.update(sim.paddle);
    tap(sim, t, 'right_stroke');
    expect(t.view!.number).toBe(2);
    t.skip();
    expect(t.done).toBe(true);
  });
});

describe('practice mode', () => {
  it('lets the kayak be paddled without starting the run', () => {
    const sim = new Simulation(uniformRiver({}));
    sim.practice = true;
    for (let i = 0; i < 300; i++) sim.step(actionFrame(['left_stroke', 'right_stroke']));
    expect(sim.kayak.x).toBeGreaterThan(0.5);
    expect(sim.status).toBe('ready');
    sim.practice = false;
    sim.reset();
    sim.step(actionFrame(['left_stroke'], ['left_stroke']));
    expect(sim.status).toBe('running');
  });
});

describe('key bindings', () => {
  const fakeStore = () => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
  };

  it('start from the defaults', () => {
    const b = new KeyBindings();
    expect(b.controlFor('KeyA')).toBe('left_stroke');
    expect(b.controlFor('ArrowRight')).toBe('right_stroke');
    expect(b.controlFor('KeyR')).toBe('reset');
    expect(b.controlFor('KeyX')).toBeUndefined();
    expect(b.isDefault).toBe(true);
  });

  it('rebinding moves a key: it never does two things', () => {
    const b = new KeyBindings();
    let changes = 0;
    b.onChange(() => changes++);
    b.set('left_stroke', 0, 'KeyJ');
    expect(b.get('left_stroke')).toEqual(['KeyJ', 'ArrowLeft']);
    expect(b.controlFor('KeyA')).toBeUndefined();
    // Take a key that reset was using.
    b.set('right_stroke', 0, 'KeyR');
    expect(b.controlFor('KeyR')).toBe('right_stroke');
    expect(b.get('reset')).toEqual([]);
    expect(b.label('reset')).toBe('unbound');
    // Filling an empty second slot, and clearing one.
    b.set('reset', 1, 'KeyT');
    expect(b.get('reset')).toEqual(['KeyT']);
    b.clear('left_stroke', 0);
    expect(b.get('left_stroke')).toEqual(['ArrowLeft']);
    expect(changes).toBe(4);
  });

  it('are remembered, and forgotten again when reset to the defaults', () => {
    const store = fakeStore();
    const b = new KeyBindings(store);
    b.set('left_stroke', 0, 'KeyJ');
    b.set('right_stroke', 0, 'KeyL');

    const again = new KeyBindings(store);
    expect(again.get('left_stroke')).toEqual(['KeyJ', 'ArrowLeft']);
    expect(again.controlFor('KeyL')).toBe('right_stroke');
    expect(again.get('pause')).toEqual(DEFAULT_BINDINGS.pause);

    again.resetToDefaults();
    expect(store.data.size).toBe(0);
    expect(new KeyBindings(store).isDefault).toBe(true);
  });

  it('ignore saved data that is broken, and storage that throws', () => {
    const store = fakeStore();
    store.data.set('kayak.keys.v1', '{not json');
    expect(new KeyBindings(store).isDefault).toBe(true);
    store.data.set('kayak.keys.v1', JSON.stringify({ left_stroke: 'KeyJ', pause: [1, 'KeyO'] }));
    const b = new KeyBindings(store);
    expect(b.get('left_stroke')).toEqual(DEFAULT_BINDINGS.left_stroke);
    expect(b.get('pause')).toEqual(['KeyO']);

    const blocked = new KeyBindings({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {},
    });
    blocked.set('left_stroke', 0, 'KeyJ');
    expect(blocked.controlFor('KeyJ')).toBe('left_stroke');
  });

  it('refuse Ctrl, Alt and the system key, also when they come from saved data', () => {
    const b = new KeyBindings();
    for (const code of ['ControlLeft', 'AltRight', 'MetaLeft', 'OSRight', '']) {
      expect(b.set('left_stroke', 0, code)).toBe(false);
    }
    expect(b.isDefault).toBe(true);
    expect(b.set('left_stroke', 0, 'ShiftLeft')).toBe(true);

    const store = fakeStore();
    store.data.set('kayak.keys.v1', JSON.stringify({ left_stroke: ['ControlLeft', 'KeyJ'] }));
    expect(new KeyBindings(store).get('left_stroke')).toEqual(['KeyJ']);
  });

  it('name keys by what they print on the keyboard in use', () => {
    expect(keyLabel('ArrowLeft')).toBe('←');
    expect(keyLabel('KeyQ')).toBe('Q');
    expect(keyLabel('Digit4')).toBe('4');
    // On a Swiss or German keyboard the key in the US "Z" position prints Y.
    noteKey('KeyZ', 'y');
    expect(keyLabel('KeyZ')).toBe('Y');
    noteKey('KeyZ', 'z');
  });
});
