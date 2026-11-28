// Input devices. Each one only translates its own events into actions and
// commands on an InputSink. Adding a device means adding a function here and
// one line in main.ts; nothing in the simulation changes.

import type { Action } from '../sim/actions';
import type { Command, InputHub, InputSink, PolledSource } from './InputHub';

const KEY_ACTIONS: Record<string, Action> = {
  KeyA: 'left_stroke',
  ArrowLeft: 'left_stroke',
  KeyD: 'right_stroke',
  ArrowRight: 'right_stroke',
  KeyZ: 'left_reverse',
  KeyQ: 'left_reverse',
  KeyC: 'right_reverse',
  KeyE: 'right_reverse',
  KeyS: 'brace',
  Space: 'roll',
};

const KEY_COMMANDS: Record<string, Command> = {
  KeyR: 'reset',
  KeyP: 'pause',
  Escape: 'pause',
  Period: 'step',
  KeyG: 'toggle_debug',
  F1: 'toggle_debug',
  KeyH: 'toggle_depth',
  Slash: 'toggle_help',
};

export function attachKeyboard(hub: InputHub, target: Window = window): void {
  const sink = hub.sink('keyboard');
  target.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const action = KEY_ACTIONS[e.code];
    const command = KEY_COMMANDS[e.code];
    if (action) sink.press(action);
    else if (command && !e.repeat) sink.command(command);
    else return;
    e.preventDefault();
  });
  target.addEventListener('keyup', (e) => {
    const action = KEY_ACTIONS[e.code];
    if (action) sink.release(action);
  });
  target.addEventListener('blur', () => hub.releaseAll());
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
