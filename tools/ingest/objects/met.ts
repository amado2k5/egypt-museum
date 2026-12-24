// Objects of the Metropolitan Museum of Art, New York, from its Open Access records (CC0).
//   node tools/ingest/objects/met.ts
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { harvestMonth, manifestFor } from '../lib/manifest.ts';
import { RAW } from '../lib/paths.ts';
import { loadJsonFolder } from '../lib/rawcache.ts';
import { ObjectRun, type ObjIn } from './lib.ts';
import { isLaterMet, laterLeftOut, mapMetLater, withCsv } from './met-later.ts';

export type Met = {
  objectID: number; isHighlight?: boolean; accessionNumber?: string; isPublicDomain?: boolean; primaryImage?: string;
  objectName?: string; title?: string; period?: string; dynasty?: string; reign?: string; objectDate?: string;
  objectBeginDate?: number; objectEndDate?: number; medium?: string; dimensions?: string; creditLine?: string;
  geographyType?: string; country?: string; region?: string; subregion?: string; locale?: string; locus?: string;
  excavation?: string; objectURL?: string; objectWikidata_URL?: string; artistDisplayName?: string; artistRole?: string;
  classification?: string; culture?: string; department?: string;
  /** The subject terms that the Met gives to the object: "Christ", "Virgin Mary", "Mummies". */
  tags?: string[];
  // The fields that only the departments beside Egyptian Art fill. A field with several values holds them with "|".
  city?: string; state?: string; county?: string; artistNationality?: string; constituents?: { name?: string; role?: string }[] | null;
};

const KEEP: (keyof Met)[] = ['objectID', 'isHighlight', 'accessionNumber', 'isPublicDomain', 'primaryImage', 'objectName',
  'title', 'period', 'dynasty', 'reign', 'objectDate', 'objectBeginDate', 'objectEndDate', 'medium', 'dimensions',
  'creditLine', 'geographyType', 'country', 'region', 'subregion', 'locale', 'locus', 'excavation', 'objectURL',
  'objectWikidata_URL', 'artistDisplayName', 'artistRole', 'classification', 'culture', 'department'];

/** A modern thing that the Met marks as such: a replica, a model of a building, a modern setting. */
export function isModernMet(m: Met): boolean {
  const period = (m.period ?? '').toLowerCase();
  const name = (m.objectName ?? '').toLowerCase();
  const title = (m.title ?? '').toLowerCase();
  if (/\(replica\)|\breplica\b|\breproduction\b|\bplaster cast\b|\belectrotype\b/.test(`${name} ${title}`)) return true;
  // "Modern" as the period of the object itself. "Late Period and Modern" is an old thing with a new part.
  if (/^modern\b/.test(period) && !/\band\b/.test(period)) return true;
  return /^modern setting\b/.test(title) || /^inlay, modern$/.test(name);
}

/**
 * For some records the Met gives a grey card with words ("Consult primary record", "Images restricted") where
 * the picture would be. The card is not a picture of the object.
 */
export function isPlaceholder(url: string | undefined): boolean {
  return /\/(?:image-number-only|Images-Restricted)\.jpe?g$/i.test(url ?? '');
}

/**
 * An address as it can be followed. The Met has file names with spaces, some with two in a row
 * ("16.10.400  1.jpg"); as text the two would become one, and the address would lead nowhere.
 */
export function address(url: string | undefined): string | undefined {
  return url?.trim().replace(/ /g, '%20');
}

