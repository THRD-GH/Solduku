import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kept } from './stub-storage.mjs';
import { generatePuzzle } from '../src/core/classic.ts';
import { Game } from '../src/game/state.ts';

const { allSaves, levelStats, loadSaveFor, markFinished, markStarted, MAX_SAVES, releasePuzzle, saveGame, totalStats, unplayedNumbers } = await import('../src/game/storage.ts');

test('one unfinished game too many removes the oldest, and says which', () => {
  kept.clear();
  const save = new Game({ level: 2, number: 1 }, generatePuzzle(2, 1)).toSave();
  for (let n = 1; n <= MAX_SAVES; n++) {
    kept.set(`sd:v1:save:2-${n}`, JSON.stringify({ ...save, id: { level: 2, number: n }, savedAt: 1000 + ((n * 7) % MAX_SAVES) }));
  }
  const oldest = allSaves().at(-1).id;
  assert.deepEqual(saveGame({ ...save, id: { level: 2, number: 5 } }), [], 'a game already kept removes nothing');
  const before = allSaves().at(-1).id;
  assert.deepEqual(saveGame({ ...save, id: { level: 3, number: 9 } }), [before]);
  assert.equal(allSaves().length, MAX_SAVES);
  assert.equal(loadSaveFor(before), null);
  assert.ok(loadSaveFor({ level: 3, number: 9 }));
  assert.deepEqual(oldest, before);
});

test('a deal is untouched until something is done in it', () => {
  const fresh = () => new Game({ level: 1, number: 2 }, generatePuzzle(1, 2));
  assert.equal(fresh().untouched, true);
  const changes = {
    place: (g) => g.place({ kind: 'hand', index: 0 }, g.legalCells(g.hand[0])[0]),
    stash: (g) => g.stash(0, 0),
    'banked joker': (g) => g.addBankedJokerToPile(),
    'bonus slot': (g) => g.addBonusFreeSlot(),
  };
  for (const [name, change] of Object.entries(changes)) {
    const g = fresh();
    assert.ok(change(g), name);
    assert.equal(g.untouched, false, name);
  }
});

test('a deal thrown away can be dealt again and counts as not played, unless it was won before', () => {
  kept.clear();
  const [won, begun] = [{ level: 1, number: 1 }, { level: 1, number: 2 }];
  const history = markStarted(markFinished({}, won, 400, 1), begun, 2);
  for (const id of [won, begun]) releasePuzzle(history, id);
  // A record from before won deals were spared.
  history['1-3'] = { finished: true, released: true, bestScore: 300 };
  assert.deepEqual(unplayedNumbers(history, 1).slice(0, 2), [2, 4]);
  assert.equal(totalStats(history).played, 2);
  assert.equal(levelStats(history, 1).played, 2);
  assert.equal(history['1-1'].bestScore, 400);
});

test('a deal with a stored game is never dealt as a new one', () => {
  kept.clear();
  saveGame(new Game({ level: 1, number: 2 }, generatePuzzle(1, 2)).toSave());
  assert.deepEqual(unplayedNumbers({}, 1).slice(0, 2), [1, 3]);
});
