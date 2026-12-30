import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kept } from './stub-storage.mjs';
import { generatePuzzle } from '../src/core/classic.ts';
import { displayPuzzleId, formatPuzzleId } from '../src/core/types.ts';
import { Game } from '../src/game/state.ts';

const { linkedPuzzle, markFinished, parsePuzzleId, saveGame } = await import('../src/game/storage.ts');

const id = { level: 3, number: 10 };

/** The deal that a link opens. */
function opened(search) {
  globalThis.window = { location: { search } };
  try {
    return linkedPuzzle();
  } finally {
    delete globalThis.window;
  }
}

test('a link opens the same deal with and without the letters', () => {
  assert.equal(displayPuzzleId(id), 'SL3-10');
  for (const name of ['3-10', 'SL3-10', 'sl3-10', 'Sl3-10', '%20SL3-10%20']) assert.deepEqual(opened(`?p=${name}`), id, name);
  for (const name of ['', 'S3-10', 'K3-10', 'SLSL3-10', '3-SL10', 'SL7-10', 'SL']) assert.equal(opened(`?p=${name}`), null, name);
  assert.equal(opened(''), null);
});

test('saves and scores are kept under the plain name', () => {
  kept.clear();
  saveGame({ ...new Game(id, generatePuzzle(3, 10)).toSave(), savedAt: 1 });
  assert.deepEqual([...kept.keys()].filter((key) => key.includes('save')), ['sd:v1:save:3-10']);
  assert.deepEqual(Object.keys(markFinished({}, id, 50, 1)), ['3-10']);
  assert.equal(formatPuzzleId(id), '3-10');
  assert.equal(parsePuzzleId('SL3-10'), null, 'the letters are never part of a key');
});
