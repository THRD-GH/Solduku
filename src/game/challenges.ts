import type { Level, PuzzleId } from '../core/types.ts';
import { formatPuzzleId } from '../core/types.ts';
import { POOL_SIZE } from './storage.ts';
import type { History } from './storage.ts';

/** One deal for everybody, for a day or for a week, with a score to reach. */
export interface Challenge {
  label: 'Daily' | 'Weekly';
  id: PuzzleId;
  target: number;
}

/** Days since 1 January 1970 by the player's own calendar, so a day ends at their midnight. */
const dayNumber = (now: Date): number => Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000;

/** Weeks from Monday to Sunday. Day 0 was a Thursday, three days after a Monday. */
const weekNumber = (now: Date): number => Math.floor((dayNumber(now) + 3) / 7);

const challenge = (label: Challenge['label'], step: number, seed: number): Challenge => {
  const level = ((step % 6) + 1) as Level;
  return { label, id: { level, number: (seed % POOL_SIZE) + 1 }, target: 120 + level * 20 };
};

/** The daily and the weekly deal of this moment. */
export function challenges(now = new Date()): Challenge[] {
  const day = dayNumber(now);
  const week = weekNumber(now);
  return [challenge('Daily', day, day * 37), challenge('Weekly', week + 2, week * 77)];
}

/** Whether the best score of that deal has reached the target. */
export const targetReached = (history: History, { id, target }: Challenge): boolean =>
  (history[formatPuzzleId(id)]?.bestScore ?? 0) >= target;
