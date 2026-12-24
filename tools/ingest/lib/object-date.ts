// Dates of museum objects: the reading of a date text ("ca. 1479–1425 BCE", "1st–2nd century CE", "after 600 CE")
// and the mapping of a source's begin and end years to the dates of a record.
//
// This museum writes years the way historians do: 1 BCE is -1, 1 CE is 1, and there is no year 0. Museum data
// does hold a 0, and it never means a year: it stands for "no value" (the Met writes 600 and 0 for "after 600
// CE", and 0 and 0 for an undated object). So a source year 0 gives no date on that side. Museum numbers also
// hold slips (a century number in place of a year, an end before the start), so the date text is read first and
// the numbers are used only when the text gives nothing.
import type { DateV, Precision } from './types.ts';

export type Span = { start?: DateV; end?: DateV };
/** `open` is the word of the source for a date that is only a bound: "or later", "after", "or earlier", "before". */
type Parsed = { b?: number; e?: number; p: Precision; open?: string };

function eraOf(s: string | undefined): 'bce' | 'ce' | undefined {
  if (!s) return undefined;
  return s === 'bce' ? 'bce' : 'ce';
}

/** The first and last year of a century or a millennium. The 1st century CE is 1 to 100; the 1st BCE is -100 to -1. */
export function ordinalSpan(n: number, unit: 'century' | 'millennium', era: 'bce' | 'ce'): [number, number] {
  const size = unit === 'century' ? 100 : 1000;
  return era === 'bce' ? [-(n * size), -((n - 1) * size + 1)] : [(n - 1) * size + 1, n * size];
}

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';

