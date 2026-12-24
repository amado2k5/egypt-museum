// Turns Unicode hieroglyphic text into HTML: real characters, laid out in quadrats at build time.
//
//   <span class="hiero" lang="egy" role="img" aria-label="…">     the whole string
//     <span class="q w98">                                        one quadrat, an inline block one em high
//       <span class="s x0 y12 z100">𓇋</span>                      a sign at its place
//       <span class="k" hidden>𓐰</span>                          a format control: in the text, no space
//       …
//     <span class="e ec b2">…</span>                              a cartouche around its quadrats
//
// The page needs site/styles/hiero.css. No element carries a `style` attribute.
// Without the stylesheet (a reader view, a feed reader) the `hidden` attribute takes the format controls out
// of the page, and the signs stand in a row, the two ends of a ring among them as plain characters.
import { isBlank, isSign } from './chars.ts';
import { MIN_SCALE, classNumber } from './css.ts';
import { tables } from './data.ts';
import { layoutQuadrat, mirrored, type Note, type QuadratLayout } from './layout.ts';
import { parseHiero, type Item } from './parse.ts';
import { quadratSvg } from './svg.ts';

export type RenderOptions = {
  /** What a screen reader says: the transliteration and the English reading. */
  label: string;
  /** True for a line that reads from right to left: the signs are mirrored and the order is reversed. */
  rtl?: boolean;
  /** An extra class on the outer element, for the size: `hiero-s`, `hiero-l`, `hiero-xl`. */
  sizeClass?: string;
};

export type RenderReport = {
  html: string;
  /** Faults of the text itself: a control with no sign, an enclosure that is not closed. */
  problems: string[];
  /** What the layout could not do in the ideal way. */
  notes: Note[];
  /** The groups drawn as SVG, each with its reason. */
  fallbacks: string[];
  quadrats: number;
  signs: number;
};

