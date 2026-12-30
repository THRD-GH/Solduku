import { LEVELS } from '../core/classic.ts';
import { CELLS } from '../core/grid.ts';
import type { Card, Level, Puzzle, PuzzleId } from '../core/types.ts';
import { formatPuzzleId } from '../core/types.ts';
import { read, write } from '../kit/stored.ts';
import type { TrophyTier } from '../core/scoring.ts';
import type { Move } from './state.ts';

const KEY = {
  settings: 'sd:v1:settings',
  history: 'sd:v1:history',
  rewards: 'sd:v1:rewards',
  /** The newest save already taken in from a link; see mergeBackup. */
  carried: 'sd:v1:carried',
  cache: 'sd:v1:cache',
} as const;

/** How many deals each level offers. Generation is unlimited; this just
 *  bounds the picker list so "unplayed deals" stays a meaningful set. */
export const POOL_SIZE = 500;

/** Time of day at the table, or the accessible set which overrides both. */
export type Theme = 'night' | 'day' | 'contrast';
export type DarkTheme = Exclude<Theme, 'day'>;

/**
 * Which table you are playing on. Kept separate from the time of day so each
 * one keeps its own daylight and lamplight, rather than doubling the list.
 */
export type Palette = 'newsprint' | 'baize' | 'claret' | 'midnight';

export const PALETTES: { value: Palette; label: string }[] = [
  { value: 'newsprint', label: 'Newsprint' },
  { value: 'baize', label: 'Baize' },
  { value: 'claret', label: 'Claret' },
  { value: 'midnight', label: 'Midnight' },
];

/** The value the stylesheet keys off: one attribute, so no theme outranks
 *  another and the accessible set can always have the last word. */
export const themeAttribute = (theme: Theme, palette: Palette): string =>
  theme === 'contrast' ? 'contrast' : `${palette}-${theme}`;
export type JokerAid = 'off' | 'assist' | 'generous';
export type CardBack = 'classic' | 'royal' | 'aurora';
export type { TrophyTier };
/** The legacy table only ever graded four tiers. */
type LegacyTier = 1 | 2 | 3 | 4;

/**
 * The old fixed bands, kept only to grade deals finished before trophies were
 * measured against the deal itself. Nothing new is scored against them.
 */
const LEGACY_TROPHY_TARGETS: Record<Level, Record<LegacyTier, number>> = {
  1: { 1: 320, 2: 400, 3: 475, 4: 550 },
  2: { 1: 335, 2: 415, 3: 500, 4: 600 },
  3: { 1: 340, 2: 430, 3: 525, 4: 625 },
  4: { 1: 340, 2: 440, 3: 525, 4: 610 },
  5: { 1: 340, 2: 440, 3: 475, 4: 550 },
  6: { 1: 340, 2: 440, 3: 460, 4: 525 },
};

export const TROPHY_NAMES = ['Unranked', 'Bronze', 'Silver', 'Gold', 'Diamond', 'Superstar'] as const;

/** Grades a score from before per-deal bands existed. */
export function legacyTrophyForScore(level: Level, score: number): TrophyTier {
  const target = LEGACY_TROPHY_TARGETS[level];
  if (score >= target[4]) return 4;
  if (score >= target[3]) return 3;
  if (score >= target[2]) return 2;
  if (score >= target[1]) return 1;
  return 0;
}

export type Side = 'left' | 'right';

export interface Settings {
  /** Time of day. 'contrast' is the accessible high-contrast set. */
  theme: Theme;
  /** What the night mode button brings back: the dark theme last in use, however it was chosen. */
  darkTheme: DarkTheme;
  /** Which table the game is played on. */
  palette: Palette;
  /** Tint every cell the selected card could legally go — the training wheels. */
  highlightLegal: boolean;
  /** Mark legal moves that have no winning continuation. */
  showSafeMoves: boolean;
  /** Extra wild cards for new deals; the amount scales with the level. */
  jokerAid: JokerAid;
  /** Banked jokers to add to the next newly dealt puzzle. */
  jokerSpend: number;
  cardBack: CardBack;
  /** The side of the board the cards and the tools stand on when they are beside it. */
  landscapeSide: Side;
  /** Which end of the hand the deck is at. The free cells with their piles and the tools go with it. */
  deckSide: Side;
  /** Hold a wake lock while a deal is open, so the screen stops dimming. */
  keepAwake: boolean;
  showTimer: boolean;
  /** Flag the placement that makes completing the sudoku impossible. */
  warnDeadGrid: boolean;
  /** Whether the first-time Quick Start has been shown. */
  introSeen: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  /* Newsprint by daylight: a printed puzzle page is what the game is, and it
     is the brighter of the two to open on. Night is one tap away in Theme. */
  theme: 'day',
  darkTheme: 'night',
  palette: 'newsprint',
  highlightLegal: true,
  showSafeMoves: false,
  jokerAid: 'off',
  jokerSpend: 0,
  cardBack: 'classic',
  landscapeSide: 'right',
  deckSide: 'right',
  keepAwake: true,
  showTimer: true,
  warnDeadGrid: true,
  introSeen: false,
};

