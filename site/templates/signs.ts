// The hieroglyphs of the Writing hall: the name plate of a king, the page of one sign, the list of all signs,
// and the list of the rulers whose names the museum shows in hieroglyphs.
// The design is in docs/engineering/05-hieroglyphs.md, sections 10 to 12. The styles are site/styles/signs.css.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { categoryOrder, codePointLabel } from '../../tools/ingest/lib/signs.ts';
import { KINDS, royalSrc } from '../../tools/ingest/lib/royal-names.ts';
import type { Reading } from '../../tools/ingest/lib/royal-readings.ts';
import { renderHiero, renderHieroReport } from '../lib/hiero/render.ts';
import { h, join as joinParts, num, raw, type Raw } from '../lib/html.ts';
import { licenceOf } from '../lib/licence.ts';
import type { Out } from '../lib/out.ts';
import type { Notes } from '../lib/prose.ts';
import { royalIds, royalOf, usersOf, widestUnit } from '../lib/royal.ts';
import { byTime, type R, type Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { listPages } from './lists.ts';
import { countHead, crumbs } from './parts.ts';
import { page } from './shell.ts';

/** Where the list of signs and the list of rulers are. */
export const SIGNS_INDEX = '/writing/signs/';
export const ROYAL_INDEX = '/writing/royal-names/';

const FIT_MIN = 8;
const FIT_MAX = 24;

/**
 * The class that keeps a name inside a narrow column. `fit-12` says: the widest part that can not break is at
 * most 12 em wide. The stylesheet has one rule for each even number from 10 to 24, and makes the signs smaller
 * only where the column is narrower than that. The widest name of the museum is 10.4 em wide (December 2026).
 */
export function fitClass(text: string): string {
  const n = Math.min(FIT_MAX, Math.max(FIT_MIN, Math.ceil(widestUnit(text) / 2) * 2));
  return `fit-${n}`;
}

/** The reading of a name: in English letters, in the transliteration of the scholars, and what it means. */
export function readingLine(read: Reading | undefined): Raw {
  if (!read) return h`<p class="reading none">${t('name.noreading')}</p>`;
  return h`<p class="reading">${joinParts([
    read.say ? h`<b class="say">${read.say}</b>` : '',
    read.tl ? h`<i lang="egy-Latn">${read.tl}</i>` : '',
    read.means ? h`<span class="means">“${read.means}”</span>` : ''], ' · ')}</p>`;
}

/**
 * The hieroglyphic names of a person: each kind of name in words, the signs drawn by the engine, the code of
 * the source and the mark of its source. A screen reader hears the kind of name and whose name it is, not the
 * names of the signs. A record that must show no figure gets the codes only.
 */
export function royalPlate(store: Store, r: R, notes: Notes): Raw | '' {
  if (r.cls !== 'person') return '';
  const line = royalOf(r.id);
  if (!line?.names.length) return '';
  const textOnly = r.flags?.includes('prophet-depiction') === true;
  const src = royalSrc(line);
  let lost = false;
  const rows = KINDS.map((kind) => {
    const list = line.names.filter((n) => n.kind === kind);
    if (!list.length) return '';
    const what = t(`name.kind.${kind}`);
    const read = line.read?.[kind];
    const items = list.map((n, i) => {
      const label = list.length > 1 ? t('name.aria.nth', what, r.label, i + 1, list.length) : t('name.aria', what, r.label);
      let signs: Raw | '' = '';
      if (!textOnly) {
        const report = renderHieroReport(n.text, { label, sizeClass: fitClass(n.text) });
        if (report.fallbacks.length) lost = true;
        signs = raw(report.html);
      }
      return h`<li>${signs}<span class="mdc"><span class="vh">${t('name.code')} </span><code>${n.mdc}</code></span>${notes.mark(src)}</li>`;
    });
    return h`<div><dt>${what}${list.length > 1 ? h` <span class="count">${t('name.spellings', list.length)}</span>` : ''}</dt><dd>${readingLine(read)}<ul class="spellings">${items}</ul></dd></div>`;
  });
  const framed = !textOnly && line.names.some((n) => n.frame);
  // The codes are the text of their source, so the plate names the source and its licence.
  const source = store.byId.get(src.id);
  const lic = source ? licenceOf(store, source) : undefined;
  const credit = source && lic ? raw(t('name.credit', h`<a href="${source.url}">${source.label}</a>`.s, (lic.url ? h`<a href="${lic.url}" rel="license external">${lic.label}</a>` : h`${lic.label}`).s)) : '';
  return h`<section class="royal" aria-labelledby="h-royal"><h2 id="h-royal">${t('name.title')}</h2>
<dl class="royal-names">${rows}</dl>
<p class="royal-note">${t(textOnly ? 'name.note.codes' : 'name.note')}${framed ? ` ${t('name.note.frame')}` : ''}${lost ? ` ${t('name.note.lost')}` : ''} ${credit}</p>
<p class="royal-note"><a href="${ROYAL_INDEX}">${t('name.all')}</a></p></section>`;
}

/**
 * The two names in a cartouche, small, under the title of a king: the throne name and the birth name, each in its
 * first spelling. The whole list, with the readings and the source, follows the account.
 */
export function royalHead(r: R): Raw | '' {
  if (r.cls !== 'person' || r.flags?.includes('prophet-depiction')) return '';
  const names = royalOf(r.id)?.names ?? [];
  const two = (['throne', 'birth'] as const).map((kind) => names.find((n) => n.kind === kind)).filter((n) => n !== undefined);
  if (!two.length) return '';
  return h`<ul class="royal-two">${two.map((n) => {
    const what = t(`name.kind.${n.kind}`);
    return h`<li>${raw(renderHieroReport(n.text, { label: t('name.aria', what, r.label), sizeClass: fitClass(n.text) }).html)}<span class="k">${what}</span></li>`;
  })}</ul><p class="royal-more"><a href="#h-royal">${t('name.more')}</a></p>`;
}

const cpOf = (r: R): number => parseInt(String(r.x?.cp ?? r.ext?.unicode ?? ''), 16);
const catOf = (r: R): string => String(r.x?.cat ?? '');
const CATEGORY_NAMES = (JSON.parse(readFileSync(join(import.meta.dirname, '..', 'lib', 'hiero', 'categories.json'), 'utf8')) as { names: Record<string, string> }).names;

/** "Category G: Birds". A category without a name in the names list keeps its letter alone. */
export const categoryTitle = (cat: string): string => (CATEGORY_NAMES[cat] ? t('sign.category.named', cat, CATEGORY_NAMES[cat]) : t('sign.category', cat));
const catId = (cat: string): string => `cat-${cat.toLowerCase()}`;
const byCodePoint = (a: R, b: R): number => cpOf(a) - cpOf(b);

/** The top of the page of one sign: the sign itself, large, then its category and its code point. */
export function signHead(r: R): Raw {
  const sign = String.fromCodePoint(cpOf(r));
  return h`<p class="sign-big">${raw(renderHiero(sign, { label: t('sign.aria', r.label), sizeClass: 'hiero-xl' }))}</p>
<p class="sign-where"><a href="${SIGNS_INDEX}#${catId(catOf(r))}">${categoryTitle(catOf(r))}</a> · ${codePointLabel(cpOf(r))}</p>`;
}

/** How many rulers the page of a sign shows before it links to the full list. */
export const USES_CAP = 24;

/** The rulers whose hieroglyphic names use the sign, in the order of time. */
export function signUsers(store: Store, r: R): R[] {
  return usersOf(cpOf(r)).map((id) => store.byId.get(id)).filter((x): x is R => Boolean(x)).sort(byTime);
}

let inOrder: R[] | undefined;

/** The signs beside this one in the list: the sign before and the sign after, by code point. */
export function signBeside(store: Store, r: R): Raw | '' {
  inOrder ??= (store.byClass.get('sign') ?? []).slice().sort(byCodePoint);
  const at = inOrder.indexOf(r);
  const before = at > 0 ? inOrder[at - 1] : undefined;
  const after = at >= 0 && at < inOrder.length - 1 ? inOrder[at + 1] : undefined;
  const beside = (x: R, key: string, rel: string) => h`<li><a href="${x.url}" rel="${rel}"><span class="dir">${t(key)}</span> ${glyph(x)}<span class="to">${x.label}</span></a></li>`;
  return before || after ? h`<nav class="sign-beside" aria-label="${t('sign.beside')}"><ul>${before ? beside(before, 'sign.before', 'prev') : ''}${after ? beside(after, 'sign.after', 'next') : ''}</ul></nav>` : '';
}

/** One sign as plain text in the font of the hieroglyphs. The code beside it is what a screen reader reads. */
function glyph(r: R): Raw {
  return raw(`<span class="hiero" lang="egy" aria-hidden="true">${String.fromCodePoint(cpOf(r))}</span>`);
}

export type Extras = {
  /** Stands in the place of the usual name plate: a sign shows its one name as the large sign. */
  top: Raw | '';
  /** Ends the head of the page, after the years and the description. */
  head: Raw | '';
  /** Follows the account: the names of a king in hieroglyphs, with their readings. */
  names: Raw | '';
  /** Follows the connections. */
  main: Raw | '';
  /** Groups of related records that the page shows with its other connections. */
  groups: { key: string; title: string; list: R[]; cap?: number }[];
};

/** What the page of a record gets from this file. */
export function recordExtras(store: Store, r: R, notes: Notes): Extras {
  if (r.cls === 'sign') {
    const users = signUsers(store, r);
    return { top: signHead(r), head: '', names: '', main: signBeside(store, r), groups: users.length ? [{ key: 'in-names', title: t('sign.uses'), list: users, cap: USES_CAP }] : [] };
  }
  return { top: '', head: royalHead(r), names: royalPlate(store, r, notes), main: '', groups: [] };
}

/** The list of all signs on one page, by category. Returns the number of pages written. */
export function signsIndex(store: Store, out: Out): number {
  const signs = (store.byClass.get('sign') ?? []).slice().sort(byCodePoint);
  const cats = categoryOrder(signs.map((r) => ({ cat: catOf(r), cp: cpOf(r) })));
  const inCat = new Map<string, R[]>(cats.map((c) => [c, []]));
  for (const r of signs) inCat.get(catOf(r))!.push(r);
  const used = signs.filter((r) => usersOf(cpOf(r)).length).length;
  const chart = store.byId.get('source/unicode-chart-egyptian-hieroglyphs');
  const data = store.byId.get('source/unikemet');
  const names = store.byId.get('source/unicode-names-list');
  const nav = h`<nav class="az" aria-label="${t('sign.cats')}"><ul>${cats.map((c) =>
    h`<li><a href="#${catId(c)}">${c}${CATEGORY_NAMES[c] ? h`<span class="cn">${CATEGORY_NAMES[c]}</span>` : ''}<span class="count"> ${num(inCat.get(c)!.length)}</span></a></li>`)}</ul></nav>`;
  const sections = cats.map((c) => h`<section class="sign-cat" id="${catId(c)}" aria-labelledby="h-${catId(c)}">${countHead(2, categoryTitle(c), inCat.get(c)!.length, `h-${catId(c)}`)}
<ul class="sign-grid">${inCat.get(c)!.map((r) => h`<li><a href="${r.url}">${glyph(r)}<span class="sc">${r.label}</span></a></li>`)}</ul></section>`);
  const title = t('sign.title');
  const intro = t('sign.intro', num(signs.length), num(cats.length));
  const body = h`<div class="list-page signs-page">${crumbs([['/writing/', t('nav.writing')]])}
<header class="list-head"><h1>${title}</h1><p class="list-count">${num(signs.length)}</p><p class="lede">${intro}</p>
<p class="sign-about">${t('sign.about.code')} ${data ? h`${t('sign.about.data')} <a href="${data.url}">${data.label}</a>. ` : ''}${names ? h`${t('sign.about.groups')} <a href="${names.url}">${names.label}</a>. ` : ''}${chart ? h`${t('sign.about.names')} <a href="${chart.url}">${chart.label}</a>. ` : ''}${used ? h`${t('sign.about.kings', num(used))} <a href="${ROYAL_INDEX}">${t('name.all')}</a>` : ''}</p></header>
${nav}
${sections}</div>`;
  out.page(SIGNS_INDEX, page(store, { url: SIGNS_INDEX, title, desc: intro, hall: 'writing', layout: 'p-list', head: raw('<link rel="stylesheet" href="/assets/sign-list.css">') }, body));
  return 1 + royalIndex(store, out);
}

/** The list of the rulers who have a name in hieroglyphs, in the order of time. */
export function royalIndex(store: Store, out: Out): number {
  const items = royalIds().map((id) => store.byId.get(id)).filter((x): x is R => Boolean(x)).sort(byTime);
  return listPages(store, out, {
    base: ROYAL_INDEX, title: t('name.index.title'), intro: t('name.index.intro'), items, hall: 'writing',
    crumbs: [['/writing/', t('nav.writing')]],
  });
}
