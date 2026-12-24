// Where a place is: its governorate and district, and its position along the Nile.
//
// The geometry comes from schema/geo/ (see the README there for sources and licences). Every function that
// computes is pure: it takes the geometry as an argument. `loadDivisions` and `loadRiver` read the files once.
//
// Coordinates: the files hold [longitude, latitude] pairs (GeoJSON order). The functions of this module take
// latitude first, then longitude, as the gazetteer does.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';

/** The folder of the geometry files in git. */
export const GEO_FOLDER = join(ROOT, 'schema', 'geo');

/** A place farther than this from every district is outside Egypt for `locate`. */
export const SNAP_LIMIT_KM = 5;
/** Kilometres per degree of latitude (mean radius of the Earth 6371.0088 km). */
const KM_PER_DEGREE = (Math.PI / 180) * 6371.0088;

export type Position = [number, number]; // [longitude, latitude]
export type Ring = Position[]; // closed: the last position repeats the first
export type Polygon = Ring[]; // the outer ring, then the holes

export interface Box {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface Part {
  box: Box;
  rings: Polygon;
}

export interface Governorate {
  id: string;
  name: string;
  nameAr: string;
}

export interface District {
  id: string;
  governorate: string;
  name: string;
  box: Box;
  parts: Part[];
}

export interface Divisions {
  governorates: Governorate[];
  districts: District[];
}

export interface Location {
  /** Division id of the governorate, for example EG01. */
  governorate: string;
  /** Division id of the district, for example EG0101. */
  district: string;
  /** True when the place is outside every district and was moved to the nearest one. */
  snapped: boolean;
  /** Distance to the district in kilometres: 0 when the place is inside. */
  offsetKm: number;
}

export type Branch = 'main' | 'rosetta' | 'damietta';

export interface RiverLine {
  branch: Branch;
  points: Position[];
  /** Kilometres from the start of the main stem (the border with Sudan), one value for each point. */
  km: number[];
}

export interface RiverPosition {
  branch: Branch;
  /** Kilometres along the river from the border with Sudan, at the nearest point of the centre line. */
  km: number;
  /** Distance from the place to that point in kilometres. */
  offsetKm: number;
}

interface Feature {
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: unknown };
}

interface Collection {
  features: Feature[];
}

// ---------------------------------------------------------------------------------------------------------
// Small geometry functions
// ---------------------------------------------------------------------------------------------------------

export function boxOf(ring: Ring): Box {
  const box: Box = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  for (const [lon, lat] of ring) {
    if (lon < box.west) box.west = lon;
    if (lon > box.east) box.east = lon;
    if (lat < box.south) box.south = lat;
    if (lat > box.north) box.north = lat;
  }
  return box;
}

function joinBoxes(boxes: Box[]): Box {
  return {
    west: Math.min(...boxes.map((b) => b.west)),
    south: Math.min(...boxes.map((b) => b.south)),
    east: Math.max(...boxes.map((b) => b.east)),
    north: Math.max(...boxes.map((b) => b.north)),
  };
}

/** True when the position is in the box made larger by `margin` degrees of latitude on every side. */
export function inBox(lat: number, lon: number, box: Box, margin = 0): boolean {
  const lonMargin = margin === 0 ? 0 : margin / Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  return (
    lat >= box.south - margin && lat <= box.north + margin && lon >= box.west - lonMargin && lon <= box.east + lonMargin
  );
}

