// Media records for the harvested pictures of Wikimedia Commons: `data/media/commons-<nn>.jsonl`.
//   node tools/ingest/commons-media.ts                 the sets named in SETS below
//   node tools/ingest/commons-media.ts bonfils …       these sets and no others (to try a set before it is added)
// Each record has the licence class, the author credit and the address of the Commons file page. The two flag
// classifiers read the title, the categories and the description. The records carry no edges: the Commons ingest
// tool links pictures to monuments and events.
// Run `node tools/media/probe.ts commons` first, and `node tools/media/derive.ts` and `node tools/media/pack.ts` after.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { FORMAT } from '../media/lib/format.ts';
import { usablePictures } from '../media/lib/probe.ts';
import { widthsFor } from '../media/lib/widths.ts';
import { commonsFlagWords, commonsMediaRecord, type Sidecar } from './lib/commons-media.ts';
import { writeShards } from './lib/jsonl.ts';
import { harvestMonth, manifestFor } from './lib/manifest.ts';
import { DATA, RAW, WORK } from './lib/paths.ts';
import { loadJsonFolder } from './lib/rawcache.ts';
import type { Rec } from './lib/types.ts';

// The sets whose pictures are in the museum: folders of `images/commons/` in the harvest. To add a set, move its
// name from WAITING to SETS, run this tool, then `node tools/media/derive.ts --sets <name>` and
// `node tools/media/pack.ts`, and commit the records and the pack index together (the check `licences` asks for
// every file of every record).
export const SETS: string[] = ['bonfils', 'david-roberts-egypt', 'frith-egypt', 'lepsius-denkmaeler', 'prisse-d-avesnes'];
/** Sets of the harvest whose pictures are not derived yet. `docs/engineering/08-media.md`, section 10, says why. */
export const WAITING: string[] = [
  'description-de-l-egypte', 'egyptian-revolution-1919', 'egyptian-revolution-1952', 'egyptian-revolution-2011',
  'elephantine-papyri', 'history-of-cairo', 'islamic-architecture-cairo', 'october-war-1973', 'suez-crisis',
];

function main(): void {
  const root = join(RAW, 'images', 'commons');
  const sets = process.argv.slice(2).length ? process.argv.slice(2) : SETS;
  const pictures = usablePictures();
  const at = harvestMonth(manifestFor(['images/commons/']).values());
  const recs: Rec[] = [];
  const stats: Record<string, number> = {};
  const bump = (k: string) => { stats[k] = (stats[k] ?? 0) + 1; };
  const flagSamples: Record<string, string[]> = { 'human-remains': [], 'prophet-depiction': [] };
  const perSet: Record<string, number> = {};
  for (const set of sets) {
    const dir = join(root, set);
    if (!existsSync(dir)) throw new Error(`There is no Commons set "${set}" in the harvest`);
    // The sidecars are read once and kept in a work file: the harvest drive is slow with many small files.
    const loaded = loadJsonFolder<Sidecar>(`commons-${set}`, dir, (raw) => raw as Sidecar);
    for (const f of loaded.unreadable) { bump('the sidecar is not JSON'); console.log(`  not JSON: ${set}/${f}`); }
    for (const { file: f, data: s } of loaded.items) {
      if (!/^\d+\.json$/.test(f)) continue;
      const pageid = f.slice(0, -5);
      const p = pictures.get(`commons/${pageid}`);
      // A file is kept by the first set that holds it; the probe index says which path that is.
      if (!p) { bump('no usable picture (not a raster file, too small, unreadable, or failed)'); continue; }
      if (!p.path.startsWith(`images/commons/${set}/`)) { bump('kept by another set'); continue; }
      const made = commonsMediaRecord({ ...s, pageid, set }, { base: p.base, w: widthsFor(p.ow!), ow: p.ow!, oh: p.oh!, fmt: FORMAT }, at);
      if ('why' in made) { bump(made.why.replace(/"[^"]*"/, '…')); continue; }
      if (findBlocked(JSON.stringify(made.rec)).length) { bump('left out by the content-safety rule'); continue; }
      for (const { flag, why } of made.rec.flags ? commonsFlagWords({ ...s, pageid, set }) : []) {
        bump(`flag ${flag}`);
        flagSamples[flag]?.push(`${made.rec.id} | ${set} | ${made.rec.label} | because of: ${why}`);
      }
      recs.push(made.rec);
      perSet[set] = (perSet[set] ?? 0) + 1;
      bump('written');
    }
  }
  if (recs.length) writeShards('media', 'commons', recs);
  else for (const f of existsSync(join(DATA, 'media')) ? readdirSync(join(DATA, 'media')) : []) if (/^commons-\d\d\.jsonl$/.test(f)) rmSync(join(DATA, 'media', f));
  mkdirSync(join(WORK, 'objects'), { recursive: true });
  writeFileSync(join(WORK, 'objects', 'commons-stats.json'), JSON.stringify({ sets, perSet, stats, flagSamples }, null, 1) + '\n');
  console.log(`commons: sets ${sets.join(', ') || '(none)'}; ${JSON.stringify(stats)}`);
}

if (import.meta.main) main();
