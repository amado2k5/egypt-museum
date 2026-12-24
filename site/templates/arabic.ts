// The list of places by Arabic name. A visitor who knows the name of a village only in Arabic finds it here without
// search and without JavaScript. Thousands of names begin with a word for a kind of place ("the hamlet of …"), and a
// letter with all of them is of no use, so such a word has a list of its own, in the order of the next word.
// See docs/engineering/08-places.md, section 14.
import { h, num, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import type { R, Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { listPages, type ListOpts } from './lists.ts';
import { arabicName, crumbs, foreign, PER_PAGE } from './parts.ts';
import { page } from './shell.ts';

// The Arabic alphabet in its order. A name is filed under its first letter after the article "ال".
const AR_LETTERS = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');

/** The key that puts an Arabic name in order: no article, no marks, one form of alif, ta marbuta as ha. */
export function arabicSortKey(name: string): string {
  const plain = name.normalize('NFC').replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '').replace(/[^\u0621-\u064A0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  // A number before the name ("6 أكتوبر") does not file it: the first letter does. The article "ال" is joined
  // to its word; "آل" (the family of) is a word of its own and stays.
  return plain.replace(/^[0-9 ]+(?=[\u0621-\u064A])/, '').replace(/^ال(?=[^ ]{2})/, '');
}

/**
 * The words that name a kind of place, as a name writes them, each with its address. "أبو" and "بني" are not here:
 * they belong to the name of a person or of a tribe. Nor is "كوم", because "كوم أمبو" is the name of a town.
 */
export const FIRST_WORDS: [string, string][] = [
  ['جبل', 'gabal'], ['جزيرة', 'gezira'], ['حي', 'hayy'], ['عزبة', 'izba'], ['قرية', 'qarya'], ['قسم', 'qism'], ['كفر', 'kafr'],
  ['مدينة', 'madina'], ['مركز', 'markaz'], ['مساكن', 'masakin'], ['منشأة', 'munshaa'], ['منشية', 'manshiya'], ['ميت', 'mit'], ['نجع', 'naga'], ['نزلة', 'nazla'],
];
const WORD_KEYS = new Map(FIRST_WORDS.map(([word, slug]) => [arabicSortKey(word), { word, slug }]));
/** A word has a list of its own when more names than one page holds begin with it. */
export const GROUP_FROM = PER_PAGE;
/** A list of a word with more names than this is cut by the letter of the next word. */
export const SPLIT_FROM = 3 * PER_PAGE;

export type Named = { r: R; k: string };
/** The names with one first word. `k` is the key of what follows the word. */
export type WordGroup = { word: string; slug: string; letter: string; items: Named[]; letters: Map<string, Named[]>; rest: Named[] };

const letterOf = (k: string) => (AR_LETTERS.includes(k.charAt(0)) ? k.charAt(0) : '');
const inOrder = (a: Named, b: Named) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.r.id < b.r.id ? -1 : 1);

/** Files the names: under a letter, or under a first word that many names share. Every name is in exactly one of the two. */
export function arabicGroups(items: R[]): { letters: Map<string, Named[]>; words: WordGroup[]; total: number } {
  const letters = new Map<string, Named[]>();
  const byWord = new Map<string, Named[]>();
  let total = 0;
  for (const r of items) {
    const k = arabicSortKey(arabicName(r) ?? '');
    const l = letterOf(k);
    if (!l) continue;
    total++;
    const first = k.split(' ', 1)[0]!;
    if (WORD_KEYS.has(first)) byWord.set(first, [...(byWord.get(first) ?? []), { r, k }]);
    else letters.set(l, [...(letters.get(l) ?? []), { r, k }]);
  }
  const words: WordGroup[] = [];
  for (const [first, list] of byWord) {
    const l = letterOf(first);
    if (list.length <= GROUP_FROM) { letters.set(l, [...(letters.get(l) ?? []), ...list]); continue; }
    const g: WordGroup = { ...WORD_KEYS.get(first)!, letter: l, items: [], letters: new Map(), rest: [] };
    for (const { r, k } of list) {
      const x = { r, k: arabicSortKey(k.slice(first.length + 1)) };
      const next = letterOf(x.k);
      // A name with nothing after the word, or only a number, stands at the end.
      if (next) g.letters.set(next, [...(g.letters.get(next) ?? []), x]); else g.rest.push(x);
    }
    for (const x of g.letters.values()) x.sort(inOrder);
    g.rest.sort((a, b) => Number(a.k.split(' ', 1)[0]) - Number(b.k.split(' ', 1)[0]) || inOrder(a, b));
    g.items = [...AR_LETTERS.flatMap((x) => g.letters.get(x) ?? []), ...g.rest];
    words.push(g);
  }
  for (const x of letters.values()) x.sort(inOrder);
  words.sort((a, b) => (arabicSortKey(a.word) < arabicSortKey(b.word) ? -1 : 1));
  return { letters, words, total };
}

/**
 * Writes the lists: one page with the letters and the common first words, one list for each letter, one for each
 * common word, and for a word with many names one list for each letter of the next word.
 */
export function arabicIndex(store: Store, out: Out, o: ListOpts): number {
  const { letters, words, total } = arabicGroups(o.items);
  const present = AR_LETTERS.filter((l) => letters.has(l) || words.some((w) => w.letter === l));
  // The address of a letter is its number in the alphabet: an address in Latin letters is safe everywhere.
  const no = (l: string) => AR_LETTERS.indexOf(l) + 1;
  const count = (n: number) => h`<span class="count"> ${num(n)}</span>`;
  const letterNav = h`<nav class="az az-ar" aria-label="${t('ar.letters')}"><ul dir="rtl">${present.map((l) =>
    h`<li><a href="${o.base}${no(l)}/">${foreign(l, 'ar')}${count((letters.get(l)?.length ?? 0) + words.filter((w) => w.letter === l).reduce((n, w) => n + w.items.length, 0))}</a></li>`)}</ul></nav>`;
  const split = (w: WordGroup) => w.items.length > SPLIT_FROM;
  const wordNav = (list: WordGroup[], id: string, title: string): Raw | '' => (list.length
    ? h`<section aria-labelledby="${id}"><h2 id="${id}">${title}</h2><nav class="az az-ar" aria-labelledby="${id}"><ul dir="rtl">${list.map((w) =>
      h`<li><a href="${o.base}${w.slug}/">${foreign(w.word, 'ar')}${count(w.items.length)}</a></li>`)}</ul></nav></section>` : '');
  const shell = (url: string, title: string, n: number, intro: string, trail: [string, string][], body: Raw) =>
    out.page(url, page(store, { url, title, hall: o.hall, desc: intro, layout: 'p-list' }, h`<div class="list-page">${crumbs(trail)}
<header class="list-head"><h1>${title}</h1><p class="list-count">${num(n)}</p><p class="lede">${intro}</p></header>
${body}</div>`));

  shell(o.base, o.title, total, String(o.intro ?? ''), o.crumbs, h`${letterNav}${wordNav(words, 'h-words', t('ar.words'))}`);
  let pages = 1;
  const trail: [string, string][] = [...o.crumbs, [o.base, o.title]];

  for (const l of present) {
    // The way to the names whose second word begins with this letter: a reader may think of that word first.
    const second = words.filter((w) => split(w) && w.letters.has(l));
    const top = h`${letterNav}${wordNav(words.filter((w) => w.letter === l), 'h-words', t('ar.words'))}${second.length
      ? h`<section aria-labelledby="h-second"><h2 id="h-second">${t('ar.second', l)}</h2><nav class="az az-ar" aria-labelledby="h-second"><ul dir="rtl">${second.map((w) =>
        h`<li><a href="${o.base}${w.slug}/${no(l)}/">${foreign(`${w.word} ${l}…`, 'ar')}${count(w.letters.get(l)!.length)}</a></li>`)}</ul></nav></section>` : ''}<h2>${t('ar.others')}</h2>`;
    pages += listPages(store, out, { ...o, base: `${o.base}${no(l)}/`, title: `${o.title}: ${l}`, intro: undefined, top,
      items: (letters.get(l) ?? []).map((x) => x.r), ar: true, crumbs: trail });
  }
  for (const w of words) {
    const base = `${o.base}${w.slug}/`;
    const title = `${o.title}: ${w.word}`;
    const up: [string, string][] = [...trail, [`${o.base}${no(w.letter)}/`, w.letter]];
    if (!split(w)) {
      pages += listPages(store, out, { ...o, base, title, intro: t('ar.word.intro', w.word), top: letterNav, items: w.items.map((x) => x.r), ar: true, crumbs: up });
      continue;
    }
    const parts: [string, string, Named[]][] = AR_LETTERS.filter((l) => w.letters.has(l)).map((l) => [l, String(no(l)), w.letters.get(l)!]);
    const nav = h`<nav class="az az-ar" aria-label="${t('ar.next', w.word)}"><ul dir="rtl">${parts.map(([l, slug, list]) =>
      h`<li><a href="${base}${slug}/">${foreign(`${w.word} ${l}…`, 'ar')}${count(list.length)}</a></li>`)}${
      w.rest.length ? h`<li><a href="${base}other/">${t('ar.rest')}${count(w.rest.length)}</a></li>` : ''}</ul></nav>`;
    shell(base, title, w.items.length, t('ar.word.split', w.word), up, nav);
    pages++;
    for (const [l, slug, list] of parts) {
      pages += listPages(store, out, { ...o, base: `${base}${slug}/`, title: `${title} ${l}…`, intro: undefined, top: nav, items: list.map((x) => x.r), ar: true, crumbs: [...up, [base, w.word]] });
    }
    if (w.rest.length) {
      pages += listPages(store, out, { ...o, base: `${base}other/`, title: `${title}, ${t('ar.rest')}`, intro: undefined, top: nav, items: w.rest.map((x) => x.r), ar: true, crumbs: [...up, [base, w.word]] });
    }
  }
  return pages;
}
