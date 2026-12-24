// Finds the derivative files of pictures of Wikimedia Commons that must never be shown, and removes them when asked.
//   node tools/media/hidden-files.ts            lists the files and changes nothing
//   node tools/media/hidden-files.ts --remove   removes them from `$EGYPT_WORK/media/commons/`
//
// A picture is flagged `prophet-depiction` by the words of its title, or later by a person who looked at it
// (schema/media-review/commons.json). When the flag comes after the derivatives were made, the files are still on
// the disk: no pack holds them (`pack.ts` packs only what the records publish), but the local server answers for
// every file of the folder. This tool names exactly those files: the files of every Commons media record that is
// hidden, and of every picture that the list of looks flags `prophet-depiction`, with or without a record.
// It removes nothing else; `pack.ts --prune` removes every file that no record publishes, which is far more.
//
// The publisher of the media bucket never deletes: a file that was uploaded before its picture was flagged stays
// in the bucket. The keys that this tool prints are the keys to delete there by hand.
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { allRecords } from '../ingest/lib/jsonl.ts';
import type { Rec } from '../ingest/lib/types.ts';
import { ROOT, WORK } from '../ingest/lib/paths.ts';
import { baseOf, baseOfKey, isHidden } from './lib/published.ts';

/** The bases (`commons/<page id>`) of the Commons pictures that must never be shown. Pure. */
export function hiddenBases(
  media: Iterable<Pick<Rec, 'id' | 'flags' | 'file' | 'x'>>,
  flagged: { id: string; flag: string }[],
): Set<string> {
  const bases = new Set<string>();
  for (const rec of media) {
    if (!rec.id.startsWith('media/commons-') || !isHidden(rec)) continue;
    const base = baseOf(rec);
    if (base) bases.add(base);
  }
  for (const e of flagged) {
    const m = /^media\/commons-(\d+)$/.exec(e.id);
    if (m && e.flag === 'prophet-depiction') bases.add(`commons/${m[1]}`);
  }
  return bases;
}

function main(): void {
  const remove = process.argv.includes('--remove');
  const review = JSON.parse(readFileSync(join(ROOT, 'schema', 'media-review', 'commons.json'), 'utf8')) as { flag: { id: string; flag: string }[] };
  const bases = hiddenBases(allRecords(['media']), review.flag);
  const dir = join(WORK, 'media', 'commons');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => bases.has(baseOfKey(`commons/${f}`))).sort() : [];
  for (const f of files) {
    console.log(`commons/${f}`);
    if (remove) rmSync(join(dir, f));
  }
  console.log(`${bases.size} pictures of Wikimedia Commons must never be shown; ${files.length} of their files ${remove ? 'were removed from' : 'are in'} ${dir}${remove || !files.length ? '' : ' (--remove removes them)'}`);
}

if (import.meta.main) main();
