// Which keyboard key does what. Keys are identified by `KeyboardEvent.code`
// (the physical key), so bindings survive a change of keyboard layout; the
// label shown to the player is looked up for the layout actually in use.

import { ACTIONS, type Action } from '../sim/actions';
import type { Command } from './InputHub';

/** Anything a key can be bound to. */
export type Control = Action | Command;

/**
 * Ctrl, Alt and the system (Windows / Command) key cannot be bound: on their
 * own they open menus, and held down they turn other keys into browser
 * shortcuts, which the game must leave alone.
 */
export const isBindable = (code: string): boolean => code !== '' && !/^(Control|Alt|Meta|OS)/.test(code);

/** Up to this many keys per control. */
export const SLOTS = 2;

export const DEFAULT_BINDINGS: Readonly<Record<Control, readonly string[]>> = {
  left_stroke: ['KeyA', 'ArrowLeft'],
  right_stroke: ['KeyD', 'ArrowRight'],
  left_reverse: ['KeyZ', 'KeyQ'],
  right_reverse: ['KeyC', 'KeyE'],
  brace: ['KeyS'],
  roll: ['Space'],
  reset: ['KeyR'],
  pause: ['KeyP', 'Escape'],
  step: ['Period'],
  toggle_debug: ['KeyG', 'F1'],
  toggle_depth: ['KeyH'],
  toggle_help: ['Slash'],
  skip_intro: ['Enter'],
  restart_intro: [],
  open_settings: ['KeyK'],
};

const CONTROLS = Object.keys(DEFAULT_BINDINGS) as Control[];
const ACTION_SET: ReadonlySet<string> = new Set(ACTIONS);
export const isAction = (control: Control): control is Action => ACTION_SET.has(control);

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const STORAGE_KEY = 'kayak.keys.v1';

/** The player's key bindings, kept in browser storage when there is one. */
export class KeyBindings {
  private readonly keys = new Map<Control, string[]>();
  private readonly listeners: (() => void)[] = [];

  /** @param store omit for bindings that are not persisted */
  constructor(private readonly store: Store | null = null) {
    this.assign(DEFAULT_BINDINGS);
    try {
      const saved = JSON.parse(store?.getItem(STORAGE_KEY) ?? 'null') as Record<string, unknown> | null;
      if (saved && typeof saved === 'object') {
        // Only the controls that were saved; ones added since keep their default.
        for (const control of CONTROLS) {
          const codes = saved[control];
          if (Array.isArray(codes)) {
            this.keys.set(control, codes.filter((c) => typeof c === 'string' && isBindable(c)).slice(0, SLOTS));
          }
        }
      }
    } catch {
      // Unreadable or blocked storage: carry on with the defaults.
    }
  }

  /** The keys bound to `control`, in slot order. */
  get(control: Control): readonly string[] {
    return this.keys.get(control) ?? [];
  }

  controlFor(code: string): Control | undefined {
    for (const [control, codes] of this.keys) if (codes.includes(code)) return control;
    return undefined;
  }

  /**
   * Binds `code` to slot `slot` of `control`. A key does one thing only: it
   * is taken away from whatever it was bound to before. Returns false, and
   * changes nothing, for a key that cannot be bound.
   */
  set(control: Control, slot: number, code: string): boolean {
    if (!isBindable(code)) return false;
    for (const [other, codes] of this.keys) {
      if (codes.includes(code))
        this.keys.set(
          other,
          codes.filter((c) => c !== code),
        );
    }
    const codes = [...this.get(control)];
    codes[Math.min(slot, codes.length)] = code;
    this.keys.set(control, codes.slice(0, SLOTS));
    this.changed();
    return true;
  }

  clear(control: Control, slot: number): void {
    const codes = [...this.get(control)];
    if (slot >= codes.length) return;
    codes.splice(slot, 1);
    this.keys.set(control, codes);
    this.changed();
  }

  resetToDefaults(): void {
    this.assign(DEFAULT_BINDINGS);
    this.changed();
  }

  get isDefault(): boolean {
    return CONTROLS.every((c) => this.get(c).join() === DEFAULT_BINDINGS[c].join());
  }

  /** Name of the first key bound to `control`, for on-screen hints. */
  label(control: Control): string {
    const code = this.get(control)[0];
    return code ? keyLabel(code) : 'unbound';
  }

  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  private assign(from: Readonly<Record<Control, readonly string[]>>): void {
    for (const control of CONTROLS) this.keys.set(control, [...from[control]]);
  }

  private changed(): void {
    try {
      if (this.isDefault) this.store?.removeItem(STORAGE_KEY);
      else this.store?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.keys)));
    } catch {
      // Storage full or blocked: the bindings still apply for this session.
    }
    for (const l of this.listeners) l();
  }
}

// ---------------------------------------------------------------- key names

const NAMED: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: 'Space',
  Enter: 'Enter',
  Escape: 'Esc',
  Backspace: 'Backspace',
  Tab: 'Tab',
  ShiftLeft: 'Left Shift',
  ShiftRight: 'Right Shift',
  ControlLeft: 'Left Ctrl',
  ControlRight: 'Right Ctrl',
  AltLeft: 'Left Alt',
  AltRight: 'Right Alt',
  Period: '.',
  Comma: ',',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};

// What the keys print on THIS keyboard, e.g. code "KeyZ" is the key labelled
// "Y" on a Swiss or German layout. Learned from the browser where it can tell
// us, and from the keys the player actually presses.
const printed = new Map<string, string>();

/** Remember what a key prints. Call with the `code` and `key` of key events. */
export function noteKey(code: string, key: string): void {
  if (key.length === 1 && key !== ' ') printed.set(code, key.toUpperCase());
}

/** Ask the browser for the keyboard layout (Chromium only; harmless elsewhere). */
export async function learnKeyboardLayout(): Promise<void> {
  try {
    const keyboard = (navigator as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
    const map = await keyboard?.getLayoutMap?.();
    map?.forEach((key, code) => noteKey(code, key));
  } catch {
    // Not available or not permitted: fall back to the US names.
  }
}

/** Human-readable name of a physical key. */
export function keyLabel(code: string): string {
  const known = printed.get(code);
  if (known) return known;
  if (code in NAMED) return NAMED[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}
