// The picture links: which open picture of Wikimedia Commons belongs to which place, monument, person, state,
// event or work. The functions are pure; `tools/ingest/pictures.ts` reads the records and writes the link files,
// and the store, the checks and the tests read them back through `readLinks`.
//
// A link is derived data. It is made from statements that the museum already holds: the picture's own categories on
// Commons, the record's image statement (P18) and Commons category (P373) on Wikidata, and, for a record that these leave
// without a picture, what a plate of the Description de l'Égypte says that it depicts. A person can also give a
// record a picture by hand (`add` in schema/picture-links.json). So the links live in
// `derived/pictures/<class>.jsonl`, not in the shards of `data/`: a shard belongs to the one tool that writes it, and
// the records of islam.museum are read-only copies.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prophetWords } from './flags.ts';
import { ROOT } from './paths.ts';

/** The classes whose records get pictures from the linker. */
export const LINK_CLASSES = ['deity', 'event', 'group', 'holder', 'monument', 'object', 'person', 'place', 'state', 'topic', 'work'];
/**
 * The classes that get a picture only by hand (`add`): an object, when its museum gave none (the Narmer Palette, the bust of
 * Nefertiti); and a god, a subject and a group, for which a category of Commons holds anything at all. They show a thing of the museum
 * that a person chose: Osiris a statue of the god, the page on faience the blue hippopotamus.
 */
export const HAND_ONLY: readonly string[] = ['deity', 'group', 'object', 'topic'];
/**
 * The classes that get no picture from a category and no plate: the category of a person holds everything about the person, and
 * the category of a museum holds everything that stands in it. A picture "of" them is the one that Wikidata names, or one given by hand.
 */
export const BY_NAME_ONLY: readonly string[] = ['person', 'holder'];
/** The picture of a thing may lead the page of the thing and one other page, for example the page of the king that it shows. */
export const THING = 'object';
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
  /** The size of the original ("2500x2000") and a fingerprint of the picture, to know two uploads of one picture. */
  size?: string;
  /**
   * 64 bits as 16 hex digits: on a grey copy of 9 by 8 pixels, whether each pixel is brighter than the next one
   * in its row. Two uploads of one scan differ in no bit or in very few; two photographs of one street differ
   * in many, even when their captions and sizes are the same.
   */
  print?: string;
};

/**
 * One plate of the Description de l'Égypte (`media/description-…`, 17-plates.md). `shows` are the records that the
 * plate's own record says it depicts, and the work that it is a plate of; the categories are those that Commons gives to any file of the plate.
 */
export type Plate = Pick<Picture, 'id' | 'categories' | 'flags' | 'pixels'> & { shows: string[]; title: string };

/** One record that may get pictures. */
export type Target = {
  id: string; cls: string; label: string; flags: string[];
  /** The file names of the image statement (P18), the best first. */
  p18: string[];
  /** The Commons category (P373). */
  commonscat?: string;
  /** True for a record that has a picture of its own in its shard. */
  own?: boolean;
  /** The rank of the record, 1 the most important. */
  imp?: number;
};

/** One line of a link file: the pictures of a record, the lead picture first, and the rule that gave each one. */
export type Link = { id: string; img: string[]; by: Rule[] };
/** The rule that gave a picture. `hand`: a person gave it after a look. */
export type Rule = 'hand' | 'p18' | 'category' | 'plate';
const RULES: string[] = ['hand', 'p18', 'category', 'plate'] satisfies Rule[];

/**
 * One link that a person looked at and refused: the picture (`img`) is in the record's category on Commons and does
 * not show the record (schema/picture-links.json). With `cat` in place of `img` the whole category is refused for
 * this record: it is the category of another thing, or Commons uses its name too loosely; `but` names the pictures of the
 * category that do show the record. The pictures themselves stay in the museum.
 */
export type Refused = { id: string; img?: string; cat?: string; but?: string[]; why: string };
/**
 * The picture that leads the page of a record, chosen by a person among the pictures that the rules give the record.
 * Without an entry the picture of the image statement leads, then the largest one of the category.
 */
