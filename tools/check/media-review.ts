// check:reviewed. The picture review list (`schema/media-review/`) and the records agree, and no picture is
// published that the list does not account for: looked at, or named as covered by the word rules alone.
//
//   1. Every file of the list has the right shape.
//   2. Every id under `flag` and `clear` is the id of a record; a flagged picture carries its flag and a cleared
//      picture does not; no record has an id that stands under `drop`, and no picture shows a dropped object.
//   3. No file of a picture that is hidden or dropped is in the pack index. Where the work folder of the derived
//      pictures is on this machine (`$EGYPT_WORK/media`), no file of a picture that the list hides or drops lies
//      there either.
//   4. Every picture that the site publishes belongs to a set that the list names under `looked`, and the counts
//      of that set there cover at least as many pictures. The words of each entry say how: the check cannot tell
//      an entry "looked at" from an entry "not looked at; covered by the word rules alone".
//   5. A published picture whose title or file name has a word of human remains ("Mummy of Katebet, British
//      Museum.jpg") or names a prophet in a scene ("Yaqub embraces Yusuf square.jpg") carries the flag of that
//      word, or a decision stands beside it: an entry under `clear` for the picture or for its object.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MediaReview, REVIEW_DIR, setOfMedia } from '../ingest/lib/media-review.ts';
import type { Rec } from '../ingest/lib/types.ts';
import { isHumanRemains, isHumanRemainsCaption, prophetWords, prophetWordsInHeading } from '../ingest/lib/flags.ts';
import { readIndex } from '../media/lib/pack-index.ts';
import { baseOf, baseOfKey, isHidden } from '../media/lib/published.ts';
import { ROOT, type Check, type Problem } from './lib.ts';

const DATA = join(ROOT, 'data');
const LIST = 'schema/media-review';

type Media = { file: string; line: number; rec: Rec };
type Obj = { file: string; line: number; flags: string[] };

/** The base of the files of a picture from its id: `media/walters-80062-0` gives `walters/80062-0`. */
export function baseOfMediaId(id: string): string {
  return id.slice('media/'.length).replace('-', '/');
}

/** The title of a picture and, for a file of Wikimedia Commons, its file name without the ending. */
function namesOf(rec: Rec): string[] {
  const files = (rec.src ?? []).map((s) => s.loc ?? '').filter((l) => l.startsWith('File:')).map((l) => l.slice(5).replace(/\.[A-Za-z0-9]+$/, ''));
  return [...new Set([rec.label ?? '', ...files])].filter(Boolean);
}

/** The flags that the title or the file name of a picture asks for, each with the name that says so. */
export function flagsOfNames(rec: Rec): { flag: string; name: string }[] {
  const names = namesOf(rec);
  const out: { flag: string; name: string }[] = [];
  const remains = names.find((n) => isHumanRemains({ title: n }) || isHumanRemainsCaption(n));
  if (remains) out.push({ flag: 'human-remains', name: remains });
  const prophet = names.find((n) => prophetWords({ title: n }) ?? prophetWordsInHeading(n));
  if (prophet) out.push({ flag: 'prophet-depiction', name: prophet });
  return out;
}

/**
 * The problems. Pure: the caller reads the files.
 * `objects` holds the objects that the list or a picture names; `workFiles` are the keys of the files in the
 * work folder of the derived pictures, or undefined when the folder is not on this machine.
 */
