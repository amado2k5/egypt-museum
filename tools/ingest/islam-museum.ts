// Copies islam.museum's published records about Egypt into this museum, read-only, with a link back.
// islam.museum stays the owner: these records are regenerated from its repository and never edited here.
// Input: $EGYPT_WORK/im/records.jsonl, made by tools/ingest/im_export.py from islam.museum's main branch.
//
// One thing is added to the record of a person, and nothing of islam.museum's is changed for it: the statements
// of rule over Egypt that the stored Wikidata holds for the same Wikidata id (schema/rulers.json lists the
// offices). Each is a relation `held_office` or `successor_of` that names Wikidata as its own source. The reason:
// this museum's Wikidata tool writes no record for an entity that islam.museum keeps, so the presidents, the
// sultans and the governors that islam.museum keeps had no office of rule at all.
// Input for that: $EGYPT_WORK/wd/compact.jsonl.
//
//   node tools/ingest/islam-museum.ts
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { chapterForYear } from './lib/chronology.ts';
import { readJsonl, writeShards } from './lib/jsonl.ts';
import { DATA, ROOT, WORK } from './lib/paths.ts';
import { Registry } from './lib/registry.ts';
import { dateFromWikidata } from './lib/chronology.ts';
import { officeStatements, ruleReader, samePerson, withoutBareRepeats, type OfficeStatement } from './lib/rule.ts';
import { isSlug } from './lib/slug.ts';
import type { DateV, Fact, Name, Rec, Rel, Src } from './lib/types.ts';
import { first, HARVESTED, ids, needQualifiers, wdEntities, type WdTime } from './lib/wd.ts';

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
  influenced: 'influenced_by', site_of: 'occurred_at',
};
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

