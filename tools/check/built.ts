// Checks of the built site in dist/. One pass reads every file once; each check then reports its own part.
// Run `npm run build` first. Without dist/ every check here reports that one problem.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isFileName } from '../../site/lib/pictext.ts';
import { API_CATALOG, API_PAGE, CONTENT_SIGNAL, MCP_PATH, OPENAPI, packOf, recordAsked } from '../../workers/site/src/route.js';
import { ROOT, type Check, type Problem } from './lib.ts';

const DIST = join(ROOT, 'dist');
/** Budgets in bytes (docs/engineering/03-design-system.md and 04-architecture.md). */
export const LIMITS = { page: 200_000, css: 60_000, firstScripts: 35_000 };
/** Folders of the site that this build does not make: media and tiles are in R2, /api/ is a Worker. */
const NOT_BUILT = ['/media/', '/tiles/', '/api/'];

type Found = Record<'html' | 'links' | 'images' | 'weight' | 'shell' | 'sitemaps' | 'manifest', Problem[]>;
let cache: Found | undefined;

function walk(dir: string, base: string, out: string[]): void {
  for (const f of readdirSync(dir)) {
    const full = join(dir, f);
    if (statSync(full).isDirectory()) walk(full, `${base}${f}/`, out);
    else out.push(`${base}${f}`);
  }
}

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

/** The problems of one page that do not need another file. */
/**
 * The HTML without the elements that name their language, each taken out whole. An element can hold elements of
 * the same name (the hieroglyph engine puts a span for each group and each sign inside the span that carries
 * `lang`), so the end of an element is the closing tag that matches its opening tag, not the first one.
 * An element with no closing tag is left as it is.
 */
export function withoutLangElements(html: string): string {
  const open = /<(bdi|span|cite|q|i|em|p|li|div|blockquote)\b[^>]*\slang="[^"]*"[^>]*>/g;
  let out = '';
  let at = 0;
  for (;;) {
    open.lastIndex = at;
    const m = open.exec(html);
    if (!m) break;
    out += html.slice(at, m.index);
    const tag = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, 'g');
    tag.lastIndex = m.index + m[0].length;
    let depth = 1;
    let end = -1;
    for (let t = tag.exec(html); t; t = tag.exec(html)) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) { end = t.index + t[0].length; break; }
    }
    // An element that is never closed covers nothing: its text stays, and the check reports it.
    if (end < 0) { out += m[0]; at = m.index + m[0].length; } else at = end;
  }
  return out + html.slice(at);
}

