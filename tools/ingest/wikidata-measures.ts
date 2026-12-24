// Reads heights, lengths, areas and elevations with their units from the Wikidata harvest, and puts them right in the
// records that have one.
//
//   node tools/ingest/wikidata-measures.ts [--dry-run]
//
// Output: $EGYPT_WORK/wd/measures.json, which wikidata.ts and places.ts read; and the changed lines of data/.
// A preferred statement comes before a normal one, and a statement on the whole before one on a part of the thing.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl, recordLine } from './lib/jsonl.ts';
import { measureFacts, type Measures, PROPERTY } from './lib/measures.ts';
import { DATA, RAW, WORK } from './lib/paths.ts';
import type { Fact, Rec } from './lib/types.ts';

type Claim = { rank: string; mainsnak: { datavalue?: { value: { amount: string; unit: string } } }; qualifiers?: Record<string, unknown> };
const dir = join(RAW, 'wikidata', 'entities');
const all: Record<string, Measures> = {};
for (const part of readdirSync(dir).filter((f) => /^part-\d+\.jsonl\.gz$/.test(f)).sort()) {
  for (const e of readJsonl<{ id: string; claims?: Record<string, Claim[]> }>(join(dir, part))) {
    const m: Measures = {};
    for (const [k, p] of Object.entries(PROPERTY) as [keyof Measures, string][]) {
      const claims = (e.claims?.[p] ?? []).filter((c) => c.rank !== 'deprecated' && c.mainsnak.datavalue);
      const weight = (c: Claim) => (c.rank === 'preferred' ? 0 : 2) + (c.qualifiers?.P518 ? 1 : 0);
      const best = claims.sort((a, b) => weight(a) - weight(b))[0]?.mainsnak.datavalue?.value;
      if (best) m[k] = [Number(best.amount), best.unit.slice(best.unit.lastIndexOf('/') + 1)];
    }
    if (Object.keys(m).length) all[e.id] = m;
  }
}
mkdirSync(join(WORK, 'wd'), { recursive: true });
writeFileSync(join(WORK, 'wd', 'measures.json'), JSON.stringify(all));

const KEYS = new Set<string>(Object.keys(PROPERTY));
const dry = process.argv.includes('--dry-run');
const changed: string[] = [];
let dropped = 0;
for (const cls of readdirSync(DATA)) {
  for (const f of readdirSync(join(DATA, cls)).filter((x) => x.endsWith('.jsonl'))) {
    const file = join(DATA, cls, f);
    const lines = readFileSync(file, 'utf8').split('\n');
    let n = 0;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].includes('"u":')) continue;
      const r = JSON.parse(lines[i]) as Rec;
      const q = String(r.ext?.wikidata ?? '');
      // Only the facts that rest on Wikidata: a museum's own measure stays as the museum gives it.
      const mine = (x: Fact) => KEYS.has(x.k) && x.u !== undefined && r.src?.[x.s ?? 0]?.id === 'source/wikidata';
      if (!r.facts?.some(mine)) continue;
      const now = new Map(measureFacts(all[q], cls, q).map((x) => [x.k, x]));
      const facts = r.facts.flatMap((x) => {
        if (!mine(x)) return [x];
        const y = now.get(x.k);
        if (!y) { dropped++; return []; }
        return [{ ...y, s: x.s }];
      });
      const line = recordLine({ ...r, facts });
      if (line === lines[i]) continue;
      changed.push(`${r.id}: ${r.facts.filter(mine).map((x) => `${x.k} ${x.v} ${x.u}`).join(', ')} => ${facts.filter(mine).map((x) => `${x.k} ${x.v} ${x.u}`).join(', ')}`);
      lines[i] = line;
      n++;
    }
    if (n && !dry) writeFileSync(file, lines.join('\n'));
  }
}
for (const c of changed) console.log(c);
console.log(`${Object.keys(all).length} entities with a measure; ${changed.length} record(s) changed, ${dropped} measure(s) left out${dry ? ' (nothing written)' : ''}`);
