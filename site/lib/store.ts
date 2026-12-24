// The museum in memory: every record, the edges in both directions, and what the build derives from them.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAPTERS, chapterForYear, type Chapter } from '../../tools/ingest/lib/chronology.ts';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { Rec } from '../../tools/ingest/lib/types.ts';

/** A record with the values the build adds. */
export type R = Rec & {
  cls: string;
  slug: string;
  url: string;
  /** A key for sorting by name without regard to case or accents. */
  sort: string;
  /** Inbound edges: [predicate, id of the record that holds the edge, qualifiers]. */
  inb: [string, string, Record<string, unknown>?][];
  /** The chapter (period id) and how it was found: 'given', 'date' or 'kin'. */
  chapter?: string;
  /** The reach id. */
  reach?: string;
  /** Kilometres along the Nile from the First Cataract, for places in the valley and the Delta. */
  rk?: number;
  /** The year used to put the record in time order. */
  ty?: number;
  /** Neighbours: earlier, later, upstream, downstream (record ids). */
  nb?: { e?: string; l?: string; u?: string; d?: string };
};

export type Reach = { id: string; order: number; short: string; label: string; note: string; governorates: string[]; /** True for the lands beside the valley, which are not on the line of the River. */ beside?: boolean };

export type Store = {
  byId: Map<string, R>;
  byClass: Map<string, R[]>;
  chapters: Chapter[];
  reaches: Reach[];
  /** Records of a chapter, of a reach, and of a crossing ("reach|period"). Media, sources and signs are left out. */
  inChapter: Map<string, R[]>;
  inReach: Map<string, R[]>;
  inCrossing: Map<string, R[]>;
  schema: {
    classes: Record<string, { label: string; plural: string; hall: string; page: boolean }>;
    kinds: Record<string, Record<string, [string, string]>>;
    predicates: Record<string, { out: string; in: string }>;
    licences: Record<string, { label: string; copy: boolean; url?: string; attribution?: boolean }>;
  };
  site: Record<string, any>;
};

const DATA = join(ROOT, 'data');
const readJson = (...parts: string[]) => JSON.parse(readFileSync(join(ROOT, ...parts), 'utf8'));

