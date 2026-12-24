// How dates are written on the pages. Years: negative is BCE as historians count it; there is no year 0.
import type { DateV } from '../../tools/ingest/lib/types.ts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];

/** "2686 BCE", "30 BCE", "641", "about 700,000 years ago" for the deep past. */
export function year(y: number): string {
  if (y <= -20000) return `${Math.round(-y / 1000).toLocaleString('en-US')},000 years ago`;
  if (y < 0) return `${-y} BCE`;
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
  const y = Math.abs(d.y);
  switch (d.p) {
    case 'day': return d.m && d.d ? `${d.d} ${MONTHS[d.m - 1]} ${y}${era}` : `${y}${era}`;
    case 'month': return d.m ? `${MONTHS[d.m - 1]} ${y}${era}` : `${y}${era}`;
    case 'circa': return `about ${year(d.y)}`;
    case 'decade': return `the ${Math.floor(y / 10) * 10}s${era}`;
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

/** A span of years, short: "1507–1458 BCE", "30 BCE–14 CE", "1911–2006", "born 1957", "died 705 CE". */
export function span(start?: DateV, end?: DateV, words: { from?: string; until?: string } = {}): string {
  if (start && end) {
    if (start.y === end.y) return year(start.y);
    if (start.y < 0 && end.y < 0) return `${approx(start)}${-start.y}–${approx(end)}${-end.y} BCE`;
    if (start.y < 0) return `${approx(start)}${-start.y} BCE–${approx(end)}${end.y} CE`;
    return `${approx(start)}${start.y}–${approx(end)}${end.y}${end.y < 1000 ? ' CE' : ''}`;
  }
  const one = start ?? end;
  if (one && isBound(one)) return bounded(`${approx(one)}${year(one.y)}`, one.note);
  if (start) return `${words.from ?? 'from'} ${approx(start)}${year(start.y)}`;
  if (end) return `${words.until ?? 'until'} ${approx(end)}${year(end.y)}`;
  return '';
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

/** The Hijri year or the two Hijri years that a year of the common era falls in: "358–359". Null before 622. */
export function hijriYears(y: number): string | null {
  if (y < 622) return null;
  const jd = y < 1583 ? julianDayOfJulianDate : julianDayOfGregorianDate;
  const a = hijriYearOfJulianDay(jd(y, 1, 1));
  const b = hijriYearOfJulianDay(jd(y, 12, 31));
  if (b < 1) return null;
  return a === b || a < 1 ? String(b) : `${a}–${b}`;
}
