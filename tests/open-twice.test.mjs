import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kept } from './stub-storage.mjs';
import { generatePuzzle } from '../src/core/classic.ts';
import { Game } from '../src/game/state.ts';

const { changeHistory, holdsSaveOf, loadHistory, loadSaveFor, markFinished, markStarted, menuMark, samePosition, saveClock, saveGame, clearSaveFor } =
  await import('../src/game/storage.ts');

const id = { level: 1, number: 2 };
const puzzle = generatePuzzle(1, 2);
const move = (game) => assert.ok(game.place({ kind: 'hand', index: 0 }, game.legalCells(game.hand[0])[0]));
const resumed = () => new Game(id, puzzle, loadSaveFor(id));

/** Two copies of the game with the same deal open, one card played. */
const twoCopies = () => {
  kept.clear();
  const first = new Game(id, puzzle);
  move(first);
  first.elapsedMs = 10_000;
  saveGame(first.toSave(), 1000);
  return [first, resumed()];
};

test('the time is brought up to date, and nothing else is written', () => {
  const [game] = twoCopies();
  const before = loadSaveFor(id);
  game.elapsedMs = 25_000;
  assert.equal(saveClock(game.toSave(), 2000), true);
  assert.deepEqual(loadSaveFor(id), { ...before, elapsedMs: 25_000, savedAt: 2000 });
});

test('a lower time is not written', () => {
  const [game] = twoCopies();
  game.elapsedMs = 9000;
  assert.equal(saveClock(game.toSave(), 2000), false);
  assert.equal(loadSaveFor(id).savedAt, 1000);
});

test('an older copy puts neither its cards nor its time over newer ones', () => {
  const [older, newer] = twoCopies();
  move(newer);
  saveGame(newer.toSave(), 2000);
  const stored = loadSaveFor(id);
  older.elapsedMs = 99_000;
  assert.equal(saveClock(older.toSave(), 3000), false);
  assert.deepEqual(loadSaveFor(id), stored);
});

test('the time does not bring back a deal that is no longer stored', () => {
  const [older] = twoCopies();
  kept.clear();
  older.elapsedMs = 99_000;
  assert.equal(saveClock(older.toSave()), false);
  assert.equal(loadSaveFor(id), null);
});

test('a position is the same after storing and resuming, and differs after any change', () => {
  const [first] = twoCopies();
  assert.ok(samePosition(first.toSave(), loadSaveFor(id)));
  assert.ok(samePosition(resumed().toSave(), loadSaveFor(id)));
  const changes = {
    place: move,
    stash: (g) => assert.ok(g.stash(0, 0)),
    draw: (g) => assert.ok(g.draw() > 0),
    undo: (g) => assert.ok(g.undo()),
    restart: (g) => g.restart(),
    'banked joker': (g) => assert.ok(g.addBankedJokerToPile()),
    'bonus slot': (g) => assert.ok(g.addBonusFreeSlot()),
  };
  for (const [name, change] of Object.entries(changes)) {
    const game = resumed();
    change(game);
    assert.equal(samePosition(game.toSave(), loadSaveFor(id)), false, name);
  }
});

test('a move taken back and made again is the same position', () => {
  twoCopies();
  const game = resumed();
  assert.ok(game.undo());
  assert.ok(game.redo());
  assert.ok(samePosition(game.toSave(), loadSaveFor(id)));
});

test('a record changes without wiping out what another copy has recorded', () => {
  kept.clear();
  changeHistory((history) => markStarted(history, id, 1));
  // The other copy wins a deal this one knows nothing about.
  changeHistory((history) => markFinished(history, { level: 3, number: 4 }, 500, 2));
  const mine = changeHistory((history) => markStarted(history, { level: 2, number: 9 }, 3));
  assert.deepEqual(Object.keys(mine).sort(), ['1-2', '2-9', '3-4']);
  assert.equal(mine['3-4'].bestScore, 500);
  assert.deepEqual(loadHistory(), mine);
});

test('a stored key is matched to its own deal', () => {
  saveGame({ ...new Game(id, puzzle).toSave() });
  const [key] = [...kept.keys()].filter((k) => k.includes(':save:'));
  assert.equal(holdsSaveOf(key, id), true);
  assert.equal(holdsSaveOf(key, { level: 1, number: 21 }), false);
  assert.equal(holdsSaveOf(null, id), true);
});

test('the main page is out of date after a win or a new deal, not after a move or the time', () => {
  const [game] = twoCopies();
  const drawn = menuMark();
  move(game);
  saveGame(game.toSave(), 2000);
  game.elapsedMs += 5000;
  assert.ok(saveClock(game.toSave(), 3000));
  assert.equal(menuMark(), drawn);
  clearSaveFor(id);
  assert.notEqual(menuMark(), drawn, 'no longer unfinished');
  saveGame(game.toSave());
  assert.equal(menuMark(), drawn);
  changeHistory((history) => markFinished(history, id, 500, 2));
  assert.notEqual(menuMark(), drawn, 'won');
});

test('with the storage full, a failed write says so and the stored deal stays', () => {
  const [game] = twoCopies();
  const stored = loadSaveFor(id);
  const { setItem } = localStorage;
  localStorage.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  try {
    game.elapsedMs += 5000;
    assert.equal(saveClock(game.toSave(), 2000), false);
    move(game);
    assert.equal(saveGame(game.toSave(), 2000), null);
  } finally {
    localStorage.setItem = setItem;
  }
  assert.deepEqual(loadSaveFor(id), stored);
  assert.deepEqual(saveGame(game.toSave(), 3000), []);
  assert.equal(loadSaveFor(id).savedAt, 3000);
});
