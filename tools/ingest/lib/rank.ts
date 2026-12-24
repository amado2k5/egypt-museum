// The first rank among people, events and monuments is given by hand: schema/first-rank.json. A count of languages on Wikipedia puts a French
// pop singer before the president of the republic, so for these three classes the count gives the second rank at most.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';

const table = JSON.parse(readFileSync(join(ROOT, 'schema', 'first-rank.json'), 'utf8')) as Record<string, string[] | string>;
export const FIRST = new Map<string, Set<string>>(['person', 'event', 'monument'].map((c) => [c, new Set((table[c] as string[]).map((slug) => `${c}/${slug}`))]));

/** Sets the rank of a record of the three classes, in place. */
export function rankByHand(rec: Record<string, unknown>): void {
  const id = String(rec.id ?? ''), first = FIRST.get(id.slice(0, id.indexOf('/')));
  if (!first) return;
  if (first.has(id)) rec.imp = 1; else if (rec.imp === 1) rec.imp = 2;
}
