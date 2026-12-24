// Names of places: keys to compare an Arabic or a Latin spelling with another one, and the museum's romaniser,
// which gives an English spelling to a place that has only an Arabic name. The romaniser never spells a word by
// rule: it uses only the spelling that GeoNames gives the same Arabic word in other place names.

const MARKS = /[\u064b-\u065f\u0670\u0640\u200c-\u200f\u202a-\u202e\u2066-\u2069]/g;

/** An Arabic name without the words that only tell two places apart: "السالمية (دمياط)", "خلف، الفيوم". */
export function arPlain(name: string): string {
  return name.replace(MARKS, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*[،,].*$/, '').replace(/\s+/g, ' ').trim();
}

/** Arabic-Indic and Persian digits as Western digits: "٣" and "3" are one number. */
export function westernDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 0xf));
}

// A number is a part of a name: "عزبة الإسماعيلية ٣" is not "عزبة الإسماعيلية ٤", and neither is "عزبة الإسماعيلية".
function fold(name: string): string {
  return westernDigits(arPlain(name))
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

/**
 * True when a name of one list is a spelling of a name of the other, by the loose comparison of this file: the
 * same letters without marks, forms of alif, spaces, the word for the unit and the article of each word. Two
 * names that differ in a letter do not agree ("عمر" and "عمرو", "حسن" and "حسين"), and a numbered name does not
 * agree with another number or with no number.
 */
export function arAgree(a: string[], b: string[]): boolean {
  const keys = new Set(a.flatMap((n) => [arCore(n), arLoose(n)]).filter((k) => k.length >= 2));
  return b.some((n) => keys.has(arCore(n)) || keys.has(arLoose(n)));
}

/** A name that is a number, a code of a letter and a number, or the word "Unknown": "1", "73", "B1", "C2". */
export function isCodeName(name: string): boolean {
  return /^(?:[A-Za-z]?\d+[A-Za-z]?|unknown)$/i.test(name.trim());
}

/**
 * Are the names of two records alike, for the link between two places beside each other (decision D127)? When
 * one of them has no Arabic name, the labels have the same consonants: two or more, or one with the letter y
 * after it ("El-Aziziya", "Al ‘Azīzīyah"). This joins nothing: it only says that the visitor of one page should
 * know of the other, so it is wider than every rule that joins.
 */
export function likeLabels(labelA: string, arA: string[], labelB: string, arB: string[]): boolean {
  const a = latSkeleton(labelA);
  if (arA.length && arB.length) {
    // Both have an Arabic name: the names agree; or the labels are one spelling ("Mokattam", "Al Mokattam"); or
    // the labels have the same consonants and one or two Arabic letters differ ("Al-Nasseriya" النصرية,
    // "An Nāşirīyah" الناصرية). The consonants alone would call "Izbat Imām" and "Izbat al Mā’ah" alike, and
    // the letters alone "الكلح شرق" (east) and "الكلح غرب" (west).
    if (arAgree(arA, arB)) return true;
    const p = latPlain(labelA);
    if (p.length >= 4 && p === latPlain(labelB)) return true;
    return a.length >= 2 && a === latSkeleton(labelB) && arA.some((x) => arB.some((y) => arDistance(x, y) <= 2));
  }
  if (!a || a !== latSkeleton(labelB)) return false;
  if (a.length >= 2) return true;
  const fa = latFrame(labelA);
  return fa.length >= 2 && fa === latFrame(labelB);
}

/**
 * May two entries be one place by the consonants of their Latin spellings? Only when one of them has no Arabic
 * name. The consonants of "Hasan" and "Husayn", of "ʿUmar" and "ʿAmr" are the same: when both entries have an
 * Arabic name, the Arabic names decide (decision D120).
 */
export function latinMayDecide(arA: string[], arB: string[]): boolean {
  return arA.length === 0 || arB.length === 0;
}

// The consonants that a Latin spelling can write for an Arabic letter, for `arSpellsLatin`. The letters that a
// spelling can leave out are not here: alif, hamza, waw, ya, ʿayn, ha and ḥa.
const AR_CONSONANT: Record<string, string[]> = {
  ب: ['b'], پ: ['b'], ت: ['t'], ط: ['t'], ث: ['t', 's'], ج: ['g'], غ: ['g'], گ: ['g'], خ: ['x'], د: ['d'], ض: ['d'], ذ: ['d', 'z'],
  ر: ['r'], ز: ['z'], ظ: ['z', 'd'], س: ['s'], ص: ['s'], ش: ['c'], چ: ['c'], ف: ['f'], ڤ: ['f'], ق: ['k'], ك: ['k'], ک: ['k'],
  ل: ['l'], م: ['m'], ن: ['n'],
};
const LAT_MARK = '\u0300-\u036f';
const AYN = /^[‘’ʻʿʾ'`´]/;
/** The consonants of a Latin spelling as `arSpellsLatin` compares them. "ş" and "ḩ" are letters, not halves of "sh". */
const latConsonants = (name: string): string =>
  name.normalize('NFKD').toLowerCase().replace(/(?<=[a-z])[.·](?=[a-z])/g, '').split(/[^a-z‘’ʻʿʾ'`´\u0300-\u036f]+/)
    .filter((w) => w && !ARTICLE.test(w) && !/^(?:il|ed|en|er|es|esh|et|ez)$/.test(w))
    .map((w) => w.replace(AYN, '')
      .replace(new RegExp(`([sc])(?![${LAT_MARK}])h(?![${LAT_MARK}])`, 'g'), 'c').replace(new RegExp(`k(?![${LAT_MARK}])h(?![${LAT_MARK}])`, 'g'), 'x')
      .replace(new RegExp(`p(?![${LAT_MARK}])h(?![${LAT_MARK}])`, 'g'), 'f')
      .replace(new RegExp(`[${LAT_MARK}‘’ʻʿʾ'\`´]`, 'g'), '').replace(/[pv]/g, (c) => (c === 'p' ? 'b' : 'f')).replace(/[qk]/g, 'k').replace(/j/g, 'g')
      .replace(/[aeiouywh]/g, '')).join('').replace(/(.)\1+/g, '$1');

/**
 * Is this Arabic name a spelling of this Latin name? The consonants are compared, in order: "كفر دنوهيا" spells
 * "Kafr Dunūhyā", and "طفر دنوهيا" (a slip of the keyboard in a gazetteer) does not; "دنازة" does not spell
 * "Ar Rawḑah" (it is another name of the village). The comparison is loose where a spelling can differ (the
 * vowels, waw and ya, ʿayn, h, a doubled letter, the ending of a feminine word, the article), so it says "no"
 * only when a consonant is another one, is missing, or stands in another place. A name with a number is not
 * judged: true.
 */
export function arSpellsLatin(ar: string, lat: string): boolean {
  if (/\d/.test(westernDigits(ar)) || /\d/.test(lat)) return true;
  const want = latConsonants(lat);
  let forms = [''];
  const words = arPlain(ar).replace(/\u0640/g, '').replace(/(^|\s)(عبد)(?=ال)/g, '$1$2 ').split(/[^\u0621-\u064a\u067e-\u06af]+/).filter(Boolean);
  for (const word of words) {
    // The article: "العال" is "al ʿĀl" or "al-ʿĀl"; "الياس" is "Ilyās". Both readings are tried.
    const stems = word.startsWith('ال') && word.length >= 4 ? [word.slice(2), word] : [word];
    const next: string[] = [];
    for (const stem of stems) {
      let part = [''];
      [...stem].forEach((ch, i) => {
        // The ending of a feminine word is "-ah" at the end and "-at" before another word: with and without the t.
        const options = i === stem.length - 1 && (ch === 'ة' || ch === 'ه') ? ['', 't'] : AR_CONSONANT[ch] ?? [''];
        part = part.flatMap((p) => options.map((o) => p + o)).slice(0, 16);
      });
      for (const f of forms) for (const p of part) next.push(f + p);
    }
    forms = [...new Set(next)].slice(0, 256);
  }
  return forms.some((f) => f.replace(/(.)\1+/g, '$1') === want);
}

/**
 * Is one Arabic name a slip of the keyboard for the other? True when they are not the same name and one or two
 * letters differ (one put for another, one missing, two in the wrong order): "طفر دنوهيا" for "كفر دنوهيا". The
 * caller asks this only for a name that does not spell the Latin name beside it (`arSpellsLatin`): "حسن" and
 * "حسين" are one letter apart too, and they are two names.
 */
export function arSlip(a: string, b: string): boolean {
  const x = fold(a).replace(/ /g, '');
  const y = fold(b).replace(/ /g, '');
  if (x === y || Math.abs([...x].length - [...y].length) > 2 || Math.min([...x].length, [...y].length) < 4) return false;
  return arDistance(a, b) <= 2;
}

/**
 * How many letters two Arabic names differ in, after `fold` and without spaces: the distance of Damerau and
 * Levenshtein, where a change, a gap, or two letters that changed places count one.
 */
export function arDistance(a: string, b: string): number {
  const x = [...fold(a).replace(/ /g, '')];
  const y = [...fold(b).replace(/ /g, '')];
  const d: number[][] = Array.from({ length: x.length + 1 }, (_, i) => [i, ...new Array<number>(y.length).fill(0)]);
  for (let j = 0; j <= y.length; j++) d[0]![j] = j;
  for (let i = 1; i <= x.length; i++) {
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[x.length]![y.length]!;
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
  // "مدينة جمصة - مصيف جمصة" (the city of Gamasa - the resort of Gamasa): the name before the dash.
  const dash = arPlain(ar).split(/\s+[-–—]\s+/);
  if (dash.length > 1) add(fold(dash[0]!));
  // "X وتشمل Y" (X, and it includes Y) is a note of the list; the list also writes it with no spaces
  // ("الزعفرانةوتشملالأديرة": Zafarana, and it includes the monasteries).
  const whole = f.replace(/\s+و\s*(?:تشمل|يشمل)\s.*$/, '').replace(/(?<=.{3})وتشمل.*$/, '').replace(/\s+و\s*حصتها$/, '').replace(/\s+و\s*توابعها$/, '');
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
 * A Latin spelling with its vowels, without the things that two romanisations of one Arabic spelling differ in:
 * marks, the article, a doubled letter, and the h that some write for the feminine ending ("Tasa" and "Tāsā",
 * "El-Attara" and "Al ‘Aţţārah", "Sila" and "Sīlah"). The vowels are compared: "Hasan" is not "Husayn".
 */
export function latPlain(name: string): string {
  return latKey(name).replace(/(?<=[aeiou])h$/, '').replace(/(sh|kh|gh|th|dh)\1/g, '$1').replace(/(.)\1+/g, '$1');
}

/**
 * The consonants of a Latin spelling, to compare two spellings of one Arabic name that differ in their vowels:
 * "Kafr Gharin" and "Kafr Gharein", "Qalhanah" and "Qalhana", "Kafr ash Shaykh" and "Kafr El-Sheikh".
 */
export function latSkeleton(name: string): string {
  return consonantsOf(name, false);
}

/**
 * The consonants with the letter y kept. For a short name only, where y is one of its three consonants and the
 * skeleton has two letters left: "Galya" and "Jāliyah" (g-l-y), "Al-Nihaya" and "An Nihāyah" (n-h-y). Longer
 * names are compared by `latSkeleton`, because y is also written for a vowel ("Shaykh", "Sheikh").
 */
export function latFrame(name: string): string {
  return consonantsOf(name, true);
}

function consonantsOf(name: string, keepY: boolean): string {
  const words = bare(name).replace(/[‘’ʻʿʾ'`´]/g, '').split(/[^a-z0-9]+/).filter((w) => w && !ARTICLE.test(w) && !/^(?:il|ed|en|er|es|esh|et|ez)$/.test(w));
  return words.map((w) => {
    let s = w.replace(/^(?:el|al)(?=[a-z]{3})/, '');
    s = s.replace(/kh/g, 'x').replace(/sh|ch/g, 'c').replace(/gh/g, 'g').replace(/dh/g, 'd').replace(/th/g, 't').replace(/ou/g, 'u');
    s = s.replace(/[qk]/g, 'k').replace(/[jg]/g, 'g').replace(/h$/, '').replace(keepY ? /(?<=.)[aeiou]/g : /(?<=.)[aeiouy]/g, '').replace(/^[aeiou]/, '');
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

/**
 * The name of a unit of the administrative list without the notes that the list writes into the name, in
 * English and in Arabic. The list marks a note with "_", with "?" (where a bracket stood), or with a word:
 * "X_تشمل Y" and "X وتشمل Y" (X, it includes Y), "X_Y سابقا" and "X - Y سابقا" (X, formerly Y), "X وضواحيها"
 * (X and its suburbs), "X - مقر المركز" (X, the seat of the markaz). A "_" that is left stands between two
 * names ("الربع_سوق التلات") or between numbers ("ابيس 7_8_9_10"). Where the English name has lost the mark,
 * the place of the note is found by the spelling of the Arabic words; where that fails, the English stays.
 */
export function listName(en: string, ar: string): { en: string; ar: string } {
  let a = ar.replace(/\s+/g, ' ').trim();
  let e = en.replace(/\s+/g, ' ').trim();
  const words = () => e.split(' ');
  /**
   * The English words that spell the Arabic text `head`, from the start of the name. The list writes many names
   * without spaces ("منشأةعصام"): the head is also read with a space after a feminine ending and before an article.
   */
  const headWords = (head: string): number => {
    const w = words();
    const forms = [...new Set([head, head.replace(/ة(?=\S)/g, 'ة '), head.replace(/(?<=\S{2})ال(?=\S{3})/g, ' ال'), head.replace(/ة(?=\S)/g, 'ة ').replace(/(?<=\S{2})ال(?=\S{3})/g, ' ال')])];
    const spells = (k: number) => forms.some((f) => arSpellsLatin(f, w.slice(0, k).join(' ')));
    for (let k = 1; k < w.length; k++) if (spells(k) && !spells(k + 1)) return k;
    return 0;
  };
  // "?" stands where a bracket stood. With the mark in both names the bracket is a note; else its words stay.
  if (a.includes('?')) {
    if (e.includes('?')) { a = a.replace(/\?.*$/, '').trim(); e = e.replace(/\?.*$/, '').trim(); } else a = a.replace(/\?/g, ' ').replace(/\s+/g, ' ').trim();
  }
  // "it includes …", "… follow it"
  const before = a;
  a = a.replace(/_\s*(?:تشمل|ينبعه|يتبعه).*$/, '').replace(/\s+و\s*تشمل\s.*$/, '').replace(/(?<=[\u0621-\u064a]{3})وتشمل.*$/, '').trim();
  if (a !== before) e = e.replace(/(?:_|\s+wa?\s+|\s+)(?:Tashmal|Ya[nt]ba'?u)\b.*$/i, '').trim();
  // "formerly …"
  const former = /^(.+?)\s*(?:_|\s-\s|-)\s*([^_]*سابقا)$/.exec(a);
  if (former && /Sab[ei]qan$/i.test(e)) {
    const head = former[1]!.trim();
    if (/\s-\s/.test(e)) { e = e.replace(/\s-\s.*$/, '').trim(); a = head; } else { const k = headWords(head); if (k) { e = words().slice(0, k).join(' '); a = head; } }
  }
  // "… and its suburbs", "…, the seat of the markaz"
  if (/\s*وضواحيها$/.test(a)) { a = a.replace(/\s*وضواحيها$/, ''); e = e.replace(/\s+wa\s+Dawahiha$/i, ''); }
  if (/\s-\s*مقر المركز$/.test(a)) { a = a.replace(/\s-\s*مقر المركز$/, ''); e = e.replace(/\s-\s+Maqar El Markaz$/i, ''); }
  // "_" between numbers, and a list of numbers with commas.
  a = a.replace(/(?<=\d)_(?=\d)/g, '-').replace(/(?<=\d),\s*(?=\d)/g, '-');
  e = e.replace(/(?<=\d)_(?=\d)/g, '-');
  // "_" between two names.
  if (a.includes('_')) {
    const head = a.slice(0, a.indexOf('_')).trim();
    if (e.includes('_')) e = e.replace(/\s*_\s*/g, ' - ');
    else if (!/\s-\s/.test(e)) { const k = headWords(head); if (k) e = `${words().slice(0, k).join(' ')} - ${words().slice(k).join(' ')}`; }
    a = a.replace(/\s*_\s*/g, ' - ');
  }
  return { en: e, ar: a };
}

/**
 * True for an Arabic name, or a name in Latin letters, that calls the place a district or a governorate itself:
 * "مركز بيلا", "قسم المنشية", "محافظة الفيوم", "Markaz Dikirnis". On the record of a village, a city or a quarter
 * such a name is the name of another place: the unit that it lies in, or that bears its name.
 */
export function namesAUnit(name: string): boolean {
  return /^(?:مركز|قسم|محافظه)\s/.test(fold(name)) || /^(?:Markaz|Qism|Kism)\s/i.test(name.trim());
}

/**
 * Is the English title a translation of the name of the list? "New Aswan" is "Aswan El Gedida", and "New Thebes"
 * is "Tiba al-Gadida": the title begins with "New" and the name of the list ends with the Arabic word for it.
 * The caller has compared the Arabic names already.
 */
export function translatesNew(title: string, listed: string): boolean {
  return /^New\s+\S/.test(title) && /\S\s+[ae]l[-\s]g[ae]d[ie]da$/i.test(listed.trim());
}

// What Pleiades types a place with, for the abbreviations of the Barrington Atlas at the end of its names. The
// meaning was read from the rows of Pleiades themselves (24 December 2026): "Mons Claudianus" (766348, a mountain)
// has the name "Claudianus M."; "Drepanum (promontory)" (766356, a cape) has "Drepanum Pr."; "Moeris (lake)"
// (736967) has "Moeris L." and is described as "Moeris Lacus"; the one "Inss." (716505) is typed as an island.
const ATLAS_WORD: Record<string, { type: string; word: string }> = {
  M: { type: 'mountain', word: 'Mons' }, Pr: { type: 'cape', word: 'Promontorium' }, L: { type: 'lake', word: 'Lacus' },
  Ins: { type: 'island', word: 'Insula' }, Inss: { type: 'island', word: 'Insulae' }, fl: { type: 'river', word: 'flumen' },
};

/**
 * A title or a name of Pleiades as a reader expects it. Three marks of the source are not a part of a name:
 * - a question mark or an asterisk (a doubt, or a form that no text has): left out; the record says so in a note;
 * - letters in brackets inside a word ("Ch(e)imo", "(P)Teme"): the source has the name with and without them, and
 *   the longer form, which Pleiades lists among the names of the place, is used ("Cheimo", "Pteme"); a reading
 *   whose end is lost ("Ten(...)") is not a name, and is left out when the title has another one;
 * - an abbreviation of the Barrington Atlas at the end ("Syna M."): written out, only where the type that Pleiades
 *   gives the place says the same thing. "Mon." after a comma is "(monastery)", as Pleiades writes the titles of
 *   four places that bear the name "…, Mon." ("Apa Senouthou (monastery)").
 * A bracket that is open at the end is cut.
 */
export function pleiadesText(text: string, types: string[]): string {
  const parts = text.replace(/[?*]/g, '').split('/').map((raw) => {
    let t = raw.trim();
    if (/\(\s*\.{2,}\s*\)|\.{3}/.test(t)) return '';
    t = t.replace(/^\((\p{Lu}[^()\s]*)\)(\p{Lu})/u, (_m, a: string, b: string) => a + b.toLowerCase());
    t = t.replace(/(?<=\p{L})\(([^()\s]+)\)|\(([^()\s]+)\)(?=\p{L})/gu, (_m, a?: string, b?: string) => a ?? b ?? '');
    t = t.replace(/,\s*Mon\.$/, ' (monastery)');
    const m = /^(.*\S)\s+(M|Pr|L|Inss|Ins|fl)\.$/.exec(t);
    const word = m ? ATLAS_WORD[m[2]!] : undefined;
    if (m && word && types.includes(word.type)) t = `${m[1]} ${word.word}`;
    if ((t.match(/\(/g) ?? []).length > (t.match(/\)/g) ?? []).length) t = t.replace(/\s*\([^()]*$/, '');
    return t.replace(/\s+/g, ' ').trim();
  });
  return parts.filter(Boolean).join('/');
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

const ORDINAL_WORD = /^(?:Awwal|Awal|Than|Thani|Thalith|Thaleth|Rabi|Khamis|Sadis|Sabi|Thamin|Tasi|Ashir)\b/i;
const UNIT_WORDS: [RegExp, RegExp][] = [
  [/^مدين[ةه]\s/, /^Mad[iy]n[ae][th]?\s+/i],
  [/^قسم\s/, /^(?:Qism|Kism|Qesm|Kesm)\s+/i],
  [/^ح[يى]\s/, /^Ha[iy]y?\s+/i],
];
/**
 * The English name of a unit of the administrative list without its first word, where that word is the word
 * for the unit ("Madinet El Ayyat" for "مدينة العياط" is "El Ayyat"; "Qism El-Khusus" is "El-Khusus"; "Hayy
 * al-Kawthar" is "al-Kawthar"). The word stays where no name would remain: a section that bears a number
 * ("Qism Awwal", the first section), or fewer than three letters.
 */
export function dropUnitWord(en: string, ar: string): string {
  const plain = arPlain(ar);
  for (const [a, e] of UNIT_WORDS) {
    if (!a.test(plain) || !e.test(en)) continue;
    const rest = en.replace(e, '').trim();
    if (rest.replace(/[^A-Za-z]/g, '').length >= 3 && !ORDINAL_WORD.test(rest)) return rest;
  }
  return en;
}

