// The dates of objects from late Roman times to the 20th century.
//
// `object-date.ts` was written for the words of ancient Egypt ("ca. 1479–1425 BCE", "Dynasty 18"). The museums date a
// Fatimid bowl, a Mamluk lamp and a photograph in other words: "first half 14th century", "late 700s", "1860s–70s",
// "dated 1214 AH/1799 CE", "December 1849–January 1850, printed 1852". This file reads those and hands the rest on.
//
// A part of a century ("early", "second quarter") is taken from the years that the museum itself gives beside the
// words, and only when they lie inside the century that the words name. The museum never works such a year out.
import { readSpan, type Span } from './object-date.ts';

const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
const PART = /\b(?:early|mid|middle|late|later|(?:first|second|last) half|(?:first|second|third|last) quarter)\b/i;

/** The words of a date without what is no year of the thing: a Hijri year, a month, the year of a later print. */
export function dateWordsOf(text: string): string {
  return text
    // "April 1850, printed 1852": the picture was taken in 1850.
    .replace(/,?\s*\bprinted\b.*$/i, '')
    .replace(/\((?:radiocarbon|C-?14)[^)]*\)|\bradiocarbon dat(?:e|ing).*$/gi, '')
    // "dated 1214 AH/1799 CE", "AH 417/1026 CE", "304 AH/916–17 CE".
    .replace(/\b(?:A\.?H\.?\s*\d{1,4}(?:[–-]\d{1,4})?|\d{1,4}(?:[–-]\d{1,4})?\s*A\.?H\.?)\s*(?:\/|\s\/\s)\s*/gi, '')
    .replace(new RegExp(`\\b${MONTH}\\b(?: \\d{1,2},)?\\s*`, 'g'), '')
    .replace(/\bcentruy\b/g, 'century')
    // "mid-14th century (after 1342)": the part of the century is the date, and the year in brackets a remark on it.
    .replace(/\b(century)\s*\((?:after|before) \d{3,4}\)/gi, '$1')
    .replace(/\s+/g, ' ').trim();
}

const whole = (n: unknown): number | undefined => {
  const v = typeof n === 'string' && n.trim() ? Number(n) : n;
  return typeof v === 'number' && Number.isInteger(v) && v !== 0 && Math.abs(v) < 2100 ? v : undefined;
};

/** The first and the last year of the centuries that the words name: "late 13th–14th century", "late 700s–800s". */
function centuries(t: string): [number, number] | undefined {
  const list: number[] = [];
  for (const m of t.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi)) list.push(Number(m[1]));
  if (!list.length) for (const m of t.matchAll(/\b(\d{1,2})00['’]?s\b/g)) list.push(Number(m[1]) + 1);
  if (!list.length || list.some((n) => n < 1 || n > 21)) return undefined;
  return [(Math.min(...list) - 1) * 100 + 1, Math.max(...list) * 100];
}

/** The dates of a later object from the words of its museum and from the first and last year that it gives. */
export function laterSpan(text: string | undefined, begin?: unknown, end?: unknown): Span {
  const t = dateWordsOf(text ?? '');
  const b = whole(begin);
  const e = whole(end);
  const both = b !== undefined && e !== undefined && b <= e;
  const bce = /\bB\.?\s?C\.?/i.test(t);
  const c = bce ? undefined : centuries(t);
  const open = /\b(?:or|and) (?:later|earlier)\b|\b(?:after|before)\b/i.test(t);
  if (c && !open && PART.test(t)) {
    // The years of the museum reach a little over the century at times: "4th–early 5th century" is 300 to 435.
    if (both && b >= c[0] - 1 && e <= c[1] + 1) return { start: { y: b, p: 'circa' }, end: { y: e, p: 'circa' } };
    return { start: { y: c[0], p: 'century' }, end: { y: c[1], p: 'century' } };
  }
  // "400s–600s" are the 5th to the 7th century.
  if (c && !open && /\b\d{1,2}00['’]?s\b/.test(t) && !/\b\d{3,4}\b(?!['’]?s)/.test(t)) return { start: { y: c[0], p: 'century' }, end: { y: c[1], p: 'century' } };
  // "1860s–70s", "late 1860s–70s", "1850s–1910s".
  const tens = /\b(1\d\d)0s\s*[–-]\s*(?:(1\d\d)0s|(\d)0s)\b/.exec(t);
  if (tens) {
    const last = tens[2] ? Number(tens[2]) * 10 : Math.floor(Number(tens[1]) / 10) * 100 + Number(tens[3]) * 10;
    return { start: { y: Number(tens[1]) * 10, p: 'decade' }, end: { y: last + 9, p: 'decade' } };
  }
  // "1901/25": the first and the last year.
  const slash = /^(1\d)(\d\d)\/(\d\d)$/.exec(t);
  if (slash && Number(slash[3]) >= Number(slash[2])) return { start: { y: Number(slash[1] + slash[2]), p: 'year' }, end: { y: Number(slash[1] + slash[3]), p: 'year' } };
  // "after 1867" with the years 1867 to 1875: the museum itself closes the span.
  const after = /^after (\d{4})$/i.exec(t);
  if (after && both && b === Number(after[1]) && e > b && e - b <= 30) return { start: { y: b, p: 'circa' }, end: { y: e, p: 'circa' } };
  // "Between 1940 and 1949", where the numbers of the museum say only 1940.
  const between = /^between (\d{3,4}) and (\d{3,4})$/i.exec(t);
  if (between && Number(between[1]) <= Number(between[2])) return { start: { y: Number(between[1]), p: 'circa' }, end: { y: Number(between[2]), p: 'circa' } };
  // "shortly after 1285" is about 1285.
  const soon = /^(?:shortly|soon|just) after (\d{3,4})$/i.exec(t);
  if (soon) return { start: { y: Number(soon[1]), p: 'circa' }, end: { y: Number(soon[1]), p: 'circa' } };
  return readSpan(t || undefined, begin, end).span;
}
