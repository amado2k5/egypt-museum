// The names index of the search page: small JSON files, one for each beginning of a key. The search script loads
// only the files for what the visitor typed. Design: docs/engineering/11-search.md.
import { createHash } from 'node:crypto';
import { cut, fileOf, ID_LISTS, idUrl, keysOf, shardOf, skeletonsOf } from '../scripts/search-keys.js';
import { keptBy, kindLabel, museumNumber, years } from '../templates/parts.ts';
import { num } from './html.ts';
import type { Out } from './out.ts';
import { gallery, pictureHint, pictureNames, type EarlyPicture } from './early.ts';
import type { R, Store } from './store.ts';

/** A file with more entries than this is split by one more letter. */
export const SPLIT_ABOVE = 1500;
/**
 * A word that very many names have ("izbat", "محمد") is a key that cannot be split: every one of those names
 * ends at the same file. Such a file keeps this many of the best-known names, and the word is listed as common.
 * The search script then looks a query up by its other words and by the whole name.
 */
export const COMMON_ABOVE = 500;
/** A split file keeps this many of the best-known names below it, for a visitor who has typed few letters. */
export const TOP = 60;
/** No key is split beyond this many letters. */
const MAX_DEPTH = 10;
/**
 * A name longer than this is a sentence: the title of a print or a photograph at the Wellcome Collection can be a
 * whole description. The index holds its first words, as many whole words as fit.
 */
export const NAME_MAX = 120;

