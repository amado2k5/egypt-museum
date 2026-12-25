// Statements of Wikidata that are true for the database and say nothing, or something wrong, to a visitor.
//
// "Part of: list of World Heritage in Danger" names a list and no thing. "Period: late modern period" says less than the
// date beside it. An institute has no height above the sea, a tale no occupation, a library no citizenship: such a row
// comes from a statement on the office, the author or the building of the subject. A single wrong statement is no
// matter for a rule: it stands in schema/record-fixes.json (`leftOut`) with its evidence.
import type { Fact } from './types.ts';

/** Facts that only some classes can have. A class that is not named here keeps every fact. */
const ONLY: Record<string, ReadonlySet<string>> = {
  occupation: new Set(['person', 'object']),
  citizenship: new Set(['person']),
  title: new Set(['person', 'object', 'work']),
  population: new Set(['place', 'state', 'group']),
  elevation: new Set(['place', 'monument']),
};
const LIST = /\blist\b/i;
/** The language of a country today, put on people of its past: Arabic came to Egypt with the conquest of 639–642. */
const LATER_LANGUAGE = /^(?:Egyptian |Modern Standard |Literary )?Arabic$/;
const BEFORE_ARABIC = 600;
/**
 * The wife of a king did not rule, and no more did the king's daughter who was the God's Wife of Amun: the source uses
 * one word for all of them, and its description tells them apart.
 */
const RULED = new Set(['queen regnant', 'female pharaoh', 'sovereign', 'king']);
const DID_NOT_RULE = /\bqueen consort\b|\bprincess\b.{0,20}\bpriest(?:ess)?\b/i;
/** Words for a public life of today, which the source puts on kings, their wives and their viziers. Its description names the few who had one. */
const OF_TODAY = new Set(['politician', 'statesperson']);
const BEFORE_CONQUEST = 641;
const PUBLIC_LIFE = /\b(?:politicians?|states(?:man|men|woman|person)|senators?|consuls?|dictator|triumvir|tribune|minister|prefect|governor|general|orator|usurper)\b/i;
const ANCIENT = /\bpharaoh\b|\bancient (?:Egyptian|Nubian)\b|\b(?:\w+(?:st|nd|rd|th)|[IVX]+) dynasty\b|\bKush\b|\bBCE?\b/i;
const NO_PERIOD = /one-year-period$|^(?:newest history|late modern period|contemporary history)$/;

/**
 * Why a fact is not printed, or nothing when it is. `lastYear` is the last year of a life that the record knows, and
 * `desc` the description of the source.
 */
export function oddFact(cls: string, fact: Pick<Fact, 'k' | 'v'>, lastYear?: number, desc?: string): string | undefined {
  const only = ONLY[fact.k];
  if (only && !only.has(cls)) return `${fact.k}: no ${cls} has one`;
  if (fact.k === 'part of' && LIST.test(String(fact.v))) return 'part of: a list and no thing';
  if (cls === 'person' && fact.k === 'language' && lastYear !== undefined && lastYear < BEFORE_ARABIC && LATER_LANGUAGE.test(String(fact.v))) return 'language: Arabic before the Arab conquest';
  if (cls === 'person' && desc !== undefined && RULED.has(String(fact.v)) && DID_NOT_RULE.test(desc)) return `${fact.v}: the source describes a queen consort, or a princess and priestess`;
  if (cls === 'person' && fact.k === 'occupation' && OF_TODAY.has(String(fact.v)) && !PUBLIC_LIFE.test(desc ?? '')
    && (lastYear !== undefined ? lastYear < BEFORE_CONQUEST : ANCIENT.test(desc ?? ''))) return `${fact.v}: a word of today for a person before 641`;
  if (fact.k === 'period' && NO_PERIOD.test(String(fact.v))) return 'period: words that say less than the date';
  return undefined;
}

/** A year that the source knows as a year, and not as a century or about. */
const SURE = new Set(['day', 'month', 'year']);
/** A statement on an office or a team that lies outside a life speaks of a namesake; a marriage is real and its year is not. */
const OF_A_NAMESAKE = new Set(['held_office', 'member_of']);
const LIFE = new Set([...OF_A_NAMESAKE, 'spouse_of']);

interface Day { y: number; p?: string }
type Statement = readonly [string, string, Record<string, unknown>?];

/**
 * Whether the first year of a statement lies outside the life of the person: 'statement' when all of it goes, 'year'
 * when only its years go. 'end' when it began in the life and its last year lies after the death: that year goes. One
 * year after the death is allowed, because two sources count the years in two ways.
 */
export function outsideLife(rel: Statement, start?: Day, end?: Day): 'statement' | 'year' | 'end' | undefined {
  const { from, to } = rel[2] ?? {};
  if (!LIFE.has(rel[0]) || typeof from !== 'number') return undefined;
  // Before our era one king has the years of two chronologies: that he "reigned after his death" says nothing.
  if (from < 0 || (start?.y ?? 0) < 0 || (end?.y ?? 0) < 0) return undefined;
  const before = start !== undefined && SURE.has(start.p ?? '') && from < start.y;
  const after = end !== undefined && SURE.has(end.p ?? '') && from > end.y + 1;
  // A wedding at nine years: the marriage stays, and one of the two years is wrong. A child can be a caliph, so an office stays.
  if (rel[0] === 'spouse_of' && start !== undefined && SURE.has(start.p ?? '') && from < start.y + 12) return 'year';
  if (!before && !after) return typeof to === 'number' && end !== undefined && SURE.has(end.p ?? '') && to > end.y + 1 ? 'end' : undefined;
  return OF_A_NAMESAKE.has(rel[0]) ? 'statement' : 'year';
}
