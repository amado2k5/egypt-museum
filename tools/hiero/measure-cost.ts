// What the hieroglyph engine costs, measured on the royal names of tests/fixtures/hiero/wikipedia-royal-names.jsonl.
//
//   node tools/hiero/measure-cost.ts
//
// It prints:
// 1. the size of the HTML of the names for three ways to position a sign without a script:
//    a. three small classes for each sign (`x12 y30 z80`), with one fixed block of rules in the stylesheet
//       (the way that site/lib/hiero/render.ts uses);
//    b. a `style` attribute on each sign (the site's Content-Security-Policy forbids it; measured to compare);
//    c. one class for each different placement (`p7`), with one rule for each placement that occurs;
// 2. the font bytes that a page with one name downloads, from the `unicode-range` blocks of site/styles/hiero.css;
// 3. how many groups fall back to SVG, and what the layout could not do in the ideal way.
//
// No network. The numbers in docs/engineering/05-hieroglyphs.md section 7 come from this tool.
import { readFileSync, statSync } from 'node:fs';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { hieroLayoutCss } from '../../site/lib/hiero/css.ts';
import { MdcError, mdcToUnicode } from '../../site/lib/hiero/mdc.ts';
import { renderHieroReport, signsIn } from '../../site/lib/hiero/render.ts';
import { readCorpus } from '../check/hiero-set.ts';

