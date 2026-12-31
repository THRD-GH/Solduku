import { UNITS } from '../core/grid.ts';
import { SUIT_GLYPHS } from '../core/types.ts';
import { QUEST_BONUS, RISK_BONUS } from '../core/scoring.ts';
import { POINTS } from '../game/state.ts';
import type { Game } from '../game/state.ts';
import { el } from '../kit/dom.ts';
import { openOverlay } from '../kit/panels.ts';
import { many, word } from '../kit/words.ts';

const unitName = (unit: number): string =>
  unit < 9 ? `Row ${unit + 1}` : unit < 18 ? `Column ${unit - 8}` : `Box ${unit - 17}`;

/**
 * The scoring table, how to score better, and — mid-deal — where the flush
 * money still is on this board.
 */
export function openScoring(game: Game | null): void {
  openOverlay((close) => {
    const done = el('button', { class: 'btn wide' }, 'Close');
    done.addEventListener('click', close);

    const parts: (HTMLElement | string)[] = [el('h2', {}, 'Scoring')];

    // What the score bar is measured against.
    if (game !== null) {
      const target = game.target();
      const units = target.units / POINTS.unit;
      const full = UNITS.length - units;
      const flushes = target.flushed
        .map((f) => `${unitName(f.unit)} in ${SUIT_GLYPHS[f.suit]}`)
        .join(', ');
      parts.push(
        el('p', { class: 'summary' }, `The target for this deal is ${target.total}:`),
        el(
          'ul',
          {},
          el('li', {}, `${target.cards} for the cards: one point for every open cell.`),
          el(
            'li',
            {},
            full === 0
              ? `${target.units} for the ${many(units, 'row, column or box', 'rows, columns and boxes')}.`
              : `${target.units} for ${many(units, 'row, column or box', 'rows, columns and boxes')}. The other ${word(full, 'one is', `${full} are`)} full from the start.`,
          ),
          el(
            'li',
            {},
            target.flush === 0
              ? 'No flush is possible with the suits this deal holds.'
              : `${target.flush} for ${word(target.flushed.length, 'this flush', `these ${many(target.flushed.length, 'flush', 'flushes')}`)}: ${flushes}.`,
          ),
          target.quest === 0 ? '' : el('li', {}, `${target.quest} for the flush quest.`),
        ),
        el(
          'p',
          { class: 'intro-note' },
          'A very good run can pass it: another choice of flushes may pay more, and full-hand bonuses come on top.',
        ),
        el('h3', {}, 'The rules'),
      );
    }

    parts.push(
      el(
        'ul',
        {},
        el('li', {}, `+${POINTS.place} for every card placed.`),
        el('li', {}, `+${POINTS.unit} for completing a row, column or box.`),
        el(
          'li',
          {},
          `+${POINTS.flushPerCard} per card when a completed unit is a flush: every card you played into it shares one suit (3 cards minimum; jokers count as any suit).`,
        ),
        el('li', {}, `+${RISK_BONUS} more when the card that completes a row, column or box is played from a full hand.`),
        el('li', {}, `+${QUEST_BONUS} for the flush quest: once a deal, for the first flush in the suit the deal asks for.`),
      ),
      el('h3', {}, 'How to score better'),
      el(
        'ul',
        {},
        el(
          'li',
          {},
          'Pick a flush target early. A box with few givens is best, because a flush pays per card.',
        ),
        el(
          'li',
          {},
          'Play one suit into that unit. One card of another suit loses the flush.',
        ),
        el(
          'li',
          {},
          'If a card has the right digit but the wrong suit, park it in a free cell.',
        ),
        el(
          'li',
          {},
          'A joker is worth most as the last card of a flush, because it counts as the suit you need.',
        ),
        el(
          'li',
          {},
          'Units overlap: a cell sits in a row, a column and a box. One card can land three completion bonuses at once, so watch for cells that close more than one unit.',
        ),
        el(
          'li',
          {},
          'Most of the extra points come from flushes, so protect the ones you can still finish.',
        ),
      ),
    );

    if (game !== null) {
      const prospects = game.flushProspects().slice(0, 6);
      const completed = game.completedFlushes();
      parts.push(
        el(
          'p',
          { class: 'summary' },
          game.questComplete
            ? `Flush quest complete: ${SUIT_GLYPHS[game.questSuit]} +${QUEST_BONUS} banked.`
            : game.completed
              ? `The flush quest was a ${SUIT_GLYPHS[game.questSuit]} flush. This time there was none.`
              : `Flush quest: complete any ${SUIT_GLYPHS[game.questSuit]} flush for +${QUEST_BONUS}.`,
        ),
      );
      parts.push(el('h3', {}, 'On this board'));
      if (completed.length > 0) {
        const ledger = el('div', { class: 'prospects' });
        for (const flush of completed) {
          ledger.append(
            el(
              'div',
              { class: 'prospect alive' },
              el('span', { class: 'p-unit' }, unitName(flush.unit)),
              el(
                'span',
                { class: 'p-state' },
                `${flush.played}-card flush ${SUIT_GLYPHS[flush.suit]} · +${flush.points}`,
              ),
            ),
          );
        }
        parts.push(ledger);
      }
      if (game.completed) {
        if (completed.length === 0) parts.push(el('p', { class: 'summary' }, 'No flushes this time.'));
      } else if (prospects.length === 0) {
        parts.push(el('p', { class: 'summary' }, 'No cards played into open units yet.'));
      } else {
        const list = el('div', { class: 'prospects' });
        for (const p of prospects) {
          const suit = p.suit === -1 ? 'jokers' : SUIT_GLYPHS[p.suit];
          list.append(
            el(
              'div',
              { class: `prospect ${p.alive ? 'alive' : 'lost'}` },
              el('span', { class: 'p-unit' }, unitName(p.unit)),
              el(
                'span',
                { class: 'p-state' },
                p.alive
                  ? `${p.played} down in ${suit} · ${p.open} to go · worth +${p.potential}`
                  : `flush lost · completion still +${POINTS.unit}`,
              ),
            ),
          );
        }
        parts.push(list);
      }
    }

    return el('div', { class: 'panel' }, ...parts, el('div', { class: 'panel-footer' }, done));
  });
}