export interface PuzzleRecord {
  /** Won at least once. */
  finished: boolean;
  /** Begun and thrown away, so that it can be dealt again. Means nothing on a won deal. */
  released: boolean;
  /** When it was first opened, so unfinished deals can be listed newest first. */
  startedAt?: number;
  bestScore?: number;
  bestAt?: number;
  bestTimeMs?: number;
  mostFlushes?: number;
  fewestAids?: number;
  /** Trophy earned on this deal, graded against the deal's own bands. Absent
   *  on records written before trophies were measured that way. */
  bestTrophy?: TrophyTier;
}

export type History = Record<string, PuzzleRecord>;

export interface SavedGame {
  id: PuzzleId;
  puzzle: Puzzle;
  /** Card placed per cell, null where empty or given. */
  placed: (Card | null)[];
  hand: Card[];
  free: (Card | null)[];
  /** Jokers still waiting in the separate joker pile. */
  jokerPile?: number;
  /** The pile size at the deal's start, used when restarting. */
  initialJokers?: number;
  questComplete?: boolean;
  riskBonuses?: number;
  usedBankedAid?: boolean;
  rescuedWithJoker?: boolean;
  /** Bank tokens spent into this deal, so a restart can keep them. */
  bankedJokers?: number;
  bonusSlots?: number;
  /** Cards drawn so far — the deck itself lives in the puzzle. */
  deckPos: number;
  score: number;
  scoredUnits: number[];
  flushUnits: number[];
  elapsedMs: number;
  /** Undo stack, so a refresh or a parked deal keeps its history.
   *  Absent in saves written before it was persisted. */
  moves?: Move[];
  /** When it was last written, so the newest can be resumed. */
  savedAt?: number;
}

/**
 * Settings as stored, with whatever they lack filled in. Those saved before the
 * night mode button have no dark theme in them, and a player on High contrast
 * must not be given Night by the default, so a dark theme in use always counts.
 */
function complete(stored: Partial<Settings>): Settings {
  const settings = { ...DEFAULT_SETTINGS, ...stored };
  if (settings.theme !== 'day') settings.darkTheme = settings.theme;
  else if (settings.darkTheme !== 'contrast') settings.darkTheme = 'night';
  if (settings.landscapeSide !== 'left') settings.landscapeSide = 'right';
  if (settings.deckSide !== 'left') settings.deckSide = 'right';
  return settings;
}

export const loadSettings = (): Settings => complete(read<Partial<Settings>>(KEY.settings, {}));
export const saveSettings = (s: Settings): void => void write(KEY.settings, s);

/** What the night mode button does next: day from either dark theme, and back to the one last in use. */
export const nextTheme = (s: Pick<Settings, 'theme' | 'darkTheme'>): Theme => (s.theme === 'day' ? s.darkTheme : 'day');

interface Rewards {
  jokers: number;
  successfulGames: number;
  freeSlots: number;
  earnedFreeSlots: number;
  cleanStreak: number;
  bestCleanStreak: number;
  achievements: string[];
  mastery: Partial<Record<Level, number>>;
}