export function mapMet(m: Met, image: { url?: string; licence?: string } | undefined): ObjIn {
  const sid = String(m.objectID);
  // "See 58.44.2a": the object is a part of another object, and the title only points to that record.
  const pointer = /^see\s+[\w.,\s–-]+$/i.test((m.title ?? '').trim());
  const shown = image && m.isPublicDomain !== false && !isPlaceholder(m.primaryImage) && !isPlaceholder(image.url);
  const facsimile = /^facsimile\b|restored copy/i.test(m.objectName ?? '');
  const q = /Q\d+$/.exec(m.objectWikidata_URL ?? '')?.[0];
  return {
    sid,
    url: m.objectURL || `https://www.metmuseum.org/art/collection/search/${sid}`,
    wikidata: q,
    name: m.objectName, title: pointer ? undefined : m.title, classification: m.classification, medium: m.medium,
    // The prophet rule reads the Met's subject terms as it reads a title: "Christ", "Virgin Mary", "Crucifixion".
    subjects: m.tags,
    moreFacts: pointer ? [{ k: 'note', v: m.title!.trim() }] : [],
    dateText: m.objectDate, begin: m.objectBeginDate, end: m.objectEndDate,
    period: m.period, dynasty: m.dynasty, reign: m.reign, culture: m.culture,
    dimensions: m.dimensions, accession: m.accessionNumber, creditLine: m.creditLine,
    maker: m.artistDisplayName ? `${m.artistDisplayName}${m.artistRole ? ` (${m.artistRole})` : ''}` : undefined,
    spot: {
      type: m.geographyType, country: m.country, region: m.region, subregion: m.subregion, locale: m.locale,
      locus: m.locus, excavation: m.excavation,
    },
    highlight: m.isHighlight === true,
    images: shown ? [{ base: `met/${sid}`, url: address(image.url ?? m.primaryImage), licence: image.licence }] : [],
    ...(facsimile ? { x: { facsimile: true } } : {}),
  };
}

const slim = (d: any, keep: (keyof Met)[]): Met => {
  const out: Record<string, unknown> = {};
  for (const k of keep) if ((d as Met)[k] !== undefined) out[k] = (d as Met)[k];
  out.tags = ((d.tags ?? []) as { term?: string }[]).map((t) => t?.term).filter(Boolean);
  return out as Met;
};

/**
 * The records of the other departments (`metadata-later`), chosen from the Open Access table of the Met by
 * `scripts/later_objects.py`. The folder may hold more records than the list; only those of the list are taken.
 */
function laterRecords(): Met[] {
  const base = join(RAW, 'met-open-access');
  const list = join(base, 'later-objectIDs.json');
  if (!existsSync(list)) return [];
  const chosen = JSON.parse(readFileSync(list, 'utf8')) as Record<string, { places?: Partial<Met>; culture?: string }>;
  const { items, unreadable } = loadJsonFolder<Met>('met-later', join(base, 'metadata-later'), (d) => slim(d, [...KEEP, 'city', 'state', 'county', 'artistNationality', 'constituents']));
  if (unreadable.length) console.log(`met: ${unreadable.length} files of the later objects could not be read`);
  return items.map((i) => i.data).filter((d) => d && typeof d.objectID === 'number' && chosen[d.objectID] && isLaterMet(d))
    .map((d) => withCsv(d, chosen[d.objectID]));
}

function main(): void {
  const dir = join(RAW, 'met-open-access', 'metadata');
  const { items, unreadable } = loadJsonFolder<Met>('met', dir, (d) => slim(d, KEEP), 2);
  // The work file of an older version of this tool has no subject terms, and the prophet rule would not see them.
  if (items.length && !items.some((i) => Array.isArray(i.data?.tags))) throw new Error('met: the work file has no subject terms; run again with EGYPT_FRESH=1');
  const manifest = manifestFor(['met-open-access/images/']);
  const run = new ObjectRun({
    key: 'met', source: 'source/met-open-access', holder: 'holder/met', by: 'ingest/objects-met',
    creditName: 'The Metropolitan Museum of Art, New York', at: harvestMonth(manifest.values()),
  });
  for (const { data } of items) {
    if (!data || typeof data.objectID !== 'number') { run.leftOut('not a record'); continue; }
    if (isModernMet(data)) { run.leftOut('a modern replica, model or setting'); continue; }
    const line = manifest.get(`met-open-access/images/${data.objectID}.jpg`);
    run.add(mapMet(data, line ? { url: line.source_url, licence: line.license } : undefined));
  }
  const pictures = manifestFor(['met-open-access/images-later/']);
  for (const data of laterRecords()) {
    const why = isModernMet(data) ? 'a modern replica, model or setting' : laterLeftOut(data);
    if (why) { run.leftOut(why); continue; }
    const line = pictures.get(`met-open-access/images-later/${data.objectID}.jpg`);
    run.add(mapMetLater(data, line ? { url: line.source_url, licence: line.license } : undefined));
  }
  if (unreadable.length) console.log(`met: ${unreadable.length} files could not be read`);
  run.finish();
}

if (import.meta.main) main();
