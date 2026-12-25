// Pure functions of the library ingest: cleaning titles, reading volume numbers and years, finding the licence
// class of a scan, and grouping scans into books. The tool that uses them is tools/ingest/library.ts.
import { normaliseLicence } from './licence.ts';

/** One scan (one PDF or one text) as tools/ingest/library_export.py writes it. */
export type Scan = {
  cat?: string;
  book?: string;
  indexed: boolean;
  folder?: string;
  pdf?: string;
  pages?: number | null;
  text_pages?: number;
  /** The number of files of this item that the index holds, when it is more than one (items outside the islam.museum harvest). */
  files?: number;
  ia?: string;
  ia_how?: string;
  pg?: string;
  idx?: { title?: string; author?: string };
  reg?: { title?: string; author?: string; publisher?: string; edition?: string; language?: string; year?: string; graph_ids?: string[] };
  meta?: { title?: string; creator?: string; date?: string; publisher?: string; language?: string; volume?: string;
    licence?: string; licence_basis?: string; from?: string };
  eg?: { title?: string; creator?: string; date?: string; publisher?: string; language?: string; volume?: string };
  file?: { title?: string; creator?: string };
  list?: { label: string; lic: string; lang: string; list: string };
  manifest?: { license: string[]; rights: string[]; pdfs: number; bytes: number };
  ia_meta?: { title?: string; creator?: string; date?: string; publisher?: string; language?: string; volume?: string;
    imagecount?: string; 'possible-copyright_status'?: string; licenseurl?: string; rights?: string };
};

/** One volume of a book: a scan with its label inside the book. */
export type Vol = { v: string; scan: Scan };

/** A book: its citable volumes in order, and other scans of the same volumes. */
export type Group = {
  /** Where the title comes from: a harvest list, the Egyptology harvest, Project Gutenberg, or the islam.museum harvest. */
  from: 'list' | 'egyptology' | 'gutenberg' | 'harvest';
  title: string;
  /** The title in Arabic script, when the material gives both. */
  titleAr?: string;
  kind: 'book' | 'journal' | 'map';
  vols: Vol[];
  alt: Scan[];
};

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };

/** Decodes the HTML entities that catalogue titles carry. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
    }
    return ENTITIES[e.toLowerCase()] ?? all;
  });
}

/** A catalogue title without entities, without the catalogue's closing punctuation and with single spaces. */
export function cleanTitle(raw: string | undefined): string {
  if (!raw) return '';
  let t = decodeEntities(raw).normalize('NFC').replace(/[\u202a-\u202e\u2066-\u2069\u200e\u200f]/g, '');
  // A Bibliotheca Alexandrina file name used as a title: "086901_النجوم_الزاهرة".
  if (/^\d{5,6}[_-]/.test(t) || (t.includes('_') && !t.includes(' '))) t = t.replace(/^\d{5,6}[_-]+/, '').replace(/_/g, ' ');
  t = t.replace(/^\d{5,6}\s+-\s+/, '');
  t = t.replace(/\s*\[from old catalog\]/gi, '').replace(/^"(.*)"$/, '$1');
  t = t.replace(/\s+/g, ' ').trim();
  t = t.replace(/\s*[\/:;,]+$/g, '').replace(/^\[(.+)\]$/, '$1').trim();
  return t;
}

/** A catalogue heading of an author without the catalogue's own notes and quotation marks. */
export function cleanCreator(raw: string | undefined): string {
  if (!raw) return '';
  return decodeEntities(raw).normalize('NFC').split(';')
    .map((p) => p.replace(/\s*\[from old catalog\]/gi, '').replace(/^\s*"(.*)"\s*$/, '$1').replace(/\s+/g, ' ').trim().replace(/[.,]+$/, ''))
    .filter(Boolean).join('; ');
}

export const hasLatin = (t: string): boolean => /[A-Za-z]/.test(t);
export const hasArabic = (t: string): boolean => /[\u0600-\u06ff]/.test(t);

const alnum = (t: string): string => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * The title of a book of the islam.museum harvest, from the title that the index holds. The index title can carry
 * a catalogue number, a note about more scans, or only the book id again. Returns '' when no real title is left.
 */
