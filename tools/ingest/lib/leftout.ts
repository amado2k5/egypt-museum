// Which stored Wikidata entity becomes a record of the Wikidata tool, and why another does not. The tool and the
// report of what is left out (tools/dev/left-out.ts) ask the same function, so the report cannot say another
// reason than the one the tool acted on.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../../safety/blocked.ts';
import { RAW, ROOT } from './paths.ts';
import { classify, ids, isSite, moreEntities, type WdEntity, type WdLabel } from './wd.ts';

/** The reasons, in the words of the brief of the report. */
export type Why = 'type not in the table' | 'type left out on purpose' | 'the content-safety block' | 'no English label' | 'another reason';

export type Verdict =
  | { keep: true; cls: string; kind: string }
  | { keep: false; why: Why; reason: string };

export type KeepRules = {
  classify: (e: WdEntity) => { cls: string; kind: string } | 'skip' | null;
  /** Entities that are left out by name (schema/wikidata-types.json, `out`), with the reason. */
  out: Map<string, string>;
  /** Kinds with many entities that are a name and a coordinate only. They need one more sign of substance. */
  thin: Set<string>;
  /** Entities that schema/wikidata-more.json asks for by name: a record or a page needs them, however little the source says. */
  asked: Set<string>;
  /** The museum's own caution (schema/caution.json). */
  keep: Set<string>;
  personDesc: RegExp;
  personOccupation: RegExp;
  eventDesc: RegExp;
  labelOf: (q: string) => string | undefined;
  /** The hard block: the properties that are read, and the referenced entities whose label names a listed organisation. */
  sensitive: string[];
  blockedRefs: Set<string>;
  /** Entities that somebody read and left out, because only an account of them says what they are tied to. The list is private. */
  readOut?: ReadonlySet<string>;
};

export const THIN = ['mosque', 'church', 'cemetery', 'street', 'building', 'coin', 'artefact', 'house', 'park', 'square',
  'tomb', 'mausoleum', 'figurine', 'vessel', 'amulet', 'statue', 'model', 'music', 'television-series', 'periodical',
  'government-body', 'institute', 'football-club', 'sports-club', 'bridge', 'cabinet'];

export const SENSITIVE_PROPS = ['P463', 'P102', 'P108', 'P106', 'P1344', 'P607', 'P793', 'P710', 'P39', 'P361', 'P138',
  'P921', 'P180', 'P54', 'P737', 'P1066', 'P112', 'P127', 'P945', 'P1416'];

/** One more sign that an entity of a thin kind is more than a name and a point. */
export function substance(e: WdEntity): boolean {
  return Boolean(e.sl.en || e.sl.ar || e.c.P18 || e.c.P571 || e.c.P580 || e.c.P585 || e.c.P373 || e.c.P84 ||
    e.c.P112 || e.c.P88 || e.c.P1435 || e.c.P189 || e.c.P195);
}

const out = (why: Why, reason: string): Verdict => ({ keep: false, why, reason });

/**
 * Whether the Wikidata tool keeps a stored entity, and the class and kind it gets. An entity of the class `place`
 * is "kept" here: the places tool decides about it. The order of the tests is the order of the tool; the words of
 * `reason` are the lines of its statistics.
 */
export function verdict(e: WdEntity, r: KeepRules): Verdict {
  if (r.readOut?.has(e.q)) return out('the content-safety block', 'skip: content-safety (read and left out)');
  const c = r.classify(e);
  if (c === 'skip') return out('type left out on purpose', 'skip: type left out on purpose');
  if (!c) return out('type not in the table', 'skip: no mapped type');
  const { cls, kind } = c;
  if (cls === 'place') return { keep: true, cls, kind };
  if (r.out.has(e.q)) return out('type left out on purpose', 'skip: an entity that the table names as not of the history of Egypt');
  if (!e.en || /^Q\d+$/.test(e.en)) return out('no English label', 'skip: no English label');
  // A numbered tomb of Thebes that the source types as an archaeological site is known to scholars: not thin.
  // An entity that schema/wikidata-more.json asks for has a record already, or a page that needs one.
  if (r.thin.has(kind) && !r.asked.has(e.q) && !substance(e) && !(cls === 'monument' && isSite(e))) return out('another reason', `skip: thin ${kind}`);
  if (cls === 'person') {
    if (!(e.sl.en || e.sl.ar || e.sl.arz || e.c.P39 || e.c.P97 || r.asked.has(e.q))) return out('another reason', 'skip: person with no article and no office');
    const occ = ids(e, 'P106').map((q) => r.labelOf(q) ?? '').join(' | ');
    if (!r.keep.has(e.q) && (r.personOccupation.test(occ) || r.personDesc.test(e.den ?? ''))) return out('another reason', 'skip: caution (the description of a person)');
  }
  if (cls === 'event' && !r.keep.has(e.q) && r.eventDesc.test(e.den ?? '')) return out('another reason', 'skip: caution (the description of an event)');
  if (r.sensitive.some((p) => ids(e, p).some((q) => r.blockedRefs.has(q)))) return out('the content-safety block', 'skip: content-safety (linked to a listed organisation)');
  return { keep: true, cls, kind };
}

