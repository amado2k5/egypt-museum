// A year before 664 BCE is never exact. The chapters say so already (chapterPrecision); Wikidata does not: it gives the
// years of a pharaoh, and even the day of a battle, as if they were certain.
import { chapterPrecision } from './chronology.ts';

type DateLike = { y?: number; m?: number; d?: number; p?: string; s?: number };
const EXACT = new Set(['day', 'month', 'year']);

/** A bare year, month or day before 664 BCE that comes from Wikidata becomes "about" that year. Returns how many changed. */
export function guardEarlyYears(rec: Record<string, unknown>): number {
  const src = (rec.src ?? []) as (string | { id?: string })[];
  let changed = 0;
  for (const key of ['start', 'end']) {
    const d = rec[key] as DateLike | undefined;
    if (!d || typeof d.y !== 'number' || chapterPrecision(d.y) !== 'circa' || !EXACT.has(d.p ?? '')) continue;
    if (!JSON.stringify(src[d.s ?? 0] ?? '').includes('source/wikidata')) continue;
    d.p = 'circa'; delete d.m; delete d.d; changed++;
  }
  return changed;
}
