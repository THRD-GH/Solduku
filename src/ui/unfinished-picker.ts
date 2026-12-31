import { LEVEL_CONFIG, LEVEL_NAMES } from '../core/classic.ts';
import { displayPuzzleId, formatPuzzleId } from '../core/types.ts';
import { allSaves, changeHistory, clearSaveFor, releasePuzzle } from '../game/storage.ts';
import type { SavedGame } from '../game/storage.ts';
import { el } from '../kit/dom.ts';
import { openOverlay } from '../kit/panels.ts';
import { unfinishedGames } from '../kit/unfinished.ts';
import type { AppContext } from './app-context.ts';

/** What goes, and what stays. */
function removePrompt({ id, initialJokers = 0, bankedJokers = 0, bonusSlots = 0 }: SavedGame, won: boolean): string {
  // Jokers that came with the deal may be from the bank or from Joker aid. The save does not say which.
  const helped = bankedJokers + bonusSlots > 0 || initialJokers > LEVEL_CONFIG[id.level].jokers;
  return [
    `Throw away ${displayPuzzleId(id)}? Its cards and its score go.`,
    ...(helped ? ['So do any banked jokers and bonus slots you put into it.'] : []),
    won ? 'Your best score stays.' : 'It can be dealt again later.',
  ].join(' ');
}

/**
 * Choose among every unfinished deal without losing any of their card state.
 * `onRemove` is for the page underneath, which counts them too.
 */
export function openUnfinishedPicker(ctx: AppContext, onRemove: () => void): void {
  openOverlay((close) => {
    const list = unfinishedGames(
      () =>
        allSaves().map((saved) => ({
          name: displayPuzzleId(saved.id),
          what: LEVEL_NAMES[saved.id.level],
          // When it was left is not shown: a small phone has no room for it.
          elapsedMs: saved.elapsedMs,
          done: `Score ${saved.score}`,
          question: removePrompt(saved, ctx.history[formatPuzzleId(saved.id)]?.finished ?? false),
          resume: () => {
            close();
            ctx.playPuzzle(saved.id);
          },
          discard: () => {
            clearSaveFor(saved.id);
            ctx.history = changeHistory((history) => releasePuzzle(history, saved.id));
          },
        })),
      (left) => {
        onRemove();
        if (left === 0) close();
      },
    );
    const done = el('button', { class: 'btn wide' }, 'Close');
    done.addEventListener('click', close);
    return el('div', { class: 'panel' }, el('h2', {}, 'Unfinished games'), list, el('div', { class: 'panel-footer' }, done));
  });
}