const loadRewards = (): Rewards => {
  const saved = read<Partial<Rewards>>(KEY.rewards, {});
  return {
    jokers: saved.jokers ?? 0,
    successfulGames: saved.successfulGames ?? 0,
    freeSlots: saved.freeSlots ?? 0,
    earnedFreeSlots: saved.earnedFreeSlots ?? 0,
    cleanStreak: saved.cleanStreak ?? 0,
    bestCleanStreak: saved.bestCleanStreak ?? 0,
    achievements: saved.achievements ?? [],
    mastery: saved.mastery ?? {},
  };
};
export const jokerBank = (): number => loadRewards().jokers;
export const freeSlotBank = (): number => loadRewards().freeSlots;
export const progression = (): Pick<Rewards, 'successfulGames' | 'cleanStreak' | 'bestCleanStreak' | 'achievements' | 'mastery' | 'earnedFreeSlots'> => {
  const rewards = loadRewards();
  return rewards;
};
export const unlockedCardBacks = (): CardBack[] => {
  const progress = progression();
  const backs: CardBack[] = ['classic'];
  if (progress.successfulGames >= 5) backs.push('royal');
  if (Object.values(progress.mastery).some((tier) => tier >= 3)) backs.push('aurora');
  return backs;
};
export const winsToNextFreeSlot = (): number => {
  const progress = loadRewards().successfulGames % 10;
  return progress === 0 ? 10 : 10 - progress;
};

export interface WinReward {
  jokers: number;
  freeSlots: number;
  earnedFreeSlot: boolean;
  newAchievements: string[];
  mastery: number;
  cleanStreak: number;
}

export interface TrophyAward {
  tier: TrophyTier;
  newlyEarned: boolean;
}

/** Store the highest score trophy for a level. Replays can always improve it. */
export function awardScoreTrophy(level: Level, earned: TrophyTier): TrophyAward {
  const rewards = loadRewards();
  const previous = rewards.mastery[level] ?? 0;
  const tier = Math.max(previous, earned) as TrophyTier;
  rewards.mastery[level] = tier;
  write(KEY.rewards, rewards);
  return { tier, newlyEarned: earned > previous };
}

/** A first-time deal win earns a joker; every tenth earns a bonus free slot. */
export function earnWinReward(details?: {
  level: Level;
  score: number;
  flushes: number;
  usedAid: boolean;
  riskBonuses: number;
  questComplete: boolean;
  rescuedWithJoker: boolean;
}): WinReward {
  const rewards = loadRewards();
  rewards.jokers++;
  rewards.successfulGames++;
  const earnedFreeSlot = rewards.successfulGames % 10 === 0;
  if (earnedFreeSlot) rewards.freeSlots++;
  if (earnedFreeSlot) rewards.earnedFreeSlots++;
  if (details) {
    rewards.cleanStreak = details.usedAid ? 0 : rewards.cleanStreak + 1;
    rewards.bestCleanStreak = Math.max(rewards.bestCleanStreak, rewards.cleanStreak);
    const earned = new Set(rewards.achievements);
    const unlock = (id: string, when: boolean): void => {
      if (when) earned.add(id);
    };
    unlock('first-deal', rewards.successfulGames === 1);
    unlock('flush-finder', details.flushes > 0);
    unlock('risk-taker', details.riskBonuses > 0);
    unlock('quest-chaser', details.questComplete);
    unlock('last-laugh', details.rescuedWithJoker);
    unlock('clean-streak-3', rewards.bestCleanStreak >= 3);
    const newAchievements = [...earned].filter((id) => !rewards.achievements.includes(id));
    rewards.achievements = [...earned];
    write(KEY.rewards, rewards);
    return {
      jokers: rewards.jokers,
      freeSlots: rewards.freeSlots,
      earnedFreeSlot,
      newAchievements,
      mastery: rewards.mastery[details.level] ?? 0,
      cleanStreak: rewards.cleanStreak,
    };
  }
  write(KEY.rewards, rewards);
  return { jokers: rewards.jokers, freeSlots: rewards.freeSlots, earnedFreeSlot, newAchievements: [], mastery: 0, cleanStreak: rewards.cleanStreak };
}

/** Spend banked jokers atomically when starting a new deal. */
export function spendJokers(amount: number): boolean {
  if (!Number.isInteger(amount) || amount < 0) return false;
  const rewards = loadRewards();
  if (amount > rewards.jokers) return false;
  rewards.jokers -= amount;
  write(KEY.rewards, rewards);
  return true;
}

