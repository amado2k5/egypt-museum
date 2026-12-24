// The names index of the built site: every record is found by every one of its names, with the same code that
// the search page runs. A name that only a very common word files ("Muhammad") is found among the best-known.
// A name that very many objects share ("Amulet") leads to the list of all of them, and the list must hold each
// of them; every object is also found by the number that its museum gave to it, and by the short ways to write it.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gallery } from '../../site/lib/early.ts';
import { nameGroups, namesOf, pictureEntry } from '../../site/lib/search.ts';
import { museumNumber } from '../../site/templates/parts.ts';
import { load as loadStore, type R } from '../../site/lib/store.ts';
import { loadStories, storyRecord } from '../../site/lib/story.ts';
import { answer, cut, ID_LISTS, idUrl, lookup, MIN, norm, type GuideFile, type Index, type IndexFile } from '../../site/scripts/search-keys.js';
import { passageUrl, textLookup, wordsOf, type Passage, type PassageFile, type TextIndex, type WordFile } from '../../site/scripts/search-text.js';
import { ROOT, type Check, type Problem } from './lib.ts';

const DIST = join(ROOT, 'dist');
/** A record must be among this many first results for its own name. */
const WITHIN = 200;
/** The entry of a shared name must be among this many first results for that name. */
const GROUP_WITHIN = 10;

/** The addresses of the records on the pages of one list of the built site. */
function listed(base: string): Set<string> {
  const out = new Set<string>();
  for (let p = 1; ; p++) {
    const f = join(DIST, base, p === 1 ? '' : String(p), 'index.html');
    if (!existsSync(f)) break;
    for (const m of readFileSync(f, 'utf8').matchAll(/<li class="card">(?:<img[^>]*>)?<a href="([^"]+)"/g)) out.add(m[1]);
  }
  return out;
}

/** A passage must be among this many first results for three of its own rarest words. */
const TEXT_WITHIN = 20;

/**
 * The index of the texts of the built site, asked with the code that the search page runs: every passage is found
 * by its own words, its address leads to a place that exists on a page, and that page shows the passage.
 */
export async function textProblems(): Promise<Problem[]> {
  const file = 'dist/search/text/index.json';
  const read = <T>(url: string): T | null => { const f = join(DIST, url); return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as T : null; };
  const index = read<TextIndex>('search/text/index.json');
  if (!index) return [{ file, message: 'the index of the texts is not built' }];
  const problems: Problem[] = [];
  const loaded = new Map<string, WordFile | null>();
  const load = (url: string) => { if (!loaded.has(url)) loaded.set(url, read<WordFile>(url)); return loaded.get(url)!; };
  const passages: Passage[] = [];
  for (let n = 0; n < index.n; n += index.per) passages.push(...(read<PassageFile>(passageUrl(n, index.per))?.p ?? []));
  if (passages.length !== index.n || index.len.length !== index.n) problems.push({ file, message: `the index names ${index.n} passages; the files hold ${passages.length}` });
  const times = new Map<string, number>();
  const words = passages.map((p) => [...new Set(wordsOf(p[4]))]);
  for (const list of words) for (const w of list) times.set(w, (times.get(w) ?? 0) + 1);
  let page = '';
  let html = '';
  for (let n = 0; n < passages.length; n++) {
    const [address, , , , text] = passages[n];
    const [url, id] = address.split('#');
    if (url !== page) {
      page = url;
      const f = join(DIST, url, 'index.html');
      html = existsSync(f) ? readFileSync(f, 'utf8') : '';
      if (!html) problems.push({ file, message: `the passage ${address} is of a page that is not built` });
    }
    if (html && id && !html.includes(` id="${id}"`)) problems.push({ file, message: `the page ${url} has no place "${id}"` });
    const rare = words[n].filter((w) => /^[a-z]{4,}$/.test(w)).sort((a, b) => times.get(a)! - times.get(b)! || (a < b ? -1 : 1)).slice(0, 3);
    if (!rare.length || !text) continue;
    const { hits } = await textLookup(rare.join(' '), index, load);
    const at = hits.indexOf(n);
    if (at < 0 || at >= TEXT_WITHIN) problems.push({ file, message: `the passage ${address} is ${at < 0 ? 'not found' : `result ${at + 1}`} for its own words "${rare.join(' ')}"` });
  }
  return problems;
}

