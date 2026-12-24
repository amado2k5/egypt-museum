// Step 2 of the Wikidata ingest: compact entities → records of people, monuments, events, works, states,
// deities, groups, topics, holders and objects. Every record of the class `place` belongs to the places ingest,
// which reads the same work file. Run this tool after `islam-museum.ts`: an entity that islam.museum already
// keeps (the same Wikidata id, or the same name and year of death) is not made twice.
//
//   node tools/ingest/wikidata.ts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { chapterForDynasty, chapterForYear, chaptersInText, dateFromWikidata, endCannotBe } from './lib/chronology.ts';
import { writeShards } from './lib/jsonl.ts';
import { measureFacts, readMeasures } from './lib/measures.ts';
import { labelProblems, listedMark, loadMarks, NO_DEPICTION, wdMarks } from './lib/no-depiction.ts';
import { ROOT, WORK } from './lib/paths.ts';
import { Registry } from './lib/registry.ts';
import { slugify } from './lib/slug.ts';
import type { DateV, Fact, Name, Rec, Rel } from './lib/types.ts';
import { holderKind, inventoryKey } from './lib/holders.ts';
import { middle } from '../../site/lib/dates.ts';
import { best, classify, first, ids, quals, val, wdEntities, wdLabels, type WdEntity, type WdTime } from './lib/wd.ts';

const HARVESTED = '2026-12';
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
// Objects that a museum's own records hold, by holder and accession number.
const atMuseum = new Map<string, string>();
const nameKey = (cls: string, label: string, y: number | undefined) => `${cls}|${slugify(label)}|${y ?? ''}`;
const registry = Registry.load((rec) => {
  if (rec.prov.by === 'ingest/wikidata') return true;
  const cls = rec.id.slice(0, rec.id.indexOf('/'));
  if (cls === 'person' && rec.end) existing.set(nameKey(cls, rec.label, rec.end.y), rec.id);
  if (cls === 'object') {
    const n = rec.facts?.find((f) => f.k === 'accession number')?.v;
    for (const e of rec.rel ?? []) if (e[0] === 'held_by' && n) atMuseum.set(inventoryKey(e[1], String(n)), rec.id);
  }
  return false;
}, { remember: true });
const stats: Record<string, number> = {};
const bump = (k: string) => { stats[k] = (stats[k] ?? 0) + 1; };

// The people who are never shown (schema/no-depiction.json). Each statement of that list carries the label of
// its value; a label that the harvest gives otherwise stops the run, because a wrong identifier looks like a
// right one.
const MARKS = loadMarks();
{
  const wrong = labelProblems(MARKS, (q) => labels.get(q)?.en);
  if (wrong.length) throw new Error(`schema/no-depiction.json: ${wrong.join('; ')}`);
}
const neverShownWhy: { id: string; label: string; wikidata: string; why: string[] }[] = [];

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

function substance(e: WdEntity): boolean {
  return Boolean(e.sl.en || e.sl.ar || e.c.P18 || e.c.P571 || e.c.P580 || e.c.P585 || e.c.P373 || e.c.P84 ||
    e.c.P112 || e.c.P88 || e.c.P1435 || e.c.P189 || e.c.P195);
}

for (const e of wdEntities()) {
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
  const imp = e.nsl >= 40 ? 1 : e.nsl >= 10 ? 2 : 3;
  kept.push({ e, cls, kind, imp });
}

