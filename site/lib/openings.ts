// The picture that opens a chapter, a part of the River and a hall. Every picture was chosen by hand: site/config/openings.json.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { R, Store } from './store.ts';

export type Opening = { media: string; of: string; says: string; alt: string };
export type Openings = { chapters: Record<string, Opening>; reaches: Record<string, Opening>; halls: Record<string, Opening> };

let read: Openings | undefined;
export function openings(): Openings {
  return read ??= JSON.parse(readFileSync(join(ROOT, 'site', 'config', 'openings.json'), 'utf8')) as Openings;
}

/** Marks of a picture that never opens a page: a depiction that the museum does not show, and human remains. */
const NOT_AT_THE_HEAD = ['no-depiction', 'prophet-depiction', 'human-remains'];

/** The picture and its record, or nothing when one of them left the museum or carries a mark. */
export function openingOf(store: Store, o: Opening | undefined): { media: R; of: R; tall: boolean; says: string; alt: string } | undefined {
  const media = o && store.byId.get(`media/${o.media}`);
  const of = o && store.byId.get(o.of);
  if (!o || !media?.file || !of?.url) return undefined;
  if ([...(media.flags ?? []), ...(of.flags ?? [])].some((f) => NOT_AT_THE_HEAD.includes(f))) return undefined;
  return { media, of, tall: (media.file.oh ?? 3) > (media.file.ow ?? 4), says: o.says, alt: o.alt };
}
