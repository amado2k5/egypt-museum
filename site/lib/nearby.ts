// What lies near a place: the monuments and ancient places, and the towns and villages, with the distance and the
// direction. The build measures it from the points of the records. Design: docs/engineering/08-places.md, section 11.
import { kmBetween } from '../../tools/ingest/lib/mosques.ts';
import type { R, Store } from './store.ts';

export type Near = { r: R; km: number; dir: Direction };
export type Direction = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

/** The side of a square of the grid, in degrees: about 11 km from south to north. */
const CELL = 0.1;
/** The farthest that "nearby" goes, in kilometres: about two hours on foot for the sights, less for the villages. */
export const SIGHT_KM = 15;
export const PLACE_KM = 8;
/** The most that a list shows. */
export const MOST = 8;

const SETTLED = new Set(['village', 'hamlet', 'settlement', 'quarter', 'city', 'town']);
const ANCIENT = new Set(['ancient-place', 'ancient-city', 'site', 'former-settlement']);
/** Monuments of today that a visitor does not look for as a neighbour of a village. */
const NOT_NEARBY = new Set(['airport', 'port', 'stadium', 'mine', 'well', 'street', 'square', 'park']);

export const isSettled = (r: Pick<R, 'cls' | 'kind'>) => r.cls === 'place' && SETTLED.has(r.kind);
const isOld = (r: R) => (r.cls === 'monument' && !NOT_NEARBY.has(r.kind)) || (r.cls === 'place' && ANCIENT.has(r.kind));

/** The direction from one point to another, one of eight. */
export function directionTo(lat1: number, lon1: number, lat2: number, lon2: number): Direction {
  const north = lat2 - lat1;
  const east = (lon2 - lon1) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const turn = (Math.atan2(east, north) * 180) / Math.PI;
  return (['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const)[Math.round(((turn + 360) % 360) / 45) % 8];
}

type Grid = Map<string, R[]>;
const grids = new WeakMap<Store, { old: Grid; settled: Grid }>();
const cellOf = (lat: number, lon: number) => `${Math.floor(lat / CELL)}|${Math.floor(lon / CELL)}`;

function gridsOf(store: Store): { old: Grid; settled: Grid } {
  let g = grids.get(store);
  if (g) return g;
  g = { old: new Map(), settled: new Map() };
  for (const cls of ['place', 'monument']) {
    for (const r of store.byClass.get(cls) ?? []) {
      // A position that the record itself doubts is no base for a distance.
      if (!r.geo || r.flags?.includes('doubtful-position')) continue;
      const to = isOld(r) ? g.old : isSettled(r) ? g.settled : undefined;
      if (!to) continue;
      const key = cellOf(r.geo[0], r.geo[1]);
      const l = to.get(key);
      if (l) l.push(r); else to.set(key, [r]);
    }
  }
  grids.set(store, g);
  return g;
}

function around(grid: Grid, r: R, limit: number, leave: Set<string>): Near[] {
  const [lat, lon] = r.geo!;
  const dLat = Math.ceil(limit / 111 / CELL);
  const dLon = Math.ceil(limit / (111 * Math.cos(lat * (Math.PI / 180))) / CELL);
  const out: Near[] = [];
  for (let y = Math.floor(lat / CELL) - dLat; y <= Math.floor(lat / CELL) + dLat; y++) {
    for (let x = Math.floor(lon / CELL) - dLon; x <= Math.floor(lon / CELL) + dLon; x++) {
      for (const o of grid.get(`${y}|${x}`) ?? []) {
        if (o === r || leave.has(o.id)) continue;
        const km = kmBetween(lat, lon, o.geo![0], o.geo![1]);
        if (km <= limit) out.push({ r: o, km, dir: directionTo(lat, lon, o.geo![0], o.geo![1]) });
      }
    }
  }
  return out.sort((a, b) => a.km - b.km || (a.r.id < b.r.id ? -1 : 1)).slice(0, MOST);
}

/** The neighbours of a settled place or of a monument. A record that is connected already is not named twice. */
export function nearbyOf(store: Store, r: R): { old: Near[]; settled: Near[] } {
  const none = { old: [], settled: [] };
  if (!r.geo || r.flags?.includes('doubtful-position') || !(isSettled(r) || isOld(r))) return none;
  const linked = new Set([...(r.rel ?? []).map((e) => e[1]), ...r.inb.map((e) => e[1])]);
  const g = gridsOf(store);
  return { old: around(g.old, r, SIGHT_KM, linked), settled: around(g.settled, r, PLACE_KM, linked) };
}
