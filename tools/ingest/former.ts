// Finds the record that took the place of each address that the published version had and that is lost now, and writes it
// into schema/former.json. Run it after every ingest run or merge that drops records:
//
//   node tools/ingest/former.ts [--dry-run]
//
// The heir of a lost record is the one record that carries the same number of another list (Wikidata, a museum's own number). When there is
// no such record, or more than one, the tool names the address and writes nothing for it: a person or an agent decides.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compare, loadFormer } from '../check/addresses.ts';
import { allRecords } from './lib/jsonl.ts';
import { ROOT } from './lib/paths.ts';

const got = compare();
if (!got) { console.error('the published version is not in this clone; run: git fetch origin main:refs/remotes/origin/main'); process.exit(2); }
const byNumber = new Map<string, Set<string>>();
for (const r of allRecords()) {
  if (r.id.startsWith('media/')) continue;
  for (const [list, n] of Object.entries(r.ext ?? {})) {
    const key = `${list}=${n}`;
    const s = byNumber.get(key);
    if (s) s.add(r.id); else byNumber.set(key, new Set([r.id]));
  }
}
const list = loadFormer();
// An address that led to a record which was dropped later follows it to the next heir.
const open: string[] = [];
let added = 0;
for (const { id, line } of got.lost) {
  const r = JSON.parse(line) as { ext?: Record<string, unknown> };
  const heirs = new Set<string>();
  // The Wikidata number is the first witness; the other numbers are asked only when it finds nobody.
  for (const [k, v] of Object.entries(r.ext ?? {}).sort((a, b) => Number(b[0] === 'wikidata') - Number(a[0] === 'wikidata'))) {
    if (heirs.size) break;
    for (const x of byNumber.get(`${k}=${v}`) ?? []) heirs.add(x);
  }
  if (heirs.size === 1) { list.former[id] = [...heirs][0]; added++; } else open.push(`${id}: ${heirs.size ? `more than one heir (${[...heirs].join(', ')})` : 'no heir'}`);
}
for (const x of open) console.log(x);
console.log(`${got.lost.length} addresses lost; ${added} have an heir; ${open.length} are open`);
if (!process.argv.includes('--dry-run') && added) {
  const sorted = Object.fromEntries(Object.entries(list.former).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  const about = 'Former addresses. "former": an id that a record had once, and the record that took its place; the site sends the old address there. "gone": an id with no heir, and the reason. Written by tools/ingest/former.ts; a line can be added by hand.';
  writeFileSync(join(ROOT, 'schema', 'former.json'), JSON.stringify({ about, former: sorted, gone: list.gone, ...(list.pages ? { pages: list.pages } : {}) }, null, 1) + '\n');
}
