// The entities of Wikidata that the harvest does not hold and that a record needs (schema/wikidata-more.json). The
// harvest of 2026-12 took every entity that names Egypt. A battle that Egypt fought abroad, or a council that the
// church of Egypt went to, can name another country only: the harvest then has its label and none of its statements,
// so its record had no date.
//
//   node tools/ingest/wikidata-more.ts [--dry]
//
// Reads the Wikidata API (wbgetentities, 50 entities for one request) and writes the entities as the harvest has
// them, one JSON object on a line, to $EGYPT_WORK/wd/more.jsonl.gz. An entity that the file holds already is not
// asked for again. `wikidata-compact.ts` reads the file after the parts of the harvest. The label of each entity
// must be the label of the list (lesson `identifiers-from-tools`).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { readJsonl } from './lib/jsonl.ts';
import { WORK } from './lib/paths.ts';
import { labelsOf, moreEntities } from './lib/wd.ts';

type Entity = { id: string; missing?: string; labels?: Record<string, { value: string } | undefined>; sitelinks?: { enwiki?: { title: string } } };
const rows = moreEntities() as [string, string, string][];
const file = join(WORK, 'wd', 'more.jsonl.gz');
const have = new Map<string, Entity>();
if (existsSync(file)) for (const e of readJsonl<Entity>(file)) have.set(e.id, e);
const ask = rows.map((r) => r[0]).filter((q) => !have.has(q));
console.log(`${rows.length} entities on the list; ${ask.length} to ask for`);
if (process.argv.includes('--dry')) process.exit(0);

const wait = (s: number) => new Promise((ok) => setTimeout(ok, s * 1000));
for (let i = 0; i < ask.length; i += 50) {
  const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: 'wbgetentities', format: 'json', maxlag: '5',
    ids: ask.slice(i, i + 50).join('|'), props: 'labels|descriptions|aliases|claims|sitelinks', languages: 'en|ar|mul' })}`;
  for (let n = 1; ; n++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'museum-data-ingest/1.0 (read only, low rate)' } });
    const body = res.ok ? await res.json() as { entities?: Record<string, Entity>; error?: { code: string } } : undefined;
    if (body?.entities) { for (const e of Object.values(body.entities)) if (e.missing === undefined) have.set(e.id, e); break; }
    // The server asks a client to slow down with the status 429, or with the error "maxlag".
    if (n === 6) throw new Error(`The Wikidata API gave no answer after ${n} requests (status ${res.status} ${body?.error?.code ?? ''})`);
    await wait(Number(res.headers.get('retry-after')) || 20 * n);
  }
  await wait(3);
}
// The answers are kept before the labels are tested, so that a wrong label does not make the tool ask for all of them again.
mkdirSync(join(WORK, 'wd'), { recursive: true });
writeFileSync(file, gzipSync(rows.filter(([q]) => have.has(q)).map(([q]) => JSON.stringify(have.get(q))).join('\n') + '\n'));
const wrong = rows.map(([q, label]) => ({ q, label, got: labelsOf(have.get(q)?.labels, have.get(q)?.sitelinks?.enwiki?.title).en })).filter((x) => x.got !== x.label);
if (wrong.length) throw new Error(`schema/wikidata-more.json has labels that Wikidata does not have:\n${wrong.map((x) => `  ${x.q} "${x.label}": Wikidata has "${x.got}"`).join('\n')}`);
console.log(`${rows.length} entities in ${file}`);
