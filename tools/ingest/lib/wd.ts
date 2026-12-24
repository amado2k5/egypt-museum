// Shared reading of the compact Wikidata work file and of the harvested labels.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl } from './jsonl.ts';
import { RAW, ROOT, WORK } from './paths.ts';

export type WdTime = { t: string; p: number; j?: number };
export type WdEntity = {
  q: string; en?: string; ar?: string; den?: string; dar?: string; aen?: string[]; aar?: string[];
  sl: { en?: string; ar?: string; arz?: string; commons?: string }; nsl: number;
  c: Record<string, unknown[]>;
};
export type WdLabel = { q: string; en?: string; ar?: string; den?: string; P31?: string[]; P279?: string[] };

export function* wdEntities(): Generator<WdEntity> {
  yield* readJsonl<WdEntity>(join(WORK, 'wd', 'compact.jsonl'));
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

/** Settlement kinds: the places that people live in. */
export const SETTLEMENT_KINDS = new Set(['governorate', 'district', 'city', 'town', 'village', 'quarter', 'hamlet',
  'settlement']);

/** The class and kind of an entity, `'skip'` when one of its types is left out on purpose, or null. */
export function classify(e: WdEntity): { cls: string; kind: string } | 'skip' | null {
  const types = ids(e, 'P31');
  if (types.some((t) => SKIP.has(t))) return 'skip';
  const t = TYPE_ORDER.find((x) => types.includes(x));
  if (!t) return null;
  const [cls, kind] = TYPE_MAP.get(t)!;
  return { cls, kind };
}
