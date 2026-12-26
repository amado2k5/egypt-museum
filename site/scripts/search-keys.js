// The keys of the names index. The build and the search page both use this file, so a name is cut into keys in
// one way only. Design: docs/engineering/11-search.md.

/** A query or a key shorter than this finds nothing. */
export const MIN = 2;

/** Words that are not keys: a visitor does not look for a place by "the" or by the Arabic article. */
export const STOP = new Set(['the', 'of', 'and', 'al', 'el', 'de', 'la', 'le', 'von', 'van', 'ibn', 'bin', 'bint', 'بن', 'ابن', 'بنت']);

// Letters that Unicode does not take apart, and marks of transliteration that are not letters.
const FOLD = {
  'ı': 'i', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'ħ': 'h',
  // Arabic: one form for letters that writers exchange.
  'ة': 'ه', 'ى': 'ي', 'ٱ': 'ا', 'ک': 'ك', 'ی': 'ي', 'ە': 'ه', 'ء': '', 'ـ': '',
  // Signs for ayn and hamza in Latin letters, and apostrophes: no gap in the word.
  'ʿ': '', 'ʾ': '', 'ʻ': '', 'ʼ': '', '\u2018': '', '\u2019': '', "'": '', '`': '', 'ˁ': '', 'ˀ': '', 'ꜥ': 'a', 'ꜣ': 'a', 'ꞽ': 'i',
};

/**
 * The plain form of a name or of a query: lower case, no accents, no vowel marks, one form of alef, ya and ta
 * marbuta, and one space between words. "Al-Qāhirah" gives "al qahirah"; "أَبُو سِمْبِل" gives "ابو سمبل".
 */
