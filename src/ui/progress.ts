import { LEVELS, LEVEL_NAMES } from '../core/classic.ts';
import { displayPuzzleId } from '../core/types.ts';
import type { Level } from '../core/types.ts';
import { challenges, targetReached } from '../game/challenges.ts';
import type { Challenge } from '../game/challenges.ts';
import { freeSlotBank, levelHighScores, levelStats, levelTrophy, loadHistory, progression, totalStats, TROPHY_NAMES, unlockedCardBacks } from '../game/storage.ts';
import { SUPERSTAR_TIER } from '../core/scoring.ts';
import { trophyIcon } from './glyphs.ts';
import type { History } from '../game/storage.ts';
import { el, formatTime } from '../kit/dom.ts';
import { openOverlay } from '../kit/panels.ts';
import { many } from '../kit/words.ts';
import type { AppContext } from './app-context.ts';

const ACHIEVEMENTS: { id: string; label: string; hint: string }[] = [
  { id: 'first-deal', label: 'First Deal', hint: 'Win your first deal.' },
  { id: 'flush-finder', label: 'Flush Finder', hint: 'Win a new deal with at least one flush.' },
  { id: 'risk-taker', label: 'Risk Taker', hint: 'Win a new deal and complete a row, column or box from a full hand.' },
  { id: 'quest-chaser', label: 'Quest Chaser', hint: 'Win a new deal and finish its flush quest.' },
  { id: 'last-laugh', label: 'Last Laugh', hint: 'Win a new deal after the extra-joker rescue.' },
  { id: 'clean-streak-3', label: 'Clean Streak', hint: 'Win three new deals in a row without Joker aid, banked jokers or bonus slots.' },
];



function collection(history: History, level: Level): number {
  let won = 0;
  for (let n = 1; n <= 10; n++) if (history[`${level}-${n}`]?.finished) won++;
  return won;
}

function records(history: History): string {
  let score = 0;
  let fastest: number | null = null;
  let flushes = 0;
  let aids: number | null = null;
  for (const rec of Object.values(history)) {
    score = Math.max(score, rec.bestScore ?? 0);
    if (rec.bestTimeMs !== undefined && (fastest === null || rec.bestTimeMs < fastest)) fastest = rec.bestTimeMs;
    flushes = Math.max(flushes, rec.mostFlushes ?? 0);
    if (rec.fewestAids !== undefined && (aids === null || rec.fewestAids < aids)) aids = rec.fewestAids;
  }
  const time = fastest === null ? '—' : `${Math.floor(fastest / 60_000)}:${String(Math.floor((fastest % 60_000) / 1000)).padStart(2, '0')}`;
  return `Best score ${score || '—'} · fastest ${time} · most flushes ${flushes || '—'} · fewest aids ${aids ?? '—'}`;
}

