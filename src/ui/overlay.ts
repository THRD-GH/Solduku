import { openOverlay } from '../kit/panels.ts';
import type { PanelOptions } from '../kit/panels.ts';
import { placeByBoard } from './placement.ts';

/** A panel that is read against the board, put where it covers least of it. The shade over the board is lighter. */
export function openByBoard(
  build: (close: () => void) => HTMLElement,
  {
    board,
    clear,
    keepClear,
    onClosed,
    ...opts
  }: PanelOptions & {
    board: Element;
    /** No shade at all, so that the finished board shows in its own colours. */
    clear?: boolean;
    /** Cells of the board this panel must not cover. */
    keepClear?: readonly Element[];
  },
): () => void {
  let panel!: HTMLElement;
  const place = (): void => placeByBoard(panel, board, keepClear);
  const close = openOverlay((dismiss) => (panel = build(dismiss)), {
    ...opts,
    overlayClass: clear ? 'by-board clear' : 'by-board',
    onClosed: () => {
      window.removeEventListener('resize', place);
      onClosed?.();
    },
  });
  place();
  window.addEventListener('resize', place);
  return close;
}
