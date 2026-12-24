// Media records for the plates of the Description de l'Égypte: `data/media/description-<nn>.jsonl`.
//   node tools/ingest/description-plates.ts            writes the records
//   node tools/ingest/description-plates.ts --report   also prints every name without a link and how often it stands
// The hand-written tables are in `schema/early-pictures/`; the pictures that were looked at, and those left out,
// are in `schema/media-review/description.json`. The harvest holds about four files for each plate; the record
// takes the largest whole one. `docs/engineering/17-plates.md` describes the set.
// Before: `node tools/media/probe.ts commons`. After: `node tools/media/derive.ts --sets description-de-l-egypte`
// and `node tools/media/pack.ts --family plates`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { FORMAT } from '../media/lib/format.ts';
import { usablePictures } from '../media/lib/probe.ts';
import { widthsFor } from '../media/lib/widths.ts';
import type { Sidecar } from './lib/commons-media.ts';
import {
  chooseCopy, libraryNumber, plateRecord, SET, tableProblems, type Chapter, type Copy, type NameEntry, type PlateRow,
} from './lib/description-plates.ts';
import { readJsonl, writeShards } from './lib/jsonl.ts';
import { harvestMonth, manifestFor } from './lib/manifest.ts';
import { RAW, ROOT, WORK } from './lib/paths.ts';
import { loadJsonFolder } from './lib/rawcache.ts';
import type { Rec } from './lib/types.ts';

/** The model that wrote the English titles in schema/early-pictures/description-plates.jsonl. */
const MODEL = 'claude-opus-5-6';
const TABLES = join(ROOT, 'schema', 'early-pictures');
const REVIEW = join(ROOT, 'schema', 'media-review', 'description.json');
const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

type Review = { flag: { id: string; flag: string }[]; clear: { id: string; flag: string }[]; drop: { id: string; why: string }[] };

function main(): void {
  const plates = [...readJsonl<PlateRow>(join(TABLES, 'description-plates.jsonl'))];
  const names = json(join(TABLES, 'description-names.json')).names as NameEntry[];
  const chapters = json(join(TABLES, 'chapters.json')).chapters as Chapter[];
  const problems = tableProblems(plates, names, chapters);
  if (problems.length) throw new Error(`The tables in schema/early-pictures/ do not fit together:\n  ${problems.join('\n  ')}`);
  const review = json(REVIEW) as Review;
  const dropped = new Map(review.drop.map((d) => [d.id, d.why]));

  const dir = join(RAW, 'images', 'commons', SET);
  if (!existsSync(dir)) throw new Error(`The harvest has no folder ${dir}`);
  const pictures = usablePictures();
  const sides = new Map<string, Sidecar>();
  const copies = new Map<string, Copy[]>();
  for (const { file, data } of loadJsonFolder<Sidecar>(`commons-${SET}`, dir, (raw) => raw as Sidecar).items) {
    if (!/^\d+\.json$/.test(file)) continue;
    const pageid = file.slice(0, -5);
    sides.set(pageid, { ...data, pageid });
    const p = pictures.get(`commons/${pageid}`);
    const n = libraryNumber(data.title);
    if (n && p) copies.set(n, [...(copies.get(n) ?? []), { pageid, title: data.title ?? '', ow: p.ow!, oh: p.oh! }]);
  }

  const inTable = new Set(plates.map((p) => p.id));
  const strange = [...copies.keys()].filter((n) => !inTable.has(n) && !dropped.has(`media/description-${n}`));
  if (strange.length) throw new Error(`The harvest has plates that are not in the table and not in the review list: ${strange.join(', ')}`);

  const at = harvestMonth(manifestFor([`images/commons/${SET}/`]).values());
  const order = new Map(chapters.map((c, i) => [c.id, i]));
  const byChapter = plates.map((p, i) => ({ p, i })).sort((a, b) => order.get(a.p.in)! - order.get(b.p.in)! || a.i - b.i);
  const recs: Rec[] = [];
  const open = new Map<string, string[]>();
  const stats: Record<string, number> = {};
  const bump = (k: string, by = 1) => { stats[k] = (stats[k] ?? 0) + by; };
  byChapter.forEach(({ p }, i) => {
    const id = `media/description-${p.id}`;
    if (dropped.has(id)) throw new Error(`${id} is in the table and also dropped by the review list`);
    const pick = p.id.startsWith('w') ? p.id.slice(1) : chooseCopy(copies.get(p.id) ?? [])?.pageid;
    const pic = pick ? pictures.get(`commons/${pick}`) : undefined;
    if (!pick || !pic || !sides.has(pick)) throw new Error(`${p.id}: the harvest has no usable whole picture`);
    const flags = new Set(p.flags ?? []);
    for (const f of review.flag) if (f.id === id) flags.add(f.flag);
    for (const f of review.clear) if (f.id === id) flags.delete(f.flag);
    const chapter = chapters[order.get(p.in)!];
    const made = plateRecord(p, chapter, sides.get(pick)!,
      { base: `description/${p.id}`, w: widthsFor(pic.ow!), ow: pic.ow!, oh: pic.oh!, fmt: FORMAT }, names,
      { rank: i + 1, flags: [...flags].sort(), at, model: MODEL });
    if ('why' in made) { bump(`left out: ${made.why}`); return; }
    if (findBlocked(JSON.stringify(made.rec)).length) { bump('left out by the content-safety rule'); return; }
    for (const n of made.open) open.set(n, [...(open.get(n) ?? []), p.id]);
    const linked = made.rec.rel!.filter((r) => r[0] !== 'plate_of');
    bump('plates');
    bump(linked.some((r) => r[0] === 'depicts') ? 'linked to what they show' : linked.length ? 'linked only as related' : 'without a link');
    if (made.open.length) bump('with a name that has no record');
    bump('edges', linked.length);
    recs.push(made.rec);
  });
  writeShards('media', 'description', recs, 1);
  stats['harvested files'] = sides.size;
  stats['plates of the library in the harvest'] = copies.size;
  stats['left out by the review list'] = dropped.size;
  stats['names of the table'] = names.reduce((n, e) => n + e.fr.length, 0);
  stats['names without a record that stand in a title'] = open.size;
  mkdirSync(join(WORK, 'objects'), { recursive: true });
  writeFileSync(join(WORK, 'objects', 'description-stats.json'), JSON.stringify({ stats, open: Object.fromEntries([...open].sort()) }, null, 1) + '\n');
  console.log(`description: ${JSON.stringify(stats, null, 1)}`);
  if (process.argv.includes('--report')) for (const [n, ids] of [...open].sort((a, b) => b[1].length - a[1].length)) console.log(`  ${ids.length} × ${n}: ${names.find((e) => !e.to.length && e.fr.includes(n))?.why}`);
}

if (import.meta.main) main();