export function indexTitle(raw: string | undefined, bookId: string): string {
  let t = cleanTitle(raw);
  if (!t || alnum(t) === alnum(bookId)) return '';
  const book = /^Book (.+?) \[\d+\] ---/.exec(t);
  if (book) t = book[1];
  t = t.replace(/\s*\(\+\d+ more scans?\)\s*$/, '');
  t = t.replace(/\s*\(book id [^)]*\).*$/, '');
  t = t.replace(/^\d{5,6}\s*[-_]?\s*/, '');
  t = t.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  t = cleanTitle(t);
  if (!/\p{L}/u.test(t)) return '';
  const key = alnum(t);
  const id = alnum(bookId);
  // A title that is only the book id (with or without the category in brackets) is not a title.
  if (key === id || key.startsWith(id) && key.length - id.length < 24 && /\(/.test(t)) return '';
  return t;
}

/** Splits "Arabic title (Latin title)" or "Latin title (Arabic title)" into its two scripts. */
export function splitScripts(title: string): { title: string; titleAr?: string } {
  const m = /^(.+?)\s*\(([^()]+)\)$/.exec(title);
  if (m) {
    const [a, b] = [m[1].trim(), m[2].trim()];
    if (hasArabic(a) && !hasLatin(a) && hasLatin(b) && !hasArabic(b)) return { title: b, titleAr: a };
    if (hasLatin(a) && !hasArabic(a) && hasArabic(b) && !hasLatin(b)) return { title: a, titleAr: b };
  }
  return { title };
}

/** The main title: the part before the subtitle. */
export function mainTitle(title: string): string {
  const cut = title.search(/\s[:\/]\s|;|,\s+or,|\s+or,\s/);
  return (cut > 8 ? title.slice(0, cut) : title).trim();
}

const ARTICLES = /^(the|a|an|le|la|les|l|der|die|das|el|al)\s+/;

/** A key that is the same for two spellings of one title. */
export function titleKey(title: string): string {
  let t = mainTitle(title).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  t = t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(ARTICLES, '');
  return t.replace(/\s+/g, ' ');
}

