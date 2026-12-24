// check:hiero. The hieroglyph engine reads its test set and the royal names, has a glyph for every sign, lays
// out every group or counts it as an SVG fallback, and the committed stylesheet and font subsets agree with
// the code. No browser is used. tools/check/hiero-render.ts is the browser test; it is run by hand.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hieroLayoutCss } from '../../site/lib/hiero/css.ts';
import { outlines, tables } from '../../site/lib/hiero/data.ts';
import { MdcError, mdcToUnicode } from '../../site/lib/hiero/mdc.ts';
import { fallbackSigns, renderHieroReport, signsIn } from '../../site/lib/hiero/render.ts';
import { CORPUS, TEST_SET, readCorpus, readTestSet } from './hiero-set.ts';
import { ROOT, type Check, type Problem } from './lib.ts';

export const STYLESHEET = 'site/styles/hiero.css';
export const FONT_FOLDER = 'site/fonts/hiero';
/** The reasons for which a group may be drawn as SVG. Any other reason is a fault. */
export const FALLBACK_REASONS = new Set(['a lost sign', 'a damage mark', 'a rotated sign']);

const hex = (cp: number): string => `U+${cp.toString(16).toUpperCase()}`;

/** The text that a browser copies from the HTML: the tags and the SVG fallbacks removed, the entities read. */
export function copiedText(html: string): string {
  return html
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<br>/g, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export type FontFace = { file: string; ranges: [number, number][] };

/** The `@font-face` blocks of the stylesheet: the file of each one and the code points that it serves. */
export function fontFaces(css: string): FontFace[] {
  const faces: FontFace[] = [];
  for (const block of css.matchAll(/@font-face\{[^}]*\}/g)) {
    const url = /url\(([^)]+)\)/.exec(block[0]);
    const range = /unicode-range:([^;}]+)/.exec(block[0]);
    if (!url || !range) continue;
    faces.push({
      file: url[1].replace(/["']/g, '').replace(/^\.\.\//, 'site/'),
      ranges: range[1].split(',').map((part): [number, number] => {
        const [from, to] = part.trim().replace(/^U\+/i, '').split('-');
        return [parseInt(from, 16), parseInt(to ?? from, 16)];
      }),
    });
  }
  return faces;
}

/** Faults of one rendering: a class with no rule, a `style` attribute, text that a copy would not give back. */
function htmlProblems(html: string, text: string, classes: ReadonlySet<string>): string[] {
  const found: string[] = [];
  if (/\sstyle=/.test(html)) found.push('the HTML has a style attribute, which the Content-Security-Policy forbids');
  for (const match of html.matchAll(/class="([^"]*)"/g)) {
    for (const name of match[1].split(' ')) {
      if (/^[xyzw]\d+$/.test(name) && !classes.has(name)) found.push(`the class "${name}" has no rule in ${STYLESHEET}`);
    }
  }
  if (copiedText(html) !== text) found.push('the text of the HTML is not the Unicode text that went in');
  return found;
}