export type Lead = { id: string; img: string; why: string };
/**
 * A picture that a person gave to a record after a look: any picture of the museum, also one that no rule would give
 * (a coin that bears the name of a sultan, a statue in another museum). `why` says what ties the two together.
 */
export type Added = { id: string; img: string; why: string };
/** A record of the first rank for which no free picture was found, and why. */
export type Without = { id: string; why: string };
/** The file of the refused links, from the root of the repository. */
export const REFUSED_FILE = 'schema/picture-links.json';

/** The problems of the list of refused links itself. */
export function refusedProblems(v: unknown): string[] {
  const list = (v as { not?: unknown } | null)?.not;
  if (!Array.isArray(list)) return ['"not" is not a list'];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of list as Partial<Refused>[]) {
    const cls = typeof e?.id === 'string' ? e.id.slice(0, e.id.indexOf('/')) : '';
    if (!LINK_CLASSES.includes(cls)) { out.push(`"${String(e?.id)}" is not a record that gets pictures from the linker`); continue; }
    if (e.img !== undefined && e.cat !== undefined) { out.push(`${e.id}: an entry names a picture or a category, not both`); continue; }
    const what = e.cat ?? e.img;
    if (e.cat !== undefined ? typeof e.cat !== 'string' || !e.cat.trim() : typeof e.img !== 'string' || !e.img.startsWith('media/')) out.push(`${e.id}: "${String(what)}" is not a ${e.cat !== undefined ? 'category' : 'media record'}`);
    if (e.but !== undefined && (e.cat === undefined || !Array.isArray(e.but) || !e.but.length || e.but.some((m) => typeof m !== 'string' || !m.startsWith('media/')))) out.push(`${e.id}: "but" is not a list of media records of a category`);
    if (typeof e.why !== 'string' || !e.why.trim()) out.push(`${e.id}: the entry for ${String(what)} does not say why`);
    const key = `${e.id} ${what}`;
    if (seen.has(key)) out.push(`${e.id}: ${String(what)} is refused twice`);
    seen.add(key);
  }
  return out;
}

/** The problems of the list of chosen lead pictures itself. */
export function leadProblems(v: unknown): string[] {
  const list = (v as { lead?: unknown } | null)?.lead;
  if (!Array.isArray(list)) return ['"lead" is not a list'];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of list as Partial<Lead>[]) {
    if (!LINK_CLASSES.includes(classOf(String(e?.id)))) { out.push(`"${String(e?.id)}" is not a record that gets pictures from the linker`); continue; }
    if (typeof e.img !== 'string' || !e.img.startsWith('media/')) out.push(`${e.id}: "${String(e.img)}" is not a media record`);
    if (typeof e.why !== 'string' || !e.why.trim()) out.push(`${e.id}: the lead picture ${String(e.img)} has no reason`);
    if (seen.has(e.id!)) out.push(`${e.id}: has two lead pictures`);
    seen.add(e.id!);
  }
  return out;
}

/** The problems of the list of pictures given by hand itself. */
export function addedProblems(v: unknown): string[] {
  const list = (v as { add?: unknown } | null)?.add;
  if (!Array.isArray(list)) return ['"add" is not a list'];
  const not = new Set(((v as { not?: Partial<Refused>[] }).not ?? []).filter((r) => r.img).map((r) => `${r.id} ${r.img}`));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of list as Partial<Added>[]) {
    if (!LINK_CLASSES.includes(classOf(String(e?.id)))) { out.push(`"${String(e?.id)}" is not a record that gets pictures from the linker`); continue; }
    if (typeof e.img !== 'string' || !e.img.startsWith('media/')) out.push(`${e.id}: "${String(e.img)}" is not a media record`);
    if (typeof e.why !== 'string' || !e.why.trim()) out.push(`${e.id}: the picture ${String(e.img)} has no reason`);
    const key = `${e.id} ${e.img}`;
    if (seen.has(key)) out.push(`${e.id}: ${String(e.img)} is given twice`);
    if (not.has(key)) out.push(`${e.id}: ${String(e.img)} is given and refused`);
    seen.add(key);
  }
  return out;
}

