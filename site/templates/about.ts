// The pages about the museum: the legal family, the method, the sources and the open data. Their prose is in
// content/en/pages/<slug>.md. A figure in the prose is never typed: `{{n:person}}` is replaced by the number of
// records of the class at the time of the build.
import { TOOLS } from '../../workers/site/src/mcp.js';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { esc, h, markScripts, num, raw, type Raw } from '../lib/html.ts';
import { holdingsLine } from '../lib/holdings.ts';
import type { Out } from '../lib/out.ts';
import { anchorHeadings, Notes, prose } from '../lib/prose.ts';
import { editionDay, EDITION_FILE } from '../lib/edition.ts';
import { partsOf } from '../lib/texts.ts';
import { dataFiles, licenceName, licenceOf } from '../lib/licence.ts';
import { royalCounts } from '../lib/royal.ts';
import { byName, type Store } from '../lib/store.ts';
import { TEXTS_FILE, TEXTS_LICENCE, writings } from '../lib/writings.ts';
import { t } from '../lib/strings.ts';
import { crumbs } from './parts.ts';
import { page } from './shell.ts';

const PAGES = join(ROOT, 'content', 'en', 'pages');

type Front = { title: string; desc?: string; order?: number; body: string };

function parse(text: string, file: string): Front {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${file}: the page needs a front part between two lines of ---`);
  const meta: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  if (!meta.title) throw new Error(`${file}: no title`);
  return { title: meta.title, desc: meta.desc, order: meta.order ? Number(meta.order) : undefined, body: m[2] };
}

/** Replaces the tokens of a page with values read from the data. An unknown token stops the build. */
function fill(store: Store, text: string, file: string): string {
  return text.replace(/\{\{([a-z-]+)(?::([a-z0-9-]+))?\}\}/g, (_m, name: string, arg?: string) => {
    // The records of the data files: the exhibits are texts and are counted with the texts.
    if (name === 'n' && arg === 'records') return num(store.byId.size - (store.byClass.get('story')?.length ?? 0));
    if (name === 'n' && arg === 'texts') return num(writings(store).length);
    if (name === 'n' && arg === 'signs-in-words') return num((store.byClass.get('sign') ?? []).filter((r) => r.desc).length);
    if (name === 'n' && arg === 'chapters') return String(store.chapters.length);
    if (name === 'n' && arg === 'reaches') return String(store.reaches.length);
    if (name === 'n' && (arg === 'royal-kinds' || arg === 'royal-readings')) return num(royalCounts()[arg === 'royal-kinds' ? 'kinds' : 'readings']);
    if (name === 'n' && arg === 'web-pages') return num((store.byClass.get('source') ?? []).filter((r) => r.kind === 'web-page').length);
    if (name === 'n' && arg === 'im') return num([...store.byId.values()].filter((r) => r.own === 'im').length);
    // "77,637 objects, 77,400 of them in 72 museums, libraries and collections".
    if (name === 'holdings') return holdingsLine(store);
    if (name === 'n' && arg && store.schema.classes[arg]) return num(store.byClass.get(arg)?.length ?? 0);
    if (name === 'repo') return String(store.site.repository);
    if (name === 'sources-table') return sourcesTable(store);
    if (name === 'data-table') return dataTable(store);
    if (name === 'mcp-tools') return TOOLS.map((x) => `| \`${x.name}\` | ${x.description} |`).join('\n');
    if (name === 'changelog') return fill(store, changelog(), 'changelog.d');
    throw new Error(`${file}: unknown token {{${name}${arg ? ':' + arg : ''}}}`);
  });
}

/** A page or an article that a text cites. It is no collection, so it stands in the library and not in the table. */
const SINGLE = new Set(['web-page', 'article']);

/** The collections and datasets that records come from, the most used first, with the licence of each and the number of records. */
function sourcesTable(store: Store): string {
  const uses = new Map<string, number>();
  // One record counts once for a source, also when it cites the source in several places.
  for (const r of store.byId.values()) for (const id of new Set(r.src.map((s) => s.id))) uses.set(id, (uses.get(id) ?? 0) + 1);
  const used = (s: { id: string }): number => uses.get(s.id) ?? 0;
  const rows = (store.byClass.get('source') ?? []).filter((s) => s.prov.by === 'ingest/base' && !SINGLE.has(s.kind ?? '')).sort((a, b) => used(b) - used(a) || byName(a, b)).map((s) => {
    const lic = licenceOf(store, s);
    const pub = s.facts?.find((f) => f.k === 'publisher')?.v ?? '';
    return `<tr><th scope="row"><a href="${s.url}">${markScripts(esc(s.label))}</a></th><td>${markScripts(esc(String(pub)))}</td><td>${lic ? (lic.url ? `<a href="${lic.url}" rel="license external">${esc(lic.label)}</a>` : esc(lic.label)) : ''}</td><td class="num">${num(used(s))}</td></tr>`;
  });
  return `\n\n<div class="table-wrap"><table><caption>Collections and datasets that the records come from</caption><thead><tr><th scope="col">Source</th><th scope="col">Publisher</th><th scope="col">Licence</th><th scope="col">Records that cite it</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>\n\n`;
}

