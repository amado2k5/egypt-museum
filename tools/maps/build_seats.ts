// The seat of each governorate, for the names of the first view of the atlas: derived/geo/seats.json.
//
//   EGYPT_WORK=/Volumes/egypt-build/out node tools/maps/build_seats.ts
//
// GeoNames marks the capital of Egypt with the feature code PPLC, and the seat of each other governorate with PPLA.
// The records of the museum hold the GeoNames number of a place (`ext.geonames`), so no name is compared. The tool
// stops when a governorate has no seat or two, or when a seat has no record.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { load } from '../../site/lib/store.ts';
import { statedGovernorate } from '../../site/lib/where.ts';
import { ROOT } from '../ingest/lib/paths.ts';

const work = process.env.EGYPT_WORK;
if (!work) throw new Error('set EGYPT_WORK to the work folder of the ingest');
const CODES: Record<string, string> = { 'P.PPLC': 'PPLC', 'P.PPLA': 'PPLA' };

const store = load();
const places = store.byClass.get('place') ?? [];
const byNumber = new Map(places.filter((p) => p.ext?.geonames).map((p) => [String(p.ext!.geonames), p]));
const seats: Record<string, { id: string; geonames: string; code: string }> = {};
for (const line of readFileSync(join(work, 'places', 'geonames.jsonl'), 'utf8').split('\n')) {
  if (!line) continue;
  const g = JSON.parse(line) as { id: string; name: string; fc: string };
  const code = CODES[g.fc];
  if (!code) continue;
  const place = byNumber.get(g.id);
  const gov = place && statedGovernorate(store, place)?.x?.gov;
  if (!place || typeof gov !== 'string') throw new Error(`the seat ${g.name} (GeoNames ${g.id}) has no record with a governorate`);
  if (seats[gov]) throw new Error(`two seats for ${gov}: ${seats[gov].id} and ${place.id}`);
  seats[gov] = { id: place.id, geonames: g.id, code };
}
const missing = places.filter((p) => p.kind === 'governorate' && !seats[String(p.x?.gov)]).map((p) => p.id);
if (missing.length) throw new Error(`no seat for ${missing.join(', ')}`);

mkdirSync(join(ROOT, 'derived', 'geo'), { recursive: true });
const rows = Object.entries(seats).sort(([a], [b]) => (a < b ? -1 : 1)).map(([gov, s]) => `    ${JSON.stringify(gov)}: ${JSON.stringify(s)}`);
writeFileSync(join(ROOT, 'derived', 'geo', 'seats.json'), `{
  "about": "The seat of each governorate of Egypt. Made by tools/maps/build_seats.ts; do not edit.",
  "source": "GeoNames, EG.zip: feature codes PPLC (the capital) and PPLA (the seat of a first-order division)",
  "licence": "CC BY 4.0",
  "credit": "GeoNames (www.geonames.org)",
  "seats": {
${rows.join(',\n')}
  }
}
`);
console.log(`${rows.length} seats`);
