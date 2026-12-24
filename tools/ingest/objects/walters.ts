// Objects of the Walters Art Museum, Baltimore, from its open data (CC0).
//   node tools/ingest/objects/walters.ts
// The harvest holds more than Egypt; the harvester's list `egypt-selection.txt` says which objects belong here.
// The list was made by words, so it also holds works of other lands that only name Egypt (`ofAnotherLand`).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { harvestMonth, manifestFor } from '../lib/manifest.ts';
import { RAW } from '../lib/paths.ts';
import { loadJsonFolder } from '../lib/rawcache.ts';
import { dynastyTerms, ObjectRun, type ObjIn } from './lib.ts';

type Walters = {
  ObjectID: string; AccessionNumber?: string; ObjectName?: string; DateBeginYear?: string; DateEndYear?: string;
  DateText?: string; Title?: string; Dimensions?: string; Medium?: string; Culture?: string; Period?: string;
  Dynasty?: string; Reign?: string; Description?: string; CreditLine?: string; Provenance?: string; ResourceURL?: string;
  Classification?: string; media?: { ImageURL?: string; Rank?: string; IsPrimary?: string }[];
};

const slim = (d: any): Walters => {
  const o = d.object ?? d;
  return {
    ObjectID: String(o.ObjectID), AccessionNumber: o.AccessionNumber, ObjectName: o.ObjectName,
    DateBeginYear: o.DateBeginYear, DateEndYear: o.DateEndYear, DateText: o.DateText, Title: o.Title,
    Dimensions: o.Dimensions, Medium: o.Medium, Culture: o.Culture, Period: o.Period, Dynasty: o.Dynasty, Reign: o.Reign,
    Description: o.Description, CreditLine: o.CreditLine, Provenance: o.Provenance, ResourceURL: o.ResourceURL,
    Classification: o.Classification,
    media: (d.media ?? []).map((m: any) => ({ ImageURL: m.ImageURL, Rank: m.Rank, IsPrimary: m.IsPrimary })),
  };
};

/**
 * True for a work that the museum gives to another land: a French ivory, a Russian icon, a Persian painting of
 * the Safavid court. Such a work names Egypt only in its story ("Yusuf and Zulaykha", a saint of Alexandria) and
 * is not an object of Egypt (decision D139).
 */
export function ofAnotherLand(w: Pick<Walters, 'Culture' | 'DateText'>): boolean {
  return /\b(?:Persian|Iranian|French|Russian|Chinese|Japanese|Korean|Indian|Mughal|Flemish|Sicilian|Georgian|Armenian)\b/i.test(w.Culture ?? '') ||
    /\bSafavid\b|\bQajar\b|\bTimurid\b|\bMughal\b/i.test(w.DateText ?? '');
}

/** The museum's text without its markup and without its closing note to the reader. */
export function plainText(html: string | undefined): string {
  return (html ?? '').replace(/<p>For the latest information[\s\S]*$/i, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
}

export function mapWalters(w: Walters, images: { n: number; url?: string; licence?: string }[]): ObjIn {
  // The field "Dynasty" also holds periods ("Predynastic", "Ptolemaic"), alone or beside a dynasty with "|".
  const terms = (w.Dynasty ?? '').split('|').map((t) => t.trim()).filter(Boolean);
  const dynasty = dynastyTerms(terms);
  const periods = [w.Period ?? '', ...terms.filter((t) => !dynastyTerms([t]))].filter((t, i, all) => t && !all.slice(0, i).some((x) => x.toLowerCase().includes(t.toLowerCase())));
  return {
    sid: w.ObjectID, url: w.ResourceURL || `https://art.thewalters.org/detail/${w.ObjectID}`,
    // The harvested files print a quotation mark inside a title twice.
    name: w.ObjectName, title: w.Title?.replace(/""/g, '"'), classification: w.Classification, medium: w.Medium,
    about: plainText(w.Description),
    dateText: w.DateText, begin: w.DateBeginYear, end: w.DateEndYear, trustDates: 'numbers',
    // "ca. 2040 BCE (Middle Kingdom)": the date field names the period too.
    periodWords: /\(([^()]*)\)\s*$/.exec(w.DateText ?? '')?.[1],
    period: periods.join(', ') || undefined, dynasty, reign: w.Reign, culture: w.Culture,
    dimensions: w.Dimensions, accession: w.AccessionNumber,
    creditLine: (w.CreditLine ?? '').trim(), provenance: w.Provenance,
    images: images.map((i) => ({ base: `walters/${w.ObjectID}-${i.n}`, url: i.url, licence: i.licence })),
  };
}

function main(): void {
  const root = join(RAW, 'museums', 'walters');
  const selection = new Set(readFileSync(join(root, 'egypt-selection.txt'), 'utf8').split(/\s+/).filter(Boolean));
  const { items, unreadable } = loadJsonFolder<Walters>('walters', join(root, 'metadata'), slim);
  const manifest = manifestFor(['museums/walters/images/']);
  const run = new ObjectRun({
    key: 'walters', source: 'source/walters-open-data', holder: 'holder/walters', by: 'ingest/objects-walters',
    creditName: 'The Walters Art Museum, Baltimore', at: harvestMonth(manifest.values()),
  });
  let outside = 0;
  for (const { data } of items) {
    if (!data?.ObjectID) { run.leftOut('not a record'); continue; }
    if (!selection.has(data.ObjectID)) { outside++; continue; }
    if (ofAnotherLand(data)) { run.leftOut('a work of another land that only names Egypt'); continue; }
    const images: { n: number; url?: string; licence?: string }[] = [];
    for (let n = 0; n < 40; n++) {
      const line = manifest.get(`museums/walters/images/${data.ObjectID}-${n}.jpg`);
      if (!line) break;
      images.push({ n, url: line.source_url, licence: line.license });
    }
    run.add(mapWalters(data, images));
  }
  console.log(`walters: ${outside} harvested records are not in the Egypt selection and were not read`);
  if (unreadable.length) console.log(`walters: ${unreadable.length} files could not be read`);
  run.finish();
}

if (import.meta.main) main();
