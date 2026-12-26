// Step 2 of the Wikidata ingest: compact entities → records of people, monuments, events, works, states,
// deities, groups, topics, holders and objects. Every record of the class `place` belongs to the places ingest,
// which reads the same work file. Run this tool after `islam-museum.ts`: an entity that islam.museum already
// keeps (the same Wikidata id, or the same name and year of death) is not made twice.
//
//   node tools/ingest/wikidata.ts [--dry] [--new <file>]
//
// `--dry` writes nothing. `--new <file>` lists the records that the last run did not have.
import { addTies, tiesFile } from './lib/ties.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadFormer } from '../check/addresses.ts';
import { findBlocked } from '../safety/blocked.ts';
import { readOut } from '../safety/read-out.ts';
import { COARSE, activeText, addNote, chapterForDate, chaptersOfSpan, chapterForDynasty, chapterOfState, chaptersInText, chaptersOfDynasty, dateFromWikidata, endCannotBe, fitsDates, lifeCannotBe, longLife, sharperDate, shortDate, otherYearInDescription, periodChapters, signIsMissing, twoParents, withoutLifeYears, yearFor, yearsInName } from './lib/chronology.ts';
import { exampleEdges } from './lib/example-of.ts';
import { belongFile, belonging, egyptianPlaces } from './lib/belong.ts';
import { betterLine, fixesFile, formerIdsOfFixes } from './lib/fixes.ts';
import { loadDivisions, locate, kmToGovernorate } from './lib/geo.ts';
import { holderKind, inventoryKey } from './lib/holders.ts';
import { readJsonl, writeShards } from './lib/jsonl.ts';
import { labelFile, labelOnly, WIKIMEDIA_DESC } from './lib/labelonly.ts';
import { keepRules, typesFile, verdict } from './lib/leftout.ts';
import { tombNameIn } from './lib/tomb-name.ts';
import { measureFacts, readMeasures } from './lib/measures.ts';
import { doubtOf, isAdoption, parentMark } from './lib/kinship.ts';
import { oddFact, outsideLife } from './lib/odd-facts.ts';
import { notableWork } from './lib/notable.ts';
import { gapReader, gapsFile } from './lib/gaps.ts';
import { labelProblems, listedMark, loadMarks, NO_DEPICTION, wdMarks } from './lib/no-depiction.ts';
import { WORK } from './lib/paths.ts';
import { timeInDescription } from './lib/object-date.ts';
import { Registry } from './lib/registry.ts';
import { capital } from './lib/house-style.ts';
import { chapterInOffice, dateOf, describedAsNoKing, officeDates, officeStatements, ruleReader, samePerson } from './lib/rule.ts';
import { slugify } from './lib/slug.ts';
import { idsInTexts } from './lib/textids.ts';
import { stateFile, stateReader } from './lib/states.ts';
import { TOLD_APART, portLabel, tellApart } from './lib/tellapart.ts';
import type { DateV, Fact, Name, Rec, Rel, Src } from './lib/types.ts';
import { dynastyNumbers } from './objects/lib.ts';
import { isNoGenre, isValueKind, nativeName, ownMedium, titleOfALife, valueReader, valuesFile } from './lib/values.ts';
import { best, first, HARVESTED, ids, moreEntities, needQualifiers, quals, val, wdEntities, wdLabels, type WdEntity, type WdTime } from './lib/wd.ts';

const DRY = process.argv.includes('--dry');
const NEW_FILE = process.argv.includes('--new') ? process.argv[process.argv.indexOf('--new') + 1] : undefined;
// The statements of rule need the jurisdiction and the mark of an approximate date (see lib/rule.ts).
needQualifiers(['P1001', 'P1480']);
// The offices of rule over Egypt (schema/rulers.json). Each is a record of this tool, whatever its type in the
// source and whether its entity is in the stored file or only its label: a statement of such an office is then a
// relation `held_office` with its years, and not a fact that loses them, or nothing at all.
const RULE = ruleReader();
const ORDINALS: Record<string, number> = {};
['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth',
  'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth', 'Seventeenth', 'Eighteenth', 'Nineteenth', 'Twentieth',
  'Twenty-first', 'Twenty-second', 'Twenty-third', 'Twenty-fourth', 'Twenty-fifth', 'Twenty-sixth', 'Twenty-seventh',
  'Twenty-eighth', 'Twenty-ninth', 'Thirtieth', 'Thirty-first'].forEach((w, i) => { ORDINALS[w.toLowerCase()] = i + 1; });

const labels = wdLabels();
const FIXES = fixesFile();
// Records that exist already, by class, name and year, to find an entity that another source already keeps.
const existing = new Map<string, string>();
// The years of life of the people that another source keeps with a Wikidata id, to see a wrong id.
const lifeOf = new Map<string, { start?: DateV; end?: DateV }>();
// Objects that a museum's own records hold, by holder and accession number.
const atMuseum = new Map<string, string>();
const nameKey = (cls: string, label: string, y: number | undefined) => `${cls}|${slugify(label)}|${y ?? ''}`;
// The labels of the records of the other tools: a place that says which mosque is meant, and a label that is taken.
const labelAt = new Map<string, string>();
const takenLabels = new Set<string>();
const governorateOf = new Map<string, string>();
// The ids of the last run of this tool: an entity keeps its id when the table of types grows, and a new record
// takes a slug that is free (lesson `ingest-run-order`). The registry remembers them (`remember`).
const registry = Registry.load((rec) => {
  if (rec.prov.by === 'ingest/wikidata') return true;
  const cls = rec.id.slice(0, rec.id.indexOf('/'));
  labelAt.set(rec.id, rec.label);
  if (rec.kind === 'governorate' && rec.ext?.oad) governorateOf.set(rec.id, rec.ext.oad);
  if (TOLD_APART.has(cls) && !formerIdsOfFixes().has(rec.id)) takenLabels.add(`${cls}|${rec.label.toLowerCase()}`);
  if (cls === 'person' && rec.end) existing.set(nameKey(cls, rec.label, rec.end.y), rec.id);
  if (cls === 'person' && rec.ext?.wikidata) lifeOf.set(rec.id, { start: rec.start, end: rec.end });
  if (cls === 'object') {
    const n = rec.facts?.find((f) => f.k === 'accession number')?.v;
    for (const e of rec.rel ?? []) if (e[0] === 'held_by' && n) atMuseum.set(inventoryKey(e[1], String(n)), rec.id);
  }
  return false;
}, { remember: true });
const stats: Record<string, number> = {};
const bump = (k: string) => { stats[k] = (stats[k] ?? 0) + 1; };

// What is kept and what is left out: the tables of `schema/`, the museum's own caution and the hard block
// (lib/leftout.ts). The report tools/dev/left-out.ts asks the same rules.
const KEEPING = keepRules(labels);
// An entity that is the same thing as a record of another source that has no Wikidata id, or another id:
// `same` in schema/wikidata-types.json names the record. No second record is made, and a relation to the entity
// leads to that record.
// The record can also be one that this tool makes: two entities of the source for one mosque.
const SAME = new Map<string, { id: string; label: string }>((typesFile().same ?? []).map((row) => [row[0]!, { label: row[1]!, id: row[2]! }]));
// Every entity that the table names (`named`, `out`, `same`) is read back: the stored file must hold it under the
// label that the table gives (lesson `identifiers-from-tools`).
const NAMED_LABEL = new Map<string, string>([...(typesFile().named ?? []), ...(typesFile().out ?? []), ...(typesFile().same ?? [])].map((row) => [row[0]!, row[1]!]));
const namedSeen = new Set<string>();

// The people who are never shown (schema/no-depiction.json). Each statement of that list carries the label of
// its value; a label that the harvest gives otherwise stops the run, because a wrong identifier looks like a
// right one.
const MARKS = loadMarks();
{
  const wrong = labelProblems(MARKS, (q) => labels.get(q)?.en);
  if (wrong.length) throw new Error(`schema/no-depiction.json: ${wrong.join('; ')}`);
}
const neverShownWhy: { id: string; label: string; wikidata: string; why: string[] }[] = [];

// Property → predicate for edges whose target must be a record.
const EDGE: Record<string, string> = {
  P131: 'located_in', P276: 'located_in', P706: 'located_in', P19: 'born_in', P20: 'died_in', P119: 'buried_in',
  P22: 'child_of', P25: 'child_of', P26: 'spouse_of', P3373: 'sibling_of', P53: 'member_of', P1038: 'relative_of',
  P84: 'designed_by', P112: 'founded_by', P88: 'commissioned_by', P138: 'named_after', P361: 'part_of',
  P155: 'follows', P1365: 'successor_of', P50: 'written_by', P57: 'directed_by', P58: 'written_by', P86: 'composed_by',
  P161: 'features', P921: 'about', P180: 'depicts', P195: 'held_by', P189: 'found_at', P710: 'had_participant',
  P1344: 'participated_in', P607: 'participated_in', P69: 'educated_at', P463: 'member_of', P102: 'member_of',
  P54: 'member_of', P800: 'author_of', P737: 'influenced_by', P1066: 'student_of', P551: 'lived_in', P937: 'worked_in',
  P159: 'located_in', P740: 'founded_in', P1376: 'capital_of', P39: 'held_office', P97: 'held_office',
};

