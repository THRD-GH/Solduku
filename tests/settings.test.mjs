import { test } from 'node:test';
import assert from 'node:assert/strict';

/** The night mode button, and settings saved before there was one. */

const kept = new Map();
globalThis.localStorage = {
  get length() {
    return kept.size;
  },
  key: (i) => [...kept.keys()][i] ?? null,
  getItem: (k) => kept.get(k) ?? null,
  setItem: (k, v) => void kept.set(k, String(v)),
  removeItem: (k) => void kept.delete(k),
};

const { exportBackup, importBackup, loadSettings, mergeBackup, nextTheme } = await import('../src/game/storage.ts');

const KEY = 'sd:v1:settings';
const stored = (settings) => {
  kept.clear();
  if (settings) kept.set(KEY, JSON.stringify(settings));
};

test('night mode goes to day, and back to the dark theme last in use', () => {
  assert.equal(nextTheme({ theme: 'day', darkTheme: 'night' }), 'night');
  assert.equal(nextTheme({ theme: 'day', darkTheme: 'contrast' }), 'contrast');
  assert.equal(nextTheme({ theme: 'night', darkTheme: 'night' }), 'day');
  assert.equal(nextTheme({ theme: 'contrast', darkTheme: 'contrast' }), 'day');
});

test('a player on High contrast before the button existed gets High contrast back', () => {
  stored({ theme: 'contrast', palette: 'baize' });
  assert.equal(loadSettings().darkTheme, 'contrast');
});

test('everyone else starts with Night', () => {
  stored(null);
  assert.equal(loadSettings().darkTheme, 'night');
  stored({ theme: 'day' });
  assert.equal(loadSettings().darkTheme, 'night');
  stored({ theme: 'day', darkTheme: 'day' });
  assert.equal(loadSettings().darkTheme, 'night');
});

test('settings already saved are read as they were', () => {
  const mine = {
    theme: 'day',
    palette: 'claret',
    highlightLegal: false,
    showSafeMoves: true,
    jokerAid: 'generous',
    jokerSpend: 2,
    cardBack: 'royal',
    keepAwake: false,
    showTimer: false,
    warnDeadGrid: false,
    introSeen: true,
  };
  stored(mine);
  assert.deepEqual(loadSettings(), { ...mine, darkTheme: 'night', landscapeSide: 'right', deckSide: 'right' });
});

test('an older backup keeps High contrast too, restored or arriving in a link', () => {
  stored({ theme: 'contrast' });
  const backup = JSON.parse(JSON.stringify(exportBackup()));
  delete backup.settings.darkTheme;

  stored({ theme: 'day' });
  importBackup(backup);
  assert.equal(JSON.parse(kept.get(KEY)).darkTheme, 'contrast');

  stored(null);
  mergeBackup(backup);
  assert.equal(JSON.parse(kept.get(KEY)).darkTheme, 'contrast');
});

test('the cards and the deck are on the right, unless the player says otherwise', () => {
  const sides = () => [loadSettings().landscapeSide, loadSettings().deckSide];
  stored(null);
  assert.deepEqual(sides(), ['right', 'right']);
  stored({ theme: 'day', landscapeSide: 'left', deckSide: 'up' });
  assert.deepEqual(sides(), ['left', 'right']);

  stored({ landscapeSide: 'left', deckSide: 'left' });
  const backup = JSON.parse(JSON.stringify(exportBackup()));
  stored(null);
  importBackup(backup);
  assert.deepEqual(sides(), ['left', 'left']);

  // A backup from before there were these two.
  delete backup.settings.landscapeSide;
  delete backup.settings.deckSide;
  importBackup(backup);
  assert.deepEqual(sides(), ['right', 'right']);
  stored(null);
  mergeBackup(backup);
  assert.deepEqual(sides(), ['right', 'right']);
});
