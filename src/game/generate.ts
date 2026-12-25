import { generatePuzzle } from '../core/classic.ts';
import { formatPuzzleId } from '../core/types.ts';
import type { PuzzleId } from '../core/types.ts';
import { makingWith } from '../kit/making.ts';
import { cachePuzzle, cachedPuzzle } from './storage.ts';

/**
 * Generation digs every removal under a uniqueness proof, so a deal can take
 * a second or two at the hard levels. It happens on a worker and the UI shows
 * a spinner; results are cached, which makes replaying a number instant.
 */
export const { getPuzzle, prepare, callOff } = makingWith({
  start: () => new Worker(new URL('../worker/generate.worker.ts', import.meta.url), { type: 'module' }),
  name: formatPuzzleId,
  find: cachedPuzzle,
  keep: cachePuzzle,
  make: (id: PuzzleId) => generatePuzzle(id.level, id.number),
});
