import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kept } from './stub-storage.mjs';

const { exportBackup, loadHistory, markFinished, mergeBackup } = await import('../src/game/storage.ts');

const HISTORY = 'sd:v1:history';
const result = (elapsedMs) => ({ elapsedMs, flushes: 0, aids: 0, trophy: 0 });

test('a win in no time at all sets no best time', () => {
  const history = markFinished({}, { level: 1, number: 7 }, 400, 1, result(0));
  assert.equal(history['1-7'].finished, true);
  assert.equal(history['1-7'].bestTimeMs, undefined);
  markFinished(history, { level: 1, number: 7 }, 400, 2, result(95_000));
  assert.equal(history['1-7'].bestTimeMs, 95_000);
  markFinished(history, { level: 1, number: 7 }, 400, 3, result(0));
  assert.equal(history['1-7'].bestTimeMs, 95_000);
});

test('a best time of 0 already stored is dropped, and the deal stays won', () => {
  kept.clear();
  kept.set(HISTORY, JSON.stringify({ '2-3': { finished: true, released: false, bestScore: 410, bestTimeMs: 0 } }));
  assert.deepEqual(loadHistory()['2-3'], { finished: true, released: false, bestScore: 410 });
});

test('a best time of 0 arriving with other games does not beat a real one', () => {
  kept.clear();
  kept.set(HISTORY, JSON.stringify({ '2-3': { finished: true, released: false, bestScore: 410, bestTimeMs: 80_000 } }));
  const backup = exportBackup();
  backup.history = { '2-3': { finished: true, released: false, bestScore: 410, bestTimeMs: 0 } };
  mergeBackup(backup);
  assert.equal(loadHistory()['2-3'].bestTimeMs, 80_000);
});