/** Spend one earned bonus free-slot token. */
export function spendFreeSlot(): boolean {
  const rewards = loadRewards();
  if (rewards.freeSlots < 1) return false;
  rewards.freeSlots--;
  write(KEY.rewards, rewards);
  return true;
}

/** A deal takes longer than this to win. A time below it shows as 00:00 and means the clock stood still. */
const LEAST_TIME_MS = 1000;

/** A best time of 0 on record is dropped: the deal stays won, and its next win sets the time. */
function dropZeroTimes(history: History): History {
  for (const record of Object.values(history)) {
    if (record?.bestTimeMs !== undefined && record.bestTimeMs < LEAST_TIME_MS) delete record.bestTimeMs;
  }
  return history;
}

export const loadHistory = (): History => dropZeroTimes(read<History>(KEY.history, {}));
export const saveHistory = (h: History): void => void write(KEY.history, h);

/**
 * The one way a record changes while the game runs. The game may be open twice,
 * so the list is read again first: writing it back from memory would wipe out
 * what the other copy has won in the meantime. Go on with what is returned.
 */
export function changeHistory(change: (history: History) => void): History {
  const history = loadHistory();
  change(history);
  saveHistory(history);
  return history;
}

/** Deals are saved one key per puzzle, so every unfinished deal keeps its own
 *  table state and can be picked up where it was left. */
const savePrefix = 'sd:v1:save:';
const saveKeyFor = (id: PuzzleId): string => savePrefix + formatPuzzleId(id);

/** Parked deals kept before the oldest is dropped. */
export const MAX_SAVES = 30;

function saveKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key !== null && key.startsWith(savePrefix)) keys.push(key);
  }
  return keys;
}

/** What the main page is drawn from: the list of deals, the bank, and which deals are unfinished. */
export const menuMark = (): string =>
  JSON.stringify([localStorage.getItem(KEY.history), localStorage.getItem(KEY.rewards), saveKeys().sort()]);

/** Whether this deal is under a stored key that has changed. No key means all of them. */
export const holdsSaveOf = (key: string | null, id: PuzzleId): boolean => key === null || key === saveKeyFor(id);

export function loadSaveFor(id: PuzzleId): SavedGame | null {
  return read<SavedGame | null>(saveKeyFor(id), null);
}

/** Every parked deal, newest first, for the resume picker on the home screen. */
export function allSaves(): SavedGame[] {
  return saveKeys()
    .map((key) => read<SavedGame | null>(key, null))
    .filter((saved): saved is SavedGame => saved !== null)
    .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
}

export interface TotalStats {
  played: number;
  finished: number;
  totalBestScore: number;
  bestScore: number | null;
  averageTimeMs: number | null;
  mostFlushes: number | null;
  fewestAids: number | null;
}

/** Begun, thrown away and never won: as good as not played. */
const isRemoved = (rec: PuzzleRecord): boolean => rec.released && !rec.finished;

/** Lifetime records, calculated from the best result for each deal. */
export function totalStats(history: History): TotalStats {
  let played = 0;
  let finished = 0;
  let totalBestScore = 0;
  let bestScore: number | null = null;
  let totalTime = 0;
  let timed = 0;
  let mostFlushes: number | null = null;
  let fewestAids: number | null = null;
  for (const rec of Object.values(history)) {
    if (isRemoved(rec)) continue;
    played++;
    if (rec.finished) finished++;
    if (rec.bestScore !== undefined) {
      totalBestScore += rec.bestScore;
      bestScore = Math.max(bestScore ?? rec.bestScore, rec.bestScore);
    }
    if (rec.bestTimeMs !== undefined) {
      totalTime += rec.bestTimeMs;
      timed++;
    }
    if (rec.mostFlushes !== undefined) mostFlushes = Math.max(mostFlushes ?? rec.mostFlushes, rec.mostFlushes);
    if (rec.fewestAids !== undefined) fewestAids = Math.min(fewestAids ?? rec.fewestAids, rec.fewestAids);
  }
  return {
    played,
    finished,
    totalBestScore,
    bestScore,
    averageTimeMs: timed === 0 ? null : Math.round(totalTime / timed),
    mostFlushes,
    fewestAids,
  };
}

export interface Backup {
  app: 'solduku';
  version: 1;
  exportedAt: string;
  settings: Settings;
  history: History;
  rewards: Rewards;
  saves: SavedGame[];
}

