import { exportBackup, importBackup, jokerBank, PALETTES, saveSettings, unlockedCardBacks } from '../game/storage.ts';
import type { CardBack, JokerAid, Palette, Side, Theme } from '../game/storage.ts';
import { buildStamp, el, many } from '../kit/dom.ts';
import { openBackup, saveFile } from '../kit/stored.ts';
import { confirmDialog, openOverlay, toast } from '../kit/panels.ts';
import { askForUpdate } from '../kit/updates.ts';
import type { AppContext } from './app-context.ts';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'night', label: 'Night' },
  { value: 'contrast', label: 'High contrast' },
];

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

interface Option<T extends string> {
  value: T;
  label: string;
  /** A small picture of the choice, before its name. */
  chip?: HTMLElement;
}

/**
 * A row of buttons where exactly one is on. `paint` is for when something
 * other than a tap on the row changes what it should show.
 */
function picker<T extends string>(
  options: Option<T>[],
  current: () => T,
  choose: (value: T) => void,
  opts: { class?: string; disabled?: (value: T) => boolean } = {},
): { node: HTMLElement; paint: () => void } {
  const buttons = options.map((option) => {
    const button = el('button', { class: 'btn', type: 'button' }, option.chip, option.label);
    button.addEventListener('click', () => {
      choose(option.value);
      paint();
    });
    return { button, value: option.value };
  });
  const paint = (): void => {
    for (const { button, value } of buttons) {
      const on = current() === value;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
      button.disabled = opts.disabled?.(value) ?? false;
    }
  };
  paint();
  return { node: el('div', { class: `tabs ${opts.class ?? ''}`.trim() }, ...buttons.map((b) => b.button)), paint };
}

/** A labelled row whose control sits underneath rather than beside it. */
const stacked = (title: string, detail: HTMLElement | string | null, control: HTMLElement): HTMLElement =>
  el(
    'div',
    { class: 'setting stacked' },
    el('span', { class: 'label' }, title, typeof detail === 'string' ? el('small', {}, detail) : detail),
    control,
  );

/**
 * Two sections, in the same order and under the same names as the other
 * DanDoku games: Game for how a deal plays, Display for how it looks and what
 * the device does. The rows are built once and swapped in and out.
 */