type Kept = { e: WdEntity; cls: string; kind: string; imp: 1 | 2 | 3 };
const kept: Kept[] = [];
const labelOf = (q: string): string | undefined => labels.get(q)?.en;
// The harvest of labels holds the entities that are not stored. A stored entity that gets no record of its own (an office, a faculty,
// a town abroad) is still the value of a statement, and its label is told as a fact: without this map "ambassador of Hungary to Egypt"
// was missing on the page of the ambassador, and nothing there named Egypt. An entity that the hard block or the caution took out is
// not in it.
const nameOnly = new Map<string, string>();
const WORDS = new Map(fixesFile().words.map((row) => [row[0]!, row]));
const SILENT = /content-safety|caution|left out on purpose/;
// An entity that was fetched because the harvest did not take it (schema/wikidata-more.json) names Egypt in none of
// its statements: the Gulf War has articles in 115 languages, and it is no main event of the history of Egypt.
const MORE = new Set(moreEntities().map((row) => row[0]!));
// An account may be written before its record is made. The fourth field of a row is then the id that the account has.
const GIVEN_ID = new Map(moreEntities().filter((row) => row[3]).map((row) => [row[0]!, row[3]!]));
const importance = (e: WdEntity): 1 | 2 | 3 => (e.nsl >= 40 && !MORE.has(e.q) ? 1 : e.nsl >= 10 ? 2 : 3);
const push = <K, V>(m: Map<K, V[]>, k: K, v: V): void => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
// The offices of rule that are in the stored file, and what the statements of rule of other people say about a
// person: "replaced by" on the statement of the one before is "successor of" on the record of the one after.
const officeInFile = new Set<string>();
const cameAfter = new Map<string, { before: string; office: string }[]>();
// An entity whose Wikidata id stands on the record of another person: another source keeps the id, and the years
// of life contradict (lib/rule.ts). No relation of this tool points to that record through this entity.
const notSame = new Set<string>();
const GAPS = gapReader(gapsFile());
/** The entities that are a place: tools/ingest/places.ts keeps them. */
const atPlaces = new Set<string>();
const entityOf = new Map<string, WdEntity>();
// The ids of the stored entities, and by which properties the kept records name an entity that is not stored
// (lib/labelonly.ts). "Child" makes no relation of its own: for a child that is known by its label only, the
// statement of the parent gives the relation.
const storedIds = new Set<string>();
const ONE_PERSON = new Set(fixesFile().onePerson.map((row) => row[1]));
const namedBy = new Map<string, Set<string>>();
const childOf = new Map<string, { parent: string }[]>();
/** "child|parent" → the word of doubt on the statement "child" of the parent (lib/kinship.ts). */
const childDoubt = new Map<string, string>();
const fromLabel = new Set<string>();
const NAMING = [...Object.keys(EDGE), 'P40', 'P1366'];
// An event, a person, a group, a work or a subject has a record when one line can say what it has to do with Egypt
// (lib/belong.ts), and it is of the first importance when that line is about the thing itself.
const BELONG = belonging(belongFile(), wdEntities(), (q) => labels.get(q), egyptianPlaces(), RULE.byQ);
const BELONGING = new Set(Object.keys(belongFile().statements));
const foreign: string[] = [];
// Which entities are states, dynasties or times of Egypt is a list made by hand; an entity that is not on it stops the run.
const STATES = stateReader(stateFile(), new Set([...SAME.keys(), ...labelFile().same.map((r) => r[0]!)]));

for (const e of wdEntities()) {
  storedIds.add(e.q);
  const words = WORDS.get(e.q);
  if (words && words[1] !== e.en) throw new Error(`schema/record-fixes.json (words) expects the label "${words[1]}" for ${e.q}; the stored file has "${e.en}"`);
  const expected = NAMED_LABEL.get(e.q);
  if (expected !== undefined) {
    if (e.en !== expected) throw new Error(`schema/wikidata-types.json expects the label "${expected}" for ${e.q}; the stored file has "${e.en}"`);
    namedSeen.add(e.q);
  }
  const office = RULE.byQ.get(e.q);
  if (office) {
    if (capital('topic', e.en ?? '') !== office.label) throw new Error(`schema/rulers.json expects the label "${office.label}" for ${e.q}; the stored file has "${e.en}"`);
    officeInFile.add(e.q);
    kept.push({ e, cls: 'topic', kind: 'office', imp: importance(e) });
    bump('office of rule (schema/rulers.json): a record from its entity');
    continue;
  }
  if (ids(e, 'P31').includes('Q5')) {
    const other = registry.lookup([`wikidata:${e.q}`]);
    if (other && lifeOf.has(other) && !ONE_PERSON.has(e.q) && !samePerson(lifeOf.get(other), { born: dateFromWikidata(first<WdTime>(e, 'P569')), died: dateFromWikidata(first<WdTime>(e, 'P570')) })) {
      notSame.add(e.q);
      bump('another source keeps the Wikidata id on the record of another person (the years of life contradict): no relation points to it');
      console.log(`  ${other} carries the Wikidata id ${e.q}, "${e.en}"${e.den ? ` (${e.den})` : ''}: the years of life contradict`);
    }
    for (const st of officeStatements(e, RULE.about)) {
      if (st.replacedBy && st.replacedBy !== e.q && RULE.isRule(st)) push(cameAfter, st.replacedBy, { before: e.q, office: st.office });
    }
  }
  const v = verdict(e, KEEPING);
  if (e.en && (v.keep || !SILENT.test(v.reason))) nameOnly.set(e.q, WORDS.get(e.q)?.[2] ?? e.en);
  if (!v.keep) { bump(v.reason); if (v.why === 'type not in the table' && !registry.lookup([`wikidata:${e.q}`])) GAPS.meet(e); continue; }
  if (v.cls === 'place') { atPlaces.add(e.q); bump('left to the places ingest'); continue; }
  if (v.cls === 'state' && !STATES.has(e)) { bump('skip: no state of the list (schema/states.json, out)'); continue; }
  if (BELONGING.has(v.cls) && !BELONG.why(e, v.cls)) {
    bump(`skip: nothing ties it to Egypt (schema/belong.json): ${v.cls}`);
    foreign.push(`${e.q}\t${v.cls}\t${e.en}\t${e.den ?? ''}`);
    continue;
  }
  const about = !BELONGING.has(v.cls) || v.cls === 'person' || BELONG.central(e, v.cls);
  kept.push({ e, cls: v.cls, kind: v.kind, imp: importance(e) === 1 && (!about || v.kind === 'accident') ? 2 : importance(e) });
  entityOf.set(e.q, e);
  for (const p of NAMING) for (const q of ids(e, p)) (namedBy.get(q) ?? namedBy.set(q, new Set()).get(q)!).add(p);
  for (const q of ids(e, 'P40')) push(childOf, q, { parent: e.q });
  for (const x of e.c.P40 ?? []) { const word = doubtOf(quals(x)); if (word) childDoubt.set(`${val<unknown>(x)}|${e.q}`, word); }
}
{ const idle = BELONG.unused(); if (idle.length) throw new Error(`schema/belong.json names ${idle.join(', ')}, and the harvest keeps no such event, person or subject`); }
for (const q of NAMED_LABEL.keys()) if (!namedSeen.has(q)) throw new Error(`schema/wikidata-types.json names ${q}, and the stored file has no such entity`);
// An office of rule whose entity is not in the stored file: the harvest of labels holds its label and its
// description, and the record says no more than these.
for (const office of RULE.byQ.values()) {
  if (officeInFile.has(office.wikidata)) continue;
  const l = labels.get(office.wikidata);
  if (!l || capital('topic', l.en ?? '') !== office.label) throw new Error(`schema/rulers.json expects the label "${office.label}" for ${office.wikidata}; the harvest of labels has "${l?.en}"`);
  if (findBlocked([l.en, l.ar, l.den].filter(Boolean).join(' \n ')).length) throw new Error(`The office ${office.wikidata} names a listed organisation`);
  const den = l.den && !WIKIMEDIA_DESC.test(l.den) ? l.den : undefined;
  kept.push({ e: { q: office.wikidata, en: l.en, ar: l.ar, den, sl: {}, nsl: 0, c: {} }, cls: 'topic', kind: 'office', imp: 3 });
  bump('office of rule (schema/rulers.json): a record from its label, the entity is not in the stored file');
}
// The other subjects that only the harvest of labels holds (schema/label-records.json). A place of that table
// belongs to the places tool.
const LABELS = labelFile();
for (const r of labelOnly(LABELS, labels, storedIds, namedBy, KEEPING)) {
  if (r.cls === 'place' || RULE.byQ.has(r.e.q)) continue;
  if (r.cls === 'state' && !STATES.has(r.e)) { bump('skip: no state of the list (schema/states.json, out)'); continue; }
  kept.push({ e: r.e, cls: r.cls, kind: r.kind, imp: r.how === 'row' ? 2 : 3 });
  fromLabel.add(r.e.q);
  bump(`record from the harvest of labels, by a ${r.how} of schema/label-records.json: ${r.cls}`);
}

{ const news = STATES.unknown(); if (news.length) throw new Error(`the harvest has ${news.length} states that schema/states.json does not know; read each and give it a row:\n  ${news.join('\n  ')}`); }

