// Step 2 of the Wikidata ingest: compact entities → records of people, monuments, events, works, states,
// deities, groups, topics, holders and objects. Every record of the class `place` belongs to the places ingest,
// which reads the same work file. Run this tool after `islam-museum.ts`: an entity that islam.museum already
// keeps (the same Wikidata id, or the same name and year of death) is not made twice.
//
//   node tools/ingest/wikidata.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { chapterForDynasty, chapterForYear, chaptersInText, dateFromWikidata, endCannotBe } from './lib/chronology.ts';
import { writeShards } from './lib/jsonl.ts';
import { ROOT } from './lib/paths.ts';
import { Registry } from './lib/registry.ts';
import { officeDates, officeStatements, ruleReader, samePerson } from './lib/rule.ts';
import { slugify } from './lib/slug.ts';
import type { DateV, Fact, Name, Rec, Rel, Src } from './lib/types.ts';
import { best, classify, first, HARVESTED, ids, needQualifiers, quals, val, wdEntities, wdLabels, type WdEntity, type WdTime } from './lib/wd.ts';

// The statements of rule need the jurisdiction and the mark of an approximate date (see lib/rule.ts).
needQualifiers(['P1001', 'P1480']);
// The offices of rule over Egypt (schema/rulers.json). Each is a record of this tool, whatever its type in the
// source and whether its entity is in the stored file or only its label: a statement of such an office is then a
// relation `held_office` with its years, and not a fact that loses them, or nothing at all.
const RULE = ruleReader();
// A description that says what the entity is in Wikimedia, and nothing about the office.
const WIKIMEDIA_DESC = /^Wikimedia (list article|disambiguation page|category|template)$/i;
// Kinds with many entities that are a name and a coordinate only. They need one more sign of substance.
const THIN = new Set(['mosque', 'church', 'cemetery', 'street', 'building', 'coin', 'artefact', 'house', 'park', 'square',
  'tomb', 'mausoleum', 'figurine', 'vessel', 'amulet', 'statue', 'model', 'music', 'television-series', 'periodical',
  'government-body', 'institute', 'football-club', 'sports-club', 'bridge', 'cabinet']);

const ORDINALS: Record<string, number> = {};
['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth',
  'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth', 'Seventeenth', 'Eighteenth', 'Nineteenth', 'Twentieth',
  'Twenty-first', 'Twenty-second', 'Twenty-third', 'Twenty-fourth', 'Twenty-fifth', 'Twenty-sixth', 'Twenty-seventh',
  'Twenty-eighth', 'Twenty-ninth', 'Thirtieth', 'Thirty-first'].forEach((w, i) => { ORDINALS[w.toLowerCase()] = i + 1; });

const labels = wdLabels();
// Records that exist already, by class, name and year, to find an entity that another source already keeps.
const existing = new Map<string, string>();
// The years of life of the people that another source keeps with a Wikidata id, to see a wrong id.
const lifeOf = new Map<string, { start?: DateV; end?: DateV }>();
const nameKey = (cls: string, label: string, y: number | undefined) => `${cls}|${slugify(label)}|${y ?? ''}`;
const registry = Registry.load((rec) => {
  if (rec.prov.by === 'ingest/wikidata') return true;
  const cls = rec.id.slice(0, rec.id.indexOf('/'));
  if (cls === 'person' && rec.end) existing.set(nameKey(cls, rec.label, rec.end.y), rec.id);
  if (cls === 'person' && rec.ext?.wikidata) lifeOf.set(rec.id, { start: rec.start, end: rec.end });
  return false;
});
const stats: Record<string, number> = {};
const bump = (k: string) => { stats[k] = (stats[k] ?? 0) + 1; };

// Referenced entities whose label names a listed organisation. An entity that points to one is left out.
const blockedRefs = new Set<string>();
for (const [q, l] of labels) {
  if (findBlocked([l.en, l.ar, l.den].filter(Boolean).join(' \n ')).length) blockedRefs.add(q);
}
const SENSITIVE_PROPS = ['P463', 'P102', 'P108', 'P106', 'P1344', 'P607', 'P793', 'P710', 'P39', 'P361', 'P138',
  'P921', 'P180', 'P54', 'P737', 'P1066', 'P112', 'P127'];
