// The house style of labels, descriptions and facts that come from a source: a first capital, one way to write the eras, no marks of
// a wiki, and no word that stands for "nothing". The names of a record (`names`) keep the text as the source wrote it, and so do the
// title of a printed book and the credit of a picture.

const ERA_BEFORE = String.raw`(?:\d|\b[Cc]entury|\b[Cc]enturies|\bmillennium|\bmillennia|\bcent\.)`;

/** "332BC-642AD" becomes "332 BCE-642 CE", "AD 300-700" becomes "300-700 CE". A "BC" that is no era stays ("Vancouver, BC"). */
export function eras(text: string): string {
  return text
    // With points: "B.C.E.", "305–283 B.C.", "B.C. 146", "A.D. 300". A point that ends the sentence stays.
    .replace(/\bB\.\s?C\.\s?E\b\.?(?=[\s,;)\]]+[\p{Ll}\d(]|[,;)\]])/gu, 'BCE').replace(/\bB\.\s?C\.\s?E\b/g, 'BCE')
    .replace(new RegExp(String.raw`(?<=${ERA_BEFORE}\s?)B\.\s?C\b\.?(?=[\s,;)\]–-]+[\p{Ll}\d(]|[,;)\]–-])`, 'gui'), 'BC').replace(new RegExp(String.raw`(?<=${ERA_BEFORE}\s?)B\.\s?C\b`, 'gi'), 'BC')
    .replace(/\bB\.\s?C\.\s(\d{1,4})(?!\d)/g, '$1 BCE')
    .replace(/\bA\.\s?D\.\s(?=\d)/g, 'AD ')
    .replace(new RegExp(String.raw`(?<=${ERA_BEFORE})\s?BC(?![A-Za-z])`, 'gi'), ' BCE')
    .replace(/\bBC(?=\s\d)/g, 'BCE')
    .replace(/\bAD\s(\d+(?:st|nd|rd|th)(?:\s?[–-]\s?\d+(?:st|nd|rd|th))?\s(?:century|centuries))/g, '$1 CE')
    .replace(/\bAD\s(\d{1,4}(?:\s?[–/-]\s?\d{1,4})?)(?!\d)/g, '$1 CE')
    .replace(new RegExp(String.raw`(?<=${ERA_BEFORE})\s?AD(?![A-Za-z])`, 'g'), ' CE')
    // A year before the common era that a catalogue wrote as a negative number: "-1539-1292 BCE".
    .replace(/(^|[\s(])-(\d{1,4})\s?[–-]\s?-?(\d{1,4}) BCE/g, '$1$2–$3 BCE');
}

/**
 * A label starts with a capital: "mosque of Mirza" becomes "Mosque of Mirza". The Arabic article keeps its small
 * letter ("al-Azhar"), and so does a name that is written so on purpose ("iPhone"). The name of a person without any
 * capital gets one for each word.
 */
export function capital(cls: string, label: string): string {
  if (!/^\p{Ll}/u.test(label) || cls === 'sign') return label;
  if (/^(?:a[ltnsrzd]|ash|adh|ath|el)-/.test(label) || /^\p{Ll}\p{Lu}/u.test(label)) return label;
  const up = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
  if (cls === 'person' && !/\p{Lu}/u.test(label)) return label.split(' ').map((w) => (/^(?:al|el|de|von|van|bint|ibn|bin)(?:-|$)/.test(w) && w !== label.split(' ')[0] ? w : up(w))).join(' ');
  return up(label.replace(/^ae\b/, 'AE'));
}

/** The mark of a link inside a text of islam.museum, "[[work/slug|The title]]", gives its words. */
export const linkWords = (text: string): string => text.replace(/\[\[[^\]|]*\|([^\]]+)\]\]/g, '$1');

