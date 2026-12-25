import type { Hint, HintStep, HintTechnique } from '../core/hint.ts';

export const HINT_NAMES: Record<HintTechnique, string> = {
  'hidden single': 'Hidden single',
  'naked single': 'Naked single',
  'locked candidates': 'Locked candidates',
  'naked subset': 'Naked pair or triple',
  'hidden subset': 'Hidden pair or triple',
  'x-wing': 'X-wing',
};

export const cellName = (cell: number): string => `R${Math.floor(cell / 9) + 1}C${(cell % 9) + 1}`;

const kind = (unit: number): string => (unit < 9 ? 'row' : unit < 18 ? 'column' : 'box');
const unitName = (unit: number): string => `${kind(unit)} ${(unit % 9) + 1}`;
const list = (parts: (string | number)[], last: 'and' | 'or'): string => `${parts.slice(0, -1).join(', ')} ${last} ${parts[parts.length - 1]}`;
const one = (digit: number): string => (digit === 8 ? 'an 8' : `a ${digit}`);

/** What a player can see for themselves on the board. */
function reason(step: HintStep, isJoker: (cell: number) => boolean): string {
  const { units, clears, cells, digits } = step;
  const [digit] = digits;
  const where = cellName(cells[0]);
  const names = list(cells.map(cellName), 'and');
  switch (step.technique) {
    case 'hidden single':
      return isJoker(cells[0])
        ? `In ${unitName(units[0])} only the joker on ${where} can count as ${digit}.`
        : `In ${unitName(units[0])} only ${where} can take ${one(digit)}.`;
    case 'naked single':
      return `${isJoker(cells[0]) ? `The joker on ${where} can only count as` : `${where} can only be`} ${digit}. Every other number is already in its row, column or box.`;
    case 'locked candidates':
      return `In ${unitName(units[0])} the ${digit} can only go in ${unitName(clears[0])}, so no other cell of ${unitName(clears[0])} can take ${one(digit)}.`;
    case 'naked subset':
      return `In ${unitName(units[0])}, ${names} can only be ${list(digits, 'or')}, so no other cell of ${unitName(units[0])} can take those numbers.`;
    case 'hidden subset':
      return `In ${unitName(units[0])} the numbers ${list(digits, 'and')} can only go on ${names}, so no other number fits there.`;
    case 'x-wing': {
      const both = (pair: number[]): string => `${kind(pair[0])}s ${list(pair.map((unit) => (unit % 9) + 1), 'and')}`;
      return `In ${both(units)} the ${digit} can only go in ${both(clears)}, so no other cell of those ${kind(clears[0])}s can take ${one(digit)}.`;
    }
  }
}

/** The number a hint gives, and the way to see it. */
export function hintText(hint: Hint, isJoker: (cell: number) => boolean): { answer: string; why: string } {
  const answer = [`${cellName(hint.cell)} must be ${hint.digit}.`];
  if (!hint.held) answer.push(`You hold no ${hint.digit} yet.`);
  if (hint.steps > 1) answer.push(`It takes ${hint.steps} steps to see that.`);
  const why = reason(hint.first, isJoker);
  return { answer: answer.join(' '), why: hint.steps > 1 ? `Step 1: ${why}` : why };
}
