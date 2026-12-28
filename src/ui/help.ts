import { QUEST_BONUS, RISK_BONUS } from '../core/scoring.ts';
import { el } from '../kit/dom.ts';
import { openOverlay } from '../kit/panels.ts';
import type { AppContext } from './app-context.ts';

/** The rules, short enough to read mid-deal. */
export function openHelp(ctx: AppContext): void {
  openOverlay((close) => {
    const done = el('button', { class: 'btn wide' }, 'Close');
    done.addEventListener('click', close);
    const other = (label: string, open: () => void): HTMLElement => {
      const button = el('button', { class: 'btn', type: 'button' }, label);
      button.addEventListener('click', () => {
        close();
        open();
      });
      return button;
    };
    return el(
      'div',
      { class: 'panel' },
      el('h2', {}, 'How to play'),
      el(
        'div',
        { class: 'tabs' },
        other('Quick start', () => ctx.openIntro()),
        other('Scoring', () => ctx.openScoring()),
      ),
      el(
        'p',
        {},
        'The grid starts with some numbers printed, called givens. It is a real sudoku with exactly one solution. ',
        'The other cells arrive as cards: each open cell of the solution is a card in the deck, shuffled.',
      ),
      el('h3', {}, 'Placing cards'),
      el(
        'p',
        {},
        'Tap a card, then tap a highlighted cell. A card may go anywhere its digit is legal: no repeat in the row, column or box. ',
        'A card can be legal and still be wrong. After a wrong one the deal may be impossible to finish.',
      ),
      el(
        'p',
        {},
        'Free cells park one card each, like FreeCell. The joker is the jester card, and it is fully wild: it can be played onto any empty cell and counts as whatever digit and suit the cell needs. Draw jokers from their own pile beside the free cells.',
      ),
      el('p', {}, 'Tap the draw pile beside your hand whenever you want to refill its open slots.'),
      el('p', {}, 'Hint gives you a cell and its number, for a card you hold whenever it can, and says how to see it. It plays nothing for you. Pause stops the clock and keeps the current deal ready until you continue.'),
      el('h3', {}, 'Scoring'),
      el(
        'ul',
        {},
        el('li', {}, '+1 for every card placed.'),
        el('li', {}, '+10 for completing a row, column or box.'),
        el(
          'li',
          {},
          '+12 per card when a completed unit is a flush: every card you played into it shares one suit (3 cards minimum; jokers count as any suit).',
        ),
        el('li', {}, `+${RISK_BONUS} more when the card that completes a row, column or box is played from a full hand.`),
        el('li', {}, `+${QUEST_BONUS} for the flush quest: once a deal, for the first flush in the suit the deal asks for. Scoring shows that suit during a deal.`),
      ),
      el(
        'p',
        {},
        'Tap the score bar for the full table, tips on scoring better, and which flushes are still alive on the board.',
      ),
      el('h3', {}, 'Winning and losing'),
      el(
        'p',
        {},
        'Fill the grid and the deal is won. If no card in your hand or free cells can be placed and you cannot draw any more, the deal is dead. Undo or restart.',
      ),
      el(
        'p',
        {},
        'Every deal is winnable: the deck holds exactly the digits the grid needs. What kills a deal is a legal placement that contradicts the one true solution. ',
        'By default the game flags that moment so you can undo at once: the deal number turns red and a warning appears. Turn the warning off in Settings to play blind.',
      ),
      el(
        'p',
        {},
        'Settings also lets you turn on safe-move previews and add joker help to new deals. Joker help adds to the separate joker pile; the number deck always keeps every card the solution needs.',
      ),
      el(
        'p',
        {},
        'The first win of each deal earns one single-use joker. Every tenth first win also earns a bonus free slot. Choose banked jokers for a new deal in Settings, or load them directly into the joker pile during play.',
      ),
      el('p', {}, 'During a deal, the Joker Bank and Bonus Slot piles show your balances. Tap the Joker Bank to load one into the Joker Pile, or tap the Bonus Slot pile to add an empty free cell.'),
      el('p', {}, 'In Settings, export a backup before moving devices or import one to restore your local progress, rewards, settings and parked games. “Check for updates” there asks the site for a new version.'),
      el('p', {}, 'The home screen keeps every unfinished deal. When more than one is waiting, tap “unfinished games” to choose exactly which one to resume.'),
      el('h3', {}, 'Levels'),
      el(
        'p',
        {},
        'Levels grade the sudoku underneath by the solving techniques it demands, from singles-only up to grids beyond the technique stack. ',
        'Harder levels also deal fewer givens, a smaller hand and fewer free cells.',
      ),
      el('h3', {}, 'Keyboard'),
      el(
        'ul',
        {},
        el('li', {}, '1 to 9 pick a card with that number from your hand, or from the free cells if the hand has none. A also picks an ace, and 0 or J a joker.'),
        el('li', {}, 'Z or U takes back a move, and so does Ctrl+Z. Y, Shift+Z, Ctrl+Y or Ctrl+Shift+Z puts it back. On a Mac, use Cmd instead of Ctrl.'),
        el('li', {}, 'S opens Scoring. Escape closes a panel, ends a pause, or lets go of the card you picked.'),
      ),
      el('div', { class: 'panel-footer' }, done),
    );
  });
}
