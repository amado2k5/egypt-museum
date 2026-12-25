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
const NO_PERIOD = /one-year-period$|^(?:newest history|late modern period|contemporary history)$/;

/** Why a fact is not printed, or nothing when it is. `lastYear` is the last year of a life that the record knows. */
export function oddFact(cls: string, fact: Pick<Fact, 'k' | 'v'>, lastYear?: number): string | undefined {
  const only = ONLY[fact.k];
  if (only && !only.has(cls)) return `${fact.k}: no ${cls} has one`;
  if (fact.k === 'part of' && LIST.test(String(fact.v))) return 'part of: a list and no thing';
  if (cls === 'person' && fact.k === 'language' && lastYear !== undefined && lastYear < BEFORE_ARABIC && LATER_LANGUAGE.test(String(fact.v))) return 'language: Arabic before the Arab conquest';
  if (fact.k === 'period' && NO_PERIOD.test(String(fact.v))) return 'period: words that say less than the date';
  return undefined;
}
