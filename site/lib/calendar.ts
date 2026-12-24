// The calendar of the Time hall: which records belong to a century, a year and a day; the rulers in order; and
// the list for "Surprise me". These are pure functions: they read records and return lists. The pages are in
// site/templates/calendar.ts. The rules and their reasons are in docs/engineering/14-calendar.md.
import type { DateV, Fact, Rel } from '../../tools/ingest/lib/types.ts';
import { centuryOf, date, year } from './dates.ts';

/** The fields of a record that the calendar reads. A record of the build (`R`) has all of them. */
export type Item = {
  id: string;
  cls: string;
  label: string;
  start?: DateV;
  end?: DateV;
  imp?: number;
  rel?: Rel[];
  facts?: Fact[];
  x?: Record<string, unknown>;
  desc?: string;
  chapter?: string;
  ty?: number;
};

// ---------------------------------------------------------------------------------------------------------------
// Addresses. They were in use before this file: /year/1952/, /year/664-bce/, /century/15/, /century/15-bce/,
// /day/07-23/. An address never changes.

const pad = (n: number): string => String(n).padStart(2, '0');
/** The last part of the address of a year or a century: "1952", "664-bce". */
export const eraSlug = (n: number): string => (n < 0 ? `${-n}-bce` : String(n));
export const yearUrl = (y: number): string => `/year/${eraSlug(y)}/`;
export const centuryUrl = (c: number): string => `/century/${eraSlug(c)}/`;
export const dayKey = (m: number, d: number): string => `${pad(m)}-${pad(d)}`;
export const dayUrl = (m: number, d: number): string => `/day/${dayKey(m, d)}/`;

/** The number that a slug stands for: "664-bce" is -664. Undefined when the text is not a slug. */
export function eraNumber(slug: string): number | undefined {
  const m = /^([1-9]\d*)(-bce)?$/.exec(slug);
  if (!m) return undefined;
  return m[2] ? -Number(m[1]) : Number(m[1]);
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
  'October', 'November', 'December'];
/** The days of each month. February has 29, so that the calendar has all 366 days. */
export const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const dayName = (m: number, d: number): string => `${d} ${MONTHS[m - 1]}`;

/** All 366 days in the order of the calendar, as [month, day]. */
export function allDays(): [number, number][] {
  const out: [number, number][] = [];
  for (let m = 1; m <= 12; m++) for (let d = 1; d <= DAYS_IN[m - 1]; d++) out.push([m, d]);
  return out;
}

/** The first and the last year of a century: 15 is 1401 to 1500, -15 is 1500 BCE to 1401 BCE. */
export function centuryYears(c: number): [number, number] {
  return c > 0 ? [(c - 1) * 100 + 1, c * 100] : [c * 100, (c + 1) * 100 - 1];
}

/** The count of years from one year to a later one. There is no year 0. */
export function yearsBetween(a: number, b: number): number {
  return b - a - (a < 0 && b > 0 ? 1 : 0);
}

// ---------------------------------------------------------------------------------------------------------------
// Precision. A year page takes only a date that a source gives to the year or finer. A century page takes a
// date that names its century. A date to the millennium names no century.

const EXACT = new Set(['year', 'month', 'day']);
const TO_CENTURY = new Set(['year', 'month', 'day', 'circa', 'decade', 'century']);

export function isExact(d: DateV | undefined): d is DateV {
  return d !== undefined && d.y !== 0 && EXACT.has(d.p ?? '');
}
export function knowsCentury(d: DateV | undefined): d is DateV {
  return d !== undefined && d.y !== 0 && TO_CENTURY.has(d.p ?? '');
}

/** The classes of record that the calendar lists, in the order of the groups on a page. */
export const CALENDAR_CLASSES = ['event', 'person', 'state', 'monument', 'work', 'object', 'group'];
/**
 * Classes whose two dates are one statement: "made between the first year and the second". For every other
 * class the two dates are two moments (born and died, began and ended).
 */
