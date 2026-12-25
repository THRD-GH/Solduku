import './kit/updates.css';
import './style.css';
import type { Level, PuzzleId } from './core/types.ts';
import { formatPuzzleId } from './core/types.ts';
import { callOff, getPuzzle, prepare } from './game/generate.ts';
import { deckWithJokers, JOKER_AID_EXTRA, LEVEL_CONFIG } from './core/classic.ts';
import { registerServiceWorker } from './kit/updates.ts';
import { clearPayloadFromHash, moveHouse, payloadInHash, unpackGames } from './game/transfer.ts';
import { keepScreenAwake } from './kit/wakelock.ts';
import { Game } from './game/state.ts';
import {
  clearPuzzleLink,
  exportBackup,
  holdsSaveOf,
  jokerBank,
  linkedPuzzle,
  loadHistory,
  loadSaveFor,
  loadSettings,
  menuMark,
  mergeBackup,
  saveSettings,
  spendJokers,
  unplayedNumbers,
} from './game/storage.ts';
import type { History, SavedGame, Settings, Theme } from './game/storage.ts';
import { themeAttribute } from './game/storage.ts';
import { clear, el } from './kit/dom.ts';
import { showTheme, start } from './kit/page.ts';
import { askToKeep, whenNotStored } from './kit/stored.ts';
import { buildMenu } from './ui/menu.ts';
import { openHelp } from './ui/help.ts';
import { openIntro } from './ui/intro.ts';
import { openScoring } from './ui/scoring.ts';
import { closeTopOverlay, onOverlayClose, onOverlayOpen, openOverlay, overlaysOpen, toast } from './ui/overlay.ts';
import { PlayScreen } from './ui/play.ts';
import { openSettings } from './ui/settings.ts';
import { expectSecondTap } from './ui/pointer.ts';
import { paintThemeToggles } from './ui/theme-toggle.ts';
import { openProgress } from './ui/progress.ts';
import type { AppContext } from './ui/app-context.ts';

/**
 * The browser chrome colour, for the PWA title bar. Read from the page once
 * the theme is on the root element, so it can never drift from the stylesheet
 * the way a hand-copied hex does.
 */
function chromeColour(): string {
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  return bg === '' ? '#f2efe6' : bg;
}

class App implements AppContext {
  settings: Settings = loadSettings();
  history: History = loadHistory();

  private root: HTMLElement;
  private play: PlayScreen | null = null;
  /**
   * The deal won last, screen and all, so that it can be looked at again from
   * the main page. Only in memory: it goes when another deal is on the table,
   * when it is restarted, and when a backup replaces the stored games.
   */
  private won: PlayScreen | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.applyTheme();

