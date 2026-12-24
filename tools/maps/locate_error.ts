// Measure how often `locate` gives another answer with the simplified districts than with the districts at
// full resolution, on the places of the gazetteer.
//
//   node tools/maps/locate_error.ts --places /Volumes/LaCie/egypt-museum-raw/index/gazetteer/egypt-places.jsonl \
//     --full /Volumes/egypt-build/out/maps-work/geo
//
// --places: the gazetteer (JSON lines; `coord` is [latitude, longitude] or null).
// --full: the folder that holds districts-full.json (build_geo.py writes it to <work>/geo/).
// --simple: the folder of the simplified files (default: schema/geo).
import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { GEO_FOLDER, loadDivisions, locate } from '../ingest/lib/geo.ts';

const { values } = parseArgs({
  options: {
    places: { type: 'string' },
    full: { type: 'string' },
    simple: { type: 'string', default: GEO_FOLDER },
  },
});
if (!values.places || !values.full) throw new Error('give --places and --full');

const simple = loadDivisions(values.simple);
// The full file is read with the governorates of the simplified folder: only the district polygons differ.
const mixed = mkdtempSync(join(tmpdir(), 'locate-error-'));
copyFileSync(join(values.simple, 'governorates.json'), join(mixed, 'governorates.json'));
copyFileSync(join(values.full, 'districts-full.json'), join(mixed, 'districts.json'));
const full = loadDivisions(mixed);

const count = {
  places: 0,
  with_coordinates: 0,
  in_egypt_full: 0,
  same_district: 0,
  other_district_same_governorate: 0,
  other_governorate: 0,
  full_finds_simple_does_not: 0,
  simple_finds_full_does_not: 0,
  inside_a_polygon_full: 0,
  snapped_full: 0,
  snapped_simple: 0,
  outside_both: 0,
};
const examples: string[] = [];
for (const line of readFileSync(values.places, 'utf8').split('\n')) {
  if (line.trim() === '') continue;
  count.places += 1;
  const place = JSON.parse(line) as { id: string; en?: string; coord: [number, number] | null };
  if (!place.coord) continue;
  count.with_coordinates += 1;
  const [lat, lon] = place.coord;
  const a = locate(lat, lon, full);
  const b = locate(lat, lon, simple);
  if (a === null && b === null) {
    count.outside_both += 1;
    continue;
  }
  if (b?.snapped) count.snapped_simple += 1;
  if (a === null) {
    count.simple_finds_full_does_not += 1;
    continue;
  }
  count.in_egypt_full += 1;
  if (a.snapped) count.snapped_full += 1;
  else count.inside_a_polygon_full += 1;
  if (b === null) count.full_finds_simple_does_not += 1;
  else if (a.district === b.district) count.same_district += 1;
  else {
    if (a.governorate === b.governorate) count.other_district_same_governorate += 1;
    else count.other_governorate += 1;
    if (examples.length < 8) examples.push(`${place.id} ${place.en ?? ''}: full ${a.district}, simplified ${b.district}`);
  }
}
const wrong =
  count.other_district_same_governorate + count.other_governorate + count.full_finds_simple_does_not + count.simple_finds_full_does_not;
const compared = count.in_egypt_full + count.simple_finds_full_does_not;
console.log(
  JSON.stringify(
    {
      ...count,
      compared,
      different_answers: wrong,
      error_rate_percent: Math.round((wrong / compared) * 10000) / 100,
      governorate_error_rate_percent:
        Math.round(((count.other_governorate + count.full_finds_simple_does_not + count.simple_finds_full_does_not) / compared) * 10000) / 100,
      examples,
    },
    null,
    1,
  ),
);