/** A complete, portable copy of local progress and every parked deal. */
export function exportBackup(): Backup {
  return {
    app: 'solduku',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    history: loadHistory(),
    rewards: loadRewards(),
    saves: allSaves(),
  };
}

/** Whether a stored deal has everything that is needed to open it. */
function isWhole(save: SavedGame | null | undefined): save is SavedGame {
  if (!save?.id || !save.puzzle) return false;
  const { id, puzzle, placed, hand, free, scoredUnits = [], flushUnits = [] } = save;
  return (
    parsePuzzleId(formatPuzzleId(id)) !== null &&
    LEVELS.includes(puzzle.difficulty) &&
    [puzzle.givens, puzzle.solution, placed].every((cells) => Array.isArray(cells) && cells.length === CELLS) &&
    [puzzle.deck, hand, free, scoredUnits, flushUnits].every((list) => Array.isArray(list)) &&
    [save.deckPos, save.score, save.elapsedMs].every((n) => Number.isFinite(n))
  );
}

/** What a backup holds. Damaged deals are left out and counted, so that one of them does not cost the rest. */
function openedBackup(raw: unknown): { backup: Partial<Backup> & Pick<Backup, 'history'>; whole: SavedGame[]; damaged: number } {
  const backup = raw as Partial<Backup> | null;
  if (backup?.app !== 'solduku') throw new Error('That is not a Solduku backup.');
  const { version, history, saves } = backup;
  if (version !== 1 || typeof history !== 'object' || history === null || !Array.isArray(saves)) {
    throw new Error('That backup is damaged.');
  }
  const whole = saves.filter(isWhole);
  return { backup: { ...backup, history }, whole, damaged: saves.length - whole.length };
}

/** Replace local progress with a backup. */
export function importBackup(raw: unknown): { history: number; saves: number; damaged: number } {
  const { backup, whole, damaged } = openedBackup(raw);
  for (const key of saveKeys()) localStorage.removeItem(key);
  write(KEY.settings, complete(backup.settings ?? {}));
  write(KEY.history, backup.history);
  write(KEY.rewards, { ...loadRewards(), ...(backup.rewards ?? {}) });
  const kept = whole
    .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0))
    .slice(0, MAX_SAVES)
    .filter((save) => write(saveKeyFor(save.id), save));
  return { history: Object.keys(backup.history).length, saves: kept.length, damaged };
}

/** Keep whichever of two optional numbers is set, and better by `pick`. */
function better(
  mine: number | undefined,
  theirs: number | undefined,
  pick: (a: number, b: number) => number,
): number | undefined {
  if (mine === undefined) return theirs;
  if (theirs === undefined) return mine;
  return pick(mine, theirs);
}

/** The fields a record carries, for telling a merge that changed something
 *  from one that only looked. Compared field by field rather than by
 *  stringifying, because a stored record's key order is not ours. */
const RECORD_FIELDS = [
  'finished', 'released', 'startedAt', 'bestScore', 'bestAt',
  'bestTimeMs', 'mostFlushes', 'fewestAids', 'bestTrophy',
] as const;

const sameRecord = (mine: PuzzleRecord | undefined, merged: PuzzleRecord): boolean =>
  mine !== undefined && RECORD_FIELDS.every((field) => mine[field] === merged[field]);

function mergeRecord(mine: PuzzleRecord | undefined, theirs: PuzzleRecord): PuzzleRecord {
  if (!mine) return theirs;
  const bestScore = better(mine.bestScore, theirs.bestScore, Math.max);
  return {
    finished: mine.finished || theirs.finished,
    // A release is a decision taken at an address, so the one being arrived
    // at keeps its own rather than having an older one imposed on it.
    released: mine.released,
    startedAt: better(mine.startedAt, theirs.startedAt, Math.min),
    bestScore,
    // The timestamp belongs to whichever score won, not to the newer arrival.
    bestAt: bestScore === mine.bestScore ? mine.bestAt : theirs.bestAt,
    bestTimeMs: better(mine.bestTimeMs, theirs.bestTimeMs, Math.min),
    mostFlushes: better(mine.mostFlushes, theirs.mostFlushes, Math.max),
    fewestAids: better(mine.fewestAids, theirs.fewestAids, Math.min),
    bestTrophy: better(mine.bestTrophy, theirs.bestTrophy, Math.max) as TrophyTier | undefined,
  };
}

