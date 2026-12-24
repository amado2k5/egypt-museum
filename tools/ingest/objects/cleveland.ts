// Objects of the Cleveland Museum of Art from its Open Access records (CC0).
//   node tools/ingest/objects/cleveland.ts
// The harvest holds the whole department of Egyptian and Ancient Near Eastern Art. Only the works whose culture
// starts with "Egypt" are taken.
import { join } from 'node:path';
import { harvestMonth, manifestFor } from '../lib/manifest.ts';
import { RAW } from '../lib/paths.ts';
import { loadJsonFolder } from '../lib/rawcache.ts';
import { ObjectRun, type ObjIn } from './lib.ts';

type Cma = {
  id: number; accession_number?: string; share_license_status?: string; title?: string; creation_date?: string;
  creation_date_earliest?: number; creation_date_latest?: number; culture?: string[]; technique?: string; type?: string;
  measurements?: string; provenance?: { description?: string }[]; find_spot?: string; description?: string;
  did_you_know?: string; external_resources?: { wikidata?: string[] }; url?: string; creditline?: string;
  is_highlight?: boolean; images?: { web?: { url?: string } };
};

const slim = (d: any): Cma => ({
  id: d.id, accession_number: d.accession_number, share_license_status: d.share_license_status, title: d.title,
  creation_date: d.creation_date, creation_date_earliest: d.creation_date_earliest, creation_date_latest: d.creation_date_latest,
  culture: d.culture, technique: d.technique, type: d.type, measurements: d.measurements,
  provenance: (d.provenance ?? []).map((p: any) => ({ description: p.description })), find_spot: d.find_spot,
  description: d.description, did_you_know: d.did_you_know, external_resources: { wikidata: d.external_resources?.wikidata },
  url: d.url, creditline: d.creditline, is_highlight: d.is_highlight, images: { web: { url: d.images?.web?.url } },
});

/** "Egypt, New Kingdom (1540–1069 BCE), Dynasty 18, reign of Amenhotep III (1390–1352 BCE)" in its parts. */
export function cultureParts(culture: string): { period: string; dynasty?: string; reign?: string } {
  const period = culture.replace(/^Egypt(?:ian)?,\s*/, '');
  const dynasty = /Dynast(?:y|ies) \d{1,2}(?:\s*[–-]\s*\d{1,2})?/i.exec(culture)?.[0];
  const reign = /\b((?:joint )?reigns? of [^,(]+)/i.exec(culture)?.[1].trim();
  return { period, dynasty, reign };
}

export function mapCleveland(c: Cma, image: { url?: string; licence?: string } | undefined): ObjIn {
  const sid = String(c.id);
  const culture = c.culture?.[0] ?? '';
  const parts = cultureParts(culture);
  const q = /Q\d+$/.exec(c.external_resources?.wikidata?.[0] ?? '')?.[0];
  return {
    sid, url: c.url || `https://www.clevelandart.org/art/${c.accession_number}`, wikidata: q,
    title: c.title, classification: c.type, kindText: { title: c.title, classification: c.type },
    medium: c.technique, about: [c.description, c.did_you_know].filter(Boolean).join(' '),
    dateText: c.creation_date, begin: c.creation_date_earliest, end: c.creation_date_latest, trustDates: 'numbers',
    period: parts.period, dynasty: parts.dynasty, reign: parts.reign,
    dimensions: c.measurements, accession: c.accession_number, creditLine: c.creditline,
    provenance: (c.provenance ?? []).map((p) => p.description).filter(Boolean).join(' '),
    spot: { type: c.find_spot ? 'Found at' : 'From', country: 'Egypt', site: c.find_spot ?? undefined },
    highlight: c.is_highlight === true,
    images: image && c.share_license_status === 'CC0' ? [{ base: `cleveland/${sid}`, url: image.url ?? c.images?.web?.url, licence: image.licence }] : [],
  };
}

function main(): void {
  const { items, unreadable } = loadJsonFolder<Cma>('cleveland', join(RAW, 'cleveland-open-access', 'metadata'), slim);
  const manifest = manifestFor(['cleveland-open-access/images/']);
  const run = new ObjectRun({
    key: 'cleveland', source: 'source/cleveland-open-access', holder: 'holder/cleveland', by: 'ingest/objects-cleveland',
    creditName: 'The Cleveland Museum of Art', at: harvestMonth(manifest.values()),
  });
  for (const { data } of items) {
    if (!data || typeof data.id !== 'number') { run.leftOut('not a record'); continue; }
    if (!/^Egypt/i.test(data.culture?.[0] ?? '')) { run.leftOut('the culture is not Egypt'); continue; }
    if (/\bforgery\b/i.test(data.type ?? '')) { run.leftOut('marked as a forgery'); continue; }
    const line = manifest.get(`cleveland-open-access/images/${data.id}.jpg`);
    run.add(mapCleveland(data, line ? { url: line.source_url, licence: line.license } : undefined));
  }
  if (unreadable.length) console.log(`cleveland: ${unreadable.length} files could not be read`);
  run.finish();
}

if (import.meta.main) main();