// A subject of Egypt that many languages write about does not fall out without a word.
{ const news = GAPS.unknown(); if (news.length) throw new Error(`${news.length} well-known subjects of Egypt have no class; give each a row in schema/wikidata-types.json (named), or a reason in schema/gaps.json (left):\n  ${news.join('\n  ')}`); }

/** The records that a page or a guide of the search names. */
const inTexts = idsInTexts();
// An office that nobody in the museum held, or one person only, is a fact on the page of that person and no subject of its own: 47 pages
// were offices of ambassadors with one link or none.
{
  const holders = new Map<string, Set<string>>();
  const people = new Set(kept.filter((k) => k.cls === 'person').map((k) => k.e.q));
  for (const e of wdEntities()) {
    if (!people.has(e.q) && !(ids(e, 'P31').includes('Q5') && !notSame.has(e.q) && registry.lookup([`wikidata:${e.q}`]))) continue;
    for (const q of ids(e, 'P39')) (holders.get(q) ?? holders.set(q, new Set()).get(q)!).add(e.q);
  }
  for (let i = kept.length - 1; i >= 0; i--) {
    const k = kept[i]!;
    if (k.cls !== 'topic' || k.kind !== 'office' || RULE.byQ.has(k.e.q) || (holders.get(k.e.q)?.size ?? 0) > 1) continue;
    // A title of ancient Egypt and an office with articles in five languages is a subject, also when no holder is in the harvest.
    if (k.e.nsl >= 5 || /ancient egypt|high priest/i.test(`${k.e.en} ${k.e.den ?? ''}`)) continue;
    // An office that an account or a guide names keeps its page (Viceroy of Kush).
    if (inTexts.has(registry.formerId(`wikidata:${k.e.q}`) ?? '')) continue;
    kept.splice(i, 1);
    entityOf.delete(k.e.q);
    bump('skip: an office that fewer than two people of the museum held (a fact on the page of the holder)');
  }
}

// Mint ids: the most prominent entity gets the plain slug.
kept.sort((a, b) => a.imp - b.imp || b.e.nsl - a.e.nsl || Number(a.e.q.slice(1)) - Number(b.e.q.slice(1)));
const idOf = new Map<string, string>();
const mine = new Set<string>();
function yearTag(d: DateV | undefined): string | undefined {
  return d ? (d.y < 0 ? `${-d.y}-bce` : `${d.y}`) : undefined;
}
// An office of rule has the id that schema/rulers.json gives it: the islam.museum tool writes relations to that
// id, and it runs before this tool.
for (const k of kept) {
  const office = RULE.byQ.get(k.e.q);
  if (!office) continue;
  const key = `wikidata:${k.e.q}`;
  const known = registry.lookup([key]);
  if (known) throw new Error(`The office of rule ${k.e.q} is kept by another tool as ${known}; schema/rulers.json gives it the id ${office.id}`);
  if (registry.has(office.id)) throw new Error(`schema/rulers.json gives ${k.e.q} the id ${office.id}, and another record has that id`);
  registry.claim(office.id, [key]);
  idOf.set(k.e.q, office.id);
  mine.add(k.e.q);
}
for (const k of kept) {
  if (RULE.byQ.has(k.e.q)) continue;
  const key = `wikidata:${k.e.q}`;
  if (SAME.has(k.e.q)) continue;
  const known = registry.lookup([key]);
  if (known) { idOf.set(k.e.q, known); bump('already kept by another source (same Wikidata id)'); continue; }
  // Wikidata has two items for some objects ("50.85" at the Met is the Metternich Stela in one of them), and the
  // museum's record names one. The other goes as well, once that record carries its id as an alias.
  const number = k.cls === 'object' ? first<unknown>(k.e, 'P217') : undefined;
  if (typeof number === 'string') {
    const former = registry.formerId(key);
    const at = ids(k.e, 'P195').map((q) => registry.lookup([`wikidata:${q}`])).filter((h): h is string => !!h)
      .map((h) => atMuseum.get(inventoryKey(h, number))).find((id) => !!id);
    if (at && (!former || registry.isAlias(former))) { idOf.set(k.e.q, at); bump('already kept by the museum (same holder and inventory number)'); continue; }
  }
  // A record with another label than its source has gets its id from that label. An id that is given stays (registry.mint).
  const base = slugify(FIXES.labels.find((r) => r[0] === k.e.q)?.[2] ?? k.e.en!);
  if (!base) { bump('skip: label gives no slug'); continue; }
  const born = dateFromWikidata(first<WdTime>(k.e, 'P569'));
  const died = dateFromWikidata(first<WdTime>(k.e, 'P570'));
  const twin = k.cls === 'person' && died && !registry.formerId(key) ? existing.get(nameKey('person', k.e.en!, died.y)) : undefined;
  if (twin) { idOf.set(k.e.q, twin); bump('already kept by another source (same name and year of death)'); continue; }
  const q = k.e.q.toLowerCase();
  const cands = k.cls === 'person'
    ? [base, yearTag(born) && `${base}-${yearTag(born)}`, yearTag(died) && `${base}-d-${yearTag(died)}`, `${base}-${q}`]
    : [base, `${base}-${k.kind}`, `${base}-${q}`];
  const given = GIVEN_ID.get(k.e.q);
  if (given && !given.startsWith(`${k.cls}/`)) throw new Error(`schema/wikidata-more.json gives ${k.e.q} the id ${given}, and its class is ${k.cls}`);
  const id = registry.mint(k.cls, [given?.slice(k.cls.length + 1), ...cands].filter((x): x is string => Boolean(x)), [key]);
  if (given && id !== given) throw new Error(`schema/wikidata-more.json gives ${k.e.q} the id ${given}, and the record got ${id}`);
  idOf.set(k.e.q, id);
  mine.add(k.e.q);
}
for (const k of kept) {
  const same = SAME.get(k.e.q);
  if (!same) continue;
  if (k.e.en !== same.label) throw new Error(`schema/wikidata-types.json (same) expects the label "${same.label}" for ${k.e.q}; the stored file has "${k.e.en}"`);
  if (!registry.has(same.id) || formerIdsOfFixes().has(same.id)) throw new Error(`schema/wikidata-types.json (same) joins ${k.e.q} to ${same.id}, and no record has that id`);
  idOf.set(k.e.q, same.id);
  bump('one thing with another record (a join by name, schema/wikidata-types.json)');
}
for (const [q, , id] of LABELS.same) {
  if (!registry.has(id!)) throw new Error(`schema/label-records.json (same) joins ${q} to ${id}, and no record of another source has that id`);
  if (!idOf.has(q!)) idOf.set(q!, id!);
}
const kindOfQ = new Map(kept.map((k) => [k.e.q, k.kind]));
const TOMB_KINDS = new Set(['tomb', 'mausoleum', 'pyramid', 'necropolis', 'cemetery']);
// The source gives this church as the residence of the popes from the first century to the tenth, and says of the building
// neither when it was built nor what stood there before.
const ST_MARK_ALEXANDRIA = 'Q1581553';
const resolve = (q: string): string | undefined => (notSame.has(q) ? undefined : idOf.get(q) ?? registry.lookup([`wikidata:${q}`]));

// The museums, the libraries and the collections that hold an object of this museum and have no record yet. Most
// are abroad and not in the harvest (the Louvre), and some museums of Egypt have a type that the type table does
// not map (the Egyptian Museum in Cairo). Each gets a record, so that an object names where it is now. The
// collection of the object (P195) always counts; its location (P276) only when it is a museum or a library and
// the object has no collection: a temple or a square where a statue stands is a place, and no holder.
const wantedHolders = new Map<string, boolean>();
for (const k of kept) {
  if (k.cls !== 'object' || !mine.has(k.e.q)) continue;
  const qs = (p: string) => best(k.e, p).map((x) => val<unknown>(x)).filter((q): q is string => typeof q === 'string' && /^Q\d+$/.test(q));
  const held = qs('P195');
  for (const q of held) if (!resolve(q)) wantedHolders.set(q, true);
  if (held.length === 0) for (const q of qs('P276')) if (!resolve(q) && !wantedHolders.has(q)) wantedHolders.set(q, false);
}
const inHarvest = new Map<string, WdEntity>();
for (const e of wdEntities()) if (wantedHolders.has(e.q)) inHarvest.set(e.q, e);
const smallHolders: Rec[] = [];
for (const [q, isCollection] of [...wantedHolders].sort((a, b) => Number(a[0].slice(1)) - Number(b[0].slice(1)))) {
  const e = inHarvest.get(q);
  const l = labels.get(q);
  const label = e?.en ?? l?.en;
  if (!label || /^Q\d+$/.test(label) || !slugify(label)) { if (isCollection) bump('holders: the collection has no English label'); continue; }
  if (KEEPING.blockedRefs.has(q) || findBlocked([label, e?.den ?? l?.den].filter(Boolean).join(' \n ')).length) { bump('holders: content-safety'); continue; }
  const types = (e ? ids(e, 'P31') : l?.P31 ?? []).map((t) => labelOf(t) ?? '').filter(Boolean);
  // A collector or a diocese is an owner. The object keeps its name in the fact "collection", and gets no holder.
  const kind = holderKind(label, types);
  if (!kind) { if (isCollection) bump('holders: the collection is no museum, library or collection by its words'); continue; }
  const id = registry.mint('holder', [slugify(label), `${slugify(label)}-${q.toLowerCase()}`], [`wikidata:${q}`]);
  idOf.set(q, id);
  if (e) { kept.push({ e, cls: 'holder', kind, imp: e.nsl >= 10 ? 2 : 3 }); mine.add(q); }
  else {
    const desc = l?.den ? l.den.charAt(0).toUpperCase() + l.den.slice(1) : undefined;
    smallHolders.push({
      id, kind, label, names: l?.ar && /\p{Script=Arabic}/u.test(l.ar) ? [{ t: l.ar, lang: 'ar', s: 0 }] : [], desc, ext: { wikidata: q },
      src: [{ id: 'source/wikidata', loc: q, url: `https://www.wikidata.org/wiki/${q}`, at: HARVESTED }],
      prov: { by: 'ingest/wikidata', v: 1 }, imp: 3,
    });
  }
  bump('holders: made for a museum, a library or a collection that holds an object');
}

