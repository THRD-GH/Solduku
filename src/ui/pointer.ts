export interface TapOptions {
  onTap?: (index: number) => void;
  /** Long-press. A double-tap is the same gesture unless `doubleTap` is off. */
  onLong?: (index: number) => void;
  /**
   * Whether a quick second tap stands in for a hold. On by default: on a digit
   * it is the quicker way to force an answer. Off for a tool, where a hold is
   * asked for precisely so that nothing quick sets it off.
   */
  doubleTap?: boolean;
  /** Fired on double-click when a tap has already been delivered for it. */
  onDouble?: (index: number) => void;
  longMs?: number;
  /**
   * Deliver a tap even when the finger slid between pressing and lifting.
   *
   * Right for the grid, where a hurried tap that drifts a few pixels into the
   * next cell is still plainly a tap and dropping it silently loses the move.
   * Wrong for buttons, where sliding off is how you take an action back.
   */
  forgiveDrift?: boolean;
  /**
   * Fire the tap the moment the finger lands, rather than when it lifts.
   *
   * For the grid, where the tap only moves the cursor: nothing is committed, so
   * there is nothing to want back, and waiting for the lift is where selections
   * get lost. A pointer can be cancelled between down and up — the browser
   * deciding a slight movement was a scroll is enough — and a cancelled pointer
   * sends no pointerup at all, so the tap simply never arrives and the next
   * digit lands in the previous cell. Pressing cannot be taken away.
   *
   * Wrong for the keypad, where a tap enters a digit and lifting elsewhere is
   * the way out of a mistake.
   */
  tapOnDown?: boolean;
}

const DEFAULT_LONG_MS = 450;

/** A finger rolls a little as it lifts. Further than this and it was moved on purpose. */
const SLID_PX = 10;

/** How stale the first of two taps may be and still count as a double-click. */
const DOUBLE_WINDOW_MS = 900;

/**
 * Two taps this close together are a double-click, whatever the browser thinks.
 *
 * `dblclick` alone is not dependable: it fires on the second, fourth, sixth
 * click of a run, so one stray tap somewhere else mid-flow puts the count out
 * of phase and the next deliberate double-click arrives as two singles — the
 * digit toggles a pencil mark instead of being written in.
 */
const DOUBLE_TAP_MS = 400;

/**
 * The browser sends its click straight after the finger lifts. One that comes
 * later than this, or with no finger before it, is a press of another kind.
 */
const CLICK_AFTER_POINTER_MS = 1000;

/** A second tap this soon after a page has come up or a panel has closed, and this near to the first, belongs to the first. */
const SECOND_TAP_MS = 400;
const SECOND_TAP_PX = 48;

/** When a finger or a mouse last touched anything on the page. */
let lastPointer = -Infinity;
/** Where the last press began. */
let lastDown: { x: number; y: number } | null = null;
/** The control whose press has been dealt with, until the next press. */
let dealtWith: HTMLElement | null = null;

/** This press is dealt with: the click that follows it goes nowhere outside `node`. */
export const takePress = (node: HTMLElement): void => {
  dealtWith = node;
};

/** The control each press began on, by pointer, so that a second finger does not cancel the first. */
const startedOn = new Map<number, HTMLElement>();

const early = { capture: true, passive: true };
window.addEventListener('pointerdown', (e) => {
  lastPointer = performance.now();
  lastDown = { x: e.clientX, y: e.clientY };
  dealtWith = null;
  startedOn.delete(e.pointerId);
}, early);
window.addEventListener('pointerup', () => {
  lastPointer = performance.now();
}, early);
// The finger has gone, and what it was on has had its turn.
for (const gone of ['pointerup', 'pointercancel'] as const) {
  window.addEventListener(gone, (e) => startedOn.delete(e.pointerId));
}

/** The press that brought up the page or closed the panel, for as long as a second tap may follow it. */
let spent: { x: number; y: number; until: number } | null = null;
/** Not on the page, so a press dealt with by it has no click anywhere. */
const nowhere = document.createElement('i');

/**
 * Called when a page has taken the place of another, or a panel has been closed
 * with one of its own buttons. A finger that taps twice by habit has done that
 * with the first tap, and the second would press whatever has come up in that
 * place. If a key did it, there is no second tap to wait for.
 */
export const expectSecondTap = (): void => {
  const now = performance.now();
  const byPointer = now - lastPointer < CLICK_AFTER_POINTER_MS;
  spent = lastDown !== null && byPointer ? { ...lastDown, until: now + SECOND_TAP_MS } : null;
};

// Has to come after the listener above that clears `dealtWith`. Timed by when the
// finger went down: a slow phone delivers the second tap only once the page stands.
window.addEventListener(
  'pointerdown',
  (e) => {
    if (spent === null || e.timeStamp > spent.until) return;
    if (Math.hypot(e.clientX - spent.x, e.clientY - spent.y) > SECOND_TAP_PX) return;
    e.stopImmediatePropagation();
    dealtWith = nowhere;
  },
  true,
);

/** A finger's or a mouse's click. A key and a screen reader send 0 for `detail`. */
export const fromPointer = (e: MouseEvent): boolean =>
  e.detail !== 0 && performance.now() - lastPointer < CLICK_AFTER_POINTER_MS;