export const SPAN_CLASSES = new Set(['object', 'work']);
/** A span of making that is longer than this names no century. */
export const SPAN_MAX = 100;

/** The centuries from one to a later one. There is no century 0. */
function centuryRange(a: number, b: number): number[] {
  const out: number[] = [];
  for (let c = a; c <= b; c++) if (c !== 0) out.push(c);
  return out;
}

/** The years of the year pages that list this record. */
export function yearsOf(r: Item): number[] {
  const { start: s, end: e } = r;
  if (SPAN_CLASSES.has(r.cls)) {
    // "Made between 664 and 525 BCE" is not a date of one year. "Until 1928" is not one either.
    if (s && e) return s.y === e.y && isExact(s) && isExact(e) ? [s.y] : [];
    return isExact(s) ? [s.y] : [];
  }
  const out: number[] = [];
  if (isExact(s)) out.push(s.y);
  if (isExact(e) && !out.includes(e.y)) out.push(e.y);
  return out;
}

/** The centuries of the century pages that list this record. */
export function centuriesOf(r: Item): number[] {
  const { start: s, end: e } = r;
  const cs = knowsCentury(s) ? centuryOf(s.y) : undefined;
  const ce = knowsCentury(e) ? centuryOf(e.y) : undefined;
  if (SPAN_CLASSES.has(r.cls)) {
    if (s && e) {
      if (cs === undefined || ce === undefined || e.y < s.y || yearsBetween(s.y, e.y) > SPAN_MAX) return [];
      return centuryRange(cs, ce);
    }
    return cs !== undefined && !e ? [cs] : [];
  }
  // A person is listed in the century of birth and in the century of death.
  if (r.cls !== 'person' && cs !== undefined && ce !== undefined && ce >= cs) return centuryRange(cs, ce);
  const out: number[] = [];
  if (cs !== undefined) out.push(cs);
  if (ce !== undefined && ce !== cs) out.push(ce);
  return out;
}

export type DayMark = { key: string; m: number; d: number; y: number; what: 'start' | 'end'; julian: boolean };

/** The days of the day pages that list this record: each date that a source gives to the day. */
export function daysOf(r: Item): DayMark[] {
  const out: DayMark[] = [];
  for (const what of ['start', 'end'] as const) {
    const v = r[what];
    if (!v || v.p !== 'day' || !v.m || !v.d || v.y === 0) continue;
    if (v.m < 1 || v.m > 12 || v.d < 1 || v.d > DAYS_IN[v.m - 1]) continue;
    const mark: DayMark = { key: dayKey(v.m, v.d), m: v.m, d: v.d, y: v.y, what, julian: v.cal === 'julian' };
    // An event of one day has the same start and end: it is one entry.
    if (!out.some((o) => o.key === mark.key && o.y === mark.y)) out.push(mark);
  }
  return out;
}

export type DayEntry<T> = DayMark & { r: T };
export type Calendar<T> = {
  years: Map<number, T[]>;
  centuries: Map<number, T[]>;
  days: Map<string, DayEntry<T>[]>;
  /** Records with a date after `lastYear`. A date in the future is an error of the source; it gets no page. */
  late: T[];
};

function push<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  const l = m.get(k);
  if (l) l.push(v); else m.set(k, [v]);
}

/** Puts every record of the calendar classes under its years, its centuries and its days. */
export function calendarOf<T extends Item>(records: Iterable<T>, lastYear: number): Calendar<T> {
  const cal: Calendar<T> = { years: new Map(), centuries: new Map(), days: new Map(), late: [] };
  const lastCentury = centuryOf(lastYear);
  for (const r of records) {
    if (!CALENDAR_CLASSES.includes(r.cls)) continue;
    let late = false;
    for (const y of yearsOf(r)) { if (y > lastYear) late = true; else push(cal.years, y, r); }
    for (const c of centuriesOf(r)) { if (c > lastCentury) late = true; else push(cal.centuries, c, r); }
    for (const d of daysOf(r)) { if (d.y > lastYear) late = true; else push(cal.days, d.key, { ...d, r }); }
    if (late) cal.late.push(r);
  }
  return cal;
}

