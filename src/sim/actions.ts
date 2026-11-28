// The vocabulary between input devices and the physics. Input sources
// (keyboard, gamepad, touch, a test script, a replay...) produce actions; the
// simulation consumes them and never sees a key or pointer event.

export const ACTIONS = [
  'left_stroke',
  'right_stroke',
  'left_reverse',
  'right_reverse',
  'brace', // reserved: accepted by the simulation, no effect yet
  'roll', // reserved: accepted by the simulation, no effect yet
] as const;

export type Action = (typeof ACTIONS)[number];

/** Input as seen by one fixed simulation step. */
export interface ActionFrame {
  /** Actions currently held down. */
  readonly held: ReadonlySet<Action>;
  /** Actions that went down since the previous step (edge-triggered). */
  readonly pressed: ReadonlySet<Action>;
}

const EMPTY: ReadonlySet<Action> = new Set();
export const NO_INPUT: ActionFrame = { held: EMPTY, pressed: EMPTY };

/** Build a frame by hand, e.g. in tests or for scripted input. */
export function actionFrame(held: Action[] = [], pressed: Action[] = []): ActionFrame {
  return { held: new Set(held), pressed: new Set(pressed) };
}