export const hiero: Check = {
  name: 'hiero',
  about: 'hieroglyphs: the test set and the royal names parse, have glyphs and lay out; stylesheet and subsets agree',
  run() {
    const problems: Problem[] = [];
    const { glyphs } = tables();

    // 1. The stylesheet is the one that the code makes.
    const cssPath = resolve(ROOT, STYLESHEET);
    if (!existsSync(cssPath)) return [{ file: STYLESHEET, message: 'is missing; run tools/fonts/subset-hiero.py' }];
    const css = readFileSync(cssPath, 'utf8');
    const family = /\.hiero\{font-family:([^;]+);/.exec(css);
    if (!family || !css.endsWith(hieroLayoutCss(family[1]))) {
      problems.push({ file: STYLESHEET, message: 'does not end with the rules of site/lib/hiero/css.ts; run tools/fonts/subset-hiero.py' });
    }
    if (/\sstyle=|expression\(|@import/.test(css)) problems.push({ file: STYLESHEET, message: 'holds something that a stylesheet of this site must not hold' });
    const classes = new Set(Array.from(css.matchAll(/^\.([xyzw]\d+)\{/gm), (match) => match[1]));

    // 2. The font subsets: every file exists, has the name of its content, and every sign has exactly one file.
    const faces = fontFaces(css);
    if (faces.length === 0) problems.push({ file: STYLESHEET, message: 'names no font file' });
    const named = new Set<string>();
    for (const face of faces) {
      named.add(face.file);
      const path = resolve(ROOT, face.file);
      if (!existsSync(path)) {
        problems.push({ file: face.file, message: `is named in ${STYLESHEET} and does not exist` });
        continue;
      }
      const digest = createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 10);
      if (!face.file.endsWith(`.${digest}.woff2`)) {
        problems.push({ file: face.file, message: `does not carry the hash of its content (${digest}) in its name` });
      }
    }
    for (const name of readdirSync(resolve(ROOT, FONT_FOLDER))) {
      const file = `${FONT_FOLDER}/${name}`;
      if (name.endsWith('.woff2') && !named.has(file)) problems.push({ file, message: `is not named in ${STYLESHEET}` });
    }
    for (const name of ['OFL-NewGardiner.txt', 'SOURCE.md']) {
      if (!existsSync(resolve(ROOT, FONT_FOLDER, name))) problems.push({ file: `${FONT_FOLDER}/${name}`, message: 'is missing; the licence needs it' });
    }
    const filesOf = (cp: number): number => faces.filter((face) => face.ranges.some(([a, b]) => cp >= a && cp <= b)).length;
    const uncovered = [...glyphs.keys()].filter((cp) => filesOf(cp) !== 1);
    if (uncovered.length) {
      problems.push({
        file: STYLESHEET,
        message: `${uncovered.length} signs of metrics.json are not in exactly one unicode-range, the first is ${hex(uncovered[0])}`,
      });
    }

    // 3. The SVG fallback has an outline only for a sign that the font has.
    for (const cp of outlines().paths.keys()) {
      if (!glyphs.has(cp)) problems.push({ file: 'site/lib/hiero/outlines.json', message: `has an outline for ${hex(cp)}, which metrics.json does not know` });
    }

    /** Renders one text and reports its faults. Returns the number of groups drawn as SVG. */
    const check = (file: string, where: string, text: string, rtl: boolean): number => {
      const say = (message: string): void => {
        problems.push({ file, message: `${where}: ${message}` });
      };
      for (const cp of signsIn(text)) if (!glyphs.has(cp)) say(`the font has no glyph for ${hex(cp)}`);
      for (const cp of fallbackSigns(text)) {
        if (!outlines().paths.has(cp)) say(`outlines.json has no outline for ${hex(cp)}; run tools/hiero/outlines.py`);
      }
      let report;
      try {
        report = renderHieroReport(text, { label: where, rtl });
      } catch (error) {
        say(`the renderer failed: ${(error as Error).message}`);
        return 0;
      }
      for (const fallback of report.fallbacks) {
        const reason = fallback.slice(fallback.lastIndexOf(': ') + 2);
        if (!FALLBACK_REASONS.has(reason)) say(`a group falls back to SVG for a reason that is not allowed: ${reason}`);
      }
      for (const message of report.problems) say(`the text has a fault: ${message}`);
      for (const note of report.notes) say(`the layout reports "${note.kind}": ${note.detail}`);
      for (const message of htmlProblems(report.html, text, classes)) say(message);
      return report.fallbacks.length;
    };

    // 4. The test set. A fault of the text itself is allowed only where the entry says that it tests one.
    const set = readTestSet();
    for (const message of set.problems) problems.push({ file: TEST_SET, message });
    for (const s of set.strings) {
      const fallbacks = check(TEST_SET, s.id, s.text, s.rtl);
      if (fallbacks !== s.fallbacks) {
        problems.push({ file: TEST_SET, message: `${s.id}: ${fallbacks} groups are drawn as SVG; the entry says ${s.fallbacks}` });
      }
    }

    // 5. Every royal name that the parser reads. A name that it refuses is a fault of the source; the unit
    //    tests hold the number of those.
    for (const [index, row] of readCorpus().entries()) {
      let text: string;
      try {
        text = mdcToUnicode(row.mdc).text;
      } catch (error) {
        if (error instanceof MdcError) continue;
        throw error;
      }
      check(CORPUS, `line ${index + 1} (${row.article}, ${row.parameter})`, text, false);
    }
    return problems;
  },
};