    this.guardBackButton();
    // An open panel has the keyboard to itself.
    document.addEventListener('keydown', (e) => {
      if (overlaysOpen() === 0) this.play?.handleKey(e);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.play?.pause();
      else this.shownAgain();
      this.applyWakeLock();
    });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) this.shownAgain();
    });
    // Another copy of the game, in a window beside this one, has written something.
    window.addEventListener('storage', (e) => {
      if (document.hidden) return;
      if (this.play === null) this.refreshMenu();
      else if (holdsSaveOf(e.key, this.play.game.id)) this.play.takeIn();
    });

    // A shared link names a deal outright; honour it instead of the menu.
    const linked = linkedPuzzle();
    clearPuzzleLink();

    this.goMenu();
    if (linked !== null) this.playPuzzle(linked);
    else if (!this.settings.introSeen) this.openIntro();
  }

  /** The game may be open twice, and have been played in the other copy meanwhile. */
  private shownAgain(): void {
    if (this.play) this.play.takeIn();
    else this.refreshMenu();
  }

  /** What was stored when the main page was drawn. */
  private drawnFrom = '';
  /** The main page is out of date, and waits for the panel over it to close. */
  private menuStale = false;

  /** Draw a main page left open again if the other copy has won, begun or removed a deal. */
  private refreshMenu(): void {
    if (menuMark() === this.drawnFrom) return;
    if (overlaysOpen() > 0) this.menuStale = true;
    else this.goMenu();
  }

  /**
   * Installed as a PWA there is no browser chrome, so the phone's back gesture
   * is the only back there is — and by default it leaves the app entirely,
   * mid-deal. One history entry is kept while anything other than the bare menu
   * is on screen, and going back spends it: the top panel closes, or the menu
   * comes back. Only from the bare menu does back leave.
   *
   * "While", not "since": the entry is let go the moment it stops being wanted,
   * however that happened. A panel closed by its own button used to leave the
   * entry standing, and the press that should have left the app was spent
   * redrawing the menu over itself.
   */
  private guarded = false;

  /**
   * A back() this app asked for itself, to spend the entry it was holding. The
   * popstate it causes is not somebody pressing back, and must not be read as
   * one.
   */
  private spending = false;

  /** The bare menu wants no entry; a deal does, and so does any panel. */
  private onMenu = false;

  private guardBackButton(): void {
    onOverlayOpen(() => this.armBack());
    onOverlayClose(() => this.syncGuard());
    window.addEventListener('popstate', () => {
      // Our own doing, and already acted on before it was asked for.
      if (this.spending) {
        this.spending = false;
        return;
      }
      if (closeTopOverlay()) {
        // The panel took the press. Whether another entry is wanted for what is
        // underneath depends on what that is, and the close hook has just asked.
        this.guarded = false;
        return;
      }
      if (!this.guarded) return;
      // The press spent the entry, and the menu wants none.
      this.guarded = false;
      this.goMenu();
    });
  }

  private armBack(): void {
    if (this.guarded) return;
    // Whatever became of the last back() we asked for, this is a fresh entry
    // and the next popstate belongs to whoever presses back.
    this.spending = false;
    history.pushState({ sd: 'back' }, '');
    this.guarded = true;
  }

  private guardWanted(): boolean {
    return !this.onMenu || overlaysOpen() > 0;
  }

  /**
   * Match the entry we hold to the screen, once the dust has settled.
   *
   * Deferred by a microtask because closing a panel is so often the first half
   * of going somewhere: the win panel closes and then deals the next one.
   * Judged at the moment of the close, that would spend the entry and at once
   * push another, and since back() only takes effect on the next turn of the
   * loop, it would land on the entry just pushed and quietly take it away.
   */
  private syncQueued = false;
  private syncGuard(): void {
    if (this.syncQueued) return;
    this.syncQueued = true;
    queueMicrotask(() => {
      this.syncQueued = false;
      if (this.menuStale && this.onMenu && overlaysOpen() === 0) this.goMenu();
      if (this.guardWanted()) this.armBack();
      else if (this.guarded) {
        this.guarded = false;
        this.spending = true;
        history.back();
      }
    });
  }

  /**
   * The one way the theme changes, from the button on the bar or from Settings,
   * so the dark theme to return to is remembered and the button shows the right
   * icon either way.
   */
  setTheme(theme: Theme): void {
    this.settings.theme = theme;
    if (theme !== 'day') this.settings.darkTheme = theme;
    saveSettings(this.settings);
    this.applyTheme();
    paintThemeToggles(this.settings);
  }

  applyTheme(): void {
    const theme = themeAttribute(this.settings.theme, this.settings.palette);
    // On the page first, because the colour is read from it.
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.cardBack = this.settings.cardBack;
    document.documentElement.dataset.beside = this.settings.landscapeSide;
    document.documentElement.dataset.deck = this.settings.deckSide;
    showTheme(theme, chromeColour());
  }

  /** Only worth holding while a deal is open. */
  applyWakeLock(): void {
    const playing = this.play !== null && !this.play.isPaused && !this.play.lookedAtAgain;
    keepScreenAwake(this.settings.keepAwake && playing && !document.hidden);
  }

  refreshBoard(): void {
    this.play?.render();
  }

  reload(): void {
    this.settings = loadSettings();
    this.applyTheme();
    this.leaveDeal();
    this.won = null;
    this.goMenu();
  }

  /** Close the deal on screen, which also saves it. A finished one is kept to look at. */
  private leaveDeal(): void {
    if (this.play === null) return;
    this.play.leave();
    this.won = this.play.finished ? this.play : null;
    this.play = null;
  }

  get finishedDeal(): PuzzleId | null {
    return this.won?.game.id ?? null;
  }

  openFinishedDeal(): void {
    if (this.won === null) return;
    this.won.comeBack();
    this.show(this.won);
  }

  private mount(node: HTMLElement): void {
    this.leaveDeal();
    this.applyWakeLock();
    clear(this.root);
    this.root.append(node);
  }

  /**
   * The menu is put up here and now, whoever asked for it, and the history entry
   * is settled afterwards. Waiting for a popstate to do it made the button only
   * as reliable as the back() underneath it.
   */
  goMenu(): void {
    this.ticket += 1;
    const redrawn = this.onMenu;
    this.onMenu = true;
    // The deal being left saves itself first. The menu is built from what is
    // stored, and would otherwise not offer the deal the player has just left.
    this.leaveDeal();
    this.history = loadHistory();
    this.drawnFrom = menuMark();
    this.menuStale = false;
    this.mount(buildMenu(this));
    this.syncGuard();
    if (!redrawn) expectSecondTap();
  }

  openHelp(): void {
    openHelp(this);
  }

  openIntro(): void {
    openIntro(() => {
      this.settings.introSeen = true;
      saveSettings(this.settings);
    });
  }

  openSettings(): void {
    openSettings(this);
  }

  openProgress(): void {
    openProgress(this);
  }

  openScoring(): void {
    openScoring(this.play?.game ?? null);
  }

  /** The deal made in advance, to be the next one dealt from its level. */
  private nextUp: PuzzleId | null = null;

  /** Choose the one after this, and make it while this one is being played. */
  private prepareNext(id: PuzzleId): void {
    const pool = unplayedNumbers(this.history, id.level).filter((n) => n !== id.number);
    this.nextUp = pool.length === 0 ? null : { level: id.level, number: pool[Math.floor(Math.random() * pool.length)] };
    if (this.nextUp !== null) void prepare(this.nextUp);
  }

  playRandom(level: Level): void {
    this.history = loadHistory();
    const pool = unplayedNumbers(this.history, level);
    if (pool.length === 0) {
      toast('Every deal in this level has been played');
      return;
    }
    // It may have been played since, by its number or in another copy of the game.
    const ready = this.nextUp?.level === level && pool.includes(this.nextUp.number) ? this.nextUp : null;
    this.playPuzzle(ready ?? { level, number: pool[Math.floor(Math.random() * pool.length)] });
  }

  /** Which deal is being waited for. One that nobody waits for any more is not opened. */
  private ticket = 0;

  playPuzzle(id: PuzzleId): void {
    const mine = ++this.ticket;
    // Every deal keeps its own save, so opening one you have started carries
    // on from where you left it. Restart is there for starting over.
    const saved = loadSaveFor(id);
    if (saved) {
      this.resume(saved);
      return;
    }

    // The higher belts take seconds to make. Cancel, the shade around the panel,
    // Escape and the browser's Back all call it off.
    const close = openOverlay(
      (dismiss) => {
        const cancel = el('button', { class: 'btn wide' }, 'Cancel');
        cancel.addEventListener('click', dismiss);
        return el(
          'div',
          { class: 'panel won' },
          el('div', { class: 'spinner' }),
          el('h2', {}, `Dealing ${formatPuzzleId(id)}`),
          el('p', { class: 'summary' }, 'Making a grid with exactly one solution.'),
          cancel,
        );
      },
      {
        onClose: () => {
          this.ticket += 1;
          callOff();
        },
      },
    );

    void getPuzzle(id)
      .then((puzzle) => {
        if (mine !== this.ticket) return;
        close();
        if (puzzle === null) return;
        // Begun in another copy of the game while this one was making it.
        const begun = loadSaveFor(id);
        if (begun) {
          this.resume(begun);
          return;
        }
        const aid = this.settings.jokerAid;
        const spend = Math.min(this.settings.jokerSpend, jokerBank());
        if (spend > 0) spendJokers(spend);
        if (this.settings.jokerSpend !== 0) {
          this.settings.jokerSpend = 0;
          saveSettings(this.settings);
        }
        const aidJokers = aid === 'off' ? 0 : JOKER_AID_EXTRA[aid][id.level];
        const adjusted = {
          ...puzzle,
          // Normal number cards always stay in the deck. Jokers are drawn
          // from their own visible pile, including any selected aids.
          deck: deckWithJokers(puzzle, 0),
          jokerCount: LEVEL_CONFIG[id.level].jokers + aidJokers + spend,
        };
        this.startGame(new Game(id, adjusted), spend > 0);
        this.prepareNext(id);
      })
      .catch((err: unknown) => {
        if (mine !== this.ticket) return;
        close();
        toast(err instanceof Error ? err.message : 'Could not deal that puzzle');
      });
  }

  private resume(saved: SavedGame): void {
    this.startGame(new Game(saved.id, saved.puzzle, saved));
  }

  private startGame(game: Game, spent = false): void {
    this.leaveDeal();
    this.show(new PlayScreen(this, game, spent));
    this.won = null;
  }

  private show(screen: PlayScreen): void {
    this.onMenu = false;
    this.armBack();
    clear(this.root);
    this.play = screen;
    this.root.append(screen.root);
    this.applyWakeLock();
    expectSecondTap();
  }
}

