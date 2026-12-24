// The museum in memory: every record, the edges in both directions, and what the build derives from them.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { middle } from './dates.ts';
import { nameTombs } from './tombs.ts';
import { cleanPicture } from './pictext.ts';
import { CHAPTERS, chapterForYear, type Chapter } from '../../tools/ingest/lib/chronology.ts';
import { loadRiver, riverKm } from '../../tools/ingest/lib/geo.ts';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { LINK_CLASSES, readLinks, type Link } from '../../tools/ingest/lib/pictures.ts';
import type { Rec } from '../../tools/ingest/lib/types.ts';
import { loadStories, storyRecord, type Story } from './story.ts';
import { t } from './strings.ts';
import { rulerRules, succession } from './succession.ts';
import type { TextPage } from './texts.ts';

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
  /** Kilometres along the Nile from Egypt's southern border, for places and monuments in the valley and the Delta. */
  rk?: number;
  /** The branch of that position ('main', 'rosetta' or 'damietta') and the distance from the channel in kilometres. */
  rb?: string;
  ro?: number;
  /** The administrative places that hold this record, from the governorate down (record ids). */
  within?: string[];
  /** The year used to put the record in time order. */
  ty?: number;
  /** Neighbours: earlier, later, upstream, downstream (record ids). */
  nb?: { e?: string; l?: string; u?: string; d?: string };
};

export type Reach = { id: string; order: number; short: string; label: string; note: string; governorates: string[]; /** Districts that belong to this reach and not to the reach of their governorate. */ districts?: string[]; /** True for a reach on the line of the River. */ river?: boolean; /** True for the lands beside the valley, which are not on the line of the River. */ beside?: boolean; /** Its point on the night picture of the home page, and the side where its name stands. */ door?: { at: [number, number]; side: 'left' | 'right' | 'top' } };

/** One book that names a record: its source record, the volume and page of the best place, and the pages in all. */
export type LibraryHit = { s: string; v?: string | number; p?: number; n: number };

export type Store = {
  byId: Map<string, R>;
  byClass: Map<string, R[]>;
  chapters: Chapter[];
  reaches: Reach[];
  /** Records of a chapter, of a reach, and of a crossing ("reach|period"). Media, sources and signs are left out. */
  inChapter: Map<string, R[]>;
  inReach: Map<string, R[]>;
  inCrossing: Map<string, R[]>;
  /** The stories, by slug. Their records are in `byClass` under "story". */
  stories: Map<string, Story>;
  /** The prose of the pages, for the text search: each template hands in the text of the page that it makes. */
  texts: TextPage[];
  /** The pages of open books that name a record, by record (derived/library/, docs/engineering/10, section 7). */
  library: Map<string, LibraryHit[]>;
  /** The mosques of a place: Arabic name, latitude, longitude, Wikidata id (derived/local/, decision D178). */
  mosques: Map<string, [string, number, number, string][]>;
  schema: {
    classes: Record<string, { label: string; plural: string; hall: string; page: boolean }>;
    kinds: Record<string, Record<string, [string, string]>>;
    predicates: Record<string, { out: string; in: string; sym?: boolean }>;
    licences: Record<string, { label: string; copy: boolean; url?: string; attribution?: boolean; share_alike?: boolean }>;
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
/** Whether the first and the last date of a record lie in two chapters. */
export function spansChapters(r: { start?: { y: number }; end?: { y: number } }): boolean {
  if (!r.start || !r.end) return false;
  return chapterForYear(r.start.y)?.id !== chapterForYear(r.end.y)?.id;
}
// Edges that pass a chapter or a reach from one record to another when it has none of its own.
const KIN_TIME = ['under_state', 'in_reign_of', 'member_of', 'commissioned_by', 'founded_by', 'designed_by',
  'written_by', 'directed_by', 'composed_by', 'child_of', 'spouse_of', 'successor_of', 'part_of', 'held_office'];
const KIN_PLACE = ['located_in', 'found_at', 'occurred_at', 'made_in', 'born_in', 'buried_in', 'died_in', 'lived_in',
  'worked_in', 'part_of', 'founded_in', 'capital_of'];

/** The matches of the library: a line for each record that an open book names. */
function loadLibrary(byId: Map<string, R>): Map<string, LibraryHit[]> {
  const out = new Map<string, LibraryHit[]>();
  const dir = join(ROOT, 'derived', 'library');
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => /^[a-z]+-\d\d\.jsonl$/.test(x)).sort()) {
    for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
      if (!line) continue;
      const { id, hits } = JSON.parse(line) as { id: string; hits: LibraryHit[] };
      out.set(id, hits);
    }
  }
  return withFormerHits(out, byId.values());
}

