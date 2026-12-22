/**
 * The icons on the main page's bar, the same drawings as Kakuro's so that the
 * games match. Drawn rather than typed: as characters, some phones show the
 * cog and the moon as coloured emoji and others as an empty box.
 */
const NS = 'http://www.w3.org/2000/svg';

function icon(...parts: [string, Record<string, string>][]): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const [tag, attrs] of parts) {
    const node = document.createElementNS(NS, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    svg.append(node);
  }
  return svg;
}

/** Stroked outline. */
const line = {
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '1.6',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
};

/** How to play: a question mark in a ring. */
export const helpIcon = (): SVGSVGElement =>
  icon(
    ['circle', { ...line, cx: '8', cy: '8', r: '6.4' }],
    ['path', { ...line, d: 'M6.1 6.2a1.95 1.95 0 1 1 2.75 1.78c-.55.25-.85.7-.85 1.3v.45' }],
    ['circle', { cx: '8', cy: '11.6', r: '0.95', fill: 'currentColor' }],
  );

/**
 * A cog of eight teeth, worked out rather than typed: as the ⚙ character
 * several phones drew it as a coloured emoji, and others as a speck.
 */
const COG = ((): string => {
  const teeth = 8;
  const outer = 6.9;
  const inner = 5.1;
  const half = Math.PI / teeth;
  const points: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const at = (i * 2 * Math.PI) / teeth - Math.PI / 2;
    const corners: [number, number][] = [
      [inner, -half * 0.62],
      [outer, -half * 0.36],
      [outer, half * 0.36],
      [inner, half * 0.62],
    ];
    for (const [radius, offset] of corners) {
      points.push(`${(8 + radius * Math.cos(at + offset)).toFixed(2)} ${(8 + radius * Math.sin(at + offset)).toFixed(2)}`);
    }
  }
  return `M${points.join('L')}Z`;
})();

/** Settings. */
export const settingsIcon = (): SVGSVGElement =>
  icon(
    ['path', { ...line, 'stroke-width': '1.4', d: COG }],
    ['circle', { ...line, 'stroke-width': '1.4', cx: '8', cy: '8', r: '2.1' }],
  );

/**
 * A crescent: the dark themes.
 *
 * Two discs of the same radius, one bitten out of the other, worked out rather
 * than eyeballed — a disc at (8, 7.9) and the bite at (11.4, 4.5), both r=5.4,
 * which draws between 2.6 and 13.1 across and 2.8 and 13.3 down: the box the
 * chart and the cog beside it keep to.
 */
export const moonIcon = (): SVGSVGElement =>
  icon(['path', { ...line, d: 'M6.28 2.78A5.4 5.4 0 1 0 13.12 9.62A5.4 5.4 0 0 1 6.28 2.78Z' }]);

/** The sun: day. A disc and eight rays, each as short as the gap it stands off. */
export const sunIcon = (): SVGSVGElement =>
  icon(
    ['circle', { ...line, cx: '8', cy: '8', r: '3.1' }],
    [
      'path',
      {
        ...line,
        d: 'M8 1.4v1.5M8 13.1v1.5M1.4 8h1.5M13.1 8h1.5M3.35 3.35l1.05 1.05M11.6 11.6l1.05 1.05M12.65 3.35l-1.05 1.05M4.4 11.6l-1.05 1.05',
      },
    ],
  );

/** Stats: a chart of three bars, rising, on its baseline. */
export const statsIcon = (): SVGSVGElement =>
  icon(['path', { ...line, d: 'M2.5 14h11M4.5 11.5V9M8 11.5V5.5M11.5 11.5V2.5' }]);
