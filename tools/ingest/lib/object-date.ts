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
type Parsed = { b?: number; e?: number; p: Precision };

function eraOf(s: string | undefined): 'bce' | 'ce' | undefined {
  if (!s) return undefined;
  return s === 'bce' ? 'bce' : 'ce';
}

/** The first and last year of a century or a millennium. The 1st century CE is 1 to 100; the 1st BCE is -100 to -1. */
export function ordinalSpan(n: number, unit: 'century' | 'millennium', era: 'bce' | 'ce'): [number, number] {
  const size = unit === 'century' ? 100 : 1000;
  return era === 'bce' ? [-(n * size), -((n - 1) * size + 1)] : [(n - 1) * size + 1, n * size];
}

function norm(text: string): string {
  return text.toLowerCase()
    .replace(/[–—−]/g, '-')
    .replace(/\bb\.\s?c\.\s?e\.?|\bbce\b|\bb\.\s?c\.?(?![a-z])|\bbc\b/g, ' bce ')
    .replace(/\ba\.\s?d\.?(?![a-z])|\bc\.\s?e\.?(?![a-z])|\bce\b|\bad\b/g, ' ce ')
    .replace(/\bmillenium\b/g, 'millennium').replace(/\bmillennia\b/g, 'millennium').replace(/\bcenturies\b/g, 'century')
    .replace(/\b(?:cent\.|c\.)(?= *(?:bce|ce|$))/g, 'century')
    .replace(/(\d),(\d{3})\b/g, '$1$2')
    // Years of the Hijra stand before the years of the common era in some records: "1028 AH/AD 1618-1619".
    .replace(/\b\d{1,2}(?:st|nd|rd|th)(?: ?- ?(?:early |mid-?|late )?\d{1,2}(?:st|nd|rd|th))? century ah\b ?\/?/g, ' ')
    .replace(/\b\d{1,4}(?: ?- ?\d{1,4})? ah\b ?\/?/g, ' ')
    // Numbers that are not years: "Dynasty 21-25", "Year 7".
    .replace(/\bdynast(?:y|ies) \d{1,2}(?: ?- ?\d{1,2})?\b/g, ' ').replace(/\b(?:regnal )?year \d{1,2}\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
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
  // "4th century bce".
  m = new RegExp(`${ORD} (century|millennium) ?(bce|ce)?`).exec(t);
  if (m) {
    const [b, e] = ordinalSpan(Number(m[1]), m[2] as 'century' | 'millennium', eraOf(m[3]) ?? 'ce');
    return { b, e, p: m[2] as Precision };
  }
  // "1479-1425 bce", "100 bce - 300 ce", "ce 1913-1916", "300-499 ce", "1539 - 1075".
  m = /(bce|ce)? ?(\d{1,4}) ?(bce|ce)? ?(?:-|to) ?(?:ca\.? |c\.? |circa )?(bce|ce)? ?(\d{1,4}) ?(bce|ce)?/.exec(t);
  if (m) {
    const y1 = Number(m[2]);
    let y2 = Number(m[5]);
    // "302-9 CE", "1200-50": the second year is written short.
    if (!m[3] && !m[1] && m[5].length < m[2].length && eraOf(m[6]) !== 'bce' && eraOf(m[4]) !== 'bce') {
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
  // "1350 bce", "ce 140", "1870".
  m = /(bce|ce) ?(\d{1,4})\b|\b(\d{1,4}) ?(bce|ce)|\b(\d{3,4})\b/.exec(t);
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
 * or undefined when the text holds no date. Never returns a year 0.
 */
export function parseDateText(text: string | undefined): Parsed | undefined {
  if (!text) return undefined;
  // "1914–1916; original ca. 1473–1458 BCE": a copy made in modern times stands in the time of its original.
  const original = /\boriginal\b[:,]?\s*(.*\d.*)$/i.exec(text);
  if (original) {
    const o = parseDateText(original[1]);
    if (o) return o;
  }
  const t = norm(text);
  const got = parseOne(t);
  if (!got) return undefined;
  const circa = /\b(?:ca\.?|c\.|circa|about|around|probably|possibly|perhaps)(?= |\d)|\?/.test(t);
  const out: Parsed = { ...got, p: got.p === 'year' && circa ? 'circa' : got.p };
  // "after 600 CE", "600 CE or later": only the start is known. "before", "or earlier": only the end.
  if (/\b(?:after|post)\b|\bor later\b|\band later\b|\bonwards?\b/.test(t)) out.e = undefined;
  if (/\b(?:before|pre|until|up to)\b|\bor earlier\b/.test(t)) out.b = undefined;
  if (out.b === undefined && out.e === undefined) return undefined;
  return out;
}

function dateOf(y: number | undefined, p: Precision): DateV | undefined {
  return y === undefined || y === 0 ? undefined : { y, p };
}

function whole(n: unknown): number | undefined {
  const v = typeof n === 'string' && n.trim() !== '' ? Number(n) : n;
  return typeof v === 'number' && Number.isInteger(v) && v !== 0 && Math.abs(v) < 10000 ? v : undefined;
}

function wordPrecision(text: string | undefined): Precision {
  const t = (text ?? '').toLowerCase();
  if (/millenni/.test(t)) return 'millennium';
  if (/centur|\d00s\b/.test(t)) return 'century';
  return /\b(?:ca?\.|circa|about|around|probably|possibly|perhaps)/.test(t) ? 'circa' : 'year';
}

/**
 * The dates of a record from a source's date text and its begin and end years.
 *
 * `trust` says which of the two leads. With "text" (the default, right for the Met) the text is read first.
 * When it gives nothing, the numbers are used: a 0 gives no date on that side, an end before the start is
 * dropped, and a number of one or two digits next to a text that speaks of centuries is dropped (it is a century
 * number, not a year). With "numbers" (right for sources whose numbers are clean) the numbers lead when both are
 * given and in order, and the text is read only when they are not.
 */
export function spanFromSource(text: string | undefined, begin?: unknown, end?: unknown, trust: 'text' | 'numbers' = 'text'): Span {
  if (trust === 'numbers') {
    const b0 = whole(begin);
    const e0 = whole(end);
    if (b0 !== undefined && e0 !== undefined && b0 <= e0) {
      const p = wordPrecision(text);
      return { start: { y: b0, p }, end: { y: e0, p } };
    }
  }
  const t = parseDateText(text);
  if (t) {
    const start = dateOf(t.b, t.p);
    const stop = dateOf(t.e, t.p);
    return { ...(start ? { start } : {}), ...(stop ? { end: stop } : {}) };
  }
  let b = whole(begin);
  let e = whole(end);
  if (text && /centur|millenn/i.test(text)) {
    if (b !== undefined && Math.abs(b) < 40) b = undefined;
    if (e !== undefined && Math.abs(e) < 40) e = undefined;
  }
  if (b !== undefined && e !== undefined && e < b) e = undefined;
  const start = dateOf(b, 'year');
  const stop = dateOf(e, 'year');
  return { ...(start ? { start } : {}), ...(stop ? { end: stop } : {}) };
}

/** A year for choosing a chapter: the middle of a closed span, else the one known end. */
export function midYear(s: Span): number | undefined {
  if (s.start && s.end) {
    const m = Math.round((s.start.y + s.end.y) / 2);
    return m === 0 ? 1 : m;
  }
  return s.start?.y ?? s.end?.y;
}
