// The stylesheet, the scripts, the fonts and the static files. Their names are stable (decision D17).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { Out } from './out.ts';
import type { Store } from './store.ts';

/**
 * The two typefaces that every page uses above the fold, asked for in the head: they arrive with the style sheet, so the
 * words stand in their final form from the first paint and do not jump. `crossorigin` is needed even for our own files.
 */
export const FIRST_FONTS = ['Noto Sans', 'Gentium Book Plus'].map((family) => {
  const font = (JSON.parse(readFileSync(join(ROOT, 'site', 'fonts', 'text', 'fonts.json'), 'utf8')) as { family: string; weight: string; style: string; subset: string; file: string }[])
    .find((f) => f.family === family && f.style === 'normal' && f.subset === 'latin' && f.weight.startsWith('400'));
  if (!font) throw new Error(`site/fonts/text/fonts.json has no Latin file of ${family}`);
  return `<link rel="preload" href="/assets/fonts/text/${font.file}" as="font" type="font/woff2" crossorigin>`;
}).join('\n');

const SITE = join(ROOT, 'site');
// The order of the style files in the one stylesheet.
const STYLE_ORDER = ['tokens.css', 'fonts.css', 'base.css', 'shell.css', 'locator.css', 'parts.css', 'record.css', 'placemap.css',
  'signs.css', 'pages.css', 'calendar.css', 'room.css', 'print.css'];
// Style files that are served on their own, to the pages that need them. The stylesheet of the hieroglyphs is
// about 24 KB (forty font subsets and the layout classes); a page with no hieroglyphs does not load it.
const OWN_FILES = ['hiero.css', 'atlas.css', 'story.css', 'connections.css', 'av.css', 'time.css', 'sign-list.css'];
// Files of other makers that the atlas loads: Leaflet (BSD 2-Clause) and PMTiles (BSD 3-Clause), as their
// packages give them, and the museum's own basemap layer, which the basemap tools keep (tools/maps/).
const VENDOR: [string, string][] = [
  ['assets/vendor/leaflet.js', 'node_modules/leaflet/dist/leaflet.js'],
  ['assets/vendor/leaflet.css', 'node_modules/leaflet/dist/leaflet.css'],
  ['assets/vendor/pmtiles.js', 'node_modules/pmtiles/dist/pmtiles.js'],
  ['assets/basemap-layer.js', 'tools/maps/basemap-layer.js'],
];
/** The address of the stylesheet of the hieroglyphs. The page template links it when a page has hieroglyphs. */
export const HIERO_CSS = '/assets/hiero.css';

/** Removes comments and needless space from CSS. Strings are kept as they are. It renames and reorders nothing. */
export function squeezeCss(css: string): string {
  const strings: string[] = [];
  const held = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, (m) => { strings.push(m); return `\u0000${strings.length - 1}\u0000`; });
  const small = held.replace(/\s+/g, ' ').replace(/\s*([{};,>])\s*/g, '$1').replace(/;\}/g, '}').replace(/\}/g, '}\n').trim();
  return small.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => strings[Number(i)]) + '\n';
}

function walk(dir: string, base = ''): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const f of readdirSync(dir).sort()) {
    if (f.startsWith('.')) continue;
    const full = join(dir, f);
    if (statSync(full).isDirectory()) out.push(...walk(full, `${base}${f}/`));
    else out.push(`${base}${f}`);
  }
  return out;
}

export function buildAssets(store: Store, out: Out): void {
  const dir = join(SITE, 'styles');
  const have = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.css')) : [];
  const unknown = have.filter((f) => !STYLE_ORDER.includes(f) && !OWN_FILES.includes(f));
  if (unknown.length) throw new Error(`Style files not in STYLE_ORDER or OWN_FILES of site/lib/assets.ts: ${unknown.join(', ')}`);
  // A tool that writes a style file names its fonts from the source folder (../fonts/); the site serves them
  // under /assets/fonts/.
  const served = (css: string) => css.replaceAll('url(../fonts/', 'url(/assets/fonts/');
  for (const f of OWN_FILES) if (have.includes(f)) out.write(`assets/${f}`, squeezeCss(served(readFileSync(join(dir, f), 'utf8'))));
  let css = '';
  for (const f of STYLE_ORDER) if (have.includes(f)) css += readFileSync(join(dir, f), 'utf8') + '\n';
  // The accent of each chapter and the marks of the current chapter and reach come from the schema.
  const slug = (id: string) => id.slice(id.indexOf('/') + 1);
  css += store.chapters.map((c) => `[data-c="${slug(c.id)}"],[data-chapter="${slug(c.id)}"]{--hue:${c.hue}}`).join('\n') + '\n';
  out.write('assets/site.css', squeezeCss(served(css)));
  for (const f of walk(join(SITE, 'scripts'))) {
    if (f.endsWith('.js')) out.write(`assets/${f}`, readFileSync(join(SITE, 'scripts', f)));
  }
  for (const [to, from] of VENDOR) {
    let body = readFileSync(join(ROOT, from));
    // The source maps are not served, so the lines that name them are taken out.
    if (to.endsWith('.js')) body = Buffer.from(body.toString('utf8').replace(/\n\/\/# sourceMappingURL=\S+\s*$/, '\n'));
    out.write(to, body);
  }
  for (const f of walk(join(SITE, 'fonts'))) {
    if (f.endsWith('.woff2')) out.write(`assets/fonts/${f}`, readFileSync(join(SITE, 'fonts', f)));
  }
  for (const f of walk(join(SITE, 'static'))) out.write(f, readFileSync(join(SITE, 'static', f)));
}
