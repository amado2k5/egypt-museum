import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import {
  type Polygon,
  type RiverLine,
  beyondLandBorder,
  inBox,
  inPolygon,
  kmToDistrict,
  kmToGovernorate,
  loadDivisions,
  loadRiver,
  locate,
  nearestOnLine,
  parseDivisions,
  pointOf,
  riverKm,
} from '../tools/ingest/lib/geo.ts';

// A square of two degrees with a hole of one degree in its middle.
const SQUARE: Polygon = [
  [[30, 25], [32, 25], [32, 27], [30, 27], [30, 25]],
  [[30.5, 25.5], [31.5, 25.5], [31.5, 26.5], [30.5, 26.5], [30.5, 25.5]],
];

function collection(features: { properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }[]) {
  return { features };
}

function smallDivisions() {
  return parseDivisions(
    collection([{ properties: { id: 'EG90', name: 'Test', name_ar: 'اختبار' }, geometry: { type: 'Polygon', coordinates: SQUARE } }]),
    collection([{ properties: { id: 'EG9001', gov: 'EG90', name: 'Ring' }, geometry: { type: 'Polygon', coordinates: SQUARE } }]),
  );
}

test('a position is inside a polygon but not inside its hole', () => {
  assert.equal(inPolygon(25.2, 30.2, SQUARE), true);
  assert.equal(inPolygon(26, 31, SQUARE), false);
  assert.equal(inPolygon(24.9, 31, SQUARE), false);
  assert.equal(inPolygon(26, 32.5, SQUARE), false);
});

test('the box test takes a margin in degrees of latitude', () => {
  const box = { west: 30, south: 25, east: 32, north: 27 };
  assert.equal(inBox(26, 31, box), true);
  assert.equal(inBox(27.01, 31, box), false);
  assert.equal(inBox(27.01, 31, box, 0.02), true);
});

test('the nearest point of a line is found with its distance', () => {
  // One degree of latitude is 111.195 km. The line runs along the parallel of 26 degrees.
  const near = nearestOnLine(27, 31, [[30, 26], [32, 26], [34, 26]]);
  assert.ok(Math.abs(near.km - 111.195) < 0.01, `distance ${near.km}`);
  assert.equal(near.segment, 0);
  assert.ok(Math.abs(near.along - 0.5) < 1e-9);
  // Past the end of the line the nearest point is the last point.
  const end = nearestOnLine(26, 35, [[30, 26], [32, 26], [34, 26]]);
  assert.deepEqual([end.segment, end.along], [1, 1]);
});

test('locate finds the district, snaps a place near it, and gives null for a far place', () => {
  const divisions = smallDivisions();
  assert.deepEqual(locate(25.2, 30.2, divisions), { governorate: 'EG90', district: 'EG9001', snapped: false, offsetKm: 0 });
  // 0.02 degrees north of the square: about 2.2 km outside.
  const near = locate(27.02, 31, divisions);
  assert.equal(near?.snapped, true);
  assert.equal(near?.district, 'EG9001');
  assert.ok(Math.abs(near!.offsetKm - 2.22) < 0.02, `offset ${near!.offsetKm}`);
  // 0.06 degrees north: about 6.7 km outside, more than the limit of 5 km.
  assert.equal(locate(27.06, 31, divisions), null);
  assert.equal(locate(Number.NaN, 31, divisions), null);
});

test('a district that names an unknown governorate is refused', () => {
  assert.throws(
    () =>
      parseDivisions(
        collection([{ properties: { id: 'EG90', name: 'Test', name_ar: 'اختبار' }, geometry: { type: 'Polygon', coordinates: SQUARE } }]),
        collection([{ properties: { id: 'EG9101', gov: 'EG91', name: 'Lost' }, geometry: { type: 'Polygon', coordinates: SQUARE } }]),
      ),
    /unknown governorate EG91/,
  );
});

test('the division files hold 27 governorates and 365 districts that nest', () => {
  const divisions = loadDivisions();
  assert.equal(divisions.governorates.length, 27);
  assert.equal(divisions.districts.length, 365);
  const ids = new Set(divisions.governorates.map((g) => g.id));
  assert.equal(ids.size, 27);
  for (const district of divisions.districts) {
    assert.ok(ids.has(district.governorate), `${district.id} has no governorate`);
    assert.ok(district.id.startsWith(district.governorate), `${district.id} does not nest`);
  }
  assert.equal(new Set(divisions.districts.map((d) => d.id)).size, 365);
  assert.equal(loadDivisions(), divisions, 'a second call returns the same object');
});