export function pageProblems(file: string, html: string, origin: string): string[] {
  const p: string[] = [];
  if (!html.startsWith('<!doctype html>')) p.push('the page does not start with <!doctype html>');
  if (!/<html lang="[a-z-]+"/.test(html)) p.push('<html> has no lang');
  const title = /<title>([^<]*)<\/title>/.exec(html);
  if (!title || !title[1].trim()) p.push('no <title>');
  if (count(html, /<title>/g) > 1) p.push('more than one <title>');
  const desc = /<meta name="description" content="([^"]*)">/.exec(html);
  if (!desc || !desc[1].trim()) p.push('no description');
  // What a chat shows when somebody sends this address: a JPEG, because many of those programs show no AVIF (D356).
  const card = /<meta property="og:image" content="([^"]*)">/.exec(html)?.[1];
  if (!card?.startsWith(`${origin}/`) || !/^\/(?:share|media\/share\/[\w./-]+)\.jpg$/.test(card.slice(origin.length))) p.push(`no preview card: og:image is "${card ?? ''}"`);
  const h1 = count(html, /<h1[\s>]/g);
  if (h1 !== 1) p.push(`${h1} <h1> elements; a page has exactly one`);
  // Headings in order: a heading may be at most one level deeper than the heading before it.
  let last = 0;
  for (const m of html.matchAll(/<h([1-6])[\s>]/g)) {
    const level = Number(m[1]);
    if (level > last + 1) { p.push(`heading order: <h${level}> comes after <h${last || 'none'}>`); break; }
    last = level;
  }
  for (const m of html.matchAll(/<img\b[^>]*>/g)) {
    if (!/\salt="/.test(m[0])) { p.push(`an image has no alt attribute: ${m[0].slice(0, 80)}`); break; }
    if (!/\swidth="\d+"/.test(m[0]) || !/\sheight="\d+"/.test(m[0])) { p.push(`an image has no width and height: ${m[0].slice(0, 80)}`); break; }
  }
  // A caption and an alt text say what the picture shows. The raw name of a file says nothing (decision D292).
  const plain = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&[#\w]+;/g, ' ').trim();
  for (const m of html.matchAll(/<span class="cap">([\s\S]*?)<\/span> <span class="credit">|<img\b[^>]*\salt="([^"]+)"/g)) {
    const words = plain(m[1] ?? m[2] ?? '');
    if (m[1] !== undefined && !words) { p.push('a caption with no words'); break; }
    if (words && isFileName(words)) { p.push(`the raw name of a file as a caption or an alt text: "${words.slice(0, 80)}"`); break; }
  }
  // Text that was escaped twice shows its entity to the visitor (`&quot;` on the page). The cause is in a template.
  const twice = /&amp;(?:quot|amp|lt|gt|#\d+|#x[0-9a-f]+);/i.exec(html);
  if (twice) p.push(`text that is escaped twice: "${html.slice(Math.max(0, twice.index - 30), twice.index + twice[0].length)}"`);
  // The content security policy allows no inline style and no inline script.
  if (/<style[\s>]/.test(html)) p.push('a <style> element (inline styles are not allowed)');
  if (/<[a-z][^>]*\sstyle="/.test(html)) p.push('a style attribute (inline styles are not allowed)');
  if (/<[a-z][^>]*\son[a-z]+="/.test(html)) p.push('an inline event handler');
  for (const m of html.matchAll(/<script\b([^>]*)>/g)) {
    if (!/\ssrc="/.test(m[1]) && !/type="application\/ld\+json"/.test(m[1])) { p.push('an inline script'); break; }
  }
  const ids = new Set<string>();
  for (const m of html.matchAll(/\sid="([^"]*)"/g)) {
    if (ids.has(m[1])) { p.push(`the id "${m[1]}" is used twice`); break; }
    ids.add(m[1]);
  }
  for (const m of html.matchAll(/\s(?:aria-labelledby|aria-describedby|for)="([^"]*)"/g)) {
    for (const id of m[1].split(/\s+/)) if (id && !ids.has(id)) { p.push(`a reference to the missing id "${id}"`); }
  }
  for (const m of html.matchAll(/\shref="#([^"]+)"/g)) {
    if (!ids.has(m[1])) { p.push(`a link to the missing anchor "#${m[1]}"`); break; }
  }
  if (/<a\b[^>]*>\s*<\/a>/.test(html)) p.push('a link with no text');
  const noindex = /<meta name="robots" content="noindex">/.test(html);
  const canonical = /<link rel="canonical" href="([^"]*)">/.exec(html);
  if (file === '404.html') {
    if (!noindex) p.push('the "not found" page must carry noindex');
  } else {
    if (noindex) p.push('noindex on a page of the museum; every page is open to search engines');
    const want = `${origin}/${file.replace(/index\.html$/, '')}`;
    if (!canonical) p.push('no canonical link');
    else if (canonical[1] !== want) p.push(`the canonical link is ${canonical[1]}, expected ${want}`);
  }
  // Language of parts (WCAG 3.1.2): a word in another script stands inside an element that names its language,
  // so a screen reader changes its voice and the browser chooses the right typeface.
  const body = html.slice(html.indexOf('<body'));
  const text = withoutLangElements(body.replace(/<script\b[\s\S]*?<\/script>/g, '')).replace(/<[^>]*>/g, ' ');
  const stray = /[\u0370-\u03ff\u0590-\u05ff\u0600-\u06ff\u0750-\u077f\u2c80-\u2cff\u{13000}-\u{1345f}][^<]{0,30}/u.exec(text);
  if (stray) p.push(`text in another script with no lang: "${stray[0].trim().slice(0, 30)}"`);
  if (!/<main id="main"/.test(html)) p.push('no <main id="main">');
  if (!/<a class="skip" href="#main">/.test(html)) p.push('no "Skip to content" link');
  return p;
}

/** What the media records say about a picture that is not shown like the others, by the base of its files. */
export type PictureRules = Map<string, 'hidden' | 'veiled'>;

