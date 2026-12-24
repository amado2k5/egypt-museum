// Objects of the Art Institute of Chicago from its public API (records under CC0; no pictures were harvested).
//   node tools/ingest/objects/aic.ts
// The museum's `description` texts are not under CC0. They are read by the flag classifiers and are not copied.
import { join } from 'node:path';
import { harvestMonth, manifestFor } from '../lib/manifest.ts';
import { RAW } from '../lib/paths.ts';
import { loadJsonFolder } from '../lib/rawcache.ts';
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

export function mapAic(a: Aic): ObjIn {
  const sid = String(a.id);
  // For a work with no named maker the museum writes the place here: "Egypt, Akhmim".
  const site = /^(?:Ancient )?Egypt(?:ian)?[,;]\s*(.+)$/i.exec((a.artist_display ?? '').split('\n')[0])?.[1];
  const display = a.date_display ?? '';
  return {
    sid, url: `https://www.artic.edu/artworks/${sid}`,
    name: a.classification_title, title: a.title, classification: a.artwork_type_title, medium: a.medium_display,
    about: [a.short_description, a.description].filter(Boolean).join(' ').replace(/<[^>]+>/g, ' '),
    dateText: display, begin: a.date_start, end: a.date_end, trustDates: 'numbers',
    period: display.replace(/\s*\([^)]*\)/g, '').split(',').filter((p) => /period|kingdom|dynast|ptolema|roman|byzantine|coptic|islamic|fatimid|mamluk|ottoman/i.test(p)).join(',').trim() || a.style_title,
    dynasty: /Dynast(?:y|ies) \d{1,2}(?:\s*[–-]\s*\d{1,2})?/i.exec(display)?.[0],
    reign: /\b(reigns? of [^,(]+)/i.exec(display)?.[1].trim(),
    dimensions: a.dimensions, accession: a.main_reference_number, creditLine: a.credit_line,
    provenance: a.provenance_text,
    spot: aicSpot(a.place_of_origin, site),
  };
}

function main(): void {
  const { items, unreadable } = loadJsonFolder<Aic>('aic', join(RAW, 'museums', 'aic', 'metadata'), slim);
  const manifest = manifestFor(['museums/aic/']);
  const run = new ObjectRun({
    key: 'aic', source: 'source/aic-open-access', holder: 'holder/aic', by: 'ingest/objects-aic',
    creditName: 'The Art Institute of Chicago', at: harvestMonth(manifest.values()),
  });
  for (const { data } of items) {
    if (!data || typeof data.id !== 'number') { run.leftOut('not a record'); continue; }
    run.add(mapAic(data));
  }
  if (unreadable.length) console.log(`aic: ${unreadable.length} files could not be read`);
  run.finish();
}

if (import.meta.main) main();
