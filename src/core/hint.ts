/**
 * What a hint says: one number the board settles, and why.
 *
 * Every step here is a single deduction that can be followed on the board as it
 * stands, or after the steps it rests on, and each knows which those are. So a
 * hint can put a number the player holds first, take the shortest way to it, and
 * explain a step that can be seen now, not one that rests on something nobody has
 * worked out yet.
 */
import { ALL_DIGITS, CELLS, PEERS, UNITS, bit, boxOf, colOf, maskToDigits, popcount, rowOf } from './grid.ts';

export type HintTechnique =
  | 'hidden single'
  | 'naked single'
  | 'locked candidates'
  | 'naked subset'
  | 'hidden subset'
  | 'x-wing';

export interface HintStep {
  technique: HintTechnique;
  /** The unit it is seen in, 0..8 row, 9..17 column, 18..26 box. Two for an x-wing, none for a naked single. */
  units: number[];
  /** The units where its numbers can go nowhere else because of it. None for a single. */
  clears: number[];
  cells: number[];
  digits: number[];
}

export interface Hint {
  /** The cell that is settled, and its number. */
  cell: number;
  digit: number;
  /** Whether the player has a card with that number to play. */
  held: boolean;
  /** How many steps lead to it, the last one included. */
  steps: number;
  /** The first of them, which rests on the board alone. With one step it is the whole reason. */
  first: HintStep;
}

/** A step with the numbers of all the steps it rests on, its own included. */
interface Known extends HintStep {
  rests: Set<number>;
}

/** A number in a cell. */
type Mark = [cell: number, digit: number];

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Easiest first. */
const RANK: HintTechnique[] = ['hidden single', 'naked single', 'locked candidates', 'naked subset', 'hidden subset', 'x-wing'];

/** Every pair out of a few, and every three. */
function* pairsAndThrees<T>(from: T[]): Generator<T[]> {
  for (let a = 0; a < from.length; a++) {
    for (let b = a + 1; b < from.length; b++) {
      yield [from[a], from[b]];
      for (let c = b + 1; c < from.length; c++) yield [from[a], from[b], from[c]];
    }
  }
}

/** Those numbers in the cells that are not among `inside`. */
const outside = (cells: number[], inside: number[], digits: number[]): Mark[] =>
  cells.filter((c) => !inside.includes(c)).flatMap((c) => digits.map((d): Mark => [c, d]));

/**
 * `board` holds the digit of each cell, 0 for an empty one and for a joker.
 * `jokers` are the cells a joker lies on: they count as some number, but there is
 * nothing left to play there. `held` are the numbers of the cards in reach.
 */
