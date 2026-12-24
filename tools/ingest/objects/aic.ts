// Objects of the Art Institute of Chicago from its public API (records under CC0).
// The first harvest took no pictures. The second took a few: the picture server refused after 65, and the harvest
// stopped there. A work without a picture keeps its link to the museum.
//   node tools/ingest/objects/aic.ts
// The museum's `description` texts are not under CC0. They are read by the flag classifiers and are not copied.
import { join } from 'node:path';
import { harvestMonth, manifestFor } from '../lib/manifest.ts';
import { RAW } from '../lib/paths.ts';
import { loadJsonFolder } from '../lib/rawcache.ts';
import { laterSpan } from '../lib/later-date.ts';
import { laterBase } from '../../media/lib/originals.ts';
import { ObjectRun, type ObjIn } from './lib.ts';

type Aic = {
  id: number; main_reference_number?: string; title?: string; date_start?: number; date_end?: number;
  date_display?: string; place_of_origin?: string; medium_display?: string; dimensions?: string; credit_line?: string;
  classification_title?: string; artwork_type_title?: string; provenance_text?: string; is_public_domain?: boolean;
  style_title?: string; artist_display?: string; description?: string; short_description?: string;
};

const slim = (d: any): Aic => ({
  id: d.id, main_reference_number: d.main_reference_number, title: d.title, date_start: d.date_start, date_end: d.date_end,
  date_display: d.date_display, place_of_origin: d.place_of_origin, medium_display: d.medium_display,
  dimensions: d.dimensions, credit_line: d.credit_line, classification_title: d.classification_title,
  artwork_type_title: d.artwork_type_title, provenance_text: d.provenance_text, is_public_domain: d.is_public_domain,
  style_title: d.style_title, artist_display: d.artist_display, description: d.description,
  short_description: d.short_description,
});

/** The place of making. The museum hedges inside the name: "possibly Akhmin", "probably from Hawara, Egypt". */
export function aicSpot(country: string | undefined, site: string | undefined): ObjIn['spot'] {
  if (!site || /^\d/.test(site)) return { type: 'Made in', country };
  const hedge = /^(possibly|probably|perhaps)\b/i.exec(site)?.[1].toLowerCase();
  const name = site.replace(/^(?:possibly|probably|perhaps)\s+(?:from\s+)?/i, '').replace(/,\s*Egypt\s*$/i, '').trim();
  return { type: hedge ? `${hedge[0].toUpperCase()}${hedge.slice(1)} made in` : 'Made in', country, site: name || undefined };
}

/**
 * The place of a record of the second harvest. The museum writes the town there: "Old Cairo", "Alexandria". Two towns of
 * other lands have the same names, so the caller says that the record is of Egypt.
 */
export function aicTown(place: string | undefined): { country: string; site?: string } | undefined {
  const p = (place ?? '').trim();
  if (/^(?:Old Cairo|Cairo|Alexandria|Fustat|Akhmim|Antinoe|Aswan|Luxor|Thebes|Saqqara|Giza)$/i.test(p)) return { country: 'Egypt', site: p };
  return undefined;
}

export function mapAic(a: Aic, image?: { url?: string; licence?: string }): ObjIn {
  const sid = String(a.id);
  // For a work with no named maker the museum writes the place here: "Egypt, Akhmim".
  const site = /^(?:Ancient )?Egypt(?:ian)?[,;]\s*(.+)$/i.exec((a.artist_display ?? '').split('\n')[0])?.[1];
  const display = /^unknown$/i.test(a.date_display?.trim() ?? '') ? '' : a.date_display ?? '';
  const town = site ? undefined : aicTown(a.place_of_origin);
  return {
    sid, url: `https://www.artic.edu/artworks/${sid}`,
    name: a.classification_title, title: a.title, classification: a.artwork_type_title, medium: a.medium_display,
    about: [a.short_description, a.description].filter(Boolean).join(' ').replace(/<[^>]+>/g, ' '),
    dateText: display, begin: a.date_start, end: a.date_end, trustDates: 'numbers',
    period: display.replace(/\s*\([^)]*\)/g, '').split(',').filter((p) => /period|kingdom|dynast|ptolema|roman|byzantine|coptic|islamic|umayyad|abbasid|tulunid|fatimid|ayyubid|mamluk|ottoman/i.test(p)).join(',').trim() || a.style_title,
    dynasty: /Dynast(?:y|ies) \d{1,2}(?:\s*[–-]\s*\d{1,2})?/i.exec(display)?.[0],
    reign: /\b(reigns? of [^,(]+)/i.exec(display)?.[1].trim(),
    dimensions: a.dimensions, accession: a.main_reference_number, creditLine: a.credit_line,
    provenance: a.provenance_text,
    spot: town ? { type: 'Made in', ...town } : aicSpot(a.place_of_origin, site),
    images: image && a.is_public_domain === true ? [{ base: laterBase('aic', sid), url: image.url, licence: image.licence }] : [],
  };
}

/**
 * False for a thing of Alexandria in Virginia: a record whose place is only the name of a town, and that names an
 * American place or maker. A sketch that an American drew in Egypt has the place "Egypt" and stays.
 */
export function isEgyptAic(a: Pick<Aic, 'place_of_origin' | 'artist_display' | 'title'>): boolean {
  return /\begypt/i.test(a.place_of_origin ?? '') || !/virginia|american/i.test(`${a.place_of_origin ?? ''} ${a.artist_display ?? ''} ${a.title ?? ''}`);
}

/** The dates of a record of the second harvest that lies after the pharaohs; an older one is read as before. */
function laterSpanOf(a: Aic): Pick<ObjIn, 'span'> {
  return (a.date_start ?? -1) >= 250 ? { span: laterSpan(a.date_display, a.date_start, a.date_end) } : {};
}

function main(): void {
  const { items, unreadable } = loadJsonFolder<Aic>('aic', join(RAW, 'museums', 'aic', 'metadata'), slim);
  // The records that the first harvest missed: the search of the museum answers 1,000 works to one question.
  const later = loadJsonFolder<Aic>('aic-later', join(RAW, 'museums', 'aic', 'metadata-later'), slim);
  const manifest = manifestFor(['museums/aic/metadata/']);
  const pictures = manifestFor(['museums/aic/images/']);
  const picture = (id: number) => { const l = pictures.get(`museums/aic/images/${id}.jpg`); return l ? { url: l.source_url, licence: l.license } : undefined; };
  const run = new ObjectRun({
    key: 'aic', source: 'source/aic-open-access', holder: 'holder/aic', by: 'ingest/objects-aic',
    creditName: 'The Art Institute of Chicago', at: harvestMonth(manifest.values()),
  });
  for (const { data } of items) {
    if (!data || typeof data.id !== 'number') { run.leftOut('not a record'); continue; }
    run.add(mapAic(data, picture(data.id)));
  }
  const have = new Set(items.map((i) => i.data?.id));
  for (const { data } of later.items) {
    if (!data || typeof data.id !== 'number' || have.has(data.id)) continue;
    if (!isEgyptAic(data)) { run.leftOut('Alexandria or Cairo is a town of another land'); continue; }
    run.add({ ...mapAic(data, picture(data.id)), ...laterSpanOf(data), shard: 'aic-later' });
  }
  if (unreadable.length) console.log(`aic: ${unreadable.length} files could not be read`);
  run.finish();
}

if (import.meta.main) main();