/** The problems of the list of records without a free picture itself. */
export function withoutProblems(v: unknown): string[] {
  const list = (v as { none?: unknown } | null)?.none;
  if (!Array.isArray(list)) return ['"none" is not a list'];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of list as Partial<Without>[]) {
    if (!LINK_CLASSES.includes(classOf(String(e?.id)))) { out.push(`"${String(e?.id)}" is not a record that gets pictures from the linker`); continue; }
    if (typeof e.why !== 'string' || !e.why.trim()) out.push(`${e.id}: the entry does not say why there is no picture`);
    if (seen.has(e.id!)) out.push(`${e.id}: stands twice under "none"`);
    seen.add(e.id!);
  }
  return out;
}

/** One list of schema/picture-links.json; a list with a problem stops the caller. */
function readList<T>(key: string, problemsOf: (v: unknown) => string[], file: string): T[] {
  if (!existsSync(file)) return [];
  const v = JSON.parse(readFileSync(file, 'utf8')) as Record<string, T[]>;
  const problems = problemsOf(v);
  if (problems.length) throw new Error(`${REFUSED_FILE}:\n  ${problems.join('\n  ')}`);
  return v[key];
}

/** Reads the pictures given by hand. */
export const readAdded = (file = join(ROOT, REFUSED_FILE)): Added[] => readList('add', addedProblems, file);
/** Reads the records of the first rank for which there is no free picture. */
export const readWithout = (file = join(ROOT, REFUSED_FILE)): Without[] => readList('none', withoutProblems, file);

/**
 * Every record of the first rank (schema/first-rank.json) has a picture, or an entry under "none" that says why it has
 * none, or is a person who is never shown, or waits: its picture is chosen but not fetched yet (schema/pictures-waiting.json).
 * An entry under "none" goes when its record gets a picture.
 */
export function firstRankProblems(first: Iterable<string>, hasPicture: (id: string) => boolean, neverShownId: (id: string) => boolean, none: Without[], waiting: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = [];
  const named = new Set(none.map((e) => e.id));
  for (const id of first) {
    if (hasPicture(id)) { if (named.has(id)) out.push(`${id} has a picture and an entry under "none"`); continue; }
    if (!named.has(id) && !neverShownId(id) && !waiting.has(id)) out.push(`${id} is of the first rank and has no picture; give it one under "add", say under "none" why there is no free picture, or put the chosen file into ${WAITING_FILE}`);
  }
  return out;
}

/**
 * The pictures that a later harvest fetches: `chosen` were looked at and chosen, `look` are files that nobody has looked at
 * yet. The file is empty when nothing waits. `node tools/ingest/pictures-waiting.ts` moves an entry when its file is there.
 */
export type Waiting = { id: string; img: string; title: string; why: string; lang?: string; caption?: string; us?: string };
export type WaitingFile = { about: string; stopped: string; chosen: Waiting[]; look: { id: string; titles: string[] }[] };
export const WAITING_FILE = join('schema', 'pictures-waiting.json');
export function waitingProblems(v: unknown): string[] {
  const out: string[] = [];
  const { chosen, look } = (v ?? {}) as Partial<WaitingFile>;
  if (!Array.isArray(chosen) || !Array.isArray(look)) return ['"chosen" and "look" must be lists'];
  const seen = new Set<string>();
  for (const e of chosen) {
    if (!LINK_CLASSES.includes(classOf(String(e?.id)))) { out.push(`"${String(e?.id)}" is not a record that gets pictures from the linker`); continue; }
    if (!/^media\/commons-\d+$/.test(e.img ?? '')) out.push(`${e.id}: "${String(e.img)}" is not the id of a Commons picture`);
    if (!e.title?.startsWith('File:')) out.push(`${e.id}: "title" must be the title of a file on Commons`);
    if (!e.why?.trim()) out.push(`${e.id}: the picture has no reason`);
    if (!e.lang !== !e.caption) out.push(`${e.id}: a caption needs the language of the title that it replaces`);
    if (seen.has(e.img)) out.push(`${e.img} waits twice`);
    seen.add(e.img);
  }
  for (const e of look) if (!LINK_CLASSES.includes(classOf(String(e?.id))) || !e.titles?.length || e.titles.some((t) => !t.startsWith('File:'))) out.push(`"${String(e?.id)}": an entry under "look" names a record and the titles of files`);
  return out;
}
export function readWaiting(file = join(ROOT, WAITING_FILE)): WaitingFile {
  const v = JSON.parse(readFileSync(file, 'utf8')) as WaitingFile;
  const problems = waitingProblems(v);
  if (problems.length) throw new Error(`${WAITING_FILE}:\n  ${problems.join('\n  ')}`);
  return v;
}

