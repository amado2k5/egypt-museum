// The statements of rule of the stored Wikidata. `schema/rulers.json` lists the offices of rule over Egypt with
// their Wikidata ids; this module reads what one statement of an office says: the years, whether the source marks
// them as approximate, the jurisdiction, and who came before and after. The Wikidata tool and the islam.museum
// tool read statements through this module, so that a statement is carried over in one way.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chapterForYear, dateFromWikidata, shortDate } from './chronology.ts';
import { ROOT } from './paths.ts';
import type { DateV } from './types.ts';
import { best, quals, val, type WdEntity, type WdTime } from './wd.ts';

export type RuleOffice = { id: string; wikidata: string; label: string; of?: string[]; within?: string };
export type RuleFile = {
  offices: RuleOffice[];
  /** The states that a statement can name as its jurisdiction, for an office that names no country. */
  jurisdictions: { id: string; wikidata: string; label: string }[];
  /** The mark of an approximate date: a qualifier and the values of it that mean "about". */
  about_dates: { qualifier: string; values: { wikidata: string; label: string }[] };
};

export function ruleFile(): RuleFile {
  return JSON.parse(readFileSync(join(ROOT, 'schema', 'rulers.json'), 'utf8')) as RuleFile;
}

/** The qualifiers of a `held_office` relation that come from the dates of a statement. */
export type OfficeDates = {
  /** A year, where the source gives the date to the year, the month or the day. */
  from?: number;
  to?: number;
  /** A date that the source gives to the decade, the century or the millennium. It is no year and is kept whole. */
  fromd?: DateV;
  tod?: DateV;
  /** A moment at which the person held the office (P585), where the statement gives no first and no last date. */
  at?: number;
  atd?: DateV;
  /** True where the source marks the dates of the statement as approximate. */
  circa?: true;
};

const COARSE = new Set(['decade', 'century', 'millennium']);

/**
 * The date that the first statement of the first of these properties gives. A year, a month or a day that the source
 * marks as approximate (the qualifier P1480) is "about" that year. Where another statement of the same rank gives
 * another year, the date says so in its note: the War of Attrition begins in July 1967 and in March 1969.
 */
export function dateOf(e: WdEntity, about: Set<string>, ...props: string[]): DateV | undefined {
  for (const p of props) {
    const items = best(e, p);
    const d = dateFromWikidata(val<WdTime>(items[0]));
    if (!d) continue;
    const others = items.slice(1).map((x) => dateFromWikidata(val<WdTime>(x))).filter((x): x is DateV => x !== undefined && x.y !== d.y && !COARSE.has(x.p ?? ''));
    const note = others.length && !COARSE.has(d.p ?? '') ? `the source also gives ${[...new Set(others.map(shortDate))].slice(0, 3).join(' and ')}` : undefined;
    const q = quals(items[0]).P1480;
    const marks = q === undefined ? [] : Array.isArray(q) ? q : [q];
    const out: DateV = !COARSE.has(d.p ?? '') && marks.some((m) => typeof m === 'string' && about.has(m)) ? { y: d.y, p: 'circa' } : d;
    return note ? { ...out, note } : out;
  }
  return undefined;
}

/**
 * The chapter in which a person held an office for the most years; of two with the same number, the earlier. An
 * office with a first year only counts that year: the source does not say how long it was held. An office with a last
 * year only counts the year before it. A date to the decade or coarser is no year and does not count.
 */
export function chapterInOffice(list: OfficeDates[]): string | undefined {
  const years = new Set<number>();
  for (const s of list) {
    const from = s.from ?? s.at ?? (s.to !== undefined ? (s.to === 1 ? -1 : s.to - 1) : undefined);
    if (from === undefined) continue;
    const to = s.from !== undefined && s.to !== undefined ? s.to : from;
    if (to < from || to - from > 100) continue;
    // The year in which an office ends belongs to the one who comes after, where the office lasted longer.
    for (let y = from; y < to || y === from; y++) if (y !== 0) years.add(y);
  }
  const n = new Map<string, number>();
  for (const y of [...years].sort((a, b) => a - b)) {
    const c = chapterForYear(y)?.id;
    if (c) n.set(c, (n.get(c) ?? 0) + 1);
  }
  let found: string | undefined;
  for (const [c, k] of n) if (found === undefined || k > n.get(found)!) found = c;
  return found;
}

/**
 * The dates of one statement, never sharper than the source: a date to the day or the month gives its year; a
 * date to the decade or coarser is kept as a date with its precision and gives no year; `about` is the list of
 * the values of the qualifier P1480 that mean "about".
 */
