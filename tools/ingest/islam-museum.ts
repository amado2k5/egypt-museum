// Copies islam.museum's published records about Egypt into this museum, read-only, with a link back.
// islam.museum stays the owner: these records are regenerated from its repository and never edited here.
// Input: $EGYPT_WORK/im/records.jsonl, made by tools/ingest/im_export.py from islam.museum's main branch.
//
// One thing is added to the record of a person, and nothing of islam.museum's is changed for it: the statements
// of rule over Egypt that the stored Wikidata holds for the same Wikidata id (schema/rulers.json lists the
// offices). Each is a relation `held_office` or `successor_of` that names Wikidata as its own source. The reason:
// this museum's Wikidata tool writes no record for an entity that islam.museum keeps, so the presidents, the
// sultans and the governors that islam.museum keeps had no office of rule at all.
//
// Some records of islam.museum give no Wikidata id, and the Wikidata tool made a second record of the same person or
// mosque. schema/record-fixes.json (`wikidataOf`) gives the id with its evidence. Such a record gets what the second
// one had and it lacks: the family, the places of life, the point, the first year. Each names Wikidata as its source.
// Input for that: $EGYPT_WORK/wd/compact.jsonl.
//
//   node tools/ingest/islam-museum.ts
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { readJsonl, writeShards } from './lib/jsonl.ts';
import { imMarks, listedMark, loadMarks, NO_DEPICTION, wdMarks } from './lib/no-depiction.ts';
import { DATA, ROOT, WORK } from './lib/paths.ts';
import { Registry } from './lib/registry.ts';
import { addNote, chapterForDate, chapterOfState, dateFromHijriYear, dateFromWikidata, yearOfHijriDeath } from './lib/chronology.ts';
import { belongFile } from './lib/belong.ts';
import { aboutEgypt, egyptReader } from './lib/names-egypt.ts';
import { addTies, tiesFile } from './lib/ties.ts';
import { fixesFile, formerIdsOfFixes, textReader } from './lib/fixes.ts';
import { sayHijri } from './lib/hijri-text.ts';
import { chapterInOffice, dateOf, officeStatements, ruleReader, samePerson, withoutBareRepeats, type OfficeStatement } from './lib/rule.ts';
import { firstSentence } from './lib/sentence.ts';
import { isSlug } from './lib/slug.ts';
import type { DateV, Fact, Name, Rec, Rel, Src } from './lib/types.ts';
import { valueReader, valuesFile } from './lib/values.ts';
import { best, first, HARVESTED, ids, needQualifiers, val, wdEntities, type WdEntity, type WdTime } from './lib/wd.ts';

/** The commit of islam.museum's main branch that the export was made from. */
const IM_COMMIT = 'd61cb85f13d';
// islam.museum class → this museum's class. Classes that are not listed are not copied.
const CLASS: Record<string, string> = {
  person: 'person', event: 'event', building: 'monument', concept: 'topic', polity: 'state', group: 'group',
  object: 'object', place: 'place', work: 'work', source: 'source',
};
// Kinds of work that are not copied: a ruling is guidance, and this museum describes and does not prescribe.
const SKIP_WORK_KINDS = new Set(['fatwa', 'lecture-series', 'website']);
const PRED: Record<string, string> = {
  about: 'about', lived_in: 'lived_in', authored: 'author_of', participated_in: 'participated_in', born_in: 'born_in',
  died_in: 'died_in', had_participant: 'had_participant', occurred_at: 'occurred_at', related_to: 'related_to',
  during_reign: 'in_reign_of', student_of: 'student_of', buried_in: 'buried_in', wrote_in: 'worked_in',
  traveled_to: 'travelled_to', located_in: 'located_in', ruler_of: 'ruler_of', child_of: 'child_of',
  patron_of: 'patron_of', member_of: 'member_of', ruled_over: 'ruler_of', built: 'built', part_of: 'part_of',
  sibling_of: 'sibling_of', successor_of: 'successor_of', teacher_of: 'teacher_of', founded_by: 'founded_by',
  depicts: 'depicts', spouse_of: 'spouse_of', founder_of: 'founder_of', capital_of: 'capital_of',
  commissioned: 'commissioned', built_by: 'designed_by', commissioned_by: 'commissioned_by', written_by: 'written_by',
  influenced_by: 'influenced_by', site_of: 'occurred_at',
};
// "The algebra of al-Khwarizmi influenced Abu Kamil" is a relation of Abu Kamil here: he was influenced by the book. The
// relation goes to the record that the statement names, where that record is copied too.
const TURNED: Record<string, string> = { influenced: 'influenced_by' };
const predicates = JSON.parse(readFileSync(join(ROOT, 'schema', 'predicates.json'), 'utf8')).predicates;
for (const p of new Set(Object.values(PRED))) if (!predicates[p]) throw new Error(`Predicate ${p} is not in the schema`);

// islam.museum's kinds → this museum's kinds (schema/kinds.json), where the words differ.
const KINDS = JSON.parse(readFileSync(join(ROOT, 'schema', 'kinds.json'), 'utf8')).kinds as Record<string, Record<string, string[]>>;
const KIND: Record<string, Record<string, string>> = {
  event: { other: 'event', 'law-enacted': 'law', campaign: 'military-operation' },
  monument: { other: 'building', fort: 'fortress', khan: 'caravanserai', bazaar: 'market', building: 'building' },
  work: { other: 'work', book: 'book' },
  topic: { concept: 'concept', scientific: 'science' },
  state: { polity: 'state' },
  source: { web: 'web-page', webpage: 'web-page', website: 'web-page', source: 'document', report: 'document',
    'article-journal': 'article', chapter: 'book', video: 'film', broadcast: 'audio', legislation: 'document' },
  group: { group: 'institution' },
  object: { object: 'artefact' },
  person: {},
};
const DEFAULT_KIND: Record<string, string> = { event: 'event', monument: 'building', work: 'work', topic: 'concept',
  state: 'state', source: 'document', group: 'institution', object: 'artefact', person: 'person', place: 'site' };
