// Brothers and sisters lived at the same time. Wikidata sometimes makes one person of two who had the same name, and then a
// princess of the time of Amenhotep III is a sister of Amenhotep I. No other check sees it: each statement has its source.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allRecords } from '../tools/ingest/lib/jsonl.ts';
import type { DateV, Rec } from '../tools/ingest/lib/types.ts';

const SLACK: Record<string, number> = { millennium: 500, century: 50, decade: 5, circa: 15 };
const slack = (d: DateV): number => SLACK[d.p ?? ''] ?? 0;

/** The first and the last year in which a person can have lived, or nothing when the record has no year. */
function life(r: Rec): [number, number] | undefined {
  const { start, end } = r;
  if (!start && !end) return undefined;
  return [start ? start.y - slack(start) : end!.y - slack(end!) - 80, end ? end.y + slack(end) : start!.y + slack(start!) + 80];
}

test('brothers and sisters lived at the same time', () => {
  const lives = new Map<string, [number, number]>();
  const people = [...allRecords()].filter((r) => r.id.startsWith('person/'));
  for (const r of people) { const l = life(r); if (l) lives.set(r.id, l); }
  const apart: string[] = [];
  for (const r of people) {
    const a = lives.get(r.id);
    if (!a) continue;
    for (const [pred, target] of r.rel ?? []) {
      const b = pred === 'sibling_of' ? lives.get(target) : undefined;
      if (b && Math.max(a[0] - b[1], b[0] - a[1]) > 60) apart.push(`${r.id} and ${target}`);
    }
  }
  assert.deepEqual(apart, []);
});