/** A record names eight books at most (tools/ingest/library-matches.py). */
const MAX_HITS = 8;
/** The matches of a former id belong to the record that carries it as an alias: the matches were made before the join. */
export function withFormerHits(hits: Map<string, LibraryHit[]>, recs: Iterable<Pick<R, 'id' | 'aliases'>>): Map<string, LibraryHit[]> {
  for (const r of recs) {
    for (const old of r.aliases ?? []) {
      const more = hits.get(old);
      if (!more) continue;
      const own = hits.get(r.id) ?? [];
      const books = new Set(own.map((h) => h.s));
      hits.set(r.id, [...own, ...more.filter((h) => !books.has(h.s))].slice(0, MAX_HITS));
      hits.delete(old);
    }
  }
  return hits;
}

function loadMosques(): Store['mosques'] {
  const f = join(ROOT, 'derived', 'local', 'mosques-00.jsonl');
  if (!existsSync(f)) return new Map();
  return new Map(readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { id: string; m: [string, number, number, string][] }).map((x) => [x.id, x.m]));
}

/**
 * Gives the records the pictures of the link files (`derived/pictures/`, written by tools/ingest/pictures.ts).
 * The pictures that a record already names stay in front; a link to a record or a picture that does not exist,
 * or to a class that gets no pictures this way, does nothing (the check `licences` reports it).
 */
export function applyPictureLinks(byId: Map<string, Pick<R, 'id' | 'img'> & { cls: string }>, links: Link[]): number {
  let n = 0;
  for (const l of links) {
    const r = byId.get(l.id);
    if (!r || !LINK_CLASSES.includes(r.cls)) continue;
    const img = [...(r.img ?? [])];
    for (const m of l.img) if (byId.get(m)?.cls === 'media' && !img.includes(m)) img.push(m);
    if (img.length) { r.img = img; n++; }
  }
  return n;
}