function kindOf(cls: string, raw: unknown): string {
  const k = String(raw ?? '').replace(/_/g, '-');
  const mapped = KIND[cls]?.[k] ?? k;
  if (KINDS[cls]?.[mapped]) return mapped;
  bump(`kind "${k}" of ${cls} read as "${DEFAULT_KIND[cls]}"`);
  return DEFAULT_KIND[cls];
}

type Im = Record<string, any>;
const all = [...readJsonl<Im>(join(WORK, 'im', 'records.jsonl'))];
const stats: Record<string, number> = {};
const bump = (k: string) => { stats[k] = (stats[k] ?? 0) + 1; };

// Two records of islam.museum for one person, or one that is a thing which another tool keeps (schema/record-fixes.json,
// `imSame`): the first is not copied, and what leads to it leads to the other.
const ONE_THING = new Map(fixesFile().imSame.map((row) => [row[0]!, row]));
const oneThingSeen = new Set<string>();
// The first list of records about Egypt was a search for letters: a record that names Egypt only inside another word goes.
const byHand = new Set((JSON.parse(readFileSync(join(ROOT, 'schema', 'im-more.json'), 'utf8')) as { records: string[][] }).records.map((x) => x[0]!));
// A line on what the person has to do with Egypt (schema/ties.json) is a reason too.
for (const x of [...tiesFile().books, ...tiesFile().im]) if (x.im) byHand.add(x.im);
const outOfEgypt = new Map(belongFile().out_im.map((x) => [x[0]!, x[1]!]));
for (const [id, label] of outOfEgypt) if (all.find((r) => r.id === id)?.label?.en !== label) throw new Error(`schema/belong.json (out_im) expects the label "${label}" for ${id}; islam.museum has "${all.find((r) => r.id === id)?.label?.en}"`);
const ofEgypt = aboutEgypt(all.filter((r) => r._strong && r.class !== 'source'), egyptReader(belongFile()), byHand, new Set(outOfEgypt.keys()));
const chosen = all.filter((r) => {
  if (!CLASS[r.class] || r.class === 'source') return false;
  if (r.status?.review !== 'published' || !r._strong) return false;
  if (r.class === 'work' && SKIP_WORK_KINDS.has(r.kind)) { bump('skip: work kind not copied'); return false; }
  if (!r.label?.en) { bump('skip: no English label'); return false; }
  if (!ofEgypt.has(r.id)) { bump(`skip: names Egypt only inside another word (${r.class})`); if (process.env.EGYPT_SHOW) console.log(`  not of Egypt: ${r.id} | ${r.label.en}`); return false; }
  const one = ONE_THING.get(r.id);
  if (one) {
    if (r.label.en !== one[1]) throw new Error(`schema/record-fixes.json (imSame) expects the label "${one[1]}" for ${r.id}; islam.museum has "${r.label.en}"`);
    oneThingSeen.add(r.id);
    bump('one thing with another record of islam.museum (schema/record-fixes.json, imSame): not copied twice');
    return false;
  }
  return true;
});
// The words that this museum does not say in its own voice (schema/record-fixes.json, `texts`), and the words that a
// card of islam.museum says about itself: "Draft card for …; its sources are not yet checked on the page". Such a card
// gives one line, without these words, and no summary.
const TEXTS = textReader();
const VALUES = valueReader(valuesFile());
const DRAFT_CARD = /^Draft card for (?:the )?([^;]+?)(?:; (?:its|the|his|her) [^;]* not yet checked on the page)?\.?$/;
const draftCards = new Set<string>();
/** The label at islam.museum, before a word of it is changed here. */
const labelThere = new Map<string, string>();
for (const r of chosen) {
  labelThere.set(r.id, r.label.en);
  r.label.en = TEXTS.apply(r.id, r.label.en);
  if (typeof r.status_now === 'string') r.status_now = TEXTS.apply(r.id, r.status_now);
  if (typeof r.summary?.en !== 'string') continue;
  r.summary.en = TEXTS.apply(r.id, r.summary.en);
  const card = DRAFT_CARD.exec(r.summary.en.trim());
  if (card) { r.summary.en = `${card[1]!.charAt(0).toUpperCase()}${card[1]!.slice(1)}.`; draftCards.add(r.id); bump('a draft card: one line, without the words of the card about itself'); }
}
for (const row of fixesFile().texts) {
  const [id, source] = [row[0]!, row[4]];
  if (!source) continue;
  const r = chosen.find((x) => x.id === id);
  if (!r?.sources?.includes(source)) throw new Error(`schema/record-fixes.json (texts): ${id} does not cite ${source}`);
  r.sources = r.sources.filter((s: string) => s !== source);
}
for (const [row, ids] of TEXTS.done()) bump(`words of islam.museum changed (schema/record-fixes.json, texts): "${row[1]}" in ${ids.length} record(s)`);
// The Wikidata id of a record: the one that islam.museum gives, or the one of schema/record-fixes.json.
const joined = new Map(fixesFile().wikidataOf.map((row) => [row[0]!, row]));
const joinsUsed = new Set<string>();
for (const r of chosen) {
  const row = joined.get(r.id);
  if (!row) continue;
  if (r.label.en !== row[1]) throw new Error(`schema/record-fixes.json (wikidataOf) expects the label "${row[1]}" for ${r.id}; islam.museum has "${r.label.en}"`);
  if (r.external_ids?.wikidata) throw new Error(`schema/record-fixes.json (wikidataOf): ${r.id} has the Wikidata id ${r.external_ids.wikidata} at islam.museum now`);
  joinsUsed.add(r.id);
}
for (const id of joined.keys()) if (!joinsUsed.has(id)) throw new Error(`schema/record-fixes.json (wikidataOf) names ${id}, and islam.museum publishes no such record about Egypt`);
const wikidataIdOf = (r: Im): string | undefined => (r.external_ids?.wikidata ? String(r.external_ids.wikidata) : joined.get(r.id)?.[2]);
const mineByQ = new Set(chosen.map(wikidataIdOf).filter((q): q is string => q !== undefined));
// A record of the Wikidata tool for an entity that islam.museum keeps goes at the next run of that tool. It gives no
// id here, or the id of a record would depend on which of the two tools ran last.
// The ids of the last run: a record keeps the id that it has.
const before = new Map<string, string>();
const registry = Registry.load((rec) => {
  if (rec.own === 'im' || rec.prov.by === 'ingest/islam-museum') {
    if (rec.ext?.im && !formerIdsOfFixes().has(rec.id)) before.set(rec.ext.im, rec.id);
    return true;
  }
  // A record that a join took away gives no key: its heir may be a record that this tool is about to write.
  if (formerIdsOfFixes().has(rec.id)) return true;
  return rec.prov.by === 'ingest/wikidata' && rec.ext?.wikidata !== undefined && mineByQ.has(rec.ext.wikidata);
});