/** Reads the chosen lead pictures. */
export const readLeads = (file = join(ROOT, REFUSED_FILE)): Lead[] => readList('lead', leadProblems, file);
/** Reads the refused links. */
export const readRefused = (file = join(ROOT, REFUSED_FILE)): Refused[] => readList('not', refusedProblems, file);

/**
 * The entries of the four lists (given pictures, chosen lead pictures, refused links, records without a picture) whose record is not there. When two records are
 * joined, the entry of the one that went refuses nothing any more, and the refused picture comes back on the page of the other.
 */
export function staleEntries(entries: { id: string }[], isRecord: (id: string) => boolean): { file: string; message: string }[] {
  return [...new Set(entries.map((e) => e.id))].filter((id) => !isRecord(id))
    .map((id) => ({ file: REFUSED_FILE, message: `${id} is no record; give its entries the id of the record that took its place (node tools/ingest/content-ids.ts), or remove them` }));
}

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
/**
 * A Commons category that names a class of things in a country or a town ("Mosques in Egypt"), not one thing.
 * Wikidata gives such a category to some single mosques; it links any mosque to the record.
 */
const WIDE = /^[A-Z][a-z]+s in [A-Z]/;
/** A title or a Commons category that says a file is a map or a plan. */
const MAP = /\b(?:maps?|plans?|karte|lageplan|mapa)\b/i;
const isMap = (p: Picture): boolean => [...p.titles.map((x) => commonsName(x).replace(/\.[A-Za-z0-9]+$/, '')), ...p.categories].some((x) => MAP.test(x));
/** So many pictures of one series come before the pictures of other makers; the rest of the series comes after. */
export const SERIES_FIRST = 3;
/** The title without its numbers, its brackets and its ending: the pictures of one series have the same. */
const series = (title: string): string => commonsName(title).replace(/\.[A-Za-z0-9]+$/, '').replace(/[\d()\[\].,_-]+/g, ' ').replace(/\s+/g, ' ').trim();
/**
 * Two fingerprints that differ in at most this many of their 64 bits are one picture. Measured on the 948 pictures
 * of 24 December 2026: two uploads of one plate differ in 0 to 7 bits (a faint line drawing gives the most), two
 * different pictures of one size in 16 or more.
 */
export const SAME_PRINT = 10;

/** In how many bits two fingerprints differ. */
export function printDistance(a: string, b: string): number {
  let n = 0;
  for (let i = 0; i < 16; i += 4) {
    let x = parseInt(a.slice(i, i + 4), 16) ^ parseInt(b.slice(i, i + 4), 16);
    while (x) { n += x & 1; x >>= 1; }
  }
  return n;
}

/** The fingerprint of a picture from its grey copy of 9 by 8 pixels (72 bytes, row by row). */
export function printOf(grey: Uint8Array): string {
  let out = '';
  for (let y = 0; y < 8; y++) {
    let byte = 0;
    for (let x = 0; x < 8; x++) byte = (byte << 1) | (grey[y * 9 + x] > grey[y * 9 + x + 1] ? 1 : 0);
    out += byte.toString(16).padStart(2, '0');
  }
  return out;
}

/** The name of a file without the mark of a cropped copy: "A (cropped).jpg" is a part of "A.jpg". */
const uncropped = (title: string): string | undefined => {
  const m = /^(.*?) ?\((?:cropped|crop)(?: ?\d+)?\)(\.[A-Za-z0-9]+)$/.exec(title);
  return m ? m[1] + m[2] : undefined;
};

/**
 * Leaves out the second copy of one picture among the pictures of one record: a file with the same size and the
 * same fingerprint as an earlier one (two uploads of one scan), and a cropped copy of a file that is there.
 */
