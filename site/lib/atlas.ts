// The point files of the atlas. One file for each reach of the River, so a phone never loads every place at once,
// and one small file with the best-known points for the first view. Design: docs/engineering/07-maps.md, 1.9 and 8.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { Out } from './out.ts';
import type { R, Store } from './store.ts';

/** The frame of the basemap (07-maps.md, 1.3). A point outside it is not on the map. */
export const FRAME = { west: 22.65, south: 20.3, east: 38.85, north: 33.2 };

/** The groups that the visitor can switch on and off. */
export type Group = 's' | 'a' | 'm' | 'n';
const SETTLED = new Set(['city', 'town', 'village', 'hamlet', 'quarter', 'settlement', 'oasis']);
const ANCIENT = new Set(['ancient-place', 'ancient-city', 'former-settlement', 'nome']);
/** Areas, not points: their records are reached through the lists. */
const AREAS = new Set(['governorate', 'district', 'region', 'desert', 'river', 'canal']);

export function groupOf(r: R): Group | null {
  if (r.cls === 'monument') return 'm';
  if (r.cls !== 'place' || AREAS.has(r.kind)) return null;
  if (SETTLED.has(r.kind)) return 's';
  if (ANCIENT.has(r.kind)) return 'a';
  return 'n';
}

/** The seats of the 27 governorates (derived/geo/seats.json, from the feature codes of GeoNames). */
export const SEATS: ReadonlySet<string> = new Set(Object.values(
  (JSON.parse(readFileSync(join(ROOT, 'derived', 'geo', 'seats.json'), 'utf8')) as { seats: Record<string, { id: string }> }).seats).map((x) => x.id));

/** The names of the first view are the seats: a name with this rank or more. The script of the page has the same number. */
export const SEAT_RANK = 75;

/**
 * Which name the map writes first, 0 to 99. The step decides: the seats of the governorates from 75, then the other
 * records of importance 1 from 50, 2 from 25 and 3 from 0. Inside a step it is how well a place is known: its
 * inhabitants, and the records of the museum that lead to it, each worth 200 inhabitants. So Memphis, to which 11,000
 * records lead and whose record gives no inhabitants, stands beside the large towns.
 */
export function rankOf(r: R): number {
  const people = Math.max(0, ...(r.facts ?? []).filter((f) => f.k === 'population').map((f) => Number(f.v) || 0));
  const known = Math.min(24, Math.round(3 * Math.log10(1 + people + 200 * (r.inb?.length ?? 0))));
  const step = SEATS.has(r.id) ? SEAT_RANK : r.imp === 1 ? 50 : r.imp === 2 ? 25 : 0;
  return step + known;
}

/** A point of the atlas: latitude, longitude, the address without its slashes, the label, the group, the importance, the rank of its name, the Arabic name. */
export type Point = [number, number, string, string, Group, number, number, string?];

const round = (n: number) => Math.round(n * 1e4) / 1e4;

export function pointOf(r: R): Point | null {
  const g = groupOf(r);
  if (!g || !r.geo || !r.url) return null;
  const [lat, lon] = r.geo;
  if (lat < FRAME.south || lat > FRAME.north || lon < FRAME.west || lon > FRAME.east) return null;
  const ar = r.names?.find((n) => n.lang === 'ar')?.t;
  const p: Point = [round(lat), round(lon), r.url.replace(/^\/|\/$/g, ''), r.label, g, r.imp ?? 3, rankOf(r)];
  if (ar) p.push(ar);
  return p;
}

const slugOf = (id: string) => id.slice(id.indexOf('/') + 1);

/** The side of a cell of the fine grid, in degrees. A cell file holds the less-known points of its ground. */
export const CELL = 0.25;
export const cellOf = (lat: number, lon: number) => `${Math.floor(lat / CELL)}_${Math.floor(lon / CELL)}`;

/**
 * Writes the point files, in three steps of detail, so that no view of the map needs a large file:
 * /atlas/top.json (importance 1 and the seats of the governorates, the first view), /atlas/<reach>.json (importance 2, loaded when the map is near),
 * /atlas/c/<cell>.json (importance 3, loaded for the cells in view when the map is close), and /atlas/index.json.
 * Returns counts for the build report.
 */
export function emitAtlas(store: Store, out: Out): { points: number; files: number; largest: number } {
  const byReach = new Map<string, Point[]>();
  const byCell = new Map<string, Point[]>();
  const top: Point[] = [];
  let points = 0;
  const push = (m: Map<string, Point[]>, k: string, p: Point) => { const l = m.get(k); if (l) l.push(p); else m.set(k, [p]); };
  const all = [...(store.byClass.get('place') ?? []), ...(store.byClass.get('monument') ?? [])]
    .sort((a, b) => (a.imp ?? 3) - (b.imp ?? 3) || (a.id < b.id ? -1 : 1));
  for (const r of all) {
    const p = pointOf(r);
    if (!p) continue;
    points++;
    if (p[5] === 1 || p[6] >= SEAT_RANK) top.push(p);
    else if (p[5] === 2) push(byReach, r.reach ? slugOf(r.reach) : 'other', p);
    else push(byCell, cellOf(p[0], p[1]), p);
  }
  let largest = 0;
  const write = (path: string, list: Point[]) => {
    const body = JSON.stringify(list);
    largest = Math.max(largest, Buffer.byteLength(body));
    out.write(path, body);
  };
  const files: { id: string; file: string; box: [number, number, number, number]; n: number }[] = [];
  for (const [name, list] of [...byReach].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    write(`atlas/${name}.json`, list);
    const lats = list.map((p) => p[0]);
    const lons = list.map((p) => p[1]);
    files.push({ id: name, file: `/atlas/${name}.json`, box: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], n: list.length });
  }
  const cells = [...byCell.keys()].sort();
  for (const c of cells) write(`atlas/c/${c}.json`, byCell.get(c)!);
  write('atlas/top.json', top);
  out.write('atlas/index.json', JSON.stringify({
    v: 2, frame: [FRAME.west, FRAME.south, FRAME.east, FRAME.north], points, top: '/atlas/top.json', files, cell: CELL, cells,
  }) + '\n');
  return { points, files: files.length + cells.length + 2, largest };
}