/**
 * The short ways in which a visitor writes the number of an object: "9.182.7" for "09.182.7a–c", "6043" for
 * "E6043", "A466351" for "A466351-0". The number itself is not among them.
 */
export function typedForms(number: string): string[] {
  const end = number.replace(/(?<=\d)-0$/, '').replace(/(?<=\d)\s?[a-z](?:\s?[-–,]\s?[a-z])*$/i, '');
  const zeros = end.replace(/(?<![\p{L}\d])0+(?=\d)/gu, '');
  const letters = zeros.replace(/^[A-Za-z]{1,3}[.\s]?(?=\d)/, '');
  return [...new Set([zeros, letters])].filter((f) => f !== number);
}

/**
 * What visitors type, and the page that must come first. These queries once found nothing, or a namesake: an Arabic title
 * before a name, and famous names that a village or another person has too.
 */
const TYPED: [query: string, first: string][] = [
  ['الملكة حتشبسوت', '/person/hatshepsut/'], ['Queen Hatshepsut', '/person/hatshepsut/'], ['الملك فاروق', '/person/farouk-of-egypt/'],
  ['King Farouk', '/person/farouk-of-egypt/'], ['الرئيس السادات', '/person/anwar-sadat/'], ['President Nasser', '/person/gamal-abdel-nasser/'],
  ['سيدنا الحسين', '/monument/masjid-al-husayn-cairo/'], ['جامع الحسين', '/monument/masjid-al-husayn-cairo/'],
  ['الدكتور طه حسين', '/person/taha-hussein/'], ['الشيخ محمد عبده', '/person/muhammad-abduh/'], ['Cleopatra', '/person/cleopatra/'],
  ['Tutankhamun', '/person/tutankhamun/'], ['القاهرة', '/place/cairo/'],
];

