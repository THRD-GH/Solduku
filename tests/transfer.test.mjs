import { test } from 'node:test';
import assert from 'node:assert/strict';

/**
 * The move from thrd-gh.github.io to dandoku.com/solduku/: what travels in
 * the link, and what happens to it at the other end.
 */

// storage.ts talks to localStorage as it loads, so the stub goes in first and
// the module is pulled in afterwards.
class Store {
  constructor() {
    this.map = new Map();
  }
  get length() {
    return this.map.size;
  }
  key(i) {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}

globalThis.localStorage = new Store();

const { packGames, unpackGames, payloadInHash } = await import('../src/game/transfer.ts');
const storage = await import('../src/game/storage.ts');
const { mergeBackup, exportBackup, saveGame, loadSaveFor, loadHistory } = storage;

const fresh = () => {
  globalThis.localStorage.clear();
};

/** A deal that looks enough like a real one for the save code. */
const save = (number, savedAt, extra = {}) => ({
  id: { level: 1, number },
  puzzle: { difficulty: 1, givens: new Array(81).fill(0), solution: new Array(81).fill(1), deck: [], jokerCount: 0 },
  placed: new Array(81).fill(null),
  hand: [],
  free: [],
  deckPos: 0,
  score: 0,
  scoredUnits: [],
  flushUnits: [],
  elapsedMs: 0,
  savedAt,
  ...extra,
});

const backupOf = (history = {}, saves = [], rewards = {}, settings = {}) => ({
  app: 'solduku',
  version: 1,
  exportedAt: new Date().toISOString(),
  settings,
  history,
  rewards,
  saves,
});

test('games survive the round trip through a link', async () => {
  fresh();
  const backup = backupOf({ '1-7': { finished: true, released: false, bestScore: 410 } }, [save(7, 1000)]);
  const payload = await packGames(backup);
  // Nothing in the payload needs escaping in a fragment.
  assert.match(payload, /^1z?\.[A-Za-z0-9_-]+$/);
  assert.deepEqual(await unpackGames(payload), backup);
});

test('a link that carries nothing of ours is refused by name', async () => {
  await assert.rejects(() => unpackGames('nonsense'), /does not carry saved games/);
  await assert.rejects(() => unpackGames('1z.@@@@'), /damaged/);
});

test('the payload is read out of the fragment, and only ours is', () => {
  assert.equal(payloadInHash('#games=1.abc'), '1.abc');
  assert.equal(payloadInHash('#games=1.abc&rules=1'), '1.abc');
  assert.equal(payloadInHash('#rules'), null);
  assert.equal(payloadInHash(''), null);
});

test('merging keeps the better of each score, not the newer', () => {
  fresh();
  storage.saveHistory({
    '1-7': { finished: true, released: false, bestScore: 500, bestAt: 9, bestTimeMs: 60_000, mostFlushes: 3, fewestAids: 1, bestTrophy: 3, startedAt: 50 },
  });
  mergeBackup(
    backupOf({
      '1-7': { finished: false, released: true, bestScore: 400, bestAt: 1, bestTimeMs: 30_000, mostFlushes: 5, fewestAids: 0, bestTrophy: 2, startedAt: 10 },
    }),
  );
  const record = loadHistory()['1-7'];
  assert.equal(record.bestScore, 500, 'the higher score stands');
  assert.equal(record.bestAt, 9, 'and keeps its own timestamp');
  assert.equal(record.bestTimeMs, 30_000, 'the faster time stands');
  assert.equal(record.mostFlushes, 5);
  assert.equal(record.fewestAids, 0);
  assert.equal(record.bestTrophy, 3, 'the better trophy stands');
  assert.equal(record.startedAt, 10, 'the earliest start stands');
  assert.equal(record.finished, true, 'a win anywhere is a win');
  assert.equal(record.released, false, 'the arriving copy keeps its own release');
});

test('a deal in progress here is not overwritten by an older copy', () => {
  fresh();
  saveGame(save(7, 0, { score: 300 }));
  const mine = loadSaveFor({ level: 1, number: 7 }).savedAt;
  mergeBackup(backupOf({}, [save(7, mine - 1000, { score: 10 })]));
  assert.equal(loadSaveFor({ level: 1, number: 7 }).score, 300, 'newer progress survives');

  mergeBackup(backupOf({}, [save(7, mine + 1000, { score: 900 })]));
  assert.equal(loadSaveFor({ level: 1, number: 7 }).score, 900, 'a genuinely newer deal lands');
});

test('arriving a second time changes nothing', () => {
  fresh();
  const backup = backupOf(
    { '1-7': { finished: true, released: false, bestScore: 410, bestTrophy: 2 } },
    [save(7, 5000, { score: 120 })],
    { jokers: 4, successfulGames: 9, achievements: ['first-win'], mastery: { 1: 3 } },
  );
  mergeBackup(backup);
  const after = JSON.stringify([...globalThis.localStorage.map.entries()].sort());
  mergeBackup(backup);
  assert.equal(JSON.stringify([...globalThis.localStorage.map.entries()].sort()), after);
});

test('rewards take the better count and the union of achievements', () => {
  fresh();
  mergeBackup(backupOf({}, [], { jokers: 2, successfulGames: 5, cleanStreak: 1, bestCleanStreak: 4, achievements: ['a'], mastery: { 1: 2, 2: 7 } }));
  mergeBackup(backupOf({}, [], { jokers: 1, successfulGames: 8, cleanStreak: 3, bestCleanStreak: 2, achievements: ['b'], mastery: { 1: 5 } }));
  const rewards = JSON.parse(globalThis.localStorage.getItem('sd:v1:rewards'));
  assert.equal(rewards.jokers, 2);
  assert.equal(rewards.successfulGames, 8);
  assert.equal(rewards.bestCleanStreak, 4);
  assert.deepEqual([...rewards.achievements].sort(), ['a', 'b']);
  assert.deepEqual(rewards.mastery, { 1: 5, 2: 7 });
});

test('settings arrive only where none have been chosen', () => {
  fresh();
  mergeBackup(backupOf({}, [], {}, { palette: 'baize', theme: 'night' }));
  assert.equal(JSON.parse(globalThis.localStorage.getItem('sd:v1:settings')).palette, 'baize');

  mergeBackup(backupOf({}, [], {}, { palette: 'newsprint', theme: 'day' }));
  assert.equal(
    JSON.parse(globalThis.localStorage.getItem('sd:v1:settings')).palette,
    'baize',
    'a theme chosen at this address is not undone by a second arrival',
  );
});

test('a backup from another game is refused', () => {
  fresh();
  assert.throws(() => mergeBackup({ ...backupOf(), app: 'kakuro' }), /not a Solduku backup/);
  assert.throws(() => mergeBackup(null), /not a Solduku backup/);
  assert.throws(() => mergeBackup({ ...backupOf(), saves: undefined }), /damaged/);
});

test('one damaged deal is left out, and the rest comes in', () => {
  const [good, bad] = [save(1, 1000), save(2, 2000)];
  const broken = [{ id: bad.id }, null, { ...bad, hand: undefined }, { ...bad, placed: [] }, { ...bad, id: { level: 9, number: 1 } }, { ...bad, puzzle: {} }];
  for (const saves of broken.map((one) => [good, one])) {
    fresh();
    assert.equal(mergeBackup(backupOf({}, saves)).saves, 1);
    assert.deepEqual(storage.importBackup(backupOf({}, saves)), { history: 0, saves: 1, damaged: 1 });
    assert.ok(loadSaveFor(good.id));
  }
});

test('what is exported here is what merges there', async () => {
  fresh();
  storage.saveHistory({ '1-7': { finished: true, released: false, bestScore: 410 } });
  saveGame(save(7, 1000));
  const carried = await packGames(exportBackup());

  fresh();
  const landed = mergeBackup(await unpackGames(carried));
  assert.equal(landed.history, 1);
  assert.equal(landed.saves, 1);
  assert.equal(loadHistory()['1-7'].bestScore, 410);
  assert.ok(loadSaveFor({ level: 1, number: 7 }));
});

test('a deal finished here does not come back as unfinished', () => {
  fresh();
  // It arrives half-played, as it would on the first visit.
  mergeBackup(backupOf({ '1-58': { finished: false, released: false } }, [save(58, 1000, { score: 1 })]));
  assert.ok(loadSaveFor({ level: 1, number: 58 }), 'it lands the first time');

  // Then it is finished here, which clears the parked copy.
  storage.clearSaveFor({ level: 1, number: 58 });
  storage.saveHistory({ '1-58': { finished: true, released: false, bestScore: 630, bestAt: 2000 } });

  // The old address still holds its half-played copy and sends it again.
  mergeBackup(backupOf({ '1-58': { finished: false, released: false } }, [save(58, 1000, { score: 1 })]));
  assert.equal(loadSaveFor({ level: 1, number: 58 }), null, 'the finished deal stays finished');
  assert.equal(loadHistory()['1-58'].finished, true);
});

test('a deal thrown away here is not brought back by the next visit', () => {
  fresh();
  mergeBackup(backupOf({}, [save(12, 1000)]));
  assert.ok(loadSaveFor({ level: 1, number: 12 }));

  // Discarded here, leaving no record that says finished.
  storage.clearSaveFor({ level: 1, number: 12 });
  mergeBackup(backupOf({}, [save(12, 1000)]));
  assert.equal(loadSaveFor({ level: 1, number: 12 }), null, 'it stays thrown away');
});

test('but playing it again at the old address does bring it across', () => {
  fresh();
  mergeBackup(backupOf({}, [save(12, 1000)]));
  storage.clearSaveFor({ level: 1, number: 12 });

  // Played further at the old address — genuinely newer work.
  mergeBackup(backupOf({}, [save(12, 5000, { score: 42 })]));
  assert.equal(loadSaveFor({ level: 1, number: 12 })?.score, 42, 'later work still arrives');
});

test('a finished deal played again at the old address still comes across', () => {
  fresh();
  storage.saveHistory({ '1-58': { finished: true, released: false, bestScore: 630, bestAt: 2000 } });
  mergeBackup(backupOf({}, [save(58, 3000, { score: 7 })]));
  assert.equal(loadSaveFor({ level: 1, number: 58 })?.score, 7);
});

test('every launch from an installed old copy stays quiet', () => {
  fresh();
  const payload = backupOf({ '1-58': { finished: false, released: false } }, [save(58, 1000, { score: 1 })]);
  mergeBackup(payload);
  storage.clearSaveFor({ level: 1, number: 58 });
  for (let visit = 0; visit < 5; visit++) mergeBackup(payload);
  assert.equal(loadSaveFor({ level: 1, number: 58 }), null, 'it does not reappear on any launch');
});

test('a second visit that brings nothing new reports nothing', () => {
  fresh();
  const payload = backupOf(
    { '1-7': { finished: true, released: false, bestScore: 410, bestTrophy: 2 } },
    [save(7, 5000)],
  );
  const first = mergeBackup(payload);
  assert.ok(first.history > 0 && first.saves > 0, 'the first visit does bring things');

  const second = mergeBackup(payload);
  assert.deepEqual(second, { history: 0, saves: 0 }, 'the second says nothing moved');
});

test('a visit that brings only a better score still reports it', () => {
  fresh();
  mergeBackup(backupOf({ '1-7': { finished: false, released: false, bestScore: 100 } }));
  const better = mergeBackup(backupOf({ '1-7': { finished: false, released: false, bestScore: 500 } }));
  assert.equal(better.history, 1);
  assert.equal(loadHistory()['1-7'].bestScore, 500);
});
