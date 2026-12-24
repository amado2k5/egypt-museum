// The names of kings in hieroglyphs: pure functions that turn the strings of the Wikipedia infoboxes into the
// names of a person record. tools/ingest/royal-names.ts reads the files and writes derived/names/.
// See docs/engineering/05-hieroglyphs.md, section 11.
import { MdcError, mdcToUnicode } from '../../../site/lib/hiero/mdc.ts';
import type { Reading } from './royal-readings.ts';
import type { Src } from './types.ts';

/** One line of tests/fixtures/hiero/wikipedia-royal-names.jsonl: one <hiero> tag of an infobox. */
export type FixtureRow = { article: string; revision: number; timestamp: string; parameter: string; mdc: string };

/** The five names of a king, in the order of the name plate. */
export const KINDS = ['horus', 'nebty', 'golden', 'throne', 'birth'] as const;
export type NameKind = (typeof KINDS)[number];

/** The parameters of the template "Infobox pharaoh" that hold a name, and the kind of name of each. */
export const KIND_OF: Readonly<Record<string, NameKind>> = {
  horus: 'horus', horus_hiero: 'horus',
  nebty: 'nebty', nebty_hiero: 'nebty',
  golden: 'golden', golden_hiero: 'golden',
  prenomen: 'throne', prenomen_hiero: 'throne',
  nomen: 'birth', nomen_hiero: 'birth',
};

export type Frame = 'cartouche' | 'serekh';

/**
 * The frame that the infobox draws around the string of a parameter. The string itself has no ring: the template
 * adds it (tests/fixtures/hiero/test-set.json names the template revisions). The older parameters without
 * "_hiero" hold free text, and their writers put the ring in the code where they want one.
 */
export const TEMPLATE_FRAME: Readonly<Record<string, Frame>> = {
  prenomen_hiero: 'cartouche', nomen_hiero: 'cartouche', horus_hiero: 'serekh',
};

/** One spelling of one name. */
export type RoyalName = {
  kind: NameKind;
  /** The parameter of the infobox. */
  param: string;
  /** The Manuel de Codage as the source gives it. */
  mdc: string;
  /** The frame that the template draws and the museum adds. Absent when the code has its own ring or none. */
  frame?: Frame;
  /** The Unicode text of the name, with the frame. */
  text: string;
  /** What the converter changed or dropped. */
  warnings?: string[];
};

/** A string that is not shown, with the reason. */
export type LeftOut = { param: string; mdc: string; why: string };

/** The names of one article. */
export type ArticleNames = {
  article: string;
  revision: number;
  /** The day of the revision, as year-month-day. */
  date: string;
  names: RoyalName[];
  /** Strings that the converter refuses. */
  refused: LeftOut[];
  /** Strings that are not a name: another parameter, or the sign that stands before a Horus name. */
  skipped: LeftOut[];
};

/** One line of derived/names/royal-00.jsonl. `read` gives the reading of the first spelling of each kind of name. */
export type RoyalLine = { id: string; read?: Partial<Record<NameKind, Reading>> } & ArticleNames;

/** True when the code has a ring of its own: a "<" that opens a cartouche, a serekh or an enclosure. */
export function hasRing(mdc: string): boolean {
  return mdc.includes('<');
}

/** The code with the frame of the template around it. The separators at both ends of the code go first. */
export function framedMdc(mdc: string, frame: Frame | undefined): string {
  if (!frame) return mdc;
  const inner = mdc.replace(/^[-\s_]+/, '').replace(/[-\s_]+$/, '');
  return frame === 'serekh' ? `<S-${inner}->` : `<-${inner}->`;
}

/**
 * The strings that stand before a Horus name and are not a name: every value of the parameter `horus_prefix`
 * in the fixture. The older parameter `horus` repeats this sign as a tag of its own.
 */
export function prefixStrings(rows: FixtureRow[]): Set<string> {
  return new Set(rows.filter((r) => r.parameter === 'horus_prefix').map((r) => r.mdc));
}

/**
 * The names of one article from its rows. The order is the order of KINDS, then the parameter, then the order
 * of the rows. A string that comes twice in one parameter is kept once.
 */