export function findHint(board: number[], jokers: ReadonlySet<number>, held: ReadonlySet<number>): Hint | null {
  const cand = new Uint16Array(CELLS);
  for (let i = 0; i < CELLS; i++) {
    if (board[i] !== 0) continue;
    let mask = ALL_DIGITS;
    for (const p of PEERS[i]) if (board[p] !== 0) mask &= ~bit(board[p]);
    cand[i] = mask;
  }
  /** The board with what has been worked out so far. */
  const known = [...board];
  const steps: Known[] = [];
  const goals: { cell: number; digit: number; by: Known }[] = [];
  /** The step that ruled a number out of a cell. None where the board does. */
  const ruledBy = new Map<number, Known>();
  const at = (cell: number, digit: number): number => cell * 9 + digit - 1;

  const can = (cell: number, digit: number): boolean => known[cell] === 0 && (cand[cell] & bit(digit)) !== 0;
  const open = (unit: number): number[] => UNITS[unit].filter((c) => known[c] === 0);
  const places = (unit: number, digit: number): number[] => UNITS[unit].filter((c) => can(c, digit));
  const placed = (unit: number, digit: number): boolean => UNITS[unit].some((c) => known[c] === digit);

  /** A step that holds because those numbers are ruled out. */
  const resting = (step: HintStep, on: Mark[]): Known => {
    const rests = new Set<number>();
    for (const [cell, digit] of on) for (const n of ruledBy.get(at(cell, digit))?.rests ?? []) rests.add(n);
    return { ...step, rests };
  };
  const take = (step: Known, rulesOut: Mark[]): void => {
    step.rests.add(steps.length);
    steps.push(step);
    for (const [cell, digit] of rulesOut) {
      if (board[cell] !== 0 || !(cand[cell] & bit(digit))) continue;
      cand[cell] &= ~bit(digit);
      ruledBy.set(at(cell, digit), step);
    }
  };

  /** Every cell that is settled, each by its shortest reason, until there are no more. */
  const singles = (): void => {
    for (;;) {
      const found = new Map<number, Known>();
      const offer = (step: Known): void => {
        const other = found.get(step.cells[0]);
        if (other === undefined || step.rests.size < other.rests.size) found.set(step.cells[0], step);
      };
      // Boxes first: a number missing from a box is the easiest to see.
      for (let n = 0; n < UNITS.length; n++) {
        const unit = (n + 18) % 27;
        for (const d of DIGITS) {
          if (placed(unit, d)) continue;
          const cells = places(unit, d);
          if (cells.length !== 1) continue;
          offer(resting({ technique: 'hidden single', units: [unit], clears: [], cells, digits: [d] }, outside(UNITS[unit], cells, [d])));
        }
      }
      for (let c = 0; c < CELLS; c++) {
        if (known[c] !== 0 || popcount(cand[c]) !== 1) continue;
        const digits = maskToDigits(cand[c]);
        const others = maskToDigits(ALL_DIGITS & ~cand[c]);
        offer(resting({ technique: 'naked single', units: [], clears: [], cells: [c], digits }, others.map((d): Mark => [c, d])));
      }
      if (found.size === 0) return;
      for (const [cell, step] of found) {
        const digit = step.digits[0];
        known[cell] = digit;
        if (!jokers.has(cell)) goals.push({ cell, digit, by: step });
        take(step, [...DIGITS.filter((d) => d !== digit).map((d): Mark => [cell, d]), ...PEERS[cell].map((p): Mark => [p, digit])]);
      }
    }
  };

  /** Take a pattern if it rules anything out. */
  const pattern = (step: HintStep, on: Mark[], rulesOut: Mark[]): boolean => {
    const news = rulesOut.filter(([cell, digit]) => can(cell, digit));
    if (news.length === 0) return false;
    take(resting(step, on), news);
    return true;
  };

  /** A number that fits only where a box and a line cross, and so nowhere else in the other of the two. */
  const locked = (): boolean => {
    let any = false;
    for (let unit = 0; unit < UNITS.length; unit++) {
      for (const d of DIGITS) {
        const cells = placed(unit, d) ? [] : places(unit, d);
        if (cells.length < 2 || cells.length > 3) continue;
        for (const other of unit < 18 ? [18 + boxOf(cells[0])] : [rowOf(cells[0]), 9 + colOf(cells[0])]) {
          if (!cells.every((c) => UNITS[other].includes(c))) continue;
          const step: HintStep = { technique: 'locked candidates', units: [unit], clears: [other], cells, digits: [d] };
          if (pattern(step, outside(UNITS[unit], cells, [d]), outside(UNITS[other], cells, [d]))) any = true;
        }
      }
    }
    return any;
  };

  /** Two or three cells with only the same two or three numbers left between them. */
  const nakedSubset = (): boolean => {
    let any = false;
    for (let unit = 0; unit < UNITS.length; unit++) {
      for (const cells of pairsAndThrees(open(unit))) {
        const mask = cells.reduce((all, c) => all | cand[c], 0);
        if (popcount(mask) !== cells.length) continue;
        const digits = maskToDigits(mask);
        const others = maskToDigits(ALL_DIGITS & ~mask);
        const step: HintStep = { technique: 'naked subset', units: [unit], clears: [unit], cells, digits };
        if (pattern(step, cells.flatMap((c) => others.map((d): Mark => [c, d])), outside(UNITS[unit], cells, digits))) any = true;
      }
    }
    return any;
  };

  /** Two or three numbers that fit only in the same two or three cells. */
  const hiddenSubset = (): boolean => {
    let any = false;
    for (let unit = 0; unit < UNITS.length; unit++) {
      for (const digits of pairsAndThrees(DIGITS.filter((d) => !placed(unit, d)))) {
        const cells = open(unit).filter((c) => digits.some((d) => can(c, d)));
        if (cells.length !== digits.length) continue;
        const others = DIGITS.filter((d) => !digits.includes(d));
        const step: HintStep = { technique: 'hidden subset', units: [unit], clears: [], cells, digits };
        if (pattern(step, outside(UNITS[unit], cells, digits), cells.flatMap((c) => others.map((d): Mark => [c, d])))) any = true;
      }
    }
    return any;
  };

  /** A number with the same two places in two lines, and so nowhere else in the two lines that cross there. */
  const xWing = (): boolean => {
    let any = false;
    for (const [from, to, across] of [[0, 9, colOf], [9, 0, rowOf]] as const) {
      for (const d of DIGITS) {
        for (let a = from; a < from + 9; a++) {
          for (let b = a + 1; b < from + 9; b++) {
            if (placed(a, d) || placed(b, d)) continue;
            const here = places(a, d);
            const there = places(b, d);
            if (here.length !== 2 || there.length !== 2 || !here.every((c, n) => across(c) === across(there[n]))) continue;
            const cells = [...here, ...there];
            const clears = here.map((c) => to + across(c));
            const step: HintStep = { technique: 'x-wing', units: [a, b], clears, cells, digits: [d] };
            const on = [a, b].flatMap((unit) => outside(UNITS[unit], cells, [d]));
            if (pattern(step, on, clears.flatMap((unit) => outside(UNITS[unit], cells, [d])))) any = true;
          }
        }
      }
    }
    return any;
  };

  /** The settled number with the shortest way to it. */
  const nearest = (wanted: (digit: number) => boolean): Hint | null => {
    const [goal] = goals.filter(({ digit }) => wanted(digit)).sort((a, b) => a.by.rests.size - b.by.rests.size);
    if (goal === undefined) return null;
    const [first] = [...goal.by.rests]
      .map((n) => steps[n])
      .filter((step) => step.rests.size === 1)
      .sort((a, b) => RANK.indexOf(a.technique) - RANK.indexOf(b.technique));
    return { cell: goal.cell, digit: goal.digit, held: held.has(goal.digit), steps: goal.by.rests.size, first };
  };

  // The harder techniques come in only where the easier ones settle no number the player holds.
  do {
    singles();
    const mine = nearest((digit) => held.has(digit));
    if (mine !== null) return mine;
  } while (locked() || nakedSubset() || hiddenSubset() || xWing());
  return nearest(() => true);
}