// The museum's own caution for short Wikidata descriptions (schema/caution.json).
const CAUTION = JSON.parse(readFileSync(join(ROOT, 'schema', 'caution.json'), 'utf8'));
const PERSON_DESC = new RegExp(CAUTION.person_desc, 'i');
const PERSON_OCCUPATION = new RegExp(CAUTION.person_occupation, 'i');
const EVENT_DESC = new RegExp(CAUTION.event_desc, 'i');
const KEEP = new Set<string>(CAUTION.keep.map((k: { wikidata: string }) => k.wikidata));

type Kept = { e: WdEntity; cls: string; kind: string; imp: 1 | 2 | 3 };
const kept: Kept[] = [];
const labelOf = (q: string): string | undefined => labels.get(q)?.en;
const importance = (e: WdEntity): 1 | 2 | 3 => (e.nsl >= 40 ? 1 : e.nsl >= 10 ? 2 : 3);
const push = <K, V>(m: Map<K, V[]>, k: K, v: V): void => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
// The offices of rule that are in the stored file, and what the statements of rule of other people say about a
// person: "replaced by" on the statement of the one before is "successor of" on the record of the one after.
const officeInFile = new Set<string>();
const cameAfter = new Map<string, { before: string; office: string }[]>();
// An entity whose Wikidata id stands on the record of another person: another source keeps the id, and the years
// of life contradict (lib/rule.ts). No relation of this tool points to that record through this entity.
const notSame = new Set<string>();

function substance(e: WdEntity): boolean {
  return Boolean(e.sl.en || e.sl.ar || e.c.P18 || e.c.P571 || e.c.P580 || e.c.P585 || e.c.P373 || e.c.P84 ||
    e.c.P112 || e.c.P88 || e.c.P1435 || e.c.P189 || e.c.P195);
}

