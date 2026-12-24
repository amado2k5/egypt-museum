// The plates of the Description de l'Égypte: from a harvested file of Wikimedia Commons to a media record.
// Pure functions: no file access. The hand-written tables that they use are in `schema/early-pictures/`:
//   description-plates.jsonl   one line per plate: chapter, part, volume, plate number, English title
//   description-names.json     the French names of 1809: which record each one is, and how it is known
//   chapters.json              the chapters of the gallery in the order along the Nile
import { fileTitle, plain, type Sidecar } from './commons-media.ts';
import { tidy } from './jsonl.ts';
import { normaliseLicence } from './licence.ts';
import type { Fact, Rec, Rel } from './types.ts';

export const SET = 'description-de-l-egypte';
export const WORK_ID = 'work/description-de-legypte';

/** One line of description-plates.jsonl. `id` is the number of the library, or "w" and the page number of Commons. */
export type PlateRow = {
  id: string; in: string; part: string; vol?: number; group?: string; pl?: string; en: string; fr?: string;
  things?: boolean; kind?: string; flags?: string[]; note?: string;
};
/** One entry of description-names.json. */
export type NameEntry = { fr: string[]; in?: string[]; not_in?: string[]; unless?: string[]; to: string[]; as?: string; why: string };
export type Chapter = { id: string; label: string; group: string; intro: string; links?: 'things' | 'people' };

// ---- the copies of a plate --------------------------------------------------------------------------------------

/** The number of the New York Public Library in the title of a file: "… (NYPL b14212718-1267909).tiff" gives "1267909". */
export function libraryNumber(title: string | undefined): string | undefined {
  return /\bNYPL[ _]b\d+-(\d{6,8})\b/.exec(title ?? '')?.[1];
}

/** A file that is a part of a plate and not the whole plate, by its name. */
export function isCropped(title: string | undefined): boolean {
  return /\(crop(?:ped)?\b|\bcropped\b/i.test(title ?? '');
}

export type Copy = { pageid: string; title: string; ow: number; oh: number };

/** The best copy of a plate: whole, and with the most pixels. Equal sizes go to the lower page number. */
export function chooseCopy(copies: Copy[]): Copy | undefined {
  return copies.filter((c) => !isCropped(c.title))
    .sort((a, b) => b.ow * b.oh - a.ow * a.oh || Number(a.pageid) - Number(b.pageid))[0];
}

// ---- the French title -------------------------------------------------------------------------------------------

// Slips of typing in the titles of the library, and English words between French ones. The names in square
// brackets are the library's own and stay.
const SLIPS: [RegExp, string][] = [
  [/&amp;/g, '&'], [/\bVUe\b/g, 'Vue'], [/\bGEbel\b/g, 'Gebel'], [/\bancienne mosquées\b/g, 'ancienne mosquée'],
  [/(\S) and (?=[a-zàâéèêîôûœ])/g, '$1 et '], [/\[Outline\]/g, '[au trait]'], [/\[outline\]/g, '[au trait]'],
  [/\[Restoration\]/g, '[restauration]'], [/\.{4,}/g, '…'],
];

/** The French title of a plate as the library gives it, on one line. A title page keeps only its French words. */
export function frenchTitle(description: string | undefined): string {
  let t = plain(description).replace(/^(?:Frontispiece|Title page)(?:, vol\. \w+)?\s*/i, '');
  for (const [from, to] of SLIPS) t = t.replace(from, to);
  return tidy(t);
}

// ---- the names in a title ---------------------------------------------------------------------------------------

const fold = (s: string): string => s.normalize('NFC').replace(/[’‘]/g, "'").replace(/œ/g, 'oe').replace(/\s+/g, ' ').toLowerCase();
const LETTER = /[\p{L}\p{N}]/u;

/** Every place in `text` where `name` stands as whole words. Both are folded already. */
function placesOf(text: string, name: string): number[] {
  const out: number[] = [];
  for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) {
    const before = at === 0 ? '' : text[at - 1];
    const after = text[at + name.length] ?? '';
    if (!(before && LETTER.test(before)) && !(after && LETTER.test(after))) out.push(at);
  }
  return out;
}