export type TypesFile = {
  map: string[][];
  skip: string[][];
  /** Entities with a class and a kind of their own: the Wikidata id, the label, the class, the kind, the reason. */
  named?: string[][];
  /** Entities left out by name: the Wikidata id, the label read from the stored file, the reason. */
  out?: string[][];
  /** Entities that are the same thing as a record of another source: the Wikidata id, the label, the id of the record, the reason. */
  same?: string[][];
};
export const typesFile = (): TypesFile => JSON.parse(readFileSync(join(ROOT, 'schema', 'wikidata-types.json'), 'utf8'));

/**
 * The private list of the entities that were read and left out ($EGYPT_RAW/private/read-out.json). It is never in git, and neither
 * is a code made from it: a Wikidata id is a short number, and whoever hashes all of them can read such codes back. An import
 * without the list would bring the entities back, so it stops.
 */
export function readOutList(file = join(RAW, 'private', 'read-out.json')): ReadonlySet<string> {
  let list: unknown;
  try { list = (JSON.parse(readFileSync(file, 'utf8')) as { wikidata?: unknown }).wikidata; } catch { throw new Error('the private list of entities left out (private/read-out.json in the harvest folder) cannot be read; the import does not run without it'); }
  if (!Array.isArray(list) || !list.length || !list.every((q) => typeof q === 'string' && /^Q\d+$/.test(q))) throw new Error('private/read-out.json has no list of Wikidata ids');
  return new Set(list as string[]);
}

/** The rules as the Wikidata tool applies them: the tables of `schema/` and the labels of the harvest. */
export function keepRules(labels: Map<string, WdLabel>): KeepRules {
  const caution = JSON.parse(readFileSync(join(ROOT, 'schema', 'caution.json'), 'utf8'));
  // Referenced entities whose label names a listed organisation. An entity that points to one is left out.
  const blockedRefs = new Set<string>();
  for (const [q, l] of labels) {
    if (findBlocked([l.en, l.ar, l.den].filter(Boolean).join(' \n ')).length) blockedRefs.add(q);
  }
  return {
    classify,
    out: new Map((typesFile().out ?? []).map((row) => [row[0]!, row[2] ?? ''])),
    thin: new Set(THIN),
    asked: new Set((moreEntities() as string[][]).map((row) => row[0]!)),
    keep: new Set<string>(caution.keep.map((k: { wikidata: string }) => k.wikidata)),
    personDesc: new RegExp(caution.person_desc, 'i'),
    personOccupation: new RegExp(caution.person_occupation, 'i'),
    eventDesc: new RegExp(caution.event_desc, 'i'),
    labelOf: (q) => labels.get(q)?.en,
    sensitive: SENSITIVE_PROPS,
    blockedRefs,
    readOut: readOutList(),
  };
}

/**
 * The reason for the report, for an entity that has no record. An entity that the rules keep and that still has
 * no record was stopped later: by the hard block on the words of the entity, by the places tool, or by a join to
 * a record that another source keeps under the same name.
 */
export function reasonOut(e: WdEntity, r: KeepRules, blockedWords: (text: string) => boolean): { why: Why; reason: string } {
  const v = verdict(e, r);
  if (!v.keep) return { why: v.why, reason: v.reason };
  if (blockedWords([e.en, e.ar, e.den, e.dar, ...(e.aen ?? []), ...(e.aar ?? [])].filter(Boolean).join(' \n '))) {
    return { why: 'the content-safety block', reason: 'skip: content-safety (the words of the entity)' };
  }
  if (v.cls === 'place') return { why: 'another reason', reason: `a place (${v.kind}): the places tool made no record of it` };
  return { why: 'another reason', reason: `the rules keep it as ${v.cls}/${v.kind}, and no record has its Wikidata id` };
}