export function openProgress(ctx: AppContext): void {
  ctx.history = loadHistory();
  openOverlay((close) => {
    const p = progression();
    const totals = totalStats(ctx.history);
    const challengeButton = (challenge: Challenge): HTMLButtonElement => {
      const { label, id, target } = challenge;
      const state = targetReached(ctx.history, challenge) ? `target of ${target} reached` : `${target}+`;
      const b = el(
        'button',
        { class: 'btn' },
        `${label}: ${LEVEL_NAMES[id.level]} `,
        // Or a narrow button ends its line at the hyphen.
        el('span', { style: 'white-space: nowrap' }, displayPuzzleId(id)),
        ` · ${state}`,
      );
      b.addEventListener('click', () => {
        close();
        ctx.playPuzzle(id);
      });
      return b;
    };
    const badges = el('div', { class: 'progress-list' });
    for (const a of ACHIEVEMENTS) {
      badges.append(el('div', { class: `progress-row ${p.achievements.includes(a.id) ? 'done' : ''}` }, el('b', {}, a.label), el('small', {}, a.hint)));
    }
    const mastery = el('div', { class: 'progress-list' });
    for (const level of LEVELS) {
      // Trophies are graded against each deal, so there is no fixed next score
      // to quote here — only which tier the level has reached so far.
      const tier = Math.max(p.mastery[level] ?? 0, levelTrophy(ctx.history, level));
      const best = levelStats(ctx.history, level).bestScore;
      const next =
        tier >= SUPERSTAR_TIER
          ? 'Superstar earned'
          : tier >= 4
            ? 'Diamond complete'
            : `next ${TROPHY_NAMES[tier + 1]}`;
      mastery.append(
        el(
          'div',
          { class: 'progress-row' },
          el(
            'b',
            {},
            tier > 0 ? el('span', { class: `row-trophy tier-${tier}` }, trophyIcon()) : '',
            LEVEL_NAMES[level],
          ),
          el('small', {}, `${TROPHY_NAMES[tier]} trophy · best ${best ?? '—'} · ${next} · collection ${collection(ctx.history, level)}/10`),
        ),
      );
    }
    const highScores = el('div', { class: 'highscore-groups' });
    for (const level of LEVELS) {
      const scores = levelHighScores(ctx.history, level);
      const rows = el('div', { class: 'highscore-rows' });
      if (scores.length === 0) {
        rows.append(el('small', { class: 'highscore-empty' }, 'No completed deals yet'));
      } else {
        for (const [index, entry] of scores.entries()) {
          const replay = el(
            'button',
            { class: 'highscore-row', 'aria-label': `Replay ${displayPuzzleId(entry.id)}` },
            el('span', { class: 'highscore-rank' }, `#${index + 1}`),
            el('span', { class: 'highscore-deal' }, displayPuzzleId(entry.id)),
            el('b', {}, String(entry.score)),
          );
          replay.addEventListener('click', () => {
            close();
            ctx.playPuzzle(entry.id);
          });
          rows.append(replay);
        }
      }
      highScores.append(
        el(
          'section',
          { class: 'highscore-group' },
          el('h4', {}, LEVEL_NAMES[level]),
          rows,
        ),
      );
    }
    const closeButton = el('button', { class: 'btn wide' }, 'Close');
    closeButton.addEventListener('click', close);
    return el(
      'div',
      { class: 'panel' },
      el('h2', {}, 'Progress'),
      el(
        'div',
        { class: 'home-tally progress-tally' },
        el('div', {}, el('b', {}, `${totals.finished}/${totals.played}`), el('small', {}, 'deals won')),
        el('div', {}, el('b', {}, totals.averageTimeMs === null ? '—' : formatTime(totals.averageTimeMs)), el('small', {}, 'average time')),
        el('div', {}, el('b', {}, String(totals.bestScore ?? '—')), el('small', {}, 'best score')),
        el('div', {}, el('b', {}, String(totals.mostFlushes ?? '—')), el('small', {}, 'most flushes')),
      ),
      el('p', { class: 'summary' }, `${many(p.successfulGames, 'first-time win')} · clean streak ${p.cleanStreak} · best ${p.bestCleanStreak}`),
      el('p', { class: 'summary' }, `${many(freeSlotBank(), 'bonus free slot')} banked · card backs: ${unlockedCardBacks().join(', ')}`),
      el('p', { class: 'summary' }, records(ctx.history)),
      el('h3', {}, 'Challenges'),
      el('div', { class: 'actions', style: 'grid-template-columns: 1fr 1fr' }, ...challenges().map(challengeButton)),
      el('h3', {}, 'High scores'), el('p', { class: 'summary' }, 'Tap a high-score deal to replay it.'), highScores,
      el('h3', {}, 'Score trophies & collections'), mastery,
      el('h3', {}, 'Achievements'), el('p', { class: 'summary' }, 'Only the first win of a deal counts.'), badges,
      el('div', { class: 'panel-footer' }, closeButton),
    );
  });
}