export type Found = { name: string; entry: NameEntry };

/** The names of the table that stand in a title. A name inside a longer name of the table does not count there. */
export function namesIn(title: string, chapter: string, table: NameEntry[]): Found[] {
  const text = fold(title);
  const hits: (Found & { from: number; to: number })[] = [];
  for (const entry of table) {
    if (entry.in && !entry.in.includes(chapter)) continue;
    if (entry.not_in?.includes(chapter)) continue;
    if (entry.unless?.some((u) => text.includes(fold(u)))) continue;
    for (const name of entry.fr) {
      const n = fold(name);
      for (const from of placesOf(text, n)) hits.push({ name, entry, from, to: from + n.length });
    }
  }
  const out: Found[] = [];
  for (const h of hits.sort((a, b) => a.from - b.from || b.to - a.to)) {
    if (hits.some((o) => o.from <= h.from && o.to >= h.to && o.to - o.from > h.to - h.from)) continue;
    if (!out.some((o) => o.name === h.name && o.entry === h.entry)) out.push({ name: h.name, entry: h.entry });
  }
  return out;
}

const PLACE = /^(?:place|monument)\//;

/**
 * The edges of a plate from the names in its title. A plate `depicts` what the title names. In a chapter of things
 * (stones, vases, copied inscriptions) and for a plate marked `things`, a place is where the things come from:
 * `related_to`. In a chapter of people and of animals only persons and objects are linked.
 */
export function linksOf(title: string, plate: Pick<PlateRow, 'in' | 'things'>, chapter: Pick<Chapter, 'links'>, table: NameEntry[]):
  { rel: Rel[]; open: string[] } {
  const rel = new Map<string, Rel>();
  const open: string[] = [];
  for (const { name, entry } of namesIn(title, plate.in, table)) {
    if (!entry.to.length) { open.push(name); continue; }
    for (const id of entry.to) {
      if (chapter.links === 'people' && PLACE.test(id)) continue;
      const things = (chapter.links === 'things' || plate.things) && PLACE.test(id);
      const p = entry.as ?? (things ? 'related_to' : 'depicts');
      // "Shows" says more than "related to": it wins when a title gives both for one record.
      if (rel.get(id)?.[0] !== 'depicts') rel.set(id, [p, id, { s: 0 }]);
    }
  }
  return { rel: [...rel.values()], open };
}

// ---- the record -------------------------------------------------------------------------------------------------

const PART_LABEL: Record<string, string> = {
  antiquities: 'Antiquities', 'modern-state': 'Modern State', 'natural-history': 'Natural History', atlas: 'Atlas',
};
export const PARTS = Object.keys(PART_LABEL);

/** Where the plate stands in the book, in words: "Antiquities, volume 1, plate 2". Only what the plate prints. */
export function placeInBook(p: Pick<PlateRow, 'part' | 'vol' | 'group' | 'pl'>): string {
  return [PART_LABEL[p.part], p.vol ? `volume ${p.vol}` : '', p.group ?? '', p.pl ? `${p.part === 'atlas' ? 'sheet' : 'plate'} ${p.pl}` : '']
    .filter(Boolean).join(', ');
}

const LIBRARY = (id: string): string => (id.startsWith('w') ? 'University of Heidelberg Library' : 'New York Public Library');

export type Picture = { base: string; w: number[]; ow: number; oh: number; fmt: string };