/**
 * Take a backup in alongside what is already here, rather than over it.
 *
 * `importBackup` replaces: it is the file in Settings, chosen deliberately by
 * someone who means to go back to the state in it. This is the other case —
 * games arriving on their own in a link, from an address that is being
 * retired, into a copy that may well have been played since. Nothing here
 * takes anything away: every best is the better of the two, every save is the
 * newer of the two, and arriving a second time with the same games changes
 * nothing, because the better of a value and itself is itself.
 */
export function mergeBackup(raw: unknown): { history: number; saves: number } {
  const { backup, whole } = openedBackup(raw);

  const history = loadHistory();
  let touched = 0;
  for (const [id, record] of Object.entries(dropZeroTimes(backup.history))) {
    if (!record || typeof record !== 'object') continue;
    const merged = mergeRecord(history[id], record);
    // Only what actually moved is counted. Every visit carries the whole
    // history, so counting what was merely looked at told people their
    // scores had moved with them on every launch, long after they had.
    if (sameRecord(history[id], merged)) continue;
    history[id] = merged;
    touched += 1;
  }
  if (touched > 0) write(KEY.history, history);

  const mine = loadRewards();
  const incoming: Partial<Rewards> = backup.rewards ?? {};
  const mastery: Partial<Record<Level, number>> = { ...mine.mastery };
  for (const [level, count] of Object.entries(incoming.mastery ?? {})) {
    const key = Number(level) as Level;
    mastery[key] = Math.max(mastery[key] ?? 0, typeof count === 'number' ? count : 0);
  }
  write(KEY.rewards, {
    jokers: Math.max(mine.jokers, incoming.jokers ?? 0),
    successfulGames: Math.max(mine.successfulGames, incoming.successfulGames ?? 0),
    freeSlots: Math.max(mine.freeSlots, incoming.freeSlots ?? 0),
    earnedFreeSlots: Math.max(mine.earnedFreeSlots, incoming.earnedFreeSlots ?? 0),
    cleanStreak: Math.max(mine.cleanStreak, incoming.cleanStreak ?? 0),
    bestCleanStreak: Math.max(mine.bestCleanStreak, incoming.bestCleanStreak ?? 0),
    achievements: [...new Set([...mine.achievements, ...(incoming.achievements ?? [])])],
    mastery,
  });

  // Preferences are not progress. They come across only where this copy has
  // never had any of its own, so a second arrival cannot undo a theme or a
  // joker-aid setting that was chosen here.
  if (localStorage.getItem(KEY.settings) === null) {
    write(KEY.settings, complete(backup.settings ?? {}));
  }

  // The old address keeps its copy of a deal forever, and sends it again on
  // every visit. Having no copy here is therefore not the same as never
  // having seen it: the deal may have been finished here, or thrown away.
  // So a save that has already been taken in once is not taken in again, and
  // only work genuinely done since — a later savedAt — comes across.
  const seenUpTo = read<number>(KEY.carried, 0);
  let newest = seenUpTo;

  let saves = 0;
  for (const save of whole) {
    const here = loadSaveFor(save.id);
    const hers = here?.savedAt ?? 0;
    const theirs = save.savedAt ?? 0;
    if (theirs > newest) newest = theirs;

    if (here) {
      // Only a strictly newer deal displaces one already here, so progress
      // made at this address survives an older copy arriving.
      if (hers >= theirs) continue;
    } else {
      if (theirs <= seenUpTo) continue;
      // And for anyone who moved before that mark was kept: a deal finished
      // here does not come back as unfinished unless it has been played
      // since.
      const record = history[formatPuzzleId(save.id)];
      if (record?.finished && theirs <= (record.bestAt ?? 0)) continue;
      if (saveKeys().length >= MAX_SAVES) continue;
    }

    write(saveKeyFor(save.id), save);
    saves += 1;
  }

  if (newest > seenUpTo) write(KEY.carried, newest);

  return { history: touched, saves };
}

/**
 * Keep a deal as it stands. Past MAX_SAVES the ones left longest make room, and
 * they are returned, so the player can be told. Null if it could not be written.
 */