/** The nearest day before and the nearest day after that have a record. The calendar is a ring: 1 January follows 31 December. */
export function dayNeighbours(has: (key: string) => boolean, m: number, d: number): { prev?: [number, number]; next?: [number, number] } {
  const days = allDays();
  const at = days.findIndex(([mm, dd]) => mm === m && dd === d);
  if (at < 0) return {};
  const walk = (step: 1 | -1): [number, number] | undefined => {
    for (let i = 1; i < days.length; i++) {
      const day = days[(at + step * i + days.length * 2) % days.length];
      if (has(dayKey(day[0], day[1]))) return day;
    }
    return undefined;
  };
  return { prev: walk(-1), next: walk(1) };
}

export type YearSpan = { id: string; start: number; end: number | null };

/** The chapters that hold a part of the years from `a` to `b`. A chapter holds its first year and not its last. */
export function chaptersIn<C extends YearSpan>(chapters: C[], a: number, b: number): C[] {
  return chapters.filter((c) => c.start <= b && (c.end === null || c.end > a));
}

/** One date in words, with its precision, and with the calendar where the source gives a Julian day. */
export function dateWords(d: DateV): string {
  return `${date(d)}${d.cal === 'julian' && d.p === 'day' ? ' (Julian calendar)' : ''}`;
}

/** The dates of a record in words, as its own page gives them: "born 1250, died about 1310", "664 BCE to 525 BCE". */
export function whenWords(r: Item): string {
  const { start: s, end: e } = r;
  if (r.cls === 'person') return [s ? `born ${dateWords(s)}` : '', e ? `died ${dateWords(e)}` : ''].filter(Boolean).join(', ');
  if (s && e) {
    const a = dateWords(s);
    const b = dateWords(e);
    return a === b ? a : `${a} to ${b}`;
  }
  if (s) return dateWords(s);
  return e ? `until ${dateWords(e)}` : '';
}

// ---------------------------------------------------------------------------------------------------------------
// The rulers in order. A record says in three ways that a person ruled: an office of rule that the person held, a
// relation "ruler of", or a word of rule beside the membership of a ruling house. The words and the offices are
// in schema/rulers.json, because they belong to the country and not to the generator.

/** An office record that is an office of rule. */
export type RuleOffice = {
  id: string;
  /** The label that the record must have. A test compares it. */
  label: string;
  /** The Wikidata id of the office. The ingest reads it; a test compares it with the record. */
  wikidata?: string;
  /**
   * For an office that names no country ("Amir", "monarch"): the records of the states of which the office is
   * rule over the country. A statement counts only when it names one of them as its jurisdiction (the qualifier
   * `of` of the relation).
   */
  of?: string[];
  /**
   * For an office of a state that came to the country later ("Fatimid Caliph"): the chapter in whose years the
   * office is rule over the country.
   */
  within?: string;
  /**
   * The first and the last year in which the office is rule over the country: Egypt was a province of Rome from 30 BCE,
   * and an emperor of 20 BCE to 14 CE counts in those years. The page fills them in from the chapter of `within`.
   */
  years?: [number, number];
  /** The holder governed the country for a ruler who sat elsewhere: a prefect, a governor, a beylerbey. */
  under?: boolean;
  /**
   * The source gives this office also to people who did not rule (the wife or the son of a ruler, a high priest):
   * a statement of it with no date is not listed where the description of the same record has a word of `doubt`.
   */
  loose?: boolean;
};