export function reviewProblems(
  review: MediaReview, media: Media[], objects: Map<string, Obj>, indexKeys: string[], workFiles?: string[],
): Problem[] {
  const problems: Problem[] = [];
  const byId = new Map(media.map((m) => [m.rec.id, m]));
  const where = (file: string) => `${LIST}/${file}`;
  const hiddenByList = new Set<string>();

  // 2. The entries and the records.
  for (const e of review.entries) {
    const isMedia = e.id.startsWith('media/');
    const m = isMedia ? byId.get(e.id) : undefined;
    const o = isMedia ? undefined : objects.get(e.id);
    if (e.list === 'drop') {
      const found = m ?? o;
      if (found) problems.push({ file: found.file, line: found.line, message: `${e.id}: the list drops it (${where(e.file)}) and the record is still there; run its ingest tool again` });
      if (isMedia) hiddenByList.add(baseOfMediaId(e.id));
      continue;
    }
    if (!m && !o) { problems.push({ file: where(e.file), message: `${e.list} ${e.id}: there is no record with this id` }); continue; }
    if (!m) continue;
    const has = Boolean(m.rec.flags?.includes(e.flag!));
    if (e.list === 'flag' && !has) problems.push({ file: m.file, line: m.line, message: `${e.id}: the list flags it ${e.flag} (${where(e.file)}) and the record does not carry the flag; run its ingest tool again` });
    if (e.list === 'clear' && has) problems.push({ file: m.file, line: m.line, message: `${e.id}: the list clears ${e.flag} (${where(e.file)}) and the record still carries the flag; run its ingest tool again` });
    if (e.list === 'flag' && e.flag === 'prophet-depiction') hiddenByList.add(baseOfMediaId(e.id));
  }
  const droppedObjects = new Set(review.entries.filter((e) => e.list === 'drop' && e.id.startsWith('object/')).map((e) => e.id));
  for (const m of media) {
    for (const r of m.rec.rel ?? []) {
      if (r[0] === 'depicts' && droppedObjects.has(r[1])) problems.push({ file: m.file, line: m.line, message: `${m.rec.id}: is a picture of ${r[1]}, which the list drops` });
    }
    // A picture of an object that the list hides as a whole is hidden by the list too.
    if (isHidden(m.rec) && (m.rec.rel ?? []).some((r) => r[0] === 'depicts' && review.entries.some((e) => e.list === 'flag' && e.flag === 'prophet-depiction' && e.id === r[1]))) {
      const base = baseOf(m.rec);
      if (base) hiddenByList.add(base);
    }
  }

  // 3. No file of a hidden or dropped picture is in the pack index, or lies in the work folder.
  const hidden = new Set(hiddenByList);
  for (const m of media) {
    const base = baseOf(m.rec);
    if (isHidden(m.rec) && base) hidden.add(base);
  }
  for (const k of indexKeys) {
    if (hidden.has(baseOfKey(k))) problems.push({ file: 'derived/media/packs.json', message: `${k} is a file of a picture that is hidden or dropped; it must not be in a pack` });
  }
  for (const k of workFiles ?? []) {
    if (hiddenByList.has(baseOfKey(k))) problems.push({ file: `$EGYPT_WORK/media/${k}`, message: `a file of a picture that the list hides or drops lies in the work folder of the derived pictures; delete it` });
  }

  // 4. Every published picture is covered by the list.
  const published = new Map<string, number>();
  for (const m of media) {
    if (!m.rec.file || isHidden(m.rec)) continue;
    const set = setOfMedia(m.rec);
    published.set(set, (published.get(set) ?? 0) + 1);
  }
  const looked = review.lookedSets();
  for (const [set, n] of [...published].sort()) {
    const l = looked.get(set);
    if (l === undefined) problems.push({ file: LIST, message: `the set "${set}": ${n} pictures are published and the list does not say that anybody looked at them` });
    else if (l < n) problems.push({ file: LIST, message: `the set "${set}": ${n} pictures are published and the list says of ${l} that they were looked at` });
  }

  // 5. A word in the title or in the file name asks for a flag or for a decision.
  const cleared = new Set(review.entries.filter((e) => e.list === 'clear').map((e) => `${e.id} ${e.flag}`));
  for (const m of media) {
    if (!m.rec.file || isHidden(m.rec)) continue;
    const ids = [m.rec.id, ...(m.rec.rel ?? []).filter((r) => r[0] === 'depicts').map((r) => r[1])];
    for (const { flag, name } of flagsOfNames(m.rec)) {
      if (m.rec.flags?.includes(flag) || ids.some((id) => cleared.has(`${id} ${flag}`))) continue;
      problems.push({ file: m.file, line: m.line, message: `${m.rec.id}: the name "${name}" asks for the flag ${flag}; the picture does not carry it and the list has no decision (an entry under "clear")` });
    }
  }
  return problems;
}

function workFilesOf(dir: string): string[] | undefined {
  if (!existsSync(dir)) return undefined;
  const out: string[] = [];
  for (const source of readdirSync(dir).sort()) {
    let names: string[];
    try { names = readdirSync(join(dir, source)); } catch { continue; }
    for (const n of names) if (!n.startsWith('.')) out.push(`${source}/${n}`);
  }
  return out;
}

export const reviewed: Check = {
  name: 'reviewed',
  about: 'the picture review list and the records agree; every published picture belongs to a set that the list covers',
  run() {
    let review: MediaReview;
    try { review = MediaReview.load(REVIEW_DIR); } catch (e) {
      return (e as Error).message.split('\n').slice(1).map((m) => ({ file: LIST, message: m.trim() }));
    }
    const wanted = new Set(review.entries.filter((e) => e.id.startsWith('object/')).map((e) => e.id));
    const media: Media[] = [];
    const objects = new Map<string, Obj>();
    for (const cls of ['media', 'object']) {
      const dir = join(DATA, cls);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir).sort()) {
        if (!f.endsWith('.jsonl')) continue;
        const file = `data/${cls}/${f}`;
        readFileSync(join(dir, f), 'utf8').split('\n').forEach((text, i) => {
          if (!text) return;
          if (cls === 'media') {
            try { media.push({ file, line: i + 1, rec: JSON.parse(text) as Rec }); } catch { /* the check `schema` reports it */ }
            return;
          }
          const id = /^\{"id":"([^"]+)"/.exec(text)?.[1];
          if (!id || !wanted.has(id)) return;
          try { objects.set(id, { file, line: i + 1, flags: (JSON.parse(text) as Rec).flags ?? [] }); } catch { /* as above */ }
        });
      }
    }
    const index = readIndex(join(ROOT, 'derived', 'media'));
    const work = process.env.EGYPT_WORK ? workFilesOf(join(process.env.EGYPT_WORK, 'media')) : undefined;
    return reviewProblems(review, media, objects, index.lines.map((l) => l.k), work);
  },
};

// Run alone: node tools/check/media-review.ts
if (import.meta.main) {
  const problems = reviewed.run() as Problem[];
  for (const p of problems) console.log(`${p.file}${p.line ? `:${p.line}` : ''}: ${p.message}`);
  console.log(problems.length ? `reviewed: ${problems.length} problems` : 'reviewed: ok');
  process.exit(problems.length ? 1 : 0);
}
