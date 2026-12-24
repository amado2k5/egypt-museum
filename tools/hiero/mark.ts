// Draws the wordmark of the header, site/static/mark.svg, from the text in site/config/site.json ("mark").
// The header shows the drawing as a mask in the colour of the text, so no page carries the outlines and no page
// loads the hieroglyph font for its header. Run it again after a change of the text or of the font:
//
//   node tools/hiero/mark.ts
//
// The outlines come from NewGardiner by Mark-Jan Nederhof, SIL Open Font License 1.1.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tables } from '../../site/lib/hiero/data.ts';
import { layoutQuadrat } from '../../site/lib/hiero/layout.ts';
import { parseHiero } from '../../site/lib/hiero/parse.ts';
import { signsIn } from '../../site/lib/hiero/render.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const site = JSON.parse(readFileSync(join(ROOT, 'site', 'config', 'site.json'), 'utf8')) as { mark?: { text: string } };
if (!site.mark) throw new Error('site/config/site.json has no mark');
const text = site.mark.text;
const { unitsPerEm, paths } = JSON.parse(execFileSync('uv', ['run', '--quiet', '--with', 'fonttools', '--with', 'brotli', 'python', 'tools/hiero/outlines.py', '--print',
  ...signsIn(text).map((cp) => cp.toString(16))], { cwd: ROOT, encoding: 'utf8' })) as { unitsPerEm: number; paths: Record<string, string> };

const U = 1000, GAP = 90;
const n = (v: number): string => String(Math.round(v * 10) / 10);
let left = 0;
const out: string[] = [];
for (const item of parseHiero(text).items) {
  if (item.type !== 'quadrat') throw new Error(`the wordmark can hold signs only, and has "${item.type}"`);
  const layout = layoutQuadrat(item.group);
  for (const { leaf, x, y, scale } of layout.placed) {
    if (leaf.type !== 'sign') throw new Error('the wordmark can hold signs only');
    const g = tables().glyphs.get(leaf.cp)!;
    const k = (scale * U) / unitsPerEm;
    // The ink box of the sign at its place: the outline has y upward and stands on the baseline.
    out.push(`<path transform="translate(${n(left + x * U - g.left * U * scale)} ${n(y * U + (1 - g.top) * U * scale)}) scale(${Math.round(k * 1e4) / 1e4} ${-Math.round(k * 1e4) / 1e4})" d="${paths[leaf.cp.toString(16).toUpperCase()]}"/>`);
  }
  left += layout.width * U + GAP;
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(left - GAP)} ${U}">${out.join('')}</svg>\n`;
writeFileSync(join(ROOT, 'site', 'static', 'mark.svg'), svg);
console.log(`site/static/mark.svg: ${text}, ${svg.length} characters, ${Math.round(((left - GAP) / U) * 100) / 100} em wide`);
