// Objects of the Egyptian section of the Penn Museum, Philadelphia, from its collections data (text only, CC BY 4.0).
//   node tools/ingest/objects/penn.ts
// The file has 47,638 rows for the Egyptian section. Nearly none has a title, so the label is built from the
// object name. A row is taken when it has an object name or a title, and at least one of: a place closer than
// the country, a date, a period. A row with only "Amulet, Egypt" says too little to be a record.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { harvestMonth, manifestFor } from '../lib/manifest.ts';
import { RAW } from '../lib/paths.ts';
import { csvObjects } from '../lib/rawcache.ts';
import { dynastyTerms, ObjectRun, type ObjIn } from './lib.ts';

type Row = Record<string, string>;

/** A list field of Penn: values are joined by commas, and a comma inside a value is written "\,". */
export function pennList(value: string | undefined): string[] {
  return (value ?? '').replace(/\\,/g, '\u0001').split(',').map((s) => s.replace(/\u0001/g, ',').trim()).filter(Boolean);
}

/** A text field of the list with its commas as the museum wrote them: the list writes "\," for a comma inside a value. */
export function pennText(value: string | undefined): string | undefined {
  return value?.replace(/\\,/g, ',').trim() || undefined;
}

// The place field of the list holds several terms with no fixed order: "Egypt,Nubia,Buhen", "Egypt,Kahun,Fayum",
// "Egypt,Ballas (uncertain),Naqada (uncertain)", "France,Egypt,Paris (France),Luxor". These are the countries
// and the regions among the terms of the Egyptian section; every other term is the name of a site.
const PENN_COUNTRY = /^(?:Egypt|Sudan|Morocco|Tunisia|Israel|Italy|France|Greece|Mediterranean|Asia Minor|Southeastern France)$/i;
const PENN_REGION = /^(?:(?:Upper |Lower )?Nubia|Fayum|(?:Upper|Lower|Middle) Egypt|East Desert|Sinai|Nile Delta)$/i;
const sure = (term: string) => term.replace(/\s*\(uncertain\)/i, '').trim();

export type PennPlace = {
  country?: string; region?: string;
  /** The one site of the row, with "(uncertain)" where the museum writes it. */
  site?: string;
  /** The sites of a row that names several. */
  sites?: string[];
  /** True when the row names several sites and marks each of them as uncertain. */
  eitherOr?: boolean;
  /** True when the museum marks the country or the region as uncertain. */
  unsure: boolean;
};

export function pennPlace(r: Row): PennPlace {
  const terms = pennList(r.placeName);
  const countries = terms.filter((t) => PENN_COUNTRY.test(sure(t)));
  const regions = terms.filter((t) => !PENN_COUNTRY.test(sure(t)) && PENN_REGION.test(sure(t)));
  const named = terms.filter((t) => !PENN_COUNTRY.test(sure(t)) && !PENN_REGION.test(sure(t)));
  const own = r.siteName?.trim();
  const sites = own ? [own] : named;
  return {
    country: countries.map(sure).join(', ') || undefined,
    region: regions.map(sure).join(', ') || undefined,
    ...(sites.length === 1 ? { site: sites[0] } : sites.length > 1 ? { sites, eitherOr: sites.every((t) => /\(uncertain\)/i.test(t)) } : {}),
    unsure: [...countries, ...regions].some((t) => /\(uncertain\)/i.test(t)),
  };
}

/** True when the row says enough to be a record: a name, and a place closer than the country, a date or a period. */
export function worthARecord(r: Row): boolean {
  const named = !!(r.objectName?.trim() || r.title?.trim());
  // A place closer than the country: the row names a site of its own, or more than one term.
  const closer = !!r.siteName?.trim() || pennList(r.placeName).length > 1;
  return named && (closer || !!r.dateMade?.trim() || !!r.period?.trim());
}

export function mapPenn(r: Row): ObjIn {
  const { unsure, ...place } = pennPlace(r);
  const periods = pennList(r.period);
  // The column of the unit says "Centimeters/Inches" on every row. The museum's own pages print the same numbers in
  // centimetres (20 of 20 pages compared on 24 December 2026) and leave the weight out, which has no unit at all.
  const unit = /^centimeters\b/i.test(r.measurementUnit?.trim() ?? '') ? 'cm' : r.measurementUnit?.trim();
  const dims = ['height', 'length', 'width', 'depth', 'thickness', 'outsideDiameter']
    .filter((k) => r[k]?.trim()).map((k) => `${k === 'outsideDiameter' ? 'outside diameter' : k} ${r[k].trim()}${unit === 'cm' ? ' cm' : ''}`);
  return {
    sid: r.identifier.trim(), url: r['Record URL'].trim(),
    name: pennList(r.objectName).join(', ') || undefined, title: pennList(r.title).join(', ') || undefined,
    medium: [...pennList(r.material), ...pennList(r.technique)].join(', ') || undefined,
    about: pennText(r.description),
    dateText: r.dateMade?.trim() || undefined, begin: r.earlyDate, end: r.lateDate,
    period: periods.join(', ') || undefined, dynasty: dynastyTerms(periods),
    culture: pennList(r.culture).join(', ') || undefined,
    dimensions: dims.length ? `${dims.join(', ')}${unit && unit !== 'cm' ? ` (${unit})` : ''}` : undefined,
    accession: r.identifier.trim(), creditLine: pennText(r.creditLine),
    maker: pennList(r.creator).join('; ') || undefined,
    spot: {
      type: unsure ? 'Possibly from' : 'From', country: place.country, region: place.region,
      ...(place.site ? { site: place.site } : {}), ...(place.sites ? { sites: place.sites, eitherOr: place.eitherOr } : {}),
      locus: pennText(r.locus),
    },
    moreFacts: r.iconography?.trim() ? [{ k: 'iconography', v: pennList(r.iconography).join(', ') }] : [],
  };
}

function main(): void {
  const file = join(RAW, 'museums', 'penn', 'Penn_Museum_Collections_Data.csv');
  const rows = csvObjects(readFileSync(file, 'utf8'));
  const manifest = manifestFor(['museums/penn/']);
  const run = new ObjectRun({
    key: 'penn', source: 'source/penn-museum', holder: 'holder/penn', by: 'ingest/objects-penn',
    creditName: 'Penn Museum, Philadelphia', at: harvestMonth(manifest.values()),
  });
  let other = 0;
  for (const r of rows) {
    if (r.curatorialSection !== 'Egyptian') { other++; continue; }
    if (!r.identifier?.trim()) { run.leftOut('no object number'); continue; }
    if (!worthARecord(r)) { run.leftOut('no name, or no place closer than the country and no date and no period'); continue; }
    if (/\b(?:replica|reproduction|plaster cast|cast of|facsimile|forgery)\b/i.test(`${r.objectName} ${r.title}`)) { run.leftOut('marked as a replica or a cast'); continue; }
    run.add(mapPenn(r));
  }
  console.log(`penn: ${other} rows of other sections were not read`);
  run.finish();
}

if (import.meta.main) main();
