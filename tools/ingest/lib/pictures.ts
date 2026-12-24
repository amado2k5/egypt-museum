// The picture links: which open picture of Wikimedia Commons belongs to which place, monument, person, state,
// event or work. The functions are pure; `tools/ingest/pictures.ts` reads the records and writes the link files,
// and the store, the checks and the tests read them back through `readLinks`.
//
// A link is derived data. It is made from statements that the museum already holds: the picture's own categories on
// Commons, the record's image statement (P18) and Commons category (P373) on Wikidata, and, for a record that these leave
// without a picture, what a plate of the Description de l'Égypte says that it depicts. So the links live in
// `derived/pictures/<class>.jsonl`, not in the shards of `data/`: a shard belongs to the one tool that writes it, and
// the records of islam.museum are read-only copies.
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
};

/** One line of a link file: the pictures of a record, the lead picture first, and the rule that gave each one. */
export type Link = { id: string; img: string[]; by: ('p18' | 'category' | 'plate')[] };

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

/** Reads the chosen lead pictures; a list with a problem stops the caller. */
export function readLeads(file = join(ROOT, REFUSED_FILE)): Lead[] {
  if (!existsSync(file)) return [];
  const v = JSON.parse(readFileSync(file, 'utf8')) as { lead: Lead[] };
  const problems = leadProblems(v);
  if (problems.length) throw new Error(`${REFUSED_FILE}:\n  ${problems.join('\n  ')}`);
  return v.lead;
}

/** Reads the list of refused links; a list with a problem stops the caller. */
export function readRefused(file = join(ROOT, REFUSED_FILE)): Refused[] {
  if (!existsSync(file)) return [];
  const v = JSON.parse(readFileSync(file, 'utf8')) as { not: Refused[] };
  const problems = refusedProblems(v);
  if (problems.length) throw new Error(`${REFUSED_FILE}:\n  ${problems.join('\n  ')}`);
  return v.not;
}

/**
 * The entries of the two lists (chosen lead pictures, refused links) whose record is not there. When two records are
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
/** A Commons category that says a file is a map or a plan. */
const MAP = /\b(?:maps?|plans?)\b/i;
/** So many pictures of one series come before the pictures of other makers; the rest of the series comes after. */
export const SERIES_FIRST = 3;
/** The title without its numbers, its brackets and its ending: the pictures of one series have the same. */
const series = (title: string): string => commonsName(title).replace(/\.[A-Za-z0-9]+$/, '').replace(/[\d()\[\].,_-]+/g, ' ').replace(/\s+/g, ' ').trim();
/** The name of a file without the mark of a cropped copy: "A (cropped).jpg" is a part of "A.jpg". */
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
    if (p.categories.some((c) => MAP.test(c))) return 2;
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
 * The order of the pictures of one record: the picture that a person chose, then the pictures of the image
 * statement, then the others, the largest first, with the rest of a long series and then maps and plans behind
 * (`inOrder`). At most MAX_PICTURES. A second copy of a picture of the same record is left out.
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
export function linkPictures(pictures: Picture[], targets: Target[], refused: Refused[] = [], leads: Lead[] = [], plates: Plate[] = []): LinkResult {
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

  const not = new Set(refused.filter((r) => r.img).map((r) => `${r.id} ${r.img}`));
  const notCat = new Map(refused.filter((r) => r.cat).map((r) => [`${r.id} ${commonsName(r.cat!)}`, new Set(r.but ?? [])]));
  const chosen = new Map(leads.map((l) => [l.id, l.img]));
  const links: Link[] = [];
  for (const t of [...targets].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!LINK_CLASSES.includes(t.cls)) continue;
    // A link that a person looked at and refused is not made again.
    const allowed = (p: Picture): boolean => {
      if (!not.has(`${t.id} ${p.id}`)) return true;
      bump('link refused after a look');
      return false;
    };
    const first: Picture[] = [];
    for (const f of t.p18) {
      const p = byTitle.get(commonsName(f));
      if (p && !first.includes(p) && allowed(p)) first.push(p);
    }
    const wide = t.cls !== 'person' && t.commonscat !== undefined && WIDE.test(commonsName(t.commonscat));
    if (wide && byCat.has(commonsName(t.commonscat!))) bump('record whose Commons category names a class of things: no link by category');
    const but = t.commonscat === undefined ? undefined : notCat.get(`${t.id} ${commonsName(t.commonscat)}`);
    if (but) bump('record whose Commons category was refused after a look: at most the pictures named there');
    const others = t.cls !== 'person' && t.commonscat && !wide
      ? inOrder((byCat.get(commonsName(t.commonscat)) ?? []).filter((p) => !first.includes(p) && (!but || but.has(p.id)) && allowed(p))) : [];
    if (!first.length && !others.length) {
      if (t.cls === 'person' || t.own || neverShown(t) || ((t.cls === 'event' || t.cls === 'work') && prophetWords({ title: t.label }))) continue;
      const cat = t.commonscat && !wide && !but ? commonsName(t.commonscat) : undefined;
      const fit = plates.filter((p) => !p.flags.length && !not.has(`${t.id} ${p.id}`));
      const shown = fit.filter((p) => p.shows.includes(t.id));
      const own = shown.length ? shown : fit.filter((p) => cat !== undefined && p.categories.some((c) => commonsName(c) === cat));
      if (!own.length) continue;
      const plate = own.find((p) => p.id === chosen.get(t.id))
        ?? [...own].sort((a, b) => plateRank(a) - plateRank(b) || b.pixels - a.pixels || (a.id < b.id ? -1 : 1))[0];
      if (plate.id === chosen.get(t.id)) { chosen.delete(t.id); bump('lead picture chosen by a person'); }
      links.push({ id: t.id, img: [plate.id], by: ['plate'] });
      bump(`record with pictures: ${t.cls}`);
      bump('record with pictures');
      bump(shown.length ? 'link by plate, which says that it depicts the record' : 'link by plate, from the category');
      bump("lead picture from the Description de l'Égypte");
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
    const rows: { p: Picture; by: 'p18' | 'category' }[] = [...first.map((p) => ({ p, by: 'p18' as const })), ...others.map((p) => ({ p, by: 'category' as const }))];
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
    const kept = shown.slice(0, MAX_PICTURES);
    if (shown.length > kept.length) bump('pictures beyond the twelve of a record, not linked', shown.length - kept.length);
    links.push({ id: t.id, img: kept.map((x) => x.p.id), by: kept.map((x) => x.by) });
    bump(`record with pictures: ${t.cls}`);
    bump('record with pictures');
    for (const x of kept) bump(`link by ${x.by}`);
    bump(kept[0].by === 'p18' ? 'lead picture from the image statement' : 'lead picture from the category');
  }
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
  refused: Refused[] = [],
): { file: string; line: number; message: string }[] {
  const out: { file: string; line: number; message: string }[] = [];
  const not = new Set(refused.filter((r) => r.img).map((r) => `${r.id} ${r.img}`));
  const notCat = new Map(refused.filter((r) => r.cat).map((r) => [r.id, { cat: r.cat!, but: r.but ?? [] }]));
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
    if (l.by.length !== l.img.length || l.by.some((b) => b !== 'p18' && b !== 'category' && b !== 'plate')) bad('the rules in "by" do not fit the pictures');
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
