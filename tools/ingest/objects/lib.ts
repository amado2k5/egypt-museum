// The shared part of the object ingest tools. Each tool maps the records of one museum to `ObjIn` and hands them
// to an `ObjectRun`, which builds the object records and their media records, links them, and writes the shards
// and the work files.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAPTERS, chapterForDynasty, chapterForYear, chapterNear, dynastiesInText, periodChapters } from '../lib/chronology.ts';
import { exampleEdges } from '../lib/example-of.ts';
import { flagsFor, isHumanRemainsCaption, isProphetDepiction, saysNotHumanMummy } from '../lib/flags.ts';
import { inventoryKey } from '../lib/holders.ts';
import { allRecords, tidy, writeShards } from '../lib/jsonl.ts';
import { normaliseLicence } from '../lib/licence.ts';
import { MediaReview } from '../lib/media-review.ts';
import { midYear, readSpan, titleAgainstDate, type DateRefusal, type Span } from '../lib/object-date.ts';
import { Importance, importanceByRule, IMPORTANCE_FILE } from '../lib/object-importance.ts';
import { objectKind, type KindText } from '../lib/object-kind.ts';
import { DATA, ROOT, WORK } from '../lib/paths.ts';
import { Registry } from '../lib/registry.ts';
import { NameIndex, reignNames, resolveFindspot, resolveRuler, type Findspot, type SpotIn } from '../lib/resolve.ts';
import { isSlug, slugify } from '../lib/slug.ts';
import type { Fact, Name, Rec, Rel, Src } from '../lib/types.ts';
import { FORMAT } from '../../media/lib/format.ts';
import { loadFailed, loadProbe, MIN_SIDE, type Probe } from '../../media/lib/probe.ts';
import { widthsFor } from '../../media/lib/widths.ts';
import { readFileSync } from 'node:fs';

export type ImageIn = {
  /** The base of the stored files: "met/546454". */
  base: string;
  /** The address of the original picture at the source. */
  url?: string;
  /** The licence string of this picture. */
  licence?: string;
  credit?: string;
};

export type ObjIn = {
  /** The source's own id of the object. */
  sid: string;
  /** The id part after "<source>-". Default: the slug of `sid`. */
  slug?: string;
  /** The object's page at the source. */
  url: string;
  wikidata?: string;
  /** The source's name for the kind of thing. */
  name?: string;
  title?: string;
  classification?: string;
  /** Texts for the kind classifier, when they differ from name, title and classification. */
  kindText?: KindText;
  medium?: string;
  /** Longer text of the source. It is read by the flag classifiers and is not copied. */
  about?: string;
  /** A sentence of the source itself that says what the object is. When given, it is the description. */
  descText?: string;
  /** Subject headings of the source ("Jesus Christ", "Moses (Biblical leader)"). The prophet rule reads each as a title. */
  subjects?: string[];
  /**
   * Words that say what the pictures show, where the record is a print or a photograph: its caption and its
   * subject headings. The caption rule for human remains reads each ("… a mummy in the museum at Naples").
   */
  captions?: string[];
  dateText?: string;
  begin?: unknown;
  end?: unknown;
  /** Which leads when the date text and the numbers differ. Default: the text. */
  trustDates?: 'text' | 'numbers';
  /**
   * Whether the source itself says that the end of the date is in the common era. When it is not given, the
   * date text is read for "CE" or "AD". A tool that writes the date text from numbers must give it.
   */
  endEraStated?: boolean;
  period?: string;
  /** Period words that stand inside another field, such as the date: they choose the chapter and are no fact of their own. */
  periodWords?: string;
  dynasty?: string;
  reign?: string;
  culture?: string;
  dimensions?: string;
  accession?: string;
  creditLine?: string;
  provenance?: string;
  maker?: string;
  spot?: SpotIn;
  /** The dates, when the tool has read them itself (`lib/later-date.ts`). Then the text and the numbers are not read. */
  span?: Span;
  /** Rulers whose time the words of the source name, when the tool knows the records ("Caliphate of al-Hafiz"). */
  rulers?: { id: string; cert?: string }[];
  /** Places and monuments that a photograph or a print shows, by the words of its title. */
  shows?: string[];
  highlight?: boolean;
  /** A sherd, a scrap, a bead: with a picture and a place it is still no piece for a map or a hall (importance 3). */
  minor?: boolean;
  /**
   * The name of the shards, when the objects of a second harvest are kept beside those of the first: `met-later`
   * gives `data/object/met-later-00.jsonl`. The id does not change with it.
   */
  shard?: string;
  images?: ImageIn[];
  /** Media records that the tool makes itself, such as a 3D model: each function gets the id of the object. */
  ownMedia?: ((object: string) => Rec)[];
  moreFacts?: Fact[];
  /** Further places where the source can be read. They follow the first source, so they never change a fact's `s`. */
  moreSrc?: Src[];
  /** The word of the source when it doubts the period: "possibly". It goes on the edge to the chapter. */
  periodCert?: string;
  x?: Record<string, unknown>;
};

export type SourceDef = {
  /** Short key: the shard name, the id prefix and the key of `ext`. */
  key: string;
  /** The source record. */
  source: string;
  /** The holder record, or a function when one source feeds several holders. */
  holder: string | ((o: ObjIn) => string);
  /** `prov.by`. */
  by: string;
  /** The name of the holder in a credit line. */
  creditName: string | ((o: ObjIn) => string);
  /** The month of the harvest. */
  at?: string;
};

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const PROPER = /^(?:Egyptian|Nile|Marl|Roman|Greek|Nubian|Lebanese|Aswan|Indian|Chinese|Syrian|Cypriot|Mycenaean|Persian|Coptic|Arabic|Islamic|Byzantine|Mediterranean|African)\b/;
const lowerFirst = (s: string) => (PROPER.test(s) || /^[A-Z]{2}/.test(s) ? s : s[0].toLowerCase() + s.slice(1));

/**
 * A text of a source without its marks of type: "Wood (<em>Ficus sycomorus</em>?)" gives "Wood (Ficus sycomorus?)".
 * A mark inside a line (italic, bold, raised) leaves no space; a break or a paragraph leaves one.
 */
export function plain(text: string | undefined): string {
  return tidy((text ?? '').replace(/<\/?(?:em|i|b|strong|sup|sub|span|u|cite)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s*\n\s*/g, ' '));
}

/**
 * The date text of a source as it stands in a label or a sentence of the museum. The house style writes "BCE"
 * and "CE"; a full stop that the source doubled and a cataloguer's note "check" at the end are left out. The
 * fact "date" keeps the text as the source wrote it. The era stands once, after the years: "BCE 1500" and "-1000 (BCE)"
 * become "1500 BCE" and "1000 BCE". `before` is true when the dates of the object are all before the common era: then a
 * bare "1479–1425" gets its "BCE".
 */
