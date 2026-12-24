// The SVG fallback: draws one group from the font outlines when positioned text cannot show it
// (a damage mark, a lost sign, a rotated sign). The outlines come from outlines.json, which
// tools/hiero/outlines.py makes for the signs that need it.
import { DAMAGE_FIRST } from './chars.ts';
import { outlines, tables } from './data.ts';
import { rotationAngle, type QuadratLayout } from './layout.ts';

const UNITS = 1000; // the SVG user units of one em

const n = (value: number): string => String(Math.round(value * 10) / 10);

/** Hatching over a rectangle: parallel strokes that fall from left to right. Coordinates in user units. */
function hatch(x: number, y: number, w: number, h: number): string {
  const step = 90;
  const parts: string[] = [];
  for (let c = step / 2; c < w + h; c += step) {
    // The line x' + y' = c, clipped to the rectangle.
    const x0 = Math.min(c, w);
    const y0 = c - x0;
    const y1 = Math.min(c, h);
    const x1 = c - y1;
    parts.push(`M${n(x + x0)} ${n(y + y0)}L${n(x + x1)} ${n(y + y1)}`);
  }
  return `<path d="${parts.join('')}" fill="none" stroke="currentColor" stroke-width="22" opacity=".55"/>`;
}

export class MissingOutline extends Error {
  readonly cp: number;
  constructor(cp: number) {
    super(`outlines.json has no outline for U+${cp.toString(16).toUpperCase()}; run tools/hiero/outlines.py`);
    this.name = 'MissingOutline';
    this.cp = cp;
  }
}

/** One quadrat as an inline SVG, one em high. The label is the text that a screen reader announces. */
export function quadratSvg(layout: QuadratLayout, label: string): string {
  const { paths, unitsPerEm } = outlines();
  const k = UNITS / unitsPerEm;
  const out: string[] = [];
  for (const { leaf, x, y, w, h, scale } of layout.placed) {
    const X = x * UNITS;
    const Y = y * UNITS;
    const W = w * UNITS;
    const H = h * UNITS;
    if (leaf.type === 'lost') out.push(hatch(X, Y, W, H));
    if (leaf.type !== 'sign') continue;
    const path = paths.get(leaf.cp);
    const glyph = tables().glyphs.get(leaf.cp);
    if (!path || !glyph) throw new MissingOutline(leaf.cp);
    // The outline is in font units with y upward and the origin on the baseline. Bring the ink box to (0, 0),
    // turn y downward, then rotate, mirror, scale and move it to its place.
    const gw = glyph.w * UNITS;
    const gh = glyph.h * UNITS;
    const angle = leaf.rotation ? (rotationAngle(leaf.rotation) ?? 0) : 0;
    const steps = [
      `translate(${n(X + W / 2)} ${n(Y + H / 2)})`,
      `scale(${n(scale * 1000) === '1000' ? '1' : String(Math.round(scale * 1000) / 1000)})`,
      angle ? `rotate(${angle})` : '',
      leaf.mirror ? 'scale(-1 1)' : '',
      `translate(${n(-gw / 2)} ${n(-gh / 2)})`,
      `translate(${n(-glyph.left * UNITS)} ${n((1 - glyph.top) * UNITS)}) scale(${k} ${-k})`,
    ];
    out.push(`<path transform="${steps.filter(Boolean).join(' ')}" d="${path}"/>`);
    const mask = leaf.damage ? leaf.damage - DAMAGE_FIRST + 1 : 0;
    // The four quarters of the sign: bit 1 top start, bit 2 bottom start, bit 4 top end, bit 8 bottom end.
    if (mask & 1) out.push(hatch(X, Y, W / 2, H / 2));
    if (mask & 2) out.push(hatch(X, Y + H / 2, W / 2, H / 2));
    if (mask & 4) out.push(hatch(X + W / 2, Y, W / 2, H / 2));
    if (mask & 8) out.push(hatch(X + W / 2, Y + H / 2, W / 2, H / 2));
  }
  const width = Math.round(layout.width * UNITS);
  const safe = label.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return (
    // The size and the fill are attributes, so the drawing is right in a page that has lost its stylesheet.
    `<svg class="g" role="img" aria-label="${safe}" viewBox="0 0 ${width} ${UNITS}" ` +
    `width="${Math.round(layout.width * 100) / 100}em" height="1em" fill="currentColor">${out.join('')}</svg>`
  );
}