// Mint ids: the most prominent entity gets the plain slug.
kept.sort((a, b) => a.imp - b.imp || b.e.nsl - a.e.nsl || Number(a.e.q.slice(1)) - Number(b.e.q.slice(1)));
const idOf = new Map<string, string>();
const mine = new Set<string>();
function yearTag(d: DateV | undefined): string | undefined {
  return d ? (d.y < 0 ? `${-d.y}-bce` : `${d.y}`) : undefined;
}
for (const k of kept) {
  const key = `wikidata:${k.e.q}`;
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
const resolve = (q: string): string | undefined => idOf.get(q) ?? registry.lookup([`wikidata:${q}`]);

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
  if (blockedRefs.has(q) || findBlocked([label, e?.den ?? l?.den].filter(Boolean).join(' \n ')).length) { bump('holders: content-safety'); continue; }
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

const measures = readMeasures();
function build(k: Kept, id: string): Rec {
  const e = k.e;
  const names: Name[] = [];
  // A name stands as Arabic only when it is written in Arabic letters. The Arabic field of Wikidata also holds
  // Latin text ("Hizb Misr El-Fatah", "TT1") and, for the gold dinar, Japanese.
  const arabic = (t: string) => /\p{Script=Arabic}/u.test(t);
  if (e.ar && arabic(e.ar)) names.push({ t: e.ar, lang: 'ar', s: 0 });
  for (const a of (e.aen ?? []).slice(0, 8)) if (a !== e.en) names.push({ t: a, lang: 'en', type: 'variant', s: 0 });
  for (const a of [e.ar, ...(e.aar ?? []).slice(0, 4)]) {
    if (!a || names.some((n) => n.t === a)) continue;
    if (arabic(a)) names.push({ t: a, lang: 'ar', type: 'variant', s: 0 });
    else if (/^[\p{Script=Latin}\P{L}]+$/u.test(a) && /\p{L}/u.test(a)) { if (a !== e.en) names.push({ t: a, lang: 'und-Latn', type: 'variant', s: 0 }); }
    else bump('names: neither Arabic nor Latin letters in the Arabic field');
  }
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

  const rel: Rel[] = [];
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
      // "Collection: British Museum" on a painter says where works of the painter are; nobody holds the painter.
      const target = pred && !(p === 'P195' && k.cls !== 'object' && k.cls !== 'work' && k.cls !== 'monument') ? resolve(q) : undefined;
      if (target && target !== id) {
        const qual: Record<string, unknown> = { s: 0 };
        for (const [qp, name] of Object.entries(EDGE_QUALS)) {
          const qv = quals(item)[qp];
          if (qv && typeof qv === 'object') { const d = dateFromWikidata(qv as WdTime); if (d) qual[name] = d.y; }
          else if (typeof qv === 'string') qual[name] = qv;
        }
        if (p === 'P25') qual.role = 'mother';
        if (p === 'P22') qual.role = 'father';
        const key = `${pred}|${target}|${qual.from ?? ''}`;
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
  if (typeof site === 'string' && /^https?:\/\//.test(site)) {
    if (/&(?:amp|quot|lt|gt|#\d+);|\s/.test(site)) bump('website: a broken address, left out');
    else facts.push({ k: 'website', v: site, s: 0 });
  }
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
    // "The 20th century" is stored as one year, its last; the middle of the time that a date can mean decides.
    const rough = (d: { p?: string }) => d.p === 'century' || d.p === 'millennium';
    const y = k.cls === 'person' ? (end ? middle(end) - (rough(end) ? 0 : 10) : start ? middle(start) + (rough(start) ? 0 : 30) : floruit?.[0]?.y)
      : start ? middle(start) : end && middle(end);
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
  // A prophet, a Companion or a figure of the stories of the prophets is never shown: the statements of the
  // entity, or the hand list.
  const never = k.cls === 'person' ? [...wdMarks(e, MARKS), ...listedMark(id, e.q, MARKS)] : [];
  if (never.length) neverShownWhy.push({ id, label: e.en!, wikidata: e.q, why: never });
  return {
    id, kind: k.kind, label: e.en!, names, desc, start, end,
    ...(Array.isArray(geo) && geo.length === 2 ? { geo, geop: 'approx' as const } : {}),
    rel, facts, ext, ...(Object.keys(x).length ? { x } : {}),
    src: [{ id: 'source/wikidata', loc: e.q, url: `https://www.wikidata.org/wiki/${e.q}`, at: HARVESTED }],
    prov: { by: 'ingest/wikidata', v: 1 }, imp: k.imp, aliases: registry.aliasesOf(id),
    ...(never.length ? { flags: [NO_DEPICTION] } : {}),
  };
}

const byClass = new Map<string, Rec[]>([['holder', smallHolders]]);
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
// The flagged people and the statements that gave the flag, for a person to review.
const neverShown = neverShownWhy.filter((x) => alive.has(x.id)).sort((a, b) => (a.id < b.id ? -1 : 1));
mkdirSync(join(WORK, 'no-depiction'), { recursive: true });
writeFileSync(join(WORK, 'no-depiction', 'wikidata.json'), JSON.stringify({ flagged: neverShown }, null, 1) + '\n');
stats['flag no-depiction (people who are never shown)'] = neverShown.length;
console.log('written', written);
console.log(Object.entries(stats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${v}  ${k}`).join('\n'));
// The ids that this tool gave before and that nothing carries now. An entity that a museum's own record has taken
// over is not among them: that record carries the old id as an alias (`objects/lib.ts`).
const lost = registry.lost(new Set([...byClass.values()].flat().map((r) => r.id)));
console.log(`ids of the run before that no record carries now: ${lost.length}${lost.length ? `\n  ${lost.slice(0, 40).join('\n  ')}` : ''}`);
