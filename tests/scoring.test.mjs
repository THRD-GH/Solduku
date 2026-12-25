import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatePuzzle, LEVEL_CONFIG, LEVELS } from '../src/core/classic.ts';
import { dealTarget, trophyBands, trophyForTarget, SUPERSTAR_TIER } from '../src/core/scoring.ts';
import { UNITS } from '../src/core/grid.ts';
import { Game } from '../src/game/state.ts';

const targetOf = (level, number) => {
  const p = generatePuzzle(level, number);
  return dealTarget(p, LEVEL_CONFIG[level].jokers, p.seed % 4);
};

test('every trophy band is reachable, and none is free', () => {
  for (const level of LEVELS) {
    for (const number of [1, 7]) {
      const t = targetOf(level, number);
      const bands = trophyBands(t);
      const floor = t.cards + t.units;
      assert.ok(bands[1] > floor, `${level}-${number}: Bronze costs no more than finishing`);
      assert.ok(bands[4] < t.total, `${level}-${number}: Diamond is beyond what the deal pays`);
      for (let tier = 2; tier <= 4; tier++) {
        assert.ok(bands[tier] > bands[tier - 1], `${level}-${number}: bands are out of order`);
      }
    }
  }
});

test('Superstar needs a score past the grid target, not merely equal to it', () => {
  const t = targetOf(3, 2);
  assert.notEqual(trophyForTarget(t, t.total), SUPERSTAR_TIER);
  assert.equal(trophyForTarget(t, t.total + 1), SUPERSTAR_TIER);
});

test('the target ignores aid jokers, so help is headroom rather than a higher bar', () => {
  const level = 3;
  const p = generatePuzzle(level, 9);
  const base = LEVEL_CONFIG[level].jokers;
  const plain = new Game({ level, number: 9 }, { ...p, jokerCount: base });
  const aided = new Game({ level, number: 9 }, { ...p, jokerCount: base + 3 });
  assert.equal(aided.target().total, plain.target().total, 'a dealt aid moved the target');
  assert.equal(aided.jokerPile, base + 3, 'the aid did not reach the table');

  plain.addBankedJokerToPile();
  assert.equal(plain.target().total, aided.target().total, 'a mid-deal joker moved the target');
});

test('a row, column or box that is full from the start is not in the target, because it never pays', () => {
  // Two of them in 1-1, none in 3-2.
  assert.equal(targetOf(1, 1).units, 250);
  assert.equal(targetOf(3, 2).units, 270);
});

/** Play each card where the solution has it, until this says stop. */
const playUntil = (g, stop) => {
  while (!g.completed && !stop(g)) {
    if (g.hand.length < g.handSize) g.draw();
    const [card] = g.hand;
    g.place({ kind: 'hand', index: 0 }, g.puzzle.solution.findIndex((d, i) => d === card.digit && !g.isGiven(i) && g.cardAt(i) === null));
  }
};

test('a full-hand bonus taken back counts as one less, and a low count in an old save is put right', () => {
  const id = { level: 1, number: 2 };
  const g = new Game(id, generatePuzzle(1, 2));
  playUntil(g, () => g.riskBonuses === 1);
  assert.equal(g.riskBonuses, 1);
  assert.ok(g.undo());
  assert.equal(g.riskBonuses, 0);
  assert.ok(g.redo());
  assert.equal(g.riskBonuses, 1);
  assert.equal(new Game(id, g.puzzle, { ...g.toSave(), riskBonuses: -4 }).riskBonuses, 1);
});

test('a flush is alive only while the cards left can finish it', () => {
  const id = { level: 3, number: 2 };
  const g = new Game(id, generatePuzzle(3, 2));
  playUntil(g, () => g.deckLeft < 15);
  const without = g.flushProspects().filter((p) => p.alive);
  // The same board with nothing but jokers to come: every flush is within reach again.
  g.jokerPile += 81;
  const withJokers = g.flushProspects().filter((p) => p.alive);
  assert.ok(without.length < withJokers.length, `${without.length} of ${withJokers.length}`);
  g.jokerPile -= 81;
  for (const { unit, suit } of without) {
    if (suit === -1) continue;
    const cards = [...g.hand, ...g.puzzle.deck.slice(g.deckPos)];
    const open = UNITS[unit].filter((c) => !g.isGiven(c) && g.cardAt(c) === null);
    const missing = open.filter((c) => !cards.some((card) => card.digit === g.puzzle.solution[c] && card.suit === suit));
    assert.ok(missing.length <= g.jokerPile, `unit ${unit}`);
  }
});