export type RulerRules = {
  /** Office records that are offices of rule. */
  offices: RuleOffice[];
  /** Values of an "office" fact that name an office of rule over the country. */
  office_facts: string[];
  /** Values of an "office" or "title" fact that name an office of rule only for a member of a ruling house. */
  generic_offices: string[];
  /** Targets of a "ruler_of" relation that count. */
  ruler_of: string[];
  /** Values of an "occupation" or "title" fact that are words of rule. */
  words: string[];
  /** Values that name the wife or the husband of a ruler. A person with one of them is not listed by a word alone. */
  consort: string[];
  /** Ruling houses, beside the numbered dynasties. */
  houses: string[];
  /**
   * Words of a description that put a row in doubt ("consort", "prince"). A person whose own description has one
   * of them is not listed by a generic office or by a word alone, when the record gives no years.
   */
  doubt: string[];
  /** Statements that the museum leaves out, each with its reason. */
  exclude: { person: string; office: string; why: string }[];
};

export type Reign = {
  person: string;
  /** "office": the record names an office of rule or a relation "ruler of". "word": a word of rule and a house. */
  kind: 'office' | 'word';
  /** Where the record says it: a relation "held office", a relation "ruler of", or a fact. */
  via: 'held_office' | 'ruler_of' | 'fact';
  /** The words of the record: the label of the office, or the word of rule. Empty for a relation "ruler of". */
  office: string;
  /** The record of the office or of the state that was ruled, if there is one. */
  officeId?: string;
  from?: number;
  to?: number;
  /** The ruling house that the record names. */
  house?: string;
  /** The source marks the years as approximate. */
  circa?: boolean;
  /** A first or a last date that the source gives to the decade, the century or the millennium. It is no year. */
  fromd?: DateV;
  tod?: DateV;
  /** The years in which the office is rule over the country, where the office is older than that rule. */
  only?: [number, number];
  /** The number of the dynasty of the house, where it has one. Of two rules that begin in one year the earlier dynasty is first. */
  dynasty?: number;
  /** This year, where the record gives a first year and no last one and the person is alive: the rule goes on. */
  now?: number;
};

/** The last year of a rule that has a first year only: this year, where the record says that the person is alive. */
const LONG_LIFE = 100;
function goesOn(r: Item, x: { from?: number; to?: number; tod?: DateV }, thisYear: number): boolean {
  return x.from !== undefined && x.to === undefined && !x.tod && !r.end && r.start !== undefined && thisYear - r.start.y <= LONG_LIFE;
}

const wholeYear = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n !== 0 ? n : undefined;
};

/** The two years of "1849/1854", "-672/-664", "1400/" or "/1517". */
export function yearsOfAt(at: string | undefined): { from?: number; to?: number } {
  const m = /^(-?\d+)?\/(-?\d+)?$/.exec(at ?? '');
  if (!m) return {};
  return { from: wholeYear(m[1]), to: wholeYear(m[2]) };
}

const hasYear = (x: Reign): boolean => x.from !== undefined || x.to !== undefined;

const isCoarse = (v: unknown): v is DateV => typeof v === 'object' && v !== null && Number.isInteger((v as DateV).y) && (v as DateV).y !== 0 &&
  ['decade', 'century', 'millennium'].includes((v as DateV).p ?? '');

/**
 * The dates of a relation "held office", from its qualifiers: `from` and `to` are years; `fromd` and `tod` are
 * dates that the source gives to the decade or coarser; `circa` marks the dates as approximate. A statement that
 * gives one moment and no first or last date (`at`, `atd`) is read as a rule that began and ended in that moment.
 */
