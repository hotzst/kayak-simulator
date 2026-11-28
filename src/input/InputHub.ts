import type { Action, ActionFrame } from '../sim/actions';

/** Things the player can ask of the game itself, as opposed to the kayak. */
export const COMMANDS = [
  'reset',
  'pause',
  'step',
  'toggle_debug',
  'toggle_depth',
  'toggle_help',
  'skip_intro',
  'restart_intro',
  'open_settings',
] as const;
export type Command = (typeof COMMANDS)[number];

/**
 * What an input device is given to report into. A device only ever says
 * "this action went down / came up" or "this command was issued".
 */
export interface InputSink {
  press(action: Action): void;
  release(action: Action): void;
  command(command: Command): void;
}

/** A device that has to be polled (e.g. gamepads have no events). */
export interface PolledSource {
  poll(): void;
}

/**
 * Collects actions from any number of devices and hands them to the
 * simulation one fixed step at a time. Several devices may hold the same
 * action; it stays held until all of them have let go.
 */
export class InputHub {
  private readonly holds = new Map<Action, Set<string>>();
  private readonly held = new Set<Action>();
  private pressed = new Set<Action>();
  private readonly none: ReadonlySet<Action> = new Set();
  private readonly polled: PolledSource[] = [];
  private readonly listeners: ((c: Command) => void)[] = [];

  /** A sink for one device; `id` only needs to be unique per device. */
  sink(id: string): InputSink {
    return {
      press: (action) => {
        let by = this.holds.get(action);
        if (!by) this.holds.set(action, (by = new Set()));
        if (by.has(id)) return; // key auto-repeat etc.
        by.add(id);
        this.held.add(action);
        this.pressed.add(action);
      },
      release: (action) => {
        const by = this.holds.get(action);
        if (!by?.delete(id)) return;
        if (by.size === 0) this.held.delete(action);
      },
      command: (command) => {
        for (const l of this.listeners) l(command);
      },
    };
  }

  addPolled(source: PolledSource): void {
    this.polled.push(source);
  }

  onCommand(listener: (c: Command) => void): void {
    this.listeners.push(listener);
  }

  /** Call once per rendered frame, before stepping the simulation. */
  poll(): void {
    for (const s of this.polled) s.poll();
  }

  /**
   * Input for the next simulation step. Presses are delivered exactly once,
   * however many steps (zero or several) fit into a rendered frame.
   */
  consume(): ActionFrame {
    const pressed = this.pressed.size ? this.pressed : this.none;
    if (this.pressed.size) this.pressed = new Set();
    return { held: this.held, pressed };
  }

  /** Let go of everything, e.g. when the window loses focus. */
  releaseAll(): void {
    this.holds.clear();
    this.held.clear();
  }
}
