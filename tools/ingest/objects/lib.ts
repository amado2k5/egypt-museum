// The shared part of the object ingest tools. Each tool maps the records of one museum to `ObjIn` and hands them
// to an `ObjectRun`, which builds the object records and their media records, links them, and writes the shards
// and the work files.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chapterForDynasty, chapterForYear, chaptersInText, dynastiesInText } from '../lib/chronology.ts';
import { flagsFor, isHumanRemainsCaption, isProphetDepiction, saysNotHumanMummy } from '../lib/flags.ts';
import { allRecords, tidy, writeShards } from '../lib/jsonl.ts';
import { normaliseLicence } from '../lib/licence.ts';
import { MediaReview } from '../lib/media-review.ts';
import { midYear, spanFromSource } from '../lib/object-date.ts';
import { objectKind } from '../lib/object-kind.ts';
import { DATA, ROOT, WORK } from '../lib/paths.ts';
import { Registry } from '../lib/registry.ts';
import { NameIndex, reignNames, resolveFindspot, resolveRuler, type Findspot } from '../lib/resolve.ts';
import { isSlug, slugify } from '../lib/slug.ts';
import type { Fact, Rec, Rel } from '../lib/types.ts';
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
  kindText?: { name?: string; title?: string; classification?: string };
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
  period?: string;
  dynasty?: string;
  reign?: string;
  culture?: string;
  dimensions?: string;
  accession?: string;
  creditLine?: string;
  provenance?: string;
  maker?: string;
  spot?: Findspot & { site?: string };
  highlight?: boolean;
  images?: ImageIn[];
  moreFacts?: Fact[];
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

