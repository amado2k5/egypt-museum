// Shared reading of the compact Wikidata work file and of the harvested labels.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isArabicText, leftOutReader, SAYS_ONLY_A_CONTINENT } from './fixes.ts';
import { readJsonl } from './jsonl.ts';
import { RAW, ROOT, WORK } from './paths.ts';

export type WdTime = { t: string; p: number; j?: number };
export type WdEntity = {
  q: string; en?: string; ar?: string; den?: string; dar?: string; aen?: string[]; aar?: string[];
  sl: { en?: string; ar?: string; arz?: string; commons?: string }; nsl: number;
  c: Record<string, unknown[]>;
};
type Words = Record<string, { value: string } | undefined>;
/**
 * The English and the Arabic label of an entity as Wikidata stores it. Since 2025 a name that is written the same way
 * in many languages stands once, as the label "mul", and the English label is empty: Mahmoud Reda, the royal tombs of
 * Tanis. An English label in Arabic letters is an Arabic one. Without any label the title of the English article is
 * the name, less the words in brackets at its end.
 */
export function labelsOf(labels: Words | undefined, enwiki: string | undefined): { en?: string; ar?: string } {
  const latin = [labels?.en?.value, labels?.mul?.value, enwiki?.replace(/ \([^()]*\)$/, '')].find((x) => x && !isArabicText(x));
  const arabic = [labels?.ar?.value, labels?.mul?.value, labels?.en?.value].find((x) => x && isArabicText(x) && !/[A-Za-z]/.test(x));
  return { en: latin ?? labels?.en?.value, ar: labels?.ar?.value ?? arabic };
}

export type WdLabel = { q: string; en?: string; ar?: string; den?: string; P31?: string[]; P279?: string[] };

/**
 * The stored entities, one after the other, as every tool reads them. Four things are taken away: a statement that
 * schema/record-fixes.json names as wrong, an English name in Thai letters, an English description that is written in Arabic letters (it is the
 * Arabic one where that is missing), and a description that says only a kind and a continent ("building in Africa").
 */
export function* wdEntities(): Generator<WdEntity> {
  const leftOut = leftOutReader();
  for (const e of readJsonl<WdEntity>(join(WORK, 'wd', 'compact.jsonl'))) {
    leftOut.apply(e);
    // Cyrus the Great has fourteen names in Thai letters in the English field.
    if (e.aen?.some((x) => /\p{Script=Thai}/u.test(x))) e.aen = e.aen.filter((x) => !/\p{Script=Thai}/u.test(x));
    if (e.den && isArabicText(e.den)) { e.dar ??= e.den; delete e.den; }
    else if (e.den && SAYS_ONLY_A_CONTINENT.test(e.den)) delete e.den;
    yield e;
  }
  leftOut.done();
}

/** The entities that are fetched from Wikidata because the harvest does not hold them: the id, the label, the reason. */
export const moreEntities = (): string[][] => (JSON.parse(readFileSync(join(ROOT, 'schema', 'wikidata-more.json'), 'utf8')) as { entities: string[][] }).entities;

/** The month of the harvest, for the field `at` of a source. */
export const HARVESTED = '2026-12';

/**
 * Stops when the compact file was made before these qualifiers were kept. A tool that reads a statement of rule
 * needs them: without the jurisdiction an "Amir" of the Tulunids is no ruler, and without the mark of an
 * approximate date a year would be shown as exact.
 */
export function needQualifiers(wanted: string[]): void {
  const file = join(WORK, 'wd', 'compact.meta.json');
  const have: string[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).quals ?? [] : [];
  const missing = wanted.filter((q) => !have.includes(q));
  if (missing.length) {
    throw new Error(`${join(WORK, 'wd', 'compact.jsonl')} was made without the qualifiers ${missing.join(', ')}. ` +
      'Run `node tools/ingest/wikidata-compact.ts` first: it reads the harvested entities again, with no network.');
  }
}

export function wdLabels(): Map<string, WdLabel> {
  const out = new Map<string, WdLabel>();
  const dir = join(RAW, 'wikidata', 'labels');
  for (const f of readdirSync(dir).filter((x) => /^part-\d+\.jsonl\.gz$/.test(x)).sort()) {
    for (const l of readJsonl<WdLabel>(join(dir, f))) out.set(l.q, l);
  }
  return out;
}

