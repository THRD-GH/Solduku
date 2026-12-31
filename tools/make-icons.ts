/**
 * Draws the app icons and writes them as PNGs.
 *
 *   node tools/make-icons.ts
 */
import { writeAppIcons } from './kit/app-icons.ts';
import type { Canvas, Colour } from './kit/app-icons.ts';

const BG: Colour = [10, 13, 16, 255];
const CELL: Colour = [236, 242, 247, 255];
const ACCENT: Colour = [86, 209, 245, 255];
const CARD: Colour = [250, 252, 254, 255];
const PIP: Colour = [216, 74, 74, 255];

/** Filled diamond — the pip that makes a rectangle read as a playing card. */
function diamond(c: Canvas, cx: number, cy: number, r: number, colour: Colour): void {
  for (let yy = Math.floor(cy - r); yy < Math.ceil(cy + r); yy++) {
    for (let xx = Math.floor(cx - r); xx < Math.ceil(cx + r); xx++) {
      if (Math.abs(xx + 0.5 - cx) + Math.abs(yy + 0.5 - cy) <= r) c.blend(xx, yy, colour);
    }
  }
}

/**
 * A 3x3 block of cells with a playing card dealt over the bottom-right corner
 * — sudoku grid plus card is the whole game in one mark.
 */
writeAppIcons({
  background: BG,
  draw(canvas, side, margin) {
    const grid = side - margin * 2;
    const gap = grid * 0.035;
    const cell = (grid - gap * 2) / 3;

    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const x = margin + col * (cell + gap);
        const y = margin + row * (cell + gap);
        // One filled cell as the "entry", the rest plain.
        const filled = row === 0 && col === 0;
        canvas.roundedRect(x, y, cell, cell, cell * 0.1, filled ? ACCENT : CELL);
      }
    }

    // The dealt card, overlapping the bottom-right of the grid. A dark halo
    // separates it from the cells underneath without needing a stroked border.
    const cw = cell * 1.3;
    const ch = cw * 1.38;
    const cx = margin + grid - cw * 0.94;
    const cy = margin + grid - ch * 0.9;
    const edge = Math.max(2, side * 0.014);
    canvas.roundedRect(cx - edge, cy - edge, cw + edge * 2, ch + edge * 2, cw * 0.14 + edge, BG);
    canvas.roundedRect(cx, cy, cw, ch, cw * 0.14, CARD);
    diamond(canvas, cx + cw / 2, cy + ch / 2, cw * 0.3, PIP);
    // Corner pips, as on a real card.
    diamond(canvas, cx + cw * 0.18, cy + ch * 0.15, cw * 0.09, PIP);
    diamond(canvas, cx + cw * 0.82, cy + ch * 0.85, cw * 0.09, PIP);
  },
});