export function labelDate(text: string | undefined, before = false): string {
  const t = eraWords(text);
  const minus = /^-?\d{3,4} ?(?:[-–]|to) ?-?\d{3,4} ?(?:-? ?BCE|\(BCE\)|CB)?$|^-\d{3,4} ?(?:\(?BCE\)?)?$/.exec(t);
  // "1539-1292 BCE" is in order as the source writes it.
  if (before && minus && !/^\d+ ?[-–] ?\d+ BCE$/.test(t)) return `${(t.match(/\d{3,4}/g) ?? []).join('–')} BCE`;
  const first = /^BCE (\d{1,4})(?: ?[-–] ?(?:BCE? ?)?((?:\d{1,2}(?:st|nd|rd|th) [Cc]entury)|\d{1,4}))?(, .*)?$/.exec(t);
  if (before && first) return `${first[1]}${first[2] ? `–${first[2].replace('C', 'c')}` : ''} BCE${first[3] ?? ''}`;
  return t;
}

function eraWords(text: string | undefined): string {
  return tidy((text ?? '').replace(/\s+check\s*$/i, '').replace(/\bB\.\s?C\.(?:\s?E\.)?/g, 'BCE').replace(/\bA\.\s?D\.\s?(\d+(?:st|nd|rd|th)(?:\s?[–-]\s?\d+(?:st|nd|rd|th))?\s(?:century|centuries))/g, '$1 CE')
    .replace(/\bA\.\s?D\.\s?(\d{1,4}(?:\s?[–-]\s?\d{1,4})?)(?!\d|st|nd|rd|th)/g, '$1 CE')
    .replace(/\bA\.\s?D\./g, 'CE').replace(/(BCE|CE)\.+$/, '$1'));
}

