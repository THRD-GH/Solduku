import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatePuzzle } from '../src/core/classic.ts';
import { HINT_BOARD, PEERS, UNITS } from '../src/core/grid.ts';
import { findHint as findOnBoard } from '../src/kit/hint.ts';
import { Game } from '../src/game/state.ts';
import { HINT_NAMES, hintText } from '../src/ui/hint-text.ts';

/** As Game.hint() asks for it. */
const findHint = (board, taken, first) => {
  const hint = findOnBoard(board, HINT_BOARD, { taken, first });
  return hint && { ...hint, held: first.has(hint.digit) };
};

/** Play every card where the solution has it, until `cards` are down. */
function playWell(g, cards) {
  const { solution } = g.puzzle;
  for (let n = 0; n < cards; n++) {
    if (g.hand.length === 0) g.draw();
    const cell = solution.findIndex((d, i) => d === g.hand[0].digit && g.placed[i] === null && !g.isGiven(i));
    assert.ok(g.place({ kind: 'hand', index: 0 }, cell));
  }
}

test('a hint names the right number, or the deal is known to be lost', () => {
  let named = 0;
  let lost = 0;
  for (let level = 1; level <= 6; level++) {
    for (let number = 1; number <= 4; number++) {
      const g = new Game({ level, number }, generatePuzzle(level, number));
      playWell(g, 6 + number * 3);
      assert.equal(g.lost, false, `${level}-${number} played by its solution`);
      const hint = g.hint();
      if (hint !== null) {
        named++;
        assert.equal(hint.digit, g.puzzle.solution[hint.cell], `${level}-${number}`);
      }

      // One card on a cell that takes it, and is not its own.
      if (g.hand.length === 0) g.draw();
      const h = g.hand.findIndex((card) => g.legalCells(card).some((i) => g.puzzle.solution[i] !== card.digit));
      if (h < 0) continue;
      const card = g.hand[h];
      g.place({ kind: 'hand', index: h }, g.legalCells(card).find((i) => g.puzzle.solution[i] !== card.digit));
      lost++;
      assert.equal(g.lost, true, `${level}-${number} with a wrong card`);
      assert.ok(g.undo());
      assert.equal(g.lost, false, `${level}-${number} with the wrong card taken back`);
    }
  }
  assert.ok(named >= 8 && lost >= 15, `${named} hints and ${lost} lost deals prove little`);
});

/** Whether the reason can be seen on this board, with nothing worked out before it. */
function trueOn(board, { technique, units, clears, cells, digits }) {
  const can = (c, d) => board[c] === 0 && PEERS[c].every((p) => board[p] !== d);
  const places = (unit, d) => UNITS[unit].filter((c) => can(c, d));
  const within = (some, all) => some.every((c) => all.includes(c));
  const only = (c) => [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => can(c, d));
  switch (technique) {
    case 'hidden single':
      return places(units[0], digits[0]).join() === cells.join();
    case 'naked single':
      return only(cells[0]).join() === digits.join();
    case 'locked candidates':
      return places(units[0], digits[0]).length > 0 && within(places(units[0], digits[0]), UNITS[clears[0]]);
    case 'naked subset':
    case 'naked quad':
      return cells.length === digits.length && cells.every((c) => within(only(c), digits));
    case 'hidden subset':
    case 'hidden quad':
      return cells.length === digits.length && digits.every((d) => within(places(units[0], d), cells));
    case 'x-wing':
    case 'swordfish':
    case 'jellyfish':
      return units.every((unit) => within(places(unit, digits[0]), clears.flatMap((u) => UNITS[u])));
  }
}

test('hints lead on, each with a reason that can be seen on the board', () => {
  const seen = new Set();
  for (let level = 1; level <= 6; level++) {
    for (let number = 1; number <= 3; number++) {
      const { givens, solution } = generatePuzzle(level, number);
      const board = [...givens];
      // The player holds two numbers at a time. Two cells have a joker on them.
      const open = board.flatMap((d, i) => (d === 0 ? [i] : []));
      const jokers = new Set([open[number], open[open.length - number]]);
      for (let turn = 0; board.some((d, i) => d === 0 && !jokers.has(i)); turn++) {
        const held = new Set([1 + (turn % 9), 1 + ((turn * 4 + 3) % 9)]);
        const hint = findHint(board, jokers, held);
        const at = `${level}-${number}, turn ${turn}`;
        if (hint === null) {
          board[board.findIndex((d, i) => d === 0 && !jokers.has(i))] = solution[board.findIndex((d, i) => d === 0 && !jokers.has(i))];
          continue;
        }
        assert.equal(hint.digit, solution[hint.cell], at);
        assert.ok(board[hint.cell] === 0 && !jokers.has(hint.cell), `${at}: a cell that takes a card`);
        assert.equal(hint.held, held.has(hint.digit), at);
        assert.ok(trueOn(board, hint.first), `${at}: ${hintText(hint, (c) => jokers.has(c)).why}`);
        if (hint.steps === 1) assert.deepEqual([hint.first.cells, hint.first.digits], [[hint.cell], [hint.digit]], at);
        seen.add(hint.first.technique);
        board[hint.cell] = hint.digit;
      }
    }
  }
  assert.ok(seen.has('hidden single') && seen.has('naked single') && seen.has('locked candidates'), [...seen].join());
});

test('a hint puts a number the player holds first, and says when there is none', () => {
  const g = new Game({ level: 3, number: 1 }, generatePuzzle(3, 1));
  const board = g.puzzle.givens;
  const free = findHint(board, new Set(), new Set());
  assert.equal(free.held, false);
  assert.match(hintText(free, () => false).answer, /You hold no \d yet\.$/);
  const first = findHint(board, new Set(), new Set([g.puzzle.solution[board.indexOf(0)]]));
  assert.equal(first.held, true);
  assert.equal(first.digit, g.puzzle.solution[board.indexOf(0)]);
});

test('every technique a hint can use has a name and words of its own', () => {
  const say = (technique, units, clears, cells, digits) =>
    hintText({ cell: 0, digit: 5, steps: 2, held: true, first: { technique, units, clears, cells, digits } }, () => false).why;
  assert.equal(
    say('swordfish', [0, 3, 6], [16, 10, 13], [1, 4, 28, 34, 55, 58], [5]),
    'Step 1: In rows 1, 4 and 7 the 5 can only go in columns 2, 5 and 8, so no other cell of those columns can take a 5.',
  );
  assert.match(say('jellyfish', [9, 11, 13, 15], [0, 2, 4, 6], [0, 18, 2, 20, 4, 22, 6, 24], [8]), /^Step 1: In columns 1, 3, 5 and 7 the 8 .* rows 1, 3, 5 and 7, .* take an 8\.$/);
  assert.match(say('naked quad', [0], [0], [0, 1, 2, 3], [1, 2, 3, 4]), /R1C1, R1C2, R1C3 and R1C4 can only be 1, 2, 3 or 4/);
  assert.match(say('hidden quad', [18], [], [0, 1, 9, 10], [1, 2, 3, 4]), /In box 1 the numbers 1, 2, 3 and 4 can only go on/);
  assert.deepEqual(Object.keys(HINT_NAMES).length, 10);
});
