// The media record of one picture of Wikimedia Commons, from the sidecar file that the harvest wrote beside it.
// Pure functions: no file access. The record names the author, the licence and the file page, as the licences ask.
// It carries no edge: linking a picture to a monument, a place or a person is the work of tools/ingest/pictures.ts.
import { isHumanRemains, isHumanRemainsCaption, prophetWords, prophetWordsInHeading } from './flags.ts';
import { tidy } from './jsonl.ts';
import { normaliseLicence } from './licence.ts';
import type { Fact, Rec } from './types.ts';

export type Sidecar = {
  title?: string; pageid?: string | number; file_url?: string; description_url?: string; license?: string;
  license_url?: string; artist?: string; credit?: string; date?: string; description?: string; categories?: string;
  set?: string;
  /** The titles under which the file was asked for, when it was harvested by name (a renamed file has two). */
  asked?: string[];
};

export const clip = (s: string, max: number): string => {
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

/**
 * The author as Commons gives it, tidied: the first line, without markup. A full stop that ends a sentence goes
 * ("Frith, Francis, photographer."), so that the credit line has no ".,"; the stop of an initial or of a short form
 * stays ("Schmoranz, F.", "L. Scortzis & Co.").
 */
export function authorOf(artist: string | undefined): string {
  const a = undouble(plain((artist ?? '').split('\n')[0])).replace(/^Anonymous\s*Unknown author$/i, 'Unknown author')
    .replace(/(?<=\p{L}{4}|\))\.$/u, '');
  return clip(a, 140) || 'Unknown author';
}

/** True when Commons names no author: "Unknown author", "Unknown artist", "Anonymous", "Unknown, 9th-century mint masters". */
export function authorUnknown(author: string): boolean {
  return /^(?:unknown(?: (?:author|artist|photographer)|, .+)?|anonymous|anon\.?)$/i.test(author);
}

/** Where the uploader says the picture comes from: the first line. "Own work" and "Unknown source" say nothing. */
export function originOf(credit: string | undefined): string {
  const c = undouble(plain((credit ?? '').split('\n')[0]));
  return /^(?:own work|unknown source|self-photographed)?$/i.test(c) ? '' : c;
}

/** Holders that the credit field of Commons names in a long sentence or only by an address. */
const HOLDERS: [RegExp, string][] = [
  [/wellcomeimages\.org|wellcomecollection\.org|wellcome collection/i, 'Wellcome Collection'],
  [/travelers in the middle east archive/i, 'Travelers in the Middle East Archive (TIMEA)'],
  [/finna\.fi\/Record\/museovirasto/i, 'Finnish Heritage Agency'],
  [/hdl\.handle\.net\/1887\.1\//i, 'Leiden University Libraries'],
  [/german federal archive/i, 'German Federal Archive (Deutsches Bundesarchiv)'],
];

/**
 * Whom the credit field of Commons names, in a few words: the holder when the field is a sentence or an address
 * of a known holder, else its first line without what follows " : ". Nothing for "Own work".
 */
export function creditOf(credit: string | undefined): string {
  const all = plain(credit);
  for (const [re, name] of HOLDERS) if (re.test(all)) return name;
  const first = originOf(credit).split(' : ')[0].replace(/(?<=\p{L}{4}|\)|\d)\.$/u, '');
  return clip(first, 100);
}

/** "No restrictions" is the short name that Commons gives to the statement "No known copyright restrictions". */
const NO_KNOWN = /^no (?:known copyright )?restrictions$/i;

/** The licence classes that ask for the name of the one to credit. */
const ATTRIBUTION = /^cc[- ]by/i;

/**
 * The credit line: author, licence, and where the file is. "Félix Bonfils, public domain, via Wikimedia Commons".
 * Third-party material keeps its credit: when Commons names no author and the licence asks for attribution, the
 * line names whom the credit field of the file names ("Unknown artist; credit: Mbzt 2011, CC BY 3.0, …").
 */
