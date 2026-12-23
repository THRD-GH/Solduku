import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatePuzzle } from '../src/core/classic.ts';
import { Game } from '../src/game/state.ts';

/** "No moves left" has to come as soon as it is true, whatever made it true. */

const fits = (g) => [...g.hand, ...g.free].some((card) => card !== null && g.legalCells(card).length > 0);

/** Worked out from the table alone, not from anything the game has kept. */
const stuck = (g) => {
  if (g.completed || fits(g)) return false;
  const room = g.hand.length < g.handSize || g.free.includes(null);
  return !(room && (g.deckLeft > 0 || g.jokerPile > 0));
};

/** Play badly on purpose, and look after every single step. */
function playBadly(level, number, look) {
  const g = new Game({ level, number }, generatePuzzle(level, number));
  look(g, 'deal');
  for (let step = 0; step < 400 && !g.dead && !g.completed; step++) {
    const h = g.hand.findIndex((card) => g.legalCells(card).length > 0);
    const f = g.free.findIndex((card) => card !== null && g.legalCells(card).length > 0);
    if (h >= 0) g.place({ kind: 'hand', index: h }, g.legalCells(g.hand[h]).at(-1));
    else if (f >= 0) g.place({ kind: 'free', index: f }, g.legalCells(g.free[f]).at(-1));
    else if (g.canDraw()) g.draw();
    else if (g.canDrawJoker()) g.drawJoker();
    else if (g.hand.length > 0 && g.free.includes(null)) g.stash(0, g.free.indexOf(null));
    look(g, `step ${step}`);
    if (step % 9 === 4 && g.canUndo()) {
      g.undo();
      look(g, `undo at ${step}`);
      g.redo();
      look(g, `redo at ${step}`);
    }
  }
  return g;
}

test('a stuck deal is known as one after every kind of step, and again when it is opened', () => {
  let ended = 0;
  for (const [level, number] of [[1, 2], [2, 6], [3, 4], [4, 8], [5, 3], [6, 3], [6, 7], [6, 11]]) {
    const g = playBadly(level, number, (game, when) => {
      assert.equal(game.dead, stuck(game), `${level}-${number}, ${when}`);
    });
    if (!g.dead) continue;
    ended++;
    assert.equal(new Game(g.id, g.puzzle, structuredClone(g.toSave())).dead, true, `${level}-${number} opened again`);
    assert.ok(g.undo());
    assert.equal(g.dead, stuck(g), `${level}-${number} after undo`);
  }
  assert.ok(ended >= 5, `only ${ended} of these deals got stuck, so this proves little`);
});

test('drawing the card that fits nowhere ends the deal there and then', () => {
  const g = new Game({ level: 6, number: 3 }, generatePuzzle(6, 3));
  // Every open cell sees a 9, and the hand and the free cell hold nothing else.
  const nine = { digit: 9, suit: 0 };
  const open = [...Array(81).keys()].filter((i) => !g.isGiven(i));
  g.legal = (cell, card) => card.digit !== 9 && open.includes(cell) && g.placed[cell] === null;
  g.hand = [nine, nine];
  g.free = [nine];
  g.puzzle.deck[g.deckPos] = nine;
  assert.equal(g.draw(), 1);
  assert.equal(g.dead, true);
});

test('with nothing left to draw, an empty free cell is no way on', () => {
  const g = new Game({ level: 1, number: 2 }, generatePuzzle(1, 2));
  g.legal = () => false;
  g.deckPos = g.puzzle.deck.length;
  g.jokerPile = 0;
  assert.equal(g.anyMove(), false);
  g.jokerPile = 1;
  assert.equal(g.anyMove(), true, 'parking a card makes room for the joker');
});