export function sortKey(label: string): string {
  return label.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/^(the|al-|el-|a|an) /, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Orders records for a list: the most important first, then by name. */
export function byImportance(a: R, b: R): number {
  return (a.imp ?? 3) - (b.imp ?? 3) || (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : a.id < b.id ? -1 : 1);
}
export function byName(a: R, b: R): number {
  return a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
export function byTime(a: R, b: R): number {
  return (a.ty ?? 1e9) - (b.ty ?? 1e9) || byName(a, b);
}

// Classes that are part of the story (they appear in chapters, reaches and crossings).
export const STORY_CLASSES = ['state', 'person', 'place', 'monument', 'object', 'event', 'work', 'topic', 'deity', 'group'];
// Edges that pass a chapter or a reach from one record to another when it has none of its own.
const KIN_TIME = ['under_state', 'in_reign_of', 'member_of', 'commissioned_by', 'founded_by', 'designed_by',
  'written_by', 'directed_by', 'composed_by', 'child_of', 'spouse_of', 'successor_of', 'part_of', 'held_office'];
const KIN_PLACE = ['located_in', 'found_at', 'occurred_at', 'made_in', 'born_in', 'buried_in', 'died_in', 'lived_in',
  'worked_in', 'part_of', 'founded_in', 'capital_of'];

export function load(): Store {
  const byId = new Map<string, R>();
  const byClass = new Map<string, R[]>();
  if (existsSync(DATA)) {
    for (const cls of readdirSync(DATA).sort()) {
      const list: R[] = [];
      for (const f of readdirSync(join(DATA, cls)).sort()) {
        if (!f.endsWith('.jsonl')) continue;
        const text = readFileSync(join(DATA, cls, f), 'utf8');
        let start = 0;
        while (start < text.length) {
          let end = text.indexOf('\n', start);
          if (end === -1) end = text.length;
          if (end > start) {
            const r = JSON.parse(text.slice(start, end)) as R;
            r.cls = cls;
            r.slug = r.id.slice(cls.length + 1);
            r.url = `/${r.id}/`;
            r.sort = sortKey(r.label);
            r.inb = [];
            byId.set(r.id, r);
            list.push(r);
          }
          start = end + 1;
        }
      }
      list.sort(byName);
      byClass.set(cls, list);
    }
  }
  // Inbound edges, in the order of the ids of the records that hold them.
  for (const r of [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    for (const e of r.rel ?? []) byId.get(e[1])?.inb.push([e[0], r.id, e[2]]);
  }
  const reaches: Reach[] = readJson('schema', 'reaches.json').reaches;
  const store: Store = {
    byId, byClass, chapters: CHAPTERS, reaches,
    inChapter: new Map(), inReach: new Map(), inCrossing: new Map(),
    schema: {
      classes: readJson('schema', 'classes.json').classes,
      kinds: readJson('schema', 'kinds.json').kinds,
      predicates: readJson('schema', 'predicates.json').predicates,
      licences: readJson('schema', 'licences.json').classes,
    },
    site: readJson('site', 'config', 'site.json'),
  };
  derive(store);
  return store;
}

/** The year that puts a record in time order: a person by the middle of the life, other records by their start. */
function timeYear(r: R): number | undefined {
  if (r.cls === 'person') {
    if (r.start && r.end) return Math.round((r.start.y + r.end.y) / 2);
    if (r.end) return r.end.y - 20;
    if (r.start) return r.start.y + 30;
    return undefined;
  }
  return r.start?.y ?? r.end?.y;
}

function derive(store: Store): void {
  const { byId } = store;
  const all = [...byId.values()];
  const govReach = new Map<string, string>();
  for (const reach of store.reaches) for (const g of reach.governorates) govReach.set(g, reach.id);

  // Time: the chapter given by the record, else by its dates.
  for (const r of all) {
    r.ty = timeYear(r);
    if (r.cls === 'period') { r.chapter = r.id; continue; }
    const given = r.rel?.find((e) => e[0] === 'in_period')?.[1];
    if (given && byId.has(given)) { r.chapter = given; continue; }
    if (r.ty !== undefined) r.chapter = chapterForYear(r.ty)?.id;
  }
  // Place: the reach given by the record, by its governorate, or by the place it lies in.
  const reachOf = (r: R, depth = 0): string | undefined => {
    if (r.reach) return r.reach;
    if (r.cls === 'reach') return r.id;
    const given = r.rel?.find((e) => e[0] === 'on_reach')?.[1];
    if (given) return given;
    const gov = typeof r.x?.gov === 'string' ? govReach.get(r.x.gov as string) : undefined;
    if (gov) return gov;
    if (depth > 6) return undefined;
    for (const e of r.rel ?? []) {
      if (e[0] !== 'located_in') continue;
      const t = byId.get(e[1]);
      const found = t && reachOf(t, depth + 1);
      if (found) return found;
    }
    return undefined;
  };
  for (const r of all) if (r.cls === 'place' || r.cls === 'monument' || r.cls === 'reach') r.reach = reachOf(r);
  // What a record has not, it may take from its kin: an object from its findspot, a person from the dynasty.
  for (let pass = 0; pass < 2; pass++) {
    for (const r of all) {
      if (!STORY_CLASSES.includes(r.cls)) continue;
      if (!r.chapter) {
        for (const e of r.rel ?? []) {
          if (!KIN_TIME.includes(e[0])) continue;
          const c = byId.get(e[1])?.chapter;
          if (c) { r.chapter = c; break; }
        }
      }
      if (!r.reach && r.cls !== 'place') {
        for (const e of r.rel ?? []) {
          if (!KIN_PLACE.includes(e[0])) continue;
          const c = byId.get(e[1])?.reach;
          if (c) { r.reach = c; break; }
        }
      }
    }
  }
  // The lists of each chapter, each reach and each crossing.
  const push = (m: Map<string, R[]>, k: string, r: R) => { const l = m.get(k); if (l) l.push(r); else m.set(k, [r]); };
  for (const r of all) {
    if (!STORY_CLASSES.includes(r.cls)) continue;
    if (r.chapter) push(store.inChapter, r.chapter, r);
    if (r.reach) push(store.inReach, r.reach, r);
    if (r.chapter && r.reach) push(store.inCrossing, `${r.reach}|${r.chapter}`, r);
  }
  for (const m of [store.inChapter, store.inReach, store.inCrossing]) for (const l of m.values()) l.sort(byImportance);

  // Neighbours in time: the record before and after in the same class, by year. Rulers follow their succession.
  for (const cls of ['person', 'event', 'state', 'monument', 'object', 'work']) {
    const list = (store.byClass.get(cls) ?? []).filter((r) => r.ty !== undefined).sort(byTime);
    for (let i = 0; i < list.length; i++) {
      const nb = (list[i].nb ??= {});
      if (i > 0) nb.e = list[i - 1].id;
      if (i < list.length - 1) nb.l = list[i + 1].id;
    }
  }
  for (const r of all) {
    const before = r.rel?.find((e) => e[0] === 'successor_of' || e[0] === 'follows')?.[1];
    if (before && byId.has(before)) {
      (r.nb ??= {}).e = before;
      (byId.get(before)!.nb ??= {}).l = r.id;
    }
  }
  // Neighbours on the River: the next record of the same class upstream and downstream, by river kilometre.
  for (const cls of ['place', 'monument']) {
    const list = (store.byClass.get(cls) ?? []).filter((r) => r.rk !== undefined && (r.imp ?? 3) <= 2)
      .sort((a, b) => a.rk! - b.rk! || byName(a, b));
    for (let i = 0; i < list.length; i++) {
      const nb = (list[i].nb ??= {});
      if (i > 0) nb.u = list[i - 1].id;
      if (i < list.length - 1) nb.d = list[i + 1].id;
    }
  }
}
