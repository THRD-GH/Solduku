import { test } from 'node:test';
import assert from 'node:assert/strict';
import './stub-storage.mjs';

const { challenges, targetReached } = await import('../src/game/challenges.ts');

/** By the calendar of whoever runs this, as in the game. */
const at = (day, hour = 12, minute = 0) => challenges(new Date(2026, 11, day, hour, minute));

test('the weekly deal stays from Monday to Sunday, the daily one changes at midnight', () => {
  // 21 December 2026 is a Monday.
  const [, monday] = at(21, 0, 0);
  for (let day = 21; day <= 27; day++) assert.deepEqual(at(day, 23, 59)[1], monday, `December ${day}`);
  assert.notDeepEqual(at(20, 23, 59)[1].id, monday.id);
  assert.notDeepEqual(at(28, 0, 0)[1].id, monday.id);

  assert.deepEqual(at(23, 0, 0)[0], at(23, 23, 59)[0]);
  assert.notDeepEqual(at(23, 23, 59)[0].id, at(24, 0, 0)[0].id);
});

test('every challenge of the next three years is a deal that exists, and no two in a row are the same', () => {
  let last = [];
  for (let day = 0; day < 1100; day++) {
    const now = challenges(new Date(2026, 11, 1 + day, 12));
    for (const { id } of now) {
      assert.ok(Number.isInteger(id.level) && id.level >= 1 && id.level <= 6);
      assert.ok(Number.isInteger(id.number) && id.number >= 1 && id.number <= 500);
    }
    if (last.length) assert.notDeepEqual(now[0].id, last[0].id);
    last = now;
  }
});

test('a target is reached by the best score of that deal', () => {
  const [daily] = at(23);
  const key = `${daily.id.level}-${daily.id.number}`;
  const won = (bestScore) => ({ [key]: { finished: true, released: false, bestScore } });
  assert.equal(targetReached({}, daily), false);
  assert.equal(targetReached(won(daily.target - 1), daily), false);
  assert.equal(targetReached(won(daily.target), daily), true);
});