function officeDates(q: Record<string, unknown>): Pick<Reign, 'from' | 'to' | 'circa' | 'fromd' | 'tod'> {
  const out: Pick<Reign, 'from' | 'to' | 'circa' | 'fromd' | 'tod'> = { from: wholeYear(q.from), to: wholeYear(q.to) };
  if (isCoarse(q.fromd)) out.fromd = q.fromd;
  if (isCoarse(q.tod)) out.tod = q.tod;
  if (out.from === undefined && out.to === undefined && !out.fromd && !out.tod) {
    const at = wholeYear(q.at);
    if (at !== undefined) { out.from = at; out.to = at; }
    else if (isCoarse(q.atd)) { out.fromd = q.atd; out.tod = q.atd; }
  }
  if (q.circa === true) out.circa = true;
  return out;
}

/**
 * One row for the rows that say the same thing in other words: the labels of the offices are joined. The row is
 * "about" when one of them is. It counts for all its years when one of its offices does.
 */
function oneRow(rows: Reign[]): Reign {
  const labels = [...new Set(rows.map((x) => x.office).filter(Boolean))];
  const row: Reign = { ...rows[0], office: labels.join('; ') };
  if (rows.some((x) => x.circa)) row.circa = true;
  const coarse = rows.find((x) => x.fromd || x.tod);
  if (coarse && !hasYear(row)) { if (coarse.fromd) row.fromd = coarse.fromd; if (coarse.tod) row.tod = coarse.tod; }
  if (rows.some((x) => !x.only)) delete row.only;
  return row;
}

/** What the record of one person says about rule. `isHouse` says whether a record is a ruling house. */
export function reignsOf(r: Item, rules: RulerRules, isHouse: (id: string) => boolean, thisYear = new Date().getUTCFullYear()): Reign[] {
  if (r.cls !== 'person') return [];
  const out: Reign[] = [];
  // A row is sure when the record names an office of rule over the country itself.
  let sure = false;
  // The record gives the years of an office of a state that came to the country later, and they lie before that
  // time (or after it): the person held the office elsewhere, and a word like "caliph" does not list them here.
  let elsewhere = false;
  const left = (office: string) => rules.exclude.some((x) => x.person === r.id && x.office === office);
  const house = (r.rel ?? []).find((e) => e[0] === 'member_of' && isHouse(e[1]))?.[1];
  for (const e of r.rel ?? []) {
    const q = e[2] ?? {};
    if (e[0] === 'held_office') {
      const office = rules.offices.find((o) => o.id === e[1]);
      if (!office || left(e[1])) continue;
      // An office that names no country counts only where the statement names a state of the country.
      if (office.of && !(typeof q.of === 'string' && office.of.includes(q.of))) continue;
      const row: Reign = { person: r.id, kind: 'office', via: 'held_office', office: office.label, officeId: e[1], ...officeDates(q), house };
      if (goesOn(r, row, thisYear)) row.now = thisYear;
      if (office.years) {
        // The office of a state that came to the country later: a rule that ended before, or began after, is none.
        const y = reignYears(row);
        if (y && (y[1] < office.years[0] || y[0] > office.years[1])) { elsewhere = true; continue; }
        // With no year at all nothing says that the rule fell into those years (a prince of a house without a throne).
        if (!y && !row.fromd && !row.tod) continue;
        row.only = office.years;
      }
      out.push(row);
      // A statement with a date is sure. So is one with no date, unless the source gives the office loosely.
      if (!office.loose || hasYear(row) || row.fromd || row.tod) sure = true;
    } else if (e[0] === 'ruler_of' && rules.ruler_of.includes(e[1]) && !left(e[1])) {
      out.push({ person: r.id, kind: 'office', via: 'ruler_of', office: '', officeId: e[1], from: wholeYear(q.from), to: wholeYear(q.to), house });
      sure = true;
    }
  }
  for (const f of r.facts ?? []) {
    const v = String(f.v);
    const explicit = f.k === 'office' && rules.office_facts.includes(v);
    const generic = (f.k === 'office' || f.k === 'title') && rules.generic_offices.includes(v) && house !== undefined && !elsewhere;
    if ((!explicit && !generic) || left(v)) continue;
    out.push({ person: r.id, kind: 'office', via: 'fact', office: v, ...yearsOfAt(f.at), house });
    if (explicit) sure = true;
  }
  // A row with years says more than a row with no years: where the record gives years, only those rows count.
  // Two offices in the same years are one row.
  const dated = out.filter(hasYear);
  if (dated.length) {
    const byYears = new Map<string, Reign[]>();
    for (const x of dated) push(byYears, `${x.from}|${x.to}`, x);
    return [...byYears.values()].map(oneRow);
  }
  const doubt = !sure && rules.doubt.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(r.desc ?? ''));
  if (doubt) return [];
  if (out.length) return [oneRow(out)];
  // No office: a word of rule beside a ruling house.
  if (house === undefined || elsewhere) return [];
  const said = (r.facts ?? []).filter((f) => f.k === 'occupation' || f.k === 'title' || f.k === 'office').map((f) => String(f.v));
  if (said.some((v) => rules.consort.includes(v))) return [];
  const word = rules.words.find((w) => said.includes(w) && !left(w));
  return word ? [{ person: r.id, kind: 'word', via: 'fact', office: word, house }] : [];
}