export function load(): Store {
  const byId = new Map<string, R>();
  const byClass = new Map<string, R[]>();
  const unnamed = new Set<string>();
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
            if (cls === 'media') { const c = cleanPicture(r.label, r.desc); r.label = c.label; r.desc = c.desc; if (c.unnamed) unnamed.add(r.id); }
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
  // A story is a file of content/, and not a line of data/: it gets its record here, so that the lists, the
  // search and the pages of the records that it names know it.
  const stories = new Map<string, Story>();
  const all = loadStories();
  // A story may name another story, also one that comes later in the list.
  const slugs = new Set(all.map((s) => `story/${s.slug}`));
  for (const s of all) {
    const r = storyRecord(s, (id) => byId.has(id) || slugs.has(id)) as R;
    r.cls = 'story';
    r.slug = s.slug;
    r.url = `/${r.id}/`;
    r.sort = sortKey(r.label);
    r.inb = [];
    if (byId.has(r.id)) throw new Error(`${s.file}: a record ${r.id} exists already`);
    byId.set(r.id, r);
    byClass.set('story', [...(byClass.get('story') ?? []), r].sort(byName));
    stories.set(s.slug, s);
  }
  applyPictureLinks(byId, readLinks());
  // A picture whose source gave it a file name and nothing else takes the name of the record that it shows. One that
  // no record shows is "A picture from Egypt": a raw file name is never a caption.
  if (unnamed.size) {
    for (const r of byId.values()) {
      for (const id of r.img ?? []) if (unnamed.delete(id)) byId.get(id)!.label = r.label;
    }
    for (const id of unnamed) byId.get(id)!.label = t('fig.unnamed');
  }
  // Inbound edges, in the order of the ids of the records that hold them.
  for (const r of [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    for (const e of r.rel ?? []) byId.get(e[1])?.inb.push([e[0], r.id, e[2]]);
  }
  // "KV11" becomes "KV11, tomb of Ramesses III", where a record names the owner.
  if (nameTombs(byClass, byId)) byClass.get('monument')!.sort(byName);
  const reaches: Reach[] = readJson('schema', 'reaches.json').reaches;
  const store: Store = {
    byId, byClass, chapters: CHAPTERS, reaches,
    inChapter: new Map(), inReach: new Map(), inCrossing: new Map(), stories, texts: [], library: loadLibrary(byId), mosques: loadMosques(),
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
    if (r.start && r.end) return Math.round((middle(r.start) + middle(r.end)) / 2);
    if (r.end) return middle(r.end) - 20;
    // "Born in the 20th century" is no reason to place a life after it.
    if (r.start) return middle(r.start) + (r.start.p === 'century' || r.start.p === 'millennium' ? 0 : 30);
    return undefined;
  }
  // "Before 1968" is the year in which a museum had the object, and not the age of the object.
  if (!r.start && r.end?.note === 'before' && r.end.y > 1800) return undefined;
  const d = r.start ?? r.end;
  return d && middle(d);
}

/**
 * The line of records that a visitor walks along with "Earlier" and "Later". The next painter is of use to the reader
 * of a painter's page, and the next name in a list of all people is not. A record with no line has no such step.
 */
export function timeLine(r: R): string | undefined {
  if (r.cls === 'event' || r.cls === 'state') return r.cls;
  if (r.cls === 'monument' || r.cls === 'work') return `${r.cls}|${r.kind}`;
  if (r.cls === 'person') {
    const work = r.facts?.find((f) => f.k === 'occupation')?.v;
    return typeof work === 'string' ? `person|${work.split(';')[0].trim().toLowerCase()}` : undefined;
  }
  // An object goes with the objects of its kind that come from the same place.
  const from = r.cls === 'object' ? r.rel?.find((e) => e[0] === 'found_at')?.[1] : undefined;
  return from ? `object|${r.kind}|${from}` : undefined;
}

/**
 * Neighbours in time: in the line of the record, the nearest year before its own and the nearest year after it. Of
 * the records of one year the best known stands for the year. Two records of the same year are no earlier and no
 * later than each other. Rulers follow their succession, which `derive` lays over this (succession.ts).
 */
export function timeNeighbours(store: Pick<Store, 'byClass'>): void {
  const lines = new Map<string, R[]>();
  for (const cls of ['person', 'event', 'state', 'monument', 'object', 'work']) {
    for (const r of store.byClass.get(cls) ?? []) {
      const key = r.ty === undefined ? undefined : timeLine(r);
      if (key) { const l = lines.get(key); if (l) l.push(r); else lines.set(key, [r]); }
    }
  }
  for (const list of lines.values()) {
    const years = new Map<number, R>();
    for (const r of list) { const best = years.get(r.ty!); if (!best || byImportance(r, best) < 0) years.set(r.ty!, r); }
    const order = [...years.keys()].sort((a, b) => a - b);
    const at = new Map(order.map((y, i) => [y, i]));
    for (const r of list) {
      const i = at.get(r.ty!)!;
      const nb = (r.nb ??= {});
      if (i > 0) nb.e = years.get(order[i - 1])!.id;
      if (i < order.length - 1) nb.l = years.get(order[i + 1])!.id;
    }
  }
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
          const kin = byId.get(e[1]);
          // An office that lasted through more than one chapter ("pharaoh", from before writing to the Ptolemies)
          // says nothing about the chapter of one who held it, and a script of 3,600 years nothing about one of its signs.
          if (['held_office', 'part_of'].includes(e[0]) && kin && spansChapters(kin)) continue;
          const c = kin?.chapter;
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

  timeNeighbours(store);
  for (const r of all) {
    const before = r.rel?.find((e) => e[0] === 'successor_of' || e[0] === 'follows')?.[1];
    if (before && byId.has(before)) {
      (r.nb ??= {}).e = before;
      (byId.get(before)!.nb ??= {}).l = r.id;
    }
  }
  // The rulers follow each other in the order of their rule (succession.ts): no other line in time says more of them.
  const rules = rulerRules(ROOT, store.chapters);
  const isHouse = (id: string) => rules.houses.includes(id) || typeof byId.get(id)?.x?.dynasty === 'number';
  for (const [id, nb] of succession(store.byClass.get('person') ?? [], rules, isHouse, (id) => { const n = byId.get(id)?.x?.dynasty; return typeof n === 'number' ? n : undefined; })) {
    const r = byId.get(id)!;
    const river = r.nb ?? {};
    r.nb = { ...river, e: nb.e, l: nb.l };
  }
  // The position on the River. A place carries it; a monument in a reach of the River takes it from its point.
  const river = loadRiver();
  const riverReach = new Set(store.reaches.filter((x) => x.river).map((x) => x.id));
  const round1 = (n: number) => Math.round(n * 10) / 10;
  for (const r of all) {
    if (r.cls === 'place' && typeof r.x?.km === 'number') {
      r.rk = r.x.km as number; r.rb = typeof r.x.branch === 'string' ? (r.x.branch as string) : 'main'; r.ro = typeof r.x.off === 'number' ? (r.x.off as number) : 0;
    } else if (r.cls === 'monument' && r.geo && r.reach && riverReach.has(r.reach)) {
      const p = riverKm(r.geo[0], r.geo[1], river);
      if (p.offsetKm <= RIVER_MAX_KM) { r.rk = round1(p.km); r.rb = p.branch; r.ro = round1(p.offsetKm); }
    }
  }
  // Neighbours on the River. The line of each class is made of its better-known records near the channel, in
  // order of river kilometre. Every record near the channel points to the next of the line upstream and
  // downstream. A branch of the Delta starts where the main stem ends; the main stem goes on into the Rosetta
  // branch.
  for (const cls of ['place', 'monument']) {
    const near = (store.byClass.get(cls) ?? []).filter((r) => r.rk !== undefined && r.ro! <= RIVER_NEAR_KM && r.kind !== 'district' && r.kind !== 'governorate');
    const lines: Record<string, R[]> = { main: [], rosetta: [], damietta: [] };
    for (const r of near) if ((r.imp ?? 3) <= 2) lines[r.rb!]?.push(r);
    for (const l of Object.values(lines)) l.sort((a, b) => a.rk! - b.rk! || byName(a, b));
    const lastMain = lines.main[lines.main.length - 1];
    for (const r of near) {
      const line = lines[r.rb!];
      if (!line) continue;
      const at = line.indexOf(r);
      let up: R | undefined;
      let down: R | undefined;
      if (at >= 0) { up = line[at - 1]; down = line[at + 1]; }
      else {
        let lo = 0;
        let hi = line.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (line[mid].rk! < r.rk!) lo = mid + 1; else hi = mid; }
        up = line[lo - 1]; down = line[lo];
      }
      if (!up && r.rb !== 'main') up = lastMain;
      if (!down && r.rb === 'main') down = lines.rosetta[0];
      const nb = (r.nb ??= {});
      if (up && up !== r) nb.u = up.id;
      if (down && down !== r) nb.d = down.id;
    }
  }

  // The administrative places that hold a place or a monument: the chain of "located in", from the top down.
  const govByCode = new Map<string, R>();
  for (const p of store.byClass.get('place') ?? []) if (p.kind === 'governorate' && typeof p.x?.gov === 'string') govByCode.set(p.x.gov as string, p);
  for (const r of all) {
    if (r.cls !== 'place' && r.cls !== 'monument') continue;
    const chain: string[] = [];
    // The district before the city, the city before the governorate: the most exact holder first.
    const rank = (x: R): number => (x.kind === 'governorate' ? 3 : x.kind === 'district' ? 1 : 2);
    let at: R | undefined = r;
    for (let depth = 0; at !== undefined && depth < 5; depth++) {
      const holders: R[] = [];
      for (const e of at.rel ?? []) {
        if (e[0] !== 'located_in' && e[0] !== 'part_of') continue;
        const x: R | undefined = byId.get(e[1]);
        if (x && x.cls === 'place' && x !== r && !chain.includes(x.id)) holders.push(x);
      }
      holders.sort((a: R, b: R) => rank(a) - rank(b));
      at = holders[0];
      if (at) chain.unshift(at.id);
    }
    // The governorate leads the chain, also when the way up went through a city and not through the district.
    if (!chain.some((id) => byId.get(id)?.kind === 'governorate') && r.kind !== 'governorate') {
      const code = [r, ...chain.map((id) => byId.get(id)!)].map((x) => x.x?.gov).find((c) => typeof c === 'string') as string | undefined;
      const gov = code ? govByCode.get(code) : undefined;
      if (gov && gov !== r) chain.unshift(gov.id);
    }
    if (chain.length) r.within = chain;
  }
}

/** A record farther than this from the channel has no river position. */
const RIVER_MAX_KM = 80;
/** A record within this distance of the channel has neighbours upstream and downstream. */
const RIVER_NEAR_KM = 15;
