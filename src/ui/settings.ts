import { exportBackup, importBackup, jokerBank, PALETTES, saveSettings, unlockedCardBacks } from '../game/storage.ts';
import type { CardBack, JokerAid, Settings, Side } from '../game/storage.ts';
import { el, many } from '../kit/dom.ts';
import { openOverlay } from '../kit/panels.ts';
import { choice, dataRow, sections, settingRow, switchRow, updateRow } from '../kit/settings.ts';
import { THEMES } from '../kit/theme.ts';
import type { AppContext } from './app-context.ts';

const JOKER_AID: { value: JokerAid; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'assist', label: 'Assist' },
  { value: 'generous', label: 'Generous' },
];

const CARD_BACKS: { value: CardBack; label: string }[] = [
  { value: 'classic', label: 'Classic' },
  { value: 'royal', label: 'Royal' },
  { value: 'aurora', label: 'Aurora' },
];

/** The settings that are on or off. */
type Switch = 'highlightLegal' | 'showSafeMoves' | 'warnDeadGrid' | 'showTimer' | 'keepAwake';

/** Takes in a backup, and says what came with it in this game's own words. */
function restore(data: unknown): ReturnType<typeof importBackup> & { said: string } {
  const counts = importBackup(data);
  const { history, saves, damaged } = counts;
  const left = damaged === 0 ? '' : ` ${many(damaged, 'saved game')} ${damaged === 1 ? 'was' : 'were'} damaged and left out.`;
  return { ...counts, said: `Restored ${many(history, 'deal')} and ${many(saves, 'saved game')}.${left}` };
}

/** How many of the banked jokers go into the next new deal. */
function jokerRow(settings: Settings): HTMLElement {
  const bank = jokerBank();
  if (settings.jokerSpend > bank) {
    settings.jokerSpend = bank;
    saveSettings(settings);
  }
  const note = document.createTextNode('');
  const less = el('button', { class: 'btn', type: 'button', 'aria-label': 'Use one fewer joker' }, '−');
  const count = el('span', { class: 'btn on', 'aria-live': 'polite' });
  const more = el('button', { class: 'btn', type: 'button', 'aria-label': 'Use one more joker' }, '+');
  const paint = (): void => {
    less.disabled = settings.jokerSpend === 0;
    more.disabled = settings.jokerSpend >= bank;
    count.textContent = String(settings.jokerSpend);
    note.data = bank === 0 ? 'None banked yet.' : `${bank} banked, ${settings.jokerSpend} for your next new deal.`;
  };
  const spend = (change: number): void => {
    settings.jokerSpend += change;
    saveSettings(settings);
    paint();
  };
  less.addEventListener('click', () => spend(-1));
  more.addEventListener('click', () => spend(1));
  paint();
  return settingRow('Use banked jokers', note, el('div', { class: 'tabs' }, less, count, more));
}

/**
 * Two sections, in the same order and under the same names as the other
 * DanDoku games: Game for how a deal plays, Display for how it looks and what
 * the device does.
 */
export function openSettings(ctx: AppContext): void {
  openOverlay((close) => {
    const { settings } = ctx;
    const refreshBoard = (): void => ctx.refreshBoard();
    const applyTheme = (): void => ctx.applyTheme();

    /** Keeps what was chosen, and then shows it. */
    const set = <K extends keyof Settings>(key: K, value: Settings[K], show?: () => void): void => {
      settings[key] = value;
      saveSettings(settings);
      show?.();
    };
    const toggle = (title: string, detail: string, key: Switch, show: () => void): HTMLElement =>
      switchRow(title, detail, () => settings[key], () => set(key, !settings[key], show));

    // ------------------------------------------------------------------ game

    const gameRows = [
      jokerRow(settings),
      settingRow(
        'Joker aid',
        'New deals only: Assist adds 1 or 2 jokers, Generous 2 or 3.',
        choice(JOKER_AID, () => settings.jokerAid, (value) => set('jokerAid', value)),
      ),
      toggle('Highlight legal cells', 'Tints every cell the selected card can go in.', 'highlightLegal', refreshBoard),
      toggle('Preview safe moves', 'Green keeps the deal winnable, red ends it.', 'showSafeMoves', refreshBoard),
      toggle('Warn when the grid dies', 'Tells you when a move makes the deal unwinnable.', 'warnDeadGrid', refreshBoard),
      dataRow({
        app: 'solduku',
        name: 'Solduku',
        make: exportBackup,
        restore,
        restored: () => {
          close();
          ctx.reload();
        },
      }),
      updateRow(),
    ];

    // --------------------------------------------------------------- display

    /** High contrast is tuned for legibility and has no table of its own. */
    const tableRow = (): HTMLElement => {
      const contrast = settings.theme === 'contrast';
      const tables = choice(
        PALETTES.map(({ value, label }) => ({ value, label, picture: el('span', { class: `table-chip ${value}` }), disabled: contrast })),
        () => settings.palette,
        (value) => set('palette', value, applyTheme),
      );
      tables.classList.add('tables');
      return settingRow('Table', contrast ? 'High contrast has its own colours.' : null, tables);
    };

    const themes = choice(THEMES, () => settings.theme, (value) => {
      ctx.setTheme(value);
      const table = tableRow();
      displayRows[1].replaceWith(table);
      displayRows[1] = table;
    });
    themes.classList.add('by-word');

    const unlocked = new Set(unlockedCardBacks());
    const cardBacks = choice(
      CARD_BACKS.map(({ value, label }) => ({ value, label: unlocked.has(value) ? label : 'Locked', disabled: !unlocked.has(value) })),
      () => settings.cardBack,
      (value) => set('cardBack', value, applyTheme),
    );

    /** Left or right, and the page shows it at once, in the middle of a deal too. */
    const side = (left: string, right: string, key: 'landscapeSide' | 'deckSide'): HTMLElement =>
      choice<Side>(
        [
          { value: 'left', label: left },
          { value: 'right', label: right },
        ],
        () => settings[key],
        (value) => set(key, value, applyTheme),
      );

    const displayRows: HTMLElement[] = [
      settingRow('Theme', null, themes),
      tableRow(),
      settingRow('Card back', 'Royal unlocks after 5 wins, Aurora after a Gold trophy.', cardBacks),
      settingRow('Cards side in landscape', 'When the cards are beside the board.', side('Left', 'Right', 'landscapeSide')),
      settingRow('Card orientation', null, side('Deck left', 'Deck right', 'deckSide')),
      toggle('Show the timer', 'The clock keeps running either way.', 'showTimer', refreshBoard),
      toggle('Keep the screen awake', 'While a deal is open.', 'keepAwake', () => ctx.applyWakeLock()),
    ];

    const done = el('button', { class: 'btn primary wide', type: 'button' }, 'Done');
    done.addEventListener('click', close);
    return el(
      'div',
      { class: 'panel' },
      el('h2', {}, 'Settings'),
      sections({ Game: gameRows, Display: displayRows }),
      el('div', { class: 'panel-footer' }, done),
    );
  });
}
