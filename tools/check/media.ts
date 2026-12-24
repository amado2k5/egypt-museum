// check:licences. Every picture, model, film and sound of the museum may be copied, says whose it is and where it came from; every
// `img` points to a picture; and the pack index holds exactly the files that the media records publish. A
// picture flagged `prophet-depiction` has no file in a pack, and no record shows it. A person flagged
// `no-depiction` has no picture. The picture links of `derived/pictures/` are held to the same rules as `img`.
// The list of the pictures that a person looked at (schema/media-review/) is held by the check `reviewed`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { firstRankProblems, LINK_CLASSES, linkProblems, readAdded, readLeads, readLinks, readRefused, readWaiting, readWithout, staleEntries, REFUSED_FILE, type Added, type Refused } from '../ingest/lib/pictures.ts';
import { FIRST } from '../ingest/lib/rank.ts';
import type { Rec } from '../ingest/lib/types.ts';
import { familyOfKey, familyOfPack, type Family } from '../media/lib/pack-family.ts';
import { readIndex } from '../media/lib/pack-index.ts';
import { PACK_LIMIT } from '../media/lib/pack-plan.ts';
import { baseOf, baseOfKey, isHidden, PLAY_TYPES, publishedKeys } from '../media/lib/published.ts';
import { ROOT, type Check, type Problem } from './lib.ts';

const DATA = join(ROOT, 'data');

/** At most this many problems of one sort are listed one by one; the rest are counted in one line. */
const LISTED = 25;

type Media = { file: string; line: number; rec: Rec };

const MINUTES = /^\d+(?:\.\d+)?$/;

/**
 * The faults of the played file of one media record. A model, a film and a sound have one; a picture has none. A
 * film and a model have a still. A film and a sound have words for the visitor who does not see or hear them: a
 * list of what is seen or heard (`x.seen`, `x.heard`), and captions when there is speech (`x.speech`) or when a film
 * has sound.
 */
export function playFaults(rec: Rec): string[] {
  const out: string[] = [];
  const type = PLAY_TYPES[rec.kind];
  const p = rec.play;
  if (!type) return p ? [`a record of the kind "${rec.kind}" has no file to play`] : [];
  if (!p) return ['no file to play'];
  if (!/^[a-z0-9]+(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)+\.[a-z0-9]+$/.test(p.key) || !p.key.endsWith(type)) out.push(`the file ${p.key} is not the address of a ${type} file`);
  if (/-(?:\d+|veil)\.[a-z0-9]+$/.test(p.key)) out.push(`the name of the file ${p.key} ends like the width of a picture`);
  if (!Number.isInteger(p.n) || p.n <= 0) out.push('the size of the file in bytes is missing');
  if (rec.kind !== 'sound' && !rec.file) out.push('no still picture');
  if (rec.kind === 'model') return out;
  if (!(typeof p.dur === 'number' && p.dur > 0 && MINUTES.test(String(p.dur)))) out.push('the length in seconds is missing');
  if (rec.kind === 'film' && !(p.w && p.h)) out.push('the size of the film in pixels is missing');
  const words = rec.x?.[rec.kind === 'film' ? 'seen' : 'heard'];
  if (!Array.isArray(words) || !words.length) out.push(`no description of what is ${rec.kind === 'film' ? 'seen' : 'heard'}`);
  // The captions of a film also name the sounds that are not speech, so every film that has sound needs them.
  if ((rec.x?.speech || (rec.kind === 'film' && !rec.x?.silent)) && !p.captions?.length) out.push('sound without captions');
  if (typeof rec.x?.ground !== 'string' || !rec.x.ground) out.push('no ground for the right to show it');
  return out;
}

