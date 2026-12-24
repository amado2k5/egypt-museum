// The media record of one picture of Wikimedia Commons, from the sidecar file that the harvest wrote beside it.
// Pure functions: no file access. The record names the author, the licence and the file page, as the licences ask.
// It carries no edge: linking a picture to a monument or an event is the work of the Commons ingest tool.
import { isHumanRemains, isHumanRemainsCaption, prophetWords, prophetWordsInHeading } from './flags.ts';
import { tidy } from './jsonl.ts';
import { normaliseLicence } from './licence.ts';
import type { Fact, Rec } from './types.ts';

export type Sidecar = {
  title?: string; pageid?: string | number; file_url?: string; description_url?: string; license?: string;
  license_url?: string; artist?: string; credit?: string; date?: string; description?: string; categories?: string;
  set?: string;
};

const clip = (s: string, max: number): string => {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:.(-]+$/, '')}…`;
};

/** Text of a sidecar field with no markup, on one line. */
export function plain(s: string | undefined): string {
  return tidy((s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
}

/** The title of a file without "File:" and without the ending: "File:Karnak (Bonfils).jpg" gives "Karnak (Bonfils)". */
export function fileTitle(title: string | undefined): string {
  return plain((title ?? '').replace(/^File:/i, '').replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/_/g, ' '));
}

/** The harvest doubles the words of a Commons template: "Unknown authorUnknown author" gives "Unknown author". */
export function undouble(text: string): string {
  const half = text.length / 2;
  return text.length > 3 && text.length % 2 === 0 && text.slice(0, half) === text.slice(half) ? text.slice(0, half) : text;
}

/** The author as Commons gives it, tidied: the first line, without markup. */
export function authorOf(artist: string | undefined): string {
  return clip(undouble(plain((artist ?? '').split('\n')[0])), 140) || 'Unknown author';
}

/** Where the uploader says the picture comes from: the first line. "Own work" and "Unknown source" say nothing. */
export function originOf(credit: string | undefined): string {
  const c = undouble(plain((credit ?? '').split('\n')[0]));
  return /^(?:own work|unknown source|self-photographed)?$/i.test(c) ? '' : c;
}

/** The credit line: author, licence, and where the file is. "Félix Bonfils, public domain, via Wikimedia Commons". */
export function creditLine(s: Sidecar): string {
  const lic = plain(s.license);
  const name = /^public domain$/i.test(lic) ? 'public domain' : lic;
  return [authorOf(s.artist), name, 'via Wikimedia Commons'].filter(Boolean).join(', ');
}

/** The categories of a file, without the housekeeping categories of Commons. */
export function categoriesOf(s: Sidecar): string[] {
  return (s.categories ?? '').split('|').map((c) => plain(c)).filter((c) => c &&
    !/^(?:PD[- ]|CC[- ]|GFDL|License migration|Images? (?:from|uploaded)|Files? (?:from|uploaded|with)|Uploaded (?:with|via)|Self-published|Template |Artworks? (?:with|without)|Items with|Taken with|Photographs? (?:taken|provided)|Media (?:with|missing|needing)|Pages? with|Extracted images|Large images|Supported by|Flickr|Quality images|Featured pictures|Valued images|Scans from|Retouched pictures|Uploaded by|All media|Author died|Lens focal|Exif|Location not)/i.test(c));
}

const LATIN = /^[\u0000-\u024f\u1e00-\u1eff\u2000-\u206f]*$/;

/**
 * The flags of a Commons picture with the words that gave each one, from its title, its categories and its
 * description. A title and a category are read as captions: they name what the picture shows, so a mummy counts
 * wherever it is named. A category often holds the name of a person or of a place ("David Elazar",
 * "Joseph-Philibert Girault de Prangey"), so there a prophet's name counts only in a scene or as the whole category.
 */
export function commonsFlagWords(s: Sidecar): { flag: string; why: string }[] {
  const title = fileTitle(s.title);
  const cats = categoriesOf(s);
  const desc = plain(s.description);
  const out: { flag: string; why: string }[] = [];
  const remains = isHumanRemains({ title, desc }) || isHumanRemainsCaption(title) ? title
    : cats.find((c) => isHumanRemains({ title: c }) || isHumanRemainsCaption(c));
  if (remains) out.push({ flag: 'human-remains', why: remains });
  const prophet = prophetWords({ title, desc }) ?? cats.map((c) => prophetWordsInHeading(c)).find((w) => w !== undefined);
  if (prophet) out.push({ flag: 'prophet-depiction', why: prophet });
  return out;
}

export function commonsFlags(s: Sidecar): string[] {
  return commonsFlagWords(s).map((f) => f.flag);
}

/**
 * The media record, or the reason why there is none. `picture` is the size from the probe index and the widths
 * to make; `at` is the month of the harvest.
 */
export function commonsMediaRecord(
  s: Sidecar, picture: { base: string; w: number[]; ow: number; oh: number; fmt: string }, at?: string,
): { rec: Rec } | { why: string } {
  const id = String(s.pageid ?? '');
  if (!/^\d+$/.test(id)) return { why: 'no page id' };
  const lic = normaliseLicence(s.license);
  if (!lic.copy) return { why: `the licence "${plain(s.license)}" does not allow copying` };
  if (!s.description_url || !/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(s.description_url)) return { why: 'no file page' };
  const label = fileTitle(s.title);
  if (!label) return { why: 'no title' };
  const desc = plain(s.description);
  const flags = commonsFlags(s);
  const hidden = flags.includes('prophet-depiction');
  const facts: Fact[] = [];
  const fact = (k: string, v: string) => { if (v) facts.push({ k, v: clip(v, 300), s: 0 }); };
  fact('author', authorOf(s.artist));
  fact('licence', plain(s.license));
  fact('date', plain((s.date ?? '').split(/date QS:/)[0]));
  fact('origin', originOf(s.credit));
  const cats = categoriesOf(s);
  return {
    rec: {
      id: `media/commons-${id}`, kind: 'image', label: clip(label, 90),
      // The description of the file is the alternative text when it is in Latin letters; otherwise the title is.
      desc: clip(desc && LATIN.test(desc) ? desc : label, 240),
      facts,
      ...(hidden ? {} : { file: { base: picture.base, w: picture.w, ow: picture.ow, oh: picture.oh, fmt: picture.fmt } }),
      lic: lic.cls, credit: creditLine(s), page: s.description_url,
      src: [{ id: 'source/wikimedia-commons', loc: plain(s.title), url: (s.file_url ?? s.description_url).split('?')[0], ...(at ? { at } : {}) }],
      prov: { by: 'ingest/commons-media', v: 1 },
      ...(flags.length ? { flags } : {}),
      x: { ...(hidden ? { base: picture.base } : {}), ...(s.set ? { set: s.set } : {}), ...(s.license_url ? { licence_url: s.license_url } : {}), ...(cats.length ? { categories: cats } : {}) },
    },
  };
}