/** Ray casting: count the edges of the ring that a ray from the position to the east crosses. */
export function inRing(lat: number, lon: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** True when the position is inside the outer ring and outside every hole. */
export function inPolygon(lat: number, lon: number, polygon: Polygon): boolean {
  if (polygon.length === 0 || !inRing(lat, lon, polygon[0]!)) return false;
  for (let i = 1; i < polygon.length; i++) if (inRing(lat, lon, polygon[i]!)) return false;
  return true;
}

/** The nearest point of a line to a place, measured on a flat plane that touches the Earth at the place. */
export interface Nearest {
  km: number; // distance from the place
  segment: number; // index of the first point of the nearest segment
  along: number; // 0 to 1: position of the nearest point on that segment
}

export function nearestOnLine(lat: number, lon: number, line: Position[]): Nearest {
  const kx = KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180);
  const ky = KM_PER_DEGREE;
  let best: Nearest = { km: Infinity, segment: 0, along: 0 };
  let ax = (line[0]![0] - lon) * kx;
  let ay = (line[0]![1] - lat) * ky;
  if (line.length === 1) return { km: Math.hypot(ax, ay), segment: 0, along: 0 };
  for (let i = 0; i + 1 < line.length; i++) {
    const bx = (line[i + 1]![0] - lon) * kx;
    const by = (line[i + 1]![1] - lat) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const length2 = dx * dx + dy * dy;
    const along = length2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length2));
    const km = Math.hypot(ax + along * dx, ay + along * dy);
    if (km < best.km) best = { km, segment: i, along };
    ax = bx;
    ay = by;
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------
// Divisions
// ---------------------------------------------------------------------------------------------------------

function polygonsOf(geometry: Feature['geometry']): Polygon[] {
  if (geometry.type === 'Polygon') return [geometry.coordinates as Polygon];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates as Polygon[];
  throw new Error(`a division must be a Polygon or a MultiPolygon, not ${geometry.type}`);
}

function text(properties: Record<string, unknown>, key: string): string {
  const value = properties[key];
  if (typeof value !== 'string' || value === '') throw new Error(`a division has no "${key}"`);
  return value;
}

/** Build the divisions from the two parsed GeoJSON files. */
export function parseDivisions(governorates: Collection, districts: Collection): Divisions {
  const known = new Set<string>();
  const out: Divisions = { governorates: [], districts: [] };
  for (const feature of governorates.features) {
    const id = text(feature.properties, 'id');
    known.add(id);
    out.governorates.push({ id, name: text(feature.properties, 'name'), nameAr: text(feature.properties, 'name_ar') });
  }
  for (const feature of districts.features) {
    const id = text(feature.properties, 'id');
    const governorate = text(feature.properties, 'gov');
    if (!known.has(governorate)) throw new Error(`district ${id} names the unknown governorate ${governorate}`);
    const parts = polygonsOf(feature.geometry).map((rings) => ({ box: boxOf(rings[0]!), rings }));
    out.districts.push({
      id,
      governorate,
      name: text(feature.properties, 'name'),
      box: joinBoxes(parts.map((part) => part.box)),
      parts,
    });
  }
  return out;
}

const loaded = new Map<string, unknown>();

function readOnce<T>(key: string, read: () => T): T {
  if (!loaded.has(key)) loaded.set(key, read());
  return loaded.get(key) as T;
}

function readJson(path: string): Collection {
  return JSON.parse(readFileSync(path, 'utf8')) as Collection;
}

/** Read schema/geo/governorates.json and schema/geo/districts.json. A second call returns the same object. */
export function loadDivisions(folder: string = GEO_FOLDER, districtsFile = 'districts.json'): Divisions {
  return readOnce(`divisions ${folder} ${districtsFile}`, () =>
    parseDivisions(readJson(join(folder, 'governorates.json')), readJson(join(folder, districtsFile))),
  );
}

/** The south border of Egypt on the maps of Egypt: the 22nd parallel. No district reaches south of it. */
export const SOUTH_BORDER_LAT = 22;
/** West of this meridian no point outside the districts is in Egypt: the border with Libya is the 25th meridian or east of it, but for the land of Siwa, which the districts hold. */
export const WEST_BORDER_LON = 25;

