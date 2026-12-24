// The picture links: which open picture of Wikimedia Commons belongs to which place, monument, person, state,
// event or work. The functions are pure; `tools/ingest/pictures.ts` reads the records and writes the link files,
// and the store, the checks and the tests read them back through `readLinks`.
//
// A link is derived data. It is made from two statements that the museum already holds: the picture's own
// categories on Commons, and the record's image statement (P18) and Commons category (P373) on Wikidata. So the
// links live in `derived/pictures/<class>.jsonl`, not in the shards of `data/`: a shard belongs to the one tool
// that writes it, and the records of islam.museum are read-only copies.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prophetWords } from './flags.ts';
import { ROOT } from './paths.ts';

/** The classes whose records get pictures from the linker. */
export const LINK_CLASSES = ['event', 'monument', 'person', 'place', 'state', 'work'];
/** At most this many pictures for one record: the lead picture and eleven more. */
export const MAX_PICTURES = 12;
/** The folder of the link files, from the root of the repository. */
export const LINK_DIR = 'derived/pictures';

/** One picture of Commons, as the linker sees it. */
export type Picture = {
  id: string;
  /** The file names on Commons under which this picture is known, without "File:". */
  titles: string[];
  categories: string[];
  flags: string[];
  /** Width times height of the original, for the order. */
  pixels: number;
  /** The description and the size of the original, to know two copies of one picture. */
  desc?: string;
  size?: string;
};

/** One record that may get pictures. */
export type Target = {
  id: string; cls: string; label: string; flags: string[];
  /** The file names of the image statement (P18), the best first. */
  p18: string[];
  /** The Commons category (P373). */
  commonscat?: string;
};

/** One line of a link file: the pictures of a record, the lead picture first, and the rule that gave each one. */
export type Link = { id: string; img: string[]; by: ('p18' | 'category')[] };

/**
 * A file name or a category of Commons in one form: no "File:" or "Category:" in front, spaces for underscores,
 * single spaces, NFC, and a capital first letter (Commons treats the first letter of a title without regard to
 * case; every other letter counts).
 */
