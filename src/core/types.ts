/** Difficulty is a 1..6 star level, graded by the solving techniques the
 *  underlying sudoku demands — the same ladder idea as the killer app. */
export type Level = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Kept for the solver core, which understands groups of cells with a known
 * sum. Solduku itself builds none — a classic grid's constraints are its rows,
 * columns and boxes, so the cage list handed to the solver is always empty.
 */
export interface Cage {
  /** Cell indices 0..80, ascending. cells[0] is the label cell (top-left-most). */
  cells: number[];
  sum: number;
}

/** One card of the deal. Suits are 0..3 (♠ ♥ ♦ ♣); the joker is digit 0. */
export interface Card {
  digit: number;
  suit: number;
  /** Which jester a joker wears. Absent on every numbered card. */
  variant?: number;
}

export const JOKER_SUIT = -1;
export const isJoker = (card: Card): boolean => card.digit === 0;

/** How many different jesters a deal can deal out before repeating one. */
export const JOKER_VARIANTS = 4;

export const jokerVariant = (card: Card): number =>
  ((card.variant ?? 0) % JOKER_VARIANTS + JOKER_VARIANTS) % JOKER_VARIANTS;

export const SUIT_GLYPHS = ['♠', '♥', '♦', '♣'];
/** Hearts and diamonds are the red suits, as on a real deck. */
export const isRedSuit = (suit: number): boolean => suit === 1 || suit === 2;

/**
 * What a digit is called *on a card*. The 1 is the ace, as in any deck.
 *
 * Only card faces use this. The grid underneath is a sudoku, and its printed
 * givens stay plain digits 1-9 — the letter belongs to the deck, not to the
 * puzzle.
 */
export const rankLabel = (digit: number): string => (digit === 1 ? 'A' : String(digit));

export interface Puzzle {
  /** 81 digits, 0 where the deck has to fill the cell. */
  givens: number[];
  /** 81 digits, 1..9 — the unique solution of the givens. */
  solution: number[];
  /** Cards for the open cells, already shuffled — drawn front to back. */
  deck: Card[];
  /** Jokers held in the separate joker pile, not mixed into the number deck. */
  jokerCount?: number;
  /** Level this puzzle was generated for. */
  difficulty: Level;
  seed: number;
  /** Achieved rung 0..5 (see difficultyScore) — may differ from the ask. */
  rating: number;
}

/** Stable puzzle identifier, displayed as "SL3-10". Deals are deterministic:
 *  the same level and number always give the same givens and deck order. */
export interface PuzzleId {
  level: Level;
  number: number;
}

export const formatPuzzleId = (id: PuzzleId): string => `${id.level}-${id.number}`;

/**
 * The same id as the player sees it, SL for Solduku. Only for showing: the plain
 * form is what keys a save and a history entry, and what stands in a shared link.
 */
export const displayPuzzleId = (id: PuzzleId): string => `SL${formatPuzzleId(id)}`;