// Places belong to this museum's own places ingest, which must run first. A place of islam.museum that is the
// same as one of this museum's places (the same Wikidata id) is not copied: edges point to this museum's place,
// and the places ingest writes the link to islam.museum on it. Only places that this museum does not have (for
// example a city outside Egypt where a scholar died) are copied.
const havePlaces = existsSync(join(DATA, 'place')) && readdirSync(join(DATA, 'place')).some((f) => !f.startsWith('im-'));
const idOf = new Map<string, string>();
const notWritten = new Set<string>();
for (const r of chosen) {
  const slug = String(r.id).split('/')[1];
  if (!isSlug(slug)) { bump('skip: slug not legal here'); continue; }
  const keys = [`im:${r.id}`, ...(wikidataIdOf(r) ? [`wikidata:${wikidataIdOf(r)}`] : [])];
  if (r.class === 'place') {
    if (!havePlaces) { bump('place left out: run the places ingest first'); continue; }
    const mine = registry.lookup(keys);
    if (mine) { idOf.set(r.id, mine); notWritten.add(r.id); bump('place is one of this museum\'s own'); continue; }
  }
  const was = before.get(r.id);
  idOf.set(r.id, registry.mint(CLASS[r.class], [...(was?.startsWith(`${CLASS[r.class]}/`) ? [was.split('/')[1]!] : []), slug, `${slug}-im`], keys));
}
for (const [from, row] of ONE_THING) {
  // The other record can be one that another tool keeps: "place/al-manara-iskandariyya" is monument/lighthouse-of-alexandria.
  const to = idOf.get(row[2]!) ?? (registry.has(row[2]!) ? row[2]! : undefined);
  if (!oneThingSeen.has(from)) throw new Error(`schema/record-fixes.json (imSame) names ${from}, and islam.museum publishes no such record about Egypt`);
  if (!to) throw new Error(`schema/record-fixes.json (imSame) joins ${from} to ${row[2]}, and no record of islam.museum has that id here`);
  idOf.set(from, to);
}
// The statements of rule of the stored Wikidata about the people that are copied, joined by the Wikidata id that
// islam.museum's record gives (the rule by which the Wikidata tool leaves such an entity out).
needQualifiers(['P1001', 'P1480']);
const RULE = ruleReader();
const personOfQ = new Map<string, string>();
const lifeOfQ = new Map<string, { start?: DateV; end?: DateV }>();
for (const r of chosen) {
  const q = wikidataIdOf(r);
  if (r.class !== 'person' || !idOf.has(r.id) || !q) continue;
  personOfQ.set(q, idOf.get(r.id)!);
  // The same two dates that the record gets below.
  lifeOfQ.set(q, { start: parseDate(r.born ?? r.date?.start ?? r.date ?? r.start), end: parseDate(r.died ?? r.date?.end ?? r.end) });
}
const ruleOf = new Map<string, OfficeStatement[]>();
const officeChapter = new Map<string, string>();
const joinedQ = new Map(fixesFile().wikidataOf.map((row) => [row[2]!, row]));
const onePerson = new Map(fixesFile().onePerson.map((row) => [row[1]!, row]));
const pleiadesOf = new Map(fixesFile().pleiadesOf.map((row) => [row[0]!, row]));
const joinedEntity = new Map<string, WdEntity>();
// A building, an event or a dynasty whose Wikidata id islam.museum gives gets its point, its picture and its links from the
// entity as well: without them al-Azhar and the mosque of Ibn Tulun stood on no map.
const thingOfQ = new Set(chosen.filter((r) => r.class !== 'person' && r.class !== 'place' && r.external_ids?.wikidata).map((r) => String(r.external_ids.wikidata)));
const cameAfter = new Map<string, { before: string; office: string }[]>();
// A Wikidata id on islam.museum's record that names another person: the years of life contradict (lib/rule.ts).
// Nothing of that entity is added to the record, and the run names each one.
const notSame = new Set<string>();
for (const e of wdEntities()) {
  const row = joinedQ.get(e.q);
  if (row) {
    if (e.en !== row[3]) throw new Error(`schema/record-fixes.json (wikidataOf) expects the label "${row[3]}" for ${e.q}; the stored file has "${e.en}"`);
    joinedEntity.set(e.q, e);
  }
  if (thingOfQ.has(e.q)) joinedEntity.set(e.q, e);
  if (!ids(e, 'P31').includes('Q5')) continue;
  const one = onePerson.get(e.q);
  if (one && personOfQ.has(e.q)) {
    if (e.en !== one[2]) throw new Error(`schema/record-fixes.json (onePerson) expects the label "${one[2]}" for ${e.q}; the stored file has "${e.en}"`);
    onePerson.delete(e.q);
  } else if (personOfQ.has(e.q) && !samePerson(lifeOfQ.get(e.q), { born: dateFromWikidata(first<WdTime>(e, 'P569')), died: dateFromWikidata(first<WdTime>(e, 'P570')) })) {
    notSame.add(e.q);
    bump('the Wikidata id on the record names another person (the years of life contradict): nothing is added');
    console.log(`  the Wikidata id of ${personOfQ.get(e.q)} is ${e.q}, "${e.en}"${e.den ? ` (${e.den})` : ''}: the years of life contradict`);
  }
  const held = officeStatements(e, RULE.about);
  const rule = held.filter(RULE.isRule);
  if (personOfQ.has(e.q) && !notSame.has(e.q)) {
    const chapter = chapterInOffice([...(RULE.reigns.get(e.q) ?? []), ...rule]) ?? chapterInOffice(held);
    if (chapter) officeChapter.set(e.q, chapter);
  }
  if (!rule.length) continue;
  if (personOfQ.has(e.q) && !notSame.has(e.q)) ruleOf.set(e.q, rule);
  for (const st of rule) {
    if (!st.replacedBy || st.replacedBy === e.q || !personOfQ.has(st.replacedBy)) continue;
    const l = cameAfter.get(st.replacedBy);
    if (l) l.push({ before: e.q, office: st.office }); else cameAfter.set(st.replacedBy, [{ before: e.q, office: st.office }]);
  }
}
/** The record of a person by Wikidata id: one that is copied here, or one that another tool wrote. */
const personByQ = (q: string): string | undefined => {
  if (notSame.has(q)) return undefined;
  const id = personOfQ.get(q) ?? registry.lookup([`wikidata:${q}`]);
  return id?.startsWith('person/') ? id : undefined;
};
const fromWikidata = new Set<string>();
for (const [q, row] of onePerson) throw new Error(`schema/record-fixes.json (onePerson) names ${row[0]} with ${q}, and no record has that id`);
for (const q of joinedQ.keys()) if (!joinedEntity.has(q)) throw new Error(`schema/record-fixes.json (wikidataOf) names ${q}, and the stored file has no such entity`);
/** What a joined record gets from its entity, where islam.museum's record has no such relation. */
const LIFE: Record<string, [string, string?]> = {
  P22: ['child_of', 'father'], P25: ['child_of', 'mother'], P26: ['spouse_of'], P3373: ['sibling_of'], P19: ['born_in'],
  P20: ['died_in'], P119: ['buried_in'], P53: ['member_of'], P84: ['designed_by'], P88: ['commissioned_by'],
};
/** The record of an entity: one that is copied here, or one that another tool wrote. */
const recordByQ = (q: string): string | undefined => (notSame.has(q) ? undefined : personOfQ.get(q) ?? registry.lookup([`wikidata:${q}`]));