export function officeDates(item: unknown, about: Set<string>): OfficeDates {
  const q = quals(item);
  const out: OfficeDates = {};
  const a = dateFromWikidata(q.P580 as WdTime | undefined);
  const b = dateFromWikidata(q.P582 as WdTime | undefined);
  if (a) { if (COARSE.has(a.p ?? '')) out.fromd = { y: a.y, p: a.p }; else out.from = a.y; }
  if (b) { if (COARSE.has(b.p ?? '')) out.tod = { y: b.y, p: b.p }; else out.to = b.y; }
  const c = a || b ? undefined : dateFromWikidata(q.P585 as WdTime | undefined);
  if (c) { if (COARSE.has(c.p ?? '')) out.atd = { y: c.y, p: c.p }; else out.at = c.y; }
  const marks = q.P1480 === undefined ? [] : Array.isArray(q.P1480) ? q.P1480 : [q.P1480];
  if ((a || b || c) && marks.some((m) => typeof m === 'string' && about.has(m))) out.circa = true;
  return out;
}

/** One statement that a person held an office (P39, position held, or P97, noble title). */
export type OfficeStatement = OfficeDates & {
  /** The Wikidata id of the office. */
  office: string;
  /** The Wikidata id of the jurisdiction that the statement names (P1001), if any. */
  of?: string;
  /** The Wikidata ids of the person before and of the person after in the office (P1365, P1366), if any. */
  replaces?: string;
  replacedBy?: string;
};

const isQ = (v: unknown): v is string => typeof v === 'string' && /^Q\d+$/.test(v);

/** Every statement of an office that the entity of a person holds, in the order of the source. */
export function officeStatements(e: WdEntity, about: Set<string>): OfficeStatement[] {
  const out: OfficeStatement[] = [];
  for (const p of ['P39', 'P97']) {
    for (const item of best(e, p)) {
      const office = val<unknown>(item);
      if (!isQ(office)) continue;
      const q = quals(item);
      out.push({
        office, ...officeDates(item, about),
        ...(isQ(q.P1001) ? { of: q.P1001 } : {}),
        ...(isQ(q.P1365) ? { replaces: q.P1365 } : {}),
        ...(isQ(q.P1366) ? { replacedBy: q.P1366 } : {}),
      });
    }
  }
  return out;
}

/**
 * The reading of the list of offices of rule. `isRule` says whether a statement is a statement of rule over
 * Egypt: its office is on the list, and where the office names no country ("Amir"), the statement names one of
 * the listed states as its jurisdiction.
 */
export function ruleReader(file: RuleFile = ruleFile()) {
  const byQ = new Map(file.offices.map((o) => [o.wikidata, o]));
  const jurisdiction = new Map(file.jurisdictions.map((j) => [j.wikidata, j.id]));
  const about = new Set(file.about_dates.values.map((v) => v.wikidata));
  const isRule = (s: OfficeStatement): boolean => {
    const o = byQ.get(s.office);
    if (!o) return false;
    if (!o.of) return true;
    const j = s.of ? jurisdiction.get(s.of) : undefined;
    return j !== undefined && o.of.includes(j);
  };
  return { byQ, offices: new Set(file.offices.map((o) => o.id)), jurisdiction, about, isRule };
}

/**
 * Whether the years of life of a record and of an entity can belong to one person. They contradict where both
 * give the year of birth or both give the year of death, and no such pair agrees within ten years: two sources
 * often differ by a few years on a date of the Middle Ages, and they do not differ by a century. A date to the
 * decade or coarser is not compared. Where nothing can be compared, nothing contradicts.
 */
export function samePerson(rec: { start?: DateV; end?: DateV } | undefined, ent: { born?: DateV; died?: DateV }): boolean {
  const y = (d?: DateV) => (d && !COARSE.has(d.p ?? '') ? d.y : undefined);
  const pairs = [[y(rec?.start), y(ent.born)], [y(rec?.end), y(ent.died)]]
    .filter((p): p is [number, number] => p[0] !== undefined && p[1] !== undefined);
  return pairs.length === 0 || pairs.some(([a, b]) => Math.abs(a - b) <= 10);
}

/**
 * Leaves out a statement with no date where the same office and the same jurisdiction has one with a date: the
 * source often gives "pharaoh" once as a position with years and once as a title with none.
 */
export function withoutBareRepeats<T extends OfficeDates & { office: string; of?: string }>(list: T[]): T[] {
  const dated = (s: OfficeDates) => [s.from, s.to, s.fromd, s.tod, s.at, s.atd].some((x) => x !== undefined);
  const key = (s: T) => `${s.office}|${s.of ?? ''}`;
  const has = new Set(list.filter(dated).map(key));
  const seen = new Set<string>();
  return list.filter((s) => {
    if (dated(s)) return true;
    if (has.has(key(s)) || seen.has(key(s))) return false;
    seen.add(key(s));
    return true;
  });
}
