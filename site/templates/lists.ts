// Lists of records, cut into pages of at most 100 rows, and the A–Z index of a class.
import { h, num, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import { byName, type R, type Store } from '../lib/store.ts';
import { arabicName, cards, crumbs, foreign, pager, PER_PAGE } from './parts.ts';
import { page } from './shell.ts';

export type ListOpts = {
  /** The address of the first page; later pages are `<base>2/`, `<base>3/`. */
  base: string;
  title: string;
  intro?: Raw | string;
  items: R[];
  crumbs: [string, string][];
  hall?: string;
  chapter?: string;
  reach?: string;
  pic?: boolean;
  /** The record whose list this is: its name is not repeated beside each row. */
  from?: string;
  /** The doubt of the source about a connection, by the id of the row. */
  cert?: Map<string, string>;
  /** True for a list by Arabic name: the Arabic name is the link of each row. */
  ar?: boolean;
  /** Extra content above the list on the first page. */
  top?: Raw;
};

/** Writes the pages of one list. Returns the number of pages written. */
export function listPages(store: Store, out: Out, o: ListOpts): number {
  const pages = Math.max(1, Math.ceil(o.items.length / PER_PAGE));
  for (let p = 1; p <= pages; p++) {
    const slice = o.items.slice((p - 1) * PER_PAGE, p * PER_PAGE);
    const url = p === 1 ? o.base : `${o.base}${p}/`;
    const body = h`<div class="list-page">${crumbs(o.crumbs)}
<header class="list-head"><h1>${o.title}</h1><p class="list-count">${num(o.items.length)}${pages > 1 ? h` · ${`page ${p} of ${pages}`}` : ''}</p>${
      p === 1 && o.intro ? h`<p class="lede">${o.intro}</p>` : ''}</header>
${p === 1 && o.top ? o.top : ''}
${slice.length ? cards(store, slice, { pic: o.pic, ar: o.ar, from: o.from, cert: o.cert }) : h`<p>Nothing is recorded here yet.</p>`}
${pager(o.base, p, pages)}</div>`;
    out.page(url, page(store, {
      url, title: pages > 1 ? `${o.title}, page ${p}` : o.title, hall: o.hall, chapter: o.chapter, reach: o.reach,
      desc: typeof o.intro === 'string' ? o.intro : undefined, layout: 'p-list',
    }, body));
  }
  return pages;
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');

function letterOf(r: R): string {
  const c = r.sort.charAt(0);
  if (c >= 'a' && c <= 'z') return c;
  return '0-9';
}

/**
 * The A–Z index of a list: a first page with the letters and the most important records, then one list per
 * letter. This is how a visitor without JavaScript finds a record by name.
 */
export function azIndex(store: Store, out: Out, o: ListOpts & { featured?: R[] }): number {
  const groups = new Map<string, R[]>();
  for (const r of o.items) {
    const l = letterOf(r);
    const g = groups.get(l);
    if (g) g.push(r); else groups.set(l, [r]);
  }
  const letters = [...LETTERS, '0-9'].filter((l) => groups.has(l));
  const nav = h`<nav class="az" aria-label="By first letter"><ul>${letters.map((l) =>
    h`<li><a href="${o.base}${l}/">${l.toUpperCase()}<span class="count"> ${num(groups.get(l)!.length)}</span></a></li>`)}</ul></nav>`;
  const featured = o.featured ?? o.items.filter((r) => r.imp === 1).slice(0, PER_PAGE);
  const body = h`<div class="list-page">${crumbs(o.crumbs)}
<header class="list-head"><h1>${o.title}</h1><p class="list-count">${num(o.items.length)}</p>${o.intro ? h`<p class="lede">${o.intro}</p>` : ''}</header>
${o.top ?? ''}
${nav}
${featured.length ? h`<h2>Start here</h2>${cards(store, featured, { pic: o.pic })}` : ''}</div>`;
  out.page(o.base, page(store, { url: o.base, title: o.title, hall: o.hall, chapter: o.chapter, reach: o.reach,
    desc: typeof o.intro === 'string' ? o.intro : undefined, layout: 'p-list' }, body));
  let pages = 1;
  for (const l of letters) {
    pages += listPages(store, out, {
      ...o, base: `${o.base}${l}/`, title: `${o.title}: ${l.toUpperCase()}`, intro: undefined, top: nav,
      items: groups.get(l)!.slice().sort(byName), crumbs: [...o.crumbs, [o.base, o.title]],
    });
  }
  return pages;
}

// The Arabic alphabet in its order. A name is filed under its first letter after the article "ال".
const AR_LETTERS = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');

/** The key that puts an Arabic name in order: no article, no marks, one form of alif, ta marbuta as ha. */
export function arabicSortKey(name: string): string {
  const plain = name.normalize('NFC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/[^\u0621-\u064A0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  // A number before the name ("6 أكتوبر") does not file it: the first letter does. The article "ال" is joined
  // to its word; "آل" (the family of) is a word of its own and stays.
  return plain.replace(/^[0-9 ]+(?=[\u0621-\u064A])/, '').replace(/^ال(?=[^ ]{2})/, '');
}

/**
 * The index of a list by Arabic name: one page with the letters, then one list for each letter. A visitor who
 * knows the name of a village only in Arabic finds it here without search and without JavaScript.
 */
export function arabicIndex(store: Store, out: Out, o: ListOpts): number {
  const keyed = o.items.map((r) => ({ r, k: arabicSortKey(arabicName(r) ?? '') })).filter((x) => x.k && AR_LETTERS.includes(x.k.charAt(0)));
  const groups = new Map<string, { r: R; k: string }[]>();
  for (const x of keyed) { const l = x.k.charAt(0); const g = groups.get(l); if (g) g.push(x); else groups.set(l, [x]); }
  const letters = AR_LETTERS.filter((l) => groups.has(l));
  const nav = h`<nav class="az az-ar" aria-label="By first Arabic letter"><ul dir="rtl">${letters.map((l, i) =>
    h`<li><a href="${o.base}${i + 1}/">${foreign(l, 'ar')}<span class="count"> ${num(groups.get(l)!.length)}</span></a></li>`)}</ul></nav>`;
  const body = h`<div class="list-page">${crumbs(o.crumbs)}
<header class="list-head"><h1>${o.title}</h1><p class="list-count">${num(keyed.length)}</p>${o.intro ? h`<p class="lede">${o.intro}</p>` : ''}</header>
${nav}</div>`;
  out.page(o.base, page(store, { url: o.base, title: o.title, hall: o.hall, desc: typeof o.intro === 'string' ? o.intro : undefined, layout: 'p-list' }, body));
  let pages = 1;
  letters.forEach((l, i) => {
    const items = groups.get(l)!.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.r.id < b.r.id ? -1 : 1)).map((x) => x.r);
    // The address of a letter is its number in the list of letters: an address in Latin letters is safe everywhere.
    pages += listPages(store, out, { ...o, base: `${o.base}${i + 1}/`, title: `${o.title}: ${l}`, intro: undefined, top: nav, items, ar: true, crumbs: [...o.crumbs, [o.base, o.title]] });
  });
  return pages;
}