/** A description that starts with a code of its source or with a capital "circa": "= Q12 — a village" becomes "A village". */
/** The number of a World Heritage site that Wikidata writes into a description ("WHS#90") tells the visitor nothing. */
export const opening = (text: string): string => text.replace(/\s*\bWHS#\d+\b\.?/g, '').replace(/^=?\s?Q\d+\s[—–-]\s(\p{L})/u, (_, c: string) => c.toUpperCase()).replace(/^C\.\s?(?=\d{3,4}\b)/, 'c. ');

/**
 * The marks that a source left in a text: "[[Karnak]]" and "{{الحرمين}}" give their words, a mark without its partner goes, "\"" is a
 * quotation mark, two in a row are one (an export that doubled them: ""Blue Crown""), and letters of UTF-8 that were read as Latin-1 are put right ("CimetiÃ¨re" is "Cimetière").
 */
export function rawMarks(text: string): string {
  return linkWords(text)
    .replace(/\[\[|\]\]|\{\{|\}\}|'''/g, '').replace(/\\"/g, '"').replace(/""+/g, '"').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
    .replace(/[ÂÃ][\u0080-\u00bf]/g, (m) => Buffer.from(m, 'latin1').toString('utf8'))
    .replace(/ {2,}/g, ' ').replace(/ ,(?=\p{L})/gu, ', ').replace(/ ([.,;])/g, '$1').trim();
}

/** "Three mosques on the street.. Painting.": two sentences that a program put together. In a title the two points stay: they are the author's. */
export const onePoint = (text: string): string => text.replace(/(?<!\.)\.\.(?=\s|$)/g, '.');

/** "21th Sultan of the Ottoman Empire", "the 22th Dynasty": the ending of the number is put right; "11th", "112th" stay. */
export const ordinals = (text: string): string => text.replace(/(?<!\d)(\d*)([123])th\b/g, (all: string, before: string, last: string) =>
  before.endsWith('1') ? all : `${before}${last}${{ 1: 'st', 2: 'nd', 3: 'rd' }[last]}`);

/** "coptic, 3rd century", "roman period (egyptian)": the names of peoples, lands and faiths have a capital in English. Not in an address of a page. */
export const properNames = (text: string): string => text.replace(/(?<![\p{L}\d./@_-])(?:coptic|egyptian|egypt|cairo|roman|ptolemaic|byzantine|islamic|christian)(?![\p{L}\d./@_](?!\s|$))/gu, (w) => w.charAt(0).toUpperCase() + w.slice(1));

/** The words with which a catalogue or a program says that it has nothing to say. */
const NO_VALUE = /^(?:nan|n\/?a|null|none|undefined|unknown|unidentified|not (?:known|given|recorded)|to be (?:done|identified|confirmed|determined|added)|tb[acd]|\?+|[-–—]+)$/i;
/** A value without its empty parts: "to be done; Antiquities" gives "Antiquities", "nan" gives nothing. */
export const saidValue = (text: string): string => text.split(/\s*;\s*/).filter((part) => !NO_VALUE.test(part.trim())).join('; ');

/** Facts that hold a time in words. The museum writes its eras in one way, also here. */
const TIME_FACTS = new Set(['date', 'reign', 'period', 'dynasty', 'culture', 'maker', 'provenance', 'origin', 'born in']);
type AFact = { k: string; v: unknown };
/** A fact for the page: without raw marks and with the eras of the museum; undefined when the source says nothing. */
export function plainFact(f: AFact): AFact | undefined {
  if (typeof f.v !== 'string' || /^https?:/.test(f.v)) return f;
  // A number of a catalogue stays as the holder writes it.
  if (/number|licence|author|website/.test(f.k)) return f;
  // Empty fields that a catalogue put in a row: "Relief,, Tomb of Neferu"; what stands after four of them is a trial entry ("Inlay, eye,,,,asdfsdf").
  let v = onePoint(saidValue(rawMarks(f.v))).replace(/,{4,}\S*$/, '').replace(/,{2,}/g, ',');
  // The last point of "1400 B.C." belongs to the abbreviation, and goes with it.
  if (TIME_FACTS.has(f.k)) v = /\b(?:B\.\s?C|A\.\s?D)\.$/.test(v) ? eras(v).replace(/\.$/, '') : eras(v);
  return v ? { ...f, v } : undefined;
}

/** Changes the label, the description, the summary and the facts of a record in place. The title of a book stays as it is printed. */
export function houseStyle(rec: Record<string, unknown>): void {
  const cls = String(rec.id).split('/')[0];
  if (typeof rec.label === 'string') rec.label = cls === 'source' ? capital(cls, rec.label) : capital(cls, rawMarks(cls === 'work' ? rec.label : eras(rec.label)));
  if (typeof rec.desc === 'string') rec.desc = cls === 'source' ? rawMarks(rec.desc) : ordinals(onePoint(rawMarks(opening(eras(rec.desc)))));
  if (cls !== 'source' && cls !== 'media' && cls !== 'work' && cls !== 'sign') {
    if (typeof rec.label === 'string') rec.label = ordinals(properNames(rec.label));
    if (typeof rec.desc === 'string') rec.desc = properNames(rec.desc);
  }
  if (Array.isArray(rec.facts) && cls !== 'source') rec.facts = (rec.facts as AFact[]).map(plainFact).filter((f) => f !== undefined);
  const x = rec.x as Record<string, unknown> | undefined;
  if (x && typeof x.summary === 'string') x.summary = linkWords(x.summary);
}