export function commonsName(text: string): string {
  const s = text.normalize('NFC').replace(/^(?:File|Image|Category):/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A Commons category that says a file shows the back of a card or of a print: text, not a picture of the thing. */
const BACK = /^(?:reverses|versos?|backs? of [^,]+|reverses? of [^,]+)$/i;
/** The name of a file without the mark of a cropped copy: "A (cropped).jpg" is a part of "A.jpg". */
const uncropped = (title: string): string | undefined => {
  const m = /^(.*?) ?\((?:cropped|crop)(?: ?\d+)?\)(\.[A-Za-z0-9]+)$/.exec(title);
  return m ? m[1] + m[2] : undefined;
};

/**
 * Leaves out the second copy of one picture among the pictures of one record: a file with the same description
 * and the same size as an earlier one (two uploads of one scan), and a cropped copy of a file that is there.
 */
function withoutCopies<T extends { p: Picture }>(list: T[]): { kept: T[]; dropped: number } {
  const seen = new Set<string>();
  const titles = new Set(list.flatMap((x) => x.p.titles.map(commonsName)));
  const kept: T[] = [];
  for (const x of list) {
    const key = x.p.desc && x.p.desc.length >= 20 && x.p.size ? `${x.p.size}|${x.p.desc}` : undefined;
    const whole = x.p.titles.map(commonsName).map(uncropped).find((t) => t !== undefined && titles.has(t));
    if ((key && seen.has(key)) || whole !== undefined) continue;
    if (key) seen.add(key);
    kept.push(x);
  }
  return { kept, dropped: list.length - kept.length };
}

const neverShown = (t: { flags: string[] }) => t.flags.includes('no-depiction');
const isHidden = (p: Picture) => p.flags.includes('prophet-depiction');
const isRemains = (p: Picture) => p.flags.includes('human-remains');
/** The larger picture first; the id decides between equal sizes, so the order never depends on the input order. */
const bySize = (a: Picture, b: Picture) => b.pixels - a.pixels || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export type LinkResult = {
  links: Link[];
  stats: Record<string, number>;
  /** Records and pictures that a rule kept apart, for a person to review. */
  left: { id: string; why: string }[];
};

/**
 * Links pictures to records.
 *
 * The two rules. `p18`: the file name of the picture is the record's image statement. `category`: a category of
 * the picture is the record's Commons category. A person gets a picture only by the first rule: the Commons
 * category of a person holds what the person made, owned or built as often as it holds a portrait.
 *
 * The order of the pictures of one record: the pictures of the image statement first, then the others, the
 * largest first. At most MAX_PICTURES. A second copy of a picture of the same record is left out.
 *
 * What is never linked:
 * - a picture flagged `prophet-depiction` (it has no file);
 * - a picture that Commons files as the back of a card or a print;
 * - any picture to a person flagged `no-depiction`;
 * - a picture that is the image statement of such a person, or stands in the Commons category of such a person,
 *   to any record at all: it may show the person, and no tool can tell;
 * - any picture to an event or a work whose own name is a scene of a prophet ("The Finding of Moses").
 * A picture flagged `human-remains` is never the lead picture: it comes after every other picture, and a record
 * that would have only such pictures gets none. The page shows it behind the notice, like every such picture.
 */
export function linkPictures(pictures: Picture[], targets: Target[]): LinkResult {
  const stats: Record<string, number> = {};
  const bump = (k: string, n = 1) => { stats[k] = (stats[k] ?? 0) + n; };
  const left: { id: string; why: string }[] = [];

  // The pictures that may show a person who is never shown.
  const neverTitles = new Set<string>();
  const neverCats = new Set<string>();
  for (const t of targets) {
    if (!neverShown(t)) continue;
    for (const f of t.p18) neverTitles.add(commonsName(f));
    if (t.commonscat) neverCats.add(commonsName(t.commonscat));
  }

  const byTitle = new Map<string, Picture>();
  const byCat = new Map<string, Picture[]>();
  for (const p of [...pictures].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (isHidden(p)) { bump('picture flagged prophet-depiction: never linked'); continue; }
    const titles = p.titles.map(commonsName);
    const cats = p.categories.map(commonsName);
    if (cats.some((c) => BACK.test(c))) { bump('picture of the back of a card or a print: never linked'); continue; }
    const never = titles.find((x) => neverTitles.has(x)) ?? cats.find((x) => neverCats.has(x));
    if (never !== undefined) {
      bump('picture of the image statement or the category of a person who is never shown: linked to no record');
      left.push({ id: p.id, why: `"${never}" is the image statement or the category of a person who is never shown` });
      continue;
    }
    for (const x of titles) if (!byTitle.has(x)) byTitle.set(x, p);
    for (const c of new Set(cats)) byCat.set(c, [...(byCat.get(c) ?? []), p]);
  }

  const links: Link[] = [];
  for (const t of [...targets].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!LINK_CLASSES.includes(t.cls)) continue;
    const first: Picture[] = [];
    for (const f of t.p18) {
      const p = byTitle.get(commonsName(f));
      if (p && !first.includes(p)) first.push(p);
    }
    const others = t.cls !== 'person' && t.commonscat
      ? (byCat.get(commonsName(t.commonscat)) ?? []).filter((p) => !first.includes(p)).sort(bySize) : [];
    if (!first.length && !others.length) continue;
    if (neverShown(t)) {
      bump('person who is never shown: no picture');
      left.push({ id: t.id, why: 'a person who is never shown; a picture matched and was not linked' });
      continue;
    }
    if (t.cls === 'event' || t.cls === 'work') {
      const words = prophetWords({ title: t.label });
      if (words) {
        bump('event or work whose name is a scene of a prophet: no picture');
        left.push({ id: t.id, why: `the name is a scene of a prophet ("${words}")` });
        continue;
      }
    }
    // Human remains come last and never lead.
    const { kept: all, dropped } = withoutCopies([...first.map((p) => ({ p, by: 'p18' as const })), ...others.map((p) => ({ p, by: 'category' as const }))]);
    if (dropped) bump('second copy of a picture of the same record, not linked', dropped);
    const shown = [...all.filter((x) => !isRemains(x.p)), ...all.filter((x) => isRemains(x.p))];
    if (isRemains(shown[0].p)) {
      bump('record with pictures of human remains only: no picture');
      left.push({ id: t.id, why: 'every picture that matched shows human remains; such a picture never leads' });
      continue;
    }
    const kept = shown.slice(0, MAX_PICTURES);
    if (shown.length > kept.length) bump('pictures beyond the twelve of a record, not linked', shown.length - kept.length);
    links.push({ id: t.id, img: kept.map((x) => x.p.id), by: kept.map((x) => x.by) });
    bump(`record with pictures: ${t.cls}`);
    bump('record with pictures');
    for (const x of kept) bump(`link by ${x.by}`);
    bump(kept[0].by === 'p18' ? 'lead picture from the image statement' : 'lead picture from the category');
  }
  return { links, stats, left };
}

/** The line of a link file. */
export function linkLine(l: Link): string {
  return JSON.stringify({ id: l.id, img: l.img, by: l.by });
}

/** The class of a record id. */
export const classOf = (id: string): string => id.slice(0, id.indexOf('/'));

export type LinkLine = Link & { file: string; line: number };

/** Reads every link file of a folder (the repository's own by default), in the order of the files and lines. */
export function readLinks(dir = join(ROOT, LINK_DIR), name = LINK_DIR): LinkLine[] {
  const out: LinkLine[] = [];
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl')).sort()) {
    readFileSync(join(dir, f), 'utf8').split('\n').forEach((text, i) => {
      if (!text.trim()) return;
      const l = JSON.parse(text) as Link;
      out.push({ id: l.id, img: l.img ?? [], by: l.by ?? [], file: `${name}/${f}`, line: i + 1 });
    });
  }
  return out;
}

