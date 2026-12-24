// Names of places: keys to compare an Arabic or a Latin spelling with another one, and the museum's romaniser,
// which gives an English spelling to a place that has only an Arabic name. The romaniser never spells a word by
// rule: it uses only the spelling that GeoNames gives the same Arabic word in other place names.

const MARKS = /[\u064b-\u065f\u0670\u0640\u200c-\u200f\u202a-\u202e\u2066-\u2069]/g;

/** An Arabic name without the words that only tell two places apart: "السالمية (دمياط)", "خلف، الفيوم". */
export function arPlain(name: string): string {
  return name.replace(MARKS, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*[،,].*$/, '').replace(/\s+/g, ' ').trim();
}

function fold(name: string): string {
  return arPlain(name)
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\u0621-\u064a0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** A key that is the same for two spellings of one Arabic name (marks, forms of alif, spaces). */
export function arKey(name: string): string {
  return fold(name).replace(/ /g, '');
}

const UNIT_WORD = /^(?:مدينه|قريه|شياخه|قسم|مركز|بندر|محافظه|حي)\s+/;

/** The key of the name without the word for its kind of unit: "مدينة طنطا" and "طنطا" give the same key. */
export function arCore(name: string): string {
  const f = fold(name);
  const cut = f.replace(UNIT_WORD, '').replace(/^مدينه(?=[\u0621-\u064a]{3})/, '');
  return (cut || f).replace(/ /g, '');
}

const noArticleWord = (w: string) => (w.startsWith('ال') && w.length >= 5 ? w.slice(2) : w);

/**
 * A looser key than `arCore`: without the article of each word. "الشلاتين" and "شلاتين" give the same key.
 * A name that the administrative list writes without spaces keeps the articles inside it, so compare with
 * `arCore` as well.
 */
export function arLoose(name: string): string {
  const f = fold(name);
  const cut = f.replace(UNIT_WORD, '').replace(/^مدينه(?=[\u0621-\u064a]{3})/, '') || f;
  return cut.split(' ').map(noArticleWord).join('');
}

// Words that begin with the letter waw and are not "and" with a name after it.
const NOT_AND = /^و(?:ادي|احه|احات|سط|قف|ابور|رثه)(?:\s|$)/;

/**
 * The names that the name of a unit holds. The administrative list joins names: "مدينة ميت غمر و تشمل دقادوس"
 * (the city of Mit Ghamr, which includes Daqadus), "طناش ونزلة الزمر" (Tannash and Nazlat al-Zumur), "X وحصتها"
 * (X and its share). The whole name comes first, then the name of the first place.
 */
export function unitNameParts(ar: string): string[] {
  const f = fold(ar);
  const out = [f];
  const add = (t: string) => { const x = t.trim(); if (x.length >= 3 && !out.includes(x)) out.push(x); };
  const whole = f.replace(/\s+و\s*(?:تشمل|يشمل)\s.*$/, '').replace(/\s+و\s*حصتها$/, '').replace(/\s+و\s*توابعها$/, '');
  add(whole);
  // "X وY Z": the first of two names, when the second has two words or more.
  const m = /^(.{3,}?)\s+(و\s?\S+\s+\S.*)$/.exec(whole);
  if (m && !NOT_AND.test(m[2]!)) add(m[1]!);
  return out;
}

/** The word for the kind of district at the start of its Arabic name. */
export function districtType(arName: string): 'markaz' | 'qism' | 'new-city' | 'outside' | 'other' {
  const f = fold(arName);
  if (/^مركز/.test(f)) return 'markaz';
  if (/^قسم/.test(f)) return 'qism';
  if (/^مدينه/.test(f)) return 'new-city';
  if (/^خارج/.test(f) || /^صحراء/.test(f)) return 'outside';
  return 'other';
}

const ARTICLE = /^(?:al|el|ad|adh|an|ar|as|ash|at|ath|az)$/;
const bare = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** A key for a Latin spelling: no marks, no article, letters and digits only. */
export function latKey(name: string): string {
  const words = bare(name).replace(/[‘’ʻʿʾ'`]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  while (words.length > 1 && ARTICLE.test(words[0]!)) words.shift();
  return words.join('');
}

/**
 * The consonants of a Latin spelling, to compare two spellings of one Arabic name that differ in their vowels:
 * "Kafr Gharin" and "Kafr Gharein", "Qalhanah" and "Qalhana", "Kafr ash Shaykh" and "Kafr El-Sheikh".
 */
export function latSkeleton(name: string): string {
  const words = bare(name).replace(/[‘’ʻʿʾ'`´]/g, '').split(/[^a-z0-9]+/).filter((w) => w && !ARTICLE.test(w) && !/^(?:il|ed|en|er|es|esh|et|ez)$/.test(w));
  return words.map((w) => {
    let s = w.replace(/^(?:el|al)(?=[a-z]{3})/, '');
    s = s.replace(/kh/g, 'x').replace(/sh|ch/g, 'c').replace(/gh/g, 'g').replace(/dh/g, 'd').replace(/th/g, 't').replace(/ou/g, 'u');
    s = s.replace(/[qk]/g, 'k').replace(/[jg]/g, 'g').replace(/h$/, '').replace(/(?<=.)[aeiouy]/g, '').replace(/^[aeiou]/, '');
    return s.replace(/(.)\1+/g, '$1');
  }).join('');
}

/** The name in the title of an article, without the words that tell two articles apart: "Mansoura, Egypt", "Abu Simbel (village)". */
export function titleName(title: string): string {
  return title.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*,.*$/, '').replace(/_/g, ' ').trim();
}

/** The words of a Latin name, with an article joined to the word after it: "Kafr", "ash Shaykh". */
export function latinWords(name: string): string[] {
  const raw = name.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (ARTICLE.test(bare(raw[i]!)) && i + 1 < raw.length) { out.push(`${raw[i]} ${raw[i + 1]}`); i++; } else out.push(raw[i]!);
  }
  return out;
}

/** The words of an Arabic name, folded for comparison. */
export function arWords(name: string): string[] {
  return fold(name).split(' ').filter(Boolean);
}

/**
 * Learns how GeoNames spells each Arabic word in Latin letters, and spells a new name with those words only.
 * A name with a word that was seen less than twice is not spelled: the museum does not guess vowels.
 */
export class Romaniser {
  private seen = new Map<string, Map<string, number>>();
  private bestOf = new Map<string, string | null>();

  learn(ar: string, latin: string): void {
    const a = arWords(ar);
    const l = latinWords(latin);
    if (!a.length || a.length !== l.length) return;
    a.forEach((word, i) => {
      const m = this.seen.get(word) ?? new Map<string, number>();
      m.set(l[i]!, (m.get(l[i]!) ?? 0) + 1);
      this.seen.set(word, m);
    });
    this.bestOf.clear();
  }

  private best(word: string): string | null {
    if (this.bestOf.has(word)) return this.bestOf.get(word)!;
    const m = this.seen.get(word);
    let pick: string | null = null;
    if (m) {
      const total = [...m.values()].reduce((x, y) => x + y, 0);
      const top = [...m.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0]!;
      // The spelling must be seen twice and must be the spelling of most of the cases.
      if (top[1] >= 2 && top[1] * 2 > total) pick = top[0];
    }
    this.bestOf.set(word, pick);
    return pick;
  }

  /** The Latin spelling of an Arabic name, or null when one of its words is not known well enough. */
  romanise(ar: string): string | null {
    const words = arWords(ar);
    if (!words.length || words.length > 6) return null;
    const out: string[] = [];
    for (const w of words) {
      const b = this.best(w);
      if (!b) return null;
      out.push(b);
    }
    const text = out.join(' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  get size(): number { return this.seen.size; }
}

/** True for a name that calls the place a hamlet itself: an ezba or a nag. */
export function namesAHamlet(ar: string | undefined): boolean {
  return ar !== undefined && /^(?:عزبه|نجع)(?:\s|$)/.test(fold(ar));
}

/** The names of the administrative list have slips: a word written twice, a capital inside a word. */
export function tidyOad(name: string): string {
  const words = name.replace(/\s+/g, ' ').trim().split(' ');
  const out: string[] = [];
  for (const w of words) {
    // "KhalidIbn" and "MIt": a capital inside a word, after a small letter or after the first capital.
    const fixed = w.replace(/([a-z])([A-Z])/g, (_m, a: string, b: string) => a + b.toLowerCase())
      .replace(/^([A-Z])([A-Z])(?=[a-z])/, (_m, a: string, b: string) => a + b.toLowerCase());
    if (out.length && out[out.length - 1]!.toLowerCase() === fixed.toLowerCase()) continue;
    out.push(fixed);
  }
  return out.join(' ');
}

const ORDINAL: Record<string, number> = { اول: 1, ثان: 2, ثاني: 2, ثالث: 3, رابع: 4, خامس: 5, سادس: 6 };
/** The name that a district bears, without the word for its kind and without its number: "قسم أول أسيوط" is Asyut, 1. */
export function districtBase(ar: string): { core: string; n?: number } {
  const words = arWords(ar);
  if (['مركز', 'قسم', 'بندر'].includes(words[0] ?? '')) words.shift();
  let n: number | undefined;
  // The list writes some names without spaces: "ثانمدينةنصر" is the second district of Madinat Nasr.
  const glued = /^(اول|ثاني|ثان|ثالث|رابع)(?=مدين)/.exec(words[0] ?? '');
  if (glued) { n = ORDINAL[glued[1]!]; words[0] = words[0]!.slice(glued[1]!.length); }
  const rest = words.filter((w) => { if (ORDINAL[w]) { n = ORDINAL[w]; return false; } return true; });
  return { core: arCore(rest.join(' ')), n };
}

const PARTICLE = /^(?:el|al|ad|adh|ar|as|ash|at|ath|az|an|ed|en|er|es|esh|et|ez|il|wa|w|we|wi|wal|wel|bil|and|of|the)$/i;
const UNIT_EN = /^(?:markaz|qism|kism|kesm|bandar|shiakhet|shiakha|shiyakhat|madinet|madinat|qaryet|qaryat|awal|thani|thany|than|thaleth|thalith|first|second|third|\d+)$/i;
const UNIT_AR = /^(?:مدينه|قريه|شياخه|قسم|مركز|بندر|محافظه|اول|ثان|ثاني|ثالث|رابع|خامس|سادس)$/;

/** The words of an English name without articles, "and", and the words for a kind of unit or its number. */
export function countedWords(en: string): string[] {
  return en.split(/[\s-]+/).map((w) => w.replace(/[^A-Za-z0-9]/g, '')).filter((w) => w && !PARTICLE.test(w) && !UNIT_EN.test(w));
}
export function countWords(en: string): number {
  return countedWords(en).length;
}

// The Latin letters that can begin the spelling of a word that begins with an Arabic letter.
const INITIAL: Record<string, string> = {
  ا: 'aeiou', ع: 'aeiou', ء: 'aeiou', ب: 'bp', ت: 't', ث: 'ts', ج: 'gj', ح: 'h', خ: 'k', د: 'd', ذ: 'dz', ر: 'r', ز: 'z', س: 'sc',
  ش: 'sc', ص: 's', ض: 'd', ط: 't', ظ: 'zd', غ: 'g', ف: 'fv', ق: 'qkga', ك: 'kc', ل: 'l', م: 'm', ن: 'n', ه: 'h', و: 'wou', ي: 'yie',
};
const noArticle = (w: string) => (w.startsWith('ال') && w.length >= 4 ? w.slice(2) : w);

/** True when an Arabic word (folded) and an English word can begin the same name: "الشيخ" and "Sheikh". */
function sameStart(ar: string, en: string): boolean {
  const e = en.charAt(0).toLowerCase();
  const fits = (w: string) => (INITIAL[noArticle(w).charAt(0)] ?? '').includes(e);
  // "و" before a word is "and": the English name writes it as a word of its own.
  return fits(ar) || (ar.startsWith('و') && ar.length >= 4 && fits(ar.slice(1)));
}

/**
 * Puts back the spaces that a source left out of an Arabic name ("كفرأبوسعد" for "كفر أبو سعد"). It learns the
 * words of names that have their spaces. It changes a name only when the result is certain: the name has as
 * many words as the English name, each word begins as the English word at the same place begins, the words are
 * words of other place names (one word may be new), and there is one way only to cut the name. It never
 * changes a letter.
 */
export class Spacer {
  private seen = new Map<string, number>();

  learn(name: string): void {
    for (const w of arWords(name)) { const k = noArticle(w); this.seen.set(k, (this.seen.get(k) ?? 0) + 1); }
  }

  /** How often a piece was seen as a word, with or without the article, and with or without "و" (and) before it. */
  private known(piece: string): number {
    if (piece.length < 2 || piece === 'ال') return 0;
    const direct = this.seen.get(noArticle(piece)) ?? 0;
    // A word of two letters is a word only when many names have it ("أم"); "هو" is more often the end of a word.
    if (direct >= (piece.length === 2 ? 10 : 2)) return direct;
    if (piece.length >= 4 && piece.startsWith('و')) { const n = this.seen.get(noArticle(piece.slice(1))) ?? 0; if (n >= 2) return n; }
    return 0;
  }

  /** Cuts a word without spaces into words that begin as the English words begin, or returns null. */
  private cut(joined: string, en: string[]): string[] | null {
    const count = en.length;
    const f = fold(joined);
    const n = f.length;
    if (count < 2 || f.length !== joined.length || /[^\u0621-\u064a]/.test(f) || n < 2 * count) return null;
    // best[k][i]: the least number of new words that cuts the first i letters into k words, and in how many ways.
    type Cell = { cost: number; ways: number; from: number };
    const best: (Cell | undefined)[][] = Array.from({ length: count + 1 }, () => new Array<Cell | undefined>(n + 1).fill(undefined));
    best[0]![0] = { cost: 0, ways: 1, from: -1 };
    for (let k = 1; k <= count; k++) {
      for (let i = 2 * k; i <= n; i++) {
        let cell: Cell | undefined;
        for (let j = 2 * (k - 1); j <= i - 2; j++) {
          const before = best[k - 1]![j];
          if (!before) continue;
          const piece = f.slice(j, i);
          if (!sameStart(piece, en[k - 1]!)) continue;
          const isKnown = this.known(piece) > 0;
          // A new word has four letters or more and does not end with the article of the next word.
          if (!isKnown && (piece.length < 4 || (piece.endsWith('ال') && i < n))) continue;
          const cost = before.cost + (isKnown ? 0 : 1);
          if (cost > 1) continue;
          if (!cell || cost < cell.cost) cell = { cost, ways: before.ways, from: j };
          else if (cost === cell.cost) cell.ways += before.ways;
        }
        best[k]![i] = cell;
      }
    }
    const end = best[count]![n];
    if (!end || end.ways !== 1) return null;
    const parts: string[] = [];
    let i = n;
    for (let k = count; k >= 1; k--) { const j = best[k]![i]!.from; parts.unshift(joined.slice(j, i)); i = j; }
    // With a new word in the name, the other words must be common ones.
    if (end.cost === 1 && parts.some((p) => { const c = this.known(fold(p)); return c > 0 && c < 3; })) return null;
    return parts;
  }

  /**
   * The name with its spaces, or null when it has them already or the result is not certain. `en` is the English
   * name of the same source.
   */
  space(name: string, en: string): string | null {
    const words = countedWords(en);
    const tokens = arPlain(name).split(' ').filter(Boolean);
    const counted = tokens.map((t, at) => ({ t, at })).filter((x) => !UNIT_AR.test(fold(x.t)));
    const need = words.length - (counted.length - 1);
    if (need < 2) return null;
    // One word of the name holds the missing spaces: the English words at its place tell how to cut it.
    let found: { at: number; parts: string[] } | undefined;
    counted.forEach((x, i) => {
      if (x.t.length < 5) return;
      const parts = this.cut(x.t, words.slice(i, i + need));
      if (!parts) return;
      found = found ? { at: -1, parts: [] } : { at: x.at, parts };
    });
    if (!found || found.at < 0) return null;
    tokens[found.at] = found.parts.join(' ');
    return tokens.join(' ');
  }
}

// ---------------------------------------------------------------------------------------------------------
// Countries that a source names for a place
// ---------------------------------------------------------------------------------------------------------

/** "A", "A and B", "A, B and C". */
export function listAnd(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

// Wikidata types of the value of a "country" statement: sovereign state, country, disputed territory; and the
// type that marks a state of the past (historical country). The labels were read from the stored copy.
const COUNTRY_TYPES = ['Q3624078', 'Q6256', 'Q15239622'];
const TERRITORY_TYPE = 'Q15239622';
const PAST_COUNTRY_TYPE = 'Q3024240';

/**
 * True when the types of an entity say that it is a country or a territory of today. "Khedivate of Egypt" and
 * "United Arab Republic" are countries of the past: Wikidata types them as historical countries.
 */
export function countryOfToday(types: string[]): boolean {
  return types.some((t) => COUNTRY_TYPES.includes(t)) && !types.includes(PAST_COUNTRY_TYPE);
}

/** True when the types say "disputed territory" and not "country": Bir Tawil. */
export function isTerritory(types: string[]): boolean {
  return types.includes(TERRITORY_TYPE) && !types.includes('Q3624078') && !types.includes('Q6256');
}

/**
 * The sentence for a place that a source gives two or more countries. It says what the source says, in the order
 * of the source, and no more (decision D53: no verdict).
 */
export function countriesNote(source: string, labels: string[], withTerritory: boolean): string {
  return `${source} names these ${withTerritory ? 'countries and territories' : 'countries'} for this place: ${listAnd(labels)}.`;
}

/** True for a description that says only that the place is in one country: "Mountain in Egypt", "village in Israel". */
export function saysOneCountryOnly(desc: string, countries: string[]): boolean {
  const d = desc.trim().replace(/\.$/, '').toLowerCase();
  return countries.some((c) => d.endsWith(` in ${c.toLowerCase()}`) || d.endsWith(` of ${c.toLowerCase()}`));
}
