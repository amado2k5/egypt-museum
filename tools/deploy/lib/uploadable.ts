// Which files of the media index may go to the bucket. The checks of a pull request ask the same (tools/check/media.ts). This is the
// last look, at the moment of the upload, and it does not trust that a check ran.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { allRecords } from '../../ingest/lib/jsonl.ts';
import { ROOT } from '../../ingest/lib/paths.ts';
import type { Rec } from '../../ingest/lib/types.ts';
import { baseOf, baseOfKey, isHidden, publishedKeys } from '../../media/lib/published.ts';

type One = Pick<Rec, 'id' | 'flags' | 'rel' | 'file' | 'play' | 'x' | 'lic' | 'img'>;

/**
 * Returns the reason why a key may not be in the bucket, or nothing. A file goes there only when a media record publishes it, the
 * licence class of the record may be copied, and it is no picture of a person who is never shown. Pure.
 */
export function uploadRule(records: Iterable<One>, licences: Record<string, { copy?: boolean }>): (key: string) => string | undefined {
  const media: One[] = [];
  const never = new Set<string>();
  const shownBy = new Map<string, string>();
  for (const r of records) {
    if (r.id.startsWith('media/')) media.push(r);
    else if (r.flags?.includes('no-depiction')) {
      never.add(r.id);
      for (const m of r.img ?? []) shownBy.set(m, r.id);
    }
  }
  const no = (m: One): string | undefined => {
    if (isHidden(m)) return `${m.id} is flagged prophet-depiction and is never shown`;
    const person = shownBy.get(m.id) ?? m.rel?.find((e) => e[0] === 'depicts' && never.has(e[1]))?.[1];
    if (person) return `${m.id} is a picture of ${person}, who is never shown`;
    return m.lic && licences[m.lic]?.copy ? undefined : `${m.id}: the licence class "${m.lic ?? ''}" does not allow copying`;
  };
  const why = new Map<string, string | undefined>();
  const bases = new Map<string, One>();
  for (const m of media) {
    const base = baseOf(m);
    if (base) bases.set(base, m);
    for (const k of publishedKeys(m)) why.set(k, no(m));
  }
  return (key) => {
    if (why.has(key)) return why.get(key);
    const m = bases.get(baseOfKey(key));
    return m ? no(m) ?? `${m.id} publishes no file of this name` : 'no media record names it';
  };
}

/** The rule for the records of this museum. */
export function readUploadRule(): (key: string) => string | undefined {
  const { classes } = JSON.parse(readFileSync(join(ROOT, 'schema', 'licences.json'), 'utf8')) as { classes: Record<string, { copy?: boolean }> };
  return uploadRule(allRecords(), classes);
}