export function norm(text) {
  let out = '';
  for (const ch of String(text).normalize('NFKD').toLowerCase()) {
    if (/\p{M}/u.test(ch)) continue;
    const f = FOLD[ch];
    if (f !== undefined) out += f;
    else if (/[\p{L}\p{N}]/u.test(ch)) out += ch;
    else out += ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

const AR_ARTICLE = /^ال(?=..)/u;

// Where letters meet digits a word is cut: "E6043" is "e" and "6043", "7a" is "7" and "a". An ordinal stays whole.
const BORDER = /(?<=\p{L})(?=[0-9])|(?<=[0-9])(?=\p{L})/u;
const ORDINAL = /^[0-9]+(?:st|nd|rd|th)$/;

/**
 * The words of a plain text. Visitors write the number of an object in more than one way: "6043" for "E6043",
 * "9.182.7" for "09.182.7a–c", "A466351" for "A466351-0". So a word is cut between letters and digits, and a
 * number loses the zeros at its start. A number that would be too short to look up without its zero ("04") keeps it.
 */
function words(text) {
  const out = [];
  for (const w of norm(text).split(' ')) {
    if (!w) continue;
    for (const part of ORDINAL.test(w) ? [w] : w.split(BORDER)) out.push(part.replace(/^0+(?=[0-9]+$)/, ''));
  }
  return out.length === 1 && out[0].length < MIN ? [norm(text)] : out;
}

/**
 * A name or a query, cut for matching.
 * `kept`: the words that count, without stop words and without the Arabic article; `k`: those words as one.
 * `sq`: the whole text as one word, without a stop word or an article at its start. "Kafr El Sheikh",
 * "Kafr el-Sheikh" and "Kafrelsheikh" give one `sq`; so do "كفر الشيخ" and "كفرالشيخ".
 * `tail`: a number without the letters before it, as one word: "E.433.1982" gives "4331982". Empty for other texts.
 * `stems`: a number without the letters of its parts at the end, with and without the letters before it: "E77A" gives
 * "e77" and "77", "09.182.7a–c" gives "91827".
 */
export function cut(text) {
  const raw = words(text);
  const all = raw.map((w) => w.replace(AR_ARTICLE, ''));
  let kept = all.filter((w) => !STOP.has(w));
  // A name that is only stop words ("The") keeps them.
  if (!kept.length) kept = all;
  let lead = 0;
  while (lead < raw.length - 1 && STOP.has(raw[lead])) lead++;
  let sq = raw.slice(lead).join('').replace(AR_ARTICLE, '');
  // "بنت ع" without its first word is one letter, which nobody can look up.
  if ([...sq].length < MIN) sq = raw.join('');
  const tail = /^[a-z]{1,3}$/.test(raw[lead] ?? '') && /^[0-9]/.test(raw[lead + 1] ?? '') ? raw.slice(lead + 1).join('') : '';
  let end = raw.length;
  while (end > lead + 1 && /^[a-z]$/.test(raw[end - 1])) end--;
  const stems = [];
  if (end < raw.length && /^[0-9]/.test(raw[end - 1]) && (tail || /^[0-9]/.test(raw[lead]))) {
    stems.push(raw.slice(lead, end).join(''));
    if (tail) stems.push(raw.slice(lead + 1, end).join(''));
  }
  return { kept, sq, k: kept.join(''), tail, stems };
}

const long = (k) => [...k].length >= MIN;

/** The keys that a name is filed under: each word that counts, the whole name as one word, and the tail of a number. */
export function keysOf(name) {
  const c = cut(name);
  return [...new Set([...c.kept, c.sq, c.tail])].filter(long);
}

const LATIN = /^[a-z0-9]+$/;

/**
 * The skeleton of a word in Latin letters: what stays the same across the ways of writing one Arabic name.
 * "mansoura" and "mansurah" give "mnsr"; "sohag" and "suhaj" give "shk"; "qena" and "kina" give "kn".
 * A word in another script has no skeleton, and neither has a number: "1224" is not another way to write "124".
 */
export function skeleton(word) {
  if (!LATIN.test(word) || !/[a-z]/.test(word)) return '';
  let s = word
    .replace(/kh/g, 'x').replace(/sh|ch/g, 'c').replace(/gh/g, 'G').replace(/dh/g, 'd').replace(/th/g, 't').replace(/ph/g, 'f')
    // One letter for jim and qaf: "Giza" and "Jizah", "Zagazig" and "Zaqaziq", "Qena" and "Kena".
    .replace(/[gjq]/g, 'k').replace(/G/g, 'g').replace(/z/g, 's').replace(/v/g, 'f');
  const first = s[0];
  s = s.slice(1).replace(/[aeiouyw]/g, '').replace(/h$/, '');
  s = (/[aeiouyw]/.test(first) ? 'a' : first) + s;
  return s.replace(/(.)\1+/g, '$1');
}

/** The skeletons of a cut name that are long enough to look up. A name of short words only ("Mit Abu El Kom") has one: that of its words as one. */
function longSkeletons(c) {
  const out = c.kept.map(skeleton).filter((s) => s.length >= 3);
  // The number of an object has no other way to be written.
  if (out.length || c.kept.length < 2 || /[^a-z]/.test(c.k)) return out;
  return [skeleton(c.k)].filter((s) => s.length >= 3);
}

/** The skeleton keys of a name: one for each word with a skeleton of three letters or more, or one for the whole name. */
export function skeletonsOf(name) {
  return [...new Set(longSkeletons(cut(name)))];
}

/**
 * The file that holds a key. Files are named by the first letters of the key. A file that grew too large is
 * split by one more letter; `split` names the prefixes that are split. A key that ends at a split prefix is in
 * the file of that prefix, with the best-known names of the files below it.
 */
export function shardOf(key, split, start = 2) {
  const cp = [...key];
  let n = Math.min(start, cp.length);
  while (n < cp.length && split.has(cp.slice(0, n).join(''))) n++;
  return cp.slice(0, n).join('');
}

/** The file name of a prefix: Latin letters and digits as they are, any other letter as "u" and its code point. */
export function fileOf(prefix) {
  let out = '';
  for (const ch of prefix) out += /[a-z0-9]/.test(ch) ? ch : `u${ch.codePointAt(0).toString(16)}`;
  return out;
}

/**
 * How well a name answers a query; both are results of `cut`. 0: not at all. Each word of the query must begin a
 * word of the name.
 * 100: the same name. 95: the same number without the letters before it ("12" for "X12"). 94: the same number without the letters
 * of its parts ("E77" for "E77A"). 90: every word of the query is a whole word of the name, in the same order ("ibn tulun"
 * in "Ahmad ibn Tulun"). 80: the name begins with the query. 70: whole words in another order. 60: the words
 * begin words of the name, in the same order. 50: in another order.
 */
export function score(name, query) {
  if (!query.kept.length) return 0;
  if (name.sq === query.sq || name.k === query.k) return 100;
  if (name.tail && name.tail === query.sq) return 95;
  if (name.stems.includes(query.sq)) return 94;
  // A name with fewer letters than the query cannot hold all its words.
  if (name.k.length < query.k.length) return name.sq.startsWith(query.sq) ? 80 : 0;
  const inOrder = (same) => {
    let at = 0;
    let ordered = true;
    for (const q of query.kept) {
      const i = name.kept.findIndex((w, j) => j >= at && same(w, q));
      if (i >= 0) { at = i + 1; continue; }
      ordered = false;
      if (!name.kept.some((w) => same(w, q))) return 0;
    }
    return ordered ? 2 : 1;
  };
  const whole = inOrder((w, q) => w === q);
  if (whole === 2) return 90;
  if (name.sq.startsWith(query.sq) || name.k.startsWith(query.k)) return 80;
  if (whole === 1) return 70;
  const begins = inOrder((w, q) => w.startsWith(q));
  return begins === 2 ? 60 : begins === 1 ? 50 : 0;
}

/**
 * The same for skeletons: every word of the query has the skeleton of a word of the name. 30, 20 or 0.
 * A short word ("Meet", "Kom") says little, so one word of three letters or more must carry the query: "Meet Ghamr" is
 * another way to write "Mit Ghamr", and "Meet" alone is not looked up. Two names of short words only are compared as one word:
 * 30 with as many words, 20 with more or fewer.
 */
export function scoreLoose(name, query) {
  const have = name.kept.map(skeleton).filter(Boolean);
  const want = query.kept.map(skeleton);
  if (!want.length || want.includes('')) return 0;
  if (want.every((s) => s.length < 3)) return longSkeletons(query)[0] !== undefined && skeleton(name.k) === skeleton(query.k) ? (name.kept.length === query.kept.length ? 30 : 20) : 0;
  return want.every((s) => have.includes(s)) ? 30 : 0;
}

const cuts = new Map();
const cutOf = (name) => {
  let c = cuts.get(name);
  if (!c) { c = cut(name); cuts.set(name, c); }
  return c;
};

const nameAt = (file, n) => (typeof n === 'number' ? file.r[n][1] : n[1]);
const preps = new WeakMap();

/** The words of the names of a file, in order, each with the place of its name: made once for each file. */
function prep(file, wordsOf) {
  let p = preps.get(file);
  if (!p) {
    p = [];
    file.n.forEach((n, at) => { for (const w of wordsOf(cutOf(nameAt(file, n)))) p.push([w, at]); });
    p.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
    preps.set(file, p);
  }
  return p;
}

const strictWords = (c) => new Set(c.tail ? [...c.kept, c.sq, c.tail] : [...c.kept, c.sq]);
const looseWords = (c) => new Set(longSkeletons(c));

/**
 * The names of one index file that answer the query: the best name for each record. Only names with a word
 * that begins with `key` are rated (with `whole`, a word that is `key`). True when the file is cut short.
 */
function collect(file, key, whole, wordsOf, query, rate, into) {
  if (!file) return false;
  const p = prep(file, wordsOf);
  let lo = 0;
  let hi = p.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (p[mid][0] < key) lo = mid + 1; else hi = mid;
  }
  const done = new Set();
  for (let i = lo; i < p.length && (whole ? p[i][0] === key : p[i][0].startsWith(key)); i++) {
    const n = file.n[p[i][1]];
    if (done.has(n)) continue;
    done.add(n);
    const rec = file.r[typeof n === 'number' ? n : n[0]];
    const name = nameAt(file, n);
    const s = rate(cutOf(name), query);
    if (!s) continue;
    // Of two names of one record that answer equally well, the label is shown.
    const own = name === rec[1] ? 1 : 0;
    const have = into.get(rec[0]);
    if (!have || s > have.points || (s === have.points && own > have.own)) {
      into.set(rec[0], { url: rec[0], label: rec[1], hint: rec[2], imp: rec[3], name, points: s, own });
    }
  }
  return Boolean(file.more);
}

// A person, an event or a monument of the first rank is chosen by hand (schema/first-rank.json). When its name holds every word of the
// query as a whole word, it comes before a record that has exactly this name: who types "nasser" looks for the president before the four
// villages of that name (decision D275). A record of the first rank with exactly this name stays before both: "aswan" is the town, not
// the dam. The rank of all other records only decides between equal answers.
const CHOSEN = /^\/(?:person|event|monument)\//;
const weight = (h) => h.points + (h.imp === 1 && (h.points === 100 || (h.points >= 90 && CHOSEN.test(h.url))) ? 25 : 0);

// The better answer first; of equal answers the better-known record, then the label before another name.
const order = (a, b) => weight(b) - weight(a) || a.imp - b.imp || b.own - a.own || a.label.length - b.label.length
  || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0) || (a.url < b.url ? -1 : 1);

