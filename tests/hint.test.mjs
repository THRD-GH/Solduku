import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatePuzzle } from '../src/core/classic.ts';
import { Game } from '../src/game/state.ts';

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
      const step = g.hintStep();
      if (step?.solved) {
        named++;
        assert.equal(step.solved.digit, g.puzzle.solution[step.solved.cell], `${level}-${number}`);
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
