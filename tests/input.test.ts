import { describe, expect, it } from 'vitest';
import { formatTime } from '../src/game/Hud';
import { InputHub } from '../src/input/InputHub';

describe('input hub', () => {
  it('delivers a press exactly once and keeps reporting the hold', () => {
    const hub = new InputHub();
    const keys = hub.sink('keys');
    keys.press('left_stroke');
    const first = hub.consume();
    expect([...first.pressed]).toEqual(['left_stroke']);
    expect(first.held.has('left_stroke')).toBe(true);
    const second = hub.consume();
    expect(second.pressed.size).toBe(0);
    expect(second.held.has('left_stroke')).toBe(true);
    keys.release('left_stroke');
    expect(hub.consume().held.size).toBe(0);
  });

  it('keeps an action held until every device has let go', () => {
    const hub = new InputHub();
    const keys = hub.sink('keys');
    const pad = hub.sink('pad');
    keys.press('right_stroke');
    pad.press('right_stroke');
    keys.release('right_stroke');
    expect(hub.consume().held.has('right_stroke')).toBe(true);
    pad.release('right_stroke');
    expect(hub.consume().held.has('right_stroke')).toBe(false);
  });

  it('can forget presses made while nothing was listening', () => {
    const hub = new InputHub();
    const keys = hub.sink('keys');
    keys.press('left_stroke');
    keys.release('left_stroke');
    hub.dropPresses();
    const frame = hub.consume();
    expect(frame.pressed.size).toBe(0);
    expect(frame.held.size).toBe(0);
  });

  it('after a discard, a key that is still down counts again only once it has been re-pressed', () => {
    const hub = new InputHub();
    const keys = hub.sink('keys');
    keys.press('left_stroke');
    hub.discard();
    let frame = hub.consume();
    expect(frame.pressed.size).toBe(0);
    expect(frame.held.size).toBe(0); // still physically down, but ignored

    keys.press('right_stroke'); // other keys are unaffected
    frame = hub.consume();
    expect([...frame.held]).toEqual(['right_stroke']);

    keys.release('left_stroke');
    keys.press('left_stroke');
    frame = hub.consume();
    expect(frame.pressed.has('left_stroke')).toBe(true);
    expect(frame.held.has('left_stroke')).toBe(true);
  });
});

describe('time display', () => {
  it('rounds before splitting into minutes and seconds', () => {
    expect(formatTime(0)).toBe('0:00.00');
    expect(formatTime(9.994)).toBe('0:09.99');
    expect(formatTime(59.994)).toBe('0:59.99');
    expect(formatTime(59.996)).toBe('1:00.00');
    expect(formatTime(119.999)).toBe('2:00.00');
    expect(formatTime(83.456)).toBe('1:23.46');
  });
});