function withoutCopies<T extends { p: Picture }>(list: T[]): { kept: T[]; dropped: number } {
  const titles = new Set(list.flatMap((x) => x.p.titles.map(commonsName)));
  const kept: T[] = [];
  for (const x of list) {
    const same = kept.some((k) => k.p.size !== undefined && k.p.size === x.p.size && k.p.print !== undefined && x.p.print !== undefined
      && printDistance(k.p.print, x.p.print) <= SAME_PRINT);
    const whole = x.p.titles.map(commonsName).map(uncropped).find((t) => t !== undefined && titles.has(t));
    if (same || whole !== undefined) continue;
    kept.push(x);
  }
  return { kept, dropped: list.length - kept.length };
}

const neverShown = (t: { flags: string[] }) => t.flags.includes('no-depiction');
const isHidden = (p: Picture) => p.flags.includes('prophet-depiction');
const isRemains = (p: Picture) => p.flags.includes('human-remains');
/** The larger picture first; the id decides between equal sizes, so the order never depends on the input order. */
const bySize = (a: Picture, b: Picture) => b.pixels - a.pixels || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The pictures of a category in the order of a page: the largest first; then what is over after the first three
 * of one series (twelve photographs of one prayer say less than the building); then maps and plans.
 */
function inOrder(list: Picture[]): Picture[] {
  const seen = new Map<string, number>();
  const place = (p: Picture): number => {
    if (isMap(p)) return 2;
    const key = p.titles.length ? series(p.titles[0]) : '';
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return key && n > SERIES_FIRST ? 1 : 0;
  };
  const rows = [...list].sort(bySize).map((p) => ({ p, at: place(p) }));
  return [0, 1, 2].flatMap((at) => rows.filter((r) => r.at === at).map((r) => r.p));
}

/** A plate that is one view comes first, then a plate with several drawings and a view among them, then details; a plan or a map comes last. */
const VIEW = /(?<!\p{L})vues?(?!\p{L})/iu;
const PLAN = /(?<!\p{L})(?:plans?|cartes?|coupes?|map)(?!\p{L})/iu;
const plateRank = (p: Plate): number => VIEW.test(p.title) ? (/\d\. /.test(p.title) ? 1 : 0) : PLAN.test(p.title) ? 3 : 2;

export type LinkResult = {
  links: Link[];
  stats: Record<string, number>;
  /** Records and pictures that a rule kept apart, for a person to review. */
  left: { id: string; why: string }[];
};

type Row = { p: Picture; by: Rule };
/** A record with every picture that the rules give it, the best first. `most`: how many of them the page takes. */
type Found = { t: Target; rows: Row[]; byHand: boolean; most: number; says?: boolean };

/**
 * One picture leads one page only. A lead picture that a person gave or chose stays where it is. Then the records choose one after the
 * other, the most important first; each takes the first of its pictures that leads no other page. When all of them lead other pages, a
 * record that has one more picture moves on to its next one. So a page loses its lead picture only when no such step helps, and then
 * it is the less important page. Only views take part; a record that is still without one may lead with a map that is free. Human
 * remains never lead. The result stands in the order of the ids and does not depend on the order of the input.
 */
