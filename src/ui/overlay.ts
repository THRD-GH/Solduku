import { el } from '../kit/dom.ts';
import { placeByBoard } from './placement.ts';
import { expectSecondTap, fromPointer, takePress } from './pointer.ts';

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

/** And when one closes, so it can let the entry go again. */
let onClosed: (() => void) | null = null;
export const onOverlayClose = (fn: () => void): void => {
  onClosed = fn;
};

/** How many panels are open. While any is, the keyboard belongs to it and not to the board. */
export const overlaysOpen = (): number => stack.length;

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
 *
 * Counted from the first frame that shows the panel. Building it and laying it
 * out takes time too, more on a slow phone, and nobody can aim at it before.
 */
const TAP_GUARD_MS = 400;

/** For the name each panel is announced by. */
let headings = 0;

/** What Tab stops at inside a panel, in order. */
const stops = (panel: HTMLElement): HTMLElement[] =>
  [...panel.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')].filter(
    (node) => node.tabIndex >= 0 && !node.hasAttribute('disabled') && node.getClientRects().length > 0,
  );

export function openOverlay(
  build: (close: () => void) => HTMLElement,
  opts: {
    dismissable?: boolean;
    /** The board, for a panel that is read against it. The shade over the board is then lighter. */
    board?: Element;
    /** No shade at all, so that the finished board shows in its own colours. */
    clear?: boolean;
    /** Cells of the board this panel must not cover. */
    keepClear?: readonly Element[];
    onClose?: () => void;
  } = {},
): () => void {
  const dismissable = opts.dismissable ?? true;
  const backdrop = el('div', { class: `overlay guarded${opts.board ? ' by-board' : ''}${opts.clear ? ' clear' : ''}` });

  // The panel is inert to begin with; the backdrop still swallows the tap, so
  // it cannot fall through to the game either.
  let guarded = true;

  /*
   * A press counts by when it began. The browser looks up what is under a finger
   * as it lifts, so one that landed on the inert panel, or before there was a
   * panel at all, would still press the button that has come alive by then. A
   * field takes the keyboard from the mousedown sent just before that click, so
   * both are stopped. Enter, Space and a screen reader's press began nowhere and
   * are let through.
   */
  let pressIsOurs = false;
  backdrop.addEventListener(
    'pointerdown',
    () => {
      pressIsOurs = !guarded;
    },
    true,
  );
  for (const type of ['mousedown', 'click'] as const) {
    backdrop.addEventListener(
      type,
      (e) => {
        if (pressIsOurs || !fromPointer(e)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );
  }

  /** Where the keyboard was, to go back there afterwards. */
  const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const entry = { close: (): void => undefined };
  const place = (): void => {
    if (opts.board) placeByBoard(panel, opts.board, opts.keepClear);
  };
  const close = (): void => {
    const at = stack.indexOf(entry);
    if (at < 0) return;
    const onTop = at === stack.length - 1;
    stack.splice(at, 1);
    backdrop.remove();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', place);
    if (onTop && before?.isConnected) before.focus({ preventScroll: true });
    opts.onClose?.();
    onClosed?.();
  };
  entry.close = close;
  stack.push(entry);
  onOpen?.();

  const onKey = (e: KeyboardEvent): void => {
    // Every open panel listens on the document, and listeners on one node all
    // run unless the event is stopped at once. So only the panel on top
    // answers, and it answers alone: one press, one panel, as with Back.
    if (stack[stack.length - 1] !== entry) return;
    if (e.key === 'Escape' && dismissable) {
      e.stopImmediatePropagation();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    // Tab goes round inside the panel, never out to what is behind it.
    const all = stops(panel);
    const here = document.activeElement;
    const inside = here instanceof HTMLElement && here !== panel && panel.contains(here);
    const end = e.shiftKey ? all[0] : all[all.length - 1];
    if (inside && here !== end) return;
    e.preventDefault();
    (e.shiftKey ? all[all.length - 1] : all[0])?.focus();
  };

  const panel = build(close);
  // Announced as a dialog, by its heading, or by its question if it has none.
  const heading = panel.querySelector('h2') ?? panel.querySelector('p');
  if (heading) {
    heading.id ||= `panel-heading-${++headings}`;
    panel.setAttribute('aria-labelledby', heading.id);
  }
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  // The keyboard goes to the panel itself and not to its first button, or a
  // second Enter would press something nobody had read yet.
  panel.tabIndex = -1;
  backdrop.append(panel);
  // One of its own buttons has closed it. A second tap of that finger would press what was behind it.
  panel.addEventListener('click', () => {
    if (!panel.isConnected) expectSecondTap();
  });
  if (dismissable) {
    backdrop.addEventListener('pointerdown', (e) => {
      if (guarded) return;
      if (e.target !== backdrop) return;
      // The finger is still down. Its click comes once the panel is gone, and would
      // press whatever lies there on the page behind.
      takePress(backdrop);
      close();
    });
  }
  document.addEventListener('keydown', onKey, true);
  document.body.append(backdrop);
  // The callback runs just before that first frame is drawn, a timer set in it just after.
  requestAnimationFrame(() => {
    window.setTimeout(() => {
      window.setTimeout(() => {
        guarded = false;
        backdrop.classList.remove('guarded');
      }, TAP_GUARD_MS);
    });
  });
  place();
  window.addEventListener('resize', place);
  panel.focus({ preventScroll: true });
  return close;
}

let toastTimer: number | undefined;

/** Take a message away before its time, when something has opened that it would cover. */
export const clearToast = (): void => document.querySelector('.toast')?.remove();

export function toast(message: string, emphatic = false, ms = 2200): void {
  document.querySelector('.toast')?.remove();
  // A status region, so the message is spoken as well as shown.
  const node = el('div', { class: `toast${emphatic ? ' bonus' : ''}`, role: 'status', 'aria-live': 'polite' }, message);
  document.body.append(node);
  if (toastTimer !== undefined) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node.remove(), ms);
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