/** The first year and the last year of a reign that has a year: an open side takes the other year. */
export function reignYears(x: Reign): [number, number] | undefined {
  const a = x.from ?? x.to;
  const b = x.to ?? x.now ?? x.from;
  if (a === undefined || b === undefined) return undefined;
  return a <= b ? [a, b] : [b, a];
}

/**
 * The years of a reign that count as rule over the country: the years of the record, cut to the years in which
 * the office is such a rule (`only`). A caliph of 953 to 975 whose state came to the country in 969 rules it from
 * 969 to 975.
 */
export function ruleYears(x: Reign): [number, number] | undefined {
  const y = reignYears(x);
  if (!y || !x.only) return y;
  const a = Math.max(y[0], x.only[0]);
  const b = Math.min(y[1], x.only[1]);
  return a <= b ? [a, b] : undefined;
}

/** The order of time for reigns that have years. */
export function byReign(a: Reign, b: Reign): number {
  const x = ruleYears(a)!;
  const y = ruleYears(b)!;
  return x[0] - y[0] || (a.dynasty ?? 99) - (b.dynasty ?? 99) || x[1] - y[1] || a.person.localeCompare(b.person);
}

/** The reigns with a year in the years from `a` to `b`. */
export function reignsIn(reigns: Reign[], a: number, b: number): Reign[] {
  return reigns.filter((x) => { const y = ruleYears(x); return y !== undefined && y[0] <= b && y[1] >= a; }).sort(byReign);
}

/**
 * The years of a reign in the words of its record: "1260 to 1277", "about 2570 BCE to about 2530 BCE" where the
 * source marks the years as approximate, "from 2014" where the record gives no end, "the 32nd century BCE" where
 * the source gives no year. Empty when the record gives no date of rule.
 */
export function reignWords(x: Reign): string {
  const about = x.circa ? 'about ' : '';
  const span = (a: string, b: string) => (a === b ? a : `${a} to ${b}`);
  if (x.from !== undefined && x.to !== undefined) {
    const [a, b] = x.from <= x.to ? [x.from, x.to] : [x.to, x.from];
    return span(`${about}${year(a)}`, `${about}${year(b)}`);
  }
  if (x.from !== undefined) return x.tod ? `${about}${year(x.from)} to ${date(x.tod)}` : `from ${about}${year(x.from)}`;
  if (x.to !== undefined) return x.fromd ? `${date(x.fromd)} to ${about}${year(x.to)}` : `until ${about}${year(x.to)}`;
  if (x.fromd && x.tod) return span(date(x.fromd), date(x.tod));
  if (x.fromd) return `from ${date(x.fromd)}`;
  return x.tod ? `until ${date(x.tod)}` : '';
}