/** Cuts a text at a word, with a mark that it was cut. */
export function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const at = cut.lastIndexOf(' ');
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:.(-]+$/, '')}…`;
}

/** A title as a label: one line, no full stop at the end, no wrapping quotes or square brackets. */
export function tidyTitle(title: string | undefined): string {
  let t = tidy((title ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
  t = t.replace(/\s+([,;.])/g, '$1').replace(/\.$/, '').replace(/^\[(.*)\]$/, '$1').replace(/^"(.*)"$/, '$1').trim();
  return clip(t, 180);
}

/** The first term of an object name: "Shabti, worker, Nauny" gives "Shabti". */
export function nameHead(name: string | undefined): string {
  return tidy((name ?? '').split(/[,;(]/)[0]);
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
export function labelFor(o: Pick<ObjIn, 'title' | 'name' | 'dateText'>, kindLabel: string): string {
  const title = tidyTitle(o.title);
  if (title && !isGenericTitle(title)) return title;
  const base = title || cap(nameHead(o.name)) || cap(kindLabel);
  const date = tidy(o.dateText ?? '');
  return date && date.length <= 60 ? `${base}, ${date}` : base;
}

/** The parts of a findspot joined as a reader would say them: "From Egypt, Upper Egypt, Thebes, Deir el-Bahri". */
export function spotText(f: Findspot & { site?: string }): string {
  const parts: string[] = [];
  for (const p of [f.country, f.region, f.subregion, f.site, f.locale, f.locus, f.excavation]) {
    const t = tidy(p ?? '');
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
  if (/made in|country of origin|origin|manufactur|produced|minted|mint\b/.test(t)) return 'made_in';
  return 'found_at';
}

/** How sure the source is of the place: "probably", "possibly", "said to be", "near"; undefined when it does not hedge. */
export function spotCertainty(type: string | undefined): string | undefined {
  const t = (type ?? '').toLowerCase();
  const m = /probably|possibly|said to be|perhaps|attributed|near/.exec(t);
  if (m) return m[0];
  return t.includes('?') ? 'possibly' : undefined;
}

/** One plain sentence from the fields of the source. Nothing is added that the source does not say. */
export function descFor(o: ObjIn, kindLabel: string): string {
  const own = tidy(o.descText ?? '');
  if (own) return `${cap(clip(own, 300)).replace(/[.\s]+$/, '')}.`;
  const what = cap(nameHead(o.name) || kindLabel);
  const medium = tidy(o.medium ?? '');
  // A long medium is a technical note ("Warp: S-spun linen. Wefts: …"); it stays in the facts and out of the sentence.
  const head = medium && medium.length <= 90 && !/[.:;]\s/.test(medium) ? `${what} (${lowerFirst(medium)})` : what;
  const when: string[] = [];
  for (const p of [o.period, o.dynasty, o.reign, o.dateText]) {
    const t = tidy(p ?? '');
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

/**
 * Dynasty numbers in the forms that museums write: "Dynasty 12–13" (the Met), "18th-19th Dynasty" (the Walters),
 * "Eighteenth Dynasty" (Penn). Numbers from 1 to 31 only.
 */
export function dynastyNumbers(text: string | undefined): number[] {
  if (!text) return [];
  const plain = dynastiesInText(text);
  if (plain.length) return plain.filter((n) => n >= 1);
  const range = (a: number, b: number) => (a >= 1 && b >= a && b <= 31 ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : []);
  const m = /(\d{1,2})(?:st|nd|rd|th)(?:\s*(?:[-–]|to)\s*(\d{1,2})(?:st|nd|rd|th))?\s+dynast/i.exec(text);
  if (m) return range(Number(m[1]), Number(m[2] ?? m[1]));
  const words = [...text.toLowerCase().matchAll(/\b((?:twenty-|thirty-)?[a-z]+)(?=(?:\s*(?:[-–]|to|or)\s*(?:twenty-|thirty-)?[a-z]+)?\s+dynast)/g)]
    .map((w) => ORDINALS.indexOf(w[1]) + 1).filter((n) => n > 0);
  const second = /\b(?:[-–]|to|or)\s*((?:twenty-|thirty-)?[a-z]+)\s+dynast/i.exec(text.toLowerCase());
  const last = second ? ORDINALS.indexOf(second[1]) + 1 : 0;
  if (words.length && last > words[0]) return range(words[0], last);
  if (words.length) return [words[0]];
  return last > 0 ? [last] : [];
}

type Stats = {
  read: number; written: number; skipped: Record<string, number>; kinds: Record<string, number>;
  flags: Record<string, number>; imp: Record<string, number>; labelsBuilt: number;
  pictures: { objectsWithPicture: number; mediaRecords: number; notUsable: number; licenceNoCopy: number; flaggedNotShown: number; veiled: number };
  /** What the picture review list changed: records left out, and flags given to or taken from a picture or an object. */
  review: { objectsDropped: number; picturesDropped: number; flagged: Record<string, number>; cleared: Record<string, number> };
  wikidata: { given: number; duplicatesOfWikidataTool: number; heldByOtherRecord: number };
  findspot: { stated: number; linked: number; noEdge: number; byLevel: Record<string, number>; none: number; ambiguous: number; tooWide: number };
  reign: { stated: number; linked: number; edges: number };
  dynasty: { stated: number; linked: number };
  period: { byText: number; byDynasty: number; byDate: number; none: number };
  dates: { withStart: number; withEnd: number; none: number };
};

export class ObjectRun {
  readonly def: SourceDef;
  private registry: Registry;
  private index: NameIndex;
  private wdOwner = new Map<string, { id: string; by: string }>();
  private probe: Map<string, Probe>;
  private failed: Set<string>;
  private kindLabels: Record<string, string[]>;
  private review: MediaReview;
  private objects: Rec[] = [];
  private media: Rec[] = [];
  private seen = new Set<string>();
  private unlinkedSpots = new Map<string, number>();
  private ambiguousSpots = new Map<string, number>();
  private wideSpots = new Map<string, number>();
  private linkedSpots = new Map<string, number>();
  private unlinkedReigns = new Map<string, number>();
  private duplicates: { mine: string; wikidata: string; duplicate: string }[] = [];
  private flagSamples: Record<string, string[]> = {};
  readonly stats: Stats = {
    read: 0, written: 0, skipped: {}, kinds: {}, flags: {}, imp: {}, labelsBuilt: 0,
    pictures: { objectsWithPicture: 0, mediaRecords: 0, notUsable: 0, licenceNoCopy: 0, flaggedNotShown: 0, veiled: 0 },
    review: { objectsDropped: 0, picturesDropped: 0, flagged: {}, cleared: {} },
    wikidata: { given: 0, duplicatesOfWikidataTool: 0, heldByOtherRecord: 0 },
    findspot: { stated: 0, linked: 0, noEdge: 0, byLevel: {}, none: 0, ambiguous: 0, tooWide: 0 },
    reign: { stated: 0, linked: 0, edges: 0 },
    dynasty: { stated: 0, linked: 0 },
    period: { byText: 0, byDynasty: 0, byDate: 0, none: 0 },
    dates: { withStart: 0, withEnd: 0, none: 0 },
  };

  constructor(def: SourceDef, review: MediaReview = MediaReview.load()) {
    this.def = def;
    this.review = review;
    // The tool's own records of the last run are left out, so the same ids come out again.
    const own = (r: Rec) => r.prov?.by === def.by;
    this.registry = Registry.load(own);
    const others: Rec[] = [];
    for (const r of allRecords()) {
      if (own(r)) continue;
      const q = r.ext?.wikidata;
      if (q && !this.wdOwner.has(q)) this.wdOwner.set(q, { id: r.id, by: r.prov?.by ?? '' });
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
    const label = labelFor(o, kindLabel);
    if (!label || !/[A-Za-z]/.test(label)) return this.skip('no English label');
    if (tidyTitle(o.title) !== label) stats.labelsBuilt++;

    // A record of another tool (not the Wikidata tool) with the same Wikidata id is the same object: no second record.
    const q = o.wikidata && /^Q\d+$/.test(o.wikidata) ? o.wikidata : undefined;
    const owner = q ? this.wdOwner.get(q) : undefined;
    if (q) stats.wikidata.given++;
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
    if (owner) {
      stats.wikidata.duplicatesOfWikidataTool++;
      this.duplicates.push({ mine: id, wikidata: q!, duplicate: owner.id });
    }

    const src = [{ id: def.source, loc: o.sid, url: o.url, ...(def.at ? { at: def.at } : {}) }];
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
    const words = flagsFor(flagText);
    if (!words.includes('prophet-depiction') && (o.subjects ?? []).some((t) => isProphetDepiction({ title: t }))) words.push('prophet-depiction');
    // The caption of a print or of a photograph names what the picture shows.
    if (!words.includes('human-remains') && (o.captions ?? []).some((c) => isHumanRemainsCaption(c))) words.unshift('human-remains');
    // An object of the kind "mummy" with a picture is veiled, unless its words say that it is not the body of a
    // person. Where the words do not say and the picture shows no body, the list clears it.
    if (!words.includes('human-remains') && usable.length && (kind === 'mummy' || kind === 'human-remains') && !saysNotHumanMummy(flagText)) words.unshift('human-remains');
    const reviewed = this.review.flagsOf(id, words, usable.map((u) => u.mid));
    const flags = reviewed.object;
    const count = (before: string[], after: string[]) => {
      for (const f of after) if (!before.includes(f)) stats.review.flagged[f] = (stats.review.flagged[f] ?? 0) + 1;
      for (const f of before) if (!after.includes(f)) stats.review.cleared[f] = (stats.review.cleared[f] ?? 0) + 1;
    };
    if (usable.length) for (const u of usable) count(words, reviewed.media.get(u.mid)!);
    else count(words, flags);
    for (const f of flags) {
      stats.flags[f] = (stats.flags[f] ?? 0) + 1;
      (this.flagSamples[f] ??= []).push(`${id} | ${label}${o.name && o.name !== label ? ` | ${clip(tidy(o.name), 60)}` : ''}${o.medium ? ` | ${clip(tidy(o.medium), 50)}` : ''}`);
    }

    // Dates.
    const span = spanFromSource(o.dateText, o.begin, o.end, o.trustDates ?? 'text');
    if (span.start) stats.dates.withStart++;
    if (span.end) stats.dates.withEnd++;
    if (!span.start && !span.end) stats.dates.none++;

    // Edges.
    const holder = typeof def.holder === 'string' ? def.holder : def.holder(o);
    const rel: Rel[] = [['held_by', holder, { s: 0 }]];
    const periodText = [o.period, o.culture, o.dynasty].filter(Boolean).join('; ');
    const dynasties = dynastyNumbers(o.dynasty).length ? dynastyNumbers(o.dynasty) : dynastyNumbers(periodText);
    const named = chaptersInText(periodText).slice(0, 3);
    if (named.length) {
      stats.period.byText++;
      for (const c of named) rel.push(['in_period', c, { s: 0, by: 'text' }]);
    } else {
      const byDyn = dynasties.length ? chapterForDynasty(dynasties[0]) : undefined;
      const y = midYear(span);
      const byYear = y !== undefined ? chapterForYear(y) : undefined;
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
        const a = resolveRuler(this.index, n);
        if (a.id) {
          any = true;
          stats.reign.edges++;
          if (!rel.some((e) => e[0] === 'in_reign_of' && e[1] === a.id)) rel.push(['in_reign_of', a.id, { s: 0, ...(r.uncertain ? { cert: 'uncertain' } : {}) }]);
        } else this.bump(this.unlinkedReigns, `${n}${a.why === 'ambiguous' ? ' (ambiguous)' : ''}`);
      }
      if (r.names.length === 0) this.bump(this.unlinkedReigns, `[no name read] ${tidy(o.reign)}`);
      if (any) stats.reign.linked++;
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
          const cert = spotCertainty(type);
          if (pred) rel.push([pred, a.id, { s: 0, by: a.level, ...(cert ? { cert } : {}) }]);
          else stats.findspot.noEdge++;
        } else if (a.why === 'too-wide') {
          stats.findspot.tooWide++;
          this.bump(this.wideSpots, a.tried);
        } else {
          hasSpot = true;
          if (a.why === 'ambiguous') { stats.findspot.ambiguous++; this.bump(this.ambiguousSpots, a.tried); }
          else { stats.findspot.none++; this.bump(this.unlinkedSpots, a.tried); }
        }
      }
    }

    // Facts, each with the source.
    const facts: Fact[] = [];
    const fact = (k: string, v: string | undefined, max = 1200) => {
      const t = tidy((v ?? '').replace(/<[^>]+>/g, ' ').replace(/\s*\n\s*/g, ' '));
      if (t) facts.push({ k, v: clip(t, max), s: 0 });
    };
    fact('object name', o.name);
    fact('date', o.dateText);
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
    for (const f of o.moreFacts ?? []) if (tidy(String(f.v))) facts.push({ ...f, s: 0 });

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
        // the museum does not hand out what it does not show (decision D-objsafe-4).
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
    if (img.length) stats.pictures.objectsWithPicture++;

    const imp: 1 | 2 | 3 = o.highlight ? 1 : img.length && hasSpot ? 2 : 3;
    stats.imp[imp] = (stats.imp[imp] ?? 0) + 1;
    stats.kinds[kind] = (stats.kinds[kind] ?? 0) + 1;
    const spot = o.spot ? { ...o.spot, text: spotText(o.spot) } : undefined;
    const x = { ...(o.x ?? {}), ...(spot && spot.text ? { findspot: spot } : {}) };
    this.objects.push({
      id, kind, label, ...(descFor(o, kindLabel) ? { desc: descFor(o, kindLabel) } : {}),
      ...span, rel, facts,
      ext: { [def.key]: o.sid, ...(q ? { wikidata: q } : {}) },
      ...(img.length ? { img } : {}),
      ...(Object.keys(x).length ? { x } : {}),
      src, prov, imp, ...(flags.length ? { flags } : {}),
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
    writeShards('object', def.key, this.objects);
    if (this.media.length) writeShards('media', def.key, this.media);
    else {
      // No pictures: no empty shard is left behind.
      const dir = join(DATA, 'media');
      try {
        for (const f of readdirSync(dir)) if (new RegExp(`^${def.key}-\\d\\d\\.jsonl$`).test(f)) rmSync(join(dir, f));
      } catch { /* the folder does not exist yet */ }
    }
    const out = join(WORK, 'objects');
    mkdirSync(out, { recursive: true });
    const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    writeFileSync(join(out, `${def.key}-stats.json`), JSON.stringify({
      ...stats,
      unlinkedFindspots: top(this.unlinkedSpots), ambiguousFindspots: top(this.ambiguousSpots),
      tooWideFindspots: top(this.wideSpots), linkedFindspots: top(this.linkedSpots),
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