function oneLeadEach(all: Found[], bump: (k: string) => void, left: { id: string; why: string }[]): Found[] {
  const things = all.filter((f) => f.t.cls === THING);
  const found = all.filter((f) => f.t.cls !== THING);
  const order = (f: Found) => [f.byHand ? 0 : 1, f.t.imp ?? 3, f.rows.length, RULES.indexOf(f.rows[0].by)];
  const queue = found.map((f) => ({ f, o: order(f) })).sort((a, b) => {
    for (let i = 0; i < a.o.length; i++) if (a.o[i] !== b.o[i]) return a.o[i] - b.o[i];
    return a.f.t.id < b.f.t.id ? -1 : 1;
  }).map((x) => x.f);
  const holder = new Map<string, Found>();
  const lead = new Map<Found, Row>();
  const fixed = new Set<Found>();
  const take = (f: Found, row: Row) => {
    const before = lead.get(f);
    if (before && holder.get(before.p.id) === f) holder.delete(before.p.id);
    holder.set(row.p.id, f);
    lead.set(f, row);
  };
  const views = new Map(found.map((f) => [f, f.rows.filter((x) => !isRemains(x.p) && !isMap(x.p))]));
  /** Finds a view for the record. A record that leads with one of its views moves on to another, if it can. */
  const settle = (f: Found, asked: Set<string>): boolean => {
    const mine = views.get(f)!;
    const free = mine.find((x) => !holder.has(x.p.id));
    if (free) { take(f, free); return true; }
    for (const row of mine) {
      if (asked.has(row.p.id)) continue;
      asked.add(row.p.id);
      const other = holder.get(row.p.id)!;
      if (other !== f && !fixed.has(other) && settle(other, asked)) { take(f, row); return true; }
    }
    return false;
  };
  for (const f of queue) if (f.byHand && !isRemains(f.rows[0].p) && !holder.has(f.rows[0].p.id)) { take(f, f.rows[0]); fixed.add(f); }
  for (const f of queue) if (!lead.has(f)) settle(f, new Set());
  for (const f of queue) {
    const map = lead.has(f) ? undefined : f.rows.find((x) => !isRemains(x.p) && !holder.has(x.p.id));
    if (map) take(f, map);
  }
  const out: Found[] = [...things];
  for (const f of queue) {
    const row = lead.get(f);
    if (!row) {
      bump('record whose every picture leads the page of another record: no picture');
      left.push({ id: f.t.id, why: `the picture ${f.rows[0].p.id} already leads the page of ${holder.get(f.rows[0].p.id)?.t.id}, and there is no other` });
      continue;
    }
    if (row !== f.rows[0]) bump('record whose first picture leads the page of another record: its next picture leads');
    out.push({ ...f, rows: [row, ...f.rows.filter((x) => x !== row)] });
  }
  return out.sort((a, b) => (a.t.id < b.t.id ? -1 : 1));
}

/**
 * Links pictures to records.
 *
 * The two rules. `p18`: the file name of the picture is the record's image statement. `category`: a category of
 * the picture is the record's Commons category. A person gets a picture only by the first rule: the Commons
 * category of a person holds what the person made, owned or built as often as it holds a portrait.
 *
 * A category that names a class of things ("Mosques in Egypt") links nothing.
 *
 * The third rule, `plate`: a record that the two rules leave without a picture, and that has none of its own, gets
 * one plate of the Description de l'Égypte as its lead picture: a plate that says it depicts the record, else a plate in the
 * record's Commons category; a view first, a plan last. One is enough: the page shows the other plates of the
 * record in its section "Early pictures". A person never gets a plate.
 *
 * Before all rules comes `hand`: the pictures that a person gave to a record after a look (`added`), from any source.
 *
 * The order of the pictures of one record: the picture that a person chose to lead, then those given by hand, then the pictures of the image
 * statement, then the others, the largest first, with the rest of a long series and then maps and plans behind
 * (`inOrder`); a map or a plan that is the image statement stands behind the views too. At most MAX_PICTURES. A second
 * copy of a picture of the same record is left out.
 *
 * One picture leads one page only: thirteen tombs with one view of the whole valley tell the visitor nothing. A record whose lead picture is taken
 * leads with its next one, and a record that has no other picture gets none (`oneLeadEach`).
 *
 * What is never linked, by hand neither:
 * - a picture flagged `prophet-depiction` (it has no file);
 * - a picture that Commons files as the back of a card or a print;
 * - any picture to a person flagged `no-depiction`;
 * - a picture that is the image statement of such a person, or stands in the Commons category of such a person,
 *   to any record at all: it may show the person, and no tool can tell;
 * - any picture to an event or a work whose own name is a scene of a prophet ("The Finding of Moses").
 * A picture flagged `human-remains` is never the lead picture: it comes after every other picture, and a record
 * that would have only such pictures gets none. The page shows it behind the notice, like every such picture.
 */