/** The family name of the first author of a catalogue heading ("Carter, Howard, 1874-1939" gives "carter"). */
export function creatorKey(creator: string | undefined): string {
  if (!creator) return '';
  const first = cleanCreator(creator).split(';')[0].trim();
  const family = first.includes(',') ? first.slice(0, first.indexOf(',')) : first;
  return family.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/**
 * The year of a catalogue date, only when the date is one year ("1923", "[1923]", "c1923", "1923-05-01").
 * A range of years or free text gives undefined: the year of the volume is then not known.
 */
export function parseYear(date: string | undefined): number | undefined {
  if (!date) return undefined;
  const m = /^\[?c?(\d{4})\]?\.?$/.exec(date.trim()) ?? /^(\d{4})-\d\d(?:-\d\d)?$/.exec(date.trim());
  if (!m) return undefined;
  const y = Number(m[1]);
  return y >= 1450 && y <= 2026 ? y : undefined;
}

/** A volume label from a catalogue volume field ("V.1", "Copy 1, Vol. 2", "v.11-20", "2, Plates"). */
export function parseVolume(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const t = raw.trim().toLowerCase();
  if (/^c(?:opy)?\.?\s*\d+$/.test(t)) return undefined;
  const m = /^(?:copy\s*\d+,\s*)?(?:v|vol|volume|bd|band|t|tome|pt|part|no|fasc)?\.?\s*(\d+(?:-\d+)*)\b(.*)$/.exec(t);
  if (!m) return undefined;
  const num = m[1].replace(/^0+(?=\d)/, '');
  return /plates|planches|tafeln|atlas/.test(m[2]) ? `${num}-plates` : num;
}

/** Splits a title that ends with its volume ("Ancient Egypt vol.4", "Ancient Records of Egypt - Volume 2"). */
export function volumeInTitle(title: string): { title: string; volume?: string } {
  const m = /^(.+?)[\s,;:-]+vol(?:ume)?\.?\s*(\d+)$/i.exec(title);
  return m ? { title: cleanTitle(m[1]), volume: m[2].replace(/^0+(?=\d)/, '') } : { title };
}

/**
 * Splits the label of a harvest list ("Butler, The Ancient Coptic Churches of Egypt, vol. 1 (1884) [English]")
 * into the title part, the volume label, the year that stands alone in brackets, and a note after "; ".
 * A label that starts with "[map, …]" is a map.
 */
export function splitListLabel(label: string): { title: string; volume?: string; year?: number; map?: boolean; note?: string } {
  let t = label.replace(/\s+/g, ' ').trim().replace(/\s*\[[^\]]*\]\s*$/, '');
  const map = /^\[map\b[^\]]*\]\s*/i.exec(t);
  if (map) t = t.slice(map[0].length);
  // A note after "; " outside brackets (for example the legal basis of the licence class) is not part of the title.
  let depth = 0;
  let note: string | undefined;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') depth++;
    else if (t[i] === ')') depth = Math.max(0, depth - 1);
    else if (t[i] === ';' && depth === 0 && t[i + 1] === ' ') { note = t.slice(i + 2).trim(); t = t.slice(0, i).trim(); break; }
  }
  // The year of an author's death is a note about the licence, not part of the title.
  t = t.replace(/;\s*author d\. \d{4}\)$/, ')').replace(/\s*\(author d\. \d{4}\)$/, '');
  let volume: string | undefined;
  let year: number | undefined;
  const v = /^(.+?),?\s+vols?\.\s*([0-9][0-9A-Za-z.-]*)(.*)$/.exec(t);
  if (v) {
    volume = v[2].replace(/[.-]+$/, '').replace(/^0+(?=\d)/, '');
    let rest = v[3].trim();
    const part = /^(n\d+(?:-\d+)?|no\.? ?\d+|pt\.? ?\d+|part \d+|fasc\.? ?\d+)\b/i.exec(rest);
    if (part) { volume += '-' + part[1].toLowerCase().replace(/[^a-z0-9-]+/g, ''); rest = rest.slice(part[0].length).trim(); }
    if (/plates|planches/i.test(rest)) volume += '-plates';
    const y = /^\((\d{4})\)$/.exec(rest);
    if (y) year = Number(y[1]);
    t = v[1].trim();
  } else {
    const y = /^(.+?)\s*\((\d{4})(?:;[^()]*)?\)$/.exec(t);
    if (y) { t = y[1].trim(); year = Number(y[2]); }
  }
  if (year !== undefined && (year < 1450 || year > 2026)) year = undefined;
  return { title: t.replace(/[,;:]+$/, '').trim(), ...(volume ? { volume } : {}), ...(year ? { year } : {}),
    ...(map ? { map: true } : {}), ...(note ? { note } : {}) };
}