/** The dates of a relation "held office" in words, from its qualifiers. Empty when the relation has no date. */
export function officeWords(q: Record<string, unknown> | undefined): string {
  return q ? reignWords({ person: '', kind: 'office', via: 'held_office', office: '', ...officeDates(q) }) : '';
}

/**
 * The years of a chapter that no other, shorter chapter takes. `chapterOf` gives the chapter of a year. The
 * result is a list of spans of whole years, first and last year included.
 */
export function ownYears(chapters: YearSpan[], id: string, chapterOf: (y: number) => string | undefined, lastYear: number): [number, number][] {
  const c = chapters.find((x) => x.id === id);
  if (!c) return [];
  const last = c.end === null ? lastYear : c.end - 1;
  // The chapter of a year can change only where a chapter starts or ends.
  const cuts = new Set<number>([c.start, last + 1]);
  for (const x of chapters) for (const y of [x.start, x.end]) if (y !== null && y > c.start && y <= last) cuts.add(y);
  const marks = [...cuts].sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < marks.length; i++) {
    const a = marks[i] === 0 ? 1 : marks[i];
    const b = marks[i + 1] - 1 === 0 ? -1 : marks[i + 1] - 1;
    if (a > b || chapterOf(a) !== id) continue;
    const prev = out[out.length - 1];
    if (prev && (prev[1] + 1 === a || (prev[1] === -1 && a === 1))) prev[1] = b; else out.push([a, b]);
  }
  return out;
}

/** The parts of the spans `own` that no reign covers. First and last year included; there is no year 0. */
export function gapsIn(own: [number, number][], reigns: Reign[]): [number, number][] {
  const covered = reigns.map(ruleYears).filter((y): y is [number, number] => y !== undefined).sort((p, q) => p[0] - q[0]);
  const next = (y: number) => (y === -1 ? 1 : y + 1);
  const before = (y: number) => (y === 1 ? -1 : y - 1);
  const out: [number, number][] = [];
  for (const [a, b] of own) {
    let at = a;
    for (const [f, t] of covered) {
      if (t < at) continue;
      if (f > b) break;
      if (f > at) out.push([at, before(f)]);
      at = Math.max(at, next(t));
      if (at > b) break;
    }
    if (at <= b) out.push([at, b]);
  }
  return out;
}

/** A span of years in words: "1258", "30 BCE to 54 CE". */
export function yearsWords(a: number, b: number): string {
  return a === b ? year(a) : `${year(a)} to ${year(b)}`;
}

export type RulerRow = { reign: Reign; gap?: undefined } | {
  gap: [number, number];
  /** The gap follows a rule of which the record gives the first year and no last year. */
  open?: true;
  reign?: undefined;
};
export type RulerChapter = {
  id: string;
  /** The reigns with years that begin in this chapter and the gaps of the chapter, in the order of time. */
  rows: RulerRow[];
  gaps: [number, number][];
  /** The rulers with no years of reign, by ruling house ('' where the record names none), in the order given. */
  undated: [string, Reign[]][];
};

/**
 * The rulers under their chapters. A reign with years stands under every chapter in whose own years it has a
 * year: a reign that crosses from one chapter into the next is in both. The rulers of a numbered dynasty stand under the
 * chapter of the dynasty (`houseOf`), for the sources give the first dynasties years that differ by a century: Den
 * belongs to the First Dynasty and to its chapter. A ruler with no years goes where `placeOf` says. A chapter with one reign or more also shows its gaps: the years of its own that no reign
 * covers. The list begins with the first reign that has years: the years before it are no gap. Reigns that
 * find no chapter are returned as `unplaced`.
 */