/** The address of the index file of a key. */
export const idxUrl = (key, split) => `/search/idx/${fileOf(shardOf(key, split, 2))}.json`;
export const skUrl = (key, split) => `/search/sk/${fileOf(shardOf(key, split, 3))}.json`;

/** Fewer results than this, and the query is also looked up by its skeleton. */
export const LOOSE_BELOW = 8;

// Words that stand before a name and are often no part of it: the titles of a person, and the kind of a building or a place.
// "الملك فاروق" is Farouk, and his record has no name with "الملك".
const plainSet = (text) => new Set(norm(text).split(' '));
const TITLES = plainSet(`king queen pharaoh sultan sultana caliph khedive emir amir prince princess emperor empress president general pope patriarch
 bishop father saint st abba anba mar imam sheikh shaikh shaykh sayyid sayyida sayyidna sayyidina sidi sitt prophet vizier lord lady sir dr doctor professor mr mrs miss
 ملك ملكة فرعون سلطان سلطانة خليفة خديوي خديو أمير أميرة إمبراطور رئيس لواء مشير بابا أنبا بطريرك مار قديس قديسة نبي سيدنا سيدتنا ستنا سيد سيدة سيدي إمام شيخ
 وزير زعيم دكتور دكتورة أستاذ كاتب شاعر فنان فنانة مطرب مطربة`);
