import './kit/updates.css';
import './style.css';
import type { Level, PuzzleId } from './core/types.ts';
import { formatPuzzleId } from './core/types.ts';
import { getPuzzle, prefetch } from './game/generate.ts';
import { deckWithJokers, JOKER_AID_EXTRA, LEVEL_CONFIG } from './core/classic.ts';
import { registerServiceWorker } from './kit/updates.ts';
import { clearPayloadFromHash, moveHouse, payloadInHash, unpackGames } from './game/transfer.ts';
import { keepScreenAwake } from './kit/wakelock.ts';
import { Game } from './game/state.ts';
import {
  clearPuzzleLink,
  exportBackup,
  jokerBank,
  linkedPuzzle,
  loadHistory,
  loadSaveFor,
  loadSettings,
  markStarted,
  mergeBackup,
  saveHistory,
  saveSettings,
  spendJokers,
  unplayedNumbers,
} from './game/storage.ts';
import type { History, SavedGame, Settings, Theme } from './game/storage.ts';
import { themeAttribute } from './game/storage.ts';
import { clear, el, setThemeColour } from './kit/dom.ts';
import { buildMenu } from './ui/menu.ts';
import { openHelp } from './ui/help.ts';
import { openIntro } from './ui/intro.ts';
import { openScoring } from './ui/scoring.ts';
import { closeTopOverlay, onOverlayOpen, openOverlay, overlaysOpen, toast } from './ui/overlay.ts';
import { PlayScreen } from './ui/play.ts';
import { openSettings } from './ui/settings.ts';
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
      this.applyWakeLock();
    });

    // A shared link names a deal outright; honour it instead of the menu.
    const linked = linkedPuzzle();
    clearPuzzleLink();

    this.goMenu();
    if (linked !== null) this.playPuzzle(linked);
    else if (!this.settings.introSeen) this.openIntro();
  }

  /**
   * Installed as a PWA there is no browser chrome, so the phone's back gesture
   * is the only back there is — and by default it leaves the app entirely,
   * mid-deal. One history entry is kept while anything other than the menu is
   * on screen, and going back spends it: the top panel closes, or the menu
   * comes back. Only from the bare menu does back leave.
   */
  private guarded = false;

  private guardBackButton(): void {
    onOverlayOpen(() => this.armBack());
    window.addEventListener('popstate', () => {
      if (closeTopOverlay()) {
        // The panel took the press; arm another for what is underneath.
        this.guarded = false;
        this.armBack();
        return;
      }
      if (!this.guarded) return;
      this.guarded = false;
      this.goMenu(true);
    });
  }

  private armBack(): void {
    if (this.guarded) return;
    history.pushState({ sd: 'back' }, '');
    this.guarded = true;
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
    document.documentElement.dataset.theme = themeAttribute(this.settings.theme, this.settings.palette);
    document.documentElement.dataset.cardBack = this.settings.cardBack;
    setThemeColour(chromeColour());
  }

  /** Only worth holding while a deal is open. */
  applyWakeLock(): void {
    keepScreenAwake(this.settings.keepAwake && this.play !== null && !this.play.isPaused && !document.hidden);
  }

  refreshBoard(): void {
    this.play?.render();
  }

  reload(): void {
    this.settings = loadSettings();
    this.history = loadHistory();
    this.applyTheme();
    this.goMenu();
  }

  private mount(node: HTMLElement): void {
    this.play?.destroy();
    this.play = null;
    this.applyWakeLock();
    clear(this.root);
    this.root.append(node);
  }

  goMenu(fromBack = false): void {
    // Leaving by a button rather than the back gesture: spend the held entry
    // instead of stacking another — the popstate that follows mounts the menu.
    if (!fromBack && this.guarded) {
      history.back();
      return;
    }
    this.mount(buildMenu(this));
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

  playRandom(level: Level): void {
    const pool = unplayedNumbers(this.history, level);
    if (pool.length === 0) {
      toast('Every deal in this level has been played');
      return;
    }
    const number = pool[Math.floor(Math.random() * pool.length)];
    this.playPuzzle({ level, number });
  }

  playPuzzle(id: PuzzleId): void {
    // Every deal keeps its own save, so opening one you have started carries
    // on from where you left it. Restart is there for starting over.
    const saved = loadSaveFor(id);
    if (saved) {
      this.resume(saved);
      return;
    }

    const close = openOverlay(
      () =>
        el(
          'div',
          { class: 'panel won' },
          el('div', { class: 'spinner' }),
          el('h2', {}, `Dealing ${formatPuzzleId(id)}`),
          el('p', { class: 'summary' }, 'Digging the givens and proving one solution.'),
        ),
      { dismissable: false },
    );

    void getPuzzle(id)
      .then((puzzle) => {
        close();
        markStarted(this.history, id);
        saveHistory(this.history);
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
        this.startGame(new Game(id, adjusted));
        const pool = unplayedNumbers(this.history, id.level).filter((n) => n !== id.number);
        if (pool.length > 0) prefetch({ level: id.level, number: pool[0] });
      })
      .catch((err: unknown) => {
        close();
        toast(err instanceof Error ? err.message : 'Could not deal that puzzle');
      });
  }

  private resume(saved: SavedGame): void {
    this.startGame(new Game(saved.id, saved.puzzle, saved));
  }

  private startGame(game: Game): void {
    this.armBack();
    this.play?.destroy();
    clear(this.root);
    const screen = new PlayScreen(this, game);
    this.play = screen;
    this.root.append(screen.root);
    this.applyWakeLock();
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

  new App(root);

  if (damaged) {
    toast(damaged);
  } else if (landed && (landed.saves > 0 || landed.history > 0)) {
    const deals = landed.saves === 1 ? '1 unfinished deal' : `${landed.saves} unfinished deals`;
    toast(landed.saves > 0 ? `Your games moved with you: ${deals}` : 'Your scores moved with you');
  }
}

if (host) void boot(host);

registerServiceWorker({ later: 'btn', reload: 'btn primary' });