export function rulersByChapter(reigns: Reign[], chapters: YearSpan[], chapterOf: (y: number) => string | undefined,
  placeOf: (x: Reign) => string | undefined, lastYear: number, houseOf: (x: Reign) => string | undefined = () => undefined): { chapters: RulerChapter[]; unplaced: Reign[] } {
  const dated = reigns.filter((x) => ruleYears(x) !== undefined).sort(byReign);
  const begin = dated.length ? ruleYears(dated[0])![0] : Infinity;
  const known = new Set(chapters.map((c) => c.id));
  const undated = new Map<string, Map<string, Reign[]>>();
  const unplaced: Reign[] = [];
  for (const x of reigns) {
    if (ruleYears(x) !== undefined) continue;
    const id = placeOf(x);
    if (!id || !known.has(id)) { unplaced.push(x); continue; }
    let houses = undated.get(id);
    if (!houses) { houses = new Map(); undated.set(id, houses); }
    push(houses, x.house ?? '', x);
  }
  const placed = new Set<Reign>();
  const out: RulerChapter[] = [];
  for (const c of chapters) {
    const own = ownYears(chapters, c.id, chapterOf, lastYear);
    const here = dated.filter((x) => { const h = houseOf(x); if (h) return h === c.id; const [a, b] = ruleYears(x)!; return own.some(([p, q]) => a <= q && b >= p); });
    for (const x of here) placed.add(x);
    const gaps = here.length ? gapsIn(own, dated).filter((g) => g[0] > begin) : [];
    // A rule with a first year and no last year covers one year. The gap after it is marked: the page says that
    // the record gives no last year, and does not say that no record names a ruler.
    const openEnds = new Set(dated.filter((x) => x.from !== undefined && x.to === undefined && !x.tod).map((x) => ruleYears(x)![1]));
    const yearBefore = (y: number) => (y === 1 ? -1 : y - 1);
    const rows: RulerRow[] = [...here.map((reign) => ({ reign })),
      ...gaps.map((gap): RulerRow => (openEnds.has(yearBefore(gap[0])) ? { gap, open: true } : { gap }))];
    const first = (r: RulerRow) => (r.reign ? ruleYears(r.reign)![0] : r.gap[0]);
    rows.sort((p, q) => first(p) - first(q));
    out.push({ id: c.id, rows, gaps, undated: [...(undated.get(c.id) ?? [])] });
  }
  // A reign in years that belong to no chapter stands at the end of the page, with the rulers of no chapter.
  unplaced.unshift(...dated.filter((x) => !placed.has(x)));
  return { chapters: out, unplaced };
}

// ---------------------------------------------------------------------------------------------------------------
// Surprise me.

/** What the list needs of a record: its chapter, or the reach of a place. */
type Surprise = Item & { chapter?: string; reach?: string };

/**
 * The pages to which "Surprise me" can lead, in a fixed order. Each has a picture and something to read: an exhibit,
 * a record with an account, or a record of the first importance. Every chapter gives the same number at most, and so
 * does every reach for its places: without this rule two pages of three were of the time of the pharaohs. A record
 * with an account comes before one without, and the classes of a chapter take turns.
 */
export function surpriseList<T extends Surprise>(records: Iterable<T>, hasPicture: (r: T) => boolean, hasText: (r: T) => boolean, most = 8): T[] {
  const groups = new Map<string, T[]>();
  const out: T[] = [];
  for (const r of records) {
    if (!(r.imp === 1 || r.cls === 'story' || hasText(r)) || !hasPicture(r)) continue;
    if (r.cls === 'story') { out.push(r); continue; }
    const key = (r.cls === 'place' ? r.reach : r.chapter) ?? r.cls;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  for (const list of groups.values()) {
    const rank = (r: T) => (hasText(r) ? 0 : 4) + (r.imp ?? 3);
    list.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
    const queues = new Map<string, T[]>();
    for (const r of list) queues.set(r.cls, [...(queues.get(r.cls) ?? []), r]);
    const taken: T[] = [];
    while (taken.length < most && taken.length < list.length) {
      for (const q of queues.values()) if (q.length && taken.length < most) taken.push(q.shift()!);
    }
    out.push(...taken);
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}