export function saveGame(game: SavedGame, now = Date.now()): PuzzleId[] | null {
  if (!write(saveKeyFor(game.id), { ...game, savedAt: now })) return null;

  const keys = saveKeys();
  if (keys.length <= MAX_SAVES) return [];
  return keys
    .filter((key) => key !== saveKeyFor(game.id))
    .map((key) => ({ key, at: read<SavedGame | null>(key, null)?.savedAt ?? 0 }))
    .sort((a, b) => a.at - b.at)
    .slice(0, keys.length - MAX_SAVES)
    .flatMap(({ key }) => {
      localStorage.removeItem(key);
      return parsePuzzleId(key.slice(savePrefix.length)) ?? [];
    });
}

/** The same cards in the same places, by the same moves. The time does not count. */
export function samePosition(a: SavedGame, b: SavedGame): boolean {
  const position = (g: SavedGame): string => {
    const jokers = g.initialJokers ?? g.puzzle.jokerCount ?? 0;
    return JSON.stringify([
      g.placed, g.hand, g.free, g.deckPos, g.score, g.moves ?? [],
      jokers, g.jokerPile ?? jokers, g.bankedJokers ?? 0, g.bonusSlots ?? 0,
    ]);
  };
  return position(a) === position(b);
}

/**
 * The clock of a stored deal, brought up to where it stands. Nothing but the
 * clock is written, and only over the position it belongs to: a copy of the game
 * left open somewhere must not put its older cards, or its time, over newer ones.
 * A deal with nothing stored stays that way. True if it was written.
 */
export function saveClock(game: SavedGame, now = Date.now()): boolean {
  const saved = loadSaveFor(game.id);
  if (saved === null || saved.elapsedMs >= game.elapsedMs || !samePosition(saved, game)) return false;
  return write(saveKeyFor(game.id), { ...saved, elapsedMs: game.elapsedMs, savedAt: now });
}

export const clearSaveFor = (id: PuzzleId): void => localStorage.removeItem(saveKeyFor(id));

/** True if the deal has been won, or begun and not thrown away since. */
export function isLocked(history: History, id: PuzzleId): boolean {
  const rec = history[formatPuzzleId(id)];
  return rec !== undefined && (rec.finished || !rec.released);
}

/** The deals to choose a new one from. One with a stored game is not new, whatever its record says. */
export function unplayedNumbers(history: History, level: Level, poolSize = POOL_SIZE): number[] {
  const begun = new Set(saveKeys());
  const out: number[] = [];
  for (let number = 1; number <= poolSize; number++) {
    const id = { level, number };
    if (!isLocked(history, id) && !begun.has(saveKeyFor(id))) out.push(number);
  }
  return out;
}

export interface LevelStats {
  played: number;
  finished: number;
  bestScore: number | null;
}

export interface LevelHighScore {
  id: PuzzleId;
  score: number;
}

/** The best completed deals for one difficulty, ranked by score. */
export function levelHighScores(
  history: History,
  level: Level,
  limit = 3,
  poolSize = POOL_SIZE,
): LevelHighScore[] {
  const scores: LevelHighScore[] = [];
  for (let number = 1; number <= poolSize; number++) {
    const id = { level, number };
    const score = history[formatPuzzleId(id)]?.bestScore;
    if (score !== undefined) scores.push({ id, score });
  }
  return scores.sort((a, b) => b.score - a.score || a.id.number - b.id.number).slice(0, limit);
}

export function levelStats(history: History, level: Level, poolSize = POOL_SIZE): LevelStats {
  let played = 0;
  let finished = 0;
  let best: number | null = null;
  for (let n = 1; n <= poolSize; n++) {
    const rec = history[formatPuzzleId({ level, number: n })];
    if (!rec || isRemoved(rec)) continue;
    played++;
    if (rec.finished) finished++;
    if (rec.bestScore !== undefined && (best === null || rec.bestScore > best)) {
      best = rec.bestScore;
    }
  }
  return { played, finished, bestScore: best };
}

/** Mark a deal as started, so it drops out of the unplayed list. */
export function markStarted(history: History, id: PuzzleId, now = Date.now()): History {
  const key = formatPuzzleId(id);
  if (!history[key]) history[key] = { finished: false, released: false, startedAt: now };
  else history[key] = { ...history[key], released: false, startedAt: history[key].startedAt ?? now };
  return history;
}