const chosen = all.filter((r) => {
  if (!CLASS[r.class] || r.class === 'source') return false;
  if (r.status?.review !== 'published' || !r._strong) return false;
  if (r.class === 'work' && SKIP_WORK_KINDS.has(r.kind)) { bump('skip: work kind not copied'); return false; }
  if (!r.label?.en) { bump('skip: no English label'); return false; }
  return true;
});
const registry = Registry.load((rec) => rec.own === 'im' || rec.prov.by === 'ingest/islam-museum');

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
  const keys = [`im:${r.id}`, ...(r.external_ids?.wikidata ? [`wikidata:${r.external_ids.wikidata}`] : [])];
  if (r.class === 'place') {
    if (!havePlaces) { bump('place left out: run the places ingest first'); continue; }
    const mine = registry.lookup(keys);
    if (mine) { idOf.set(r.id, mine); notWritten.add(r.id); bump('place is one of this museum\'s own'); continue; }
  }
  idOf.set(r.id, registry.mint(CLASS[r.class], [slug, `${slug}-im`], keys));
}
// The statements of rule of the stored Wikidata about the people that are copied, joined by the Wikidata id that
// islam.museum's record gives (the rule by which the Wikidata tool leaves such an entity out).
needQualifiers(['P1001', 'P1480']);
const RULE = ruleReader();
const personOfQ = new Map<string, string>();
const lifeOfQ = new Map<string, { start?: DateV; end?: DateV }>();
for (const r of chosen) {
  if (r.class !== 'person' || !idOf.has(r.id) || !r.external_ids?.wikidata) continue;
  personOfQ.set(String(r.external_ids.wikidata), idOf.get(r.id)!);
  // The same two dates that the record gets below.
  lifeOfQ.set(String(r.external_ids.wikidata), { start: parseDate(r.born ?? r.date?.start ?? r.date ?? r.start), end: parseDate(r.died ?? r.date?.end ?? r.end) });
}
const ruleOf = new Map<string, OfficeStatement[]>();
const cameAfter = new Map<string, { before: string; office: string }[]>();
// A Wikidata id on islam.museum's record that names another person: the years of life contradict (lib/rule.ts).
// Nothing of that entity is added to the record, and the run names each one.
const notSame = new Set<string>();
for (const e of wdEntities()) {
  if (!ids(e, 'P31').includes('Q5')) continue;
  if (personOfQ.has(e.q) && !samePerson(lifeOfQ.get(e.q), { born: dateFromWikidata(first<WdTime>(e, 'P569')), died: dateFromWikidata(first<WdTime>(e, 'P570')) })) {
    notSame.add(e.q);
    bump('the Wikidata id on the record names another person (the years of life contradict): nothing is added');
    console.log(`  the Wikidata id of ${personOfQ.get(e.q)} is ${e.q}, "${e.en}"${e.den ? ` (${e.den})` : ''}: the years of life contradict`);
  }
  const rule = officeStatements(e, RULE.about).filter(RULE.isRule);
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

// Sources that the copied records cite are copied too, so that every citation resolves.
const usedSources = new Set<string>();
const collect = (v: unknown) => {
  if (Array.isArray(v)) v.forEach(collect);
  else if (v && typeof v === 'object') Object.entries(v as object).forEach(([k, x]) => {
    if (k === 'sources' && Array.isArray(x)) x.forEach((s) => typeof s === 'string' && usedSources.add(s));
    else collect(x);
  });
};
for (const r of chosen) if (idOf.has(r.id) && !notWritten.has(r.id)) collect(r);
const sourceRecs = new Map<string, Im>(all.filter((r) => r.class === 'source').map((r) => [r.id, r]));
const sourceId = (imId: string): string | undefined => {
  if (!sourceRecs.has(imId)) return undefined;
  return imId; // the same slug is used; source/wikidata and the like are the same thing in both museums
};

function parseDate(v: any): DateV | undefined {
  const e = typeof v?.edtf === 'string' ? v.edtf : undefined;
  if (!e) return undefined;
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

/** The first sentence of a summary, without citation markers, for the one-line description. */
function firstSentence(text: string): string {
  const plain = text.replace(/\s*\{cite:[^}]*\}/g, '').replace(/[\u2066-\u2069]/g, '').trim();
  const m = /^(.{40,260}?[.!?])(\s|$)/.exec(plain);
  return (m ? m[1] : plain.slice(0, 240)).trim();
}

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
  const start = parseDate(r.born ?? r.date?.start ?? r.date ?? r.built ?? r.start ?? r.founded ?? r.composed);
  const end = parseDate(r.died ?? r.date?.end ?? r.end);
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
  for (const x of (r.relations ?? []) as any[]) edge(x.type, x.target, x.sources);
  if (r.patron) edge('commissioned_by', r.patron);
  if (r.location) edge('located_in', r.location);
  for (const a of (r.authors ?? []) as any[]) edge('written_by', typeof a === 'string' ? a : a?.id);
  // The statements of rule of the stored Wikidata for this person. Each names Wikidata as its source.
  const wikidataId = r.class === 'person' && r.external_ids?.wikidata ? String(r.external_ids.wikidata) : undefined;
  if (wikidataId && !notSame.has(wikidataId)) {
    const wd = (q: string): number => {
      let i = src.findIndex((x) => x.id === 'source/wikidata' && x.loc === q);
      if (i < 0) { i = src.length; src.push({ id: 'source/wikidata', loc: q, url: `https://www.wikidata.org/wiki/${q}`, at: HARVESTED }); }
      return i;
    };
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
  }
  const y = r.class === 'person' ? (end?.y !== undefined ? end.y - 10 : start?.y !== undefined ? start.y + 30 : undefined)
    : start?.y ?? end?.y;
  const chapter = y !== undefined ? chapterForYear(y)?.id : undefined;
  if (chapter) rel.push(['in_period', chapter, { s: 0, by: 'date' }]);

  const facts: Fact[] = [];
  for (const o of (r.occupations ?? r.roles ?? []) as any[]) {
    if (typeof o === 'string') facts.push({ k: 'occupation', v: o.replace(/[_-]/g, ' '), s: 0 });
  }
  if (typeof r.status_now === 'string') facts.push({ k: 'state today', v: r.status_now.replace(/_/g, ' '), s: 0 });
  for (const m of (r.materials ?? []) as any[]) if (typeof m === 'string') facts.push({ k: 'material', v: m, s: 0 });

  const summary = typeof r.summary?.en === 'string' ? r.summary.en.replace(/[\u2066-\u2069]/g, '').trim() : '';
  const geo = Array.isArray(r.coordinates) && r.coordinates.length === 2 ? r.coordinates
    : r.coordinates && typeof r.coordinates.lat === 'number' ? [r.coordinates.lat, r.coordinates.lon ?? r.coordinates.lng] : undefined;
  const rec: Rec = {
    id, kind: r.class === 'person' ? 'person' : kindOf(CLASS[r.class], r.kind), label: r.label.en, names,
    desc: summary ? firstSentence(summary) : undefined, start, end,
    ...(geo && typeof geo[0] === 'number' && typeof geo[1] === 'number' ? { geo: [geo[0], geo[1]] as [number, number], geop: 'approx' as const } : {}),
    rel, facts,
    ext: { im: r.id, ...(r.external_ids?.wikidata ? { wikidata: String(r.external_ids.wikidata) } : {}) },
    x: { ...(summary ? { summary } : {}) },
    src, prov: { by: 'ingest/islam-museum', v: 1 }, own: 'im',
    imp: r.importance === 1 ? 1 : r.importance === 2 || r.class !== 'work' ? 2 : 3,
    ...(r.sensitivity || r.perspectives ? { flags: ['contested'] } : {}),
  };
  if (findBlocked(JSON.stringify(rec)).length) { bump('skip: content-safety'); idOf.delete(r.id); continue; }
  push(rec);
}
// Drop edges to records that the content-safety test removed.
const alive = new Set([...out.values()].flat().map((r) => r.id));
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
const written: Record<string, number> = {};
for (const [cls, recs] of [...out].sort()) written[cls] = writeShards(cls, 'im', recs);
console.log('written', written, 'sources copied', nSources);
console.log(Object.entries(stats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${v}  ${k}`).join('\n'));