/** The media record of a plate, or the reason why there is none. `rank` is its place in the order of the gallery. */
export function plateRecord(
  row: PlateRow, chapter: Chapter, side: Sidecar, picture: Picture, table: NameEntry[],
  opt: { rank: number; flags: string[]; at?: string; model: string },
): { rec: Rec; open: string[] } | { why: string } {
  const lic = normaliseLicence(side.license);
  if (lic.cls !== 'pd') return { why: `the licence "${plain(side.license)}" is not the public domain` };
  if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(side.description_url ?? '')) return { why: 'no file page' };
  const fr = row.fr ?? (row.id.startsWith('w') ? '' : frenchTitle(side.description));
  const { rel, open } = linksOf(fr, row, chapter, table);
  const facts: Fact[] = [{ k: 'place in the book', v: placeInBook(row), s: 0 }];
  const date = plain(side.date);
  // The library gives the year in which the first volume was printed for nearly every plate.
  if (!row.id.startsWith('w') && /^\d{4}$/.test(date)) facts.push({ k: 'date that the library gives', v: date, s: 0 });
  facts.push({ k: 'licence', v: 'Public domain', s: 0 });
  const kind = row.kind ?? 'plate';
  return {
    open,
    rec: {
      id: `media/description-${row.id}`, kind, label: row.en,
      ...(fr ? { names: [{ t: fr, lang: 'fr', type: 'native', s: 0 }] } : {}),
      desc: `${kind === 'map' ? 'Engraved map' : 'Engraving'}. ${row.en}`,
      rel: [['plate_of', WORK_ID, { s: 0 }], ...rel],
      facts,
      file: { base: picture.base, w: picture.w, ow: picture.ow, oh: picture.oh, fmt: picture.fmt },
      lic: lic.cls, credit: `${LIBRARY(row.id)}, public domain, via Wikimedia Commons`, page: side.description_url!,
      src: [{
        id: 'source/wikimedia-commons', loc: plain(side.title), url: (side.file_url ?? side.description_url!).split('?')[0],
        ...(opt.at ? { at: opt.at } : {}), ...(row.note ? { note: row.note } : {}),
      }],
      // The French title is the source's; the English title was written by a model from it and from the picture.
      prov: { by: 'ingest/description-plates', v: 1, model: opt.model },
      ...(opt.flags.length ? { flags: opt.flags } : {}),
      x: {
        set: SET, original: `commons/${side.pageid}`, chapter: row.in, part: row.part, rank: opt.rank,
        ...(row.vol ? { vol: row.vol } : {}), ...(row.group ? { group: row.group } : {}), ...(row.pl ? { plate: row.pl } : {}),
        ...(row.fr ? { read: 'plate' } : {}),
      },
    },
  };
}

/** What is wrong with the three hand-written tables. An empty answer means that they fit together. */
export function tableProblems(plates: PlateRow[], names: NameEntry[], chapters: Chapter[]): string[] {
  const out: string[] = [];
  const known = new Set(chapters.map((c) => c.id));
  const seen = new Set<string>();
  const label = new Map<string, string>();
  for (const p of plates) {
    if (!/^(?:\d{6,8}|w\d+)$/.test(p.id)) out.push(`the plate id "${p.id}" is not a number of the library`);
    if (seen.has(p.id)) out.push(`the plate ${p.id} is in the table twice`);
    seen.add(p.id);
    if (!known.has(p.in)) out.push(`the plate ${p.id} is in the chapter "${p.in}", which does not exist`);
    if (!PART_LABEL[p.part]) out.push(`the plate ${p.id} has the part "${p.part}", which does not exist`);
    if (!p.en || p.en.length > 120) out.push(`the English title of ${p.id} is empty or longer than 120 characters`);
    if (label.has(p.en)) out.push(`the plates ${label.get(p.en)} and ${p.id} have the same English title`);
    label.set(p.en, p.id);
    if (p.id.startsWith('w') && !p.fr) out.push(`the plate ${p.id} has no French title; the source gives none`);
  }
  for (const c of chapters) if (!plates.some((p) => p.in === c.id)) out.push(`the chapter "${c.id}" has no plate`);
  const once = new Set<string>();
  for (const e of names) {
    if (!e.fr.length || !e.why) out.push(`an entry for "${e.fr[0] ?? ''}" has no name or no reason`);
    for (const c of [...(e.in ?? []), ...(e.not_in ?? [])]) if (!known.has(c)) out.push(`"${e.fr[0]}" names the chapter "${c}", which does not exist`);
    for (const f of e.fr) for (const c of e.in ?? ['*']) {
      const key = `${fold(f)}|${c}`;
      if (once.has(key)) out.push(`the name "${f}" is in the table twice${c === '*' ? '' : ` for the chapter "${c}"`}`);
      once.add(key);
    }
  }
  return out;
}

/** The title of a Commons file, for a message. */
export const fileName = (s: Sidecar): string => fileTitle(s.title);
