// Shared reading of the compact Wikidata work file and of the harvested labels.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
const NAMED = new Map<string, { cls: string; kind: string }>((TYPES.named ?? []).map((r: string[]) => [r[0], { cls: r[2], kind: r[3] }]));

/** Settlement kinds: the places that people live in. */
export const SETTLEMENT_KINDS = new Set(['governorate', 'district', 'city', 'town', 'village', 'quarter', 'hamlet',
  'settlement']);

/** The class and kind of an entity, `'skip'` when one of its types is left out on purpose, or null. */
export function classify(e: WdEntity): { cls: string; kind: string } | 'skip' | null {
  const named = NAMED.get(e.q);
  if (named) return { ...named };
  const types = ids(e, 'P31');
  if (types.some((t) => SKIP.has(t))) return 'skip';
  const t = TYPE_ORDER.find((x) => types.includes(x));
  if (!t) return null;
  const [cls, kind] = TYPE_MAP.get(t)!;
  return { cls, kind };
}