for (const e of wdEntities()) {
  const office = RULE.byQ.get(e.q);
  if (office) {
    if (e.en !== office.label) throw new Error(`schema/rulers.json expects the label "${office.label}" for ${e.q}; the stored file has "${e.en}"`);
    officeInFile.add(e.q);
    kept.push({ e, cls: 'topic', kind: 'office', imp: importance(e) });
    bump('office of rule (schema/rulers.json): a record from its entity');
    continue;
  }
  if (ids(e, 'P31').includes('Q5')) {
    const other = registry.lookup([`wikidata:${e.q}`]);
    if (other && lifeOf.has(other) && !samePerson(lifeOf.get(other), { born: dateFromWikidata(first<WdTime>(e, 'P569')), died: dateFromWikidata(first<WdTime>(e, 'P570')) })) {
      notSame.add(e.q);
      bump('another source keeps the Wikidata id on the record of another person (the years of life contradict): no relation points to it');
      console.log(`  ${other} carries the Wikidata id ${e.q}, "${e.en}"${e.den ? ` (${e.den})` : ''}: the years of life contradict`);
    }
    for (const st of officeStatements(e, RULE.about)) {
      if (st.replacedBy && st.replacedBy !== e.q && RULE.isRule(st)) push(cameAfter, st.replacedBy, { before: e.q, office: st.office });
    }
  }
  const c = classify(e);
  if (c === 'skip') { bump('skip: type left out on purpose'); continue; }
  if (!c) { bump('skip: no mapped type'); continue; }
  const { cls, kind } = c;
  if (cls === 'place') { bump('left to the places ingest'); continue; }
  if (!e.en) { bump('skip: no English label'); continue; }
  if (/^Q\d+$/.test(e.en)) { bump('skip: no English label'); continue; }
  if (THIN.has(kind) && !substance(e)) { bump(`skip: thin ${kind}`); continue; }
  if (cls === 'person') {
    if (!(e.sl.en || e.sl.ar || e.sl.arz || e.c.P39 || e.c.P97)) { bump('skip: person with no article and no office'); continue; }
    const occ = ids(e, 'P106').map((q) => labelOf(q) ?? '').join(' | ');
    if (!KEEP.has(e.q) && (PERSON_OCCUPATION.test(occ) || PERSON_DESC.test(e.den ?? ''))) { bump('skip: caution (the description of a person)'); continue; }
  }
  if (cls === 'event' && !KEEP.has(e.q) && EVENT_DESC.test(e.den ?? '')) { bump('skip: caution (the description of an event)'); continue; }
  if (SENSITIVE_PROPS.some((p) => ids(e, p).some((q) => blockedRefs.has(q)))) { bump('skip: content-safety (linked to a listed organisation)'); continue; }
  kept.push({ e, cls, kind, imp: importance(e) });
}
// An office of rule whose entity is not in the stored file: the harvest of labels holds its label and its
// description, and the record says no more than these.
for (const office of RULE.byQ.values()) {
  if (officeInFile.has(office.wikidata)) continue;
  const l = labels.get(office.wikidata);
  if (l?.en !== office.label) throw new Error(`schema/rulers.json expects the label "${office.label}" for ${office.wikidata}; the harvest of labels has "${l?.en}"`);
  if (findBlocked([l.en, l.ar, l.den].filter(Boolean).join(' \n ')).length) throw new Error(`The office ${office.wikidata} names a listed organisation`);
  const den = l.den && !WIKIMEDIA_DESC.test(l.den) ? l.den : undefined;
  kept.push({ e: { q: office.wikidata, en: l.en, ar: l.ar, den, sl: {}, nsl: 0, c: {} }, cls: 'topic', kind: 'office', imp: 3 });
  bump('office of rule (schema/rulers.json): a record from its label, the entity is not in the stored file');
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
  const known = registry.lookup([key]);
  if (known) { idOf.set(k.e.q, known); bump('already kept by another source (same Wikidata id)'); continue; }
  const base = slugify(k.e.en!);
  if (!base) { bump('skip: label gives no slug'); continue; }
  const born = dateFromWikidata(first<WdTime>(k.e, 'P569'));
  const died = dateFromWikidata(first<WdTime>(k.e, 'P570'));
  const twin = k.cls === 'person' && died ? existing.get(nameKey('person', k.e.en!, died.y)) : undefined;
  if (twin) { idOf.set(k.e.q, twin); bump('already kept by another source (same name and year of death)'); continue; }
  const q = k.e.q.toLowerCase();
  const cands = k.cls === 'person'
    ? [base, yearTag(born) && `${base}-${yearTag(born)}`, yearTag(died) && `${base}-d-${yearTag(died)}`, `${base}-${q}`]
    : [base, `${base}-${k.kind}`, `${base}-${q}`];
  const id = registry.mint(k.cls, cands.filter((x): x is string => Boolean(x)), [key]);
  idOf.set(k.e.q, id);
  mine.add(k.e.q);
}
const resolve = (q: string): string | undefined => (notSame.has(q) ? undefined : idOf.get(q) ?? registry.lookup([`wikidata:${q}`]));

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
// Property → fact key, for values that are shown by their label when the target is not a record.
const FACT: Record<string, string> = {
  P106: 'occupation', P27: 'citizenship', P1412: 'language', P136: 'genre', P364: 'language', P407: 'language',
  P186: 'material', P149: 'style', P1435: 'heritage status', P2596: 'culture', P2348: 'period', P641: 'sport',
  P166: 'award', P39: 'office', P97: 'title', P195: 'collection', P189: 'found at', P69: 'educated at',
  P131: 'located in', P276: 'location', P19: 'born in', P20: 'died in', P119: 'buried in', P53: 'family',
  P84: 'architect', P112: 'founder', P88: 'commissioned by', P50: 'author', P57: 'director', P86: 'composer',
  P108: 'employer', P463: 'member of', P138: 'named after', P361: 'part of', P206: 'beside',
};
const EDGE_QUALS: Record<string, string> = { P580: 'from', P582: 'to', P585: 'at', P1545: 'ordinal' };