/** A name as the index holds it: whole, or the first words of a very long one. */
export function indexName(name: string): string {
  if (name.length <= NAME_MAX) return name;
  const head = name.slice(0, NAME_MAX + 1);
  const at = head.search(/\s\S*$/);
  return (at > 0 ? head.slice(0, at) : head.slice(0, NAME_MAX)).replace(/[\s,;:.(–-]+$/, '');
}

/**
 * More objects than this with one whole name: the name says what kind of thing it is ("Amulet", "Scarab",
 * "Jar"), and not which one. The index then holds one entry for the name. It leads to a list of all of them.
 */
export const GROUP_ABOVE = 50;

type Entry = { key: string; rec: R; name: string };

/** A name that very many objects share: its spelling, the address of its list, and the ids of the objects. */
export type NameGroup = { sq: string; name: string; url: string; ids: string[] };

/** The address of the list of one shared name. A name in Latin letters is its own address. */
function groupUrl(sq: string): string {
  const slug = /^[a-z0-9]{1,60}$/.test(sq) ? sq : `x-${createHash('sha1').update(sq).digest('hex').slice(0, 12)}`;
  return `/collection/named/${slug}/`;
}

/**
 * The names that more than GROUP_ABOVE objects share. Only the names of the record count here, and not the
 * museum number. The spelling that most of the objects use is the name of the group.
 */
export function nameGroups(objects: Iterable<R>): Map<string, NameGroup> {
  const by = new Map<string, { ids: string[]; spellings: Map<string, number> }>();
  for (const r of objects) {
    if (!r.id.startsWith('object/')) continue;
    const number = museumNumber(r);
    const seen = new Set<string>();
    for (const name of namesOf(r)) {
      if (name === number) continue;
      const sq = cut(name).sq;
      if (seen.has(sq)) continue;
      seen.add(sq);
      let g = by.get(sq);
      if (!g) { g = { ids: [], spellings: new Map() }; by.set(sq, g); }
      g.ids.push(r.id);
      g.spellings.set(name, (g.spellings.get(name) ?? 0) + 1);
    }
  }
  const out = new Map<string, NameGroup>();
  for (const [sq, g] of [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (g.ids.length <= GROUP_ABOVE) continue;
    const name = [...g.spellings].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
    out.set(sq, { sq, name, url: groupUrl(sq), ids: g.ids.sort() });
  }
  return out;
}

/** The hint of an entry that is not a record with a page of its own: a group of objects, or an early picture. */
const OWN_HINT = new WeakMap<object, string>();

/** One line that tells two records of one name apart: the kind, where the place is, the holder, the years. */
export function hintOf(store: Store, r: R): string {
  const own = OWN_HINT.get(r);
  if (own) return own;
  const parts: string[] = [];
  if (r.kind !== r.cls) parts.push(kindLabel(store, r));
  else parts.push(store.schema.classes[r.cls]?.label ?? r.cls);
  parts[0] = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
  if ((r.cls === 'place' || r.cls === 'monument') && r.within?.length) {
    const chain = r.within.map((id) => store.byId.get(id)?.label).filter((x): x is string => Boolean(x));
    // The most exact holder, then the governorate.
    const shown = chain.length > 1 ? [chain[chain.length - 1], chain[0]] : chain;
    parts.push(shown.join(', '));
  }
  // Two objects of one name are told apart by the museum that holds them and by the number that it gave.
  if (r.cls === 'object') { const kept = keptBy(store, r); if (kept) parts.push(kept); }
  const y = years(r);
  if (y) parts.push(y);
  return parts.join(' · ');
}

/**
 * The governorates, for a query such as "Tala, Monufia": the label of each, then the keys of its names. Only the names
 * that say "governorate" count: other names of a governorate are often those of its town, or of more than it.
 */
export function provincesOf(places: Pick<R, 'kind' | 'label' | 'names'>[]): [string, ...string[]][] {
  const own = /\s*\bGovernorate\b\s*(?:of\s+)?|^محافظ[ةه]\s+/giu;
  return places.filter((r) => r.kind === 'governorate').map((r) => {
    const names = [r.label, ...(r.names ?? []).map((n) => n.t)].filter((t) => t.search(own) >= 0).map((t) => cut(t.replace(own, '')).k);
    return [r.label, ...new Set(names.filter((k) => k.length > 2 || /[^a-z]/.test(k)))];
  });
}

/**
 * The names of a record that a visitor may type: the label, every name, the list's own Arabic spelling, for an
 * object the number that its museum gave to it, and for a village the lost places on its land.
 */
export function namesOf(r: R): string[] {
  const listed = typeof r.x?.arList === 'string' ? [r.x.arList as string] : [];
  listed.push(...((r.x?.gone ?? []) as { t: string }[]).map((g) => g.t));
  const number = museumNumber(r);
  const seen = new Map<string, Set<string>>();
  const out: string[] = [];
  for (const full of [r.label, ...(r.names ?? []).map((n) => n.t), ...listed, ...(number ? [number] : [])]) {
    if (!full) continue;
    const name = indexName(full);
    const sq = cut(name).sq;
    if (!sq) continue;
    // A spelling that adds no key to a name already kept is the same name for the index: "Kafr Abu Sa'd" after
    // "Kafr Abū Sa‘d", and the list's "كفرأبوسعد" after "كفر أبو سعد".
    const keys = keysOf(name);
    const have = seen.get(sq);
    if (have && keys.every((k) => have.has(k))) continue;
    seen.set(sq, new Set([...(have ?? []), ...keys]));
    out.push(name);
  }
  return out;
}

/** After every record of equal fit: a place comes before the pictures of the place. */
const PICTURE_RANK = 4;

/**
 * An early picture as an entry of the index: its title on the page, the French title of the book, the title of
 * the source, and the names of what it shows. Undefined for a record that is not in the gallery.
 */
export function pictureEntry(p: EarlyPicture): R {
  const rec = { id: p.r.id, cls: 'media', kind: p.r.kind, label: p.title, names: pictureNames(p, NAME_MAX), url: p.url, imp: PICTURE_RANK } as unknown as R;
  OWN_HINT.set(rec, pictureHint(p));
  return rec;
}

const byRank = (a: Entry, b: Entry) =>
  (a.rec.imp ?? 3) - (b.rec.imp ?? 3) || a.name.length - b.name.length || (a.rec.id < b.rec.id ? -1 : a.rec.id > b.rec.id ? 1 : 0)
  || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** Puts the entries into files by the beginning of their key, and splits a file that is too large. */
export function shards(entries: Entry[], start: number, top: number): { files: Map<string, { entries: Entry[]; more: boolean }>; split: string[]; common: string[] } {
  const files = new Map<string, { entries: Entry[]; more: boolean }>();
  const split: string[] = [];
  const common: string[] = [];
  /** The names whose key ends at this file; of a common word, only the best-known. */
  const capped = (prefix: string, ended: Entry[]): Entry[] => {
    if (ended.length <= COMMON_ABOVE) return ended;
    common.push(prefix);
    // A name that is this word and nothing more comes first: it must stay findable by its own name. Then a museum
    // number that is this word after its letters ("X12" under "12"), then the parts of such an object ("E77A" under "77").
    const whole = (e: Entry) => { const c = cut(e.name); return c.sq === prefix ? 0 : c.tail === prefix ? 1 : c.stems.includes(prefix) ? 2 : 3; };
    return [...ended].sort((a, b) => whole(a) - whole(b) || byRank(a, b)).slice(0, COMMON_ABOVE);
  };
  const place = (list: Entry[], depth: number) => {
    const groups = new Map<string, Entry[]>();
    for (const e of list) {
      const cp = [...e.key];
      const p = cp.slice(0, Math.min(depth, cp.length)).join('');
      const g = groups.get(p);
      if (g) g.push(e); else groups.set(p, [e]);
    }
    for (const [prefix, group] of [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      const ended = group.filter((e) => [...e.key].length <= depth);
      const longer = group.filter((e) => [...e.key].length > depth);
      // A key that ends here stays here. The file is split only when that helps: the longer keys go one level down.
      const kept = capped(prefix, ended);
      if (group.length <= SPLIT_ABOVE || depth >= MAX_DEPTH || longer.length === 0) {
        files.set(prefix, { entries: [...kept, ...longer], more: kept.length < ended.length });
        continue;
      }
      split.push(prefix);
      const best = top ? [...longer].sort(byRank).slice(0, top) : [];
      files.set(prefix, { entries: [...kept, ...best], more: true });
      place(longer, depth + 1);
    }
  };
  place(entries, start);
  return { files, split: split.sort(), common: common.sort() };
}

function fileBody(store: Store, entries: Entry[], more: boolean): string {
  const recs: R[] = [];
  const at = new Map<R, number>();
  const seen = new Set<string>();
  const names: (number | [number, string])[] = [];
  for (const e of [...entries].sort(byRank)) {
    let i = at.get(e.rec);
    if (i === undefined) { i = recs.length; at.set(e.rec, i); recs.push(e.rec); }
    const k = `${i}|${e.name}`;
    if (seen.has(k)) continue;
    seen.add(k);
    // A name that is the label is not written twice.
    names.push(e.name === e.rec.label ? i : [i, e.name]);
  }
  return JSON.stringify({
    v: 1, ...(more ? { more: true } : {}),
    r: recs.map((r) => [r.url, r.label, hintOf(store, r), r.imp ?? 3]),
    n: names,
  });
}

/**
 * Writes the index of identifiers: the Wikidata, Pleiades, GeoNames and VIAF numbers of the records. A scholar who has
 * the number of a thing finds its page with it. Returns the count of the numbers.
 */
export function emitIds(store: Store, out: Out): number {
  const files = new Map<string, Record<string, [string, string, string][]>>();
  let n = 0;
  for (const r of [...store.byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!r.url || store.schema.classes[r.cls]?.page === false) continue;
    const keys = [r.ext?.wikidata ? String(r.ext.wikidata).toLowerCase() : '', ...ID_LISTS.map((l) => (r.ext?.[l] ? `${l}/${r.ext[l]}` : ''))];
    for (const key of keys) {
      if (!key) continue;
      const url = idUrl(key).slice(1);
      let f = files.get(url);
      if (!f) { f = {}; files.set(url, f); }
      (f[key] ??= []).push([r.url, r.label, hintOf(store, r)]);
      n++;
    }
  }
  for (const [url, f] of files) out.write(url, JSON.stringify(f));
  return n;
}

/**
 * Writes the names index. A name of a group (`groups`, from `nameGroups`) is filed once, as an entry that leads
 * to the list of the group; the objects of the group are not filed under that name, and stay filed under their
 * other names and their museum numbers. Returns counts for the build report.
 */
export function emitSearch(store: Store, out: Out, groups: Map<string, NameGroup> = new Map()): { records: number; names: number; files: number; bytes: number; groups: number } {
  const strict: Entry[] = [];
  const loose: Entry[] = [];
  let records = 0;
  let names = 0;
  const early = gallery(store).byId;
  for (const x of [...store.byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const picture = early.get(x.id);
    if (!picture && (!x.url || store.schema.classes[x.cls]?.page === false)) continue;
    const r = picture ? pictureEntry(picture) : x;
    records++;
    const number = museumNumber(r);
    for (const name of namesOf(r)) {
      names++;
      if (r.cls === 'object' && name !== number && groups.has(cut(name).sq)) continue;
      for (const key of keysOf(name)) strict.push({ key, rec: r, name });
      for (const key of skeletonsOf(name)) loose.push({ key, rec: r, name });
    }
  }
  for (const g of groups.values()) {
    // The entry of a group stands in the index as a record of the first rank: it is the answer to its name.
    const rec = { id: `named/${g.sq}`, cls: 'object', kind: 'object', label: g.name, url: g.url, imp: 1 } as unknown as R;
    OWN_HINT.set(rec, `${num(g.ids.length)} objects have this name: see the list`);
    for (const key of keysOf(g.name)) strict.push({ key, rec, name: g.name });
    for (const key of skeletonsOf(g.name)) loose.push({ key, rec, name: g.name });
  }
  let files = 0;
  let bytes = 0;
  const write = (folder: string, set: ReturnType<typeof shards>) => {
    for (const [prefix, f] of set.files) {
      const body = fileBody(store, f.entries, f.more);
      out.write(`search/${folder}/${fileOf(prefix)}.json`, body);
      files++;
      bytes += Buffer.byteLength(body);
    }
  };
  const a = shards(strict, 2, TOP);
  // A skeleton is looked up whole, so a split file of skeletons needs no best-known names.
  const b = shards(loose, 3, 0);
  write('idx', a);
  write('sk', b);
  out.write('search/index.json', JSON.stringify({ v: 1, records, names, split: a.split, common: a.common, sk: b.split, skCommon: b.common, provinces: provincesOf(store.byClass.get('place') ?? []) }) + '\n');
  // The self-check of the index: every key leads to the file that holds it.
  const splitA = new Set(a.split);
  const held = new Map<string, Set<Entry>>();
  for (const [prefix, f] of a.files) held.set(prefix, new Set(f.entries));
  const commonA = new Set(a.common);
  for (const e of strict) {
    if (!commonA.has(e.key) && !held.get(shardOf(e.key, splitA, 2))?.has(e)) throw new Error(`search index: the key "${e.key}" of ${e.rec.id} is not in its file`);
  }
  return { records, names, files: files + 1, bytes, groups: groups.size };
}