const eastLines = new WeakMap<Divisions, { north: [number, number]; south: [number, number] }>();
/** The two ends of the border between Sinai and the Negev, read from the districts: near Rafah and at Taba. [lat, lon] */
function eastLine(divisions: Divisions): { north: [number, number]; south: [number, number] } {
  const known = eastLines.get(divisions);
  if (known) return known;
  let north: [number, number] = [31.3, 34.2];
  let south: [number, number] = [29.5, 34.9];
  let nBest = -Infinity;
  let sBest = -Infinity;
  for (const d of divisions.districts) {
    if (d.box.east < 34) continue;
    for (const part of d.parts) for (const [lon, lat] of part.rings[0]!) {
      if (lat > 31.15 && lon > nBest) { nBest = lon; north = [lat, lon]; }
      if (lat > 29.4 && lat < 29.7 && lon > sBest) { sBest = lon; south = [lat, lon]; }
    }
  }
  const line = { north, south };
  eastLines.set(divisions, line);
  return line;
}

/**
 * True for a point outside the districts that lies beyond a land border of Egypt: south of the 22nd parallel,
 * west of the 25th meridian, or east of the line from Rafah to Taba. `locate` does not move such a point to a
 * district: a place 4 km inside Sudan, Libya or the Negev is not in Egypt. Use it only for a point that is
 * outside every district.
 */
export function beyondLandBorder(lat: number, lon: number, divisions: Divisions = loadDivisions()): boolean {
  if (lat < SOUTH_BORDER_LAT || lon < WEST_BORDER_LON) return true;
  const { north, south } = eastLine(divisions);
  if (lat > south[0] && lat < north[0]) {
    const lineLon = north[1] + ((north[0] - lat) / (north[0] - south[0])) * (south[1] - north[1]);
    if (lon > lineLon) return true;
  }
  return false;
}

/**
 * The governorate and district of a place, or null when the place is more than 5 km outside every district.
 * A place beyond a land border is not moved to a district (`beyondLandBorder`).
 * A place outside every district but within 5 km of one (a harbour, an island, a point on the shore) gets
 * the nearest district, and `snapped` is true.
 */
export function locate(lat: number, lon: number, divisions: Divisions = loadDivisions()): Location | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  for (const district of divisions.districts) {
    if (!inBox(lat, lon, district.box)) continue;
    for (const part of district.parts) {
      if (inBox(lat, lon, part.box) && inPolygon(lat, lon, part.rings)) {
        return { governorate: district.governorate, district: district.id, snapped: false, offsetKm: 0 };
      }
    }
  }
  if (beyondLandBorder(lat, lon, divisions)) return null;
  const margin = SNAP_LIMIT_KM / KM_PER_DEGREE;
  let best: { district: District; km: number } | null = null;
  for (const district of divisions.districts) {
    if (!inBox(lat, lon, district.box, margin)) continue;
    for (const part of district.parts) {
      if (!inBox(lat, lon, part.box, margin)) continue;
      // The place is outside every district, so the nearest point is on an outer ring.
      const km = nearestOnLine(lat, lon, part.rings[0]!).km;
      if (km <= SNAP_LIMIT_KM && (best === null || km < best.km)) best = { district, km };
    }
  }
  if (best === null) return null;
  return {
    governorate: best.district.governorate,
    district: best.district.id,
    snapped: true,
    offsetKm: Math.round(best.km * 100) / 100,
  };
}

/**
 * The point of a place among the coordinates that Wikidata states for it (P625). A pair of whole degrees
 * ([30, 30]) is a placeholder, not a position. A point that holds for one part only (the qualifier "applies to
 * part", P518: the source or the mouth of a river) comes after a point of the whole; then a point inside Egypt
 * comes before one outside.
 */
export function pointOf(values: unknown[], inside: (lat: number, lon: number) => boolean): [number, number] | undefined {
  const all: { p: [number, number]; part: boolean }[] = [];
  for (const x of values) {
    const with_ = !Array.isArray(x) && typeof x === 'object' && x !== null ? x as { v?: unknown; q?: Record<string, unknown> } : undefined;
    const p = with_ ? with_.v : x;
    if (!Array.isArray(p) || p.length !== 2 || typeof p[0] !== 'number' || typeof p[1] !== 'number') continue;
    if (Number.isInteger(p[0]) && Number.isInteger(p[1])) continue;
    all.push({ p: [p[0], p[1]], part: Boolean(with_?.q?.P518) });
  }
  const first = (list: typeof all) => (list.find(({ p }) => inside(p[0], p[1])) ?? list[0])?.p;
  return first(all.filter((x) => !x.part)) ?? first(all);
}