test('each governorate of the geometry is in exactly one reach of schema/reaches.json', () => {
  const file = JSON.parse(readFileSync(join(ROOT, 'schema', 'reaches.json'), 'utf8')) as {
    reaches: { id: string; governorates: string[] }[];
  };
  const inReaches = file.reaches.flatMap((reach) => reach.governorates).sort();
  const inGeometry = loadDivisions().governorates.map((g) => g.id).sort();
  assert.deepEqual(inReaches, inGeometry);
});

test('locate puts well-known places in their governorate', () => {
  const expected: [string, number, number, string][] = [
    ['the Citadel of Cairo', 30.0299, 31.2611, 'EG01'],
    ['the centre of Alexandria', 31.2001, 29.9187, 'EG02'],
    ['the pyramids of Giza', 29.9792, 31.1342, 'EG21'],
    ['Asyut', 27.18, 31.18, 'EG25'],
    ['Karnak', 25.7188, 32.6573, 'EG29'],
    ['Aswan', 24.0889, 32.8998, 'EG28'],
    ['Abu Simbel', 22.3372, 31.6258, 'EG28'],
    ['Siwa', 29.2032, 25.5195, 'EG33'],
    ['Saint Catherine', 28.5559, 33.976, 'EG35'],
    ['Damietta', 31.4165, 31.8133, 'EG11'],
  ];
  for (const [name, lat, lon, governorate] of expected) {
    const found = locate(lat, lon);
    assert.equal(found?.governorate, governorate, name);
    assert.ok(found!.district.startsWith(governorate), name);
  }
});

test('locate snaps a place just off the shore and gives null for the open sea', () => {
  const offshore = locate(31.235, 29.9);
  assert.equal(offshore?.governorate, 'EG02');
  assert.equal(offshore?.snapped, true);
  assert.ok(offshore!.offsetKm > 0.5 && offshore!.offsetKm <= 5, `offset ${offshore!.offsetKm}`);
  assert.equal(locate(32.5, 30), null, 'the Mediterranean Sea');
  assert.equal(locate(48.85, 2.35), null, 'Paris');
});

test('river kilometres grow from the border to the sea', () => {
  const river = loadRiver();
  const main = river.find((line) => line.branch === 'main')!;
  const start = riverKm(main.points[0]![1], main.points[0]![0]);
  assert.deepEqual(start, { branch: 'main', km: 0, offsetKm: 0 });
  const abuSimbel = riverKm(22.3372, 31.6258);
  const aswan = riverKm(24.0889, 32.8998);
  const luxor = riverKm(25.6995, 32.6391);
  const asyut = riverKm(27.18, 31.18);
  const cairo = riverKm(30.0444, 31.2357);
  for (const place of [abuSimbel, aswan, luxor, asyut, cairo]) assert.equal(place.branch, 'main');
  assert.ok(abuSimbel.km < aswan.km && aswan.km < luxor.km && luxor.km < asyut.km && asyut.km < cairo.km);
  assert.ok(luxor.offsetKm < 1, `Luxor temple is ${luxor.offsetKm} km from the centre line`);
  const fork = main.km[main.km.length - 1]!;
  const rosetta = riverKm(31.4044, 30.4164);
  const damietta = riverKm(31.4165, 31.8133);
  assert.equal(rosetta.branch, 'rosetta');
  assert.equal(damietta.branch, 'damietta');
  assert.ok(rosetta.km > fork && damietta.km > fork);
  assert.ok(rosetta.offsetKm < 3 && damietta.offsetKm < 3);
});

test('river kilometres are interpolated between the points of the line', () => {
  const river: RiverLine[] = [
    { branch: 'main', points: [[31, 22], [31, 23], [31, 24]], km: [0, 120, 260] },
    { branch: 'rosetta', points: [[31, 24], [30, 25]], km: [260, 420] },
    { branch: 'damietta', points: [[31, 24], [32, 25]], km: [260, 430] },
  ];
  assert.deepEqual(riverKm(22.5, 31, river), { branch: 'main', km: 60, offsetKm: 0 });
  assert.deepEqual(riverKm(23.25, 31, river), { branch: 'main', km: 155, offsetKm: 0 });
  const west = riverKm(24.6, 30.3, river);
  assert.equal(west.branch, 'rosetta');
  assert.ok(west.km > 260 && west.km < 420);
  // South of the start of the line the kilometre stays 0 and the offset grows.
  const south = riverKm(21, 31, river);
  assert.equal(south.km, 0);
  assert.ok(Math.abs(south.offsetKm - 111.19) < 0.02);
});

test('a place beyond a land border is not moved to a district', () => {
  // Nessana in the Negev (Pleiades 687988) and Argin in Sudan (Pleiades 795779): both within 5 km of a district.
  assert.equal(locate(30.87483, 34.43173), null);
  assert.equal(locate(21.97393, 31.35328), null);
  // Rafah and Taba, on the Egyptian side, stay.
  assert.equal(locate(31.28, 34.23)?.governorate, 'EG34');
  assert.equal(locate(29.4925, 34.8936)?.governorate, 'EG35');
});

