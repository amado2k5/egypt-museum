// The picture review list: `schema/media-review/<source>.json`.
//
// The two handling flags are first decided from the words of a source (`flags.ts`). Words cannot see a picture:
// a print lettered "Exod. XII 30" shows Moses and no title says so, and a title with "Mohammed Ali" is a page of
// calligraphy. So every picture is also looked at, and what the looking decides is kept in these files:
//
//   looked   which pictures were looked at, how and when
//   flag     a flag that the words did not give
//   clear    a flag that the words gave wrongly
//   drop     a record that the museum leaves out
//
// An entry names a picture (`media/…`) or an object (`object/…`). An entry for an object holds for the object
// and for every picture of it; an entry for a picture holds for that picture alone and is read after the
// entries of its object. The files are kept by hand, so `MediaReview` refuses a file that does not have exactly
// this shape. Every tool that writes object or media records applies the list after its word rules.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';

export const REVIEW_DIR = join(ROOT, 'schema', 'media-review');

/** The flags that the list may give or take away. */
export const REVIEW_FLAGS = ['human-remains', 'prophet-depiction'];

export type Looked = { set: string; pictures: number; how: string; at: string };
export type FlagEntry = { id: string; flag: string; why: string };
export type DropEntry = { id: string; why: string };
export type ReviewFile = { about: string; looked: Looked[]; flag: FlagEntry[]; clear: FlagEntry[]; drop: DropEntry[] };
export type ReviewEntry = { file: string; list: 'flag' | 'clear' | 'drop'; id: string; flag?: string; why: string };

const ID = /^(?:media|object)\/[a-z0-9]+(?:-[a-z0-9]+)+$/;
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && v === v.trim();
const keysAre = (o: object, keys: string[]) => Object.keys(o).sort().join(',') === [...keys].sort().join(',');

/** What is wrong with the shape of one file of the list. An empty answer means that the file may be used. */
export function reviewShapeProblems(file: string, data: unknown): string[] {
  const out: string[] = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) return [`${file}: is not an object`];
  const d = data as Record<string, unknown>;
  if (!keysAre(d, ['about', 'looked', 'flag', 'clear', 'drop'])) out.push(`${file}: the keys must be about, looked, flag, clear and drop`);
  if (!isText(d.about)) out.push(`${file}: "about" must say in words what the file is`);
  for (const k of ['looked', 'flag', 'clear', 'drop']) if (!Array.isArray(d[k])) out.push(`${file}: "${k}" must be a list`);
  if (out.length) return out;
  (d.looked as unknown[]).forEach((e, i) => {
    const at = `${file}: looked[${i}]`;
    if (!e || typeof e !== 'object' || !keysAre(e, ['set', 'pictures', 'how', 'at'])) return void out.push(`${at}: the keys must be set, pictures, how and at`);
    const l = e as Looked;
    if (!isText(l.set) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(l.set)) out.push(`${at}: "set" must name a set of pictures`);
    if (!Number.isInteger(l.pictures) || l.pictures < 0) out.push(`${at}: "pictures" must be a whole number`);
    if (!isText(l.how)) out.push(`${at}: "how" must say how the pictures were looked at`);
    if (!isText(l.at) || !/^\d{4}-\d{2}-\d{2}$/.test(l.at)) out.push(`${at}: "at" must be a day, as 2026-12-24`);
  });
  for (const k of ['flag', 'clear'] as const) {
    (d[k] as unknown[]).forEach((e, i) => {
      const at = `${file}: ${k}[${i}]`;
      if (!e || typeof e !== 'object' || !keysAre(e, ['id', 'flag', 'why'])) return void out.push(`${at}: the keys must be id, flag and why`);
      const f = e as FlagEntry;
      if (!isText(f.id) || !ID.test(f.id)) out.push(`${at}: "${String(f.id)}" is not the id of a picture or of an object`);
      if (!REVIEW_FLAGS.includes(f.flag)) out.push(`${at}: the flag must be one of ${REVIEW_FLAGS.join(', ')}`);
      if (!isText(f.why)) out.push(`${at}: "why" must give the reason`);
    });
  }
  (d.drop as unknown[]).forEach((e, i) => {
    const at = `${file}: drop[${i}]`;
    if (!e || typeof e !== 'object' || !keysAre(e, ['id', 'why'])) return void out.push(`${at}: the keys must be id and why`);
    const f = e as DropEntry;
    if (!isText(f.id) || !ID.test(f.id)) out.push(`${at}: "${String(f.id)}" is not the id of a picture or of an object`);
    if (!isText(f.why)) out.push(`${at}: "why" must give the reason`);
  });
  return out;
}

/** The source of an id: `media/wellcome-geu4yk68` and `object/wellcome-jczwbfry` are of "wellcome". */
export function sourceOfId(id: string): string {
  return id.slice(id.indexOf('/') + 1).split('-')[0];
}

/**
 * The set of a media record, as `looked` names it: the set of the harvest for a picture of Wikimedia Commons
 * (`x.set`), `film` for the still of a film, and the source for a picture of a museum.
 */