const KINDS = plainSet(`mosque church monastery cathedral synagogue shrine temple tomb pyramid citadel fortress palace museum city town village
 جامع مسجد كنيسة كاتدرائية دير معبد مقبرة ضريح مقام هرم قلعة قصر متحف مدينة قرية`);

/** A query without the title at its start: "الملك فاروق" gives "فاروق". Empty when it begins with no title or is one. */
export function untitled(q) {
  const m = /^\s*(?:(?:the|al|el)\s+)?(\S+)\s+(?:of\s+)?(\S.*?)\s*$/iu.exec(String(q));
  const word = m ? cut(m[1]).k : '';
  return (TITLES.has(word) || KINDS.has(word)) && long(cut(m[2]).sq) ? m[2] : '';
}
/** The same for the title of a person only. */
const unnamed = (q) => (KINDS.has(cut(/^\s*(?:(?:the|al|el)\s+)?(\S*)/iu.exec(String(q))[1]).k) ? '' : untitled(q));

const AROUND = plainSet('governorate province in at near محافظة بمحافظة في');

/**
 * A query with the name of a governorate at its end: "Tala, Monufia" gives the governorate and "tala". Many villages have one
 * name, and people say which one they mean in this way. `provinces` is the list of the index: the label of each, then its keys.
 */
export function inProvince(q, provinces) {
  const all = norm(q).split(' ').filter((w) => w && !AROUND.has(w));
  for (let n = Math.min(3, all.length - 1); n > 0; n--) {
    const { k } = cut(all.slice(-n).join(' '));
    const sk = skeleton(k);
    const rest = all.slice(0, -n).join(' ');
    const at = provinces?.find(([, ...keys]) => keys.includes(k) || (sk.length >= 3 && keys.some((x) => skeleton(x) === sk)));
    if (at && long(cut(rest).sq)) return { rest, label: at[0] };
  }
  return null;
}