export function creditLine(s: Sidecar): string {
  const lic = plain(s.license);
  const name = /^public domain$/i.test(lic) ? 'public domain' : NO_KNOWN.test(lic) ? 'no known copyright restrictions' : lic;
  const author = authorOf(s.artist);
  const credited = authorUnknown(author) && ATTRIBUTION.test(lic) ? creditOf(s.credit) : '';
  return [credited ? `${author}; credit: ${credited}` : author, name, 'via Wikimedia Commons'].filter(Boolean).join(', ');
}

/** The categories of a file, without the housekeeping categories of Commons. */
export function categoriesOf(s: Sidecar): string[] {
  return (s.categories ?? '').split('|').map((c) => plain(c)).filter((c) => c &&
    !/^(?:PD[- ]|CC[- ]|GFDL|License migration|Images? (?:from|uploaded)|Files? (?:from|uploaded|with)|Uploaded (?:with|via)|Self-published|Template |Artworks? (?:with|without)|Items with|Taken with|Photographs? (?:taken|provided)|Media (?:with|missing|needing)|Pages? with|Extracted images|Large images|Supported by|Flickr|Quality images|Featured pictures|Valued images|Scans from|Retouched pictures|Uploaded by|All media|Author died|Lens focal|Exif|Location not)/i.test(c));
}

/** Every category of a file as Commons gives it, the housekeeping ones too: these name the ground of the licence. */
export function rawCategories(s: Sidecar): string[] {
  return (s.categories ?? '').split('|').map((c) => plain(c)).filter(Boolean);
}

/**
 * What a description says of the picture, when the description is the dump of a catalogue card. The Rijksmuseum
 * and the Library of Congress give the title of the object inside a row of field names; a card of the New York
 * Public Library, of the Bibliothèque nationale or of the Met ("Photograph; Photographs") says nothing of the
 * picture, and then the title of the file serves.
 */
export function captionOf(description: string): string | undefined {
  const desc = plain(description);
  const rijks = /^Identificatie\s*Titel\(s\):\s*(.+?)\s*Objecttype:/.exec(desc);
  if (rijks) return rijks[1].replace(/\s*\(titel op object\)\s*$/, '').trim() || undefined;
  const loc = /^Title:\s*(.+?)\s*Abstract\/medium:/.exec(desc);
  if (loc) return loc[1].trim() || undefined;
  if (/^(?:Digital ID:|Sujet :|Identificatie\b)/.test(desc) || /^Photographs?(?:; Photographs?)*$/.test(desc)) return undefined;
  return desc || undefined;
}

/** A file title that says nothing of the picture: the uploads of rawpixel are numbered copies of one phrase. */
const EMPTY_TITLE = /digitally enhanced by rawpixel/i;

export type CommonsLicence = { cls: string; copy: boolean; name: string; why?: string };

/**
 * The licence class of a Commons file, and whether the museum may copy it.
 * - A Creative Commons licence without the number of its version is not copied (decision D73): each version has
 *   its own text, and the museum must name the one that holds.
 * - "No restrictions" is a statement of the holding institution, not the public domain: it has a class of its own.
 * - A file that Commons holds as public domain on the ground of Egyptian law alone ("PD Egypt") is public domain
 *   in Egypt; its status elsewhere is not checked. That is the class `egypt-pd`, which the museum does not copy.
 *   The same holds for the law of any one country other than the United States ("PD Israel", "PD-Syria",
 *   "PD France" alone): the museum is read everywhere, so such a file is not copied either.
 * `elsewhere` is what a person found on the status in the United States (`schema/commons-us-grounds.json`): with it a
 * file that Commons holds by the law of one country is copied.
 */
/** A ground of the public domain that is the law of one country other than the United States. */
// Every country and territory of the world counts, by the table of regions of the platform. The law of the United States is
// the one that the museum asks for, there and in its territories.
const US = new Set(['US', 'AS', 'GU', 'MP', 'PR', 'UM', 'VI']);
/** Names that Commons writes in another way than the table of regions, and states that are no more. */
const ALSO = ['Turkey', 'Palestine', 'Ottoman', 'Syria', 'Czech Republic', 'Czechoslovakia', 'Yugoslavia', 'Soviet', 'USSR', 'UK', 'Burma', 'Hong Kong', 'Macau', 'Ivory Coast', 'Congo', 'Korea', 'Swaziland', 'Macedonia'];
function regions(): string[] {
  const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  const az = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  return az.flatMap((a) => az.map((b) => a + b)).filter((c) => !US.has(c) && c !== 'ZZ').map((c) => names.of(c)).filter((n) => n !== undefined);
}
const LOCAL_PD = new RegExp(`^PD[- ](?:${[...new Set([...regions(), ...ALSO])].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\d])`, 'iu');
/** A ground that holds nearly everywhere: the author died seventy years ago or more. */
const LONG_DEAD = /^Author died more than (?:[7-9]\d|\d{3,}) years ago\b/i;