// Property → fact key, for values that are shown by their label when the target is not a record.
const EGYPT = 'Q79';
/** The statements of a person that can name Egypt as a whole. */
const TIES = new Set(['P27', 'P19', 'P20', 'P119']);
const FACT: Record<string, string> = {
  P106: 'occupation', P27: 'citizenship', P1412: 'language', P136: 'genre', P364: 'language', P407: 'language',
  P186: 'material', P149: 'style', P1435: 'heritage status', P2596: 'culture', P2348: 'period', P641: 'sport',
  P166: 'award', P39: 'office', P97: 'title', P195: 'collection', P189: 'found at', P69: 'educated at',
  P131: 'located in', P276: 'location', P19: 'born in', P20: 'died in', P119: 'buried in', P53: 'family',
  P84: 'architect', P112: 'founder', P88: 'commissioned by', P50: 'author', P57: 'director', P86: 'composer',
  P108: 'employer', P170: 'creator', P463: 'member of', P138: 'named after', P361: 'part of', P206: 'beside',
};
// The points of Pleiades: the Pleiades id that Wikidata states belongs to the record only when the two points are
// within 10 km of each other, as in the places tool (decision D121). "Semna" in Nubia bore the id of a Semna in the
// Eastern Desert, 550 km away.
const pleiadesPoint = new Map<string, [number, number]>();
const pleiadesTitle = new Map<string, string>();
const pleiadesDesc = new Map<string, string>();
for (const p of readJsonl<{ id: string; title: string; desc?: string; lat: number; lon: number }>(join(WORK, 'places', 'pleiades.jsonl'))) {
  pleiadesPoint.set(p.id, [p.lat, p.lon]);
  pleiadesTitle.set(p.id, p.title);
  if (p.desc) pleiadesDesc.set(p.id, p.desc);
}
// The repairs of single records (schema/record-fixes.json). Each names the label of the source, and it is read back.
const rowOf = (rows: string[][]) => new Map(rows.map((row) => [row[0]!, row]));
const LABEL = rowOf(FIXES.labels);
const DESC = rowOf(FIXES.descs);
const PLEIADES = rowOf(FIXES.pleiadesOf);
const DATES = new Map(FIXES.dates.filter((d) => d.wikidata).map((d) => [d.wikidata!, d]));
const fixed = new Set<string>();
const useFix = (what: string, q: string, label: string, e: WdEntity): void => {
  if (e.en !== label) throw new Error(`schema/record-fixes.json (${what}) expects the label "${label}" for ${q}; the stored file has "${e.en}"`);
  fixed.add(`${what} ${q}`);
};
// The dynasty of a person, by the number in the name of the house (P53), and the chapters of that dynasty.
const dynastyNumber = (label: string | undefined): number | undefined => {
  const m = /^(.+?) Dynasty of Egypt$/i.exec(label ?? '');
  return m ? ORDINALS[m[1]!.toLowerCase()] : undefined;
};
const dynastyOf = (e: WdEntity): number | undefined => ids(e, 'P53').map((q) => dynastyNumber(labelOf(q) ?? entityOf.get(q)?.en)).find((n) => n !== undefined);
/** The chapter of a dynasty. Of the two chapters of Dynasty 11 the one that the years give, and else the first. */
const chapterOfHouse = (n: number, byYears: string | undefined): string | undefined => {
  const all = chaptersOfDynasty(n).map((c) => c.id);
  return byYears && all.includes(byYears) ? byYears : all[0];
};
const AREA_UNITS = new Set(['km²', 'm²', 'ha', 'feddan', 'acres', 'sq mi']);
const kmApart = (a: [number, number], b: [number, number]): number => {
  const r = Math.PI / 180;
  const h = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const EDGE_QUALS: Record<string, string> = { P580: 'from', P582: 'to', P585: 'at', P1545: 'ordinal' };

// A building of Egypt and the unit that it stands in. The source sometimes names a governorate that is far from the
// point that it gives (the pyramid of Ahmose in Matruh, 427 km away): then the point is right, because the pictures and
// the maps show it, and the governorate is left out. A building with a point and no unit gets the district by the
// district polygons, as the places tool does it for the points of Pleiades.
const FAR_FROM_UNIT_KM = 40;
const divisions = loadDivisions();
function rightPlaces(id: string, geo: [number, number], rel: Rel[], src: Src[]): Rel[] {
  const kept = rel.filter(([p, to]) => {
    const oad = p === 'located_in' ? governorateOf.get(to) : undefined;
    if (!oad) return true;
    const far = kmToGovernorate(geo[0], geo[1], oad, divisions);
    if (far <= FAR_FROM_UNIT_KM || !Number.isFinite(far)) return true;
    console.log(`  ${id}: the governorate ${to} is ${far.toFixed(0)} km from the point of the source, left out`);
    bump('a governorate more than 40 km from the point of the building, left out');
    return false;
  });
  if (kept.some(([p, to]) => p === 'located_in' && to.startsWith('place/')) || kept.some(([p]) => p === 'part_of' || p === 'located_in')) return kept;
  const at = locate(geo[0], geo[1], divisions);
  const district = at && registry.lookup([`oad:${at.district}`]);
  if (!at || !district) return kept;
  const s = src.push({ id: 'source/geoboundaries', loc: `EGY ADM2, ${at.district}`, url: 'https://www.geoboundaries.org/', at: HARVESTED }) - 1;
  bump('a building with a point and no place: the district from the polygons');
  return [...kept, ['located_in', district, { s, by: 'position' }]];
}

const measures = readMeasures();
const VALUES = valueReader(valuesFile());
function build(k: Kept, id: string): Rec {
  let e = k.e;
  const names: Name[] = [];
  const relabel = LABEL.get(e.q);
  if (relabel) useFix('labels', e.q, relabel[1]!, e);
  const label = k.kind === 'port' && /^port in /i.test(e.den ?? '') ? portLabel(relabel?.[2] ?? e.en!) : relabel?.[2] ?? e.en!;
  // The Arabic label of a person can be the title of an article about the life or the death: it is no name.
  if (k.cls === 'person') {
    for (const n of [e.ar, ...(e.aar ?? [])]) if (n && titleOfALife(n)) bump('names: an Arabic name of a person that is a title ("the killing of …"), left out');
    const [first, ...more] = [e.ar, ...(e.aar ?? [])].filter((n): n is string => n !== undefined && !titleOfALife(n));
    e = { ...e, ar: first, aar: more };
  }
  // A name stands as Arabic only when it is written in Arabic letters. The Arabic field of Wikidata also holds
  // Latin text ("Hizb Misr El-Fatah", "TT1") and, for the gold dinar, Japanese.
  const arabic = (t: string) => /\p{Script=Arabic}/u.test(t);
  // The first Arabic name is the title of the Arabic page: a label row can give that one too.
  if (relabel?.[4]) names.push({ t: relabel[4], lang: 'ar' });
  if (e.ar && arabic(e.ar) && e.ar !== relabel?.[4]) names.push({ t: e.ar, lang: 'ar', ...(relabel?.[4] ? { type: 'variant' as const } : {}), s: 0 });
  // The label of the source stays among the names of a record that has another label (schema/record-fixes.json), when the
  // new label does not hold it: "Moses" says nothing beside "Moses, bishop of Awsim", and stands for a prophet. A label of
  // more than 80 letters is a sentence about the thing, not a name.
  for (const a of [...(relabel && e.en!.length <= 80 && !label.includes(e.en!) && !(k.cls === 'person' && titleOfALife(e.en!)) ? [e.en!] : []), ...(e.aen ?? []).slice(0, 8)]) if (a !== label && !names.some((n) => n.t === a)) names.push({ t: a, lang: 'en', type: 'variant', s: 0 });
  for (const a of [e.ar, ...(e.aar ?? []).slice(0, 4)]) {
    if (!a || names.some((n) => n.t === a)) continue;
    if (arabic(a)) names.push({ t: a, lang: 'ar', type: 'variant', s: 0 });
    else if (/^[\p{Script=Latin}\P{L}]+$/u.test(a) && /\p{L}/u.test(a)) { if (a !== label) names.push({ t: a, lang: 'und-Latn', type: 'variant', s: 0 }); }
    else bump('names: neither Arabic nor Latin letters in the Arabic field');
  }
  for (const p of ['P1705', 'P1559', 'P1448']) {
    for (const item of e.c[p] ?? []) {
      const v = val<{ mt?: string; l?: string }>(item);
      if (v?.mt && v.l && !names.some((n) => n.t === v.mt) && v.mt !== e.en) names.push({ t: v.mt, ...nativeName(k.cls, v.mt, v.l), s: 0 });
    }
  }
  // "TT263" says nothing, and the category of its pictures is "Tomb of Piay TT263": the source names the owner there only.
  const tomb = k.cls === 'monument' ? tombNameIn(label, first<string>(e, 'P373')) : undefined;
  if (tomb && !names.some((n) => n.t === tomb)) { names.push({ t: tomb, lang: 'en', type: 'variant', s: 0 }); bump('a numbered tomb: the name of the owner from the category of its pictures'); }
  const bookNames = FIXES.names.filter((row) => row.wikidata === e.q);
  const hiero = (e.c.P7383 ?? []).map((x) => val<string>(x)).filter((x) => typeof x === 'string');

  let start: DateV | undefined;
  let end: DateV | undefined;
  const at = (...props: string[]) => dateOf(e, RULE.about, ...props);
  const src: Src[] = [{ id: 'source/wikidata', loc: e.q, url: `https://www.wikidata.org/wiki/${e.q}`, at: HARVESTED }];
  if (k.cls === 'person') {
    start = at('P569');
    end = at('P570');
    // "Ancient Egyptian high priest", who died in 1259: the source lost the minus of the year. The museum does not
    // put it back by guessing, and leaves the date out.
    if (signIsMissing(e.den, start, end)) { start = undefined; end = undefined; bump('dates: a person of ancient Egypt with a year of the Middle Ages or later (a lost minus), left out'); }
    const wrong = lifeCannotBe(start, end);
    if (wrong) {
      start = undefined;
      if (wrong === 'both') end = undefined;
      bump(wrong === 'both' ? 'dates: a life of more than 130 years, both dates left out' : 'dates: a birth in a year of two digits, left out');
    }
  } else if (k.cls === 'work') {
    // The first of the two years: a text of the Old Kingdom is not as young as its first edition.
    const [made, published] = [at('P571'), at('P577')];
    start = made && published ? (made.y <= published.y ? made : published) : made ?? published;
  } else {
    // The date of a discovery (P575) is the date of the event and not the age of the tomb that was found.
    start = at('P571', 'P580', 'P585', ...(k.cls === 'event' ? ['P575'] : []));
    end = at('P576', 'P582');
  }
  // The description of an object can hold its period and both years, where the date field has the first year alone.
  const told = k.cls === 'object' ? timeInDescription(e.den) : undefined;
  if (told?.span.start && told.span.end && (!start || start.p === 'millennium' || start.p === 'century')) {
    start = { ...told.span.start, p: 'circa' }; end = { ...told.span.end, p: 'circa' };
    bump('objects: the years from the description, where the date field is coarser');
  }
  // A date from a page of a book, where the source has none, or one that `leftOut` took away.
  const book = DATES.get(e.q);
  if (book) {
    useFix('dates', e.q, book.label, e);
    if ((book.start && start) || (book.end && end)) throw new Error(`schema/record-fixes.json (dates): ${e.q} "${e.en}" has this date in the stored file now`);
    const s = src.push(book.src) - 1;
    if (book.start) start = { ...book.start, s };
    if (book.end) end = { ...book.end, s };
    bump('dates: from a page of a book (schema/record-fixes.json)');
  } else if (k.cls === 'event' && !start && !end) {
    // An event with no date in the source: the years that its own name says.
    const said = yearsInName(e.en!);
    if (said) { start = said.start; end = said.end; bump('dates: an event dated by the years in its name'); }
  }
  for (const row of bookNames) {
    useFix('names', e.q, row.label, e);
    names.push({ t: row.name, lang: 'en', type: 'variant', s: src.push(row.src) - 1 });
    bump('names: from a page of a book (schema/record-fixes.json)');
  }
  for (const n of fixesFile().notes.filter((x) => x.wikidata === e.q)) {
    useFix('notes', `${e.q} ${n.at}`, n.label, e);
    const d = n.at === 'start' ? start : end;
    if (!d || (d.y === n.year && !n.day)) throw new Error(`schema/record-fixes.json (notes): ${e.q} "${e.en}" has ${d ? 'this year already' : 'no such date'}`);
    if (n.at === 'start') start = addNote(d, n.note); else end = addNote(d, n.note);
    src.push(n.src);
    bump('dates: another year from a page of a book, in the note (schema/record-fixes.json)');
  }
  if (k.cls === 'person') {
    const long = longLife(start, end);
    if (long) { end = addNote(end!, long); bump('dates: a life of 111 to 130 years, with a note'); }
    const other = otherYearInDescription(e.den, start, end);
    if (other) {
      const say = `the description of the source gives ${other.year}`;
      if (other.at === 'start') start = addNote(start!, say); else end = addNote(end!, say);
      bump('dates: the description of the source gives another year, and the note says so');
    }
  }
  // An end that cannot belong to the start (a slip of the sign in the source) is left out, and not guessed.
  if (endCannotBe(k.cls, k.kind, start, end)) { end = undefined; bump('dates: an end that cannot belong to the start, left out'); }
  // A person with no dates of life may have dates of activity.
  let floruit: [DateV | undefined, DateV | undefined] | undefined;
  if (k.cls === 'person' && !start && !end) {
    const a = dateFromWikidata(first<WdTime>(e, 'P2031') ?? first<WdTime>(e, 'P1317'));
    const b = dateFromWikidata(first<WdTime>(e, 'P2032'));
    if (a || b) floruit = [a, b];
  }
  if (start && end && end.y < start.y) {
    const kept = sharperDate(start, end);
    bump(kept ? 'dates: "born in the 13th century, died in 1260": the exact date stays, the century goes' : 'dates dropped: end before start');
    if (kept !== 'start') start = undefined;
    if (kept !== 'end') end = undefined;
  }

  let rel: Rel[] = [];
  const facts: Fact[] = [];
  const seenRel = new Set<string>();
  const seenFact = new Set<string>();
  for (const [p, items] of Object.entries(e.c)) {
    // The creator of a monument is its sculptor or its maker. Of an object the holder's own record says who made it.
    if (p === 'P170' && k.cls !== 'monument') continue;
    // The source names every library that keeps copies of a newspaper: 43 for "Al-Hilal", most of them in Germany.
    if (p === 'P195' && k.kind === 'periodical') { bump('collection: a library that keeps copies of a newspaper or a magazine, left out'); continue; }
    const pred = EDGE[p];
    const factKey = FACT[p];
    if (!pred && !factKey) continue;
    // Augustus: the natural father has the preferred rank, and Julius Caesar, who made him his son and heir, the normal one.
    const stated = p === 'P22' || p === 'P25' ? [...new Set([...best(e, p), ...(e.c[p] ?? []).filter((x) => isAdoption(quals(x)))])] : best(e, p);
    for (const item of stated) {
      const q = val<unknown>(item);
      if (typeof q !== 'string' || !/^Q\d+$/.test(q) || q === e.q) continue;
      // "Egypt" says nothing on the page of a temple. On the page of a person it is the reason why the person is in this museum.
      // An animal of the time before people that was found in Libya, Kenya and Egypt: without "Egypt" the page would say that it was not found here.
      // The Arab League was founded by Egypt and six others: a list of founders without Egypt would say that Egypt was not one of them.
      if (q === EGYPT && !(k.cls === 'person' && TIES.has(p)) && !(p === 'P189' && k.cls === 'topic' && ids(e, p).length > 1) && !(p === 'P112' && ids(e, p).length > 1)) continue;
      // "Residence: Hanging Church" on a pope names the seat of his office, and nobody lives in a church: he worked there.
      // A monastery or a church keeps icons and books. "Collection: TT69" on a picture says where it is, and a tomb keeps nothing.
      const pred = p === 'P551' && kindOfQ.get(q) === 'church' ? 'worked_in' : p === 'P195' && TOMB_KINDS.has(kindOfQ.get(q) ?? '') ? 'located_in' : EDGE[p];
      if (pred === 'worked_in' && p === 'P551') {
        if (q === ST_MARK_ALEXANDRIA) { bump('residence: the cathedral of Alexandria of today, for a pope of the early church, left out'); continue; }
        bump('residence: a church is the seat of an office, worked_in and not lived_in');
      }
      // "Collection: British Museum" on a painter says where works of the painter are; nobody holds the painter.
      const target = pred && !(p === 'P195' && k.cls !== 'object' && k.cls !== 'work' && k.cls !== 'monument') ? resolve(q) : undefined;
      // An election or a parliament is no office.
      if (target && pred === 'held_office' && !target.startsWith('topic/')) { bump('held_office: the target is no office, left out'); continue; }
      // Nobody is born in a university: the statement names the town where the person studied, or nothing at all.
      if (target && pred === 'born_in' && target.startsWith('group/')) { bump('born_in: the target is an institution, left out'); continue; }
      if (target && target !== id) {
        const qual: Record<string, unknown> = { s: 0 };
        // The years of an office are never sharper than the source: a date to the decade or coarser gives no
        // year, and a statement that the source marks as approximate says so (`circa`).
        const office = pred === 'held_office';
        if (office) Object.assign(qual, officeDates(item, RULE.about));
        for (const [qp, name] of Object.entries(EDGE_QUALS)) {
          if (office && (qp === 'P580' || qp === 'P582' || qp === 'P585')) continue;
          const qv = quals(item)[qp];
          if (qv && typeof qv === 'object') { const d = dateFromWikidata(qv as WdTime); if (d) qual[name] = d.y; }
          else if (typeof qv === 'string') qual[name] = qv;
        }
        if (p === 'P25') qual.role = 'mother';
        if (p === 'P22') qual.role = 'father';
        if (p === 'P22' || p === 'P25') {
          // Of Caesarion only the statement "child" of Julius Caesar has the word "allegedly".
          const mark = parentMark(quals(item)) ?? childDoubt.get(`${e.q}|${q}`);
          if (mark) { qual.cert = mark; bump(`child_of: ${mark}`); }
        }
        // The jurisdiction of an office that names no country ("Amir" of the Tulunids), where it is a record.
        const of = office && typeof quals(item).P1001 === 'string' ? resolve(quals(item).P1001 as string) : undefined;
        if (of && of !== id) qual.of = of;
        const key = `${pred}|${target}|${qual.from ?? ''}${of ? '|' + of : ''}`;
        if (!seenRel.has(key)) { seenRel.add(key); rel.push([pred, target, qual]); }
      } else if (factKey) {
        let label = labelOf(q) ?? nameOnly.get(q);
        if (!label || /^Q\d+$/.test(label)) continue;
        if (findBlocked(label).length) continue;
        if (factKey === 'genre' && isNoGenre(label)) { bump('genre: a word on what the work shows, no form of a work, left out'); continue; }
        // Only a value that was read is printed as an occupation, an office or a title (schema/values.json).
        if (k.cls === 'person' && isValueKind(factKey)) {
          label = VALUES.read(factKey, label, id);
          if (!label) { bump(`${factKey}: a value that is none, or a judgement, left out`); continue; }
        }
        const qv = quals(item);
        const from = dateFromWikidata(qv.P580 as WdTime | undefined)?.y;
        const to = dateFromWikidata(qv.P582 as WdTime | undefined)?.y;
        const at = from !== undefined || to !== undefined ? `${from ?? ''}/${to ?? ''}` : undefined;
        const key = `${factKey}|${label}|${at ?? ''}`;
        if (seenFact.has(key)) continue;
        seenFact.add(key);
        facts.push({ k: factKey, v: label, ...(at ? { at } : {}), s: 0 });
      }
    }
  }
  if (k.cls === 'person') {
    // "Born in: Egypt" beside "Born in: Cairo" says nothing more.
    for (const [key, pred] of [['born in', 'born_in'], ['died in', 'died_in'], ['buried in', 'buried_in']] as const) {
      const at = facts.findIndex((f) => f.k === key && f.v === 'Egypt');
      if (at >= 0 && (rel.some((r) => r[0] === pred) || facts.some((f, i) => i !== at && f.k === key))) facts.splice(at, 1);
    }
    if (twoParents(rel, start?.y ?? end?.y)) bump('child_of: two fathers or two mothers of a person before the Romans, marked as uncertain');
  }
  // A minister of 1949 who died in 1914 is another man of the same name.
  if (k.cls === 'person') rel = rel.filter((r) => {
    const why = outsideLife(r, start, end);
    if (!why) return true;
    console.log(`  outside the life: ${id} ${r[0]} ${r[1]} ${String(r[2]?.from)}`);
    bump(`${r[0]}: a year outside the life of the person, the ${why} left out`);
    for (const x of why === 'year' ? ['from', 'to', 'fromd', 'tod'] : why === 'end' ? ['to', 'tod'] : []) delete r[2]![x];
    return why !== 'statement';
  });
  // The source often gives an office twice, as a position with years and as a title with none. The relation with
  // no date is left out where the same office, in the same jurisdiction, has one with a date.
  const dated = (q: Record<string, unknown> | undefined) => q !== undefined && ['from', 'to', 'fromd', 'tod', 'at', 'atd'].some((x) => q[x] !== undefined);
  const officeKey = (r: Rel) => `${r[1]}|${r[2]?.of ?? ''}`;
  const withDate = new Set(rel.filter((r) => r[0] === 'held_office' && dated(r[2])).map(officeKey));
  rel = rel.filter((r) => r[0] !== 'held_office' || dated(r[2]) || !withDate.has(officeKey(r)));
  if (describedAsNoKing(e.den) && rel.some((r) => r[1] === 'topic/pharaoh' && r[0] === 'held_office' && !dated(r[2]))) {
    rel = rel.filter((r) => r[0] !== 'held_office' || r[1] !== 'topic/pharaoh' || dated(r[2]));
    bump('held_office: a pharaoh with no year whom the source describes as somebody else, left out'); console.log(`  no king: ${id} "${e.den}"`);
  }
  // Who came before in an office of rule. The statement of this person says "replaces"; the statement of the one
  // before says "replaced by", and then that entity is the source of the relation.
  if (k.cls === 'person') {
    const after = (before: string, office: string, from: string) => {
      const target = resolve(before);
      const officeId = resolve(office);
      if (!target || !officeId || target === id || !target.startsWith('person/')) return;
      if (rel.some((r) => r[0] === 'successor_of' && r[1] === target)) return;
      let s = src.findIndex((x) => x.loc === from);
      if (s < 0) { s = src.length; src.push({ id: 'source/wikidata', loc: from, url: `https://www.wikidata.org/wiki/${from}`, at: HARVESTED }); }
      rel.push(['successor_of', target, { s, office: officeId }]);
      bump(from === e.q ? 'rule: successor_of from "replaces" on the statement of the person' : 'rule: successor_of from "replaced by" on the statement of the one before');
    };
    for (const st of officeStatements(e, RULE.about)) if (st.replaces && RULE.isRule(st)) after(st.replaces, st.office, e.q);
    for (const x of cameAfter.get(e.q) ?? []) after(x.before, x.office, x.before);
    // The parents of a person who is known by the label only: the statement "child" of the parent is the source.
    if (fromLabel.has(e.q)) for (const { parent } of childOf.get(e.q) ?? []) {
      const target = resolve(parent);
      if (!target || target === id || !target.startsWith('person/') || rel.some((r) => r[0] === 'child_of' && r[1] === target)) continue;
      const s = src.push({ id: 'source/wikidata', loc: parent, url: `https://www.wikidata.org/wiki/${parent}`, at: HARVESTED }) - 1;
      const cert = childDoubt.get(`${e.q}|${parent}`);
      rel.push(['child_of', target, { s, ...(cert ? { cert } : {}) }]);
      bump('child_of from the statement "child" of the parent, for a person known by the label only');
    }
    for (const r of rel) {
      if (r[0] !== 'held_office' || !RULE.offices.has(r[1])) continue;
      bump('rule: held_office to an office of rule');
      if (r[2]?.from !== undefined || r[2]?.to !== undefined) bump('rule: held_office to an office of rule, with a year');
      if (r[2]?.circa) bump('rule: held_office to an office of rule, marked as approximate');
    }
  }
  // "Notable work" is said of the book that a writer wrote and of the film that an actor played in (lib/notable.ts).
  for (const r of rel.filter((x) => x[0] === 'author_of')) {
    const q = ids(e, 'P800').find((x) => resolve(x) === r[1])!;
    const says = notableWork(e.q, entityOf.get(q), r[1].slice(0, r[1].indexOf('/')), kindOfQ.get(q));
    if (says) r[0] = says; else rel.splice(rel.indexOf(r), 1);
    bump(`notable work: ${says ?? 'the work names the person itself, no second relation'}`);
  }
  // The years of a rule from a museum or a book, where Wikidata has none (schema/rulers.json, reigns).
  if (k.cls === 'person' && RULE.reigns.has(e.q)) {
    const row = RULE.reigns.get(e.q)![0]!;
    if (row.label !== label) throw new Error(`schema/rulers.json (reigns) expects the label "${row.label}" for ${e.q}; the record has "${label}"`);
    for (const x of RULE.reigns.get(e.q)!) if (!registry.has(x.office)) throw new Error(`schema/rulers.json (reigns): ${e.q} names ${x.office}, and there is no such record`);
    for (let i = RULE.addReigns(e.q, rel, src, HARVESTED); i > 0; i--) bump('rule: the years from a museum or a book (schema/rulers.json, reigns)');
    reignsUsed.add(e.q);
  }
  // A relation from a page of a book (schema/record-fixes.json).
  for (const row of FIXES.rels.filter((r) => r.wikidata === e.q)) {
    useFix('rels', e.q, row.label, e);
    const isQ = /^Q\d+$/.test(row.target);
    const target = isQ ? resolve(row.target) : registry.has(row.target) ? row.target : undefined;
    if (!target) throw new Error(`schema/record-fixes.json (rels): ${e.q} "${e.en}" points to ${row.target}, and no record is behind it`);
    const said = isQ ? entityOf.get(row.target)?.en ?? labelOf(row.target) : undefined;
    if (isQ && said !== row.targetLabel) throw new Error(`schema/record-fixes.json (rels) expects the label "${row.targetLabel}" for ${row.target}; the stored file has "${said}"`);
    if (rel.some((r) => r[0] === row.pred && r[1] === target)) throw new Error(`schema/record-fixes.json (rels): ${e.q} "${e.en}" has the relation ${row.pred} ${target} already`);
    rel.push([row.pred, target, { s: src.push(row.src) - 1 }]);
    bump('a relation from a page of a book (schema/record-fixes.json)');
  }
  if (k.cls === 'object') {
    // The holder says where the object is; the same museum as its location says it a second time. An object with a
    // location and no collection is held by the museum or the library that it is in.
    const held = new Set(rel.filter((r) => r[0] === 'held_by').map((r) => r[1]));
    const inMuseum = rel.filter((r) => r[0] === 'located_in' && r[1].startsWith('holder/'));
    if (held.size === 0) for (const r of inMuseum) { r[0] = 'held_by'; r[2] = { ...r[2], by: 'location' }; }
    else for (const r of inMuseum) if (held.has(r[1])) rel.splice(rel.indexOf(r), 1);
    bump(held.size ? 'objects: the holder from the collection' : inMuseum.length ? 'objects: the holder from the location' : 'objects: the source names no holder');
  }
  // The newest population figure.
  const pops = (e.c.P1082 ?? []).map((x) => ({ n: val<number>(x), y: dateFromWikidata(quals(x).P585 as WdTime | undefined)?.y }))
    .filter((x) => typeof x.n === 'number').sort((a, b) => (b.y ?? -1e9) - (a.y ?? -1e9));
  if (pops.length) facts.push({ k: 'population', v: pops[0].n, ...(pops[0].y ? { at: String(pops[0].y) } : {}), s: 0 });
  // Heights, lengths and areas come with their own units (decision D182): never take the bare number.
  facts.push(...measureFacts(measures.get(e.q), k.cls, e.q));
  const inv = first<string>(e, 'P217');
  if (typeof inv === 'string') facts.push({ k: 'inventory number', v: inv, s: 0 });
  const site = first<string>(e, 'P856');
  // An address that holds an HTML entity or a space was pasted from a page, and does not lead anywhere: left out.
  // The site of a party or a movement is its own medium, and the museum leads to none of them.
  if (typeof site === 'string' && /^https?:\/\//.test(site)) {
    if (ownMedium(k.cls, k.kind)) bump('website: of a political party or a movement, left out');
    else if (/&(?:amp|quot|lt|gt|#\d+);|\s/.test(site)) bump('website: a broken address, left out');
    else facts.push({ k: 'website', v: site, s: 0 });
  }
  const found = k.cls === 'event' ? undefined : at('P575');
  if (found && !COARSE.has(found.p ?? '')) facts.push({ k: 'discovered', v: shortDate(found), s: 0 });
  if (floruit) facts.push({ k: 'active', v: activeText(floruit[0], floruit[1]), s: 0 });
  for (let i = facts.length - 1; i >= 0; i--) {
    const why = oddFact(k.cls, facts[i]!, (end ?? start)?.y, e.den);
    if (why) { bump(`odd facts, left out: ${why}`); facts.splice(i, 1); }
  }

  // Time: the chapter. A dynasty takes it from its number, and a person of a dynasty from the dynasty. Another
  // person takes it from the years in office, and else from the dates of life. A state takes it from its name, and
  // every other record from its period words or its dates.
  const x: Record<string, unknown> = {};
  let chapter: string | undefined;
  let by = 'date';
  if (k.kind === 'dynasty') {
    const n = dynastyNumber(e.en);
    if (n) { x.dynasty = n; chapter = chapterForDynasty(n)?.id; by = 'dynasty'; }
  }
  if (!chapter && k.cls === 'person') {
    const held = officeStatements(e, RULE.about);
    const inOffice = chapterInOffice([...(RULE.reigns.get(e.q) ?? []), ...held.filter(RULE.isRule)]) ?? chapterInOffice(held);
    const life = end ? chapterForDate(end, end.y - 10) : start ? chapterForDate(start, start.y + 30) : chapterForDate(floruit?.[0]);
    const n = dynastyOf(e);
    if (n) { chapter = chapterOfHouse(n, inOffice ?? life?.id); by = 'dynasty'; }
    else if (inOffice) { chapter = inOffice; by = 'office'; }
    if (chapter && chapter !== life?.id) bump(`chapter of a person by the ${by}, where the dates of life give another or none`);
  }
  if (!chapter && k.cls === 'state') { chapter = chapterOfState(e.en!, start, end); if (chapter) by = 'name'; }
  // The words of the description name the chapters of an object: "Twelfth Dynasty of Egypt (Egyptian Middle Kingdom)".
  if (!chapter && told) {
    const byDynasty = dynastyNumbers(told.words).map((n) => chapterForDynasty(n)?.id).filter((c): c is string => !!c);
    const all = [...new Set([...periodChapters(told.words), ...byDynasty])].filter((c) => fitsDates(c, start, end)).slice(0, 3);
    if (all.length) { by = 'text'; for (const c of all.slice(1)) rel.push(['in_period', c, { s: 0, by }]); chapter = all[0]; bump('chapter of an object from the words of its description'); }
  }
  if (!chapter) {
    const periodWords = ids(e, 'P2348').map((q) => labelOf(q) ?? '').join(' | ');
    // "Period: Hellenistic Egypt" on a philosopher of the 2nd century: where the dates are far from the period, the dates decide.
    const all = chaptersInText(periodWords);
    chapter = all.find((c) => fitsDates(c, start ?? floruit?.[0], end ?? floruit?.[1]));
    if (chapter) by = 'period';
    else if (all.length) bump('chapter: the period of the source is far from the dates of the record, and the dates decide');
  }
  // A monument of the time before the common era that a king of a dynasty ordered.
  if (!chapter && k.cls === 'monument' && (!start || start.y < 0)) {
    const n = ids(e, 'P88').map((q) => { const p = entityOf.get(q); return p ? dynastyOf(p) : undefined; }).find((d) => d !== undefined);
    if (n) { chapter = chapterOfHouse(n, chapterForDate(start)?.id); by = 'dynasty'; }
  }
  if (!chapter) {
    // "The 20th century" is stored as one year, its last; the middle of the time that a date can mean decides.
    const rough = (d: DateV) => d.p === 'century' || d.p === 'millennium';
    chapter = (k.cls === 'person'
      ? (end ? chapterForDate(end, yearFor(end) - (rough(end) ? 0 : 10)) : start ? chapterForDate(start, yearFor(start) + (rough(start) ? 0 : 30)) : chapterForDate(floruit?.[0]))
      // A state with a last year only: the year before it, for in its last year the next one begins.
      : start ? chapterForDate(start, yearFor(start), end) : chapterForDate(end, end && end.y !== 1 ? yearFor(end) - 1 : end?.y))?.id;
  }
  // A person with no date of any kind, whose description names the dynasty: "18th Dynasty".
  if (!chapter && k.cls === 'person') {
    const n = /\b(\d{1,2})(?:st|nd|rd|th) dynasty\b/i.exec(e.den ?? '')?.[1];
    if (n) { chapter = chapterForDynasty(Number(n))?.id; by = 'text'; if (chapter) bump('chapter of a person from the dynasty that the description names'); }
  }
  if (k.cls === 'state' && by === 'date') {
    const all = chaptersOfSpan(start, end);
    if (all.length) { chapter = undefined; for (const c of all) rel.push(['in_period', c, { s: 0, by }]); bump('chapters of a state from the years that it lived in each'); }
  }
  // A row with "alone" (schema/record-fixes.json, rels) names the one chapter of a record: the rule would add a wrong one from a foreign office or
  // from the year of death. The other rows add a chapter to the one that the rule finds.
  if (FIXES.rels.some((r) => r.wikidata === e.q && r.pred === 'in_period' && r.alone)) chapter = undefined;
  if (chapter) rel.push(['in_period', chapter, { s: 0, by }]);

  const geo = first<[number, number]>(e, 'P625');
  if (k.cls === 'monument' && Array.isArray(geo) && geo.length === 2 && ids(e, 'P17').every((q) => q === 'Q79')) rel = rightPlaces(id, geo as [number, number], rel, src);
  const ext: Record<string, string> = { wikidata: e.q };
  const put = (key: string, p: string) => { const v = first<string>(e, p); if (typeof v === 'string') ext[key] = v; };
  put('geonames', 'P1566'); put('pleiades', 'P1584'); put('viaf', 'P214'); put('imdb', 'P345'); put('whs', 'P757');
  const pl = PLEIADES.get(e.q);
  if (pl) {
    useFix('pleiadesOf', e.q, pl[1]!, e);
    if (pleiadesTitle.get(pl[2]!) !== pl[3]) throw new Error(`schema/record-fixes.json (pleiadesOf) expects the title "${pl[3]}" for ${pl[2]}; the stored file has "${pleiadesTitle.get(pl[2]!)}"`);
    ext.pleiades = pl[2]!;
  }
  const plPoint = ext.pleiades ? pleiadesPoint.get(ext.pleiades) : undefined;
  if (plPoint && Array.isArray(geo) && geo.length === 2 && kmApart(geo, plPoint) > 10) {
    console.log(`  ${id} (${e.q}): the Pleiades id ${ext.pleiades} is not used, its point is ${kmApart(geo, plPoint).toFixed(0)} km away`);
    delete ext.pleiades;
    bump('a Pleiades id that Wikidata states is not used: more than 10 km apart');
  }
  if (pl && ext.pleiades) {
    const s = src.push({ id: 'source/pleiades', loc: ext.pleiades, url: `https://pleiades.stoa.org/places/${ext.pleiades}`, at: HARVESTED }) - 1;
    if (pl[3] !== label && !names.some((n) => n.t === pl[3])) names.push({ t: pl[3]!, lang: 'en', type: 'variant', s });
  }
  if (e.sl.en) ext.enwiki = e.sl.en;
  if (e.sl.ar) ext.arwiki = e.sl.ar;
  const p18 = first<string>(e, 'P18');
  if (typeof p18 === 'string') x.p18 = p18;
  const cat = first<string>(e, 'P373');
  if (typeof cat === 'string') x.commonscat = cat;
  if (hiero.length) x.hiero_markup = hiero;

  if (k.cls === 'person') for (const row of addTies({ ext, label, facts, rel, src, start, end }, { wikidata: e.q, label: e.en! })) { tiesUsed.add(row); bump('people: the line that says what the person has to do with Egypt (schema/ties.json)'); }

  if (k.cls === 'object') rel.push(...exampleEdges({ kind: k.kind, label, names, desc: e.den, facts, start, end }, (x) => registry.has(x)));

  const said = DESC.get(e.q);
  if (said) {
    useFix('descs', e.q, said[1]!, e);
    // The harvest and the API differ in the first letter of some descriptions. An empty text: the source has no line in English.
    if ((e.den ?? '').toLowerCase() !== said[2]!.toLowerCase()) throw new Error(`schema/record-fixes.json (descs) expects the description "${said[2]}" for ${e.q}; the stored file has "${e.den}"`);
  }
  // Two records became one: the join keeps the better line. "Temple" of Wikidata gives way to "The smaller of the two temples at Abu Simbel …".
  const other = pl && ext.pleiades && !said ? betterLine(e.den, pleiadesDesc.get(ext.pleiades)) : undefined;
  if (other) bump('a join with Pleiades: the line of Pleiades, which says more');
  let den = said?.[3] ?? other ?? e.den;
  // The page prints the dates of the record; the line of the source does not say them again, or say others.
  if (den && k.cls === 'person') {
    const plain = withoutLifeYears(den, start, end);
    if (plain !== den) { den = plain; bump('descriptions: the years of a life, which the record has as dates, taken out'); }
  }
  const desc = den && !findBlocked(den).length ? den.charAt(0).toUpperCase() + den.slice(1) : undefined;
  // A prophet, a Companion or a figure of the stories of the prophets is never shown: the statements of the
  // entity, or the hand list.
  const never = [...(k.cls === 'person' ? wdMarks(e, MARKS) : []), ...listedMark(id, e.q, MARKS)];
  if (never.length) neverShownWhy.push({ id, label: e.en!, wikidata: e.q, why: never });
  return {
    id, kind: k.kind, label, names, desc, start, end,
    ...(Array.isArray(geo) && geo.length === 2 ? { geo, geop: 'approx' as const } : {}),
    rel, facts, ext, ...(Object.keys(x).length ? { x } : {}),
    src, prov: { by: 'ingest/wikidata', v: 1 }, imp: k.imp, aliases: registry.aliasesOf(id),
    ...(never.length ? { flags: [NO_DEPICTION] } : {}),
  };
}

const tiesUsed = new Set<unknown>();
const byClass = new Map<string, Rec[]>([['holder', smallHolders]]);
const reignsUsed = new Set<string>();
for (const k of kept) {
  if (!mine.has(k.e.q)) continue;
  const rec = build(k, idOf.get(k.e.q)!);
  // Last line of the hard block: the finished record is tested as a whole.
  if (findBlocked(JSON.stringify(rec)).length) { bump('skip: content-safety (finished record)'); continue; }
  (byClass.get(k.cls) ?? byClass.set(k.cls, []).get(k.cls)!).push(rec);
}
// The islam.museum tool and the places tool use the Pleiades id of an entity that they keep.
const elsewhere = new Set([...FIXES.wikidataOf.map((row) => row[2]!), ...atPlaces]);
for (const [what, rows] of [['labels', FIXES.labels], ['descs', FIXES.descs], ['pleiadesOf', FIXES.pleiadesOf], ['dates', FIXES.dates.filter((d) => d.wikidata).map((d) => [d.wikidata])], ['rels', FIXES.rels.map((d) => [d.wikidata])]] as [string, string[][]][]) {
  for (const row of rows) if (!fixed.has(`${what} ${row[0]}`) && !(what === 'pleiadesOf' && elsewhere.has(row[0]!))) throw new Error(`schema/record-fixes.json (${what}) names ${row[0]}, and this tool makes no record of it`);
}
for (const row of tiesFile().books) if (row.wikidata && !tiesUsed.has(row)) throw new Error(`schema/ties.json names ${row.wikidata} (${row.label}), and the tool did not use the row`);
for (const q of RULE.reigns.keys()) if (mine.has(q) && !reignsUsed.has(q)) throw new Error(`schema/rulers.json (reigns) names ${q}, and the tool did not use the row`);
// Edges may point to a record that the last test removed. Drop those edges.
const alive = new Set<string>();
for (const recs of byClass.values()) for (const r of recs) alive.add(r.id);
for (const recs of byClass.values()) {
  for (const r of recs) {
    r.rel = (r.rel ?? []).filter(([, target]) => alive.has(target) || registry.has(target));
  }
}
// Records of one class that share a label get a word more (lib/tellapart.ts).
for (const [cls, recs] of byClass) {
  for (const r of recs) labelAt.set(r.id, r.label);
  for (const c of tellApart(cls, recs, (id) => labelAt.get(id), (label) => takenLabels.has(`${cls}|${label}`))) {
    bump(`a label that two records share gets a word more: ${cls}`);
    console.log(`  ${c.id}: "${c.to}"`);
  }
}
// An id is permanent (docs/engineering/04-architecture.md, section 5). An id of the last run must be the id of a record
// of today, here or in another source, or an alias of one: the record of a museum that took an entity over carries
// the old id (objects/lib.ts), and schema/record-fixes.json (former) names the others.
const given = new Set([...mine].map((q) => idOf.get(q)!));
const FORMER = loadFormer();
const away = registry.lost(alive).filter((id) => given.has(id) || !registry.has(id));
const lost = away.filter((id) => !readOut(id) && !FORMER.gone[id]?.trim() && !alive.has(FORMER.former[id] ?? '') && !registry.has(FORMER.former[id] ?? ''));
// A record that has an account, or that a page or a guide of the search leads to, does not go by a rule: a person decides.
const called = [...new Set([...lost, ...away.filter((id) => readOut(id)), ...Object.keys(FORMER.gone)])].filter((id) => inTexts.has(id));
if (called.length) throw new Error(`these records go, and a text names them; keep them by a row of the table that takes them out, or change the text:\n  ${called.map((id) => `${id} (${inTexts.get(id)})`).join('\n  ')}`);
const back = Object.keys(FORMER.gone).filter((id) => alive.has(id));
if (back.length) throw new Error(`schema/former.json (gone) says that these records are gone, and they are here; take the rows out: ${back.join(', ')}`);
if (lost.length) {
  const say = `${lost.length} ids of the last run have no record now, and schema/record-fixes.json (former) says of none where it leads, nor schema/former.json (gone) why it is gone:\n  ${lost.join('\n  ')}`;
  if (DRY) console.log(say); else throw new Error(say);
}
// `--new <file>` lists the records that the last run did not have, for reading (lesson
// `read-samples-of-ingest-output`): sitelinks, Wikidata id, record id, kind, label, dates, description, types.
if (NEW_FILE) {
  writeFileSync(`${NEW_FILE}.foreign`, foreign.join('\n') + '\n');
  const lines: string[] = [];
  for (const [, recs] of [...byClass].sort()) {
    for (const rec of recs) {
      const q = rec.ext?.wikidata;
      if (!q || registry.formerId(`wikidata:${q}`)) continue;
      const e = entityOf.get(q);
      const year = (d: DateV | undefined) => (d ? String(d.y) : '');
      lines.push([e?.nsl ?? 0, q, rec.id, rec.kind, rec.label, year(rec.start), year(rec.end), (rec.desc ?? '').replace(/\s+/g, ' '),
        rec.rel?.length ?? 0, e ? ids(e, 'P31').map((t) => `${t} ${labelOf(t) ?? ''}`.trim()).join('; ') : ''].join('\t'));
    }
  }
  writeFileSync(NEW_FILE, lines.join('\n') + '\n');
  console.log(`${lines.length} records that the last run did not have: ${NEW_FILE}`);
}
const written: Record<string, number> = {};
VALUES.done();
for (const [cls, recs] of [...byClass].sort()) written[cls] = DRY ? recs.length : writeShards(cls, 'wikidata', recs);
// The flagged people and the statements that gave the flag, for a person to review.
const neverShown = neverShownWhy.filter((x) => alive.has(x.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
if (!DRY) mkdirSync(join(WORK, 'no-depiction'), { recursive: true });
if (!DRY) writeFileSync(join(WORK, 'no-depiction', 'wikidata.json'), JSON.stringify({ flagged: neverShown }, null, 1) + '\n');
stats['flag no-depiction (people who are never shown)'] = neverShown.length;
console.log(DRY ? 'dry run, nothing written; records' : 'written', written);
console.log(Object.entries(stats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${v}  ${k}`).join('\n'));
