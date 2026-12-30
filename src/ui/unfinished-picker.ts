import { LEVEL_CONFIG, LEVEL_NAMES } from '../core/classic.ts';
import { displayPuzzleId, formatPuzzleId } from '../core/types.ts';
import { allSaves, changeHistory, clearSaveFor, releasePuzzle } from '../game/storage.ts';
import type { SavedGame } from '../game/storage.ts';
import { el, formatTime, many } from '../kit/dom.ts';
import { confirmDialog, openOverlay } from '../kit/panels.ts';
import type { AppContext } from './app-context.ts';

/** What goes, and what stays. */
function removePrompt({ id, initialJokers = 0, bankedJokers = 0, bonusSlots = 0 }: SavedGame, won: boolean): string {
  // Jokers that came with the deal may be from the bank or from Joker aid. The save does not say which.
  const helped = bankedJokers + bonusSlots > 0 || initialJokers > LEVEL_CONFIG[id.level].jokers;
  return [
    `Remove ${displayPuzzleId(id)}? Its cards and its score go.`,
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
    const saves = allSaves();
    const rows = el('div', { class: 'unfinished-picker' });
    const summary = el('p', { class: 'summary' }, `Choose from ${saves.length} unfinished deals.`);

    for (const saved of saves) {
      const id = saved.id;
      const resume = el(
        'button',
        { class: 'statrow open', 'aria-label': `Resume ${displayPuzzleId(id)}` },
        el('span', {}, displayPuzzleId(id)),
        el('span', { class: 'when row-belt' }, LEVEL_NAMES[id.level]),
        el('span', { class: 'when' }, `Score ${saved.score}`),
        el('span', { class: 'when' }, formatTime(saved.elapsedMs)),
        el('span', { class: 'resume-label' }, 'Resume'),
      );
      resume.addEventListener('click', () => {
        close();
        ctx.playPuzzle(id);
      });
      const remove = el('button', {
        class: 'rowx',
        title: 'Remove this game',
        'aria-label': `Remove ${displayPuzzleId(id)}`,
      }, '×');
      const row = el('div', { class: 'unfinished-row' }, resume, remove);
      remove.addEventListener('click', () => {
        confirmDialog(
          removePrompt(saved, ctx.history[formatPuzzleId(id)]?.finished ?? false),
          () => {
            clearSaveFor(id);
            ctx.history = changeHistory((history) => releasePuzzle(history, id));
            row.remove();
            onRemove();
            const remaining = allSaves().length;
            if (remaining === 0) close();
            else summary.textContent = `Choose from ${many(remaining, 'unfinished deal')}.`;
          },
          'Remove game',
        );
      });
      rows.append(row);
    }

    const done = el('button', { class: 'btn wide' }, 'Close');
    done.addEventListener('click', close);
    return el(
      'div',
      { class: 'panel' },
      el('h2', {}, 'Unfinished games'),
      summary,
      rows,
      el('div', { class: 'panel-footer' }, done),
    );
  });
}