export function setOfMedia(rec: { id: string; kind?: string; x?: Record<string, unknown> }): string {
  if (rec.kind === 'film') return 'film';
  const set = rec.x?.set;
  return typeof set === 'string' && set ? set : sourceOfId(rec.id);
}

export class MediaReview {
  readonly looked: (Looked & { file: string })[] = [];
  readonly entries: ReviewEntry[] = [];
  private flagged = new Map<string, Set<string>>();
  private cleared = new Map<string, Set<string>>();
  private drops = new Map<string, string>();
  private used = new Set<string>();

  /** The list from the parsed files, by file name. Throws when a file has the wrong shape or two entries disagree. */
  constructor(files: Record<string, unknown>) {
    const problems: string[] = [];
    const seen = new Set<string>();
    for (const file of Object.keys(files).sort()) {
      const shape = reviewShapeProblems(file, files[file]);
      if (shape.length) { problems.push(...shape); continue; }
      const d = files[file] as ReviewFile;
      for (const l of d.looked) this.looked.push({ ...l, file });
      const once = (key: string, what: string) => {
        if (seen.has(key)) problems.push(`${file}: ${what} is in the list twice`);
        seen.add(key);
      };
      for (const e of d.flag) {
        once(`${e.id} ${e.flag}`, `${e.id} with ${e.flag}`);
        this.flagged.set(e.id, (this.flagged.get(e.id) ?? new Set()).add(e.flag));
        this.entries.push({ file, list: 'flag', ...e });
      }
      for (const e of d.clear) {
        once(`${e.id} ${e.flag}`, `${e.id} with ${e.flag}`);
        this.cleared.set(e.id, (this.cleared.get(e.id) ?? new Set()).add(e.flag));
        this.entries.push({ file, list: 'clear', ...e });
      }
      for (const e of d.drop) {
        once(`${e.id} drop`, `the drop of ${e.id}`);
        this.drops.set(e.id, e.why);
        this.entries.push({ file, list: 'drop', ...e });
      }
    }
    for (const id of this.drops.keys()) {
      if (this.flagged.has(id) || this.cleared.has(id)) problems.push(`${id}: is dropped and has a flag entry; a dropped record needs no flag`);
    }
    if (problems.length) throw new Error(`The picture review list is not usable:\n  ${problems.join('\n  ')}`);
  }

  /** Every `*.json` file of the folder. A folder that does not exist gives an empty list. */
  static load(dir = REVIEW_DIR): MediaReview {
    const files: Record<string, unknown> = {};
    for (const f of existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort() : []) {
      try { files[f] = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch (e) {
        throw new Error(`The picture review list is not usable:\n  ${f}: is not JSON (${(e as Error).message})`);
      }
    }
    return new MediaReview(files);
  }

  /** The reason why the list leaves this record out, or undefined. */
  dropped(id: string): string | undefined {
    const why = this.drops.get(id);
    if (why !== undefined) this.used.add(id);
    return why;
  }

  /** The flags of one record after its own entries: the cleared ones taken away, the listed ones added. */
  apply(id: string, flags: string[]): string[] {
    const add = this.flagged.get(id);
    const take = this.cleared.get(id);
    if (!add && !take) return flags;
    this.used.add(id);
    const out = new Set(flags.filter((f) => !take?.has(f)));
    for (const f of add ?? []) out.add(f);
    return [...out].sort();
  }

  /**
   * The flags of an object and of each of its pictures. `words` are the flags that the word rules gave to the
   * object; `pictures` are the ids of its pictures that could be shown.
   *
   * The object's own entries come first and hold for every picture; the entries of a picture follow. Then the
   * object takes after its pictures: an object that has pictures and none that may be shown carries
   * `prophet-depiction` itself, so its page gives the notice and the link to the holder; an object with a picture
   * that may be shown does not carry it. `human-remains` on a picture is also on its object.
   */
  flagsOf(objectId: string, words: string[], pictures: string[]): { object: string[]; media: Map<string, string[]> } {
    const own = this.apply(objectId, [...words].sort());
    const media = new Map(pictures.map((m) => [m, this.apply(m, own)]));
    const object = new Set(own);
    if (pictures.length) {
      if (pictures.every((m) => media.get(m)!.includes('prophet-depiction'))) object.add('prophet-depiction');
      else object.delete('prophet-depiction');
      if (pictures.some((m) => media.get(m)!.includes('human-remains'))) object.add('human-remains');
    }
    return { object: [...object].sort(), media };
  }

  /** The entries for records of one source that no call has met since the list was loaded. */
  unused(source: string): ReviewEntry[] {
    return this.entries.filter((e) => sourceOfId(e.id) === source && !this.used.has(e.id));
  }

  /** The sets that the list names under `looked`, with the number of pictures looked at in each. */
  lookedSets(): Map<string, number> {
    const out = new Map<string, number>();
    for (const l of this.looked) out.set(l.set, (out.get(l.set) ?? 0) + l.pictures);
    return out;
  }
}
