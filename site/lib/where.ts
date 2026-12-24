// Which governorate a record lies in, and whether it lies in Egypt at all. The records name their units; a point
// that has no unit is looked up in the division lines of the museum (tools/ingest/lib/geo.ts).
import { beyondLandBorder, locate } from '../../tools/ingest/lib/geo.ts';
import type { R, Store } from './store.ts';

/** The frame of the locator map in degrees: Egypt, and the forts of the Second Cataract south of the border. */
export const MAP_FRAME = { west: 24.2, east: 37.4, south: 21.2, north: 32.0 };

export const inMapFrame = (lat: number, lon: number): boolean =>
  lat >= MAP_FRAME.south && lat <= MAP_FRAME.north && lon >= MAP_FRAME.west && lon <= MAP_FRAME.east;

/** The north end of the land border in the east, at Rafah. The coast east of it is not Egypt. */
const RAFAH = { lat: 31.3, lon: 34.22 };

/** True for a point outside the borders of Egypt today: over a land border, on the coast beyond Rafah, or far away. */
export const isAbroad = (lat: number, lon: number): boolean =>
  !inMapFrame(lat, lon) || beyondLandBorder(lat, lon) || (lat >= RAFAH.lat && lon >= RAFAH.lon);

const codes = new WeakMap<Store, Map<string, R>>();
/** The governorate with this division id ("EG24"). */
function governorateByCode(store: Store, code: string): R | undefined {
  let m = codes.get(store);
  if (!m) {
    m = new Map();
    for (const p of store.byClass.get('place') ?? []) if (p.kind === 'governorate' && typeof p.x?.gov === 'string') m.set(p.x.gov, p);
    codes.set(store, m);
  }
  return m.get(code);
}

/** The governorate that the record itself names: from the chain of places that hold it, or from the place it lies in. */
export function statedGovernorate(store: Store, r: R): R | undefined {
  if (r.kind === 'governorate') return r;
  const chain = [...(r.within ?? [])];
  if (!chain.length) {
    for (const e of r.rel ?? []) {
      if (e[0] !== 'located_in' && e[0] !== 'part_of') continue;
      const x = store.byId.get(e[1]);
      if (x) chain.push(x.id, ...(x.within ?? []));
    }
  }
  for (const id of chain) {
    const x = store.byId.get(id);
    if (x?.kind === 'governorate') return x;
  }
  return undefined;
}

/** The governorate that holds a point, by the division lines of the museum. */
export function governorateAt(store: Store, lat: number, lon: number): R | undefined {
  const at = locate(lat, lon);
  return at ? governorateByCode(store, at.governorate) : undefined;
}

/**
 * The governorate in which a record stands today, or undefined for a record outside Egypt. The unit that the record
 * names comes first, then its point. Two things say that a monument stands abroad although its record names a place
 * in Egypt: its point (the obelisk of Luxor in Paris), and the museum that keeps it (the temple of Dendur).
 */
export function governorateOf(store: Store, r: R): R | undefined {
  if (r.geo && !inMapFrame(r.geo[0], r.geo[1])) return undefined;
  for (const e of r.rel ?? []) {
    if (e[0] !== 'held_by' && e[0] !== 'located_in') continue;
    const keeper = store.byId.get(e[1]);
    if (keeper?.cls === 'holder' && keeper.geo && isAbroad(keeper.geo[0], keeper.geo[1])) return undefined;
  }
  return statedGovernorate(store, r) ?? (r.geo ? governorateAt(store, r.geo[0], r.geo[1]) : undefined);
}
