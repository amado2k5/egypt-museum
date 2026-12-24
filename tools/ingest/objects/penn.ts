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
import { ObjectRun, type ObjIn } from './lib.ts';

type Row = Record<string, string>;

/** A list field of Penn: values are joined by commas, and a comma inside a value is written "\,". */
export function pennList(value: string | undefined): string[] {
  return (value ?? '').replace(/\\,/g, '\u0001').split(',').map((s) => s.replace(/\u0001/g, ',').trim()).filter(Boolean);
}

export function pennPlace(r: Row): { country?: string; region?: string; site?: string } {
  const parts = pennList(r.placeName).map((p) => p.replace(/\s*\(uncertain\)/i, '').trim());
  const site = r.siteName?.trim() || (parts.length > 1 ? parts[parts.length - 1] : undefined);
  const region = parts.length > 2 ? parts.slice(1, -1).join(', ') : undefined;
  return { country: parts[0], region, site };
}

/** True when the row says enough to be a record: a name, and a place closer than the country, a date or a period. */
export function worthARecord(r: Row): boolean {
  const named = !!(r.objectName?.trim() || r.title?.trim());
  const place = pennPlace(r);
  return named && (!!place.site || !!r.dateMade?.trim() || !!r.period?.trim());
}

export function mapPenn(r: Row): ObjIn {
  const place = pennPlace(r);
  const periods = pennList(r.period);
  const dims = ['height', 'length', 'width', 'depth', 'thickness', 'outsideDiameter', 'weight']
    .filter((k) => r[k]?.trim()).map((k) => `${k === 'outsideDiameter' ? 'outside diameter' : k} ${r[k].trim()}`);
  const unit = r.measurementUnit?.trim();
  return {
    sid: r.identifier.trim(), url: r['Record URL'].trim(),
    name: pennList(r.objectName).join(', ') || undefined, title: pennList(r.title).join(', ') || undefined,
    medium: [...pennList(r.material), ...pennList(r.technique)].join(', ') || undefined,
    about: r.description,
    dateText: r.dateMade?.trim() || undefined, begin: r.earlyDate, end: r.lateDate,
    period: periods.join(', ') || undefined, dynasty: periods.find((p) => /dynast/i.test(p)),
    culture: pennList(r.culture).join(', ') || undefined,
    dimensions: dims.length ? `${dims.join(', ')}${unit ? ` (${unit})` : ''}` : undefined,
    accession: r.identifier.trim(), creditLine: r.creditLine?.trim() || undefined,
    maker: pennList(r.creator).join('; ') || undefined,
    spot: { type: /uncertain/i.test(r.placeName ?? '') ? 'Possibly from' : 'From', ...place, locus: r.locus?.trim() || undefined },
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
