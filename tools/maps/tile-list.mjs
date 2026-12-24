#!/usr/bin/env node
// Writes derived/tiles/tiles.json: the name, the size and the SHA-256 of every PMTiles archive of the land under the
// atlas. The archives themselves are not in git; they are assets of the release "media-packs", and the Media
// workflow brings them to R2 (tools/deploy/publish-tiles.mjs). Run it after a new build of the basemap
// (docs/engineering/07-maps.md), then upload the same files to the release.
//
//   node tools/maps/tile-list.mjs --from <folder with *.pmtiles> [--out derived/tiles/tiles.json]
import { mkdir, open, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isMain, parseArgs } from '../deploy/lib/args.mjs';
import { hashFile } from '../deploy/manifest.mjs';
import { TILES_LIST, parseTileList } from '../deploy/publish-tiles.mjs';

/** The first bytes of a PMTiles archive of version 3. */
export const PMTILES_MAGIC = Buffer.from('PMTiles\x03', 'latin1');

/** The list of the archives of a folder. A file that is not a PMTiles archive of version 3 stops the tool. */
export async function tileList(folder) {
  const names = (await readdir(folder)).filter((name) => name.endsWith('.pmtiles') && !name.startsWith('.')).sort();
  const archives = [];
  for (const name of names) {
    const handle = await open(join(folder, name), 'r');
    try {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(PMTILES_MAGIC.length), 0, PMTILES_MAGIC.length, 0);
      if (bytesRead < PMTILES_MAGIC.length || !buffer.equals(PMTILES_MAGIC)) throw new Error(`${name} is not a PMTiles archive of version 3`);
    } finally {
      await handle.close();
    }
    const { h, n } = await hashFile(join(folder, name));
    archives.push({ name, sha256: h, bytes: n });
  }
  parseTileList({ v: 1, archives }, folder);
  return { v: 1, archives };
}

if (isMain(import.meta.url)) {
  try {
    const options = parseArgs(process.argv.slice(2), { values: ['from', 'out'] });
    if (!options.from) throw Object.assign(new Error('--from is needed'), { usage: true });
    const list = await tileList(options.from);
    const out = options.out ?? TILES_LIST;
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, `${JSON.stringify(list, null, 1)}\n`);
    for (const a of list.archives) console.log(`${a.name}  ${a.bytes} bytes  ${a.sha256}`);
    console.log(`written: ${out}`);
  } catch (error) {
    console.error(error.usage ? `${error.message}\nusage: node tools/maps/tile-list.mjs --from <folder with *.pmtiles> [--out ${TILES_LIST}]` : error.message);
    process.exit(error.usage ? 2 : 1);
  }
}