/** The address Solduku was first published at, and the home it now has. */
const OLD_HOST = 'thrd-gh.github.io';
const NEW_HOME = 'https://dandoku.com/solduku/';

const host = document.querySelector<HTMLElement>('#app');

async function boot(root: HTMLElement): Promise<void> {
  // Games arriving from the old address are taken in before anything reads
  // storage, so the menu opens on the history that has just landed.
  const carried = payloadInHash(window.location.hash);
  let landed: { history: number; saves: number } | null = null;
  let damaged = '';
  if (carried) {
    clearPayloadFromHash();
    try {
      landed = mergeBackup(await unpackGames(carried));
    } catch (err) {
      damaged = err instanceof Error ? err.message : 'Those saved games could not be read.';
    }
  }

  // thrd-gh.github.io is retired, so this visit is sent on with the saves in
  // the link. Anywhere else — dandoku.com, or a dev server — this does
  // nothing at all, which is why the same build can be served at both
  // addresses without the new one sending people back to itself.
  if (await moveHouse({ from: OLD_HOST, to: NEW_HOME, carry: exportBackup })) return;

  whenNotStored((words) => toast(words, false, 6000));
  askToKeep();
  start(() => new App(root));

  if (damaged) {
    toast(damaged);
  } else if (landed && (landed.saves > 0 || landed.history > 0)) {
    const deals = landed.saves === 1 ? '1 unfinished deal' : `${landed.saves} unfinished deals`;
    toast(landed.saves > 0 ? `Your games moved with you: ${deals}` : 'Your scores moved with you');
  }
}

if (host) void boot(host);

registerServiceWorker({ later: 'btn', reload: 'btn primary' });