/**
 * Looks a query up. `index` is /search/index.json; `load(url)` gives the JSON of an index file, or null.
 * Returns the records that have a name for the query (`hits`), records with a name that is written in a
 * similar way (`loose`; not looked for with `opts.loose` false), and `more` when a file held only its
 * best-known names. When no record has the name, and it begins with a title ("الملك فاروق"), the rest is looked up,
 * and `as` says what was asked in its place. The same for a name with its governorate ("Tala, Monufia"): `province` is its label.
 */
export async function lookup(q, index, load, opts = {}) {
  const query = cutOf(q);
  if (!long(query.sq)) return { hits: [], loose: [], more: false, short: true };
  const split = new Set(index.split);
  const common = new Set(index.common);
  // Two files at most: the whole name as one word, and the word of the query that fewest names have.
  const ws = query.kept.filter(long).sort((a, b) => Number(common.has(a)) - Number(common.has(b)) || b.length - a.length);
  const keys = [...new Set([query.sq, ...ws.slice(0, 1)])];
  const got = await Promise.all(keys.map((k) => load(idxUrl(k, split))));
  const hits = new Map();
  let more = false;
  keys.forEach((k, i) => { more = collect(got[i], k, false, strictWords, query, score, hits) || more; });
  const rest = opts.titles === false ? '' : hits.size ? unnamed(q) : untitled(q);
  if (rest) {
    const found = await lookup(rest, index, load, opts);
    if (!hits.size && found.hits.length) return { ...found, as: found.as ?? rest };
    // "Queen Hatshepsut" is in the title of nine photographs. The queen herself has the name without the title: she
    // comes first. "Prince Muhammad Ali" is a person of that name, and stays what he is.
    const top = found.hits[0];
    const people = [...hits.keys()].some((url) => url.startsWith('/person/'));
    if (!people && top?.points === 100 && top.imp === 1 && top.url.startsWith('/person/')) {
      const others = [...hits.values()].filter((h) => h.url !== top.url).sort(order);
      return { hits: [top, ...others], loose: [], more };
    }
  }
  // "Kom Ombo Aswan" is in the title of one photograph. The town itself has the name without the governorate: it comes first.
  const placed = [...hits.keys()].some((url) => /^\/(?:place|monument)\//.test(url));
  const at = placed || opts.titles === false ? null : inProvince(q, index.provinces);
  if (at && hits.size) {
    const top = (await lookup(at.rest, index, load, { titles: false, loose: false })).hits.filter((h) => h.points === 100 && h.hint.includes(at.label));
    for (const h of top) hits.delete(h.url);
    if (top.length) return { hits: [...top, ...[...hits.values()].sort(order)], loose: [], more };
  } else if (at) {
    const found = await lookup(at.rest, index, load, opts);
    const here = (list) => list.filter((h) => h.hint.includes(at.label));
    const [there, near] = [here(found.hits), here(found.loose)];
    if (there.length || near.length) return { ...found, hits: there, loose: near, as: found.as ?? at.rest, province: at.label };
  }
  const loose = new Map();
  if (hits.size < LOOSE_BELOW && opts.loose !== false) {
    const skCommon = new Set(index.skCommon);
    const sks = longSkeletons(query).sort((a, b) => Number(skCommon.has(a)) - Number(skCommon.has(b)) || b.length - a.length);
    if (sks.length) {
      collect(await load(skUrl(sks[0], new Set(index.sk))), sks[0], true, looseWords, query, scoreLoose, loose);
      for (const url of hits.keys()) loose.delete(url);
    }
  }
  return { hits: [...hits.values()].sort(order), loose: [...loose.values()].sort(order), more };
}

/** The lists of the world whose numbers the museum's records carry, as a visitor may write them. */
export const ID_LISTS = ['pleiades', 'geonames', 'viaf'];

/**
 * The keys of a query that is an identifier: "Q1523", "pleiades 736963", the web address of an entry, or a bare
 * number of five digits or more, which can belong to each of the lists. Any other query gives nothing.
 */
export function idKeys(query) {
  const q = query.trim().toLowerCase();
  const item = /^(?:https?:\/\/(?:www\.)?wikidata\.org\/(?:wiki|entity)\/)?(q[1-9]\d*)$/.exec(q);
  if (item) return [item[1]];
  const bare = /^\d{5,}$/.test(q);
  if (bare) return ID_LISTS.map((l) => `${l}/${q}`);
  const list = ID_LISTS.find((l) => q.includes(l));
  const number = list && /^(?:https?:\/\/)?[a-z.]*(?:\/places|\/viaf)?[\s:/]*(\d+)(?:\/[a-z0-9-]*)*(?:\.html)?$/.exec(q);
  return number ? [`${list}/${number[1]}`] : [];
}

/** The file of an identifier: one for each pair of last digits. */
/**
 * What the address of the search page asks: `/search/#q=words`. The words stand behind the "#", because a browser sends that
 * part to no server. An older address (`?q=`), and the one that a browser without scripts makes, is read too.
 * @param {{ hash: string, search: string }} address the `location` of the page
 */
export const askedIn = ({ hash, search }) => new URLSearchParams(hash.replace(/^#/, '')).get('q') ?? new URLSearchParams(search).get('q') ?? '';
/** The address that asks the search page for these words. */
export const searchAddress = (q) => (q.trim() ? `/search/#${new URLSearchParams({ q })}` : '/search/');

export const idUrl = (key) => `/search/id/${key.replace(/\D/g, '').padStart(2, '0').slice(-2)}.json`;

// Words of a query that do not name its subject: "the gods of ancient Egypt" asks for "gods".
const SMALL = plainSet('a an the of in on at and or to for from about with s في من عن إلى');
const FILLER = new Set([...SMALL, ...plainSet('is was were are be do did does how what who when where why which tell me show ancient egypt egypts egyptian history museum ما ماذا كيف متى أين لماذا مصر مصري مصرية مصريين مصريون قديم قديمة قدماء تاريخ متحف')]);

/**
 * The key of a query in the list of guides ("Where to begin", site/lib/guides.ts): its plain words without the
 * words that do not name a subject, and an Arabic word without its article. A query of such words only ("history of Egypt") keeps them.
 */
export function guideKey(query) {
  const all = norm(query).split(' ').filter(Boolean).map((w) => w.replace(AR_ARTICLE, ''));
  const kept = all.filter((w) => !FILLER.has(w));
  return (kept.length ? kept : all.filter((w) => !SMALL.has(w))).join(' ');
}

/** What the file of the guides (/search/guides.json) says to a query: its guide, the pages in the order for this word, and the records of a famous name. */
function guided(q, file) {
  const own = (o, key) => (o && Object.hasOwn(o, key) ? o[key] : undefined);
  const at = own(file?.k, guideKey(q));
  const [n, lead] = Array.isArray(at) ? at : [at, 0];
  const g = n === undefined ? undefined : file.g[n];
  return { guide: g ? [g[0], lead ? [g[1][lead], ...g[1].filter((_, i) => i !== lead)] : g[1]] : null, first: own(file?.f, norm(q)) ?? [] };
}

/**
 * The whole answer of the names index to a query: the results of `lookup`, with the records of a famous name before them
 * (schema/search-first.json), and the guide. A query with a title that says nothing to the guides is asked without it.
 */
export async function answer(q, index, load, file) {
  const names = await lookup(q, index, load);
  const own = guided(q, file);
  const rest = names.as ?? untitled(q);
  const more = rest ? guided(rest, file) : own;
  const first = own.first.length ? own.first : names.as && !names.province ? more.first : [];
  const have = new Set(first.map((f) => f[0]));
  const hits = [...first.map(([url, label, hint]) => ({ url, label, name: label, hint })), ...names.hits.filter((h) => !have.has(h.url))];
  return { ...names, hits, loose: first.length ? [] : names.loose, guide: own.guide ?? more.guide, ...(own.first.length ? { as: undefined } : {}) };
}
