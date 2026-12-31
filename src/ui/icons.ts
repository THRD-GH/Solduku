/** The drawings on the buttons that the kit does not have, with its pen. */
import { icon, line, solid } from '../kit/icons.ts';

/** Undo: a hooked arrow, pointing back on itself. */
export const undoIcon = (): SVGSVGElement => icon(undefined, line('M4.667 6H10a3.333 3.333 0 0 1 0 6.667H6.667'), line('M7.333 3.333 4.667 6 7.333 8.667'));

/** Redo: the same arrow the other way about. */
export const redoIcon = (): SVGSVGElement => icon(undefined, line('M11.333 6H6a3.333 3.333 0 0 0 0 6.667h3.333'), line('M8.667 3.333 11.333 6 8.667 8.667'));

/** The way back to the main page: a house. */
export const homeIcon = (): SVGSVGElement =>
  icon(undefined, solid('M8 2 1.2 7.6l1.067 1.267L8 4l5.733 4.867L14.8 7.6Z'), solid('M3.467 8.4 8 4.667 12.533 8.4V14H9.6v-3.6H6.4V14H3.467Z'));
