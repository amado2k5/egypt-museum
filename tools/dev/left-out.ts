// The stored Wikidata entities that have no record, with the reason: the most linked first.
//
//   node tools/dev/left-out.ts                    the counts by reason, for the entities with 10 sitelinks or more
//   node tools/dev/left-out.ts --min 20           another least number of sitelinks (0 for all)
//   node tools/dev/left-out.ts --out <file>       the list as tab-separated lines: sitelinks, id, label,
//                                                 description, reason, the words of the tool, the types
//   node tools/dev/left-out.ts --find <words>     entities whose English label or alias holds the words: whether
//                                                 the stored file has them, the record or the reason; and the
//                                                 entities that only the harvest of labels has (another entity
//                                                 names them; they were never fetched)
//
// The reason comes from the rules of the Wikidata tool itself (tools/ingest/lib/leftout.ts). Run it with the
// same EGYPT_RAW and EGYPT_WORK as the tool.
import { writeFileSync } from 'node:fs';
import { findBlocked } from '../safety/blocked.ts';
import { allRecords } from '../ingest/lib/jsonl.ts';
import { keepRules, reasonOut } from '../ingest/lib/leftout.ts';
import { ids, wdEntities, wdLabels } from '../ingest/lib/wd.ts';

const args = process.argv.slice(2);
const arg = (name: string): string | undefined => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const min = Number(arg('--min') ?? 10);
const outFile = arg('--out');
const find = arg('--find')?.toLowerCase();

const labels = wdLabels();
const rules = keepRules(labels);
const blocked = (text: string): boolean => findBlocked(text).length > 0;
const recordOf = new Map<string, string>();
for (const rec of allRecords()) if (rec.ext?.wikidata && !recordOf.has(rec.ext.wikidata)) recordOf.set(rec.ext.wikidata, rec.id);
const typeWords = (qs: string[]): string => qs.map((q) => `${q} ${labels.get(q)?.en ?? ''}`.trim()).join('; ');
const clean = (s: string | undefined): string => (s ?? '').replace(/\s+/g, ' ');

if (find !== undefined) {
  const stored = new Set<string>();
  for (const e of wdEntities()) {
    stored.add(e.q);
    if (![e.en, ...(e.aen ?? [])].some((n) => n?.toLowerCase().includes(find))) continue;
    const rec = recordOf.get(e.q);
    const why = rec ? `record ${rec}` : reasonOut(e, rules, blocked).reason;
    console.log([e.nsl, e.q, clean(e.en), clean(e.den), why, typeWords(ids(e, 'P31'))].join('\t'));
  }
  for (const [q, l] of labels) {
    if (stored.has(q) || !l.en?.toLowerCase().includes(find)) continue;
    console.log(['-', q, clean(l.en), clean(l.den), 'label only: the harvest never fetched the entity', ''].join('\t'));
  }
} else {
  const rows: (string | number)[][] = [];
  const byWhy: Record<string, number> = {};
  const byReason: Record<string, number> = {};
  let stored = 0;
  let without = 0;
  for (const e of wdEntities()) {
    stored++;
    if (recordOf.has(e.q)) continue;
    without++;
    if (e.nsl < min) continue;
    const r = reasonOut(e, rules, blocked);
    byWhy[r.why] = (byWhy[r.why] ?? 0) + 1;
    byReason[r.reason] = (byReason[r.reason] ?? 0) + 1;
    rows.push([e.nsl, e.q, clean(e.en), clean(e.den), r.why, r.reason, typeWords(ids(e, 'P31'))]);
  }
  rows.sort((a, b) => Number(b[0]) - Number(a[0]) || Number(String(a[1]).slice(1)) - Number(String(b[1]).slice(1)));
  if (outFile) writeFileSync(outFile, rows.map((r) => r.join('\t')).join('\n') + '\n');
  console.log(`stored entities ${stored}; with a record ${stored - without}; with no record ${without}; of these with ${min} sitelinks or more ${rows.length}`);
  for (const [k, v] of Object.entries(byWhy).sort((a, b) => b[1] - a[1])) console.log(`  ${v}\t${k}`);
  console.log('in the words of the tool:');
  for (const [k, v] of Object.entries(byReason).sort((a, b) => b[1] - a[1])) console.log(`  ${v}\t${k}`);
}