export function pictureRules(root = ROOT): PictureRules {
  const rules: PictureRules = new Map();
  const dir = join(root, 'data', 'media');
  if (!existsSync(dir)) return rules;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
    for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
      if (!line.includes('"flags":[')) continue;
      const m = JSON.parse(line) as { flags?: string[]; file?: { base?: string }; x?: { base?: string } };
      const base = m.file?.base ?? m.x?.base;
      if (!base) continue;
      if (m.flags?.includes('prophet-depiction')) rules.set(base, 'hidden');
      else if (m.flags?.includes('human-remains')) rules.set(base, 'veiled');
    }
  }
  return rules;
}

/**
 * The pictures of a page that break a rule: a picture of a prophet or a Companion stands on no page, in no form;
 * a picture of human remains stands only inside its notice, which the visitor opens. Its blurred preview can stand anywhere.
 */
export function pictureProblems(html: string, rules: PictureRules): string[] {
  if (!rules.size || !html.includes('/media/')) return [];
  const p = new Set<string>();
  // A preview card goes into chats, where no notice stands before it.
  for (const m of html.matchAll(/\/media\/share\/([\w./-]+?)\.jpg/g)) if (rules.has(m[1])) p.add(`the preview card of ${m[1]} is on the page, and the picture is hidden or shows human remains`);
  const open = html.replace(/<figure class="[^"]*\bveil\b[^"]*">[\s\S]*?<\/figure>/g, '');
  for (const [text, inNotice] of [[html, true], [open, false]] as const) {
    for (const m of text.matchAll(/\/media\/([\w./-]+?)-(\d+|veil)\.[a-z0-9]+/g)) {
      const rule = rules.get(m[1]);
      if (rule === 'hidden') p.add(`the picture ${m[1]} is flagged prophet-depiction and stands on the page`);
      else if (rule === 'veiled' && !inNotice && m[2] !== 'veil') p.add(`the picture ${m[1]} shows human remains and stands outside its notice`);
    }
  }
  return [...p];
}