function dataTable(store: Store): string {
  const rows = dataFiles(store).map((f) => {
    const c = store.schema.classes[f.cls];
    const what = `${esc(c?.plural ?? f.cls)}${f.terms === 'odbl' ? ' from OpenStreetMap' : ''}`;
    const credit = f.credit.map((x) => `<a href="${x.source.url}">${markScripts(esc(x.source.label))}</a> (${esc(licenceName(store, x.source))}, ${num(x.records)})`).join('; ');
    return `<tr><th scope="row"><a href="/data/${f.name}">${f.name}</a></th><td>${what}</td><td class="num">${num(f.ids.size)}</td><td>${esc(f.licence)}</td><td>${credit}</td></tr>`;
  });
  rows.push(`<tr><th scope="row"><a href="/data/${TEXTS_FILE}">${TEXTS_FILE}</a></th><td>Texts written for the museum: accounts, chapters and exhibits</td><td class="num">${num(writings(store).length)}</td><td>${TEXTS_LICENCE}</td><td>islam.museum, egypt.islam.museum; each line names the sources that the text cites</td></tr>`);
  return `\n\n<div class="table-wrap"><table><caption>The records, one file for each class, with the terms of each file</caption><thead><tr><th scope="col">File</th><th scope="col">What it holds</th><th scope="col">Records</th><th scope="col">Terms</th><th scope="col">Credit these sources (their licence, the records that name them)</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>\n\n`;
}

/** The changelog is built from the files of changelog.d/, newest first by file name. */
function changelog(): string {
  const dir = join(ROOT, 'changelog.d');
  if (!existsSync(dir)) return '';
  return readdirSync(dir).filter((f) => f.endsWith('.md')).sort().reverse()
    .map((f) => readFileSync(join(dir, f), 'utf8').trim()).join('\n\n');
}

export function aboutPages(store: Store, out: Out): number {
  if (!existsSync(PAGES)) return 0;
  // The script of a record page reads this small file for the line "How to cite".
  out.write(EDITION_FILE, JSON.stringify(editionDay()) + '\n');
  let n = 0;
  for (const f of readdirSync(PAGES).filter((x) => x.endsWith('.md')).sort()) {
    const slug = f.slice(0, -3);
    const front = parse(readFileSync(join(PAGES, f), 'utf8'), f);
    const url = slug === 'index' ? '/about/' : `/about/${slug}/`;
    const notes = new Notes();
    // Raw HTML from the tokens is put in after the Markdown is rendered, so that Markdown never sees it.
    const holders: string[] = [];
    const filled = fill(store, front.body, f).replace(/\n\n<div class="table-wrap">[\s\S]*?<\/div>\n\n/g, (m) => { holders.push(m.trim()); return `\n\nTABLEHOLDER${holders.length - 1}\n\n`; });
    let html = anchorHeadings(prose(filled, notes).s);
    store.texts.push({ url, title: front.title, kind: t('foot.about'), parts: partsOf(html.replace(/<p>TABLEHOLDER\d+<\/p>/g, '')) });
    html = html.replace(/<p>TABLEHOLDER(\d+)<\/p>/g, (_m, i: string) => holders[Number(i)]);
    const body = h`<article class="doc">${crumbs(slug === 'index' ? [] : [['/about/', t('foot.about')]])}
<header class="rec-head"><h1>${front.title}</h1>${front.desc ? h`<p class="lede">${front.desc}</p>` : ''}${slug === 'index' ? h`<img class="emblem" src="/emblem.svg" width="200" height="200" alt="${t('about.emblem')}">` : ''}${slug === 'cite' ? h`<p class="edition">${t('cite.edition', editionDay().words)}</p>` : ''}</header>
${raw(html)}</article>`;
    out.page(url, page(store, { url, title: front.title, desc: front.desc, layout: 'p-doc' }, body));
    n++;
  }
  return n;
}

export function notFoundPage(store: Store, out: Out): void {
  const body: Raw = h`<article class="doc"><header class="rec-head"><h1>${t('notFound.title')}</h1><p class="lede">${t('notFound.text')}</p></header>
<p><a href="/">Home</a> · <a href="/search/">Search</a> · <a href="/places/all/">Places from A to Z</a> · <a href="/people/all/">People from A to Z</a></p></article>`;
  out.write('404.html', page(store, { url: '/404/', title: t('notFound.title'), index: false, layout: 'p-doc' }, body));
}