const escapeText = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (text: string): string => escapeText(text).replace(/"/g, '&quot;');
const chars = (cps: number[], start: number, end: number): string => String.fromCodePoint(...cps.slice(start, end));

/**
 * Characters that stay in the text and take no space. The stylesheet shows each span at font size zero, so a
 * copy of the text holds the characters. Without the stylesheet the `hidden` attribute removes the span, which
 * holds format controls that a font without layout rules would draw as boxes. The signs of a ring get a span
 * with no `hidden`: without the stylesheet they are the ring. `every` hides the signs too, for a group that
 * an SVG draws.
 */
function hidden(text: string, every = false): string {
  let html = '';
  let run = '';
  let runOfSigns = false;
  const close = (): void => {
    if (run) html += `<span class="k"${runOfSigns ? '' : ' hidden'}>${run}</span>`;
    run = '';
  };
  for (const ch of text) {
    const sign = !every && isSign(ch.codePointAt(0)!);
    if (sign !== runOfSigns) close();
    runOfSigns = sign;
    run += ch;
  }
  close();
  return html;
}

/**
 * The classes of one sign. `x` is the distance of the glyph origin from the left edge of the quadrat and `y`
 * its rise above the bottom edge, both in hundredths of an em; `z` is the scale in hundredths.
 * The glyph origin is the left end of the baseline, which is the bottom left corner of the sign's box,
 * because the font subsets set the ascent to one em and the descent to zero.
 */
export function signClasses(
  placed: { x: number; y: number; scale: number; w: number; h: number },
  cp: number,
  mirror: boolean,
): string {
  const glyph = tables().glyphs.get(cp) ?? { left: 0, top: 0, w: 1, h: 1 };
  // Round the scale first, then keep the centre of the ink box where the layout put it.
  const z = Math.max(MIN_SCALE, classNumber(placed.scale)) / 100;
  const inkLeft = placed.x + placed.w / 2 - (glyph.w * z) / 2;
  const inkBottom = placed.y + placed.h / 2 + (glyph.h * z) / 2;
  const below = 1 - glyph.top - glyph.h; // how far the ink starts above the baseline, in ems of the glyph
  // The mirror image of a sign is a glyph of the font with the same ink box, so its origin is the same.
  const originX = inkLeft - glyph.left * z;
  const originY = inkBottom + below * z;
  const x = Math.max(0, classNumber(originX));
  const y = Math.max(0, classNumber(1 - originY));
  return `s x${x} y${y} z${Math.round(z * 100)}${mirror ? ' m' : ''}`;
}

function quadratHtml(cps: number[], start: number, end: number, layout: QuadratLayout): string {
  const byIndex = new Map(layout.placed.map((p) => [p.leaf.index, p]));
  let html = '';
  let run = '';
  for (let i = start; i < end; i++) {
    const placed = byIndex.get(i);
    const ch = String.fromCodePoint(cps[i]);
    if (!placed || placed.leaf.type !== 'sign') {
      run += ch;
      continue;
    }
    html += hidden(run);
    run = '';
    html += `<span class="${signClasses(placed, placed.leaf.cp, placed.leaf.mirror)}">${ch}</span>`;
  }
  html += hidden(run);
  const width = Math.max(2, Math.ceil((layout.width * 100) / 2 - 1e-6) * 2);
  return `<span class="q w${width}">${html}</span>`;
}

function enclosureClasses(item: Extract<Item, { type: 'enclosure' }>): string {
  const list = ['e'];
  if (item.kind === 'cartouche') {
    list.push('ec');
    if (item.opener === 0x1342f) list.push('b1');
    if (item.closer === 0x1337a) list.push('b2');
  } else if (item.kind === 'hwt') {
    list.push('eh');
    if (item.opener === 0x13259) list.push('b1');
    if (item.opener === 0x1325a) list.push('t1');
    if (item.closer === 0x1325c) list.push('b2');
    if (item.closer === 0x1325b) list.push('t2');
  } else if (item.kind === 'serekh') list.push('es');
  else list.push('ew');
  if (!item.opener) list.push('o1');
  if (!item.closer) list.push('o2');
  return list.join(' ');
}

/** Renders the text and reports what happened. `renderHiero` returns only the HTML of this report. */
export function renderHieroReport(text: string, options: RenderOptions): RenderReport {
  if (options.sizeClass && !/^[a-z][a-z0-9-]*$/.test(options.sizeClass)) {
    throw new Error(`"${options.sizeClass}" is not a class name`);
  }
  const parsed = parseHiero(text);
  const { cps } = parsed;
  const report: RenderReport = { html: '', problems: parsed.problems, notes: [], fallbacks: [], quadrats: 0, signs: 0 };

  function render(items: Item[]): string {
    let html = '';
    for (const item of items) {
      if (item.type === 'quadrat') {
        let layout = layoutQuadrat(item.group);
        if (options.rtl) layout = mirrored(layout);
        report.quadrats++;
        report.signs += layout.placed.filter((p) => p.leaf.type === 'sign').length;
        report.notes.push(...layout.notes);
        if (layout.svg) {
          report.fallbacks.push(`${chars(cps, item.start, item.end)}: ${layout.svg}`);
          html += hidden(chars(cps, item.start, item.end), true) + quadratSvg(layout, options.label);
        } else html += quadratHtml(cps, item.start, item.end, layout);
      } else if (item.type === 'enclosure') {
        // In a serekh the closing sign is the palace front. It is shown as the real sign.
        const cap = item.kind === 'serekh' && item.closer ? `<span class="cap">${String.fromCodePoint(item.closer)}</span>` : '';
        const tail = cap ? chars(cps, item.innerEnd, item.end - 1) : chars(cps, item.innerEnd, item.end);
        html +=
          `<span class="${enclosureClasses(item)}">${hidden(chars(cps, item.start, item.innerStart))}` +
          `${render(item.items)}${hidden(tail)}${cap}</span>`;
      } else if (item.type === 'break') html += '<br>';
      else if (item.type === 'text') html += escapeText(chars(cps, item.start, item.end));
      else html += hidden(chars(cps, item.start, item.end));
    }
    return html;
  }

  const inner = render(parsed.items);
  const classes = options.sizeClass ? `hiero ${options.sizeClass}` : 'hiero';
  report.html =
    `<span class="${classes}" lang="egy" role="img" aria-label="${escapeAttribute(options.label)}"` +
    `${options.rtl ? ' dir="rtl"' : ''}>${inner}</span>`;
  return report;
}

/** Hieroglyphic text as HTML: real, selectable characters in quadrats. */
export function renderHiero(text: string, options: RenderOptions): string {
  return renderHieroReport(text, options).html;
}

/** The signs in reading order with no format controls, for a title attribute or a search index. */
export function hieroPlain(text: string): string {
  return Array.from(text)
    .filter((ch) => {
      const cp = ch.codePointAt(0)!;
      return isSign(cp) || isBlank(cp) || cp === 0x0a || cp === 0x20;
    })
    .join('')
    .replace(/[\u{13441}\u{13442}\n ]+/gu, ' ')
    .trim();
}

/**
 * The signs of the groups that need the SVG fallback, each once, in code point order.
 * tools/hiero/outlines.py must have written an outline for each of them before the text is rendered.
 */
export function fallbackSigns(text: string): number[] {
  const found = new Set<number>();
  const visit = (items: Item[]): void => {
    for (const item of items) {
      if (item.type === 'enclosure') visit(item.items);
      if (item.type !== 'quadrat') continue;
      const layout = layoutQuadrat(item.group);
      if (!layout.svg) continue;
      for (const { leaf } of layout.placed) if (leaf.type === 'sign') found.add(leaf.cp);
    }
  };
  visit(parseHiero(text).items);
  return [...found].sort((a, b) => a - b);
}

/** The code points of the signs that the text uses, each once, in code point order. */
export function signsIn(text: string): number[] {
  const found = new Set<number>();
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (isSign(cp)) found.add(cp);
  }
  return [...found].sort((a, b) => a - b);
}