export function openSettings(ctx: AppContext): void {
  openOverlay((close) => {
    const { settings } = ctx;

    const toggle = (label: string, hint: string, get: () => boolean, set: (v: boolean) => void): HTMLElement => {
      const sw = el('span', { class: `switch ${get() ? 'on' : ''}`.trim() });
      const row = el(
        'div',
        // Spelled out: a plain false would leave the attribute off altogether.
        { class: 'setting', role: 'switch', 'aria-checked': String(get()), tabindex: 0 },
        el('span', { class: 'label' }, label, el('small', {}, hint)),
        sw,
      );
      const flip = (): void => {
        set(!get());
        saveSettings(settings);
        sw.classList.toggle('on', get());
        row.setAttribute('aria-checked', String(get()));
      };
      row.addEventListener('click', flip);
      row.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          flip();
        }
      });
      return row;
    };

    // ------------------------------------------------------------------ game

    const bank = jokerBank();
    if (settings.jokerSpend > bank) {
      settings.jokerSpend = bank;
      saveSettings(settings);
    }
    const spendNote = el('small', {});
    const less = el('button', { class: 'btn', type: 'button', 'aria-label': 'Use one fewer joker' }, '−');
    const count = el('span', { class: 'btn on', 'aria-live': 'polite' });
    const more = el('button', { class: 'btn', type: 'button', 'aria-label': 'Use one more joker' }, '+');
    const spend = (change: number): void => {
      settings.jokerSpend += change;
      saveSettings(settings);
      paintSpend();
    };
    const paintSpend = (): void => {
      less.disabled = settings.jokerSpend === 0;
      more.disabled = settings.jokerSpend >= bank;
      count.textContent = String(settings.jokerSpend);
      spendNote.textContent = bank === 0 ? 'None banked yet.' : `${bank} banked, ${settings.jokerSpend} for your next new deal.`;
    };
    less.addEventListener('click', () => spend(-1));
    more.addEventListener('click', () => spend(1));
    paintSpend();

    const jokerAid = picker(
      JOKER_AID,
      () => settings.jokerAid,
      (value) => {
        settings.jokerAid = value;
        saveSettings(settings);
      },
    );

    const exportData = el('button', { class: 'btn', type: 'button' }, 'Export data');
    exportData.addEventListener('click', () => {
      saveFile('solduku-backup.json', exportBackup());
      toast('Backup downloaded');
    });

    const file = el('input', { type: 'file', accept: 'application/json,.json' });
    file.hidden = true;
    file.addEventListener('change', () => {
      const chosen = file.files?.[0];
      file.value = '';
      if (!chosen) return;
      openBackup(chosen, 'solduku', 'Solduku', importBackup).then(
        ({ history, saves, damaged }) => {
          close();
          ctx.reload();
          const restored = `Restored ${many(history, 'deal')} and ${many(saves, 'saved game')}.`;
          if (damaged === 0) toast(restored);
          else toast(`${restored} ${many(damaged, 'saved game')} ${damaged === 1 ? 'was' : 'were'} damaged and left out.`, 6000);
        },
        (error: Error) => toast(error.message, 5000),
      );
    });
    const importData = el('button', { class: 'btn', type: 'button' }, 'Import data');
    importData.addEventListener('click', () =>
      confirmDialog('Replace your local progress and saved games with a backup file?', () => file.click(), 'Choose file'),
    );

    const update = el('button', { class: 'btn', type: 'button' }, 'Check for updates');
    update.addEventListener('click', () => void askForUpdate(update, toast));

    const gameRows = [
      stacked('Use banked jokers', spendNote, el('div', { class: 'tabs' }, less, count, more)),
      stacked('Joker aid', 'New deals only: Assist adds 1 or 2 jokers, Generous 2 or 3.', jokerAid.node),
      toggle(
        'Highlight legal cells',
        'Tints every cell the selected card can go in.',
        () => settings.highlightLegal,
        (v) => {
          settings.highlightLegal = v;
          ctx.refreshBoard();
        },
      ),
      toggle(
        'Preview safe moves',
        'Green keeps the deal winnable, red ends it.',
        () => settings.showSafeMoves,
        (v) => {
          settings.showSafeMoves = v;
          ctx.refreshBoard();
        },
      ),
      toggle(
        'Warn when the grid dies',
        'Tells you when a move makes the deal unwinnable.',
        () => settings.warnDeadGrid,
        (v) => {
          settings.warnDeadGrid = v;
          ctx.refreshBoard();
        },
      ),
      stacked(
        'Your data',
        'Everything the game has saved here, as a file you keep.',
        el('div', { class: 'tabs' }, exportData, importData, file),
      ),
      stacked(
        'This app',
        `${buildStamp()}. This asks the site now, and restarts the app if there is a new version.`,
        el('div', { class: 'tabs' }, update),
      ),
    ];

    // --------------------------------------------------------------- display

    const tableNote = el('small', {});
    const table = picker<Palette>(
      PALETTES.map(({ value, label }) => ({ value, label, chip: el('span', { class: `table-chip ${value}` }) })),
      () => settings.palette,
      (value) => {
        settings.palette = value;
        saveSettings(settings);
        ctx.applyTheme();
      },
      // High contrast is tuned for legibility and has no table of its own.
      { class: 'tables', disabled: () => settings.theme === 'contrast' },
    );
    const paintTable = (): void => {
      table.paint();
      tableNote.textContent = settings.theme === 'contrast' ? 'High contrast has its own colours.' : '';
    };
    paintTable();

    const theme = picker(
      THEMES,
      () => settings.theme,
      (value) => {
        ctx.setTheme(value);
        paintTable();
      },
      { class: 'by-word' },
    );

    const unlocked = new Set(unlockedCardBacks());
    const cardBack = picker(
      CARD_BACKS.map(({ value, label }) => ({ value, label: unlocked.has(value) ? label : 'Locked' })),
      () => settings.cardBack,
      (value) => {
        settings.cardBack = value;
        saveSettings(settings);
        ctx.applyTheme();
      },
      { disabled: (value) => !unlocked.has(value) },
    );

    /** Left or right, and the page shows it at once, in the middle of a deal too. */
    const sidePicker = (left: string, right: string, key: 'landscapeSide' | 'deckSide'): HTMLElement =>
      picker<Side>(
        [
          { value: 'left', label: left },
          { value: 'right', label: right },
        ],
        () => settings[key],
        (value) => {
          settings[key] = value;
          saveSettings(settings);
          ctx.applyTheme();
        },
      ).node;

    const displayRows = [
      stacked('Theme', null, theme.node),
      stacked('Table', tableNote, table.node),
      stacked('Card back', 'Royal unlocks after 5 wins, Aurora after a Gold trophy.', cardBack.node),
      stacked('Cards side in landscape', 'When the cards are beside the board.', sidePicker('Left', 'Right', 'landscapeSide')),
      stacked('Card orientation', null, sidePicker('Deck left', 'Deck right', 'deckSide')),
      toggle(
        'Show the timer',
        'The clock keeps running either way.',
        () => settings.showTimer,
        (v) => {
          settings.showTimer = v;
          ctx.refreshBoard();
        },
      ),
      toggle(
        'Keep the screen awake',
        'While a deal is open.',
        () => settings.keepAwake,
        (v) => {
          settings.keepAwake = v;
          ctx.applyWakeLock();
        },
      ),
    ];

    // -------------------------------------------------------------- sections

    let section: 'game' | 'display' = 'game';
    const list = el('div', { class: 'settings-rows' });
    const drawList = (): void => list.replaceChildren(...(section === 'game' ? gameRows : displayRows));
    const sections = picker(
      [
        { value: 'game', label: 'Game' },
        { value: 'display', label: 'Display' },
      ],
      () => section,
      (value) => {
        section = value;
        drawList();
      },
      { class: 'section-tabs' },
    );
    drawList();

    const done = el('button', { class: 'btn primary wide', type: 'button' }, 'Done');
    done.addEventListener('click', close);
    return el(
      'div',
      { class: 'panel' },
      el('h2', {}, 'Settings'),
      sections.node,
      list,
      el('div', { class: 'panel-footer' }, done),
    );
  });
}