export function linkPictures(pictures: Picture[], targets: Target[], refused: Refused[] = [], leads: Lead[] = [], plates: Plate[] = [], added: Added[] = [], media: Picture[] = []): LinkResult {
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

  const byId = new Map<string, Picture>();
  for (const p of [...media, ...plates.map((x) => ({ ...x, titles: [x.title] }))]) if (!isHidden(p)) byId.set(p.id, p);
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
    byId.set(p.id, p);
    for (const x of titles) if (!byTitle.has(x)) byTitle.set(x, p);
    for (const c of new Set(cats)) byCat.set(c, [...(byCat.get(c) ?? []), p]);
  }

  const not = new Set(refused.filter((r) => r.img).map((r) => `${r.id} ${r.img}`));
  const notCat = new Map(refused.filter((r) => r.cat).map((r) => [`${r.id} ${commonsName(r.cat!)}`, new Set(r.but ?? [])]));
  const chosen = new Map(leads.map((l) => [l.id, l.img]));
  const given = new Map<string, string[]>();
  for (const a of added) given.set(a.id, [...(given.get(a.id) ?? []), a.img]);
  const found: Found[] = [];
  for (const x of [...targets].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!LINK_CLASSES.includes(x.cls)) continue;
    // A record of a class that gets pictures only by hand counts with what a person gave it, and with nothing else.
    const handOnly = HAND_ONLY.includes(x.cls);
    if (handOnly && !given.has(x.id)) continue;
    const t: Target = handOnly ? { ...x, p18: [], commonscat: undefined } : x;
    // A link that a person looked at and refused is not made again.
    const allowed = (p: Picture): boolean => {
      if (!not.has(`${t.id} ${p.id}`)) return true;
      bump('link refused after a look');
      return false;
    };
    const hand: Picture[] = [];
    for (const m of given.get(t.id) ?? []) {
      const p = byId.get(m);
      if (p) hand.push(p); else left.push({ id: t.id, why: `the picture ${m}, given by hand, is no picture that may be shown` });
    }
    given.delete(t.id);
    const first: Picture[] = [];
    for (const f of t.p18) {
      const p = byTitle.get(commonsName(f));
      if (p && !first.includes(p) && !hand.includes(p) && allowed(p)) first.push(p);
    }
    const wide = !BY_NAME_ONLY.includes(t.cls) && t.commonscat !== undefined && WIDE.test(commonsName(t.commonscat));
    if (wide && byCat.has(commonsName(t.commonscat!))) bump('record whose Commons category names a class of things: no link by category');
    const but = t.commonscat === undefined ? undefined : notCat.get(`${t.id} ${commonsName(t.commonscat)}`);
    if (but) bump('record whose Commons category was refused after a look: at most the pictures named there');
    const others = !BY_NAME_ONLY.includes(t.cls) && t.commonscat && !wide
      ? inOrder((byCat.get(commonsName(t.commonscat)) ?? []).filter((p) => !first.includes(p) && !hand.includes(p) && (!but || but.has(p.id)) && allowed(p))) : [];
    if (!hand.length && !first.length && !others.length) {
      if (BY_NAME_ONLY.includes(t.cls) || t.own || neverShown(t) || ((t.cls === 'event' || t.cls === 'work') && prophetWords({ title: t.label }))) continue;
      const cat = t.commonscat && !wide && !but ? commonsName(t.commonscat) : undefined;
      const fit = plates.filter((p) => !p.flags.length && !not.has(`${t.id} ${p.id}`));
      const shown = fit.filter((p) => p.shows.includes(t.id));
      const own = shown.length ? shown : fit.filter((p) => cat !== undefined && p.categories.some((c) => commonsName(c) === cat));
      if (!own.length) continue;
      const best = [...own].sort((a, b) => plateRank(a) - plateRank(b) || b.pixels - a.pixels || (a.id < b.id ? -1 : 1));
      const pick = best.find((p) => p.id === chosen.get(t.id));
      if (pick) { best.unshift(...best.splice(best.indexOf(pick), 1)); chosen.delete(t.id); bump('lead picture chosen by a person'); }
      found.push({ t, rows: best.map((p) => ({ p: { ...p, titles: [] }, by: 'plate' })), byHand: Boolean(pick), most: 1, says: shown.length > 0 });
      continue;
    }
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
    const maps = t.cls === 'person' ? [] : first.filter(isMap);
    const rows: Row[] = [
      ...hand.map((p) => ({ p, by: 'hand' as const })),
      ...first.filter((p) => !maps.includes(p)).map((p) => ({ p, by: 'p18' as const })),
      ...others.filter((p) => !isMap(p)).map((p) => ({ p, by: 'category' as const })),
      ...maps.map((p) => ({ p, by: 'p18' as const })),
      ...others.filter(isMap).map((p) => ({ p, by: 'category' as const })),
    ];
    const lead = rows.findIndex((x) => x.p.id === chosen.get(t.id));
    if (lead >= 0) { rows.unshift(...rows.splice(lead, 1)); chosen.delete(t.id); bump('lead picture chosen by a person'); }
    const { kept: all, dropped } = withoutCopies(rows);
    if (dropped) bump('second copy of a picture of the same record, not linked', dropped);
    const shown = [...all.filter((x) => !isRemains(x.p)), ...all.filter((x) => isRemains(x.p))];
    if (isRemains(shown[0].p)) {
      bump('record with pictures of human remains only: no picture');
      left.push({ id: t.id, why: 'every picture that matched shows human remains; such a picture never leads' });
      continue;
    }
    found.push({ t, rows: shown, byHand: lead >= 0 || hand.length > 0, most: MAX_PICTURES });
  }

  const links: Link[] = [];
  for (const { t, rows, most, says } of oneLeadEach(found, bump, left)) {
    const kept = rows.slice(0, most);
    if (most > 1 && rows.length > kept.length) bump('pictures beyond the twelve of a record, not linked', rows.length - kept.length);
    links.push({ id: t.id, img: kept.map((x) => x.p.id), by: kept.map((x) => x.by) });
    bump(`record with pictures: ${t.cls}`);
    bump('record with pictures');
    for (const x of kept) bump(x.by === 'plate' ? (says ? 'link by plate, which says that it depicts the record' : 'link by plate, from the category') : `link by ${x.by}`);
    bump({ hand: 'lead picture given by a person', p18: 'lead picture from the image statement', category: 'lead picture from the category', plate: "lead picture from the Description de l'Égypte" }[kept[0].by]);
  }
  for (const [id, list] of given) left.push({ id, why: `is no record, and has pictures given by hand: ${list.join(', ')}` });
  for (const [id, img] of chosen) left.push({ id, why: `the chosen lead picture ${img} is not among the pictures that the rules give this record` });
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
  refused: Refused[] = [], added: Added[] = [],
): { file: string; line: number; message: string }[] {
  const out: { file: string; line: number; message: string }[] = [];
  const not = new Set(refused.filter((r) => r.img).map((r) => `${r.id} ${r.img}`));
  const notCat = new Map(refused.filter((r) => r.cat).map((r) => [r.id, { cat: r.cat!, but: r.but ?? [] }]));
  const hand = new Set(added.map((a) => `${a.id} ${a.img}`));
  const leads = new Map<string, string>();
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
    if (l.by.length !== l.img.length || l.by.some((b) => !RULES.includes(b))) bad('the rules in "by" do not fit the pictures');
    if (HAND_ONLY.includes(cls) && l.by.some((b) => b !== 'hand')) bad(`a record of the class ${cls} gets a picture from the linker only by hand`);
    if (cls !== THING && leads.has(l.img[0])) bad(`the lead picture ${l.img[0]} also leads the page of ${leads.get(l.img[0])}`);
    if (cls !== THING) leads.set(l.img[0], l.id);
    l.img.forEach((m, i) => { if (l.by[i] === 'hand' && !hand.has(`${l.id} ${m}`)) bad(`${m} is given by hand and does not stand under "add" (${REFUSED_FILE})`); });
    const away = notCat.get(l.id);
    if (away && l.img.some((m, i) => l.by[i] === 'category' && !away.but.includes(m))) bad(`the category "${away.cat}" was refused after a look (${REFUSED_FILE})`);
    l.img.forEach((m, i) => {
      const pf = picture(m);
      if (not.has(`${l.id} ${m}`)) bad(`the link to ${m} was refused after a look (${REFUSED_FILE})`);
      if (!pf) bad(`${m} is not a media record`);
      else if (pf.includes('prophet-depiction')) bad(`${m} is flagged prophet-depiction`);
      else if (i === 0 && pf.includes('human-remains')) bad(`the lead picture ${m} shows human remains`);
    });
  }
  return out;
}