// Sources that the copied records cite are copied too, so that every citation resolves.
const usedSources = new Set<string>();
const collect = (v: unknown) => {
  if (Array.isArray(v)) v.forEach(collect);
  else if (v && typeof v === 'object') Object.entries(v as object).forEach(([k, x]) => {
    if (k === 'sources' && Array.isArray(x)) x.forEach((s) => typeof s === 'string' && usedSources.add(s));
    else collect(x);
  });
};
for (const r of chosen) {
  if (!idOf.has(r.id) || notWritten.has(r.id)) continue;
  collect(r);
  // A source that only the text names, "{cite:shadharat-dhahab p. 122}", is cited too: without a record the page prints its code.
  for (const [, slug] of String(r.summary?.en ?? '').matchAll(/\{cite:([a-z0-9-]+)/g)) usedSources.add(`source/${slug}`);
}
const sourceRecs = new Map<string, Im>(all.filter((r) => r.class === 'source').map((r) => [r.id, r]));
const sourceId = (imId: string): string | undefined => {
  if (!sourceRecs.has(imId)) return undefined;
  return imId; // the same slug is used; source/wikidata and the like are the same thing in both museums
};

function parseDate(v: any): DateV | undefined {
  const e = typeof v?.edtf === 'string' ? v.edtf : undefined;
  // A date that islam.museum gives as a year of the Hijra only. "0014~" is about the year 14.
  if (!e) {
    const h = typeof v?.hijri === 'string' ? /^(\d{1,4})(?:-\d\d){0,2}(~)?$/.exec(v.hijri) : null;
    const d = h ? dateFromHijriYear(Number(h[1])) : undefined;
    if (d) bump('dates: a year of the Hijra only, read as a year of the common era');
    return d && h![2] ? { ...d, p: 'circa', note: d.note!.replace(/^AH (\d+)/, 'about AH $1') } : d;
  }
  const first = e.split('/')[0];
  const m = /^(-?\d{1,4})(?:-(\d\d))?(?:-(\d\d))?(~)?$/.exec(first.trim());
  if (!m) return undefined;
  const y = Number(m[1]);
  if (y === 0) return undefined;
  const out: DateV = { y };
  const approx = Boolean(m[4]) || e.includes('~') || e.includes('/');
  if (m[3] && v.precision === 'day') { out.m = Number(m[2]); out.d = Number(m[3]); out.p = 'day'; }
  else if (m[2] && (v.precision === 'day' || v.precision === 'month')) { out.m = Number(m[2]); out.p = 'month'; }
  else out.p = approx ? 'circa' : 'year';
  if (approx && out.p !== 'circa') out.note = 'approximate';
  if (v.calendar === 'julian') out.cal = 'julian';
  if (typeof v.hijri === 'string') out.note = `${out.note ? out.note + '; ' : ''}AH ${v.hijri.replace(/^0+/, '').replace('~', ' (about)')}`;
  return out;
}

// islam.museum's periods that are the same time as a chapter of this museum.
const PERIOD: Record<string, string> = { 'period/rashidun': 'period/arab-conquest-rashidun', 'period/umayyad': 'period/umayyad' };

// The words of a judgement about a person. A record of a living person of public life says the office and the dates.
const JUDGES = /\b(?:dictator\w*|authoritarian\w*|autocrat\w*|despot\w*|tyran\w*|controversial|notorious|infamous|strongman|regime|extremis\w*|corrupt\w*|disgraced)\b/i;
const PUBLIC_LIFE = /politic|statesman|ruler|diplomat|minister|president|parliament|senat|officer|general\b|military|governor|head of state/i;
/** A person who may be alive and who holds or held a public office: no date of death, and born in 1925 or later. */
function isLivingPolitician(r: Im, start: DateV | undefined, end: DateV | undefined, opening: string): boolean {
  if (end || !start || start.y < 1925) return false;
  return PUBLIC_LIFE.test([...((r.occupations ?? r.roles ?? []) as unknown[]), opening].join(' '));
}

const workedOut = (v: any): boolean => v?.derived === true && typeof v.edtf === 'string' && v.edtf.includes('~');
// The two years that one pass of islam.museum took from one book, where the year is written without the "~".
const onePass = (b: any, d: any): boolean => b?.derived === true && d?.derived === true && /^Date-enrichment pass; source: /.test(b.note ?? '') && b.note === d.note;
const notesUsed = new Set<unknown>();
const datesUsed = new Set<unknown>();
const tiesUsed = new Set<unknown>();
const turned: { from: string; pred: string; to: string }[] = [];
// The people who are never shown (schema/no-depiction.json): the marks of islam.museum's own record, the
// statements of the Wikidata entity that the record names, and the hand list. The statements are read from the
// compact work file of the Wikidata ingest when it is there.
const MARKS = loadMarks();
const wdOfPeople = new Map<string, { c: Record<string, unknown[]> }>();
{
  const wanted = new Set<string>();
  for (const r of chosen) if (r.class === 'person' && r.external_ids?.wikidata) wanted.add(String(r.external_ids.wikidata));
  const compact = join(WORK, 'wd', 'compact.jsonl');
  if (existsSync(compact)) {
    for (const e of readJsonl<{ q: string; c: Record<string, unknown[]> }>(compact)) if (wanted.has(e.q)) wdOfPeople.set(e.q, e);
  } else bump('no-depiction: the Wikidata work file is not there, so no statement was read');
}
const neverShownWhy: { id: string; label: string; why: string[] }[] = [];

const out = new Map<string, Rec[]>();
const push = (rec: Rec) => {
  const cls = rec.id.slice(0, rec.id.indexOf('/'));
  (out.get(cls) ?? out.set(cls, []).get(cls)!).push(rec);
};

for (const r of chosen) {
  const id = idOf.get(r.id);
  if (!id || notWritten.has(r.id)) continue;
  const back = `https://islam.museum/en/${r.id}/`;
  const src: Src[] = [{ id: 'source/islam-museum', loc: r.id, url: back, at: IM_COMMIT }];
  const sIndex = new Map<string, number>();
  for (const s of (r.sources ?? []) as string[]) {
    const sid = sourceId(s);
    if (sid && !sIndex.has(sid)) { sIndex.set(sid, src.length); src.push({ id: sid }); }
  }
  const names: Name[] = [];
  if (r.label.ar) names.push({ t: String(r.label.ar).replace(/[\u2066-\u2069]/g, ''), lang: 'ar', s: 0 });
  for (const a of (r.names?.variants ?? r.aliases_text ?? []) as any[]) {
    if (typeof a === 'string') names.push({ t: a, lang: 'en', type: 'variant', s: 0 });
  }
  let start = parseDate(r.born ?? r.date?.start ?? r.date ?? r.built ?? r.start ?? r.founded ?? r.composed);
  let end = parseDate(r.died ?? r.date?.end ?? r.end);
  const other = fixesFile().dates.find((x) => x.im === r.id);
  if (other) {
    if (r.label.en !== other.label) throw new Error(`schema/record-fixes.json (dates) expects the label "${other.label}" for ${r.id}; islam.museum has "${r.label.en}"`);
    // `null` says that the date of islam.museum belongs to somebody else: then the record has none.
    if (other.start) start = { ...other.start, s: src.push(other.src) - 1 };
    else if (other.start === null) { if (!start) throw new Error(`schema/record-fixes.json (dates): ${r.id} has no date of birth at islam.museum now`); start = undefined; }
    if (other.end) end = { ...other.end, s: src.push(other.src) - 1 };
    else if (other.end === null) { if (!end) throw new Error(`schema/record-fixes.json (dates): ${r.id} has no date of death at islam.museum now`); end = undefined; }
    datesUsed.add(other);
  }
  // A Hijri year touches two years of the common era. Where the text says the month, that decides.
  const ah = Number(/^AH (\d+)$/.exec(end?.note ?? '')?.[1]);
  if (end && ah && end.p === 'year') {
    const y = yearOfHijriDeath(typeof r.summary?.en === 'string' ? r.summary.en : '', ah);
    if (y !== undefined && y !== end.y) { bump('dates: the year of a death by the Hijri month that the text gives'); console.log(`  ${idOf.get(r.id)}: died ${end.y} -> ${y}`); end = { ...end, y }; }
  }
  for (const n of fixesFile().notes.filter((x) => x.im === r.id)) {
    if (r.label.en !== n.label) throw new Error(`schema/record-fixes.json (notes) expects the label "${n.label}" for ${r.id}; islam.museum has "${r.label.en}"`);
    const d = n.at === 'start' ? start : end;
    if (!d || (d.y === n.year && !n.day)) throw new Error(`schema/record-fixes.json (notes): ${r.id} has ${d ? 'this year already' : 'no such date'}`);
    if (n.at === 'start') start = addNote(d, n.note); else end = addNote(d, n.note);
    src.push(n.src);
    notesUsed.add(n);
  }
  const rel: Rel[] = [];
  const seen = new Set<string>();
  const edge = (type: string, target: unknown, sources?: string[]) => {
    const pred = PRED[type];
    const tid = typeof target === 'string' ? idOf.get(target) : undefined;
    if (!pred) { bump(`edge dropped: predicate ${type} not carried over`); return; }
    if (!tid) { bump('edge dropped: target not copied'); return; }
    if (tid === id || seen.has(pred + tid)) return;
    seen.add(pred + tid);
    const s = (sources ?? []).map((x) => sIndex.get(sourceId(x) ?? '')).find((x) => x !== undefined) ?? 0;
    rel.push([pred, tid, { s }]);
  };
  for (const x of (r.relations ?? []) as any[]) {
    if (TURNED[x.type]) { turned.push({ from: r.id, pred: TURNED[x.type]!, to: String(x.target) }); continue; }
    edge(x.type, x.target, x.sources);
  }
  if (r.patron) edge('commissioned_by', r.patron);
  if (r.location) edge('located_in', r.location);
  for (const a of (r.authors ?? []) as any[]) edge('written_by', typeof a === 'string' ? a : a?.id);
  const wd = (q: string): number => {
    let i = src.findIndex((x) => x.id === 'source/wikidata' && x.loc === q);
    if (i < 0) { i = src.length; src.push({ id: 'source/wikidata', loc: q, url: `https://www.wikidata.org/wiki/${q}`, at: HARVESTED }); }
    return i;
  };
  const more: { geo?: [number, number]; ext: Record<string, string>; x: Record<string, unknown> } = { ext: {}, x: {} };
  const entity = joinedEntity.get(joined.get(r.id)?.[2] ?? (r.class === 'person' ? '' : String(r.external_ids?.wikidata ?? '')));
  if (entity) {
    const has = new Set(rel.map((x) => x[0]));
    for (const [p, [pred, role]] of Object.entries(LIFE)) {
      if (has.has(pred)) continue;
      for (const item of best(entity, p)) {
        const q = val<unknown>(item);
        const tid = typeof q === 'string' ? recordByQ(q) : undefined;
        if (!tid || tid === id || rel.some((x) => x[0] === pred && x[1] === tid)) continue;
        rel.push([pred, tid, { s: wd(entity.q), ...(role ? { role } : {}) }]);
        fromWikidata.add(`${pred} ${id} ${tid}`);
        bump('a joined record (schema/record-fixes.json): a relation from its entity');
      }
    }
    if (entity.sl.en) more.ext.enwiki = entity.sl.en;
    if (entity.sl.ar) more.ext.arwiki = entity.sl.ar;
    if (r.class !== 'person') {
      const point = first<[number, number]>(entity, 'P625');
      if (Array.isArray(point) && point.length === 2) more.geo = point;
      const picture = first<string>(entity, 'P18');
      if (typeof picture === 'string') more.x.p18 = picture;
      const pleiades = pleiadesOf.get(entity.q);
      if (pleiades) {
        if (entity.en !== pleiades[1]) throw new Error(`schema/record-fixes.json (pleiadesOf) expects the label "${pleiades[1]}" for ${entity.q}; the stored file has "${entity.en}"`);
        more.ext.pleiades = pleiades[2]!;
        src.push({ id: 'source/pleiades', loc: pleiades[2]!, url: `https://pleiades.stoa.org/places/${pleiades[2]}`, at: HARVESTED });
      }
      const cat = first<string>(entity, 'P373');
      if (typeof cat === 'string') more.x.commonscat = cat;
      if (!start) { const d = dateOf(entity, RULE.about, 'P571'); if (d) start = { ...d, s: wd(entity.q) }; }
    }
  }
  // The statements of rule of the stored Wikidata for this person. Each names Wikidata as its source.
  const wikidataId = r.class === 'person' ? wikidataIdOf(r) : undefined;
  if (wikidataId && !notSame.has(wikidataId)) {
    const after = (before: string, office: string, from: string) => {
      const tid = personByQ(before);
      if (!tid || tid === id || rel.some((x) => x[0] === 'successor_of' && x[1] === tid)) return;
      rel.push(['successor_of', tid, { s: wd(from), office: RULE.byQ.get(office)!.id }]);
      fromWikidata.add(`successor_of ${id} ${tid}`);
      bump(from === wikidataId ? 'rule from Wikidata: successor_of from "replaces"' : 'rule from Wikidata: successor_of from "replaced by" on the statement of the one before');
    };
    const said = new Set<string>();
    for (const st of withoutBareRepeats(ruleOf.get(wikidataId) ?? [])) {
      const office = RULE.byQ.get(st.office)!;
      const of = st.of ? RULE.jurisdiction.get(st.of) : undefined;
      const key = `${office.id}|${st.from ?? ''}|${of ?? ''}`;
      if (!said.has(key)) {
        said.add(key);
        const { office: _o, of: _j, replaces: _a, replacedBy: _b, ...dates } = st;
        rel.push(['held_office', office.id, { s: wd(wikidataId), ...dates, ...(of ? { of } : {}) }]);
        fromWikidata.add(`held_office ${id} ${office.id}`);
        bump('rule from Wikidata: held_office to an office of rule');
        if (st.from !== undefined || st.to !== undefined) bump('rule from Wikidata: held_office to an office of rule, with a year');
      }
      if (st.replaces) after(st.replaces, st.office, wikidataId);
    }
    for (const x of cameAfter.get(wikidataId) ?? []) after(x.before, x.office, x.before);
    // The years of a rule from a museum or a book, where Wikidata has none (schema/rulers.json, reigns).
    for (const x of RULE.reigns.get(wikidataId) ?? []) fromWikidata.add(`${x.office.startsWith('topic/') ? 'held_office' : 'ruler_of'} ${id} ${x.office}`);
    for (let i = RULE.addReigns(wikidataId, rel, src, '2026-12'); i > 0; i--) bump('rule: the years from a museum or a book (schema/rulers.json, reigns)');
  }
  // The chapter: of a person by the years in office that the stored Wikidata gives, and else by the dates of life; of
  // a state by its name; of another record by its date. A record with no date of its own takes the chapter of
  // islam.museum's own period where the two are the same time.
  const inOffice = wikidataId ? officeChapter.get(wikidataId) : undefined;
  if (inOffice) rel.push(['in_period', inOffice, { s: wd(wikidataId!), by: 'office' }]);
  else {
    const said = r.class === 'polity' ? chapterOfState(r.label.en, start, end) : undefined;
    const dated = r.class === 'person' ? (end ? chapterForDate(end, end.y - 10) : start ? chapterForDate(start, start.y + 30) : undefined)
      : start ? chapterForDate(start, start.y, end) : chapterForDate(end, end && end.y !== 1 ? end.y - 1 : end?.y);
    const own = said || dated ? undefined : PERIOD[(r.periods ?? [])[0]];
    if (own) bump('chapter from the period of islam.museum, for a record with no date');
    const chapter = said ?? dated?.id ?? ((r.periods ?? []).length === 1 ? own : undefined);
    if (chapter) rel.push(['in_period', chapter, { s: 0, by: said ? 'name' : dated ? 'date' : 'period' }]);
  }

  const facts: Fact[] = [];
  // Two dates that a later pass of islam.museum worked out ("derived") from the books that name a person, and that are
  // fewer than 15 years apart, are no birth and death: they are the years in which the person was active.
  // A rebel with followers who lived for one year is the same fault.
  const active = start && end ? (workedOut(r.born) && workedOut(r.died) && end.y - start.y < 15) || (onePass(r.born, r.died) && end.y - start.y < 8) : false;
  if (r.class === 'person' && start && end && active) {
    facts.push({ k: 'active', v: `${start.y}/${end.y}`, s: 0 });
    start = undefined; end = undefined;
    bump('dates: two worked-out years less than 15 years apart, kept as years of activity');
  }
  // islam.museum keeps two lists: `roles` (plain words: companion, scholar, ruler) and `occupations` (links to its
  // job records). The words are the facts here. Both lists are read: a record with an `occupations` list has a
  // `roles` list too, and reading only the first one lost the roles of a thousand people (the mark of a Companion
  // among them, which the builder needs for the honorific).
  const roles = new Set<string>();
  for (const o of [...(r.roles ?? []), ...(r.occupations ?? [])] as any[]) if (typeof o === 'string') roles.add(o.replace(/[_-]/g, ' '));
  for (const v of roles) { const word = VALUES.read('occupation', v, id); if (word) facts.push({ k: 'occupation', v: word, s: 0 }); }
  if (typeof r.status_now === 'string') facts.push({ k: 'state today', v: r.status_now.replace(/_/g, ' '), s: 0 });
  for (const m of (r.materials ?? []) as any[]) if (typeof m === 'string') facts.push({ k: 'material', v: m, s: 0 });

  const raw = typeof r.summary?.en === 'string' ? r.summary.en.replace(/[\u2066-\u2069]/g, '').trim() : '';
  const text = sayHijri(raw, { start, end }, r.class);
  if (text !== raw) bump('text: "AH" written after a bare year of the Hijra');
  // A person of public life who is alive: the museum gives the first sentence only, and none that judges.
  const living = r.class === 'person' && isLivingPolitician(r, start, end, firstSentence(text));
  const summary = living || draftCards.has(r.id) ? '' : text;
  if (living) bump('a living person of public life: the first sentence only, no summary');
  const opening = text ? firstSentence(text) : undefined;
  if (living && opening && JUDGES.test(opening)) bump('a living person of public life: a sentence that judges, left out');
  const geo = Array.isArray(r.coordinates) && r.coordinates.length === 2 ? r.coordinates
    : r.coordinates && typeof r.coordinates.lat === 'number' ? [r.coordinates.lat, r.coordinates.lon ?? r.coordinates.lng] : undefined;
  const flags: string[] = r.sensitivity || r.perspectives ? ['contested'] : [];
  if (r.class === 'person') {
    const q = r.external_ids?.wikidata ? String(r.external_ids.wikidata) : undefined;
    const wd = q ? wdOfPeople.get(q) : undefined;
    const why = [...imMarks(r, MARKS), ...(wd ? wdMarks(wd, MARKS) : []), ...listedMark(id, q, MARKS)];
    if (why.length) { flags.push(NO_DEPICTION); neverShownWhy.push({ id, label: r.label.en, why }); }
  }
  const rec: Rec = {
    id, kind: r.class === 'person' ? 'person' : kindOf(CLASS[r.class], r.kind), label: r.label.en, names,
    desc: living && opening && JUDGES.test(opening) ? undefined : opening, start, end,
    ...(geo && typeof geo[0] === 'number' && typeof geo[1] === 'number' ? { geo: [geo[0], geo[1]] as [number, number], geop: 'approx' as const }
      : more.geo ? { geo: more.geo, geop: 'approx' as const } : {}),
    rel, facts,
    ext: { im: r.id, ...(wikidataIdOf(r) ? { wikidata: wikidataIdOf(r)! } : {}), ...more.ext },
    x: { ...(summary ? { summary } : {}), ...more.x, ...(r.class === 'person' && (r.gender === 'female' || r.gender === 'male') ? { gender: r.gender } : {}) },
    src, prov: { by: 'ingest/islam-museum', v: 1 }, own: 'im',
    // A building in another country does not stand among the first of its age (the Dome of the Rock, a mosque in Washington).
    imp: r.class === 'building' && !(r.regions ?? []).includes('egypt-nile') ? 3 : r.importance === 1 ? 1 : r.importance === 2 || r.class !== 'work' ? 2 : 3,
    ...(flags.length ? { flags } : {}),
  };
  for (const row of addTies(rec as Required<Rec>, { im: r.id, label: labelThere.get(r.id)! }, r)) { tiesUsed.add(row); bump('people: the line that says what the person has to do with Egypt (schema/ties.json)'); }
  if (findBlocked(JSON.stringify(rec)).length) { bump('skip: content-safety'); idOf.delete(r.id); continue; }
  push(rec);
}
for (const row of [...tiesFile().books, ...tiesFile().im]) if (row.im && !tiesUsed.has(row)) throw new Error(`schema/ties.json names ${row.im}, and islam.museum publishes no such record about Egypt`);
for (const d of fixesFile().dates) if (d.im && !datesUsed.has(d)) throw new Error(`schema/record-fixes.json (dates) names ${d.im}, and islam.museum publishes no such record about Egypt`);
for (const n of fixesFile().notes) if (n.im && !notesUsed.has(n)) throw new Error(`schema/record-fixes.json (notes) names ${n.im}, and islam.museum publishes no such record about Egypt`);
// Drop edges to records that the content-safety test removed.
const alive = new Set([...out.values()].flat().map((r) => r.id));
{
  const byId = new Map([...out.values()].flat().map((r) => [r.id, r]));
  for (const t of turned) {
    const [subject, object] = [byId.get(idOf.get(t.to) ?? ''), idOf.get(t.from)];
    if (!subject || !object || !alive.has(object)) { bump('edge dropped: target not copied'); continue; }
    if (subject.rel!.some((x) => x[0] === t.pred && x[1] === object)) continue;
    const s = subject.src.push({ id: 'source/islam-museum', loc: t.from, url: `https://islam.museum/en/${t.from}/`, at: IM_COMMIT }) - 1;
    subject.rel!.push([t.pred, object, { s }]);
    bump(`a relation that islam.museum states on the other record: ${t.pred}`);
  }
}
const ownPlaces = new Set([...notWritten].map((imId) => idOf.get(imId)!));
// A relation that comes from Wikidata points to a record of the Wikidata tool: an office of rule has the id that
// schema/rulers.json gives it, and a person was found in the records. The check `schema` proves that each exists.
for (const recs of out.values()) {
  for (const r of recs) r.rel = (r.rel ?? []).filter(([p, t]) => p === 'in_period' || alive.has(t) || ownPlaces.has(t) || fromWikidata.has(`${p} ${r.id} ${t}`));
}

// The cited sources.
let nSources = 0;
for (const s of [...usedSources].sort()) {
  const r = sourceRecs.get(s);
  if (!r || registry.has(s)) continue; // already one of this museum's own sources (for example source/wikidata)
  const slug = s.split('/')[1];
  if (!isSlug(slug)) continue;
  const issued = r.issued?.['date-parts']?.[0]?.[0];
  const rec: Rec = {
    id: s, kind: kindOf('source', r.type ?? r.kind), label: String(r.title?.en ?? r.title ?? r.label?.en ?? slug),
    desc: typeof r.summary?.en === 'string' ? firstSentence(r.summary.en) : undefined,
    ...(typeof issued === 'number' && issued !== 0 ? { start: { y: issued, p: 'year' as const } } : {}),
    facts: [
      ...(r.author ? [{ k: 'author', v: Array.isArray(r.author) ? r.author.map((a: any) => a.literal ?? [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean).join('; ') : String(r.author) }] : []),
      ...(r.publisher ? [{ k: 'publisher', v: String(r.publisher) }] : []),
      ...(r.language ? [{ k: 'language', v: String(r.language) }] : []),
    ].filter((f) => f.v),
    ...(typeof r.URL === 'string' && /^https?:\/\//.test(r.URL) ? { page: r.URL } : {}),
    ext: { im: s },
    src: [{ id: 'source/islam-museum', loc: s, url: `https://islam.museum/en/${s}/`, at: IM_COMMIT }],
    prov: { by: 'ingest/islam-museum', v: 1 }, own: 'im', imp: 3,
  };
  if (findBlocked(JSON.stringify(rec)).length) { bump('skip: content-safety (source)'); continue; }
  registry.claim(s, [`im:${s}`]);
  push(rec);
  nSources++;
}
// A record may cite a source that was not written (unknown slug or removed). Remove such citations.
const sourcesAlive = new Set([...(out.get('source') ?? []).map((r) => r.id)]);
for (const [cls, recs] of out) {
  if (cls === 'source') continue;
  for (const r of recs) {
    const keep = r.src.map((s, i) => i === 0 || sourcesAlive.has(s.id) || registry.has(s.id));
    if (keep.every(Boolean)) continue;
    const remap = new Map<number, number>();
    const src: Src[] = [];
    r.src.forEach((s, i) => { if (keep[i]) { remap.set(i, src.length); src.push(s); } });
    r.src = src;
    for (const e of r.rel ?? []) if (e[2] && typeof e[2].s === 'number') e[2].s = remap.get(e[2].s as number) ?? 0;
  }
}
// An id is permanent: an id of the last run must still have its record, lead to another one (schema/record-fixes.json), or be gone with a reason (schema/former.json).
const today = new Set([...out.values()].flat().map((r) => r.id));
const gone = (JSON.parse(readFileSync(join(ROOT, 'schema', 'former.json'), 'utf8')) as { gone: Record<string, string> }).gone;
const lost = [...before.values()].filter((id) => !today.has(id) && !registry.has(id) && !gone[id]?.trim()).sort();
if (lost.length) throw new Error(`${lost.length} ids of the last run have no record now, and schema/record-fixes.json (former) says of none where it leads, nor schema/former.json (gone) why it is gone:\n  ${lost.join('\n  ')}`);
const written: Record<string, number> = {};
VALUES.done();
for (const [cls, recs] of [...out].sort()) written[cls] = writeShards(cls, 'im', recs);
// The flagged people and the marks that gave the flag, for a person to review.
const kept = new Set((out.get('person') ?? []).map((r) => r.id));
mkdirSync(join(WORK, 'no-depiction'), { recursive: true });
const neverShown = neverShownWhy.filter((x) => kept.has(x.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
writeFileSync(join(WORK, 'no-depiction', 'im.json'), JSON.stringify({ flagged: neverShown }, null, 1) + '\n');
stats['flag no-depiction (people who are never shown)'] = neverShown.length;
console.log('written', written, 'sources copied', nSources);
console.log(Object.entries(stats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${v}  ${k}`).join('\n'));