function scan(): Found {
  if (cache) return cache;
  const found: Found = { html: [], links: [], images: [], weight: [], shell: [], sitemaps: [], manifest: [] };
  if (!existsSync(join(DIST, 'index.html')) || !existsSync(join(DIST, '_meta', 'manifest.json'))) {
    const missing = [{ file: 'dist/', message: 'the site is not built; run `npm run build` first' }];
    cache = { html: missing, links: missing, images: missing, weight: missing, shell: missing, sitemaps: missing, manifest: missing };
    return cache;
  }
  const files: string[] = [];
  walk(DIST, '', files);
  files.sort();
  const have = new Set(files);
  const site = JSON.parse(readFileSync(join(ROOT, 'site', 'config', 'site.json'), 'utf8'));
  const origin: string = site.origin;
  const redirects = JSON.parse(readFileSync(join(DIST, '_meta', 'redirects.json'), 'utf8')).map as Record<string, string>;
  const manifest = JSON.parse(readFileSync(join(DIST, '_meta', 'manifest.json'), 'utf8')).files as Record<string, { h: string; n: number }>;

  const exists = (path: string): boolean => {
    if (NOT_BUILT.some((x) => path.startsWith(x))) return true;
    const rel = path.slice(1);
    // A record of the API is no file: the Worker takes it out of its pack. Every record with a page is in one.
    const id = recordAsked(path);
    if (id) return have.has(`${id}/index.html`) && have.has(packOf(id));
    if (path.endsWith('/')) return have.has(`${rel}index.html`) || path in redirects;
    return have.has(rel);
  };
  const rules = pictureRules();
  const pages: string[] = [];
  // Two pages with one title are two tabs, two bookmarks and two answers of a search engine that nobody can tell apart.
  const titles = new Map<string, string>();
  let footer: string | undefined;
  let header: string | undefined;
  let footerFile = '';
  for (const f of files) {
    const full = join(DIST, f);
    const buf = readFileSync(full);
    // The manifest lists every file except the build's own notes under _meta/ (tools/deploy/manifest.mjs).
    if (!f.startsWith('_meta/')) {
      const m = manifest[f];
      if (!m) found.manifest.push({ file: `dist/${f}`, message: 'the file is not in the manifest' });
      else if (m.n !== buf.length || m.h !== createHash('sha256').update(buf).digest('hex')) {
        found.manifest.push({ file: `dist/${f}`, message: 'the size or the hash in the manifest does not match the file' });
      }
    }
    if (!f.endsWith('.html')) continue;
    const html = buf.toString('utf8');
    const file = `dist/${f}`;
    if (f !== '404.html') pages.push('/' + f.replace(/index\.html$/, ''));
    for (const message of pageProblems(f, html, origin)) found.html.push({ file, message });
    // A piece of a text keeps the whole text in memory: the copy lets the page go, and 140,000 pages with it.
    const title = Buffer.from(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '').toString();
    const twin = titles.get(title);
    if (twin) found.html.push({ file, message: `the title "${title.slice(0, 120)}" is also the title of ${twin}` });
    else titles.set(title, file);
    for (const message of pictureProblems(html, rules)) found.images.push({ file, message });
    if (buf.length > LIMITS.page) found.weight.push({ file, message: `the page is ${buf.length} bytes; the limit is ${LIMITS.page}` });
    const seen = new Set<string>();
    for (const m of html.matchAll(/\s(?:href|src)="(\/[^"#?]*)[^"]*"/g)) {
      if (seen.has(m[1])) continue;
      seen.add(m[1]);
      if (!exists(m[1])) found.links.push({ file, message: `a link to ${m[1]}, which the build did not make` });
    }
    for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) {
      for (const part of m[1].split(',')) {
        const url = part.trim().split(/\s+/)[0];
        if (url.startsWith('/') && !exists(url)) found.links.push({ file, message: `a picture source ${url}, which the build did not make` });
      }
    }
    // The shared parts must be the same on every page, or one change would rewrite every page for no reason.
    const foot = /<footer class="site-foot">[\s\S]*?<\/footer>/.exec(html)?.[0];
    const head = /<header class="site-head">[\s\S]*?<\/header>/.exec(html)?.[0].replace(/ aria-current="page"/g, '');
    if (!foot || !head) { found.shell.push({ file, message: 'the page has no header or no footer' }); continue; }
    if (footer === undefined) { footer = foot; header = head; footerFile = file; }
    else if (foot !== footer) found.shell.push({ file, message: `the footer differs from the footer of ${footerFile}` });
    else if (head !== header) found.shell.push({ file, message: `the header differs from the header of ${footerFile}` });
  }
  for (const f of Object.keys(manifest)) if (!have.has(f)) found.manifest.push({ file: `dist/${f}`, message: 'the manifest names a file that is not there' });
  for (const [from, to] of Object.entries(redirects)) {
    if (!exists(to)) found.links.push({ file: 'dist/_meta/redirects.json', message: `${from} redirects to ${to}, which the build did not make` });
    if (have.has(`${from.slice(1)}index.html`)) found.links.push({ file: 'dist/_meta/redirects.json', message: `${from} is both a page and a redirect` });
  }

  // Styles and scripts.
  const sizeOf = (f: string) => (have.has(f) ? statSync(join(DIST, f)).size : 0);
  const css = sizeOf('assets/site.css');
  if (!css) found.weight.push({ file: 'dist/assets/site.css', message: 'the stylesheet is missing' });
  if (css > LIMITS.css) found.weight.push({ file: 'dist/assets/site.css', message: `the stylesheet is ${css} bytes; the limit is ${LIMITS.css}` });
  // A stylesheet that only some pages load (the hieroglyphs) has the same limit of its own.
  const hieroCss = sizeOf('assets/hiero.css');
  if (hieroCss > LIMITS.css) found.weight.push({ file: 'dist/assets/hiero.css', message: `the stylesheet is ${hieroCss} bytes; the limit is ${LIMITS.css}` });
  const js = sizeOf('assets/theme.js') + sizeOf('assets/site.js');
  if (js > LIMITS.firstScripts) found.weight.push({ file: 'dist/assets/', message: `the scripts of every page are ${js} bytes; the limit is ${LIMITS.firstScripts}` });

  // Sitemaps and robots.txt: every page is in exactly one sitemap, and nothing is closed to crawlers.
  const inMaps = new Map<string, number>();
  for (const f of files.filter((x) => x.startsWith('sitemaps/'))) {
    for (const m of readFileSync(join(DIST, f), 'utf8').matchAll(/<loc>([^<]*)<\/loc>/g)) {
      const path = m[1].startsWith(origin) ? m[1].slice(origin.length) : m[1];
      inMaps.set(path, (inMaps.get(path) ?? 0) + 1);
    }
  }
  const pageSet = new Set(pages);
  for (const pth of pages) if (inMaps.get(pth) !== 1) found.sitemaps.push({ file: 'dist/sitemaps/', message: `${pth} is in ${inMaps.get(pth) ?? 0} sitemaps; it must be in one` });
  for (const pth of inMaps.keys()) if (!pageSet.has(pth)) found.sitemaps.push({ file: 'dist/sitemaps/', message: `${pth} is in a sitemap but is not a page` });
  const index = have.has('sitemap.xml') ? readFileSync(join(DIST, 'sitemap.xml'), 'utf8') : '';
  for (const f of files.filter((x) => x.startsWith('sitemaps/'))) if (!index.includes(`${origin}/${f}`)) found.sitemaps.push({ file: 'dist/sitemap.xml', message: `${f} is not in the sitemap index` });
  const robots = have.has('robots.txt') ? readFileSync(join(DIST, 'robots.txt'), 'utf8') : '';
  if (!/^User-agent: \*$/m.test(robots) || !/^Allow: \/$/m.test(robots)) found.sitemaps.push({ file: 'dist/robots.txt', message: 'robots.txt must allow every crawler' });
  if (!robots.split('\n').includes(`Content-Signal: ${CONTENT_SIGNAL}`)) found.sitemaps.push({ file: 'dist/robots.txt', message: 'robots.txt must say yes to AI (Content-Signal, D376)' });
  if (/^Disallow: \S/m.test(robots)) found.sitemaps.push({ file: 'dist/robots.txt', message: 'robots.txt closes a path to crawlers' });
  if (!robots.includes(`Sitemap: ${origin}/sitemap.xml`)) found.sitemaps.push({ file: 'dist/robots.txt', message: 'robots.txt does not name the sitemap' });
  // The open API, and every place where a program or an AI assistant learns of it (D379).
  for (const f of ['api/v1/index.json', 'api/v1/meta/index.json', 'openapi/v1.json', '.well-known/api-catalog']) if (!have.has(f)) found.sitemaps.push({ file: `dist/${f}`, message: 'the open API has no such file' });
  for (const f of ['llms.txt', 'robots.txt', 'about/api/index.html', 'index.html']) {
    const text = have.has(f) ? readFileSync(join(DIST, f), 'utf8') : '';
    for (const path of f === 'index.html' ? [API_CATALOG, OPENAPI, API_PAGE, MCP_PATH] : ['/api/v1/', MCP_PATH]) if (!text.includes(path)) found.sitemaps.push({ file: `dist/${f}`, message: `the file does not name ${path}, so AI does not learn of the API` });
  }
  if (!have.has('llms.txt')) found.sitemaps.push({ file: 'dist/llms.txt', message: 'llms.txt is missing' });
  cache = found;
  return found;
}

export const htmlCheck: Check = { name: 'html', about: 'every built page is well formed: a title of its own, one h1, headings in order, alt text, no inline code', run: () => scan().html };
export const linksCheck: Check = { name: 'links', about: 'every link inside the site leads to a page that the build made', run: () => scan().links };
export const imagesCheck: Check = { name: 'images', about: 'no picture of a prophet or a Companion is shown; human remains stand behind their notice', run: () => scan().images };
export const weightCheck: Check = { name: 'weight', about: 'pages, the stylesheet and the scripts are inside their budgets', run: () => scan().weight };
export const shellCheck: Check = { name: 'shell', about: 'the header and the footer are the same on every page', run: () => scan().shell };
export const sitemapsCheck: Check = { name: 'sitemaps', about: 'every page is in one sitemap and open to every crawler', run: () => scan().sitemaps };
export const manifestCheck: Check = { name: 'manifest', about: 'the manifest names every built file with its size and hash', run: () => scan().manifest };
export const BUILT: Check[] = [htmlCheck, linksCheck, imagesCheck, weightCheck, shellCheck, sitemapsCheck, manifestCheck];
