// The search in the texts of the museum: chapters, stories, accounts of records and the pages about the museum.
// The build and the search page both use this file, so a text is cut into words in one way only.
// Design: docs/engineering/11-search.md, section 7.
import { STOP, fileOf, norm } from './search-keys.js';

/** Words of English that are in nearly every passage. A query is looked up without them. */
export const TEXT_STOP = new Set((
  'a an and are as at be been but by did do does for from had has have he her hers him his how i in into is it its '
  + 'may more most no nor not of on one or other our out over she so some such than that the their them then there '
  + 'these they this those to too under up was we were what when where which who whom whose why will with would you your'
).split(' '));

const LATIN = /^[a-z0-9]+$/;

/**
 * The form under which a word is filed: an English plural gives its singular ("canals", "cities", "churches"),
 * and an Arabic word loses its article, with or without a particle in front of it. Nothing else is cut: "farmer"
 * and "farming" stay two words, and a visitor who types "farm" finds both by their beginning.
 */
export function stem(word) {
  if (!LATIN.test(word)) return word.replace(/^[وبك]?ال(?=..)/u, '');
  if (word.length < 5) return word.length === 4 && /[^siu]s$/.test(word) ? word.slice(0, -1) : word;
  if (/[^aeiou]ies$/.test(word)) return `${word.slice(0, -3)}y`;
  if (/(?:s|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  return /[^siu]s$/.test(word) ? word.slice(0, -1) : word;
}

/** True for a word that is worth a place in the index. */
const counts = (w) => [...w].length > 1 && !TEXT_STOP.has(w) && !STOP.has(w);

/** The words of a text as they are filed, in order, with repeats. */
export function wordsOf(text) {
  return norm(text).split(' ').filter(counts).map(stem);
}

/** The words of a query: `w` as typed, `s` as filed. Each word once. */
export function termsOf(query) {
  const seen = new Set();
  const out = [];
  for (const w of norm(query).split(' ')) {
    if (!counts(w)) continue;
    const s = stem(w);
    if (!seen.has(s)) { seen.add(s); out.push({ w, s }); }
  }
  return out;
}

/** The address of the file that holds a word, and of the file that holds a passage. */
export const wordUrl = (word) => `/search/text/w/${fileOf([...word].slice(0, 2).join(''))}.json`;
export const passageUrl = (n, per) => `/search/text/p/${Math.floor(n / per)}.json`;

/** A word that only begins like the word of the query counts less than the word itself. */
const BEGINS = 0.55;
/** A beginning is looked up from this many letters on. */
const BEGIN_MIN = 4;
/** The passages of one page that a result list shows. */
const PER_PAGE = 2;

/**
 * Looks a query up in the texts. `index` is /search/text/index.json; `load(url)` gives the JSON of a file, or null.
 * Returns the numbers of the passages, the best first. `all` is false when no passage holds every word of the
 * query; the list then holds the passages with the most of them, and at least half.
 * The points are BM25: a word that few passages have counts more, and a long passage does not win by its length.
 */
export async function textLookup(q, index, load) {
  const terms = termsOf(q);
  if (!terms.length) return { terms, hits: [], all: true };
  const files = await Promise.all(terms.map((t) => load(wordUrl(t.s))));
  const found = new Map();
  terms.forEach((t, i) => {
    const words = files[i]?.w ?? {};
    // The best way in which a passage holds this word of the query.
    const best = new Map();
    for (const word of Object.keys(words)) {
      const whole = word === t.s;
      if (!whole && !([...t.w].length >= BEGIN_MIN && word.startsWith(t.w))) continue;
      const list = words[word];
      const n = list.length / 2;
      const idf = Math.log(1 + (index.n - n + 0.5) / (n + 0.5));
      for (let k = 0; k < list.length; k += 2) {
        const tf = list[k + 1];
        const long = index.len[list[k]] / index.avg;
        const p = (whole ? 1 : BEGINS) * idf * (tf * 2.2) / (tf + 1.2 * (0.4 + 0.6 * long));
        if (p > (best.get(list[k]) ?? 0)) best.set(list[k], p);
      }
    }
    for (const [p, points] of best) {
      const have = found.get(p) ?? { p, words: 0, points: 0 };
      have.words += 1;
      have.points += points;
      found.set(p, have);
    }
  });
  let most = 0;
  for (const f of found.values()) most = Math.max(most, f.words);
  if (most * 2 < terms.length) return { terms, hits: [], all: false };
  const list = [...found.values()].filter((f) => f.words === most).sort((a, b) => b.points - a.points || a.p - b.p);
  // The same page does not fill the list: its best passages, then the others at the end.
  const shown = new Map();
  const first = [];
  const later = [];
  for (const f of list) {
    const page = index.page[f.p];
    const n = shown.get(page) ?? 0;
    shown.set(page, n + 1);
    (n < PER_PAGE ? first : later).push(f.p);
  }
  return { terms, hits: [...first, ...later], all: most === terms.length };
}

/** The length of the piece of text that a result shows, in words. */
const SNIPPET = 34;

/**
 * The piece of a passage that shows the words of the query best, in parts: `[text, true]` for a word that answers
 * and `[text, false]` for the text between. A piece that does not begin or end with the passage has an ellipsis.
 */
export function snippet(text, terms) {
  const tokens = text.split(/(\s+)/);
  const words = [];
  tokens.forEach((tok, at) => {
    if (!tok.trim()) return;
    const parts = norm(tok).split(' ').filter(Boolean);
    const hit = terms.findIndex((t) => parts.some((p) => stem(p) === t.s || ([...t.w].length >= BEGIN_MIN && p.startsWith(t.w))));
    words.push({ at, hit });
  });
  // The window with the most different words of the query, then with the most words; of equal ones the first.
  let best = 0;
  let bestPoints = -1;
  for (let i = 0; i < words.length; i++) {
    if (i > 0 && words[i].hit < 0) continue;
    // The word that answers stands a little inside the piece, not at its first letter.
    const from = Math.max(0, i - 6);
    const slice = words.slice(from, from + SNIPPET).filter((w) => w.hit >= 0);
    const points = new Set(slice.map((w) => w.hit)).size * 100 + slice.length;
    if (points > bestPoints) { bestPoints = points; best = from; }
  }
  const last = Math.min(words.length, best + SNIPPET) - 1;
  const out = [];
  const push = (t, hit) => {
    const end = out[out.length - 1];
    if (end && end[1] === hit) end[0] += t; else out.push([t, hit]);
  };
  if (best > 0) push('… ', false);
  for (let i = best; i <= last; i++) {
    push(tokens[words[i].at], words[i].hit >= 0);
    if (i < last) push(' ', false);
  }
  if (last < words.length - 1) push(' …', false);
  return out;
}
