import type { Level, PuzzleId } from '../core/types.ts';
import type { History, Settings } from '../game/storage.ts';
import type { Theme } from '../kit/theme.ts';

/** What the screens are allowed to ask of the app shell. */
export interface AppContext {
  settings: Settings;
  history: History;
  /** Change the theme, wherever it was chosen. */
  setTheme(theme: Theme): void;
  applyTheme(): void;
  /** Take or drop the screen wake lock, after the setting changes. */
  applyWakeLock(): void;
  /** Repaint the board in place, e.g. after a highlighting setting changes. */
  refreshBoard(): void;
  /** Re-read locally stored data after restoring a backup. */
  reload(): void;
  goMenu(): void;
  /** The deal won last, while it can still be looked at again. */
  readonly finishedDeal: PuzzleId | null;
  openFinishedDeal(): void;
  /** A compact first-time explanation, also available from Help. */
  openIntro(): void;
  openHelp(): void;
  openSettings(): void;
  openProgress(): void;
  /** The scoring table and tips — with live flush prospects mid-deal. */
  openScoring(): void;
  playPuzzle(id: PuzzleId): void;
  playRandom(level: Level): void;
}
