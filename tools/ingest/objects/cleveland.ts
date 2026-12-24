// Objects of the Cleveland Museum of Art from its Open Access records (CC0).
//   node tools/ingest/objects/cleveland.ts
// The harvest holds the whole department of Egyptian and Ancient Near Eastern Art. Only the works of Egypt are
// taken (`ofEgypt`), and a work that the museum itself calls a modern forgery is left out (`isModernWork`).
import { join } from 'node:path';
import { harvestMonth, manifestFor } from '../lib/manifest.ts';
import { RAW } from '../lib/paths.ts';
import { loadJsonFolder } from '../lib/rawcache.ts';
import { ObjectRun, type ObjIn } from './lib.ts';
import { laterClevelandLeftOut, mapClevelandLater } from './cleveland-later.ts';

export type Cma = {
  id: number; accession_number?: string; share_license_status?: string; title?: string; creation_date?: string;
  creation_date_earliest?: number; creation_date_latest?: number; culture?: string[]; technique?: string; type?: string;
  measurements?: string; provenance?: { description?: string }[]; find_spot?: string; description?: string;
  did_you_know?: string; external_resources?: { wikidata?: string[] }; url?: string; creditline?: string;
  is_highlight?: boolean; images?: { web?: { url?: string } };
  /** The museum's own grouping: "Egypt - Greco-Roman". */
  collection?: string;
};

const slim = (d: any): Cma => ({
  id: d.id, accession_number: d.accession_number, share_license_status: d.share_license_status, title: d.title,
  creation_date: d.creation_date, creation_date_earliest: d.creation_date_earliest, creation_date_latest: d.creation_date_latest,
  culture: d.culture, technique: d.technique, type: d.type, measurements: d.measurements,
  provenance: (d.provenance ?? []).map((p: any) => ({ description: p.description })), find_spot: d.find_spot,
  description: d.description, did_you_know: d.did_you_know, external_resources: { wikidata: d.external_resources?.wikidata },
  url: d.url, creditline: d.creditline, is_highlight: d.is_highlight, images: { web: { url: d.images?.web?.url } },
  collection: d.collection ?? '',
});

/**
 * True for a work of Egypt: its culture starts with "Egypt", or names Egypt in brackets ("Antonine-era Roman
 * Empire (Egypt), unknown painter"), or the record has no culture and the museum keeps it in an Egyptian
 * collection ("Egypt - Ptolemaic Dynasty").
 */
export function ofEgypt(c: Pick<Cma, 'culture' | 'collection'>): boolean {
  const culture = (c.culture?.[0] ?? '').trim();
  if (/^Egypt/i.test(culture) || /\(Egypt\)/i.test(culture)) return true;
  return culture === '' && /^Egypt\b/i.test(c.collection ?? '');
}

/**
 * True for a thing of the 19th or 20th century that was made to pass for an ancient one, where the museum says
 * so without an "or": "Egypt, Modern forgery", "Modern pastiche", "Style of late Dynasty 18 but essentially
 * modern". It is not an object of the history of Egypt (decision D139). "Roman Empire or modern forgery"
 * is a doubt of the museum about an object that may be ancient; such a record stays and carries the doubt in its
 * period.
 */
export function isModernWork(c: Pick<Cma, 'culture' | 'type'>): boolean {
  if (/\bforgery\b/i.test(c.type ?? '')) return true;
  const culture = c.culture?.[0] ?? '';
  return /(?<!\bor )\bmodern (?:forgery|pastiche)\b/i.test(culture) || /\bessentially modern\b/i.test(culture);
}

/**
 * The date as the museum prints it, without a note of the cataloguer: "before 1920    this is common era, not
 * BCE" gives "before 1920", and "INVALID" gives nothing.
 */
export function dateWords(date: string | undefined): string | undefined {
  const d = (date ?? '').split(/\s{3,}/)[0].trim();
  return /\d/.test(d) ? d : undefined;
}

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
    dateText: dateWords(c.creation_date), begin: c.creation_date_earliest, end: c.creation_date_latest, trustDates: 'numbers',
    period: parts.period, dynasty: parts.dynasty, reign: parts.reign,
    dimensions: c.measurements, accession: c.accession_number, creditLine: c.creditline,
    provenance: (c.provenance ?? []).map((p) => p.description).filter(Boolean).join(' '),
    spot: { type: c.find_spot ? 'Found at' : 'From', country: 'Egypt', site: c.find_spot ?? undefined },
    highlight: c.is_highlight === true,
    images: image && c.share_license_status === 'CC0' ? [{ base: `cleveland/${sid}`, url: image.url ?? c.images?.web?.url, licence: image.licence }] : [],
  };
}

function main(): void {
  const { items, unreadable } = loadJsonFolder<Cma>('cleveland', join(RAW, 'cleveland-open-access', 'metadata'), slim, 2);
  // The work file of an older version of this tool does not say in which collection a work is kept.
  if (items.length && !items.some((i) => typeof i.data?.collection === 'string')) throw new Error('cleveland: the work file has no collections; run again with EGYPT_FRESH=1');
  const manifest = manifestFor(['cleveland-open-access/images/']);
  const run = new ObjectRun({
    key: 'cleveland', source: 'source/cleveland-open-access', holder: 'holder/cleveland', by: 'ingest/objects-cleveland',
    creditName: 'The Cleveland Museum of Art', at: harvestMonth(manifest.values()),
  });
  for (const { data } of items) {
    if (!data || typeof data.id !== 'number') { run.leftOut('not a record'); continue; }
    if (!ofEgypt(data)) { run.leftOut('the culture is not Egypt'); continue; }
    if (isModernWork(data)) { run.leftOut('a modern forgery or a modern work in an ancient style'); continue; }
    const line = manifest.get(`cleveland-open-access/images/${data.id}.jpg`);
    run.add(mapCleveland(data, line ? { url: line.source_url, licence: line.license } : undefined));
  }
  // The works of Egypt in the other departments: textiles, Islamic and medieval art, photographs, coins.
  const later = loadJsonFolder<Cma>('cleveland-later', join(RAW, 'cleveland-open-access', 'metadata-later'), slim);
  const pictures = manifestFor(['cleveland-open-access/images-later/']);
  const have = new Set(items.map((i) => i.data?.id));
  for (const { data } of later.items) {
    if (!data || typeof data.id !== 'number' || have.has(data.id)) continue;
    const why = isModernWork(data) ? 'a modern forgery or a modern work in an ancient style' : laterClevelandLeftOut(data);
    if (why) { run.leftOut(why); continue; }
    const line = pictures.get(`cleveland-open-access/images-later/${data.id}.jpg`);
    run.add(mapClevelandLater(data, line ? { url: line.source_url, licence: line.license } : undefined));
  }
  if (unreadable.length) console.log(`cleveland: ${unreadable.length} files could not be read`);
  run.finish();
}

if (import.meta.main) main();