/** The plain value of a claim item: items with qualifiers are `{v, q}`, others are the value itself. */
export function val<T = unknown>(item: unknown): T {
  return (item && typeof item === 'object' && !Array.isArray(item) && 'v' in (item as object)
    ? (item as { v: T }).v : item) as T;
}
export function quals(item: unknown): Record<string, unknown> {
  return (item && typeof item === 'object' && !Array.isArray(item) && 'q' in (item as object)
    ? (item as { q: Record<string, unknown> }).q : {});
}
// The units of the sizes, by the id of the unit in Wikidata. The labels in the comments were read from the
// Wikidata API (wbgetentities) on 24 December 2026. A unit that is not here gives no size: it is counted.
const UNITS: Record<string, string> = {
  Q11573: 'm', // metre
  Q174728: 'cm', // centimetre
  Q174789: 'mm', // millimetre
  Q828224: 'km', // kilometre
  Q218593: 'in', // inch
  Q3710: 'ft', // foot
  Q712226: 'km²', // square kilometre
  Q25343: 'm²', // square metre
  Q35852: 'ha', // hectare
  Q1399890: 'feddan', // feddan
  Q81292: 'acres', // acre
  Q232291: 'sq mi', // square mile
};
/**
 * The unit of a quantity as the source states it. `none`: the statement has no unit, or the work file was made
 * before the unit was kept (run `wikidata-compact.ts` again). `unknown`: a unit that the table does not have.
 */
export function unitOf(item: unknown): { u: string } | { why: 'none' | 'unknown' } {
  const q = item && typeof item === 'object' && !Array.isArray(item) ? (item as { u?: string }).u : undefined;
  if (!q) return { why: 'none' };
  return UNITS[q] ? { u: UNITS[q] } : { why: 'unknown' };
}
/** All values of a property that are not marked as "normal beside a preferred one". */
export function best(e: WdEntity, p: string): unknown[] {
  const all = e.c[p] ?? [];
  const pref = all.filter((x) => !(x && typeof x === 'object' && !Array.isArray(x) && (x as { n?: number }).n));
  return pref.length ? pref : all;
}
export function ids(e: WdEntity, p: string): string[] {
  return (e.c[p] ?? []).map((x) => val<unknown>(x)).filter((v): v is string => typeof v === 'string' && /^Q\d+$/.test(v));
}
export function first<T = unknown>(e: WdEntity, p: string): T | undefined {
  const b = best(e, p);
  return b.length ? val<T>(b[0]) : undefined;
}

// The table of schema/wikidata-types.json: which Wikidata type becomes which class and kind.
const TYPES = JSON.parse(readFileSync(join(ROOT, 'schema', 'wikidata-types.json'), 'utf8'));
const TYPE_MAP = new Map<string, [string, string]>(TYPES.map.map((r: string[]) => [r[0], [r[2], r[3]]]));
const TYPE_ORDER: string[] = TYPES.map.map((r: string[]) => r[0]);
const SKIP = new Set<string>(TYPES.skip.map((r: string[]) => r[0]));
// Single entities with a class and a kind of their own: an entity with no type, or with a type that cannot be
// mapped as a whole (`named` in the same file).
// So does an entity that schema/label-records.json lists by hand, once it is fetched in full (schema/wikidata-more.json).
const LISTED = JSON.parse(readFileSync(join(ROOT, 'schema', 'label-records.json'), 'utf8')).records as string[][];
const NAMED = new Map<string, { cls: string; kind: string }>([...LISTED, ...(TYPES.named ?? []) as string[][]].map((r) => [r[0]!, { cls: r[2]!, kind: r[3]! }]));

/** Settlement kinds: the places that people live in. */
export const SETTLEMENT_KINDS = new Set(['governorate', 'district', 'city', 'town', 'village', 'quarter', 'hamlet',
  'settlement']);

// "Archaeological site" says that people study the place, and not what stands there. The tomb of Tutankhamun, the Great
// Pyramid and the temple of Luxor have that type and one that says more: the second one gives the kind.
const SAYS_LITTLE = 'archaeological-site';
const SAYS_MORE = new Set(['tomb', 'temple', 'pyramid', 'monastery', 'church', 'mosque', 'fortress', 'citadel', 'palace', 'colossus', 'cemetery']);

/** True for an entity that the source types as an archaeological site, whatever else it is. */
export const isSite = (e: WdEntity): boolean => ids(e, 'P31').some((t) => TYPE_MAP.get(t)?.[0] === 'monument' && TYPE_MAP.get(t)?.[1] === SAYS_LITTLE);

/** The class and kind of an entity, `'skip'` when one of its types is left out on purpose, or null. */
export function classify(e: WdEntity): { cls: string; kind: string } | 'skip' | null {
  const named = NAMED.get(e.q);
  if (named) return { ...named };
  const types = ids(e, 'P31');
  if (types.some((t) => SKIP.has(t))) return 'skip';
  const t = TYPE_ORDER.find((x) => types.includes(x));
  if (!t) return null;
  const [cls, kind] = TYPE_MAP.get(t)!;
  if (cls === 'monument' && kind === SAYS_LITTLE) {
    const exact = TYPE_ORDER.find((x) => types.includes(x) && TYPE_MAP.get(x)![0] === 'monument' && SAYS_MORE.has(TYPE_MAP.get(x)![1]));
    if (exact) return { cls, kind: TYPE_MAP.get(exact)![1] };
  }
  return { cls, kind };
}