export function commonsLicence(s: Sidecar, elsewhere?: string): CommonsLicence {
  const name = plain(s.license);
  if (NO_KNOWN.test(name)) return { cls: 'no-known-restrictions', copy: true, name: 'No known copyright restrictions' };
  const lic = normaliseLicence(s.license);
  if (!lic.copy) return { cls: lic.cls, copy: false, name, why: `the licence "${name}" does not allow copying` };
  if ((lic.cls === 'cc-by' || lic.cls === 'cc-by-sa') && !lic.version) {
    return { cls: lic.cls, copy: false, name, why: `the licence "${name}" names no version` };
  }
  if (lic.cls === 'pd' && !elsewhere) {
    const cats = rawCategories(s);
    const grounds = cats.filter((c) => /^PD(?:[- ]|$)/i.test(c) && !/missing SDC/i.test(c));
    if (grounds.length && grounds.every((c) => LOCAL_PD.test(c)) && !cats.some((c) => LONG_DEAD.test(c))) {
      if (grounds.every((c) => /^PD[- ]Egypt/i.test(c))) {
        return { cls: 'egypt-pd', copy: false, name, why: 'public domain in Egypt only (the one ground on Commons is "PD Egypt")' };
      }
      return { cls: 'read-only', copy: false, name, why: 'public domain by the law of one country only (Commons names no other ground); the status elsewhere is not checked' };
    }
  }
  return { cls: lic.cls, copy: true, name };
}

/**
 * What a person found on the status in the United States of files that Commons holds as public domain by the law of one
 * country only: `schema/commons-us-grounds.json`. Each entry names one file and says why it is free there too.
 */
export type UsGrounds = { about: string; by: string; written: string; grounds: { id: string; why: string }[] };
export function usGroundProblems(v: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const g of (v as UsGrounds).grounds ?? []) {
    if (!/^media\/commons-\d+$/.test(g.id ?? '')) out.push(`"${g.id}" is not the id of a Commons picture`);
    if (seen.has(g.id)) out.push(`${g.id} is there twice`);
    seen.add(g.id);
    if (typeof g.why !== 'string' || g.why.length < 30 || g.why.length > 300) out.push(`${g.id}: "why" must say in 30 to 300 letters why the file is free in the United States`);
  }
  if (!Array.isArray((v as UsGrounds).grounds)) out.push('"grounds" must be a list');
  return out;
}
/** True when Commons names the law of one country among the grounds of the public domain, so that a word on the United States has a sense. */
export function localPd(s: Sidecar): boolean {
  return normaliseLicence(s.license).cls === 'pd' && rawCategories(s).some((c) => LOCAL_PD.test(c));
}

/** Words of a title or a category that say an AI tool made or changed the picture. The museum takes no such picture. */
const AI_MADE = /\bAI[- ](?:generated|generation|upscal\w*|enhanc\w*|colou?ri[sz]\w*|restor\w*)|\bgenerated (?:by|with|using) (?:an? )?(?:AI|artificial intelligence)\b|\bartificial intelligence\b|\bupscayl\b|\bPD-algorithm\b|\bmidjourney\b|\bDALL[·-]E\b|\bstable diffusion\b|\bESRGAN\b|\bgigapixel\b|\bdeoldify\b/i;

/** The word that says an AI tool made or changed the picture, if the title or a category has one. */
export function aiMade(s: Sidecar): string | undefined {
  return AI_MADE.exec([plain(s.title), ...rawCategories(s)].join(' | '))?.[0];
}

