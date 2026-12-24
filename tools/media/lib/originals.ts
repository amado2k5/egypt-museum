// Where the harvested pictures are, and the permanent name ("base") of each one.
// The base carries the source and the source's own id (`met/546454`), so a derivative's address never changes.
// This list is made from the harvest only (file names, and the Smithsonian's own record ids): it does not read
// `data/`, so the probe and the ingest tools agree on every base.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl } from '../../ingest/lib/jsonl.ts';
import { RAW } from '../../ingest/lib/paths.ts';
import { slugify } from '../../ingest/lib/slug.ts';

export type Original = { base: string; path: string; source: string };

/** Formats that the derive tool reads. Video, PDF, DjVu, sound and SVG files of the Commons sets are left out. */
export const RASTER = /\.(jpe?g|png|tiff?|gif|webp)$/i;

function list(dir: string): string[] {
  const full = join(RAW, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full).filter((f) => !f.startsWith('._') && !f.endsWith('.part')).sort();
}

/** The Smithsonian units that hold objects (not `sil`, which is library books). */
export const SI_UNITS = ['fsg', 'chndm', 'nmah', 'nmnhanthro'] as const;

/** The slug of a Smithsonian record, from its own `record_ID` (`fsg_F1909.1185` gives `fsg-f1909-1185`). */
export function siSlug(recordId: string): string {
  return slugify(recordId);
}

/** The museums of the later objects, and the folders of their pictures. */
export const LATER: [string, string][] = [
  ['met', 'met-open-access/images-later'], ['cleveland', 'cleveland-open-access/images-later'], ['aic', 'museums/aic/images'],
];

/** The base of the picture of a later object: `later/met-447000`. */
export function laterBase(museum: string, sid: string | number): string {
  return `later/${museum}-${sid}`;
}

export const SOURCES = ['met', 'cleveland', 'walters', 'wellcome', 'si', 'commons', 'later'] as const;
export type SourceName = (typeof SOURCES)[number];

/** Every harvested picture of the named sources (all when none is named), in a stable order. */
export function* originals(sources: readonly string[] = SOURCES): Generator<Original> {
  const simple: [string, string][] = [
    ['met', 'met-open-access/images'], ['cleveland', 'cleveland-open-access/images'],
    ['walters', 'museums/walters/images'], ['wellcome', 'museums/wellcome/images'],
  ];
  for (const [source, dir] of simple) {
    if (!sources.includes(source)) continue;
    for (const f of list(dir)) {
      if (!RASTER.test(f)) continue;
      const stem = f.slice(0, f.lastIndexOf('.'));
      if (!/^[A-Za-z0-9-]+$/.test(stem)) continue;
      yield { base: `${source}/${stem.toLowerCase()}`, path: `${dir}/${f}`, source };
    }
  }
  // The later objects (from late Roman times to the 20th century) were harvested after the first packs were made.
  // Their pictures have bases of their own, so that they travel in packs of their own (`pack-family.ts`).
  if (sources.includes('later')) {
    for (const [museum, dir] of LATER) {
      for (const f of list(dir)) if (/^\d+\.jpg$/.test(f)) yield { base: laterBase(museum, f.slice(0, -4)), path: `${dir}/${f}`, source: 'later' };
    }
  }
  if (sources.includes('si')) {
    for (const unit of SI_UNITS) {
      const dir = `museums/smithsonian/${unit}`;
      const files = list(`${dir}/images`);
      if (!files.length) continue;
      // File names are `<EDAN id>-<n>.jpg`; the base uses the record's own id.
      const slugOf = new Map<string, string>();
      for (const r of readJsonl<any>(join(RAW, dir, 'records.jsonl'))) {
        const rid = r?.content?.descriptiveNonRepeating?.record_ID;
        if (typeof r?.id === 'string' && typeof rid === 'string') slugOf.set(r.id, siSlug(rid));
      }
      for (const f of files) {
        const m = /^(.+)-(\d+)\.(jpe?g|png)$/i.exec(f);
        const slug = m && slugOf.get(m[1]);
        if (!m || !slug) continue;
        yield { base: `si/${slug}-${m[2]}`, path: `${dir}/images/${f}`, source: 'si' };
      }
    }
  }
  if (sources.includes('commons')) {
    const root = 'images/commons';
    const seen = new Set<string>();
    for (const set of list(root)) {
      for (const f of list(`${root}/${set}`)) {
        const m = /^(\d+)\.([A-Za-z0-9]+)$/.exec(f);
        if (!m || !RASTER.test(f)) continue;
        // A file can be in two sets (two categories). The first set in the alphabet keeps it.
        if (seen.has(m[1])) continue;
        seen.add(m[1]);
        yield { base: `commons/${m[1]}`, path: `${root}/${set}/${f}`, source: 'commons' };
      }
    }
  }
}