/** The problems of the media records and the index. Pure: the caller reads the files. */
export function licenceProblems(
  media: Media[], pictures: { file: string; line: number; id: string; img: string[]; flags: string[] }[],
  index: ReturnType<typeof readIndex>, licences: Record<string, { copy?: boolean }>, indexFile = 'derived/media/packs.json',
): Problem[] {
  const problems: Problem[] = [];
  const counts = new Map<string, number>();
  const add = (sort: string, p: Problem) => {
    const n = (counts.get(sort) ?? 0) + 1;
    counts.set(sort, n);
    if (n <= LISTED) problems.push(p);
  };
  const byId = new Map(media.map((m) => [m.rec.id, m]));
  const inIndex = new Map(index.lines.map((l) => [l.k, l.n]));
  const packNames = new Set(index.packs.map((p) => p.name));

  // 1. Licence, credit and source address.
  for (const { file, line, rec } of media) {
    if (!rec.lic || !licences[rec.lic]?.copy) add('licence', { file, line, message: `${rec.id}: the licence class "${rec.lic ?? ''}" does not allow copying` });
    if (!rec.credit || !rec.credit.trim()) add('credit', { file, line, message: `${rec.id}: no credit` });
    if (!rec.page || !/^https?:\/\//.test(rec.page)) add('page', { file, line, message: `${rec.id}: no address of the original` });
    if (!rec.src?.length) add('src', { file, line, message: `${rec.id}: no source` });
    if (!isHidden(rec)) for (const fault of playFaults(rec)) add('play', { file, line, message: `${rec.id}: ${fault}` });
  }

  // 2. Every `img` points to a media record, and never to a hidden picture.
  for (const p of pictures) {
    if (p.flags.includes('prophet-depiction') && p.img.length) {
      add('shown', { file: p.file, line: p.line, message: `${p.id}: is flagged prophet-depiction and has a picture in img` });
    }
    // A prophet, a Companion or a figure of the stories of the prophets is never shown (schema/no-depiction.json).
    if (p.flags.includes('no-depiction') && p.img.length) {
      add('never-shown', { file: p.file, line: p.line, message: `${p.id}: is flagged no-depiction (a person who is never shown) and has a picture in img` });
    }
    for (const id of p.img) {
      const m = byId.get(id);
      if (!m) add('img', { file: p.file, line: p.line, message: `${p.id}: img points to ${id}, which is not a media record` });
      else if (isHidden(m.rec)) add('shown', { file: p.file, line: p.line, message: `${p.id}: img points to ${id}, which is flagged prophet-depiction` });
    }
  }

  // 3. A hidden picture has no file in a pack; every other picture has all its files there.
  const wanted = new Set<string>();
  const hiddenBases = new Set<string>();
  for (const { file, line, rec } of media) {
    if (isHidden(rec)) {
      const base = baseOf(rec);
      if (base) hiddenBases.add(base);
      if (rec.file || rec.play) add('hidden-file', { file, line, message: `${rec.id}: is flagged prophet-depiction and still has a file` });
      continue;
    }
    for (const k of publishedKeys(rec)) {
      wanted.add(k);
      if (!inIndex.has(k)) add('missing', { file, line, message: `${rec.id}: the file ${k} is not in the pack index` });
      else if (k === rec.play?.key && inIndex.get(k) !== rec.play.n) add('play-size', { file, line, message: `${rec.id}: the record says ${rec.play.n} bytes for ${k}, the pack index ${inIndex.get(k)}` });
    }
  }

  // 4. The index itself.
  let prev = '';
  let family: Family | undefined;
  const done = new Set<Family>();
  const perPack = new Map<string, number>();
  for (const l of index.lines) {
    // The lines of one family of packs stand together and in the order of their keys.
    if (familyOfKey(l.k) !== family) {
      if (family) done.add(family);
      family = familyOfKey(l.k);
      if (done.has(family)) add('order', { file: indexFile, message: `the lines of the family "${family.name}" do not stand together at ${l.k}` });
      prev = '';
    }
    if (l.k <= prev) add('order', { file: indexFile, message: `the index is not sorted by key at ${l.k}` });
    prev = l.k;
    if (familyOfPack(l.p) !== family) add('family', { file: indexFile, message: `${l.k} is of the family "${family.name}" and is in ${l.p}` });
    perPack.set(l.p, (perPack.get(l.p) ?? 0) + 1);
    if (hiddenBases.has(baseOfKey(l.k))) add('hidden-packed', { file: indexFile, message: `${l.k} is a file of a picture flagged prophet-depiction; it must not be in a pack` });
    else if (!wanted.has(l.k)) add('extra', { file: indexFile, message: `${l.k} is in the pack index and no media record publishes it` });
    if (!packNames.has(l.p)) add('pack', { file: indexFile, message: `${l.k} is in ${l.p}, which packs.json does not list` });
    if (!/^[0-9a-f]{64}$/.test(l.h) || !Number.isInteger(l.n) || l.n <= 0) add('line', { file: indexFile, message: `${l.k}: the hash or the size is not valid` });
  }
  for (const p of index.packs) {
    if ((perPack.get(p.name) ?? 0) !== p.files) add('count', { file: indexFile, message: `${p.name}: packs.json says ${p.files} files, the index has ${perPack.get(p.name) ?? 0}` });
    if (p.bytes > PACK_LIMIT) add('size', { file: indexFile, message: `${p.name} is ${p.bytes} bytes; the limit is ${PACK_LIMIT}` });
    if (!/^[0-9a-f]{64}$/.test(p.sha256)) add('sha', { file: indexFile, message: `${p.name}: no SHA-256` });
  }

  for (const [sort, n] of counts) {
    if (n > LISTED) problems.push({ file: indexFile, message: `${n - LISTED} more problems of the sort "${sort}" are not listed` });
  }
  return problems;
}

export const licences: Check = {
  name: 'licences',
  about: 'pictures, models, films and sounds have an open licence, a credit and a source address; img and the pack index agree with the media records',
  run() {
    const media: Media[] = [];
    const pictures: { file: string; line: number; id: string; img: string[]; flags: string[] }[] = [];
    // The flags of every record of a class that the picture linker serves, for the test of the link files.
    const linkable = new Map<string, string[]>();
    if (existsSync(DATA)) {
      for (const cls of readdirSync(DATA).sort()) {
        for (const f of readdirSync(join(DATA, cls)).sort()) {
          if (!f.endsWith('.jsonl')) continue;
          const file = `data/${cls}/${f}`;
          const lines = readFileSync(join(DATA, cls, f), 'utf8').split('\n');
          const linked = LINK_CLASSES.includes(cls);
          lines.forEach((text, i) => {
            if (!text) return;
            // Only a media record, a record with pictures or a flagged record matters here.
            const matters = cls === 'media' || text.includes('"img"') || text.includes('"prophet-depiction"') || text.includes('"no-depiction"');
            if (!matters) {
              // The id of a line in the canonical form, without reading the whole record.
              if (linked && text.startsWith('{"id":"')) linkable.set(text.slice(7, text.indexOf('"', 7)), []);
              return;
            }
            let rec: Rec;
            try { rec = JSON.parse(text) as Rec; } catch { return; }
            if (linked) linkable.set(rec.id, rec.flags ?? []);
            if (cls === 'media') media.push({ file, line: i + 1, rec });
            else if (rec.img?.length || rec.flags?.length) pictures.push({ file, line: i + 1, id: rec.id, img: rec.img ?? [], flags: rec.flags ?? [] });
          });
        }
      }
    }
    // The picture links: the file itself, and then every link as one more `img` under the rules above.
    const links = readLinks();
    const flagsOfMedia = new Map(media.map((m) => [m.rec.id, m.rec.flags ?? []]));
    let refused: Refused[] = [];
    let added: Added[] = [];
    const ofRefused: Problem[] = [];
    try {
      refused = readRefused();
      added = readAdded();
      const none = readWithout();
      ofRefused.push(...staleEntries([...readLeads(), ...refused, ...added, ...none, ...readWaiting().chosen, ...readWaiting().look], (id) => linkable.has(id)));
      const withPicture = new Set(links.map((l) => l.id));
      // Every person, event and monument of the first rank has a picture, or a reason why there is none.
      const waiting = new Set(readWaiting().chosen.map((e) => e.id));
      const first = [...FIRST.values()].flatMap((ids) => [...ids]).filter((id) => linkable.has(id));
      ofRefused.push(...firstRankProblems(first, (id) => withPicture.has(id), (id) => linkable.get(id)!.includes('no-depiction'), none, waiting).map((message) => ({ file: REFUSED_FILE, message })));
    } catch (e) { ofRefused.push({ file: REFUSED_FILE, message: (e as Error).message }); }
    const ofLinks: Problem[] = [...ofRefused, ...linkProblems(links, (id) => linkable.get(id), (id) => flagsOfMedia.get(id), refused, added)];
    for (const l of links) pictures.push({ file: l.file, line: l.line, id: l.id, img: l.img, flags: linkable.get(l.id) ?? [] });
    const classes = JSON.parse(readFileSync(join(ROOT, 'schema', 'licences.json'), 'utf8')).classes as Record<string, { copy?: boolean }>;
    return [...ofLinks, ...licenceProblems(media, pictures, readIndex(join(ROOT, 'derived', 'media')), classes)];
  },
};

// Run alone: node tools/check/media.ts
if (import.meta.main) {
  const problems = licences.run() as Problem[];
  for (const p of problems) console.log(`${p.file}${p.line ? `:${p.line}` : ''}: ${p.message}`);
  console.log(problems.length ? `licences: ${problems.length} problems` : 'licences: ok');
  process.exit(problems.length ? 1 : 0);
}