/**
 * The distance in km from a place to a governorate: 0 when the place is inside a district of that governorate,
 * else the distance to the nearest edge of a district of it. Infinity when the governorate has no district.
 * It measures how far a point is from the governorate that a source states for the place (decision D123).
 */
export function kmToGovernorate(lat: number, lon: number, governorate: string, divisions: Divisions = loadDivisions()): number {
  let best = Infinity;
  for (const district of divisions.districts) {
    if (district.governorate !== governorate) continue;
    for (const part of district.parts) {
      if (inBox(lat, lon, part.box) && inPolygon(lat, lon, part.rings)) return 0;
      const km = nearestOnLine(lat, lon, part.rings[0]!).km;
      if (km < best) best = km;
    }
  }
  return best;
}

/**
 * How far a point is from a district: 0 inside it, else the distance in km to the nearest point of its outer
 * rings. Infinity when the list has no district with this code.
 */
export function kmToDistrict(lat: number, lon: number, district: string, divisions: Divisions = loadDivisions()): number {
  let best = Infinity;
  for (const d of divisions.districts) {
    if (d.id !== district) continue;
    for (const part of d.parts) {
      if (inBox(lat, lon, part.box) && inPolygon(lat, lon, part.rings)) return 0;
      const km = nearestOnLine(lat, lon, part.rings[0]!).km;
      if (km < best) best = km;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------
// The Nile
// ---------------------------------------------------------------------------------------------------------

const BRANCHES: Branch[] = ['main', 'rosetta', 'damietta'];

/** Build the river lines from the parsed schema/geo/nile.json. */
export function parseRiver(nile: Collection): RiverLine[] {
  const lines: RiverLine[] = [];
  for (const feature of nile.features) {
    const branch = feature.properties['branch'] as Branch;
    if (!BRANCHES.includes(branch)) throw new Error(`unknown branch of the Nile: ${String(branch)}`);
    if (feature.geometry.type !== 'LineString') throw new Error(`the ${branch} line must be a LineString`);
    const points = feature.geometry.coordinates as Position[];
    const km = feature.properties['km'] as number[];
    if (!Array.isArray(km) || km.length !== points.length) {
      throw new Error(`the ${branch} line needs one kilometre value for each point`);
    }
    lines.push({ branch, points, km });
  }
  for (const branch of BRANCHES) {
    if (!lines.some((line) => line.branch === branch)) throw new Error(`the ${branch} line is missing`);
  }
  return lines;
}

/** Read schema/geo/nile.json. A second call returns the same object. */
export function loadRiver(folder: string = GEO_FOLDER): RiverLine[] {
  return readOnce(`river ${folder}`, () => parseRiver(readJson(join(folder, 'nile.json'))));
}

/**
 * The position of a place along the Nile: the nearest point of the centre line of the main stem (the border
 * with Sudan to the fork north of Cairo, through Lake Nasser) or of the Rosetta or Damietta branch.
 * Kilometres count from the border with Sudan; on a branch they continue from the value at the fork.
 */
export function riverKm(lat: number, lon: number, river: RiverLine[] = loadRiver()): RiverPosition {
  let best: RiverPosition = { branch: 'main', km: 0, offsetKm: Infinity };
  for (const line of river) {
    const near = nearestOnLine(lat, lon, line.points);
    if (near.km < best.offsetKm) {
      const from = line.km[near.segment]!;
      const to = line.km[Math.min(near.segment + 1, line.km.length - 1)]!;
      best = { branch: line.branch, km: from + near.along * (to - from), offsetKm: near.km };
    }
  }
  return { branch: best.branch, km: Math.round(best.km * 10) / 10, offsetKm: Math.round(best.offsetKm * 100) / 100 };
}