/*
 * bindTap acts as the finger lifts, and the browser's click comes after that, to
 * whatever is under the finger by then. If the tap has opened a puzzle or a
 * panel, that is a button nobody has pressed, so the click stops here.
 */
window.addEventListener(
  'click',
  (e) => {
    if (dealtWith === null || !fromPointer(e) || dealtWith.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },
  true,
);

/**
 * Binds the tap / long-press / double-click trio the reference app uses.
 *
 * A tap fires immediately — waiting to see whether a double-click follows would
 * make every digit entry feel laggy. So on a double-click the caller gets
 * `onDouble` *after* having already had `onTap`, and is expected to undo the
 * tap before applying the stronger action.
 */
export function bindTap(target: HTMLElement, opts: TapOptions, indexOf?: (node: Element) => number): void {
  const longMs = opts.longMs ?? DEFAULT_LONG_MS;
  let timer: number | undefined;
  let longFired = false;
  let downIndex = -1;
  let downX = 0;
  let downY = 0;
  /**
   * The last two taps. A double-click only counts when both of them hit the
   * same target: browsers fire dblclick for two quick clicks on *different*
   * elements too, and treating that as a force would swallow one of two digits
   * typed in a hurry.
   */
  const recentTaps: { index: number; at: number }[] = [];

  /** The second tap of a pair, once the caller has had both. */
  const double = (i: number): void => {
    if (opts.doubleTap === false) return;
    (opts.onDouble ?? opts.onLong)?.(i);
  };

  const indexAt = (node: Element): number => (indexOf ? indexOf(node) : 0);
  const index = (e: Event): number => indexAt(e.target as Element);

  const cancel = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  target.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    startedOn.set(e.pointerId, target);
    downIndex = index(e);
    downX = e.clientX;
    downY = e.clientY;
    longFired = false;
    cancel();
    if (downIndex < 0) return;
    timer = window.setTimeout(() => {
      longFired = true;
      timer = undefined;
      opts.onLong?.(downIndex);
    }, longMs);
    if (opts.tapOnDown) opts.onTap?.(downIndex);
  });

  target.addEventListener('pointerup', (e) => {
    // A finger that lands on the shade of a panel closes it and lifts over what
    // is behind. That is not a tap here: the press has to have begun here too.
    if (startedOn.get(e.pointerId) !== target) return;
    dealtWith = target;
    cancel();
    if (longFired && opts.onLong) {
      // Swallow the click that follows a long-press, and the gesture with it.
      e.preventDefault();
      recentTaps.length = 0;
      return;
    }

    // Where a hold means nothing, a slow tap is still a tap. But a finger that was
    // held and then moved was put right on purpose: it means the place it has come
    // to, or nothing if that is off the grid. A touch goes on reporting the place
    // where it began, so look up what is under it.
    const slid = longFired && Math.hypot(e.clientX - downX, e.clientY - downY) > SLID_PX;
    const under = slid ? document.elementFromPoint(e.clientX, e.clientY) : null;
    const lifted = !slid ? index(e) : under && target.contains(under) ? indexAt(under) : -1;
    // Where the finger came up, or where it went down if it came up somewhere
    // that means nothing — off the grid, or on the gap between two keys.
    const i = lifted >= 0 || slid ? lifted : downIndex;
    if (i < 0) return;
    if (i !== downIndex && !opts.forgiveDrift) return;

    // Already delivered on the way down. Landing somewhere else on the way up
    // still counts, so the cursor follows a finger that slid.
    if (opts.tapOnDown) {
      if (i !== downIndex) opts.onTap?.(i);
      return;
    }

    const previous = recentTaps[recentTaps.length - 1];
    const isDouble =
      previous !== undefined &&
      previous.index === i &&
      performance.now() - previous.at < DOUBLE_TAP_MS;

    recentTaps.push({ index: i, at: performance.now() });
    if (recentTaps.length > 2) recentTaps.shift();
    opts.onTap?.(i);

    // The caller has now had both taps, and rolls the pair back before applying
    // the stronger action — see doubleDigit.
    if (isDouble) {
      recentTaps.length = 0;
      double(i);
    }
  });

  for (const ev of ['pointercancel', 'pointerleave'] as const) {
    target.addEventListener(ev, cancel);
  }

  /*
   * Kept as a second route in, for a double-click slower than DOUBLE_TAP_MS
   * that the browser still counts as one. Firing above clears the tap record,
   * so the two paths can never both act on the same pair.
   */
  target.addEventListener('dblclick', (e) => {
    const i = index(e);
    if (i < 0) return;
    e.preventDefault();

    const sameTargetTwice =
      recentTaps.length === 2 &&
      recentTaps[0].index === i &&
      recentTaps[1].index === i &&
      performance.now() - recentTaps[0].at < DOUBLE_WINDOW_MS;
    if (!sameTargetTwice) return;

    recentTaps.length = 0;
    double(i);
  });

  /*
   * A press with no finger or mouse behind it: Enter or Space on a focused
   * button, or a screen reader's press. The browser sends a click for those and
   * no pointer events, so nothing above hears them. The click that follows a
   * finger or a mouse has been dealt with already and is left alone.
   */
  target.addEventListener('click', (e) => {
    if (fromPointer(e)) return;
    const i = index(e);
    if (i >= 0) opts.onTap?.(i);
  });

  // A long-press on touch would otherwise raise the text-selection menu.
  target.addEventListener('contextmenu', (e) => e.preventDefault());
}
