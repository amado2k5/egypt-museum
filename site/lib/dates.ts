// How dates are written on the pages. Years: negative is BCE as historians count it; there is no year 0.
import type { DateV } from '../../tools/ingest/lib/types.ts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];

/** The digits of a year without its era: "2686", and "700,000" with a comma, because five digits are hard to read. */
function digits(y: number): string {
  const n = Math.abs(y);
  return n >= 10000 ? n.toLocaleString('en-US') : String(n);
}

/** "2686 BCE", "30 BCE", "641", "about 700,000 years ago" for the deep past. */
export function year(y: number): string {
  if (y <= -20000) return `${Math.round(-y / 1000).toLocaleString('en-US')},000 years ago`;
  if (y < 0) return `${digits(y)} BCE`;
  return y < 1000 ? `${y} CE` : String(y);
}

function ordinal(n: number): string {
  const s = n % 100;
  if (s >= 11 && s <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/** The century of a year: 1 for 1–100 CE, -1 for 100–1 BCE. */
export function centuryOf(y: number): number {
  return y > 0 ? Math.ceil(y / 100) : -Math.ceil(-y / 100);
}

export function centuryName(c: number): string {
  return c > 0 ? `${ordinal(c)} century` : `${ordinal(-c)} century BCE`;
}

/** One date in words, with its precision said in words where it is not exact. */
export function date(d: DateV): string {
  const era = d.y < 0 ? ' BCE' : d.y < 1000 ? ' CE' : '';
  const y = digits(d.y);
  switch (d.p) {
    case 'day': return d.m && d.d ? `${d.d} ${MONTHS[d.m - 1]} ${y}${era}` : `${y}${era}`;
    case 'month': return d.m ? `${MONTHS[d.m - 1]} ${y}${era}` : `${y}${era}`;
    case 'circa': return `about ${year(d.y)}`;
    case 'decade': return `the ${Math.floor(Math.abs(d.y) / 10) * 10}s${era}`;
    case 'century': return `the ${centuryName(centuryOf(d.y))}`;
    case 'millennium': {
      const m = d.y > 0 ? Math.ceil(d.y / 1000) : Math.ceil(-d.y / 1000);
      return d.y <= -20000 ? `about ${year(d.y)}` : `the ${ordinal(m)} millennium${d.y < 0 ? ' BCE' : ''}`;
    }
    default: return `${y}${era}`;
  }
}

/**
 * A date that is only a bound, in the words of its source: "after 600 CE", "about 10 CE or earlier". Without such
 * a word the date is given back as it is.
 */
export function bounded(text: string, note?: string): string {
  if (note === 'after' || note === 'before') return `${note} ${text}`;
  return note === 'or later' || note === 'or earlier' ? `${text} ${note}` : text;
}
const BOUNDS = new Set(['after', 'before', 'or later', 'or earlier']);
/** True when only this side of a time is known and the source says that it is a bound. */
export const isBound = (d?: DateV): boolean => !!d?.note && BOUNDS.has(d.note);

/**
 * The words of a date that is known only to its century or its millennium ("11th century", "3rd millennium BCE"),
 * or nothing. The sources write such a date as one year (1050, 1100), and that year must never stand on a page.
 * Before 3000 BCE a century has no name that people use: "75th century BCE" stays "c. 7500".
 */
function coarse(d: DateV | undefined): string | undefined {
  if (d?.p === 'century' && d.y > -3000) return centuryName(centuryOf(d.y));
  if (d?.p === 'millennium' && d.y > -20000) return date(d).slice('the '.length);
  return undefined;
}

/** A day written as 2026-12-24 in words: "24 December 2026". Another form comes back as it is. */
export function dayWords(iso: string): string {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : iso;
}

/** The year in the middle of the time that a date can mean: 1950 for "the 20th century". Only for an order. */
export function middle(d: DateV): number {
  if (d.p === 'century') { const c = centuryOf(d.y); return c > 0 ? c * 100 - 50 : c * 100 + 50; }
  if (d.p === 'millennium' && d.y > -20000) return d.y > 0 ? Math.ceil(d.y / 1000) * 1000 - 500 : -Math.ceil(-d.y / 1000) * 1000 + 500;
  if (d.p === 'decade') return Math.floor(d.y / 10) * 10 + 5;
  return d.y;
}

/**
 * A span of years, short: "1507–1458 BCE", "30 BCE–14 CE", "1911–2006", "born 1957", "died 705 CE", "11th century",
 * "9th century – 929 CE", "born in the 5th century".
 */
export function span(start?: DateV, end?: DateV, words: { from?: string; until?: string } = {}): string {
  const from = coarse(start);
  const to = coarse(end);
  if (start && end) {
    if (from && to) {
      if (from === to) return from;
      // "5th–6th century", "4th–1st century BCE", "1st century BCE – 2nd century CE"
      const [a, b] = [from.split(' '), to.split(' ')];
      if (a.slice(1).join(' ') === b.slice(1).join(' ')) return `${a[0]}–${to}`;
      return `${from} – ${to}${start.y < 0 && end.y > 0 ? ' CE' : ''}`;
    }
    if (from || to) return `${from ?? approx(start) + year(start.y)} – ${to ?? approx(end) + year(end.y)}`;
    if (start.y === end.y) return `${start.p === 'circa' || start.p === 'decade' ? approx(start) : ''}${year(start.y)}`;
    if (start.y < 0 && end.y < 0) return `${approx(start)}${digits(start.y)}–${approx(end)}${digits(end.y)} BCE`;
    if (start.y < 0) return `${approx(start)}${digits(start.y)} BCE–${approx(end)}${end.y} CE`;
    return `${approx(start)}${start.y}–${approx(end)}${end.y}${end.y < 1000 ? ' CE' : ''}`;
  }
  const only = start ?? end;
  if (only && isBound(only)) return bounded(from ?? to ?? `${approx(only)}${year(only.y)}`, only.note);
  if (start) return one(words.from ?? 'from', from, start);
  if (end) return one(words.until ?? 'until', to, end);
  return '';
}

/** A word and one date: "born 1957", "from c. 700 CE", "born in the 5th century", "until the 4th century". */
function one(word: string, words: string | undefined, d: DateV): string {
  if (!words) return `${word} ${approx(d)}${year(d.y)}`;
  if (!word) return words;
  return `${word}${word === 'born' || word === 'died' ? ' in' : ''} the ${words}`;
}

function approx(d: DateV): string {
  return d.p === 'circa' || d.p === 'decade' || d.p === 'century' || d.p === 'millennium' ? 'c. ' : '';
}

// The tabular Islamic calendar (civil epoch, 16 July 622 Julian), for the Hijri year beside a year of the
// Islamic era. The result is a derived value and the pages say so.
function julianDayOfJulianDate(y: number, m: number, d: number): number {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - 32083;
}
function julianDayOfGregorianDate(y: number, m: number, d: number): number {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) +
    Math.floor(yy / 400) - 32045;
}
function hijriYearOfJulianDay(jd: number): number {
  return Math.floor((30 * (jd - 1948440) + 10646) / 10631);
}

/** The day before 1 Muharram of a Hijri year, as a Julian day number. */
const beforeHijriYear = (ah: number): number => Math.floor((11 * ah + 3) / 30) + 354 * ah + 30 + 1948440 - 385;

/**
 * The year of the common era that holds most days of a Hijri year (`y`), and the years that it touches in words:
 * 883 AH is 1478 and "1478–1479". Before 15 October 1582 the years are those of the Julian calendar.
 */
export function commonEraYears(ah: number): { y: number; text: string } {
  const start = beforeHijriYear(ah) + 1, end = beforeHijriYear(ah + 1);
  const newYear = (y: number) => (y < 1583 ? julianDayOfJulianDate : julianDayOfGregorianDate)(y, 1, 1);
  let a = Math.floor(622 + (ah - 1) * 0.970224) - 1;
  while (newYear(a + 1) <= start) a++;
  if (newYear(a + 1) > end) return { y: a, text: year(a) };
  const more = newYear(a + 1) - start >= end + 1 - newYear(a + 1);
  return { y: more ? a : a + 1, text: `${a}–${a + 1}${a + 1 < 1000 ? ' CE' : ''}` };
}

/**
 * The Hijri year or the two Hijri years that a year of the common era falls in: "358–359". Null before 622. With a month,
 * or a month and a day, it is the year of that time. The calendar here is computed, and the moon was seen a day earlier
 * or later; and a source may count an old day by the Julian or by the Gregorian calendar, up to ten days apart. So a day
 * near the new year keeps both years.
 */
export function hijriYears(y: number, m?: number, day?: number): string | null {
  if (y < 622) return null;
  const jd = y < 1583 ? julianDayOfJulianDate : julianDayOfGregorianDate;
  const doubt = m ? (y < 1583 ? 10 : 1) : 0;
  const first = jd(y, m ?? 1, day ?? 1) - doubt;
  const last = (m && day ? jd(y, m, day) : m && m < 12 ? jd(y, m + 1, 1) - 1 : jd(y, 12, 31)) + doubt;
  const a = hijriYearOfJulianDay(first);
  const b = hijriYearOfJulianDay(last);
  if (b < 1) return null;
  return a === b || a < 1 ? String(b) : `${a}–${b}`;
}