export function namesOfArticle(rows: FixtureRow[], prefixes: ReadonlySet<string>): ArticleNames {
  if (!rows.length) throw new Error('namesOfArticle needs the rows of one article');
  const first = rows[0];
  for (const r of rows) {
    if (r.article !== first.article) throw new Error(`rows of two articles: "${first.article}" and "${r.article}"`);
    if (r.revision !== first.revision) throw new Error(`"${r.article}" has rows of two revisions`);
  }
  const names: RoyalName[] = [];
  const refused: LeftOut[] = [];
  const skipped: LeftOut[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const kind = KIND_OF[r.parameter];
    if (!kind) { skipped.push({ param: r.parameter, mdc: r.mdc, why: 'the parameter does not hold a name' }); continue; }
    if (r.parameter === 'horus' && prefixes.has(r.mdc)) {
      skipped.push({ param: r.parameter, mdc: r.mdc, why: 'the sign before a Horus name, not a name' });
      continue;
    }
    const key = `${r.parameter}|${r.mdc}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const frame = hasRing(r.mdc) ? undefined : TEMPLATE_FRAME[r.parameter];
    try {
      const { text, warnings } = mdcToUnicode(framedMdc(r.mdc, frame));
      if (!text) { refused.push({ param: r.parameter, mdc: r.mdc, why: 'the code holds no sign' }); continue; }
      names.push({ kind, param: r.parameter, mdc: r.mdc, ...(frame ? { frame } : {}), text, ...(warnings.length ? { warnings } : {}) });
    } catch (error) {
      if (!(error instanceof MdcError)) throw error;
      refused.push({ param: r.parameter, mdc: r.mdc, why: error.message });
    }
  }
  const rank = (n: RoyalName) => KINDS.indexOf(n.kind);
  const sorted = names.map((n, i) => ({ n, i })).sort((a, b) => rank(a.n) - rank(b.n) || (a.n.param < b.n.param ? -1 : a.n.param > b.n.param ? 1 : a.i - b.i)).map((x) => x.n);
  return { article: first.article, revision: first.revision, date: first.timestamp.slice(0, 10), names: sorted, refused, skipped };
}

/** The rows of the fixture by article, in the order of the file. */
export function byArticle(rows: FixtureRow[]): Map<string, FixtureRow[]> {
  const out = new Map<string, FixtureRow[]>();
  for (const r of rows) { const l = out.get(r.article); if (l) l.push(r); else out.set(r.article, [r]); }
  return out;
}

export type JoinResult =
  | { id: string }
  | { why: 'no entity' | 'no record' | 'more than one record' | 'not a person'; detail: string };

/**
 * Joins an article to a person record. `entities` gives the Wikidata entities whose English Wikipedia page has
 * this title; `records` gives the record ids that carry an entity. The join holds only when the article leads to
 * exactly one person record.
 */
export function joinArticle(article: string, entities: ReadonlyMap<string, string[]>, records: ReadonlyMap<string, string[]>): JoinResult {
  const qs = entities.get(article) ?? [];
  if (!qs.length) return { why: 'no entity', detail: 'the harvested Wikidata entities have no English Wikipedia page with this title' };
  const ids = [...new Set(qs.flatMap((q) => records.get(q) ?? []))].sort();
  const persons = ids.filter((id) => id.startsWith('person/'));
  if (persons.length === 1) return { id: persons[0] };
  if (persons.length > 1) return { why: 'more than one record', detail: `${qs.join(', ')}: ${persons.join(', ')}` };
  if (ids.length) return { why: 'not a person', detail: `${qs.join(', ')}: ${ids.join(', ')}` };
  return { why: 'no record', detail: `${qs.join(', ')} has no record in the museum` };
}

/** The permanent address of a revision of an article of the English Wikipedia. */
export function revisionUrl(article: string, revision: number): string {
  return `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(article.replace(/ /g, '_'))}&oldid=${revision}`;
}

export const INFOBOX_SOURCE = 'source/wikipedia-en-pharaoh-infoboxes';

/** The source reference of the names of one article: the article and the revision in the locator. */
export function royalSrc(a: { article: string; revision: number; date: string }): Src {
  return {
    id: INFOBOX_SOURCE,
    loc: `the article "${a.article}", revision ${a.revision} of ${a.date}, the infobox`,
    url: revisionUrl(a.article, a.revision),
  };
}

/** One line of the derived file. The keys have a fixed order, so a second run gives the same bytes. */
export function royalLine(id: string, a: ArticleNames, read: Partial<Record<NameKind, Reading>> = {}): string {
  const name = (n: RoyalName) => ({ kind: n.kind, param: n.param, mdc: n.mdc, ...(n.frame ? { frame: n.frame } : {}), text: n.text, ...(n.warnings?.length ? { warnings: n.warnings } : {}) });
  const left = (l: LeftOut) => ({ param: l.param, mdc: l.mdc, why: l.why });
  // A reading is kept only for a kind of name whose signs the museum shows.
  const shown = KINDS.filter((k) => read[k] && a.names.some((n) => n.kind === k));
  return JSON.stringify({
    id, article: a.article, revision: a.revision, date: a.date, names: a.names.map(name),
    ...(shown.length ? { read: Object.fromEntries(shown.map((k) => [k, read[k]])) } : {}),
    ...(a.refused.length ? { refused: a.refused.map(left) } : {}),
    ...(a.skipped.length ? { skipped: a.skipped.map(left) } : {}),
  });
}