/**
 * The problems of the link files themselves. Pure. `flagsOf` gives the flags of a record of a link class, or
 * undefined when no such record exists; `picture` gives the flags of a media record, or undefined.
 */
export function linkProblems(
  links: LinkLine[], flagsOf: (id: string) => string[] | undefined, picture: (id: string) => string[] | undefined,
): { file: string; line: number; message: string }[] {
  const out: { file: string; line: number; message: string }[] = [];
  const seen = new Set<string>();
  let prev = '';
  let prevFile = '';
  for (const l of links) {
    const bad = (message: string) => out.push({ file: l.file, line: l.line, message: `${l.id}: ${message}` });
    const cls = classOf(l.id);
    if (!LINK_CLASSES.includes(cls)) bad(`the class ${cls} gets no pictures from the linker`);
    if (l.file !== `${LINK_DIR}/${cls}.jsonl` && l.file.startsWith(`${LINK_DIR}/`)) bad(`stands in ${l.file}, not in the file of its class`);
    if (seen.has(l.id)) bad('has two lines');
    seen.add(l.id);
    if (l.file === prevFile && l.id <= prev) bad('the file is not sorted by id');
    prev = l.id; prevFile = l.file;
    const flags = flagsOf(l.id);
    if (!flags) bad('is not a record');
    else if (flags.includes('no-depiction')) bad('is a person who is never shown and has a picture link');
    if (!l.img.length) bad('has a line and no picture');
    if (l.img.length > MAX_PICTURES) bad(`has ${l.img.length} pictures; the limit is ${MAX_PICTURES}`);
    if (new Set(l.img).size !== l.img.length) bad('names a picture twice');
    if (l.by.length !== l.img.length || l.by.some((b) => b !== 'p18' && b !== 'category')) bad('the rules in "by" do not fit the pictures');
    l.img.forEach((m, i) => {
      const pf = picture(m);
      if (!pf) bad(`${m} is not a media record`);
      else if (pf.includes('prophet-depiction')) bad(`${m} is flagged prophet-depiction`);
      else if (i === 0 && pf.includes('human-remains')) bad(`the lead picture ${m} shows human remains`);
    });
  }
  return out;
}