/** Cuts a text at a word, with a mark that it was cut. */
export function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:.(-]+$/, '')}…`;
}

/** A title as a label: one line, no full stop at the end, no wrapping quotes or square brackets. */
export function tidyTitle(title: string | undefined): string {
  let t = plain(title);
  t = t.replace(/\s+([,;.])/g, '$1').replace(/\.$/, '').replace(/^\[(.*)\]$/, '$1').replace(/^"(.*)"$/, '$1').trim();
  return clip(t, 180);
}

/**
 * The first term of an object name: "Shabti, worker, Nauny" gives "Shabti". A doubt that the museum sets on that
 * term is part of what it says and stays: "Weight (uncertain)", "razor, perhaps", "Flesh (?)".
 */
export function nameHead(name: string | undefined): string {
  const text = plain(name);
  const head = text.split(/[,;(]/)[0];
  const doubt = /^\s*(\((?:uncertain|\?|probably|possibly|perhaps)\)|,\s*(?:perhaps|possibly|probably)\b(?=\s*(?:[,;]|$)))/i.exec(text.slice(head.length));
  return tidy(head + (doubt ? (doubt[1].startsWith(',') ? doubt[1] : ` ${doubt[1]}`) : ''));
}

/** True for a title that says only what kind of thing the object is: "Scarab", "Relief fragment". */
export function isGenericTitle(title: string): boolean {
  if (!title) return true;
  const words = title.split(/\s+/);
  if (words.length > 2 || /\d/.test(title)) return false;
  // A second word with a capital is a name: "Shabti Nauny".
  return !(words.length === 2 && /^[A-Z]/.test(words[1]));
}

/** The label: the title, or, where it is empty or generic, the object name with the date text. */
export function labelFor(o: Pick<ObjIn, 'title' | 'name' | 'dateText'>, kindLabel: string, before?: boolean): string {
  const title = tidyTitle(o.title);
  if (title && !isGenericTitle(title)) return title;
  const base = title || cap(nameHead(o.name)) || cap(kindLabel);
  const date = labelDate(o.dateText, before);
  return date && date.length <= 60 ? `${base}, ${date}` : base;
}

/** The parts of a findspot joined as a reader would say them: "From Egypt, Upper Egypt, Thebes, Deir el-Bahri". */
export function spotText(f: Findspot & { site?: string; sites?: string[] }): string {
  const parts: string[] = [];
  for (const p of [f.country, f.region, f.subregion, f.site, ...(f.sites ?? []), f.locale, f.locus, f.excavation]) {
    const t = tidy(p ?? '');
    // "Uncertain" and "Not Given" in a place field say that the museum does not know the place: they are no place.
    if (/^(?:uncertain|unknown|not given|not recorded|none)$/i.test(t)) continue;
    if (t && !parts.some((x) => x.toLowerCase() === t.toLowerCase())) parts.push(t);
  }
  if (parts.length === 0) return '';
  const type = tidy(f.type ?? '') || 'From';
  return `${type} ${parts.join(', ')}`;
}

/**
 * The edge that a statement of place gives: `made_in` for a place of making, `found_at` for a place of finding,
 * and none for a place where the object was only bought, used or shown ("Purchased in", "Used in", "Associated with").
 */
export function spotPredicate(type: string | undefined): 'found_at' | 'made_in' | undefined {
  const t = (type ?? '').toLowerCase();
  if (/purchased|acquired|bought|used|associated|depicted|issued/.test(t)) return undefined;
  // "Attributed to Egypt, Cairo": a scholar places the making of the thing there, and nobody found it there.
  if (/made in|country of origin|origin|manufactur|produced|minted|mint\b|attributed/.test(t)) return 'made_in';
  return 'found_at';
}

/** How sure the source is of the place: "probably", "possibly", "said to be", "near"; undefined when it does not hedge. */
export function spotCertainty(type: string | undefined): string | undefined {
  const t = (type ?? '').toLowerCase();
  const m = /\b(?:presumably|probably|possibly|said to be|perhaps|attributed|likely|not certain|uncertain|near)\b/.exec(t);
  if (m) return m[0] === 'not certain' ? 'uncertain' : m[0];
  return t.includes('?') ? 'possibly' : undefined;
}

/**
 * The doubt that the source writes inside the name of the place that was linked: "Thebes (not certain)",
 * "Saqqara ?", "Tomb TT 150 probably", "Tell el Amarna (or Malkata)", "Thebes (Near)". In the words of a spot
 * inside a site, "near" and "or" say where in the site the object lay, so there only a word of doubt counts, and
 * the mark "(Near)" or "(At Or Near)" that the Smithsonian sets behind a name.
 */
export function placeHedge(text: string | undefined, level: string): string | undefined {
  const t = (text ?? '').toLowerCase();
  const inner = level === 'tomb' || level === 'locale';
  const m = (inner ? /\b(?:presumably|probably|possibly|perhaps|likely|not certain|uncertain)\b/ : /\b(?:presumably|probably|possibly|said to be|perhaps|likely|not certain|uncertain|near)\b/).exec(t);
  if (m) return m[0] === 'not certain' ? 'uncertain' : m[0];
  if (/\((?:at or )?near\)/.test(t)) return 'near';
  if (t.includes('?')) return 'possibly';
  return !inner && /\bor\b/.test(t) ? 'possibly' : undefined;
}

/** One plain sentence from the fields of the source. Nothing is added that the source does not say. */
export function descFor(o: ObjIn, kindLabel: string): string {
  const own = plain(o.descText);
  if (own) return `${cap(clip(own, 300)).replace(/[.\s]+$/, '')}.`;
  const what = cap(nameHead(o.name) || kindLabel);
  const medium = plain(o.medium);
  // A long medium is a technical note ("Warp: S-spun linen. Wefts: …"); it stays in the facts and out of the sentence.
  const head = medium && medium.length <= 90 && !/[.:;]\s/.test(medium) ? `${what} (${lowerFirst(medium)})` : what;
  const when: string[] = [];
  for (const p of [o.period, o.dynasty, o.reign, labelDate(o.dateText)]) {
    const t = plain(p);
    if (!t || when.some((x) => x.toLowerCase().includes(t.toLowerCase()))) continue;
    // "Mamluk period" and then "Mamluk period (1250–1517), 14th century": the longer statement holds the shorter.
    for (let i = when.length - 1; i >= 0; i--) if (t.toLowerCase().includes(when[i].toLowerCase())) when.splice(i, 1);
    when.push(t);
  }
  const where = o.spot ? spotText({ ...o.spot, locus: undefined, excavation: undefined }) : '';
  const parts = [head, when.join(', '), where ? lowerFirst(where) : ''].filter(Boolean);
  // With no object name and nothing else from the source there is nothing to say: no sentence is better than
  // the bare word of the kind.
  if (!nameHead(o.name) && parts.length === 1) return '';
  return `${parts.join(', ').replace(/[.\s]+$/, '')}.`;
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh',
  'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth',
  'twenty-first', 'twenty-second', 'twenty-third', 'twenty-fourth', 'twenty-fifth', 'twenty-sixth', 'twenty-seventh',
  'twenty-eighth', 'twenty-ninth', 'thirtieth', 'thirty-first'];

const ORDINAL_WORD = '(?:(?:twenty-|thirty-)?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|thirtieth)';

/**
 * Dynasty numbers in the forms that museums write: "Dynasty 12–13" (the Met), "18th-19th Dynasty" (the Walters),
 * "Eighteenth Dynasty" (Penn). Numbers from 1 to 31 only: Penn's "Thirty-Third Dynasty" is its name for the
 * line of the Ptolemies, and it is no dynasty of the numbered list (it is not the Third Dynasty either).
 */
export function dynastyNumbers(text: string | undefined): number[] {
  if (!text) return [];
  const plain = dynastiesInText(text);
  if (plain.length) return plain.filter((n) => n >= 1);
  const range = (a: number, b: number) => (a >= 1 && b >= a && b <= 31 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : []);
  const m = /(\d{1,2})(?:st|nd|rd|th)(?:\s*(?:[-–]|to)\s*(\d{1,2})(?:st|nd|rd|th))?\s+dynast/i.exec(text);
  if (m) return range(Number(m[1]), Number(m[2] ?? m[1]));
  // A word is read whole: "Thirty-Third" is not "Third". Every dynasty that the text names is given.
  const out: number[] = [];
  const words = new RegExp(`(?<![a-z-])(${ORDINAL_WORD})(?![a-z-])(?:\\s*(?:[-–]|to|or)\\s*(${ORDINAL_WORD})(?![a-z-]))?\\s+dynast`, 'gi');
  for (const w of text.matchAll(words)) {
    const a = ORDINALS.indexOf(w[1].toLowerCase()) + 1;
    const b = w[2] ? ORDINALS.indexOf(w[2].toLowerCase()) + 1 : a;
    if (a < 1 || b < 1) continue;
    for (const n of b > a ? range(a, b) : [a]) if (!out.includes(n)) out.push(n);
  }
  return out;
}

/**
 * The terms of a list of period words that name a dynasty: "Eighteenth Dynasty", "Dynasty 12", "Thirty-Third
 * Dynasty". "Egyptian Predynastic Period", "Early Dynastic" and "Pre-1st Dynasty" are periods, and not dynasties.
 */
export function dynastyTerms(terms: string[]): string | undefined {
  const named = terms.filter((t) => /\bdynast(?:y|ies)\b/i.test(t) && !/^pre-|\bpredynastic\b|\bprotodynastic\b/i.test(t));
  return named.length ? [...new Set(named)].join(', ') : undefined;
}

// Words with which a museum says that an object is not of the time that its style shows.
const NOT_ANCIENT = /\b(?:modern|forger(?:y|ies)|fake|pastiche|imitation)\b/i;

/** "ca. 1340 BCE or early 20th century", "ca. 1380–1360 BCE (?); 20th century (?)": the museum doubts whether the piece is ancient. */
export const ancientOrModern = (text: string | undefined): boolean =>
  /\b(?:BCE|B\.?C\.?)/.test(text ?? '') && /\b(?:19|20)th\s?(?:-\s?\d+th\s?)?century|\bmodern\b/i.test(text ?? '') && /\?|\bor\b/.test(text ?? '');

/** Why a date was not taken whole: a refusal of `readSpan`, or an end that no period of the object reaches. */
type Refused = DateRefusal | 'end-against-period' | 'ancient-or-modern';

/**
 * The time of an object: its dates, what was refused, the chapters that its period words name, and the date words
 * that its label and its sentence (`shown`) and its fact "date" (`fact`) may state.
 */
export function datesOf(o: ObjIn): { span: Span; refused?: Refused; words: string[]; doubted: boolean; periodText: string; shown?: string; fact?: string } {
  const periodText = [o.period, o.periodWords, o.culture, o.dynasty].filter(Boolean).join('; ');
  // "Modern forgery", "Style of late Dynasty 18 but essentially modern": the period words describe a style.
  const doubted = NOT_ANCIENT.test(`${o.period ?? ''} ${o.dynasty ?? ''} ${o.dateText ?? ''}`);
  const words = doubted ? [] : periodChapters(periodText);
  const read = o.span ? { span: o.span, refused: undefined } : readSpan(o.dateText, o.begin, o.end, o.trustDates ?? 'text');
  const said = titleAgainstDate(o.title, read.span, /photograph|print|drawing|painting|postcard|negative|poster|book|model|replica|copy/i.test(`${o.name ?? ''} ${o.classification ?? ''} ${o.medium ?? ''}`));
  if (said) return { ...datesOf({ ...o, title: undefined, span: undefined, begin: undefined, end: undefined, dateText: `${labelDate(said)}, by the title of the source; its field for the date says ${o.dateText}`, trustDates: 'text' }), shown: labelDate(said) };
  const { span, refused } = read;
  const base = { span, words, doubted, periodText, fact: o.dateText };
  // A start before the common era and an end that the source does not say is in the common era, although every
  // period and dynasty that the museum names ended before 30 BCE: the sign of the end is a slip of the source
  // ("-664" and "332" for the Late Period). The tool does not guess the right year; it leaves the end out.
  const stated = [...words, ...dynastyNumbers(doubted ? undefined : o.dynasty ?? periodText).map((n) => chapterForDynasty(n)?.id).filter((id): id is string => !!id)];
  const ceStated = o.endEraStated ?? /(?<![a-z])(?:c\.?e\.?|a\.?d\.?)(?![a-z])/i.test(o.dateText ?? '');
  if (span.start && span.end && span.start.y < 0 && span.end.y > 0 && stated.length && !ceStated &&
    stated.every((id) => (CHAPTERS.find((c) => c.id === id)?.end ?? 9999) <= -30)) {
    // Date words that a tool of this museum wrote from the numbers ("664 BCE–332 CE") would state the slip as a
    // fact. The label says only the start then, and the fact gives the numbers as the source has them.
    const made = o.endEraStated !== undefined;
    const from = `${/^c\. /.test(o.dateText ?? '') ? 'c. ' : ''}${-span.start.y} BCE`;
    // The start is where a range begins that has no end now, and not the year of the object.
    return { ...base, span: { start: { ...span.start, note: 'or later' } }, refused: 'end-against-period', shown: made ? `from ${from}` : o.dateText, fact: made ? `${String(o.begin)} to ${String(o.end)}` : o.dateText };
  }
  // An end before the start, a year that has not come, a "year" of five digits: the fact keeps the words of the
  // source, and the label and the sentence state no date.
  // "ca. 1380–1360 BCE (?); 20th century (?)", "ca. 1340 BCE or early 20th century": the museum does not know whether the piece is ancient
  // or a modern imitation. No year of the two is given, and no chapter; the page tells the words of the museum.
  if (ancientOrModern(o.dateText)) return { ...base, span: {}, words: [], doubted: true, refused: 'ancient-or-modern' as const, shown: o.dateText };
  const broken = refused === 'order' || refused === 'future' || (refused === 'unread' && /(?<![\d,])\d{5,}(?![\d,])/.test(o.dateText ?? ''));
  return { ...base, ...(refused ? { refused } : {}), shown: broken ? undefined : o.dateText };
}

/**
 * The names that an object takes over from the Wikidata record that it replaces: its label, when the museum's is
 * another, and its names. On a later run the Wikidata record is gone, and the names come from the object's own
 * record of the run before. `s` is 1: the second source of the record.
 */
function namesOfTwin(label: string, owner: Owner | undefined, before: Rec | undefined): Name[] {
  const at = before?.src.findIndex((x) => x.id === 'source/wikidata') ?? -1;
  const list: Name[] = owner ? [{ t: owner.label, lang: 'en', type: 'variant' }, ...owner.names]
    : at > 0 ? (before?.names ?? []).filter((n) => n.s === at) : [];
  const out: Name[] = [];
  for (const n of list) {
    if (n.t.toLowerCase() === label.toLowerCase() || out.some((x) => x.t === n.t && x.lang === n.lang)) continue;
    out.push({ ...n, s: 1 });
  }
  return out;
}

type Stats = {
  read: number; written: number; skipped: Record<string, number>; kinds: Record<string, number>;
  flags: Record<string, number>; imp: Record<string, number>; labelsBuilt: number;
  pictures: { objectsWithPicture: number; mediaRecords: number; notUsable: number; licenceNoCopy: number; flaggedNotShown: number; veiled: number };
  /** What the picture review list changed: records left out, and flags given to or taken from a picture or an object. */
  review: { objectsDropped: number; picturesDropped: number; flagged: Record<string, number>; cleared: Record<string, number> };
  /**
   * `sameNumber`: an object of the Wikidata tool has the same holder and the same inventory number.
   * `duplicatesOfWikidataTool`: the Wikidata tool had made an object of the same entity; its id became an alias of
   * the museum's record. `besideMonument`: it had made a monument of it (the temple of Dendur, which stands in the
   * Met); both records stay and point to each other. `aliases`: former ids that the records carry.
   */
  wikidata: { given: number; sameNumber: number; duplicatesOfWikidataTool: number; besideMonument: number; heldByOtherRecord: number; aliases: number };
  /**
   * `none`: no record answers to the name. `ambiguous`: several do, and nothing tells them apart. `unsure`: only a
   * village or a hamlet of today's map answers, and the source does not confirm where it lies. `outside`: the
   * source names a country other than Egypt and Sudan. `several`: the source names several places.
   */
  findspot: { stated: number; linked: number; noEdge: number; byLevel: Record<string, number>; none: number; ambiguous: number; tooWide: number; unsure: number; outside: number; several: number; hedged: number; eitherOr: number };
  reign: { stated: number; linked: number; edges: number };
  dynasty: { stated: number; linked: number };
  /**
   * `textAgainstDate`: the period words name no chapter near the dates of the record, so the dates chose.
   * `dynastyAgainstDate`: the same for the chapter of the dynasty. `doubted`: the museum says "modern" or
   * "forgery" beside ancient dates, and no chapter was given.
   */
  period: { byText: number; byDynasty: number; byDate: number; none: number; textAgainstDate: number; dynastyAgainstDate: number; doubted: number };
  /**
   * `unread`: the date text holds a number, and no date was read from it with certainty. `order`: the end was
   * before the start. `future`: a year after the year of the run. `numbersAgainstText`: the numbers of the museum
   * had another era than its text, and the text was taken. `endAgainstPeriod`: the end was in the common era
   * although every period that the museum names ended before it; the end was left out. `ancientOrModern`: the museum doubts
   * whether the piece is ancient or modern, and no year was given.
   */
  dates: { withStart: number; withEnd: number; none: number; unread: number; order: number; future: number; numbersAgainstText: number; endAgainstPeriod: number; ancientOrModern: number };
};

/** What the object run needs of a record of another tool. */
type Owner = { id: string; q?: string; by: string; aliases: string[]; label: string; names: Name[]; src?: Src };

/**
 * The objects of one museum that have the same Wikidata id. The Met gives the id of one amulet to the amulet and to the
 * group that it belongs to; nothing says which of the two is meant.
 */
export function sharedEntities(objects: Rec[]): Rec[] {
  const byQ = new Map<string, Rec[]>();
  for (const r of objects) if (r.ext?.wikidata) byQ.set(r.ext.wikidata, [...(byQ.get(r.ext.wikidata) ?? []), r]);
  return [...byQ.values()].filter((l) => l.length > 1).flat();
}

export class ObjectRun {
  readonly def: SourceDef;
  private registry: Registry;
  private index: NameIndex;
  private wdOwner = new Map<string, Owner>();
  /** Objects of the Wikidata tool by "holder|inventory number". Two with one number: neither is taken. */
  private wdByNumber = new Map<string, Owner | null>();
  /** The records of this tool in the run before that had taken the place of a Wikidata record. */
  private former = new Map<string, Rec>();
  private probe: Map<string, Probe>;
  private failed: Set<string>;
  private kindLabels: Record<string, string[]>;
  private review: MediaReview;
  private chosen: Importance;
  /** The shards of each record, by id. */
  private shardOf = new Map<string, string>();
  private objects: Rec[] = [];
  private media: Rec[] = [];
  private seen = new Set<string>();
  private unlinkedSpots = new Map<string, number>();
  private ambiguousSpots = new Map<string, number>();
  private wideSpots = new Map<string, number>();
  private refusedDates = new Map<string, number>();
  private periodConflicts = new Map<string, number>();
  private unsureSpots = new Map<string, number>();
  private outsideSpots = new Map<string, number>();
  private severalSpots = new Map<string, number>();
  private linkedSpots = new Map<string, number>();
  private unlinkedReigns = new Map<string, number>();
  private duplicates: { mine: string; wikidata: string; duplicate: string }[] = [];
  private flagSamples: Record<string, string[]> = {};
  readonly stats: Stats = {
    read: 0, written: 0, skipped: {}, kinds: {}, flags: {}, imp: {}, labelsBuilt: 0,
    pictures: { objectsWithPicture: 0, mediaRecords: 0, notUsable: 0, licenceNoCopy: 0, flaggedNotShown: 0, veiled: 0 },
    review: { objectsDropped: 0, picturesDropped: 0, flagged: {}, cleared: {} },
    wikidata: { given: 0, sameNumber: 0, duplicatesOfWikidataTool: 0, besideMonument: 0, heldByOtherRecord: 0, aliases: 0 },
    findspot: { stated: 0, linked: 0, noEdge: 0, byLevel: {}, none: 0, ambiguous: 0, tooWide: 0, unsure: 0, outside: 0, several: 0, hedged: 0, eitherOr: 0 },
    reign: { stated: 0, linked: 0, edges: 0 },
    dynasty: { stated: 0, linked: 0 },
    period: { byText: 0, byDynasty: 0, byDate: 0, none: 0, textAgainstDate: 0, dynastyAgainstDate: 0, doubted: 0 },
    dates: { withStart: 0, withEnd: 0, none: 0, unread: 0, order: 0, future: 0, numbersAgainstText: 0, endAgainstPeriod: 0, ancientOrModern: 0 },
  };

  constructor(def: SourceDef, review: MediaReview = MediaReview.load(), chosen: Importance = Importance.load()) {
    this.def = def;
    this.review = review;
    this.chosen = chosen;
    // The tool's own records of the last run are left out, so the same ids come out again.
    const own = (r: Rec) => r.prov?.by === def.by;
    this.registry = Registry.load(own, { remember: true });
    const others: Rec[] = [];
    for (const r of allRecords()) {
      if (own(r)) {
        if (r.aliases?.length) this.former.set(r.id, r);
        continue;
      }
      const q = r.ext?.wikidata;
      const by = r.prov?.by ?? '';
      const owner: Owner = { id: r.id, q, by, aliases: r.aliases ?? [], label: r.label, names: r.names ?? [], src: r.src.find((x) => x.id === 'source/wikidata') };
      if (q && !this.wdOwner.has(q)) this.wdOwner.set(q, owner);
      if (q && by === 'ingest/wikidata' && r.id.startsWith('object/')) {
        const n = r.facts?.find((f) => f.k === 'inventory number')?.v;
        for (const e of r.rel ?? []) if (e[0] === 'held_by' && n) {
          const k = inventoryKey(e[1], String(n));
          this.wdByNumber.set(k, this.wdByNumber.has(k) ? null : owner);
        }
      }
      if (r.id.startsWith('place/') || r.id.startsWith('monument/') || r.id.startsWith('person/') || r.id.startsWith('state/')) others.push(r);
    }
    this.index = NameIndex.fromRecords(others);
    this.probe = loadProbe();
    this.failed = loadFailed();
    this.kindLabels = JSON.parse(readFileSync(join(ROOT, 'schema', 'kinds.json'), 'utf8')).kinds.object;
  }

  private skip(why: string): void {
    this.stats.skipped[why] = (this.stats.skipped[why] ?? 0) + 1;
  }

  private bump(m: Map<string, number>, k: string): void {
    m.set(k, (m.get(k) ?? 0) + 1);
  }

  /** Counts a record that a tool leaves out, with the reason. */
  leftOut(why: string): void {
    this.stats.read++;
    this.skip(why);
  }

  add(o: ObjIn): void {
    const { def, stats } = this;
    stats.read++;
    const slug = o.slug ?? slugify(o.sid);
    const part = `${def.key}-${slug}`;
    if (!slug || !isSlug(part)) return this.skip('no usable id');
    if (this.seen.has(part)) return this.skip('the id appears twice in the source');
    const kind = objectKind(o.kindText ?? { name: o.name, title: o.title, classification: o.classification });
    const kindLabel = this.kindLabels[kind]?.[0] ?? 'object';
    const when = datesOf(o);
    // The label and the sentence speak for the museum, so they state no date that was refused.
    const told: ObjIn = { ...o, dateText: when.shown };
    const label = labelFor(told, kindLabel, (when.span.end ?? when.span.start)?.y !== undefined && (when.span.end ?? when.span.start)!.y < 0);
    if (!label || !/[A-Za-z]/.test(label)) return this.skip('no English label');
    if (tidyTitle(o.title) !== label) stats.labelsBuilt++;

    // A record of another tool (not the Wikidata tool) with the same Wikidata id is the same object: no second record.
    const given = o.wikidata && /^Q\d+$/.test(o.wikidata) ? o.wikidata : undefined;
    // An object of the Wikidata tool at the same holder with the same inventory number is this object as well,
    // also when the museum gives no Wikidata id ("82.1972" at the Art Institute stood there twice) or the id of
    // another item (Wikidata has two items for the Metternich Stela, "50.85" at the Met).
    const holder = typeof def.holder === 'string' ? def.holder : def.holder(o);
    const numberKey = o.accession ? inventoryKey(holder, o.accession) : undefined;
    const sameNumber = numberKey ? this.wdByNumber.get(numberKey) ?? undefined : undefined;
    const before = this.former.get(`object/${part}`);
    const q = given ?? sameNumber?.q ?? before?.ext?.wikidata;
    const owner = q ? this.wdOwner.get(q) : undefined;
    if (given) stats.wikidata.given++;
    if (sameNumber) { stats.wikidata.sameNumber++; this.wdByNumber.delete(numberKey!); }
    if (owner && owner.by !== 'ingest/wikidata') {
      stats.wikidata.heldByOtherRecord++;
      return this.skip(`a record of ${owner.by || 'another tool'} has the same Wikidata id`);
    }
    this.seen.add(part);
    const id = this.registry.mint('object', [part], [`${def.key}:${o.sid}`]);
    // The picture review list leaves the record out: no object and no picture of it.
    if (this.review.dropped(id) !== undefined) {
      stats.review.objectsDropped++;
      return this.skip('left out by the picture review list');
    }
    // The former ids of this record are kept for good: they are old addresses of its page.
    const aliases = new Set(this.registry.aliasesOf(id));
    // The Wikidata tool made a record of the same entity. An object is this object: the museum's own record takes
    // its place, the next run of the Wikidata tool leaves its own out, and its id stays as an alias. A monument
    // that stands in a museum (the temple of Dendur) is a monument all the same: a visitor looks for it among the
    // temples. It keeps its record and its Wikidata id, and the two records point to each other.
    const twin = owner && !owner.id.startsWith('object/') ? owner.id : undefined;
    if (twin) stats.wikidata.besideMonument++;
    const replaced = [...new Set([twin ? undefined : owner, sameNumber])].filter((x): x is Owner => !!x && x.id !== twin);
    for (const w of replaced) {
      stats.wikidata.duplicatesOfWikidataTool++;
      this.duplicates.push({ mine: id, wikidata: w.q!, duplicate: w.id });
      for (const a of [w.id, ...w.aliases]) aliases.add(a);
    }
    aliases.delete(id);
    stats.wikidata.aliases += aliases.size;

    const src: Src[] = [{ id: def.source, loc: o.sid, url: o.url, ...(def.at ? { at: def.at } : {}) }, ...(o.moreSrc ?? [])];
    // The names under which the object stood before stay with it, with their source: a visitor who knows the
    // "Metternich Stela" does not know the title of the museum, "Magical Stela (Cippus of Horus)".
    // Their source stands after the further places of `moreSrc`.
    const names = namesOfTwin(label, replaced[0], before).map((n) => ({ ...n, s: src.length }));
    if (names.length) src.push((replaced[0]?.src ?? before?.src.find((x) => x.id === 'source/wikidata'))!);
    const prov = { by: def.by, v: 1 };

    // The pictures that could be shown: usable, with a licence that allows copying, and not left out by the list.
    type Usable = { im: ImageIn; mid: string; p: Probe & { ow: number; oh: number }; cls: string; exact?: { name: string; url: string } };
    const usable: Usable[] = [];
    for (const im of o.images ?? []) {
      const mid = `media/${im.base.replace('/', '-')}`;
      if (this.review.dropped(mid) !== undefined) { stats.review.picturesDropped++; continue; }
      const p = this.probe.get(im.base);
      if (!p || p.err || !p.ow || !p.oh || Math.max(p.ow, p.oh) < MIN_SIDE || this.failed.has(im.base)) { stats.pictures.notUsable++; continue; }
      const lic = normaliseLicence(im.licence);
      if (!lic.copy) { stats.pictures.licenceNoCopy++; continue; }
      // CC BY and CC BY-SA have several versions, and each has its own text. The caption names the exact one, with
      // the address of that version. A picture whose source does not say which version is not copied.
      const versioned = lic.cls === 'cc-by' || lic.cls === 'cc-by-sa';
      if (versioned && !lic.version) { stats.pictures.licenceNoCopy++; continue; }
      const exact = versioned
        ? { name: `CC ${lic.cls === 'cc-by' ? 'BY' : 'BY-SA'} ${lic.version}`, url: `https://creativecommons.org/licenses/${lic.cls === 'cc-by' ? 'by' : 'by-sa'}/${lic.version}/` }
        : undefined;
      usable.push({ im, mid, p: p as Usable['p'], cls: lic.cls, exact });
    }

    // The flags: first by the words, then by the picture review list.
    const flagText = { name: o.name, title: o.title, medium: o.medium, desc: o.about };
    const flagWords = flagsFor(flagText);
    if (!flagWords.includes('prophet-depiction') && (o.subjects ?? []).some((t) => isProphetDepiction({ title: t }))) flagWords.push('prophet-depiction');
    // The caption of a print or of a photograph names what the picture shows.
    if (!flagWords.includes('human-remains') && (o.captions ?? []).some((c) => isHumanRemainsCaption(c))) flagWords.unshift('human-remains');
    // An object of the kind "mummy" with a picture is veiled, unless its words say that it is not the body of a
    // person. Where the words do not say and the picture shows no body, the list clears it.
    if (!flagWords.includes('human-remains') && usable.length && (kind === 'mummy' || kind === 'human-remains') && !saysNotHumanMummy(flagText)) flagWords.unshift('human-remains');
    const reviewed = this.review.flagsOf(id, flagWords, usable.map((u) => u.mid));
    const flags = reviewed.object;
    const count = (before: string[], after: string[]) => {
      for (const f of after) if (!before.includes(f)) stats.review.flagged[f] = (stats.review.flagged[f] ?? 0) + 1;
      for (const f of before) if (!after.includes(f)) stats.review.cleared[f] = (stats.review.cleared[f] ?? 0) + 1;
    };
    if (usable.length) for (const u of usable) count(flagWords, reviewed.media.get(u.mid)!);
    else count(flagWords, flags);
    for (const f of flags) {
      stats.flags[f] = (stats.flags[f] ?? 0) + 1;
      (this.flagSamples[f] ??= []).push(`${id} | ${label}${o.name && o.name !== label ? ` | ${clip(tidy(o.name), 60)}` : ''}${o.medium ? ` | ${clip(tidy(o.medium), 50)}` : ''}`);
    }

    // The time of the object, read before the label.
    const { span, words, doubted, periodText } = when;
    if (when.refused === 'numbers-against-text') stats.dates.numbersAgainstText++;
    else if (when.refused) {
      stats.dates[when.refused === 'end-against-period' ? 'endAgainstPeriod' : when.refused === 'ancient-or-modern' ? 'ancientOrModern' : when.refused]++;
      this.bump(this.refusedDates, `${when.refused}: ${tidy(o.dateText ?? '') || `${String(o.begin)} to ${String(o.end)}`}${when.refused === 'end-against-period' ? ` | ${tidy(o.period ?? '')}` : ''}`);
    }
    if (span.start) stats.dates.withStart++;
    if (span.end) stats.dates.withEnd++;
    if (!span.start && !span.end) stats.dates.none++;

    // Edges.
    const rel: Rel[] = [['held_by', holder, { s: 0 }]];
    if (twin) rel.push(['same_as', twin, { s: 0 }]);
    const dynasties = doubted ? [] : dynastyNumbers(o.dynasty).length ? dynastyNumbers(o.dynasty) : dynastyNumbers(periodText);
    // The years by which a chapter is tested: both ends, or the one year of a record that has one. A bound
    // ("after 600 CE") is no such year.
    const one = span.start ?? span.end;
    const years: [number, number] | undefined = span.start && span.end ? [span.start.y, span.end.y] : one && !one.note ? [one.y, one.y] : undefined;
    // A chapter that the period words name is taken when it comes near the dates of the record. Where the words
    // and the dates are far apart, the dates decide: they are what the page of the object states.
    let named = words;
    if (years && named.length) {
      named = named.filter((id) => chapterNear(id, years[0], years[1]));
      if (named.length === 0) { stats.period.textAgainstDate++; this.bump(this.periodConflicts, `${tidy(periodText)} | ${tidy(o.dateText ?? '')}`); }
    }
    named = named.slice(0, 3);
    if (named.length) {
      stats.period.byText++;
      for (const c of named) rel.push(['in_period', c, { s: 0, by: 'text', ...(o.periodCert ? { cert: o.periodCert } : {}) }]);
    } else {
      let byDyn = dynasties.length ? chapterForDynasty(dynasties[0]) : undefined;
      // The first dynasties: the chronologies of the museums differ by up to two centuries, and the dynasty decides.
      if (byDyn && years && !chapterNear(byDyn.id, years[0], years[1], dynasties[0]! <= 3 ? 200 : 60)) { stats.period.dynastyAgainstDate++; byDyn = undefined; }
      const y = years ? midYear(span) : undefined;
      let byYear = y !== undefined ? chapterForYear(y) : undefined;
      // "New Kingdom or modern": the museum itself doubts the ancient date, so no ancient chapter is given.
      if (doubted && byYear && y !== undefined && y < 1500) { byYear = undefined; stats.period.doubted++; }
      if (byDyn) { stats.period.byDynasty++; rel.push(['in_period', byDyn.id, { s: 0, by: 'dynasty' }]); }
      else if (byYear) { stats.period.byDate++; rel.push(['in_period', byYear.id, { s: 0, by: 'date' }]); }
      else stats.period.none++;
    }
    if (dynasties.length) {
      stats.dynasty.stated++;
      const ids = dynasties.length <= 2 ? dynasties.map((n) => this.index.dynasty(n)).filter((x): x is string => !!x) : [];
      if (ids.length) stats.dynasty.linked++;
      for (const d of ids) rel.push(['under_state', d, { s: 0 }]);
    }
    if (o.reign && tidy(o.reign)) {
      stats.reign.stated++;
      const r = reignNames(o.reign);
      let any = false;
      for (const n of r.names) {
        // Two kings are called Aya: the one of Dynasty 13 is Merneferre Aya.
        const a = resolveRuler(this.index, /^Aya?$/.test(n) && dynasties[0] === 13 ? 'Merneferre Aya' : n);
        if (a.id) {
          any = true;
          stats.reign.edges++;
          if (!rel.some((e) => e[0] === 'in_reign_of' && e[1] === a.id)) rel.push(['in_reign_of', a.id, { s: 0, ...(r.uncertain || when.refused === 'ancient-or-modern' ? { cert: 'uncertain' } : {}) }]);
        } else this.bump(this.unlinkedReigns, `${n}${a.why === 'ambiguous' ? ' (ambiguous)' : ''}`);
      }
      if (r.names.length === 0) this.bump(this.unlinkedReigns, `[no name read] ${tidy(o.reign)}`);
      if (any) stats.reign.linked++;
    }
    for (const r of o.rulers ?? []) {
      if (!this.index.kindOf(r.id)) throw new Error(`${id}: there is no record ${r.id} for its ruler`);
      if (rel.some((e) => e[0] === 'in_reign_of' && e[1] === r.id)) continue;
      stats.reign.edges++;
      rel.push(['in_reign_of', r.id, { s: 0, ...(r.cert ? { cert: r.cert } : {}) }]);
    }
    for (const place of o.shows ?? []) {
      if (!this.index.kindOf(place)) throw new Error(`${id}: there is no record ${place} for what it shows`);
      rel.push(['depicts', place, { s: 0, by: 'title' }]);
    }
    let hasSpot = false;
    if (o.spot) {
      const a = resolveFindspot(this.index, o.spot);
      const type = tidy(o.spot.type ?? '').toLowerCase();
      if (a) {
        stats.findspot.stated++;
        if (a.id !== undefined) {
          hasSpot = true;
          stats.findspot.linked++;
          stats.findspot.byLevel[a.level] = (stats.findspot.byLevel[a.level] ?? 0) + 1;
          this.bump(this.linkedSpots, `${a.via} → ${a.id} (${a.level})`);
          const pred = spotPredicate(type);
          // The doubt of the source: in the words before the place ("Probably from"), or inside the name that was linked.
          const cert = spotCertainty(type) ?? placeHedge(a.from, a.level) ?? (a.or?.length ? 'possibly' : undefined);
          if (pred) {
            rel.push([pred, a.id, { s: 0, by: a.level, ...(cert ? { cert } : {}) }]);
            if (cert) stats.findspot.hedged++;
            // "Ballas (uncertain), Naqada (uncertain)": the source names two places and is sure of neither.
            for (const o of a.or ?? []) if (!rel.some((e) => e[0] === pred && e[1] === o.id)) rel.push([pred, o.id, { s: 0, by: a.level, cert: cert ?? 'possibly' }]);
            if (a.or?.length) stats.findspot.eitherOr++;
          } else stats.findspot.noEdge++;
        } else if (a.why === 'too-wide') {
          stats.findspot.tooWide++;
          this.bump(this.wideSpots, a.tried);
        } else if (a.why === 'outside') {
          stats.findspot.outside++;
          this.bump(this.outsideSpots, a.tried);
        } else {
          hasSpot = true;
          if (a.why === 'ambiguous') { stats.findspot.ambiguous++; this.bump(this.ambiguousSpots, a.tried); }
          else if (a.why === 'unsure') { stats.findspot.unsure++; this.bump(this.unsureSpots, a.tried); }
          else if (a.why === 'several') { stats.findspot.several++; this.bump(this.severalSpots, a.tried); }
          else { stats.findspot.none++; this.bump(this.unlinkedSpots, a.tried); }
        }
      }
    }

    // Facts, each with the source.
    const facts: Fact[] = [];
    const fact = (k: string, v: string | undefined, max = 1200) => {
      const t = plain(v);
      if (t) facts.push({ k, v: clip(t, max), s: 0 });
    };
    fact('object name', o.name);
    fact('date', when.fact);
    fact('period', o.period);
    fact('dynasty', o.dynasty);
    fact('reign', o.reign);
    fact('culture', o.culture);
    fact('medium', o.medium);
    fact('dimensions', o.dimensions);
    fact('maker', o.maker);
    fact('classification', o.classification);
    fact('accession number', o.accession);
    fact('credit line', o.creditLine);
    fact('provenance', o.provenance, 2000);
    // The place in the words of the source, whole: the link above may be wider than these words, or left out.
    if (o.spot) fact('place', spotText(o.spot), 600);
    for (const f of o.moreFacts ?? []) if (tidy(String(f.v))) facts.push({ ...f, s: 0 });

    rel.push(...exampleEdges({ kind, label, names, desc: descFor(told, kindLabel), facts, ...span }, (x) => this.registry.has(x)));

    // Pictures. Each has its own flags: the list may flag or clear one picture of an object.
    const img: string[] = [];
    for (const { im, mid, p, cls, exact } of usable) {
      const mflags = reviewed.media.get(mid)!;
      const hidden = mflags.includes('prophet-depiction');
      const holderName = typeof def.creditName === 'string' ? def.creditName : def.creditName(o);
      // A credit line of two gifts comes in two lines; in a caption it is one line.
      const credit = im.credit ?? [holderName, tidy(o.creditLine ?? '').replace(/\s*\n\s*/g, '; ')].filter(Boolean).join(', ');
      const head = nameHead(o.name);
      const alt = head && !label.toLowerCase().includes(head.toLowerCase()) ? `${cap(head)}: ${label}` : label;
      this.shardOf.set(mid, o.shard ?? def.key);
      this.media.push({
        id: mid, kind: 'image', label: clip(label, 90), desc: clip(alt, 240),
        rel: [['depicts', id, { s: 0 }]],
        ...(exact ? { facts: [{ k: 'licence', v: exact.name, s: 0 }] } : {}),
        // A picture that must not be shown has no `file`: nothing can show it by mistake. Its base is kept so
        // that the check can prove that no file of it is in the packs.
        ...(hidden ? { x: { base: im.base, ...(exact ? { licence_url: exact.url } : {}) } }
          : { file: { base: im.base, w: widthsFor(p.ow), ow: p.ow, oh: p.oh, fmt: FORMAT }, ...(exact ? { x: { licence_url: exact.url } } : {}) }),
        lic: cls, credit, page: o.url,
        // The record of a hidden picture gives the page of the holder and not the address of the picture file:
        // the museum does not hand out what it does not show (decision D134).
        src: [{ id: def.source, loc: o.sid, url: hidden ? o.url : im.url ?? o.url, ...(def.at ? { at: def.at } : {}) }],
        prov, ...(mflags.length ? { flags: mflags } : {}),
      });
      stats.pictures.mediaRecords++;
      if (hidden) stats.pictures.flaggedNotShown++;
      else {
        img.push(mid);
        if (mflags.includes('human-remains')) stats.pictures.veiled++;
      }
    }
    // The tool's own media, such as a 3D model. The figure of a prophet is not shown as a shape either.
    if (!flags.includes('prophet-depiction')) for (const make of o.ownMedia ?? []) {
      const m = make(id);
      this.shardOf.set(m.id, o.shard ?? def.key);
      this.media.push(m);
      stats.pictures.mediaRecords++;
      img.push(m.id);
    }
    if (img.length) stats.pictures.objectsWithPicture++;

    const imp = this.chosen.of(id) ?? importanceByRule({ highlight: o.highlight, picture: img.length > 0, spot: hasSpot, minor: o.minor });
    stats.imp[imp] = (stats.imp[imp] ?? 0) + 1;
    stats.kinds[kind] = (stats.kinds[kind] ?? 0) + 1;
    // The words of the source are kept; the fields that only steer the resolver are not.
    const { regionIs: _r, at: _a, eitherOr: _e, ...said } = o.spot ?? {};
    const spot = o.spot ? { ...said, text: spotText(o.spot) } : undefined;
    const x = { ...(o.x ?? {}), ...(spot && spot.text ? { findspot: spot } : {}) };
    this.shardOf.set(id, o.shard ?? def.key);
    this.objects.push({
      id, kind, label, ...(names.length ? { names } : {}), ...(descFor(told, kindLabel) ? { desc: descFor(told, kindLabel) } : {}),
      ...span, rel, facts,
      ext: { [def.key]: o.sid, ...(q && !twin ? { wikidata: q } : {}) },
      ...(img.length ? { img } : {}),
      ...(Object.keys(x).length ? { x } : {}),
      src, prov, imp, ...(flags.length ? { flags } : {}), ...(aliases.size ? { aliases: [...aliases].sort() } : {}),
    });
    stats.written++;
  }

  /** Writes the shards and the work files, and prints the counts. */
  finish(): Stats {
    const { def, stats } = this;
    // An entry of the list that met no record of this source is a slip of the hand, or a record that a rule now
    // leaves out. A wrong id in `flag` or `drop` would show what must not be shown, so nothing is written.
    const unused = this.review.unused(def.key);
    if (unused.length) {
      throw new Error(`The picture review list names ${unused.length} records that the ${def.key} run did not meet. Correct the list:\n` +
        unused.map((e) => `  ${e.file}: ${e.list} ${e.id}`).join('\n'));
    }
    const twice = sharedEntities(this.objects);
    for (const r of twice) delete r.ext!.wikidata;
    if (twice.length) console.log(`${def.key}: ${twice.length} objects share a Wikidata id with another object of the museum, and none of them keeps it: ${twice.map((r) => r.id).join(', ')}`);
    const lost = this.chosen.unused(def.key);
    if (lost.length) throw new Error(`${IMPORTANCE_FILE} names ${lost.length} objects that the ${def.key} run did not write: ${lost.join(', ')}`);
    for (const key of new Set([def.key, ...this.shardOf.values()])) {
      const mine = (r: Rec) => this.shardOf.get(r.id) === key;
      writeShards('object', key, this.objects.filter(mine));
      const media = this.media.filter(mine);
      if (media.length) { writeShards('media', key, media); continue; }
      // No pictures: no empty shard is left behind.
      const dir = join(DATA, 'media');
      try {
        for (const f of readdirSync(dir)) if (new RegExp(`^${key}-\\d\\d\\.jsonl$`).test(f)) rmSync(join(dir, f));
      } catch { /* the folder does not exist yet */ }
    }
    const out = join(WORK, 'objects');
    mkdirSync(out, { recursive: true });
    const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    writeFileSync(join(out, `${def.key}-stats.json`), JSON.stringify({
      ...stats,
      unlinkedFindspots: top(this.unlinkedSpots), ambiguousFindspots: top(this.ambiguousSpots),
      tooWideFindspots: top(this.wideSpots), linkedFindspots: top(this.linkedSpots),
      unsureFindspots: top(this.unsureSpots), outsideFindspots: top(this.outsideSpots), severalFindspots: top(this.severalSpots),
      refusedDates: top(this.refusedDates), periodAgainstDate: top(this.periodConflicts),
      unlinkedReigns: top(this.unlinkedReigns), wikidataDuplicates: this.duplicates,
      flagSamples: this.flagSamples,
    }, null, 1));
    console.log(`${def.key}: read ${stats.read}, written ${stats.written}, pictures ${stats.pictures.mediaRecords}, ` +
      `findspots linked ${stats.findspot.linked} of ${stats.findspot.stated}, flags ${JSON.stringify(stats.flags)}, ` +
      `review list ${JSON.stringify(stats.review)}, ` +
      `skipped ${JSON.stringify(stats.skipped)}`);
    return stats;
  }
}