/**
 * A set enters the museum only when the list of looks says that every one of its pictures was looked at.
 * `candidates` is, for each set, the number of pictures that the licence allows: exactly that many must have been
 * looked at. A different number means that the harvest or a rule changed after the look, and the look must be made
 * again. (The check `reviewed` is wider: there the list may count more pictures than the museum shows.)
 */
export function lookedProblems(looked: Map<string, number>, candidates: Record<string, number>): string[] {
  const out: string[] = [];
  for (const [set, n] of Object.entries(candidates)) {
    const l = looked.get(set);
    if (l === undefined) out.push(`the set "${set}" has ${n} pictures and the list does not say that anyone looked at them`);
    else if (l !== n) out.push(`the set "${set}" has ${n} pictures and the list says that ${l} were looked at`);
  }
  return out;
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
    : cats.find((c) => isHumanRemains({ title: c }) || isHumanRemainsCaption(c, 'category'));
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
 * to make; `at` is the month of the harvest; `look` gives the flags after a person looked at the picture (the
 * flags of the words, without those that the look cleared and with those that it added: `MediaReview.apply`).
 */
export function commonsMediaRecord(
  s: Sidecar, picture: { base: string; w: number[]; ow: number; oh: number; fmt: string }, at?: string,
  look: (flags: string[]) => string[] = (flags) => flags, elsewhere?: string,
): { rec: Rec } | { why: string } {
  const id = String(s.pageid ?? '');
  if (!/^\d+$/.test(id)) return { why: 'no page id' };
  const lic = commonsLicence(s, elsewhere);
  if (!lic.copy) return { why: lic.why! };
  const ai = aiMade(s);
  if (ai) return { why: `made or changed by an AI tool ("${ai}")` };
  if (!s.description_url || !/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(s.description_url)) return { why: 'no file page' };
  const title = fileTitle(s.title);
  if (!title) return { why: 'no title' };
  const desc = captionOf(s.description ?? '');
  // A title that says nothing of the picture gives way to what the description says before its closing phrase.
  const said = (desc ?? '').replace(/[.,;]?\s*Digitally enhanced\b.*$/i, '').trim();
  const label = EMPTY_TITLE.test(title) && said && LATIN.test(said) ? said : title;
  const flags = look(commonsFlags(s));
  const hidden = flags.includes('prophet-depiction');
  const facts: Fact[] = [];
  const fact = (k: string, v: string) => { if (v) facts.push({ k, v: clip(v, 300), s: 0 }); };
  fact('author', authorOf(s.artist));
  fact('licence', lic.name);
  fact('public domain in the United States', elsewhere ?? '');
  fact('date', plain((s.date ?? '').split(/date QS:/)[0]));
  fact('origin', originOf(s.credit));
  const cats = categoriesOf(s);
  // The other names of the file: the linker knows a picture by each of them.
  const also = [...new Set((s.asked ?? []).map((t) => plain(t)).filter((t) => /^File:/.test(t) && t.replace(/_/g, ' ') !== plain(s.title).replace(/_/g, ' ')))];
  return {
    rec: {
      id: `media/commons-${id}`, kind: 'image', label: clip(label, 90),
      // The description of the file is the alternative text when it is in Latin letters and says what the picture
      // shows; otherwise the title is.
      desc: clip(desc && LATIN.test(desc) ? desc : label, 240),
      facts,
      ...(hidden ? {} : { file: { base: picture.base, w: picture.w, ow: picture.ow, oh: picture.oh, fmt: picture.fmt } }),
      lic: lic.cls, credit: creditLine(s), page: s.description_url,
      // The data does not hand out what the museum does not show: a hidden picture gives the address of its file page
      // only, not of the picture (decision D134).
      src: [{ id: 'source/wikimedia-commons', loc: plain(s.title), url: (hidden ? s.description_url : s.file_url ?? s.description_url).split('?')[0], ...(at ? { at } : {}) }],
      prov: { by: 'ingest/commons-media', v: 1 },
      ...(flags.length ? { flags } : {}),
      x: {
        ...(hidden ? { base: picture.base } : {}), ...(s.set ? { set: s.set } : {}), ...(s.license_url ? { licence_url: s.license_url } : {}),
        ...(cats.length ? { categories: cats } : {}), ...(also.length ? { also } : {}),
      },
    },
  };
}
