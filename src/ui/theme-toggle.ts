import { nextTheme } from '../game/storage.ts';
import type { Settings, Theme } from '../game/storage.ts';
import type { AppContext } from './app-context.ts';
import { clear, el } from '../kit/dom.ts';
import { moonIcon, sunIcon } from './icons.ts';

/**
 * The night mode button on the main page's bar, as in Kakuro.
 *
 * It swaps day against whichever dark theme was last in use, so a player on
 * High contrast is given High contrast back rather than Night. That rule is
 * `nextTheme`, beside the setting it reads. The icon is the theme you will
 * get, not the one you are in: a moon by day, a sun in the dark.
 */

const LABEL: Record<Theme, string> = {
  day: 'Switch to day',
  night: 'Switch to night',
  contrast: 'Switch to high contrast',
};

function paint(button: HTMLElement, settings: Settings): void {
  const next = nextTheme(settings);
  clear(button);
  button.append(next === 'day' ? sunIcon() : moonIcon());
  button.setAttribute('aria-label', LABEL[next]);
  button.setAttribute('title', LABEL[next]);
}

export function themeToggle(app: AppContext): HTMLElement {
  const button = el('button', { class: 'icon-button theme-toggle', type: 'button' });
  paint(button, app.settings);
  button.addEventListener('click', () => app.setTheme(nextTheme(app.settings)));
  return button;
}

/** Repaint the button after the theme changed anywhere, such as in Settings, which opens over it. */
export function paintThemeToggles(settings: Settings): void {
  for (const button of document.querySelectorAll<HTMLElement>('.theme-toggle')) paint(button, settings);
}
