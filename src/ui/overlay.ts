import { el } from '../kit/dom.ts';
import { placeByBoard } from './placement.ts';

/**
 * Opens a modal panel. `build` receives a close callback so the content can
 * dismiss itself; clicking the backdrop or pressing Escape also closes.
 */
/** Open panels, innermost last, so the back button can close the top one. */
const stack: { close: () => void }[] = [];

/** Told when a panel opens, so the app shell can arm the back button. */
let onOpen: (() => void) | null = null;
export const onOverlayOpen = (fn: () => void): void => {
  onOpen = fn;
};

/** Close the innermost open panel. True if there was one. */
export function closeTopOverlay(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

/**
 * How long a panel ignores taps after opening.
 *
 * A panel usually appears because of a tap, and it appears *under the finger
 * that made it*. Finishing a puzzle with a double-press is the plain case: the
 * first press completes the grid and the win panel opens, and the second press
 * — already on its way — lands on whichever button has just moved into that
 * spot. On a phone that is Main menu, Next puzzle, or the backdrop, none of
 * which the player asked for, and the win screen is gone before it was read.
 *
 * Matched to the double-tap window in pointer.ts: within it, a second tap
 * belongs to the gesture that just happened, not to what is now on screen.
 */
const TAP_GUARD_MS = 400;

export function openOverlay(
  build: (close: () => void) => HTMLElement,
  opts: {
    dismissable?: boolean;
    /** The board, for a panel that is read against it. The shade over the board is then lighter. */
    board?: Element;
    /** Cells of the board this panel must not cover. */
    keepClear?: readonly Element[];
    onClose?: () => void;
  } = {},
): () => void {
  const dismissable = opts.dismissable ?? true;
  const backdrop = el('div', { class: `overlay guarded${opts.board ? ' by-board' : ''}` });

  // The panel is inert to begin with; the backdrop still swallows the tap, so
  // it cannot fall through to the game either.
  let guarded = true;
  window.setTimeout(() => {
    guarded = false;
    backdrop.classList.remove('guarded');
  }, TAP_GUARD_MS);

  const entry = { close: (): void => undefined };
  const place = (): void => {
    if (opts.board) placeByBoard(panel, opts.board, opts.keepClear);
  };
  const close = (): void => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', place);
    opts.onClose?.();
    const at = stack.indexOf(entry);
    if (at >= 0) stack.splice(at, 1);
  };
  entry.close = close;
  stack.push(entry);
  onOpen?.();

  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !dismissable) return;
    // Every open panel listens on the document, and listeners on one node all
    // run unless the event is stopped at once. So only the panel on top
    // answers, and it answers alone: one press, one panel, as with Back.
    if (stack[stack.length - 1] !== entry) return;
    e.stopImmediatePropagation();
    close();
  };

  const panel = build(close);
  backdrop.append(panel);
  if (dismissable) {
    backdrop.addEventListener('pointerdown', (e) => {
      if (guarded) return;
      if (e.target === backdrop) close();
    });
  }
  document.addEventListener('keydown', onKey, true);
  document.body.append(backdrop);
  place();
  window.addEventListener('resize', place);
  return close;
}

let toastTimer: number | undefined;

/** Take a message away before its time, when something has opened that it would cover. */
export const clearToast = (): void => document.querySelector('.toast')?.remove();

export function toast(message: string, emphatic = false): void {
  document.querySelector('.toast')?.remove();
  // A status region, so the message is spoken as well as shown.
  const node = el('div', { class: `toast${emphatic ? ' bonus' : ''}`, role: 'status', 'aria-live': 'polite' }, message);
  document.body.append(node);
  if (toastTimer !== undefined) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node.remove(), 2200);
}

/** Yes/no panel used for the destructive actions (restart, reset a level). */
export function confirmDialog(message: string, onYes: () => void, yesLabel = 'Yes'): void {
  openOverlay((close) => {
    const cancel = el('button', { class: 'btn' }, 'Cancel');
    const yes = el('button', { class: 'btn primary' }, yesLabel);
    cancel.addEventListener('click', close);
    yes.addEventListener('click', () => {
      close();
      onYes();
    });
    return el(
      'div',
      { class: 'panel' },
      el('p', {}, message),
      el(
        'div',
        { class: 'actions', style: 'grid-template-columns: 1fr 1fr; margin-top: 12px' },
        cancel,
        yes,
      ),
    );
  });
}
