// Input devices. Each one only translates its own events into actions and
// commands on an InputSink. Adding a device means adding a function here and
// one line in main.ts; nothing in the simulation changes.

import type { Action } from '../sim/actions';
import { isAction, noteKey, type KeyBindings } from './bindings';
import type { Command, InputHub, InputSink, PolledSource } from './InputHub';

export interface KeyboardDevice {
  /** Turn key handling off (e.g. while a dialog is capturing keys) and on again. */
  setEnabled(on: boolean): void;
}

export function attachKeyboard(hub: InputHub, bindings: KeyBindings, target: Window = window): KeyboardDevice {
  const sink = hub.sink('keyboard');
  // Which action each held key pressed, so a key still releases the right
  // action if the bindings change while it is down.
  const down = new Map<string, Action>();
  let enabled = true;
  const releaseAll = () => {
    for (const action of down.values()) sink.release(action);
    down.clear();
  };

  target.addEventListener('keydown', (e) => {
    noteKey(e.code, e.key);
    if (!enabled || e.ctrlKey || e.metaKey || e.altKey) return;
    const control = bindings.controlFor(e.code);
    if (!control) return;
    e.preventDefault();
    if (isAction(control)) {
      if (!down.has(e.code)) {
        down.set(e.code, control);
        sink.press(control);
      }
    } else if (!e.repeat) {
      sink.command(control);
    }
  });
  target.addEventListener('keyup', (e) => {
    const action = down.get(e.code);
    if (!action) return;
    down.delete(e.code);
    // Another key may still be holding the same action.
    if (![...down.values()].includes(action)) sink.release(action);
  });
  target.addEventListener('blur', releaseAll);

  return {
    setEnabled(on) {
      enabled = on;
      if (!on) releaseAll();
    },
  };
}

// Standard-mapping gamepad: bumpers / triggers are the forward strokes, the
// lower face buttons the reverse strokes.
const PAD_ACTIONS: [number, Action][] = [
  [4, 'left_stroke'],
  [6, 'left_stroke'],
  [5, 'right_stroke'],
  [7, 'right_stroke'],
  [2, 'left_reverse'],
  [14, 'left_reverse'],
  [1, 'right_reverse'],
  [15, 'right_reverse'],
  [0, 'brace'],
  [3, 'roll'],
];
const PAD_COMMANDS: [number, Command][] = [
  [8, 'reset'],
  [9, 'pause'],
];

export function attachGamepad(hub: InputHub): void {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
  const sink = hub.sink('gamepad');
  const down = new Set<Action>();
  const commandsDown = new Set<Command>();
  const source: PolledSource = {
    poll() {
      const pad = navigator.getGamepads().find((p) => p && p.connected && p.mapping === 'standard');
      const now = new Set<Action>();
      const commandsNow = new Set<Command>();
      if (pad) {
        for (const [button, action] of PAD_ACTIONS) if (pad.buttons[button]?.value > 0.4) now.add(action);
        for (const [button, command] of PAD_COMMANDS) if (pad.buttons[button]?.pressed) commandsNow.add(command);
      }
      for (const a of now) if (!down.has(a)) sink.press(a);
      for (const a of down) if (!now.has(a)) sink.release(a);
      for (const c of commandsNow) if (!commandsDown.has(c)) sink.command(c);
      down.clear();
      for (const a of now) down.add(a);
      commandsDown.clear();
      for (const c of commandsNow) commandsDown.add(c);
    },
  };
  hub.addPolled(source);
}

/**
 * On-screen buttons for touch (and mouse). Any element with a
 * `data-action="<action>"` or `data-command="<command>"` attribute inside
 * `root` becomes a control.
 */
export function attachOnScreenControls(hub: InputHub, root: HTMLElement): void {
  const sink: InputSink = hub.sink('touch');
  for (const el of root.querySelectorAll<HTMLElement>('[data-action]')) {
    const action = el.dataset.action as Action;
    const pointers = new Set<number>();
    const up = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size === 0) {
        sink.release(action);
        el.classList.remove('down');
      }
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      pointers.add(e.pointerId);
      sink.press(action);
      el.classList.add('down');
    });
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-command]')) {
    el.addEventListener('click', () => {
      sink.command(el.dataset.command as Command);
      el.blur();
    });
  }
}
