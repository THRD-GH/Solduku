/** Between a panel and the board, and between a panel and the edge of the window. */
const GAP = 8;
/** As wide as a panel gets, as in the stylesheet. */
const PANEL_WIDTH = 480;
/** Narrower than this, a panel beside the board would be a column of single words. */
const LEAST_WIDTH = 240;

/**
 * Put a panel that is read against the board where it covers least of it.
 *
 * Under the board, if there is room with all its buttons in the window. On a
 * phone held sideways and in a low laptop window the board takes the whole
 * height, so the panel goes beside it. Anywhere else it moves up from the bottom edge just as far as it
 * has to, over the last rows. `keepClear` are cells that must stay in sight:
 * with those, the first place that covers none of them is taken, or the one
 * that covers fewest.
 */
export function placeByBoard(panel: HTMLElement, board: Element, keepClear: readonly Element[] = []): void {
  const width = document.documentElement.clientWidth;
  const height = window.innerHeight;
  const at = board.getBoundingClientRect();
  const wide = Math.min(PANEL_WIDTH, width - 4 * GAP);
  const middle = Math.max(2 * GAP, Math.min((at.left + at.right - wide) / 2, width - wide - 2 * GAP));
  // What stands beside the board already, if anything does: a panel there lines up with it.
  const next = board.nextElementSibling?.getBoundingClientRect();
  const onLeft = next !== undefined && next.right <= at.left;
  const edge = onLeft ? next.right : next && next.left >= at.right ? next.left : at.right + GAP;
  const room = Math.min(PANEL_WIDTH, (onLeft ? edge : width - edge) - GAP);

  panel.style.position = 'absolute';
  panel.style.margin = '0';
  panel.style.maxHeight = `${height - 2 * GAP}px`;

  const across = (left: number, size: number): void => {
    panel.style.left = `${left}px`;
    panel.style.width = `${size}px`;
  };
  const top = (y: number): void => void (panel.style.top = `${y}px`);
  const lowest = (): number => height - GAP - panel.offsetHeight;

  // Each puts the panel somewhere, and says whether it fits there.
  const below = (): boolean => {
    across(middle, wide);
    top(at.bottom + GAP);
    return at.bottom + GAP <= lowest();
  };
  const beside = (): boolean => {
    if (room < LEAST_WIDTH) return false;
    across(onLeft ? edge - room : edge, room);
    top(lowest());
    return true;
  };
  const low = (): boolean => {
    across(middle, wide);
    top(lowest());
    return true;
  };
  const high = (): boolean => {
    across(middle, wide);
    top(GAP);
    return true;
  };

  const places = [below];
  if (at.height > height * 0.75) places.push(beside);
  places.push(low);
  if (keepClear.length > 0) places.push(beside, high);

  let best = low;
  let fewest = Infinity;
  for (const place of places) {
    if (!place()) continue;
    const covered = keepClear.filter((cell) => overlap(panel, cell)).length;
    if (covered === 0) return;
    if (covered < fewest) {
      best = place;
      fewest = covered;
    }
  }
  best();
}

function overlap(panel: Element, cell: Element): boolean {
  const a = panel.getBoundingClientRect();
  const b = cell.getBoundingClientRect();
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