test('beyondLandBorder is true south of the 22nd parallel, west of the 25th meridian and east of the line from Rafah to Taba', () => {
  const divisions = loadDivisions();
  // Points that Wikidata gives: a mountain in Bir Tawil, Gabal El Uweinat, and two wadis of the Negev.
  assert.equal(beyondLandBorder(21.88343, 33.97018, divisions), true);
  assert.equal(beyondLandBorder(21.91944, 24.92222, divisions), true);
  assert.equal(beyondLandBorder(30.33333, 34.96861, divisions), true);
  assert.equal(beyondLandBorder(30.93083, 34.48111, divisions), true);
  // The sea is not a land border: Tiran Island, and a point north of the Delta.
  assert.equal(beyondLandBorder(27.95194, 34.56611, divisions), false);
  assert.equal(beyondLandBorder(31.8, 31.0, divisions), false);
  // No point beyond a land border is moved to a district.
  assert.equal(locate(30.93083, 34.48111, divisions), null);
  assert.equal(locate(21.99, 31.5, divisions), null);
});

test('kmToGovernorate is 0 inside a district of the governorate, else the distance to its nearest edge', () => {
  const small = smallDivisions();
  // Inside the square (but not in its hole).
  assert.equal(kmToGovernorate(25.2, 30.2, 'EG90', small), 0);
  // One degree of latitude north of the square: 111.195 km.
  assert.ok(Math.abs(kmToGovernorate(28, 31, 'EG90', small) - 111.195) < 0.01);
  // A governorate that the divisions do not have is infinitely far.
  assert.equal(kmToGovernorate(25.2, 30.2, 'EG91', small), Infinity);
  // The real districts: the pyramids of Giza are in Giza, a few km from Cairo, and far from Aswan.
  const divisions = loadDivisions();
  assert.equal(kmToGovernorate(29.9792, 31.1342, 'EG21', divisions), 0);
  const cairo = kmToGovernorate(29.9792, 31.1342, 'EG01', divisions);
  assert.ok(cairo > 1 && cairo < 20, `Cairo ${cairo}`);
  assert.ok(kmToGovernorate(29.9792, 31.1342, 'EG28', divisions) > 500);
});

test('kmToDistrict is 0 inside the district, else the distance to its nearest edge', () => {
  const small = smallDivisions();
  assert.equal(kmToDistrict(25.2, 30.2, 'EG9001', small), 0);
  // One degree of latitude north of the square: 111.195 km.
  assert.ok(Math.abs(kmToDistrict(28, 31, 'EG9001', small) - 111.195) < 0.01);
  // A district that the divisions do not have is infinitely far.
  assert.equal(kmToDistrict(25.2, 30.2, 'EG9002', small), Infinity);
  // The real districts: a point in a district is 0 km from it, and never farther from its governorate than from it.
  const divisions = loadDivisions();
  const here = locate(29.9792, 31.1342, divisions)!;
  assert.equal(kmToDistrict(29.9792, 31.1342, here.district, divisions), 0);
  const other = divisions.districts.find((d) => d.governorate === 'EG28')!;
  assert.ok(kmToDistrict(29.9792, 31.1342, other.id, divisions) >= kmToGovernorate(29.9792, 31.1342, 'EG28', divisions));
});

test('pointOf: the point of the whole before the point of a part, and a point inside Egypt first', () => {
  const inside = (lat: number) => lat < 31.6;
  // Wadi Watir: the source, the mouth, and a point with no qualifier.
  assert.deepEqual(pointOf([{ v: [29.48333, 34.46667], q: { P518: 'Q7376362' } }, { v: [29.02139, 34.67278], q: { P518: 'Q1233637' } }, [29.01169, 34.64251]], inside), [29.01169, 34.64251]);
  // Points of parts only: the first one inside.
  assert.deepEqual(pointOf([{ v: [40.5, 30.5], q: { P518: 'Q7376362' } }, { v: [31.4653, 30.3667], q: { P518: 'Q1233637' } }], inside), [31.4653, 30.3667]);
  assert.deepEqual(pointOf([[40.5, 30.5], [30.1, 31.2]], inside), [30.1, 31.2]);
  assert.deepEqual(pointOf([[40.5, 30.5]], inside), [40.5, 30.5]);
  // Whole degrees are a placeholder; a qualifier of another kind does not make a part.
  assert.equal(pointOf([[30, 30]], inside), undefined);
  assert.deepEqual(pointOf([{ v: [30.1, 31.2], q: { P585: 'x' } }], inside), [30.1, 31.2]);
  assert.equal(pointOf([], inside), undefined);
});