/** Record a win, keeping the best score. */
export interface ResultDetails {
  elapsedMs: number;
  flushes: number;
  aids: number;
  /** Graded against this deal's own bands at the moment it was won. */
  trophy: TrophyTier;
}

/**
 * The trophy shown for a completed deal. Records written before trophies were
 * graded per deal have none stored, so those fall back to the fixed bands
 * they were actually earned under.
 */
export function trophyForRecord(level: Level, record: PuzzleRecord | undefined): TrophyTier {
  if (record === undefined) return 0;
  if (record.bestTrophy !== undefined) return record.bestTrophy;
  return record.bestScore === undefined ? 0 : legacyTrophyForScore(level, record.bestScore);
}

/** The best trophy earned anywhere in a level, for the menu and progress. */
export function levelTrophy(history: History, level: Level, poolSize = POOL_SIZE): TrophyTier {
  let best: TrophyTier = 0;
  for (let n = 1; n <= poolSize; n++) {
    const tier = trophyForRecord(level, history[formatPuzzleId({ level, number: n })]);
    if (tier > best) best = tier;
  }
  return best;
}

/** Record a win, keeping the best score and separate personal-best splits. */
export function markFinished(
  history: History,
  id: PuzzleId,
  score: number,
  now: number,
  details?: ResultDetails,
): History {
  const key = formatPuzzleId(id);
  const rec = history[key] ?? { finished: false, released: false };
  const improvedScore = rec.bestScore === undefined || score > rec.bestScore;
  history[key] = {
    ...rec,
    finished: true,
    released: false,
    ...(improvedScore ? { bestScore: score, bestAt: now } : {}),
    ...(details && details.elapsedMs >= LEAST_TIME_MS && (rec.bestTimeMs === undefined || details.elapsedMs < rec.bestTimeMs)
      ? { bestTimeMs: details.elapsedMs }
      : {}),
    ...(details && (rec.mostFlushes === undefined || details.flushes > rec.mostFlushes)
      ? { mostFlushes: details.flushes }
      : {}),
    ...(details && (rec.fewestAids === undefined || details.aids < rec.fewestAids)
      ? { fewestAids: details.aids }
      : {}),
    ...(details && (rec.bestTrophy === undefined || details.trophy > rec.bestTrophy)
      ? { bestTrophy: details.trophy }
      : {}),
  };
  return history;
}

/** An unfinished deal has been thrown away. It goes back among the ones to choose from, unless it was won before. */
export function releasePuzzle(history: History, id: PuzzleId): History {
  const key = formatPuzzleId(id);
  if (history[key] && !history[key].finished) history[key] = { ...history[key], released: true };
  return history;
}

/** The deal named in ?p=, if the address bar carries one. */
export function linkedPuzzle(): PuzzleId | null {
  const asked = new URLSearchParams(window.location.search).get('p');
  // With or without the SL that the number has on screen.
  return asked === null ? null : parsePuzzleId(asked.trim().toUpperCase().replace(/^SL/, ''));
}

/** Drop ?p= once it has been acted on, so a refresh does not reopen it. */
export function clearPuzzleLink(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('p')) return;
  url.search = '';
  window.history.replaceState(null, '', url.toString());
}

/** The inverse of formatPuzzleId: "3-10". */
export function parsePuzzleId(key: string): PuzzleId | null {
  const match = /^([1-6])-(\d+)$/.exec(key);
  if (!match) return null;
  return { level: Number(match[1]) as Level, number: Number(match[2]) };
}

/** Generated deals are deterministic but slow to rebuild, so keep recent ones. */
const CACHE_LIMIT = 20;
type Cache = Record<string, Puzzle>;

export function cachedPuzzle(id: PuzzleId): Puzzle | null {
  return read<Cache>(KEY.cache, {})[formatPuzzleId(id)] ?? null;
}

export function cachePuzzle(id: PuzzleId, puzzle: Puzzle): void {
  const cache = read<Cache>(KEY.cache, {});
  const keys = Object.keys(cache);
  if (keys.length >= CACHE_LIMIT) delete cache[keys[0]];
  cache[formatPuzzleId(id)] = puzzle;
  write(KEY.cache, cache);
}