export async function searchProblems(): Promise<Problem[]> {
  const indexFile = join(DIST, 'search', 'index.json');
  if (!existsSync(indexFile)) return [{ file: 'dist/search/index.json', message: 'the site is not built: run `npm run build` first' }];
  const index = JSON.parse(readFileSync(indexFile, 'utf8')) as Index;
  const files = new Map<string, IndexFile | null>();
  const load = (url: string): IndexFile | null => {
    if (!files.has(url)) {
      const f = join(DIST, url);
      files.set(url, existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as IndexFile : null);
    }
    return files.get(url)!;
  };
  const classes = JSON.parse(readFileSync(join(ROOT, 'schema', 'classes.json'), 'utf8')).classes as Record<string, { page: boolean }>;
  const problems: Problem[] = [];
  let records = 0;
  let names = 0;
  const asked = new Map<string, { short: boolean; at: Map<string, number> }>();
  // The names that very many objects share, found with the code of the build.
  const objects: R[] = [];
  const objectDir = join(ROOT, 'data', 'object');
  if (existsSync(objectDir)) {
    for (const shard of readdirSync(objectDir).filter((f) => f.endsWith('.jsonl')).sort()) {
      for (const line of readFileSync(join(objectDir, shard), 'utf8').split('\n')) if (line) objects.push(JSON.parse(line) as R);
    }
  }
  const groups = nameGroups(objects);
  const lists = new Map<string, Set<string>>();
  const store = loadStore();
  /**
   * Looks one record up by each of its names: those of the source, and those that the build gives it (`shown`). The
   * build writes "KV11, tomb of Ramesses III" where the source has "KV11"; a visitor may type either.
   */
  const ask = async (r: R, cls: string, file: string, line?: number, shown: R = r): Promise<void> => {
    records++;
    const url = r.url ?? `/${r.id}/`;
    const number = museumNumber(r);
    // The numbers of other lists: each must lead back to the record.
    for (const [list, id] of Object.entries(r.ext ?? {})) {
      const key = list === 'wikidata' ? String(id).toLowerCase() : ID_LISTS.includes(list) ? `${list}/${id}` : '';
      if (!key) continue;
      const held = (load(idUrl(key).slice(1)) as unknown as Record<string, string[][]> | null)?.[key];
      if (!held?.some((h) => h[0] === url)) problems.push({ file, ...(line ? { line } : {}), message: `${r.id} is not found by its number "${key}"` });
    }
    const built = namesOf(shown);
    names += built.length;
    for (const name of new Set([...namesOf(r), ...built])) {
      const group = cls === 'object' && name !== number ? groups.get(cut(name).sq) : undefined;
      if (group) {
        // The name leads to the list of the group, and the list holds this object.
        let found = asked.get(name);
        if (!found) {
          const res = await lookup(name, index, load, { loose: false, titles: false });
          found = { short: Boolean(res.short), at: new Map(res.hits.map((h, n) => [h.url, n])) };
          asked.set(name, found);
        }
        const at = found.at.get(group.url) ?? -1;
        if (at < 0 || at >= GROUP_WITHIN) problems.push({ file, ...(line ? { line } : {}), message: `the list of the objects named "${group.name}" is ${at < 0 ? 'not found' : `result ${at + 1}`} for the name "${name}" of ${r.id}` });
        let held = lists.get(group.url);
        if (!held) { held = listed(group.url); lists.set(group.url, held); }
        if (!held.has(url)) problems.push({ file, ...(line ? { line } : {}), message: `${r.id} is not on the list ${group.url} of its name "${name}"` });
        continue;
      }
      // Many villages share a name: one lookup answers for all of them.
      let found = asked.get(name);
      if (!found) {
        const res = await lookup(name, index, load, { loose: false, titles: false });
        found = { short: Boolean(res.short), at: new Map(res.hits.map((h, n) => [h.url, n])) };
        asked.set(name, found);
      }
      if (found.short) {
        // Only a name of one letter or digit is too short to look up.
        if ([...norm(name)].length >= MIN) problems.push({ file, ...(line ? { line } : {}), message: `${r.id} cannot be looked up by its name "${name}"` });
        continue;
      }
      const at = found.at.get(url) ?? -1;
      if (at < 0) problems.push({ file, ...(line ? { line } : {}), message: `${r.id} is not found by its name "${name}"` });
      else if (at >= WITHIN) problems.push({ file, ...(line ? { line } : {}), message: `${r.id} is result ${at + 1} for its own name "${name}"` });
      if (name !== number) continue;
      for (const form of typedForms(name)) {
        const res = await lookup(form, index, load, { loose: false, titles: false });
        if (res.short) continue;
        const n = res.hits.findIndex((h) => h.url === url);
        if (n < 0 || n >= WITHIN) problems.push({ file, ...(line ? { line } : {}), message: `${r.id} is ${n < 0 ? 'not found' : `result ${n + 1}`} for "${form}", a short way to write its number "${name}"` });
      }
    }
  };
  for (const cls of readdirSync(join(ROOT, 'data')).sort()) {
    if (classes[cls]?.page === false) continue;
    for (const shard of readdirSync(join(ROOT, 'data', cls)).filter((f) => f.endsWith('.jsonl')).sort()) {
      const file = `data/${cls}/${shard}`;
      const lines = readFileSync(join(ROOT, file), 'utf8').split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i]) continue;
        const r = JSON.parse(lines[i]) as R;
        await ask(r, cls, file, i + 1, store.byId.get(r.id));
      }
    }
  }
  // A story is a file of content/ and not a line of data/: the index has a record for each.
  for (const s of loadStories()) await ask({ ...storyRecord(s, () => true), cls: 'story' } as unknown as R, 'story', s.file);
  // The early pictures have pages of their own in the Collection hall: each is found by its titles and by what it shows.
  for (const p of gallery(store).byId.values()) await ask(pictureEntry(p), 'media', 'data/media');
  // The whole answer of the page: the famous names and the titles before a name.
  const guideFile = load('search/guides.json') as unknown as GuideFile | null;
  if (!guideFile) problems.push({ file: 'dist/search/guides.json', message: 'the file of the guides is not built' });
  for (const [query, first] of [...TYPED, ...Object.entries(guideFile?.f ?? {}).map(([q, rows]) => [q, rows[0][0]] as [string, string])]) {
    const res = await answer(query, index, load, guideFile);
    if (res.hits[0]?.url !== first) problems.push({ file: 'schema/search-guides.json', message: `"${query}" gives ${res.hits[0]?.url ?? 'nothing'} first, and not ${first}` });
  }
  if (records !== index.records || names !== index.names) {
    problems.push({ file: 'dist/search/index.json', message: `the index was built from ${index.records} records and ${index.names} names; the data has ${records} and ${names}: build again` });
  }
  return problems;
}

export const searchCheck: Check = { name: 'search', about: 'every record is found by each of its names, in English, in Arabic and in the other spellings, and by its numbers in other lists', run: searchProblems };
export const textCheck: Check = { name: 'texts', about: 'every passage of prose is found by its own words, and its address leads to its place on a page', run: textProblems };
