// The small locator map of a record: which dot, which governorate, and in which words. The drawing of Egypt itself
// is one static file, site/static/map-egypt.svg, made by tools/maps/build_placemap.py. The frame and the scale stand
// here and in that tool; tests/placemap.test.ts compares the two. See docs/engineering/07-maps.md, section 9.
import type { R, Store } from './store.ts';
import { governorateAt, inMapFrame, isAbroad, MAP_FRAME, statedGovernorate } from './where.ts';

/** The file of the drawing. */
export const MAP_FILE = '/map-egypt.svg';
/** Units of the drawing for one degree of longitude and of latitude. */
export const MAP_KX = 44.7;
export const MAP_KY = 50;
export const MAP_W = Math.round((MAP_FRAME.east - MAP_FRAME.west) * MAP_KX);
export const MAP_H = Math.round((MAP_FRAME.north - MAP_FRAME.south) * MAP_KY);

/** The place of a point in the drawing. */
export const mapXY = (lat: number, lon: number): [number, number] =>
  [Math.round((lon - MAP_FRAME.west) * MAP_KX), Math.round((MAP_FRAME.north - lat) * MAP_KY)];

/** Kinds that are lines or lands. One point does not say where they are, and no governorate is worked out for them. */
const LANDS = new Set(['region', 'desert', 'river', 'canal', 'peninsula', 'plain', 'depression', 'nome', 'protected-area']);
/** Kinds that are wider than a dot, but lie in one part of the country. */
const WIDE = new Set([...LANDS, 'wadi', 'valley', 'lake', 'bay', 'oasis']);
/** Records of these classes are not at a point. Where a source gives one all the same, the map says "about here". */
const NO_POINT = new Set(['state', 'topic', 'person', 'work']);

/** How sure the point is. `area`: no dot, only the governorate. */
export type SpotMark = 'dot' | 'about' | 'area';
/** Why the mark is not a plain dot, or where the point lies when no governorate holds it. */
export type SpotNote = 'wide' | 'rough' | 'doubt' | 'centre' | 'one-point' | 'abroad' | 'sea';

export interface Spot {
  mark: SpotMark;
  at?: [number, number];
  /** The governorate, a record of the museum. */
  gov?: R;
  /** The part of the River it belongs to. */
  reach?: R;
  notes: SpotNote[];
}

export interface PlaceMap {
  spots: { spot: Spot; found?: R; cert?: string }[];
  /** The point that the links to the maps open at. */
  lat: number;
  lon: number;
}

/** What the map can say about the position of one record, or null when there is nothing to draw. */
export function spotOf(store: Store, r: R): Spot | null {
  if (!r.geo) return null;
  const [lat, lon] = r.geo;
  const inside = inMapFrame(lat, lon);
  const stated = statedGovernorate(store, r);
  const reachOf = (gov: R | undefined) => {
    const id = r.reach ?? gov?.reach;
    return id ? store.byId.get(id) : undefined;
  };
  // A governorate is an area: it is filled, and it has no dot.
  if (r.kind === 'governorate') return { mark: 'area', gov: r, reach: reachOf(r), notes: [] };
  // The museum doubts the point, so it does not draw it. The governorate is what the source states.
  if (r.flags?.includes('doubtful-position')) return stated ? { mark: 'area', gov: stated, reach: reachOf(stated), notes: ['doubt'] } : null;
  if (!inside) return null;
  const at = mapXY(lat, lon);
  if (NO_POINT.has(r.cls)) return { mark: 'about', at, notes: ['one-point'] };
  const gov = stated ?? (LANDS.has(r.kind) ? undefined : governorateAt(store, lat, lon));
  const notes: SpotNote[] = [];
  if (!gov && !LANDS.has(r.kind)) notes.push(isAbroad(lat, lon) ? 'abroad' : 'sea');
  if (r.kind === 'district') notes.push('centre');
  else if (WIDE.has(r.kind)) notes.push('wide');
  if (r.flags?.includes('rough-position')) notes.push('rough');
  const about = notes.some((n) => n === 'centre' || n === 'wide' || n === 'rough');
  return { mark: about ? 'about' : 'dot', at, gov, reach: gov ? reachOf(gov) : undefined, notes };
}

/**
 * The locator map of a record, or null. An object shows where it was found, not the museum that keeps it: its
 * findspots come first, and its own position only when no findspot has a point. A doubt of the source about the
 * findspot makes the dot a ring.
 */
export function placeMapOf(store: Store, r: R): PlaceMap | null {
  if (r.cls === 'object') {
    const spots: PlaceMap['spots'] = [];
    let first: [number, number] | undefined;
    for (const e of r.rel ?? []) {
      if (e[0] !== 'found_at') continue;
      const x = store.byId.get(e[1]);
      const spot = x && spotOf(store, x);
      if (!x || !spot) continue;
      const cert = typeof e[2]?.cert === 'string' ? e[2].cert : undefined;
      spots.push({ spot: cert && spot.mark === 'dot' ? { ...spot, mark: 'about' } : spot, found: x, cert });
      first ??= x.geo as [number, number];
    }
    if (first) return { spots, lat: first[0], lon: first[1] };
  }
  const spot = spotOf(store, r);
  return spot && r.geo ? { spots: [{ spot }], lat: r.geo[0], lon: r.geo[1] } : null;
}