const ROOT = new URL('../../', import.meta.url);
const bytes = (text: string): number => Buffer.byteLength(text, 'utf8');
const gzip = (text: string): number => gzipSync(text, { level: 9 }).length;
const brotli = (text: string): number =>
  brotliCompressSync(text, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
const sizes = (text: string): string => `${bytes(text)} bytes, gzip ${gzip(text)}, brotli ${brotli(text)}`;

function quantile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

// ---------------------------------------------------------------- the names

type Name = { article: string; text: string; html: string };
const names: Name[] = [];
let failed = 0;
let quadrats = 0;
let signs = 0;
const fallbacks = new Map<string, number>();
const notes = new Map<string, number>();
for (const row of readCorpus()) {
  let text: string;
  try {
    text = mdcToUnicode(row.mdc).text;
  } catch (error) {
    if (!(error instanceof MdcError)) throw error;
    failed++;
    continue;
  }
  const report = renderHieroReport(text, { label: row.article });
  names.push({ article: row.article, text, html: report.html });
  quadrats += report.quadrats;
  signs += report.signs;
  for (const fallback of report.fallbacks) {
    const reason = fallback.slice(fallback.indexOf(': ') + 2);
    fallbacks.set(reason, (fallbacks.get(reason) ?? 0) + 1);
  }
  for (const note of report.notes) notes.set(note.kind, (notes.get(note.kind) ?? 0) + 1);
}
console.log(`${names.length} names rendered (${failed} have code that the parser refuses): ${quadrats} quadrats, ${signs} signs`);

// ---------------------------------------------------------------- 1. HTML

const SIGN = /class="s x(\d+) y(\d+) z(\d+)( m)?"/g;
const QUADRAT = /class="q w(\d+)"/g;
const em = (n: string): string => (n === '0' ? '0' : `${(Number(n) / 100).toString().replace(/^0\./, '.')}em`);
const scale = (n: string): string => (Number(n) / 100).toString().replace(/^0\./, '.');

/** b. The same HTML with a `style` attribute on each sign and each quadrat. A value that is the default is left out. */
function withInlineStyles(html: string): string {
  return html
    .replace(SIGN, (_m, x: string, y: string, z: string, m?: string) => {
      const parts: string[] = [];
      if (x !== '0') parts.push(`--x:${em(x)}`);
      if (y !== '0') parts.push(`--y:-${em(y)}`);
      if (z !== '100') parts.push(`--z:${scale(z)}`);
      return `class="s${m ?? ''}"${parts.length ? ` style="${parts.join(';')}"` : ''}`;
    })
    .replace(QUADRAT, (_m, w: string) => `class="q" style="--w:${em(w)}"`);
}

/** c. One class for each different placement, named in the order of first use on the whole site. */
const placements = new Map<string, string>();
function withPlacementClasses(html: string): string {
  return html.replace(SIGN, (_m, x: string, y: string, z: string, m?: string) => {
    const key = `${x} ${y} ${z}`;
    let name = placements.get(key);
    if (!name) {
      name = `p${placements.size.toString(36)}`;
      placements.set(key, name);
    }
    return `class="s ${name}${m ?? ''}"`;
  });
}

const page = (list: string[]): string => list.join('\n');
const atomic = names.map((n) => n.html);
const inline = atomic.map(withInlineStyles);
const perPlacement = atomic.map(withPlacementClasses);
const placementCss = [...placements].map(([key, name]) => {
  const [x, y, z] = key.split(' ');
  return `.${name}{--x:${em(x)};--y:${y === '0' ? '0' : `-${em(y)}`};--z:${scale(z)}}`;
}).join('\n');
const layoutCss = hieroLayoutCss('"Museum Hieroglyphs",serif');
const fixedCss = layoutCss.split('\n').filter((line) => !/^\.[xyz]\d+\{/.test(line)).join('\n');

console.log('\n1. HTML of all the names together, as one page');
console.log(`a. three classes for each sign:        ${sizes(page(atomic))}`);
console.log(`   stylesheet, layout part (fixed):    ${sizes(layoutCss)}`);
console.log(`b. a style attribute for each sign:    ${sizes(page(inline))}`);
console.log(`   stylesheet, layout part (fixed):    ${sizes(fixedCss)}`);
console.log(`c. one class for each placement:       ${sizes(page(perPlacement))}`);
console.log(`   stylesheet, layout part:            ${sizes(fixedCss + '\n' + placementCss)}`);
console.log(`   (${placements.size} different placements in these names; the number grows with the texts of the site)`);
const perName = (list: string[]): string => {
  const sorted = list.map(bytes).sort((a, b) => a - b);
  return `median ${quantile(sorted, 0.5)}, nine in ten under ${quantile(sorted, 0.9)}, largest ${sorted[sorted.length - 1]} bytes`;
};
console.log('HTML of one name, not compressed');
console.log(`a. ${perName(atomic)}`);
console.log(`b. ${perName(inline)}`);
console.log(`c. ${perName(perPlacement)}`);
const perSign = (list: string[]): string => (list.reduce((sum, html) => sum + bytes(html), 0) / signs).toFixed(1);
console.log(`bytes for each sign, not compressed: a ${perSign(atomic)}, b ${perSign(inline)}, c ${perSign(perPlacement)}`);
const gz = (list: string[]): number => gzip(page(list)) / signs;
console.log(`bytes for each sign, gzip, in one page: a ${gz(atomic).toFixed(2)}, b ${gz(inline).toFixed(2)}, c ${gz(perPlacement).toFixed(2)}`);

// ---------------------------------------------------------------- 2. fonts

type Face = { file: string; size: number; ranges: [number, number][] };
const css = readFileSync(new URL('site/styles/hiero.css', ROOT), 'utf8');
const faces: Face[] = [];
for (const block of css.matchAll(/@font-face\{[^}]*\}/g)) {
  const file = /url\(([^)]+)\)/.exec(block[0])![1].replace(/["']/g, '');
  const ranges = /unicode-range:([^;}]+)/.exec(block[0])![1].split(',').map((part): [number, number] => {
    const [from, to] = part.trim().replace(/^U\+/i, '').split('-');
    return [parseInt(from, 16), parseInt(to ?? from, 16)];
  });
  faces.push({ file, size: statSync(new URL(file, new URL('site/styles/', ROOT))).size, ranges });
}
const faceOf = (cp: number): Face | undefined => faces.find((face) => face.ranges.some(([a, b]) => cp >= a && cp <= b));

const downloads: number[] = [];
const fileCounts: number[] = [];
let onlyCommon = 0;
let noFace = 0;
for (const name of names) {
  const used = new Set<Face>();
  for (const cp of signsIn(name.text)) {
    const face = faceOf(cp);
    if (face) used.add(face);
    else noFace++;
  }
  downloads.push([...used].reduce((sum, face) => sum + face.size, 0));
  fileCounts.push(used.size);
  if (used.size === 1 && /hiero-common\./.test([...used][0].file)) onlyCommon++;
}
downloads.sort((a, b) => a - b);
fileCounts.sort((a, b) => a - b);
const allBytes = faces.reduce((sum, face) => sum + face.size, 0);
console.log('\n2. Fonts');
console.log(`${faces.length} subset files, ${allBytes} bytes in all; the largest is ${Math.max(...faces.map((f) => f.size))} bytes`);
console.log(`stylesheet site/styles/hiero.css: ${sizes(css)}`);
console.log(
  `font bytes that a page with one name downloads: median ${quantile(downloads, 0.5)}, ` +
    `nine in ten under ${quantile(downloads, 0.9)}, largest ${downloads[downloads.length - 1]}`,
);
console.log(`files for one name: median ${quantile(fileCounts, 0.5)}, largest ${fileCounts[fileCounts.length - 1]}`);
console.log(`names that need only the file of the common signs: ${onlyCommon} of ${names.length}`);
console.log(`names over 150000 font bytes: ${downloads.filter((n) => n > 150000).length}`);
if (noFace) console.log(`signs with no subset file: ${noFace}`);

// ---------------------------------------------------------------- 3. fallbacks

console.log('\n3. Groups that the layout does not draw as positioned text');
const totalFallbacks = [...fallbacks.values()].reduce((a, b) => a + b, 0);
console.log(`SVG fallback: ${totalFallbacks} of ${quadrats} quadrats`);
for (const [reason, count] of [...fallbacks].sort((a, b) => b[1] - a[1])) console.log(`  ${count}  ${reason}`);
console.log(`notes of the layout: ${notes.size ? '' : 'none'}`);
for (const [kind, count] of [...notes].sort((a, b) => b[1] - a[1])) console.log(`  ${count}  ${kind}`);