function build(k: Kept, id: string): Rec {
  const e = k.e;
  const names: Name[] = [];
  if (e.ar) names.push({ t: e.ar, lang: 'ar', s: 0 });
  for (const a of (e.aen ?? []).slice(0, 8)) if (a !== e.en) names.push({ t: a, lang: 'en', type: 'variant', s: 0 });
  for (const a of (e.aar ?? []).slice(0, 4)) if (a !== e.ar) names.push({ t: a, lang: 'ar', type: 'variant', s: 0 });
  for (const p of ['P1705', 'P1559', 'P1448']) {
    for (const item of e.c[p] ?? []) {
      const v = val<{ mt?: string; l?: string }>(item);
      if (v?.mt && v.l && !names.some((n) => n.t === v.mt) && v.mt !== e.en) names.push({ t: v.mt, lang: v.l, type: 'native', s: 0 });
    }
  }
  const hiero = (e.c.P7383 ?? []).map((x) => val<string>(x)).filter((x) => typeof x === 'string');

  let start: DateV | undefined;
  let end: DateV | undefined;
  if (k.cls === 'person') {
    start = dateFromWikidata(first<WdTime>(e, 'P569'));
    end = dateFromWikidata(first<WdTime>(e, 'P570'));
  } else if (k.cls === 'work') {
    start = dateFromWikidata(first<WdTime>(e, 'P577') ?? first<WdTime>(e, 'P571'));
  } else {
    start = dateFromWikidata(first<WdTime>(e, 'P571') ?? first<WdTime>(e, 'P580') ?? first<WdTime>(e, 'P585'));
    end = dateFromWikidata(first<WdTime>(e, 'P576') ?? first<WdTime>(e, 'P582'));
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
  if (start && end && end.y < start.y) { end = undefined; start = undefined; bump('dates dropped: end before start'); }

  let rel: Rel[] = [];
  const facts: Fact[] = [];
  const seenRel = new Set<string>();
  const seenFact = new Set<string>();
  for (const [p, items] of Object.entries(e.c)) {
    const pred = EDGE[p];
    const factKey = FACT[p];
    if (!pred && !factKey) continue;
    for (const item of best(e, p)) {
      const q = val<unknown>(item);
      if (typeof q !== 'string' || !/^Q\d+$/.test(q) || q === e.q || q === 'Q79') continue;
      const target = pred ? resolve(q) : undefined;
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
        // The jurisdiction of an office that names no country ("Amir" of the Tulunids), where it is a record.
        const of = office && typeof quals(item).P1001 === 'string' ? resolve(quals(item).P1001 as string) : undefined;
        if (of && of !== id) qual.of = of;
        const key = `${pred}|${target}|${qual.from ?? ''}${of ? '|' + of : ''}`;
        if (!seenRel.has(key)) { seenRel.add(key); rel.push([pred, target, qual]); }
      } else if (factKey) {
        const label = labelOf(q);
        if (!label || /^Q\d+$/.test(label)) continue;
        if (findBlocked(label).length) continue;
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
  // The source often gives an office twice, as a position with years and as a title with none. The relation with
  // no date is left out where the same office, in the same jurisdiction, has one with a date.
  const dated = (q: Record<string, unknown> | undefined) => q !== undefined && ['from', 'to', 'fromd', 'tod', 'at', 'atd'].some((x) => q[x] !== undefined);
  const officeKey = (r: Rel) => `${r[1]}|${r[2]?.of ?? ''}`;
  const withDate = new Set(rel.filter((r) => r[0] === 'held_office' && dated(r[2])).map(officeKey));
  rel = rel.filter((r) => r[0] !== 'held_office' || dated(r[2]) || !withDate.has(officeKey(r)));
  // Who came before in an office of rule. The statement of this person says "replaces"; the statement of the one
  // before says "replaced by", and then that entity is the source of the relation.
  const src: Src[] = [{ id: 'source/wikidata', loc: e.q, url: `https://www.wikidata.org/wiki/${e.q}`, at: HARVESTED }];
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
    for (const r of rel) {
      if (r[0] !== 'held_office' || !RULE.offices.has(r[1])) continue;
      bump('rule: held_office to an office of rule');
      if (r[2]?.from !== undefined || r[2]?.to !== undefined) bump('rule: held_office to an office of rule, with a year');
      if (r[2]?.circa) bump('rule: held_office to an office of rule, marked as approximate');
    }
  }
  // The newest population figure.
  const pops = (e.c.P1082 ?? []).map((x) => ({ n: val<number>(x), y: dateFromWikidata(quals(x).P585 as WdTime | undefined)?.y }))
    .filter((x) => typeof x.n === 'number').sort((a, b) => (b.y ?? -1e9) - (a.y ?? -1e9));
  if (pops.length) facts.push({ k: 'population', v: pops[0].n, ...(pops[0].y ? { at: String(pops[0].y) } : {}), s: 0 });
  const num = (p: string, kname: string, u: string) => {
    const v = first<number>(e, p);
    if (typeof v === 'number' && Number.isFinite(v)) facts.push({ k: kname, v: Math.round(v * 100) / 100, u, s: 0 });
  };
  num('P2044', 'elevation', 'm'); num('P2048', 'height', 'm'); num('P2043', 'length', 'km'); num('P2046', 'area', 'km²');
  const inv = first<string>(e, 'P217');
  if (typeof inv === 'string') facts.push({ k: 'inventory number', v: inv, s: 0 });
  const site = first<string>(e, 'P856');
  if (typeof site === 'string' && /^https?:\/\//.test(site)) facts.push({ k: 'website', v: site, s: 0 });
  if (floruit) facts.push({ k: 'active', v: `${floruit[0]?.y ?? ''}/${floruit[1]?.y ?? ''}`, s: 0 });

  // Time: the chapter. A dynasty takes it from its number; other records from their dates or their period words.
  const x: Record<string, unknown> = {};
  let chapter: string | undefined;
  if (k.kind === 'dynasty') {
    const m = /^(.+?) Dynasty of Egypt$/.exec(e.en!);
    const n = m ? ORDINALS[m[1].toLowerCase()] : undefined;
    if (n) { x.dynasty = n; chapter = chapterForDynasty(n)?.id; }
  }
  if (!chapter) {
    const periodWords = ids(e, 'P2348').map((q) => labelOf(q) ?? '').join(' | ');
    chapter = chaptersInText(periodWords)[0];
  }
  if (!chapter) {
    const y = k.cls === 'person' ? (end?.y !== undefined ? end.y - 10 : start?.y !== undefined ? start.y + 30 : floruit?.[0]?.y)
      : start?.y ?? end?.y;
    if (y !== undefined) chapter = chapterForYear(y)?.id;
  }
  if (chapter) rel.push(['in_period', chapter, { s: 0, by: 'date' }]);

  const geo = first<[number, number]>(e, 'P625');
  const ext: Record<string, string> = { wikidata: e.q };
  const put = (key: string, p: string) => { const v = first<string>(e, p); if (typeof v === 'string') ext[key] = v; };
  put('geonames', 'P1566'); put('pleiades', 'P1584'); put('viaf', 'P214'); put('imdb', 'P345'); put('whs', 'P757');
  if (e.sl.en) ext.enwiki = e.sl.en;
  if (e.sl.ar) ext.arwiki = e.sl.ar;
  const p18 = first<string>(e, 'P18');
  if (typeof p18 === 'string') x.p18 = p18;
  const cat = first<string>(e, 'P373');
  if (typeof cat === 'string') x.commonscat = cat;
  if (hiero.length) x.hiero_markup = hiero;

  const desc = e.den && !findBlocked(e.den).length ? e.den.charAt(0).toUpperCase() + e.den.slice(1) : undefined;
  return {
    id, kind: k.kind, label: e.en!, names, desc, start, end,
    ...(Array.isArray(geo) && geo.length === 2 ? { geo, geop: 'approx' as const } : {}),
    rel, facts, ext, ...(Object.keys(x).length ? { x } : {}),
    src, prov: { by: 'ingest/wikidata', v: 1 }, imp: k.imp,
  };
}

const byClass = new Map<string, Rec[]>();
for (const k of kept) {
  if (!mine.has(k.e.q)) continue;
  const rec = build(k, idOf.get(k.e.q)!);
  // Last line of the hard block: the finished record is tested as a whole.
  if (findBlocked(JSON.stringify(rec)).length) { bump('skip: content-safety (finished record)'); continue; }
  (byClass.get(k.cls) ?? byClass.set(k.cls, []).get(k.cls)!).push(rec);
}
// Edges may point to a record that the last test removed. Drop those edges.
const alive = new Set<string>();
for (const recs of byClass.values()) for (const r of recs) alive.add(r.id);
for (const recs of byClass.values()) {
  for (const r of recs) {
    r.rel = (r.rel ?? []).filter(([, target]) => alive.has(target) || registry.has(target));
  }
}
const written: Record<string, number> = {};
for (const [cls, recs] of [...byClass].sort()) written[cls] = writeShards(cls, 'wikidata', recs);
console.log('written', written);
console.log(Object.entries(stats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${v}  ${k}`).join('\n'));