function norm(text: string): string {
  let t = text.toLowerCase()
    .replace(/[–—−]/g, '-').replace(/-{2,}/g, '-')
    // The era may stand right after the digits: "664BC", "100bc-300AD".
    .replace(/(?<![a-z])b\.\s?c\.\s?e\.?|(?<![a-z])bce(?![a-z])|(?<![a-z])b\.\s?c\.?(?![a-z])|(?<![a-z])bc(?![a-z])/g, ' bce ')
    .replace(/(?<![a-z])a\.\s?d\.?(?![a-z])|(?<![a-z.])c\.\s?e\.?(?![a-z])|(?<![a-z])ce(?![a-z])|(?<![a-z])ad(?![a-z])/g, ' ce ')
    .replace(/\bmillenium\b/g, 'millennium').replace(/\bmillennia\b/g, 'millennium').replace(/\bcenturies\b/g, 'century')
    .replace(/\b(?:cent\.|c\.)(?= *(?:bce|ce|$))/g, 'century')
    // "300,000": the comma of the thousands.
    .replace(/(\d),(\d{3})\b/g, '$1$2')
    // Years of the Hijra stand before the years of the common era in some records: "1028 AH/AD 1618-1619".
    .replace(/\b\d{1,2}(?:st|nd|rd|th)(?: ?- ?(?:early |mid-?|late )?\d{1,2}(?:st|nd|rd|th))? century ah\b ?\/?/g, ' ')
    .replace(/\b\d{1,4}(?: ?- ?\d{1,4})? ah\b ?\/?/g, ' ')
    .replace(/\ba\.? ?h\.? ?\d{1,4}(?: ?- ?\d{1,4})? ?\/?/g, ' ')
    // Numbers that are not years: "Dynasty 21-25", "Year 7", and the days of a month: "January 4-9, 1868",
    // "4-9 January 1868", "12/27/1922". "April 1924" has no day: the "1" of the year is none.
    .replace(/\bdynast(?:y|ies) \d{1,2}(?: ?- ?\d{1,2})?\b/g, ' ').replace(/\b(?:regnal )?year \d{1,2}\b/g, ' ')
    .replace(new RegExp(`\\b(${MONTH}) \\d{1,2}(?!\\d)(?:st|nd|rd|th)?(?: ?- ?\\d{1,2}(?!\\d)(?:st|nd|rd|th)?)?,?(?= ?\\d{3,4}\\b)`, 'g'), ' ')
    .replace(new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?(?: ?- ?\\d{1,2}(?:st|nd|rd|th)?)? (?=${MONTH} \\d{3,4}\\b)`, 'g'), ' ')
    .replace(/\b\d{1,2}\/\d{1,2}\/(?=\d{4}\b)/g, ' ')
    .replace(/\s+/g, ' ').trim();
  // A year written with a minus sign is before the common era: "-2300 to -1780 (B.C.)".
  t = t.replace(/(^|\bto |\()-0*(\d{1,7})\b(?! ?bce)/g, '$1$2 bce ');
  // "305-BCE - 30 BCE": a stray hyphen before the era.
  t = t.replace(/(\d) ?- ?(bce|ce)(?= ?-)/g, '$1 $2');
  // One era before a span is the era of the whole span, as one era after it is: "BC 3rd-2nd century",
  // "BC 1500-3rd Century", "A.D. 1-100".
  const NUM = '\\d{1,7}(?:st|nd|rd|th)?(?: century| millennium)?';
  t = t.replace(new RegExp(`(^|[^a-z0-9] ?)(bce|ce) ?(${NUM}) ?(-|to) ?(${NUM})(?! ?(?:bce|ce))`), (m: string, lead: string, era: string, a: string, dash: string, b: string, at: number) =>
    (/(?:\d|st|nd|rd|th|century|millennium)$/.test(t.slice(0, at + lead.length).trimEnd()) ? m : `${lead}${a} ${dash} ${b} ${era}`));
  // The era before its number goes after it: "BC 1500-BC 3rd Century", "CE 140". An era that follows a number
  // belongs to that number and stays.
  t = t.replace(/(bce|ce) ?(\d{1,7}(?:st|nd|rd|th)?(?: century| millennium)?)/g, (m: string, era: string, num: string, at: number) =>
    (/(?:\d|st|nd|rd|th|century|millennium)$/.test(t.slice(0, at).trimEnd()) ? m : `${num} ${era}`));
  return t.replace(/\s+/g, ' ').trim();
}

const ORD = '(\\d{1,2})(?:st|nd|rd|th)';
const HEDGE = '(?:(?:early|mid|middle|late|later|first half of(?: the)?|second half of(?: the)?|end of(?: the)?|beginning of(?: the)?|first quarter of(?: the)?|last quarter of(?: the)?|the|ca\\.?|c\\.?|circa|about|probably|possibly|perhaps) |mid-)*';

function parseOne(t: string): Parsed | undefined {
  let m: RegExpExecArray | null;
  // "4th-3rd century bce", "1st century bce - 1st century ce", "3rd-1st millennium bce".
  m = new RegExp(`${HEDGE}${ORD}(?: (century|millennium))? ?(bce|ce)? ?(?:-|to|or|/) ?${HEDGE}${ORD} (century|millennium) ?(bce|ce)?`).exec(t);
  if (m) {
    const unit2 = m[5] as 'century' | 'millennium';
    const unit1 = (m[2] as 'century' | 'millennium' | undefined) ?? unit2;
    const era2 = eraOf(m[6]) ?? 'ce';
    const era1 = eraOf(m[3]) ?? era2;
    const a = ordinalSpan(Number(m[1]), unit1, era1);
    const b = ordinalSpan(Number(m[4]), unit2, era2);
    if (a[0] <= b[1]) return { b: a[0], e: b[1], p: unit2 };
    return undefined;
  }
  // "1500 bce-3rd century bce": from a year to a century.
  m = new RegExp(`(\\d{3,4}) ?(bce|ce)? ?(?:-|to) ?${HEDGE}${ORD} (century|millennium) ?(bce|ce)?`).exec(t);
  if (m) {
    const era2 = eraOf(m[5]) ?? eraOf(m[2]) ?? 'ce';
    const era1 = eraOf(m[2]) ?? era2;
    const b = era1 === 'bce' ? -Number(m[1]) : Number(m[1]);
    const e = ordinalSpan(Number(m[3]), m[4] as 'century' | 'millennium', era2)[1];
    return b <= e ? { b, e, p: m[4] as Precision } : undefined;
  }
  // "4th century-30 bce": from a century to a year.
  m = new RegExp(`${ORD} (century|millennium) ?(bce|ce)? ?(?:-|to) ?(\\d{1,4}) ?(bce|ce)`).exec(t);
  if (m) {
    const era2 = eraOf(m[5])!;
    const era1 = eraOf(m[3]) ?? era2;
    const b = ordinalSpan(Number(m[1]), m[2] as 'century' | 'millennium', era1)[0];
    const e = era2 === 'bce' ? -Number(m[4]) : Number(m[4]);
    return b <= e ? { b, e, p: m[2] as Precision } : undefined;
  }
  // "4th century bce".
  m = new RegExp(`${ORD} (century|millennium) ?(bce|ce)?`).exec(t);
  if (m) {
    const [b, e] = ordinalSpan(Number(m[1]), m[2] as 'century' | 'millennium', eraOf(m[3]) ?? 'ce');
    return { b, e, p: m[2] as Precision };
  }
  // "1479-1425 bce", "100 bce - 300 ce", "ce 1913-1916", "300-499 ce", "1539 - 1075".
  m = /(bce|ce)? ?(\d{1,7}) ?(bce|ce)? ?(?:-|to) ?(?:ca\.? |c\.? |circa )?(bce|ce)? ?(\d{1,7}) ?(bce|ce)?/.exec(t);
  if (m) {
    const y1 = Number(m[2]);
    let y2 = Number(m[5]);
    // "302-9 CE", "1200-50": the second year is written short.
    if (!m[3] && !m[1] && m[5].length < m[2].length && m[2].length <= 4 && eraOf(m[6]) !== 'bce' && eraOf(m[4]) !== 'bce') {
      y2 = Number(m[2].slice(0, m[2].length - m[5].length) + m[5]);
    }
    const era2 = eraOf(m[6]) ?? eraOf(m[4]);
    const era1 = eraOf(m[3]) ?? eraOf(m[1]);
    // A range with no era that runs downward is before the common era; one that runs upward is in it.
    const second = era2 ?? era1 ?? (y1 > y2 ? 'bce' : 'ce');
    const first = era1 ?? (second === 'ce' && y1 > y2 ? 'bce' : second);
    const b = first === 'bce' ? -y1 : y1;
    const e = second === 'bce' ? -y2 : y2;
    if (y1 === 0 || y2 === 0) return { b: y1 === 0 ? undefined : b, e: y2 === 0 ? undefined : e, p: 'year' };
    if (b <= e) return { b, e, p: 'year' };
    return undefined;
  }
  // "1890's", "1860s": the ten years.
  m = /\b(\d{3})0'?s\b(?! ?bce)/.exec(t);
  if (m) return { b: Number(m[1]) * 10, e: Number(m[1]) * 10 + 9, p: 'decade' };
  // "1350 bce", "ce 140", "1870".
  m = /(bce|ce) ?(\d{1,7})\b|\b(\d{1,7}) ?(bce|ce)|\b(\d{3,4})\b/.exec(t);
  if (m) {
    const y = Number(m[2] ?? m[3] ?? m[5]);
    if (y === 0) return undefined;
    const era = eraOf(m[1] ?? m[4]) ?? 'ce';
    const v = era === 'bce' ? -y : y;
    return { b: v, e: v, p: 'year' };
  }
  return undefined;
}

/**
 * Reads a date text. Returns the first and last year, either of which may be open ("after 600 CE" has no end),
 * or undefined when the text holds no date or cannot be read with certainty. Never returns a year 0.
 */
export function parseDateText(text: string | undefined): Parsed | undefined {
  if (!text) return undefined;
  // "1914–1916; original ca. 1473–1458 BCE": a copy made in modern times stands in the time of its original.
  const original = /\borig[a-z]*al\b[:,]?\s*(.*\d.*)$/i.exec(text);
  if (original) {
    const o = parseDateText(original[1]);
    if (o) return o;
  }
  // A number of five digits or more with no comma is no year that a museum writes: "19890 - 1630 BCE" is a slip.
  if (/(?<![\d,])\d{5,}(?![\d,])/.test(text)) return undefined;
  const t = norm(text);
  const got = parseOne(t);
  if (!got) return undefined;
  const circa = /\b(?:ca\.?|c\.|circa|about|around|probably|possibly|perhaps)(?= |\d)|\bc ?(?=\d)|\?/.test(t);
  const out: Parsed = { ...got, p: got.p === 'year' && circa ? 'circa' : got.p };
  // "after 600 CE", "600 CE or later": only the start is known. "before", "or earlier": only the end. Such a year
  // is a bound and not the year of the object, so it is never stored as an exact year.
  const later = /\b(?:after|post)\b|\bor later\b|\band later\b|\bonwards?\b/.exec(t);
  // "completed by 10 CE" is a bound as well; "issued by Ptolemy II, 285 BCE" is not: a year follows the "by".
  const earlier = /\b(?:before|pre|until|up to)\b|\bor earlier\b|\bby(?= (?:ca?\.? |circa |about )?\d)/.exec(t);
  if (later) out.e = undefined;
  if (earlier) out.b = undefined;
  if (out.b === undefined && out.e === undefined) return undefined;
  if (later || earlier) {
    out.open = (later ?? earlier)![0].replace(/^(?:post)$/, 'after').replace(/^(?:pre|until|up to)$/, 'before').replace(/^by$/, 'or earlier').replace(/^and later$|^onwards?$/, 'or later');
    if (out.p === 'year') out.p = 'circa';
  }
  return out;
}

function whole(n: unknown): number | undefined {
  const v = typeof n === 'string' && n.trim() !== '' ? Number(n) : n;
  return typeof v === 'number' && Number.isInteger(v) && v !== 0 && Math.abs(v) < 10000 ? v : undefined;
}

function wordPrecision(text: string | undefined): Precision {
  const t = (text ?? '').toLowerCase();
  if (/millenni/.test(t)) return 'millennium';
  if (/centur|\d00s\b/.test(t)) return 'century';
  // A date that the museum marks as approximate or doubts: "ca.", "c 100", "(?)", "or later".
  return /\b(?:ca?\.|circa|about|around|probably|possibly|perhaps)|\bc ?(?=\d)|\?|\b(?:or|and) (?:later|earlier)\b|\b(?:after|before|post|onwards?)\b/.test(t) ? 'circa' : 'year';
}

/** Why a date of the source was not taken. */
export type DateRefusal =
  /** The text holds a number, and no date could be read from it with certainty. */
  | 'unread'
  /** The end is before the start. */
  | 'order'
  /** A year is after the year of the run. */
  | 'future'
  /** The numbers of the source have another sign than its own text: the text was taken. */
  | 'numbers-against-text';

function dated(t: Parsed): Span {
  const note = t.open ? { note: t.open } : {};
  const start = t.b === undefined || t.b === 0 ? undefined : { y: t.b, p: t.p, ...(t.e === undefined ? note : {}) };
  const stop = t.e === undefined || t.e === 0 ? undefined : { y: t.e, p: t.p, ...(t.b === undefined ? note : {}) };
  return { ...(start ? { start } : {}), ...(stop ? { end: stop } : {}) };
}

/**
 * The dates of a record from a source's date text and its begin and end years, with what was refused.
 *
 * `trust` says which of the two leads. With "text" (the default, right for the Met) the text is read first.
 * When it gives nothing, the numbers are used: a 0 gives no date on that side, an end before the start is
 * dropped, and a number of one or two digits next to a text that speaks of centuries is dropped (it is a century
 * number, not a year). With "numbers" (right for sources whose numbers are clean) the numbers lead when both are
 * given and in order, and the text is read only when they are not; but when the text states its era and the
 * numbers have the other sign ("about 1069–664 BCE" beside -1069 and 664), the text is taken.
 *
 * Two guards hold for every source: a span whose end is before its start is refused, and so is a year after
 * `now`, the year of the run. A refused date is left out; it is never mended by a guess.
 */
export function readSpan(text: string | undefined, begin?: unknown, end?: unknown, trust: 'text' | 'numbers' = 'text', now = new Date().getFullYear()): { span: Span; refused?: DateRefusal } {
  let refused: DateRefusal | undefined;
  let span: Span | undefined;
  const t = parseDateText(text);
  if (trust === 'numbers') {
    const b0 = whole(begin);
    const e0 = whole(end);
    if (b0 !== undefined && e0 !== undefined && b0 <= e0) {
      // A number that is the year of the Hijra in the text ("A.H. 728 / A.D. 1327" beside 728 and 1327) is no year of the common era.
      const ah = /\ba\.? ?h\.? ?(\d{2,4})|\b(\d{2,4}) ?a\.? ?h\b/i.exec(text ?? '');
      const hijri = !!ah && [b0, e0].includes(Number(ah[1] ?? ah[2]));
      const against = t && t.b !== undefined && t.e !== undefined && (hijri ||
        (/\b(?:bce|ce)\b/.test(norm(text ?? '')) && (Math.sign(t.b) !== Math.sign(b0) || Math.sign(t.e) !== Math.sign(e0))));
      if (against) refused = 'numbers-against-text';
      else {
        const p = wordPrecision(text);
        span = { start: { y: b0, p }, end: { y: e0, p } };
      }
    }
  }
  if (!span && t) span = dated(t);
  if (!span) {
    let b = whole(begin);
    let e = whole(end);
    if (text && /centur|millenn/i.test(text)) {
      if (b !== undefined && Math.abs(b) < 40) b = undefined;
      if (e !== undefined && Math.abs(e) < 40) e = undefined;
    }
    // Numbers of the other era than the only era that the text names are no years of this date: Penn writes
    // "1293" beside "1292 - 11890 BCE".
    const eras = norm(text ?? '');
    const onlyBce = /\bbce\b/.test(eras) && !/\bce\b/.test(eras);
    const onlyCe = /\bce\b/.test(eras) && !/\bbce\b/.test(eras);
    if (b !== undefined && ((onlyBce && b > 0) || (onlyCe && b < 0))) b = undefined;
    if (e !== undefined && ((onlyBce && e > 0) || (onlyCe && e < 0))) e = undefined;
    if (b !== undefined && e !== undefined && e < b) return { span: {}, refused: 'order' };
    const p = wordPrecision(text) === 'circa' ? 'circa' : 'year';
    span = { ...(b !== undefined ? { start: { y: b, p } } : {}), ...(e !== undefined ? { end: { y: e, p } } : {}) };
  }
  if (span.start && span.end && span.start.y > span.end.y) return { span: {}, refused: 'order' };
  if ((span.start && span.start.y > now) || (span.end && span.end.y > now)) return { span: {}, refused: 'future' };
  if (!span.start && !span.end && text && /\d/.test(text)) return { span, refused: 'unread' };
  return { span, ...(refused ? { refused } : {}) };
}

/** The dates of a record from a source's date text and its begin and end years. See `readSpan`. */
export function spanFromSource(text: string | undefined, begin?: unknown, end?: unknown, trust: 'text' | 'numbers' = 'text'): Span {
  return readSpan(text, begin, end, trust).span;
}

/**
 * The time that a description of the Museo Egizio in Wikidata tells: "Wooden comb of the Egyptian Middle Kingdom, 1980–1700 BCE, in the
 * collection of Museo Egizio" gives the words of the period and the years. The date field of these items has only the first of the
 * two years, marked "to the millennium".
 */
export function timeInDescription(desc: string | undefined): { words: string; span: Span } | undefined {
  const m = /^.+? of the (.+?)(?:, ([^,]*\d[^,]*))?, in the collection\b/.exec(desc ?? '');
  if (!m || !/\b(?:period|kingdom|dynasty|byzantine|islamic)\b/i.test(m[1]!)) return undefined;
  return { words: m[1]!, span: m[2] ? spanFromSource(m[2]) : {} };
}

/** A year for choosing a chapter: the middle of a closed span, else the one known end. */
export function midYear(s: Span): number | undefined {
  if (s.start && s.end) {
    const m = Math.round((s.start.y + s.end.y) / 2);
    return m === 0 ? 1 : m;
  }
  return s.start?.y ?? s.end?.y;
}

/** A year or a span with its era at the end of a title: "1 Tetradrachm, Egypt, 305-283 BCE". */
const TITLE_DATE = /(?:^|[,(;] ?)((?:ca?\. ?)?\d{1,4}(?: ?(?:BCE|CE|B\.?C\.?|A\.?D\.?))?(?: ?(?:-|–|to) ?(?:ca?\. ?)?\d{1,4})? ?(?:B\.?C\.?E?\.?|C\.?E\.?|A\.?D\.?))\)?$/;

/**
 * The date words of the title, when the date of the source cannot be the time of the object: it is a year after 1800 and the
 * title names a time more than 200 years before it. The Smithsonian has "1966" for a tetradrachm of Ptolemy I.
 * A photograph or a drawing of an old thing is as young as it says.
 */
export function titleAgainstDate(title: string | undefined, span: Span, isPicture: boolean): string | undefined {
  const from = span.start?.y ?? span.end?.y;
  const said = TITLE_DATE.exec((title ?? '').trim())?.[1];
  if (isPicture || from === undefined || from < 1800 || !said) return undefined;
  const p = parseDateText(said);
  const last = p?.e ?? p?.b;
  return last !== undefined && from - last > 200 ? said.trim() : undefined;
}