// Titles of periodicals. A title that matches none of these is a book.
const PERIODICALS = [
  /^annales du service des antiquit/i, /^bulletin de l['’ ]institut/i, /^bulletin de la soci[eé]t[eé]/i, /^bulletin of the/i,
  /journal of egyptian archaeology/i, /^zeitschrift f[uü]r/i, /^recueil de travaux/i, /^proceedings of the society/i,
  /^revue [eé]gyptologique/i, /^revue de l['’ ][eé]gypte/i, /^al-(manar|hilal|muqtataf)\b/i, /^m[eé]moires de l['’ ]institut/i,
  /^m[eé]moires pr[eé]sent[eé]s [aà] l['’ ]institut/i, /^sphinx\b/i, /^journal asiatique/i,
  /^comptes rendus/i, /^transactions of the society/i, /^the islamic review\b/i,
];

// "Ancient Egypt" is the journal of Flinders Petrie, and also the title of books by Rawlinson, Gliddon and Baikie.
const PETRIES_JOURNAL = /petrie|british school of arch/i;

export function isPeriodical(title: string, creator?: string): boolean {
  if (/^ancient egypt$/i.test(title)) return !creator || PETRIES_JOURNAL.test(creator);
  return PERIODICALS.some((p) => p.test(title));
}

const LANG: Record<string, string> = {
  eng: 'en', english: 'en', en: 'en', fre: 'fr', fra: 'fr', french: 'fr', fr: 'fr', ger: 'de', deu: 'de', german: 'de', de: 'de',
  ara: 'ar', arabic: 'ar', ar: 'ar', lat: 'la', latin: 'la', la: 'la', ita: 'it', italian: 'it', it: 'it', dut: 'nl', nld: 'nl',
  nl: 'nl', rus: 'ru', ru: 'ru', grc: 'grc', cop: 'cop', egy: 'egy', tur: 'tr', tr: 'tr', spa: 'es', es: 'es', ota: 'ota',
  per: 'fa', fas: 'fa', fa: 'fa', heb: 'he', he: 'he', urd: 'ur', ur: 'ur', hin: 'hi',
};

/** BCP 47 codes for a catalogue language field ("eng", "French", "ger; grc"). Unknown words are left out. */
export function langCodes(raw: string | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(/[;,]/)) {
    const code = LANG[part.trim().toLowerCase()];
    if (code && !out.includes(code)) out.push(code);
  }
  return out;
}

// Licence classes from the most open to the least. A book takes the least open class of its volumes.
const RANK = ['pd', 'cc0', 'official', 'cc-by', 'cc-by-sa', 'ogl', 'odbl', 'open-attribution', 'egypt-pd', 'read-only', 'nc',
  'link-only', 'unknown'];
const rank = (cls: string): number => { const i = RANK.indexOf(cls); return i === -1 ? RANK.length : i; };

/** The less open of two licence classes. */
export function stricter(a: string, b: string): string {
  return rank(b) > rank(a) ? b : a;
}

/** A statement that a work is free of copyright, which the words "in copyright" inside it must not turn around. */
const FREE = /\bnot[ _]in[ _]copyright\b|no known copyright|unaware of any copyright|no longer under copyright/i;

/** The class of a rights statement when it restricts reuse, else undefined. */
export function restriction(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const t = text.replace(FREE, ' ');
  const cls = normaliseLicence(t).cls;
  if (cls === 'nc' || cls === 'read-only' || cls === 'link-only') return cls;
  if (/protected by copyright/i.test(t)) return 'read-only';
  return undefined;
}

/**
 * The licence class of one scan, with the statement it rests on. The order: the class that the harvest list gives;
 * the licence of the harvest manifest; the basis that the Egyptology harvest recorded; Project Gutenberg. A rights
 * statement of the uploader that restricts reuse always wins. Nothing stated gives 'unknown'.
 */
export function licenceOf(scan: Scan, classes: Record<string, unknown>): { cls: string; basis: string } {
  let cls = 'unknown';
  let basis = 'no licence statement in the harvested material';
  if (scan.list) {
    cls = classes[scan.list.lic] ? scan.list.lic : normaliseLicence(scan.list.lic).cls;
    basis = `harvest list ${scan.list.list}: ${scan.list.lic}`;
  } else if (scan.manifest?.license.length) {
    for (const [i, l] of scan.manifest.license.entries()) {
      // The manifest's sentence for this class ends with "read and cite", which must not hide the class.
      const c = /^public domain in egypt\b/i.test(l) ? 'egypt-pd' : normaliseLicence(l).cls;
      cls = i === 0 ? c : stricter(cls, c);
    }
    basis = `harvest manifest: ${scan.manifest.license.join(' | ')}`;
  } else if (scan.meta?.licence_basis) {
    cls = normaliseLicence(scan.meta.licence_basis).cls;
    basis = `Egyptology harvest: ${scan.meta.licence_basis}`;
  } else if (scan.pg) {
    cls = 'pd';
    basis = 'Project Gutenberg text; the harvester records it as public domain in the United States';
  }
  const stated = [...(scan.manifest?.rights ?? []), scan.ia_meta?.rights, scan.ia_meta?.licenseurl, scan.meta?.licence];
  for (const s of stated) {
    const r = restriction(s);
    if (r && rank(r) > rank(cls)) { cls = r; basis += `; restricted by the rights statement "${String(s).slice(0, 80)}"`; }
    else if (r && cls === 'unknown') { cls = r; basis = `rights statement "${String(s).slice(0, 80)}"`; }
  }
  return { cls, basis };
}

/** Orders volume labels: by their first number, then as text. */
export function compareVolumes(a: string, b: string): number {
  const na = parseInt(a, 10);
  const nb = parseInt(b, 10);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  if (Number.isFinite(na) !== Number.isFinite(nb)) return Number.isFinite(na) ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The identity of a scan. In the Egyptology harvest and the harvest lists one Internet Archive item is nearly
 * always one scan, so the identifier is the key. In the islam.museum harvest one item can hold many PDFs, so the
 * folder is the key. It is the key too for an item of a harvest list whose several PDF files are in the index
 * (`files`): the five parts of Ramzi's dictionary are five files of one item.
 */
export function scanKey(s: Scan): string {
  if (s.cat && s.cat !== 'egyptology') return `folder:${s.folder ?? `${s.cat}/${s.book}`}`;
  if (isPart(s)) return `folder:${s.folder}`;
  return s.ia ? `ia:${s.ia}` : s.pg ? `gutenberg:${s.pg}` : `folder:${s.folder ?? `${s.cat}/${s.book}`}`;
}

/** True for one of several files of one item that the index holds (outside the islam.museum harvest). */
export function isPart(s: Scan): boolean {
  return (s.files ?? 1) > 1 && Boolean(s.folder) && (!s.cat || s.cat === 'egyptology');
}

/** Of two scans of the same volume, the one to cite: the indexed one, then the one with more text, then by key. */
function better(a: Scan, b: Scan): number {
  if (a.indexed !== b.indexed) return a.indexed ? -1 : 1;
  const d = (b.text_pages ?? 0) - (a.text_pages ?? 0);
  if (d !== 0) return d;
  return scanKey(a) < scanKey(b) ? -1 : 1;
}

type Draft = { from: Group['from']; key: string; title: string; titleAr?: string; volume?: string; scan: Scan };

/**
 * Groups scans into books.
 *  - A book of the islam.museum harvest (categories other than egyptology) is one book with its scans as volumes
 *    1, 2, 3 … in the order of their folders. A folder whose name is the first word of a sibling's name is a
 *    broken copy of that sibling and is left out.
 *  - An item of a harvest list takes its title and its volume from the label of the list.
 *  - Any other item of the Egyptology harvest takes them from the Internet Archive's catalogue fields.
 *  Items with the same title key (and, outside the lists, the same author and year) and different volume labels
 *  are the volumes of one book. Two scans of the same volume: one is cited, the other is kept as `alt`.
 *  - An item with several files in the index, whose label or catalogue names no volume, is one book: its files
 *    are the volumes 1, 2, 3 … in the order of their folders. When the label names a volume (a volume with
 *    loose inserts), the file with the most text is that volume and the other files are kept as `alt`.
 *  `prev` holds the scans that an earlier run cited, with their volume labels, so that a citation never moves to
 *  another scan and a volume never changes its label.
 */
export function groupScans(scans: Scan[], prev: Map<string, string> = new Map()): Group[] {
  const groups: Group[] = [];
  const drafts = new Map<string, Draft[]>();
  const parts = new Map<string, Draft[]>();
  const harvest = new Map<string, Scan[]>();
  for (const s of scans) {
    if (s.cat && s.cat !== 'egyptology') {
      const k = `${s.cat}/${s.book}`;
      (harvest.get(k) ?? harvest.set(k, []).get(k)!).push(s);
      continue;
    }
    let d: Draft;
    if (s.list) {
      const p = splitListLabel(s.list.label);
      // A label with no volume stands for itself: two such labels are never merged.
      const key = p.volume ? `list|${titleKey(p.title)}` : `list|${titleKey(p.title)}|${s.ia}`;
      d = { from: 'list', key, title: p.title, volume: p.volume, scan: s };
    } else if (s.pg) {
      d = { from: 'gutenberg', key: `pg|${s.pg}`, title: cleanTitle(s.meta?.title), scan: s };
    } else {
      const raw = cleanTitle(s.meta?.title);
      const inTitle = volumeInTitle(raw);
      const volume = parseVolume(s.meta?.volume) ?? inTitle.volume;
      const title = inTitle.volume ? inTitle.title : raw;
      const year = isPeriodical(title, s.meta?.creator) ? '' : String(parseYear(s.meta?.date) ?? '');
      d = { from: 'egyptology', key: `eg|${titleKey(title)}|${creatorKey(s.meta?.creator)}|${year}`, title, volume, scan: s };
    }
    if (!d.title) { groups.push({ from: d.from, title: '', kind: 'book', vols: [{ v: '1', scan: s }], alt: [] }); continue; }
    if (isPart(s) && !d.volume && s.ia) {
      const k = `${d.key}|files|${s.ia}`;
      (parts.get(k) ?? parts.set(k, []).get(k)!).push(d);
      continue;
    }
    (drafts.get(d.key) ?? drafts.set(d.key, []).get(d.key)!).push(d);
  }

  // The files of one item, in the order of their folders. A file keeps the label of an earlier run.
  for (const [, list] of [...parts].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const sorted = [...list].sort((a, b) => (a.scan.folder! < b.scan.folder! ? -1 : 1));
    const labels = new Map<Draft, string>();
    const used = new Set<string>();
    for (const d of sorted) {
      const old = prev.get(scanKey(d.scan));
      if (old && !used.has(old)) { labels.set(d, old); used.add(old); }
    }
    let next = 1;
    for (const d of sorted) {
      if (labels.has(d)) continue;
      while (used.has(String(next))) next++;
      labels.set(d, String(next));
      used.add(String(next));
    }
    const first = sorted[0];
    const isMap = first.from === 'list' && splitListLabel(first.scan.list!.label).map === true;
    groups.push({ from: first.from, title: first.title, kind: isMap ? 'map' : isPeriodical(first.title, first.scan.meta?.creator) ? 'journal' : 'book',
      vols: sorted.map((d) => ({ v: labels.get(d)!, scan: d.scan })).sort((a, b) => compareVolumes(a.v, b.v)), alt: [] });
  }

  const pick = (ds: Draft[]): Draft => {
    const sorted = [...ds].sort((a, b) => better(a.scan, b.scan));
    return sorted.find((d) => prev.has(scanKey(d.scan))) ?? sorted[0];
  };
  for (const [, list] of [...drafts].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const byVol = new Map<string, Draft[]>();
    for (const d of list) {
      const v = d.volume ?? '';
      (byVol.get(v) ?? byVol.set(v, []).get(v)!).push(d);
    }
    const numbered = [...byVol.keys()].filter((v) => v !== '').sort(compareVolumes);
    const vols: Vol[] = [];
    const alt: Scan[] = [];
    for (const v of numbered.length ? numbered : ['']) {
      const ds = byVol.get(v)!;
      const p = pick(ds);
      vols.push({ v: v || '1', scan: p.scan });
      for (const d of ds) if (d !== p) alt.push(d.scan);
    }
    // A scan with no volume number beside numbered volumes: its place in the set is not known.
    if (numbered.length) for (const d of byVol.get('') ?? []) alt.push(d.scan);
    const first = list.find((d) => d.scan === vols[0].scan)!;
    const isMap = first.from === 'list' && splitListLabel(first.scan.list!.label).map === true;
    groups.push({ from: first.from, title: first.title, kind: isMap ? 'map' : isPeriodical(first.title, first.scan.meta?.creator) ? 'journal' : 'book', vols,
      alt: alt.sort((a, b) => (scanKey(a) < scanKey(b) ? -1 : 1)) });
  }

  for (const [, list] of [...harvest].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const withText = list.filter((s) => s.indexed).sort((a, b) => (a.folder! < b.folder! ? -1 : 1));
    const broken = (s: Scan): boolean => !/\.pdf$/i.test(s.pdf ?? '') && s.pdf !== '' &&
      withText.some((o) => o !== s && (o.pdf ?? '').startsWith(`${s.pdf} `) && o.pages === s.pages);
    const good = withText.filter((s) => !broken(s));
    const first = list[0];
    let title = indexTitle(first.idx?.title ?? first.reg?.title, first.book!);
    if (!title) title = cleanTitle(good.find((s) => s.file?.title)?.file?.title);
    if (title && !/\p{L}/u.test(title)) title = '';
    const sp = splitScripts(title);
    // A volume keeps the label of an earlier run; a new scan takes the next free number.
    const labels = new Map<Scan, string>();
    const used = new Set<string>();
    for (const s of good) {
      const old = prev.get(scanKey(s));
      if (old && !used.has(old)) { labels.set(s, old); used.add(old); }
    }
    let next = 1;
    for (const s of good) {
      if (labels.has(s)) continue;
      while (used.has(String(next))) next++;
      labels.set(s, String(next));
      used.add(String(next));
    }
    const vols = good.map((s) => ({ v: labels.get(s)!, scan: s })).sort((a, b) => compareVolumes(a.v, b.v));
    groups.push({ from: 'harvest', title: sp.title, ...(sp.titleAr ? { titleAr: sp.titleAr } : {}),
      kind: isPeriodical(sp.title) ? 'journal' : 'book', vols: vols.length ? vols : [{ v: '1', scan: first }],
      alt: withText.filter(broken) });
  }
  return groups;
}
