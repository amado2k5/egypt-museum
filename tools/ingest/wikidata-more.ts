// The entities of Wikidata that the harvest does not hold and that a record needs (schema/wikidata-more.json). The
// harvest of 2026-12 took every entity that names Egypt. A battle that Egypt fought abroad, or a council that the
// church of Egypt went to, can name another country only: the harvest then has its label and none of its statements,
// so its record had no date.
//
//   node tools/ingest/wikidata-more.ts [--dry]
//
// Reads each entity from wikidata.org/wiki/Special:EntityData, the address that the robots.txt of Wikidata allows by
// name (it closes /w/, where the API is), with a pause between two requests, and writes the entities as the harvest
// has them, one JSON object on a line, to $EGYPT_WORK/wd/more.jsonl.gz. An entity that the file holds already is not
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
const LANGUAGES = ['en', 'ar', 'mul'];
const PARTS = ['labels', 'descriptions', 'aliases'] as const;
for (const q of ask) {
  for (let n = 1; ; n++) {
    const res = await fetch(`https://www.wikidata.org/wiki/Special:EntityData/${q}.json`, { headers: { 'User-Agent': 'islam.museum research (https://islam.museum)' } });
    const body = res.ok ? await res.json() as { entities?: Record<string, Entity & Record<string, unknown>> } : undefined;
    const e = body?.entities?.[q];
    if (e) {
      // The file of an entity has every language; the harvest keeps three.
      for (const part of PARTS) (e as Record<string, unknown>)[part] = Object.fromEntries(Object.entries((e[part] ?? {}) as Record<string, unknown>).filter(([l]) => LANGUAGES.includes(l)));
      have.set(q, e);
      break;
    }
    if (body) throw new Error(`Wikidata has no entity ${q}: it may be joined with ${Object.keys(body.entities ?? {}).join(', ') || 'another one'}`);
    // The server asks a client to slow down with the status 429.
    if ((res.status !== 429 && res.status < 500) || n === 6) throw new Error(`Wikidata gave no answer for ${q} (status ${res.status}, request ${n})`);
    await wait(Number(res.headers.get('retry-after')) || 20 * n);
  }
  await wait(2);
}
// The answers are kept before the labels are tested, so that a wrong label does not make the tool ask for all of them again.
mkdirSync(join(WORK, 'wd'), { recursive: true });
writeFileSync(file, gzipSync(rows.filter(([q]) => have.has(q)).map(([q]) => JSON.stringify(have.get(q))).join('\n') + '\n'));
const wrong = rows.map(([q, label]) => ({ q, label, got: labelsOf(have.get(q)?.labels, have.get(q)?.sitelinks?.enwiki?.title).en })).filter((x) => x.got !== x.label);
if (wrong.length) throw new Error(`schema/wikidata-more.json has labels that Wikidata does not have:\n${wrong.map((x) => `  ${x.q} "${x.label}": Wikidata has "${x.got}"`).join('\n')}`);
console.log(`${rows.length} entities in ${file}`);
