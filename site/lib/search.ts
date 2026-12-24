// The names index of the search page: small JSON files, one for each beginning of a key. The search script loads
// only the files for what the visitor typed. Design: docs/engineering/11-search.md.
import { cut, fileOf, keysOf, shardOf, skeletonsOf } from '../scripts/search-keys.js';
import { kindLabel, years } from '../templates/parts.ts';
import type { Out } from './out.ts';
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
/** A name longer than this is a sentence, not a name. */
const NAME_MAX = 120;

type Entry = { key: string; rec: R; name: string };

/** One line that tells two records of one name apart: the kind, where the place is, the years. */
export function hintOf(store: Store, r: R): string {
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
  const y = years(r);
  if (y) parts.push(y);
  return parts.join(' · ');
}

/** The names of a record that a visitor may type: the label, every name, and the list's own Arabic spelling. */
export function namesOf(r: R): string[] {
  const listed = typeof r.x?.arList === 'string' ? [r.x.arList as string] : [];
  const seen = new Map<string, Set<string>>();
  const out: string[] = [];
  for (const name of [r.label, ...(r.names ?? []).map((n) => n.t), ...listed]) {
    if (!name || name.length > NAME_MAX) continue;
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
    // A name that is this word and nothing more comes first: it must stay findable by its own name.
    const whole = (e: Entry) => (cut(e.name).sq === prefix ? 0 : 1);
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

/** Writes the names index. Returns counts for the build report. */
export function emitSearch(store: Store, out: Out): { records: number; names: number; files: number; bytes: number } {
  const strict: Entry[] = [];
  const loose: Entry[] = [];
  let records = 0;
  let names = 0;
  for (const r of [...store.byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!r.url || store.schema.classes[r.cls]?.page === false) continue;
    records++;
    for (const name of namesOf(r)) {
      names++;
      for (const key of keysOf(name)) strict.push({ key, rec: r, name });
      for (const key of skeletonsOf(name)) loose.push({ key, rec: r, name });
    }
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
  out.write('search/index.json', JSON.stringify({ v: 1, records, names, split: a.split, common: a.common, sk: b.split, skCommon: b.common }) + '\n');
  // The self-check of the index: every key leads to the file that holds it.
  const splitA = new Set(a.split);
  const held = new Map<string, Set<Entry>>();
  for (const [prefix, f] of a.files) held.set(prefix, new Set(f.entries));
  const commonA = new Set(a.common);
  for (const e of strict) {
    if (!commonA.has(e.key) && !held.get(shardOf(e.key, splitA, 2))?.has(e)) throw new Error(`search index: the key "${e.key}" of ${e.rec.id} is not in its file`);
  }
  return { records, names, files: files + 1, bytes };
}
