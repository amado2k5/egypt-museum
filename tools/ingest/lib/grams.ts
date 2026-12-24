// Word groups of the Qur'an as a filter, for the check `quran`. The museum shows no text of the Qur'an: not in
// Arabic and not in translation. To test that, the check must know the text, and the museum must not hold it.
// So the repository holds a Bloom filter: for each group of words of the frozen text, a few bits. The filter
// answers "these words stand in this order in the Qur'an" with a small rate of false answers, and no text can
// be read out of it. tools/ingest/quran-grams.ts makes the file; tools/check/quran.ts reads it.

/** How many words make a group: three in Arabic, six in the English translation of the frozen records. */
export const GROUP = { ar: 3, en: 6 } as const;
/**
 * A report needs this many groups in a row. In prose, which the museum writes: two, so four Arabic words or
 * seven English words. In a name or a description of a record, which comes from a source: four Arabic groups,
 * so six words, because a name of a subject can be a short formula that the Qur'an holds too (the words of the
 * profession of faith are an Arabic name of the topic "monotheism in Islam").
 */
export const IN_A_ROW = { prose: 2, record: { ar: 4, en: 2 } } as const;
const BITS_PER_ITEM = 16;
const HASHES = 6;

/** Arabic words for the comparison: no vowel marks, no pause signs, one form of alif and of ya. */
export function arabicWords(text: string): string[] {
  return text.normalize('NFC')
    .replace(/[\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u0610-\u061a]/g, '')
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627').replace(/\u0649/g, '\u064a')
    .split(/[^\u0621-\u064a]+/).filter(Boolean);
}
/** English words for the comparison: small letters only. */
export function englishWords(text: string): string[] {
  return text.toLowerCase().replace(/[\u2019']/g, '').split(/[^a-z]+/).filter(Boolean);
}

function hashes(s: string): [number, number] {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b); b = (b << 13) | (b >>> 19);
  }
  a ^= a >>> 16; a = Math.imul(a, 0x85ebca6b); a ^= a >>> 13;
  b ^= b >>> 15; b = Math.imul(b, 0xc2b2ae35); b ^= b >>> 16;
  return [a >>> 0, (b >>> 0) | 1];
}

export class Filter {
  readonly bits: Uint8Array;
  readonly size: number;
  constructor(items: number, bits?: Uint8Array) {
    this.bits = bits ?? new Uint8Array(Math.ceil((items * BITS_PER_ITEM) / 8));
    this.size = this.bits.length * 8;
  }
  private *places(s: string): Generator<number> {
    const [a, b] = hashes(s);
    for (let i = 0; i < HASHES; i++) yield (a + Math.imul(i, b) >>> 0) % this.size;
  }
  add(s: string): void { for (const p of this.places(s)) this.bits[p >> 3] |= 1 << (p & 7); }
  has(s: string): boolean { for (const p of this.places(s)) if (!(this.bits[p >> 3] & (1 << (p & 7)))) return false; return true; }
}

/** The groups of `n` words of a list of words, each as one string. */
export function groups(words: string[], n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i + n <= words.length; i++) out.push(words.slice(i, i + n).join(' '));
  return out;
}

/**
 * The runs of words of a text that stand in the filter: at least `inARow` groups in a row. Returns the words of
 * each run, for the message of the check.
 */
export function runsIn(words: string[], n: number, filter: Filter, inARow: number = IN_A_ROW.prose): string[] {
  const out: string[] = [];
  let start = -1;
  const hit = groups(words, n).map((g) => filter.has(g));
  for (let i = 0; i <= hit.length; i++) {
    if (i < hit.length && hit[i]) { if (start < 0) start = i; continue; }
    if (start >= 0 && i - start >= inARow) {
      const run = words.slice(start, i - 1 + n);
      // Letters that stand alone (a row of initials, the letters of a number in base 16) are not a sentence.
      if (run.filter((w) => w.length >= 3).length >= Math.ceil(run.length / 2)) out.push(run.join(' '));
    }
    start = -1;
  }
  return out;
}
