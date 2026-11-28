import { isBindable, keyLabel, noteKey, SLOTS, type Control, type KeyBindings } from '../input/bindings';

const SECTIONS: { title: string; rows: [Control, string][] }[] = [
  {
    title: 'Paddling',
    rows: [
      ['left_stroke', 'Left stroke'],
      ['right_stroke', 'Right stroke'],
      ['left_reverse', 'Left reverse stroke'],
      ['right_reverse', 'Right reverse stroke'],
    ],
  },
  {
    title: 'Game',
    rows: [
      ['reset', 'Reset to the start'],
      ['pause', 'Pause'],
      ['step', 'Single step while paused'],
      ['skip_intro', 'Skip the introduction'],
      ['open_settings', 'Open this dialog'],
      ['toggle_help', 'Show / hide the key hints'],
      ['toggle_debug', 'Physics overlay'],
      ['toggle_depth', 'Depth map'],
    ],
  },
];

/**
 * The key-bindings dialog. Click a key, then press the key that should take
 * its place. Changes apply immediately.
 */
export class SettingsDialog {
  private readonly dialog: HTMLDialogElement;
  private readonly list: HTMLElement;
  private readonly note: HTMLElement;
  /** The slot waiting for a key press, if any. */
  private capturing: { control: Control; slot: number } | null = null;

  /**
   * @param onToggle called with true when the dialog opens and false when it
   *   closes, so the game can pause and stop reading keys in the meantime
   */
  constructor(
    private readonly bindings: KeyBindings,
    private readonly onToggle: (open: boolean) => void,
  ) {
    this.dialog = document.getElementById('settings') as HTMLDialogElement;
    this.list = this.dialog.querySelector('.bindings')!;
    this.note = this.dialog.querySelector('.note')!;

    this.dialog.querySelector('[data-do="defaults"]')!.addEventListener('click', () => {
      this.capturing = null;
      bindings.resetToDefaults();
    });
    this.dialog.querySelector('[data-do="close"]')!.addEventListener('click', () => this.dialog.close());
    this.dialog.addEventListener('close', () => {
      this.capturing = null;
      onToggle(false);
    });
    // Esc closes a dialog; while waiting for a key it only cancels the wait.
    this.dialog.addEventListener('cancel', (e) => {
      if (this.capturing) {
        e.preventDefault();
        this.capturing = null;
        this.render();
      }
    });
    this.dialog.addEventListener('keydown', (e) => this.onKey(e));
    this.list.addEventListener('click', (e) => {
      const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-control]');
      if (!chip) return;
      this.capturing = { control: chip.dataset.control as Control, slot: Number(chip.dataset.slot) };
      this.render();
    });
    bindings.onChange(() => this.render());
  }

  open(): void {
    if (this.dialog.open) return;
    this.onToggle(true);
    this.render();
    this.dialog.showModal();
  }

  private onKey(e: KeyboardEvent): void {
    const c = this.capturing;
    if (!c || e.code === 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    if (!isBindable(e.code) && e.code !== '') {
      // Keep waiting for a key that can be used.
      this.note.textContent = 'Ctrl, Alt and the system key cannot be used. Press another key.';
      return;
    }
    this.capturing = null;
    if (e.code === 'Backspace' || e.code === 'Delete') {
      this.bindings.clear(c.control, c.slot);
    } else if (e.code) {
      noteKey(e.code, e.key);
      this.bindings.set(c.control, c.slot, e.code);
    }
    this.render(); // also when nothing changed, to leave the waiting state
  }

  private render(): void {
    const c = this.capturing;
    this.note.textContent = '';
    this.list.replaceChildren();
    for (const section of SECTIONS) {
      const heading = document.createElement('h3');
      heading.textContent = section.title;
      this.list.append(heading);
      for (const [control, name] of section.rows) {
        const row = document.createElement('div');
        row.className = 'row';
        const label = document.createElement('span');
        label.textContent = name;
        row.append(label);
        const codes = this.bindings.get(control);
        for (let slot = 0; slot < SLOTS; slot++) {
          const waiting = c?.control === control && c.slot === slot;
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.dataset.control = control;
          chip.dataset.slot = String(slot);
          chip.className = `chip${waiting ? ' waiting' : ''}${codes[slot] ? '' : ' empty'}`;
          chip.textContent = waiting ? 'press key' : codes[slot] ? keyLabel(codes[slot]) : '—';
          row.append(chip);
          if (waiting) queueMicrotask(() => chip.focus());
        }
        this.list.append(row);
      }
    }
    (this.dialog.querySelector('[data-do="defaults"]') as HTMLButtonElement).disabled = this.bindings.isDefault;
  }
}
