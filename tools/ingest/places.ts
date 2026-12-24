// The places ingest: every record of the class `place` (decision D35), and the ancient structures of Pleiades.
//
//   python3 -I tools/ingest/places_export.py $EGYPT_RAW $EGYPT_WORK/places     (step 1, once per harvest)
//   node tools/ingest/places.ts [--dry]                                         (step 2)
//
// Inputs: the administrative divisions (Open Admin Data), the joined gazetteer of the groundwork (which Wikidata
// item, GeoNames row and OpenStreetMap node are one place), the Wikidata settlement list and the compact Wikidata
// entities, the GeoNames rows, the Pleiades places, and islam.museum's places (for the link back).
// Output: data/place/{admin,gazetteer,osm,pleiades,world}-NN.jsonl and data/monument/pleiades-NN.jsonl.
// The rules are in docs/engineering/08-places.md.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { dateFromWikidata, yearText } from './lib/chronology.ts';
import { loadDivisions, loadRiver, locate, riverKm, type Location } from './lib/geo.ts';
import { allRecords, readJsonl, writeShards } from './lib/jsonl.ts';
import { RAW, ROOT, WORK } from './lib/paths.ts';
import { arCore, arKey, arPlain, districtBase, districtType, latKey, namesAHamlet, Romaniser, Spacer, tidyOad } from './lib/placenames.ts';
import { Registry } from './lib/registry.ts';
import { slugify } from './lib/slug.ts';
import type { Fact, Name, Rec, Rel, Src } from './lib/types.ts';
import { classify, first, ids, quals, val, wdEntities, type WdEntity, type WdTime } from './lib/wd.ts';

const DRY = process.argv.includes('--dry');
// --fresh gives every place a new id. Use it only before the first records are published.
const FRESH = process.argv.includes('--fresh');
const BY = 'ingest/places';
const AT = '2026-12-23';
const stats: Record<string, number> = {};
const bump = (k: string, n = 1) => { stats[k] = (stats[k] ?? 0) + n; };
const readJson = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
// --why prints examples of the entries that are left out, for each reason.
const WHY = process.argv.includes('--why');
const examples: Record<string, string[]> = {};
const leave = (reason: string, what: string) => { bump(reason); if (WHY && (examples[reason] ??= []).length < 12) examples[reason]!.push(what); };

// ---------------------------------------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------------------------------------

type Unit = { id: string; level: 1 | 2 | 3; en: string; ar: string; parent?: string; gov: string; lat: number; lon: number; url: string };
type Settle = { wikidata: string; types: string[]; parents: string[]; geonames: string[]; en?: string; ar?: string; coord?: [number, number]; population?: number };
type Gn = { id: string; name: string; ascii: string; ar: string[]; alt: string[]; lat: number; lon: number; fc: string; pop: number; elev?: number };
type GazRow = { id: string; en?: string | null; ar?: string | null; coord?: [number, number] | null; sources: { wikidata?: string; geonames?: string; osm?: string }; osm_place?: string };
type Pl = { id: string; title: string; desc: string; types: string[]; lat: number; lon: number; prec: string; min: number | null; max: number | null; periods: string[]; names: { t: string; tr: string; lang: string }[] };

const gaz = join(RAW, 'index', 'gazetteer');
const divisionsRaw = readJson(join(gaz, 'egypt-divisions.json')) as Record<string, any[]>;
const unitOf = (x: any): Unit => ({
  id: x.id, level: x.level, en: tidyOad(x.name.en), ar: String(x.name.local).replace(/\s+/g, ' ').trim(),
  parent: x.parent?.id, gov: String(x.id).slice(0, 4), lat: Number(x.geo.lat), lon: Number(x.geo.lon), url: x.source.url,
});
const govs = divisionsRaw['governorate']!.map(unitOf).sort((a, b) => (a.id < b.id ? -1 : 1));
const dists = divisionsRaw['district']!.map(unitOf).sort((a, b) => (a.id < b.id ? -1 : 1));
const units = divisionsRaw['shiyakha']!.map(unitOf).sort((a, b) => (a.id < b.id ? -1 : 1));
const unitById = new Map<string, Unit>([...govs, ...dists, ...units].map((u) => [u.id, u]));

const settle = new Map<string, Settle>();
for (const it of readJson(join(RAW, 'wikidata', 'queries', 'egypt-settlements.json')).items as Settle[]) settle.set(it.wikidata, it);
const gnRows = new Map<string, Gn>();
for (const r of readJsonl<Gn>(join(WORK, 'places', 'geonames.jsonl'))) gnRows.set(r.id, r);
const gazRows = [...readJsonl<GazRow>(join(gaz, 'egypt-places.jsonl'))];
const pleiades = [...readJsonl<Pl>(join(WORK, 'places', 'pleiades.jsonl'))];

const TYPES = readJson(join(ROOT, 'schema', 'wikidata-types.json')) as { map: string[][] };
const PLACE_KIND = new Map<string, string>(TYPES.map.filter((r) => r[2] === 'place').map((r) => [r[0]!, r[3]!]));
const SETTLED = ['city', 'town', 'village', 'quarter', 'hamlet', 'settlement'];
const NATURAL_OR_OLD = new Set([...PLACE_KIND.values()].filter((k) => !SETTLED.includes(k) && k !== 'governorate' && k !== 'district'));

// The Wikidata entities that are places, and the ids of all the others (another tool may keep them).
const compact = new Map<string, WdEntity>();
for (const e of wdEntities()) {
  const c = classify(e);
  if (c && c !== 'skip' && c.cls === 'place') compact.set(e.q, e);
}

const divisions = loadDivisions();
const river = loadRiver();
const REACHES = readJson(join(ROOT, 'schema', 'reaches.json')).reaches as { id: string; governorates: string[]; districts?: string[]; beside?: boolean; river?: boolean }[];
const reachOfDistrict = new Map<string, string>();
const reachOfGov = new Map<string, string>();
for (const r of REACHES) {
  for (const g of r.governorates) reachOfGov.set(g, r.id);
  for (const d of r.districts ?? []) reachOfDistrict.set(d, r.id);
}
const RIVER_REACH = new Set(REACHES.filter((r) => r.river).map((r) => r.id));
const reachOf = (gov: string | undefined, dist: string | undefined): string | undefined =>
  (dist && reachOfDistrict.get(dist)) || (gov && reachOfGov.get(gov)) || undefined;

// ---------------------------------------------------------------------------------------------------------
// The ids of the last run, so that a place keeps its id when the lists grow
// ---------------------------------------------------------------------------------------------------------

const prev = new Map<string, string>();
const registry = Registry.load((rec) => {
  if (rec.prov.by !== BY) return false;
  if (!FRESH) for (const k of Registry.keysOf(rec)) if (!prev.has(k)) prev.set(k, rec.id);
  return true;
});
function idFor(cls: string, candidates: string[], keys: string[]): string {
  const old = keys.map((k) => prev.get(k)).find((p) => p && p.startsWith(cls + '/') && !registry.has(p));
  if (old) { registry.claim(old, keys); return old; }
  return registry.mint(cls, candidates, keys);
}

// ---------------------------------------------------------------------------------------------------------
// One entry for each place of the gazetteer and of the Wikidata entities
// ---------------------------------------------------------------------------------------------------------

type G = {
  key: string; q?: string; e?: WdEntity; st?: Settle; gn?: Gn; osm?: { id: string; place?: string; en?: string; ar?: string };
  lat?: number; lon?: number; loc?: Location | null; kinds: string[]; parents: string[];
  role?: 'gov' | 'district' | 'unit' | 'own'; unit?: string; ar: string[]; en: string[];
};
const entries: G[] = [];
const byQ = new Map<string, G>();
const byGn = new Map<string, G>();

/** Arabic letters of the Arabic language only: a Persian, Urdu or Uyghur spelling has other letters. */
const isArabic = (t: string) => /^[\u0621-\u064a\u0660-\u0669 0-9.\-]+$/.test(t) && /[\u0621-\u064a]/.test(t);
const isLatin = (t: string) => !/[\u0590-\u08ff\u0400-\u04ff\u3000-\u9fff]/.test(t) && !/^Q\d+$/.test(t) && /\p{L}/u.test(t);
/**
 * The Arabic names that a GeoNames row gives. Its alternate names carry no language, so a row with several names
 * in Arabic letters can hold Persian or Urdu: of those only a spelling of a name that is already known is taken.
 */
function gnArabic(gn: Gn, known: string[]): string[] {
  const clean = gn.ar.map(arPlain).filter(isArabic);
  if (gn.ar.length === 1) return clean;
  const cores = new Set(known.map(arCore));
  const same = clean.filter((a) => cores.has(arCore(a)));
  return same.length ? same : known.length ? [] : clean.slice(0, 1);
}

function makeG(key: string, q: string | undefined, gnId: string | undefined, row?: GazRow): G {
  const e = q ? compact.get(q) : undefined;
  const st = q ? settle.get(q) : undefined;
  const gn = gnId ? gnRows.get(gnId) : undefined;
  const osmOnly = row && row.id.startsWith('osm:');
  const g: G = { key, q, e, st, gn, kinds: [], parents: [], ar: [], en: [] };
  if (osmOnly) g.osm = { id: row!.sources.osm!, place: row!.osm_place, en: row!.en ?? undefined, ar: row!.ar ?? undefined };
  const types = e ? ids(e, 'P31') : st?.types ?? [];
  g.kinds = [...new Set(types.map((t) => PLACE_KIND.get(t)).filter((k): k is string => Boolean(k)))];
  g.parents = e ? ids(e, 'P131') : st?.parents ?? [];
  const wdGeo = e ? first<[number, number]>(e, 'P625') : undefined;
  const pos = Array.isArray(wdGeo) && wdGeo.length === 2 ? wdGeo : st?.coord ?? (gn ? [gn.lat, gn.lon] : osmOnly ? row!.coord ?? undefined : undefined);
  if (pos) { g.lat = pos[0]; g.lon = pos[1]; g.loc = locate(pos[0]!, pos[1]!, divisions); }
  const own = [e?.ar ?? st?.ar, ...(e?.aar ?? []), g.osm?.ar].filter((x): x is string => Boolean(x)).map(arPlain).filter(isArabic);
  g.ar = [...new Set([...own, ...(gn ? gnArabic(gn, own) : [])])];
  const en = [e?.en ?? st?.en, gn?.name, g.osm?.en].filter((x): x is string => Boolean(x) && isLatin(x!));
  g.en = [...new Set(en)];
  return g;
}

// The joined gazetteer keeps one GeoNames id for each row, the last one that matched by name. Wikidata's own
// GeoNames id is the better one. A row of GeoNames that no entry keeps after this becomes an entry of its own.
const usedGn = new Set<string>();
const namedDistrict = (ar: string | undefined) => Boolean(ar) && ['markaz', 'qism'].includes(districtType(arPlain(ar!)));
for (const row of gazRows) {
  const q = row.sources.wikidata;
  const e = q ? compact.get(q) : undefined;
  const own = [e ? first<string>(e, 'P1566') : undefined, ...(q ? settle.get(q)?.geonames ?? [] : [])].find((x) => typeof x === 'string' && gnRows.has(x));
  let gnId = own ?? row.sources.geonames;
  const gn = gnId ? gnRows.get(gnId) : undefined;
  if (q && gn) {
    // A city of Wikidata does not take the row of its district, and a district does not take the row of a quarter.
    const wdAr = e?.ar ?? settle.get(q)?.ar;
    const wdIsDistrict = namedDistrict(wdAr);
    if (gn.fc.startsWith('A.') !== wdIsDistrict && (gn.fc.startsWith('A.') || wdIsDistrict)) { gnId = undefined; bump('GeoNames row of another kind of unit: not joined to the Wikidata entity'); }
  }
  const g = makeG(row.id, q, gnId, row);
  entries.push(g);
  if (g.q) byQ.set(g.q, g);
  if (g.gn) { byGn.set(g.gn.id, g); usedGn.add(g.gn.id); }
}
// Wikidata places that the gazetteer does not have (natural features, ancient cities, places outside Egypt).
for (const e of [...compact.values()].sort((a, b) => (a.q < b.q ? -1 : 1))) {
  if (byQ.has(e.q)) continue;
  const gnId = first<string>(e, 'P1566');
  const twin = typeof gnId === 'string' ? byGn.get(gnId) : undefined;
  if (twin && !twin.q) {
    // The gazetteer has the GeoNames row of this entity: one place.
    const merged = makeG(twin.key, e.q, gnId as string);
    Object.assign(twin, merged, { key: twin.key });
    byQ.set(e.q, twin);
    bump('joined: a Wikidata entity and a GeoNames row by the GeoNames id');
    continue;
  }
  const g = makeG(`wd:${e.q}`, e.q, undefined);
  entries.push(g);
  byQ.set(e.q, g);
}
// GeoNames rows that no entry keeps: joined to an entry with the same name within 3 km, or entries of their own.
{
  const cells = new Map<string, G[]>();
  for (const g of entries) {
    if (g.lat === undefined) continue;
    const c = `${Math.round(g.lat * 10)}|${Math.round(g.lon! * 10)}`;
    cells.set(c, [...(cells.get(c) ?? []), g]);
  }
  const far = (aLat: number, aLon: number, bLat: number, bLon: number) => Math.hypot(aLat - bLat, (aLon - bLon) * Math.cos((aLat * Math.PI) / 180)) * 111.2;
  for (const row of [...gnRows.values()].sort((a, b) => Number(a.id) - Number(b.id))) {
    if (usedGn.has(row.id)) continue;
    const isUnit = row.fc.startsWith('A.');
    const keysAr = new Set(row.ar.map(arPlain).filter(isArabic).map(arKey));
    const keyLat = latKey(row.name);
    let twin: G | undefined;
    for (let i = -1; i <= 1 && !twin; i++) for (let j = -1; j <= 1 && !twin; j++) {
      twin = (cells.get(`${Math.round(row.lat * 10) + i}|${Math.round(row.lon * 10) + j}`) ?? []).find((g) => !g.gn && !g.osm
        && g.ar.some(namedDistrict) === isUnit && far(row.lat, row.lon, g.lat!, g.lon!) <= 3
        && (g.ar.some((n) => keysAr.has(arKey(n))) || g.en.some((n) => latKey(n) === keyLat)));
    }
    if (twin) {
      const again = makeG(twin.key, twin.q, row.id);
      Object.assign(twin, again);
      bump('joined: a GeoNames row and an entry with the same name within 3 km');
    } else {
      const g = makeG(`gn:${row.id}`, undefined, row.id);
      entries.push(g);
      bump('GeoNames rows that are entries of their own');
    }
    usedGn.add(row.id);
  }
}
bump('entries', entries.length);

// ---------------------------------------------------------------------------------------------------------
// Which entry is which administrative unit
// ---------------------------------------------------------------------------------------------------------

const km = (aLat: number, aLon: number, bLat: number, bLon: number): number => {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const merged = new Map<string, G[]>(); // unit id -> entries
const join_ = (u: Unit, g: G, role: G['role']) => {
  g.role = role; g.unit = u.id;
  // Nothing of OpenStreetMap goes into the record of a unit: the entry is used up, and not joined (decision D51).
  if (g.osm) { bump('OpenStreetMap entry that is an administrative unit: not used'); return; }
  merged.set(u.id, [...(merged.get(u.id) ?? []), g]);
};
const hasKind = (g: G, k: string) => g.kinds.includes(k);
const settledKind = (g: G): string | undefined => SETTLED.find((k) => g.kinds.includes(k));

// Governorates: the same name without the word for the unit.
const govOfQ = new Map<string, string>();
for (const u of govs) {
  const core = arCore(u.ar);
  const cands = entries.filter((g) => !g.role && !settledKind(g) && (hasKind(g, 'governorate') || g.gn?.fc === 'A.ADM1') && g.ar.some((n) => arCore(n) === core));
  for (const g of cands) { join_(u, g, 'gov'); if (g.q) govOfQ.set(g.q, u.id); }
  if (!cands.length) bump('governorate with no Wikidata or GeoNames entry');
}

// Districts: an entry whose Arabic name says markaz or qism, with the same name, in the same governorate.
const districtOfQ = new Map<string, string>();
const distByKey = new Map<string, Unit[]>();
for (const u of dists) distByKey.set(arKey(u.ar), [...(distByKey.get(arKey(u.ar)) ?? []), u]);
const govOfEntry = (g: G): string | undefined => g.loc?.governorate ?? g.parents.map((p) => govOfQ.get(p)).find(Boolean);
for (const g of entries) {
  if (g.role) continue;
  const named = g.ar.filter((n) => ['markaz', 'qism'].includes(districtType(n)));
  if (!named.length && (g.gn?.fc !== 'A.ADM2' || g.q)) continue;
  const gov = govOfEntry(g);
  for (const n of named.length ? named : g.ar) {
    const hit = (distByKey.get(arKey(n)) ?? []).filter((u) => !gov || u.gov === gov);
    if (hit.length === 1) { join_(hit[0]!, g, 'district'); if (g.q) districtOfQ.set(g.q, hit[0]!.id); break; }
  }
}
// A parent that is not matched by name still tells the district when its own point lies in one.
const districtOfParent = (q: string): string | undefined => {
  const known = districtOfQ.get(q);
  if (known) return known;
  const p = byQ.get(q);
  if (p && p.loc && !p.loc.snapped && (hasKind(p, 'district') || settledKind(p))) return p.loc.district;
  return undefined;
};

// Hand-written rules (schema/place-notes.json): a unit and an entry that are the same place.
type PlaceNote = { same?: string; wikidata?: string; kind?: string; desc?: string; note?: string; noteSource?: Src };
const placeNotes: Record<string, PlaceNote> = readJson(join(ROOT, 'schema', 'place-notes.json')).units;
for (const [uid, n] of Object.entries(placeNotes)) {
  const u = unitById.get(uid);
  if (!u) throw new Error(`schema/place-notes.json names the unit ${uid}, which the administrative list does not have.`);
  if (n.same?.startsWith('wikidata:')) {
    const g = byQ.get(n.same.slice(9));
    if (!g) throw new Error(`schema/place-notes.json: no entry for ${n.same}.`);
    join_(u, g, 'unit');
  }
}

// Shiyakhas (villages, cities, quarters): the same name in the same district, or within 4 km.
const unitsByCore = new Map<string, Unit[]>();
const unitsByLat = new Map<string, Unit[]>();
for (const u of units) {
  unitsByCore.set(arCore(u.ar), [...(unitsByCore.get(arCore(u.ar)) ?? []), u]);
  const k = `${u.parent}|${latKey(u.en)}`;
  unitsByLat.set(k, [...(unitsByLat.get(k) ?? []), u]);
}
// How far the point of an entry can be from the point of its unit: 5 km in the valley, more in a district of the
// desert, where one unit covers a wide land (a quarter of the diagonal of the district, at most 150 km).
const districtBox = new Map(divisions.districts.map((d) => [d.id, d.box]));
const reachKm = (u: Unit): number => {
  const b = u.parent ? districtBox.get(u.parent) : undefined;
  if (!b) return 5;
  return Math.max(5, Math.min(150, km(b.south, b.west, b.north, b.east) / 4));
};
for (const g of entries) {
  if (g.role) continue;
  const settledish = Boolean(settledKind(g)) || g.gn?.fc.startsWith('P.') || Boolean(g.osm);
  if (!settledish) continue;
  const here = new Set<string>([g.loc?.district, ...g.parents.map(districtOfParent)].filter((x): x is string => Boolean(x)));
  let pick: Unit | undefined;
  const cands = [...new Set(g.ar.flatMap((n) => unitsByCore.get(arCore(n)) ?? []))];
  pick = cands.find((u) => here.has(u.parent!));
  if (!pick && g.lat !== undefined && cands.length) {
    const near = cands.map((u) => ({ u, d: km(g.lat!, g.lon!, u.lat, u.lon) })).sort((a, b) => a.d - b.d)[0]!;
    if (near.d <= 4) pick = near.u;
  }
  if (!pick && g.lat === undefined && !here.size && cands.length) {
    const gov = govOfEntry(g);
    const inGov = cands.filter((u) => gov && u.gov === gov);
    if (inGov.length === 1) pick = inGov[0];
  }
  if (!pick && !g.ar.length && g.loc) {
    // No Arabic name: the same Latin spelling in the same district, within 3 km.
    const same = g.en.flatMap((n) => unitsByLat.get(`${g.loc!.district}|${latKey(n)}`) ?? []);
    pick = same.find((u) => km(g.lat!, g.lon!, u.lat, u.lon) <= 3);
  }
  if (pick) join_(pick, g, 'unit');
}
// An entry far from the point of its unit is another place with the same name: it stays a place of its own.
for (const [uid, gs] of merged) {
  const u = unitById.get(uid)!;
  if (u.level !== 3) continue;
  const limit = reachKm(u);
  const close = gs.filter((g) => g.lat === undefined || km(g.lat, g.lon!, u.lat, u.lon) <= limit || placeNotes[uid]?.same === `wikidata:${g.q}`
    // A city or a town with the name of the unit, in the district of the unit, is the unit.
    || (g.loc?.district === u.parent && ['city', 'town'].includes(settledKind(g) ?? '')));
  // With no entry close to the point of the unit, the list and the gazetteer do not agree: an entry within 15 km stays.
  const keep = close.length ? close : gs.filter((g) => km(g.lat!, g.lon!, u.lat, u.lon) <= Math.max(15, limit)).slice(0, 1);
  if (keep.length === gs.length) continue;
  for (const g of gs) if (!keep.includes(g)) { g.role = undefined; g.unit = undefined; bump('entry with the name of a unit but far from it: a place of its own'); }
  if (keep.length) merged.set(uid, keep); else merged.delete(uid);
}
if (WHY) {
  const d: number[] = [];
  for (const [uid, gs] of merged) { const u = unitById.get(uid)!; if (u.level === 3) for (const g of gs) if (g.lat !== undefined) d.push(km(g.lat, g.lon!, u.lat, u.lon)); }
  d.sort((a, b) => a - b);
  console.log('distance from the point of the unit to its entries, km: median', d[Math.floor(d.length / 2)]?.toFixed(2), '90%', d[Math.floor(d.length * 0.9)]?.toFixed(2), '99%', d[Math.floor(d.length * 0.99)]?.toFixed(2), 'max', d[d.length - 1]?.toFixed(1), 'n', d.length);
}
bump('administrative units with a gazetteer entry', [...merged.keys()].length);

// ---------------------------------------------------------------------------------------------------------
// The romaniser learns from GeoNames
// ---------------------------------------------------------------------------------------------------------

const romaniser = new Romaniser();
for (const r of gnRows.values()) if (r.fc.startsWith('P.') && r.ar.length === 1) romaniser.learn(r.ar[0]!, r.name);

// The administrative list writes many Arabic names without spaces. The spacer learns where words end from the
// names of GeoNames and Wikidata, which have their spaces.
const spacer = new Spacer();
for (const r of gnRows.values()) if (r.ar.length === 1) spacer.learn(r.ar[0]!);
for (const g of entries) for (const n of new Set([g.e?.ar, g.st?.ar])) if (n) spacer.learn(arPlain(n));
/**
 * Adds the Arabic name of the administrative list to the names of a unit. When another source has the same
 * name (but for spaces and forms of letters), that spelling stays and the list's is not repeated. Else the
 * name gets its spaces back when that is certain, and the record says so.
 */
function addListArabic(u: Unit, names: Names, x: Record<string, unknown>, flags: string[]): void {
  const key = arKey(u.ar);
  if (names.list.some((n) => n.lang === 'ar' && arKey(n.t) === key)) { bump('Arabic name of the list: another source has it with its spaces'); return; }
  const spaced = spacer.space(u.ar, u.en);
  if (spaced) { x.arList = u.ar; flags.push('ar-spaced'); bump('Arabic name of the list: spaces put back by the museum'); }
  names.add(spaced ?? u.ar, 'ar', 0, names.list.some((n) => n.lang === 'ar') ? 'official' : undefined);
}

// ---------------------------------------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------------------------------------

type Draft = {
  cls: 'place' | 'monument'; shard: string; keys: string[]; label: string; kind: string; names: Name[]; desc?: string;
  lat?: number; lon?: number; geop?: Rec['geop']; gov?: string; dist?: string; unitId?: string; parentUnit?: string;
  facts: Fact[]; ext: Record<string, string>; x: Record<string, unknown>; src: Src[]; imp: 1 | 2 | 3; flags: string[];
  rank: number; rel: Rel[]; near?: boolean; partOf?: Draft;
};
const drafts: Draft[] = [];

const SRC = {
  oad: (u: Unit): Src => ({ id: 'source/open-admin-data', loc: u.id, url: u.url, at: AT }),
  wd: (q: string): Src => ({ id: 'source/wikidata', loc: q, url: `https://www.wikidata.org/wiki/${q}`, at: AT }),
  gn: (r: Gn): Src => ({ id: 'source/geonames', loc: r.id, url: `https://www.geonames.org/${r.id}`, at: AT }),
  osm: (id: string): Src => ({ id: 'source/openstreetmap', loc: id, url: `https://www.openstreetmap.org/${id}`, at: AT }),
  pl: (id: string): Src => ({ id: 'source/pleiades', loc: id, url: `https://pleiades.stoa.org/places/${id}`, at: AT }),
};

class Names {
  list: Name[] = [];
  seen = new Set<string>();
  private label: string;
  constructor(label: string, list?: Name[]) {
    this.label = label;
    this.seen.add(`en|${label}`);
    if (list) { this.list = list; for (const n of list) this.seen.add(`${n.lang}|${n.t}`); }
  }
  add(t: string | undefined, lang: string, s: number, type?: string): void {
    const text = (t ?? '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 90) return;
    const latin = lang === 'en' || lang.endsWith('-Latn');
    if (lang === 'ar' ? !isArabic(text) : latin ? !isLatin(text) : false) return;
    // The label is not repeated as a name, and a spelling is listed once, under the first language that gives it.
    if (latin && (text === this.label || this.list.some((n) => n.t === text))) return;
    // Not names: "Cairo, Egypt", and codes such as "ABS".
    if (latin && (!type || type === 'variant') && (text === `${this.label}, Egypt` || /^[A-Z]{2,4}$/.test(text))) return;
    const key = `${lang}|${text}`;
    if (this.seen.has(key)) return;
    const count = this.list.filter((n) => n.lang === lang).length;
    // At most ten English names, six spellings in each other language, and eight names of each other type.
    if (!type || type === 'variant' ? count >= (lang === 'en' ? 10 : 6) : this.list.filter((n) => n.lang === lang && n.type === type).length >= 8) return;
    this.seen.add(key);
    this.list.push({ t: text, lang, ...(type ? { type } : count === 0 && !latin ? {} : { type: 'variant' }), s });
  }
}

const GN_LATIN = 'und-Latn';
/** Latin alternates of GeoNames that are spellings, not machine keys ("albajwr"). */
const goodAlt = (a: string) => /^[\p{Lu}‘’ʻ0-9]/u.test(a) && a.length <= 60;

function wdFacts(e: WdEntity, s: number): Fact[] {
  const facts: Fact[] = [];
  const pops = (e.c.P1082 ?? []).map((x) => ({ n: val<number>(x), y: dateFromWikidata(quals(x).P585 as WdTime | undefined)?.y }))
    .filter((x) => typeof x.n === 'number' && x.y !== undefined).sort((a, b) => b.y! - a.y!);
  if (pops.length) facts.push({ k: 'population', v: pops[0]!.n, at: String(pops[0]!.y), s });
  const num = (p: string, k: string, u: string) => {
    const v = first<number>(e, p);
    if (typeof v === 'number' && Number.isFinite(v)) facts.push({ k, v: Math.round(v * 100) / 100, u, s });
  };
  num('P2044', 'elevation', 'm'); num('P2046', 'area', 'km²');
  return facts;
}

function wdExtras(e: WdEntity, ext: Record<string, string>, x: Record<string, unknown>): void {
  if (e.sl.en) ext.enwiki = e.sl.en;
  if (e.sl.ar) ext.arwiki = e.sl.ar;
  const pid = first<string>(e, 'P1584');
  if (typeof pid === 'string') ext.pleiades = pid;
  const p18 = first<string>(e, 'P18');
  if (typeof p18 === 'string') x.p18 = p18;
  const cat = first<string>(e, 'P373');
  if (typeof cat === 'string') x.commonscat = cat;
}
const descOf = (e: WdEntity | undefined): string | undefined =>
  e?.den && !findBlocked(e.den).length && !/^(?:human settlement|village|city|town|populated place)(?: in egypt)?$/i.test(e.den)
    ? e.den.charAt(0).toUpperCase() + e.den.slice(1) : undefined;
const impOf = (e: WdEntity | undefined): 1 | 2 | 3 => (e?.sl.en && e.nsl >= 15 ? 1 : e?.sl.en || e?.sl.ar ? 2 : 3);
const scoreOf = (g: G): number => (g.e?.sl.en ? 4000 : 0) + (g.e ? 2000 + Math.min(g.e.nsl, 900) : g.st ? 1500 : 0) + (g.gn ? 500 : 0);

function blocked(...texts: (string | undefined)[]): boolean {
  return findBlocked(texts.filter(Boolean).join(' \n ')).length > 0;
}

/** Sources and names that the entries of one place give. */
function fromEntries(gs: G[], label: string, src: Src[], names: Names, ext: Record<string, string>, x: Record<string, unknown>, facts: Fact[]): void {
  for (const g of gs) {
    if (g.q && (g.e || g.st)) {
      const s = src.push(SRC.wd(g.q)) - 1;
      if (!ext.wikidata) {
        ext.wikidata = g.q;
        if (g.e) { wdExtras(g.e, ext, x); facts.push(...wdFacts(g.e, s)); }
      }
      names.add(g.e?.ar ?? g.st?.ar ? arPlain((g.e?.ar ?? g.st?.ar)!) : undefined, 'ar', s);
      names.add(g.e?.en ?? g.st?.en, 'en', s);
      for (const a of g.e?.aen ?? []) names.add(a, 'en', s);
      for (const a of g.e?.aar ?? []) names.add(arPlain(a), 'ar', s);
    }
    if (g.gn) {
      const s = src.push(SRC.gn(g.gn)) - 1;
      if (!ext.geonames) ext.geonames = g.gn.id;
      for (const a of gnArabic(g.gn, names.list.filter((n) => n.lang === 'ar').map((n) => n.t))) names.add(a, 'ar', s);
      // GeoNames does not state the language of a name in this table: a spelling in Latin letters is tagged
      // "und-Latn" (language not known). A place with many of them has names in many languages; only the
      // main spelling is kept then.
      names.add(g.gn.name, GN_LATIN, s);
      names.add(g.gn.ascii, GN_LATIN, s);
      const alts = g.gn.alt.filter(goodAlt);
      if (alts.length <= 12) for (const a of alts.slice(0, 6)) names.add(a, GN_LATIN, s);
    }
    if (g.osm) {
      const s = src.push(SRC.osm(g.osm.id)) - 1;
      ext.osm = g.osm.id;
      names.add(g.osm.ar ? arPlain(g.osm.ar) : undefined, 'ar', s);
      names.add(g.osm.en, 'en', s);
    }
  }
  void label;
}

const govLabel = new Map<string, string>();
const distLabel = new Map<string, string>();
const DTYPE: Record<string, string> = { markaz: 'markaz', qism: 'qism', 'new-city': 'new city', outside: 'land outside the cultivated area', other: 'district' };

// Governorates.
for (const u of govs) {
  const gs = (merged.get(u.id) ?? []).sort((a, b) => scoreOf(b) - scoreOf(a));
  const main = gs.find((g) => g.e);
  const label = main?.e?.en && /governorate/i.test(main.e.en) ? main.e.en : `${u.en} Governorate`;
  govLabel.set(u.id, label.replace(/\s+Governorate$/i, ''));
  const src: Src[] = [SRC.oad(u)];
  const names = new Names(label);
  const ext: Record<string, string> = { oad: u.id };
  const x: Record<string, unknown> = { gov: u.id, level: 1 };
  const facts: Fact[] = [];
  fromEntries(gs, label, src, names, ext, x, facts);
  names.add(u.ar, 'ar', 0, names.list.some((n) => n.lang === 'ar') ? 'official' : undefined);
  names.add(`${u.en} Governorate`, 'en', 0, 'official');
  const point = main?.lat !== undefined ? main : undefined;
  drafts.push({
    cls: 'place', shard: 'admin', keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind: 'governorate', names: names.list,
    desc: descOf(main?.e), lat: point?.lat ?? u.lat, lon: point?.lon ?? u.lon, geop: 'centroid', gov: u.id, facts, ext, x, src,
    imp: 1, flags: [], rank: 0, rel: [],
  });
}

// Shiyakhas: the cities, villages and quarters of the administrative list.
for (const u of units) {
  const gs = (merged.get(u.id) ?? []).sort((a, b) => scoreOf(b) - scoreOf(a));
  const main = gs[0];
  const parent = unitById.get(u.parent!)!;
  const ptype = districtType(parent.ar);
  const saysCity = /^مدين[ةه]/.test(u.ar);
  const fromWd = gs.map(settledKind).find((k) => k && k !== 'settlement');
  const byHand = placeNotes[u.id];
  const kind = byHand?.kind ?? fromWd ?? (saysCity ? 'city' : ptype === 'markaz' ? 'village' : ptype === 'qism' || ptype === 'new-city' ? 'quarter' : 'settlement');
  const label = main?.e?.sl.en && main.e.en ? main.e.en : saysCity ? u.en.replace(/^Mad[iy]n[ae][th]?\s+(?=\S{3})/i, '') : u.en;
  if (blocked(label, u.ar, main?.e?.den)) { bump('left out: the hard block'); continue; }
  const src: Src[] = [SRC.oad(u)];
  const names = new Names(label);
  const ext: Record<string, string> = { oad: u.id };
  const x: Record<string, unknown> = { gov: u.gov, dist: u.parent, level: 3 };
  const facts: Fact[] = [];
  fromEntries(gs, label, src, names, ext, x, facts);
  const flags: string[] = [];
  addListArabic(u, names, x, flags);
  names.add(u.en, 'en', 0, 'official');
  const point = gs.find((g) => g.lat !== undefined && g.loc && !g.loc.snapped && (g.loc.district === u.parent || km(g.lat!, g.lon!, u.lat, u.lon) <= 4));
  if (gs.length > 1) bump('shiyakha with more than one gazetteer entry');
  // The hand-written rules: the identifiers of the same place in other sources, and the note with its source.
  if (byHand?.same?.startsWith('pleiades:')) ext.pleiades = byHand.same.slice(9);
  if (byHand?.wikidata && !ext.wikidata) ext.wikidata = byHand.wikidata;
  if (byHand?.note && byHand.noteSource) {
    let at = src.findIndex((x) => x.id === byHand.noteSource!.id && x.loc === byHand.noteSource!.loc);
    if (at < 0) at = src.push(byHand.noteSource) - 1;
    facts.push({ k: 'note', v: byHand.note, s: at });
    bump('place with a hand-written note (schema/place-notes.json)');
  }
  drafts.push({
    cls: 'place', shard: 'admin', keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind, names: names.list,
    desc: byHand?.desc ?? (byHand?.note ? undefined : descOf(main?.e)), lat: point?.lat ?? u.lat, lon: point?.lon ?? u.lon, geop: 'approx', gov: u.gov, dist: u.parent, unitId: u.id,
    parentUnit: u.parent, facts, ext, x, src, imp: gs.length ? impOf(main?.e) : 3, flags, rank: 2 + (main?.e?.sl.en ? 0 : 1), rel: [],
  });
}

// The other places: settlements that the administrative list does not name, natural features, old cities.
const GN_KIND: Record<string, string> = {
  'P.PPLC': 'city', 'P.PPLA': 'city', 'P.PPLA2': 'town', 'P.PPLX': 'quarter', 'P.PPLF': 'village', 'P.PPLL': 'settlement',
  'P.PPLQ': 'former-settlement', 'P.PPLH': 'former-settlement', 'P.PPLW': 'former-settlement', 'P.PPL': 'settlement',
};
const OSM_KIND: Record<string, string> = {
  city: 'city', town: 'town', village: 'village', hamlet: 'hamlet', suburb: 'quarter', quarter: 'quarter', neighbourhood: 'quarter',
  isolated_dwelling: 'hamlet', island: 'island',
};
const substance = (e: WdEntity) => Boolean(e.sl.en || e.sl.ar || e.sl.arz || e.c.P18 || e.c.P373 || e.c.P1584 || e.c.P1435 || e.c.P757);

for (const g of entries) {
  if (g.role) continue;
  const settled = settledKind(g);
  let kind: string | undefined = settled && settled !== 'settlement' ? settled : undefined;
  if (!kind && g.e) {
    const c = classify(g.e);
    const k = c && c !== 'skip' ? c.kind : undefined;
    if (k && NATURAL_OR_OLD.has(k)) kind = k;
  }
  if (!kind && !settled) kind = g.kinds.find((k) => NATURAL_OR_OLD.has(k));
  if (!kind && (settled || g.gn?.fc.startsWith('P.'))) {
    kind = g.gn ? GN_KIND[g.gn.fc] ?? 'settlement' : 'settlement';
    if (kind === 'settlement' && g.ar.some(namesAHamlet)) kind = 'hamlet';
  }
  if (!kind && g.osm) kind = OSM_KIND[g.osm.place ?? ''];
  // Every item of the settlement list is a settlement for Wikidata, also when its exact type is not in the map.
  if (!kind && g.st) kind = g.ar.some(namesAHamlet) ? 'hamlet' : 'settlement';
  if (!kind) { leave(g.gn?.fc.startsWith('A.') || hasKind(g, 'district') || hasKind(g, 'governorate') ? 'left out: an administrative entry that the official list does not have' : g.osm ? 'left out: an OpenStreetMap node that is not a settlement (a locality)' : 'left out: no kind', `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | ${g.kinds.join(',')} ${g.gn?.fc ?? ''} ${g.osm?.place ?? ''}`); continue; }
  if (g.q && !g.e && registry.lookup([`wikidata:${g.q}`])) { leave('left out: another tool keeps this Wikidata entity', `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | ${g.kinds.join(',')} ${g.gn?.fc ?? ''} ${g.osm?.place ?? ''}`); continue; }
  const natural = NATURAL_OR_OLD.has(kind) && !g.gn && !g.osm;
  if (natural && !(g.e && substance(g.e))) { leave('left out: a natural feature or an old place with a name and a point only (decision D4)', `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | ${g.kinds.join(',')} ${g.gn?.fc ?? ''} ${g.osm?.place ?? ''}`); continue; }

  // Position: the point, or the district or governorate that Wikidata names as its unit.
  let gov = g.loc?.governorate;
  let dist = g.loc?.district;
  if (!g.loc) {
    dist = g.parents.map(districtOfParent).find(Boolean);
    gov = dist ? dist.slice(0, 4) : g.parents.map((p) => govOfQ.get(p) ?? byQ.get(p)?.loc?.governorate).find(Boolean);
  }
  // A city that gives its name to its governorate, or to more than one qism, lies in the governorate.
  let parentUnit = dist ?? gov;
  if ((kind === 'city' || kind === 'town') && gov && g.ar.length) {
    const core = arCore(g.ar[0]!);
    const named = dists.filter((u) => u.gov === gov && districtType(u.ar) !== 'markaz' && districtBase(u.ar).core === core);
    if (arCore(unitById.get(gov)!.ar) === core || named.length > 1) { dist = undefined; parentUnit = gov; } else if (named.length === 1) { dist = named[0]!.id; parentUnit = dist; }
  }
  // A point outside every district: an island or a reef of Egypt (Wikidata names the country), or a place abroad.
  const inEgypt = Boolean(g.e && ids(g.e, 'P17').includes('Q79')) || Boolean(g.st) || Boolean(g.gn) || Boolean(g.osm);
  if (g.lat !== undefined && !g.loc && inEgypt && !gov) {
    const nearest = dists.map((u) => ({ u, d: km(g.lat!, g.lon!, u.lat, u.lon) })).sort((a, b) => a.d - b.d)[0]!;
    if (nearest.d <= 150) { gov = nearest.u.gov; parentUnit = gov; }
  }
  const abroad = g.lat !== undefined && !g.loc && !gov;
  if (abroad && !(g.e?.en && (g.e.sl.en || g.e.sl.ar))) { leave('left out: outside Egypt, with no article', `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | ${g.kinds.join(',')} ${g.gn?.fc ?? ''} ${g.osm?.place ?? ''}`); continue; }
  if (!abroad && !gov) { leave('left out: no point and no unit that the administrative list has', `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | ${g.kinds.join(',')} ${g.gn?.fc ?? ''} ${g.osm?.place ?? ''}`); continue; }

  // The English name: a source's own, or the museum's spelling from GeoNames words.
  const flags: string[] = [];
  let label = g.e?.en && !/^Q\d+$/.test(g.e.en) ? g.e.en : g.st?.en ?? g.gn?.name ?? g.osm?.en;
  if (label && /[\u0600-\u06ff]/.test(label)) label = undefined;
  if (!label) {
    const made = g.ar.length ? romaniser.romanise(g.ar[0]!) : null;
    if (!made) { leave(g.ar.length ? 'left out: Arabic name only, with a word that GeoNames does not spell' : 'left out: no name', `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | ${g.kinds.join(',')} ${g.gn?.fc ?? ''} ${g.osm?.place ?? ''}`); continue; }
    label = made;
    flags.push('romanised');
    bump('English name spelled by the museum from GeoNames words');
  }
  if (blocked(label, ...g.ar, g.e?.den)) { leave('left out: the hard block', `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | ${g.kinds.join(',')} ${g.gn?.fc ?? ''} ${g.osm?.place ?? ''}`); continue; }
  if (g.loc?.snapped) flags.push('snapped');

  const src: Src[] = [];
  const names = new Names(label);
  const ext: Record<string, string> = {};
  const x: Record<string, unknown> = {};
  const facts: Fact[] = [];
  fromEntries([g], label, src, names, ext, x, facts);
  if (gov) x.gov = gov;
  if (dist) x.dist = dist;
  const shard = g.osm ? 'osm' : abroad ? 'world' : 'gazetteer';
  drafts.push({
    cls: 'place', shard, keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind, names: names.list, desc: descOf(g.e),
    lat: g.lat, lon: g.lon, geop: g.lat !== undefined ? 'approx' : undefined, gov, dist, parentUnit, facts, ext, x, src,
    imp: impOf(g.e), flags, rank: 4 + (g.e?.sl.en ? 0 : g.e ? 1 : 2), rel: [],
  });
  g.role = 'own';
}

// Districts. A district bears the name of its city, so its label is the kind of district and the English name of
// that city; the spelling of the administrative list stays as a second name.
const cityOf = new Map<string, Draft>();
const KIND_ORDER = ['city', 'town'];
for (const d of [...drafts].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.imp - b.imp || a.rank - b.rank)) {
  if (!d.gov || !KIND_ORDER.includes(d.kind)) continue;
  // The first Arabic name only: a second name of a city can be the name of another place.
  const n = d.names.find((x) => x.lang === 'ar');
  if (n) { const k = `${d.gov}|${arCore(n.t)}`; if (!cityOf.has(k)) cityOf.set(k, d); }
}
for (const u of dists) {
  const gs = (merged.get(u.id) ?? []).sort((a, b) => scoreOf(b) - scoreOf(a));
  const main = gs.find((g) => g.e);
  const type = districtType(u.ar);
  const base = districtBase(u.ar);
  const city = cityOf.get(`${u.gov}|${base.core}`);
  const plainOad = u.en.replace(/^(?:Kesm|Kism|Qism|Markaz|Markz|Bandar)\s+/i, '').replace(/\b(?:Awal|Awwal|Than|Thani|Thaleth)\b\s*/gi, '').replace(/[\s-]+\d$/, '').trim() || u.en;
  const name = (city?.label ?? plainOad).replace(/^Markaz\s+/i, '');
  const label = type === 'markaz' ? `Markaz ${name}` : type === 'qism' ? `Qism ${name}${base.n ? ` ${base.n}` : ''}`
    : /^خارج/.test(u.ar) ? `Outside the zimam (${govLabel.get(u.gov)})` : /^صحراء/.test(u.ar) ? `${govLabel.get(u.gov)} desert` : u.en;
  distLabel.set(u.id, label);
  const src: Src[] = [SRC.oad(u)];
  const names = new Names(label);
  const ext: Record<string, string> = { oad: u.id };
  const x: Record<string, unknown> = { gov: u.gov, dist: u.id, level: 2, type: DTYPE[type] };
  const facts: Fact[] = [];
  const flags: string[] = [];
  addListArabic(u, names, x, flags);
  names.add(u.en, 'en', 0, 'variant');
  fromEntries(gs, label, src, names, ext, x, facts);
  drafts.push({
    cls: 'place', shard: 'admin', keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind: 'district', names: names.list,
    desc: descOf(main?.e), lat: u.lat, lon: u.lon, geop: 'centroid', gov: u.gov, dist: u.id, parentUnit: u.gov, facts, ext, x, src,
    imp: 2, flags, rank: 1, rel: [], ...(type === 'qism' && city && ['city', 'town'].includes(city.kind) ? { partOf: city } : {}),
  });
}

// ---------------------------------------------------------------------------------------------------------
// Pleiades: ancient names for the places above, and records for the ancient places and structures
// ---------------------------------------------------------------------------------------------------------

const PL_MONUMENT: Record<string, string> = {
  fort: 'fortress', 'fort-2': 'fortress', temple: 'temple', 'temple-2': 'temple', cemetery: 'cemetery', church: 'church',
  'church-2': 'church', tomb: 'tomb', pyramid: 'pyramid', sanctuary: 'shrine', mine: 'mine', 'mine-2': 'mine', quarry: 'quarry',
  monastery: 'monastery', abbey: 'monastery', well: 'well', aqueduct: 'aqueduct', bridge: 'bridge', dam: 'dam', palace: 'palace',
  bath: 'bath', theatre: 'theatre', villa: 'villa', 'archaeological-site': 'archaeological-site', tell: 'archaeological-site',
  ruin: 'archaeological-site', monument: 'monument', architecturalcomplex: 'archaeological-site', building: 'building',
  castle: 'fortress', findspot: 'archaeological-site',
};
const PL_PLACE: Record<string, string> = {
  'nome-gr': 'nome', 'nome-egyptian': 'nome', island: 'island', mountain: 'mountain', oasis: 'oasis', lake: 'lake', river: 'river',
  canal: 'canal', cave: 'cave', valley: 'valley', region: 'region', district: 'region', 'cultural-landscape': 'region',
  settlement: 'ancient-place', 'settlement-modern': 'ancient-place', 'fortified-settlement': 'ancient-place', station: 'ancient-place',
  port: 'ancient-place', cape: 'ancient-place', mouth: 'ancient-place', 'water-open': 'ancient-place', urban: 'ancient-place',
  village: 'ancient-place',
};
const PL_LANG: Record<string, string> = { grc: 'grc', la: 'la', egy: 'egy', cop: 'cop', ar: 'ar', arb: 'ar', arz: 'ar', he: 'he', hbo: 'he', akk: 'akk' };
// An identifier belongs to one place: when two entries name the same Pleiades or GeoNames id, the first keeps it.
const byRank = (a: Draft, b: Draft) => Math.min(a.rank, 1) - Math.min(b.rank, 1) || a.imp - b.imp || a.rank - b.rank || (a.keys[0]! < b.keys[0]! ? -1 : a.keys[0]! > b.keys[0]! ? 1 : 0);
function oneOwnerForEachKey(): void {
  drafts.sort(byRank);
  const owner = new Set<string>();
  for (const d of drafts) {
    for (const [k, v] of Object.entries(d.ext)) {
      const key = `${k}:${v}`;
      if (['enwiki', 'arwiki'].includes(k)) continue;
      if (owner.has(key) && key !== d.keys[0]) { delete d.ext[k]; bump('an identifier that two places name stays with the first'); } else owner.add(key);
    }
    d.keys = [d.keys[0]!, ...Object.entries(d.ext).map(([k, v]) => `${k}:${v}`).filter((k) => k !== d.keys[0] && !/^(?:enwiki|arwiki):/.test(k))];
  }
}
oneOwnerForEachKey();
const byPleiades = new Map<string, Draft>();
for (const d of drafts) if (d.ext.pleiades) byPleiades.set(d.ext.pleiades, d);

function pleiadesNames(p: Pl, names: Names, s: number): void {
  for (const n of p.names) {
    const lang = PL_LANG[n.lang];
    if (n.t && lang && lang !== 'egy' && lang !== 'akk') names.add(n.t, lang, s, 'ancient');
    const old = Boolean(n.lang && PL_LANG[n.lang] && PL_LANG[n.lang] !== 'ar');
    for (const tr of n.tr.split(/,\s*/)) {
      if (!tr || ['fr', 'de', 'it', 'es'].includes(n.lang)) continue;
      // A name of Pleiades in Latin letters is the transliteration of the name in its own language.
      // A modern name with no language is the name that scholars use in English.
      const tag = lang ? (lang === 'la' ? 'la' : `${lang}-Latn`) : !n.lang || n.lang === 'en' ? 'en' : GN_LATIN;
      names.add(tr, tag, s, old ? 'ancient' : 'variant');
    }
  }
}
const attested = (p: Pl): string | undefined => (p.min !== null && p.max !== null ? `${yearText(p.min)} to ${yearText(p.max)}` : undefined);

// Records with a point: this tool's own, and the monuments of the other tools.
type Spot = { lat: number; lon: number; slugs: Set<string>; d?: Draft };
const spots = new Map<string, Spot[]>();
const addSpot = (sp: Spot) => { const c = `${Math.round(sp.lat * 20)}|${Math.round(sp.lon * 20)}`; spots.set(c, [...(spots.get(c) ?? []), sp]); };
for (const d of drafts) {
  if (d.lat === undefined) continue;
  addSpot({ lat: d.lat, lon: d.lon!, d, slugs: new Set([d.label, ...d.names.filter((n) => n.lang === 'en' || n.lang.endsWith('-Latn')).map((n) => n.t)].map((t) => slugify(t)).filter(Boolean)) });
}
for (const r of allRecords(['monument'])) {
  if (r.prov.by === BY || !r.geo) continue;
  addSpot({ lat: r.geo[0], lon: r.geo[1], slugs: new Set([r.label, ...(r.names ?? []).filter((n) => n.lang === 'en' || n.lang.endsWith('-Latn')).map((n) => n.t)].map((t) => slugify(t)).filter(Boolean)) });
}
function sameNameNear(lat: number, lon: number, slug: string): Spot | undefined {
  let best: { sp: Spot; km: number } | undefined;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    for (const sp of spots.get(`${Math.round(lat * 20) + i}|${Math.round(lon * 20) + j}`) ?? []) {
      const dist = km(lat, lon, sp.lat, sp.lon);
      if (dist <= 2 && sp.slugs.has(slug) && (!best || dist < best.km)) best = { sp, km: dist };
    }
  }
  return best?.sp;
}

for (const p of pleiades) {
  const loc = locate(p.lat, p.lon, divisions);
  if (!loc) { bump('Pleiades: outside Egypt'); continue; }
  let known = byPleiades.get(p.id);
  if (!known && !registry.lookup([`pleiades:${p.id}`]) && slugify(p.title).length >= 4) {
    const twin = sameNameNear(p.lat, p.lon, slugify(p.title));
    if (twin && !twin.d) { bump('Pleiades: a monument of another tool has the same name within 2 km'); continue; }
    if (twin?.d && !twin.d.ext.pleiades) { known = twin.d; known.ext.pleiades = p.id; known.keys.push(`pleiades:${p.id}`); bump('Pleiades: joined to a place by the same name within 2 km'); }
  }
  if (known) {
    const s = known.src.push(SRC.pl(p.id)) - 1;
    const names = new Names(known.label, known.names);
    names.add(p.title, 'en', s);
    pleiadesNames(p, names, s);
    const a = attested(p);
    if (a) known.facts.push({ k: 'attested', v: a, s });
    bump('Pleiades: ancient names added to a place');
    continue;
  }
  if (registry.lookup([`pleiades:${p.id}`])) { bump('Pleiades: another tool keeps this place'); continue; }
  const pks = p.types.map((t) => PL_PLACE[t]).filter(Boolean);
  const pk = pks.find((k) => k !== 'ancient-place') ?? pks[0];
  const mk = p.types.map((t) => PL_MONUMENT[t]).find(Boolean);
  if (!pk && !mk) { bump('Pleiades: left out (a label, a road, a people, a province or no type)'); continue; }
  if (!p.title || /^\(?untitled|^unnamed/i.test(p.title)) { bump('Pleiades: left out (no name)'); continue; }
  if (blocked(p.title, p.desc)) { bump('left out: the hard block'); continue; }
  const cls = pk ? 'place' : 'monument';
  const src: Src[] = [SRC.pl(p.id)];
  const names = new Names(p.title);
  pleiadesNames(p, names, 0);
  const facts: Fact[] = [];
  const a = attested(p);
  if (a) facts.push({ k: 'attested', v: a, s: 0 });
  const desc = p.desc && !/^An ancient place, cited:/i.test(p.desc) && p.desc.length <= 400 ? p.desc : undefined;
  const flags = p.prec === 'precise' ? [] : ['rough-position'];
  if (loc.snapped) flags.push('snapped');
  drafts.push({
    cls, shard: 'pleiades', keys: [`pleiades:${p.id}`], label: p.title, kind: (pk ?? mk)!, names: names.list, desc,
    lat: p.lat, lon: p.lon, geop: 'approx', gov: loc.governorate, dist: loc.district, parentUnit: loc.district, facts,
    ext: { pleiades: p.id }, x: { gov: loc.governorate, dist: loc.district, pleiades: p.types }, src, imp: 3, flags, rank: 7, rel: [],
    near: true,
  });
}

// ---------------------------------------------------------------------------------------------------------
// The link to islam.museum's places (decision D35)
// ---------------------------------------------------------------------------------------------------------

const imFile = join(WORK, 'im', 'records.jsonl');
if (existsSync(imFile)) {
  const byKey = new Map<string, Draft>();
  const grid = new Map<string, Draft[]>();
  for (const d of drafts) {
    for (const k of d.keys) if (!byKey.has(k)) byKey.set(k, d);
    if (d.lat !== undefined && d.cls === 'place') {
      const cell = `${Math.round(d.lat * 10)}|${Math.round(d.lon! * 10)}`;
      grid.set(cell, [...(grid.get(cell) ?? []), d]);
    }
  }
  for (const r of readJsonl<any>(imFile)) {
    if (r.class !== 'place') continue;
    const ids_ = r.external_ids ?? {};
    let d = ['wikidata', 'geonames', 'pleiades'].map((k) => (ids_[k] ? byKey.get(`${k}:${ids_[k]}`) : undefined)).find(Boolean);
    if (!d && Array.isArray(r.coordinates)) {
      const [lat, lon] = r.coordinates as [number, number];
      const keysEn = new Set([latKey(String(r.label?.en ?? ''))]);
      const keyAr = r.label?.ar ? arCore(String(r.label.ar)) : '';
      let best: { d: Draft; km: number } | undefined;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const c of grid.get(`${Math.round(lat * 10) + i}|${Math.round(lon * 10) + j}`) ?? []) {
          const dist = km(lat, lon, c.lat!, c.lon!);
          if (dist > 5) continue;
          const same = keysEn.has(latKey(c.label)) || c.names.some((n) => (n.lang === 'ar' ? keyAr && arCore(n.t) === keyAr : keysEn.has(latKey(n.t))));
          // A town of islam.museum is a town here, never the district or the governorate of the same name.
          const unitOnly = c.kind === 'district' || c.kind === 'governorate';
          if (same && !unitOnly && c.rank <= 6 && (!best || c.imp < best.d.imp || (c.imp === best.d.imp && dist < best.km))) best = { d: c, km: dist };
        }
      }
      d = best?.d;
      if (d) bump('islam.museum place joined by name and distance');
    } else if (d) bump('islam.museum place joined by an identifier');
    if (d && !d.ext.im) { d.ext.im = String(r.id); d.keys.push(`im:${r.id}`); }
  }
}

// ---------------------------------------------------------------------------------------------------------
// Ids, relations, the River, and the files
// ---------------------------------------------------------------------------------------------------------

const labelCount = new Map<string, number>();
for (const d of drafts) if (d.cls === 'place') labelCount.set(slugify(d.label), (labelCount.get(slugify(d.label)) ?? 0) + 1);
oneOwnerForEachKey();

const idOfUnit = new Map<string, string>();
const idOfDraft = new Map<Draft, string>();
const recs: { d: Draft; id: string }[] = [];
for (const d of drafts) {
  const base = slugify(d.label);
  if (!base) { bump('left out: the name gives no slug'); continue; }
  const dl = d.dist ? slugify(distLabel.get(d.dist) ?? '') : '';
  const gl = d.gov ? slugify(govLabel.get(d.gov) ?? '') : '';
  let cands: string[];
  if (d.kind === 'governorate') cands = [base];
  else if (d.kind === 'district' && d.shard === 'admin') cands = /^(?:markaz|qism|outside)-|-desert$/.test(base) ? [base, `${base}-${gl}`] : [`${base}-district`, `${base}-district-${gl}`];
  else {
    const scoped = [dl && dl !== base ? `${base}-${dl}` : '', gl && gl !== base ? `${base}-${gl}` : '', dl && gl ? `${base}-${dl}-${gl}` : '', `${base}-${d.kind}`].filter(Boolean);
    const plain = d.cls === 'monument' || d.imp <= 2 || (labelCount.get(base) ?? 0) <= 1;
    cands = plain ? [base, ...scoped] : scoped.length ? scoped : [base];
  }
  const id = idFor(d.cls, cands, d.keys);
  if (d.ext.oad) idOfUnit.set(d.ext.oad, id);
  idOfDraft.set(d, id);
  recs.push({ d, id });
}

// The settled places of today, to say which one an ancient place is near.
const settledGrid = new Map<string, { id: string; lat: number; lon: number; rank: number }[]>();
for (const { d, id } of recs) {
  if (d.cls !== 'place' || d.lat === undefined || d.near || !SETTLED.includes(d.kind) || !d.gov) continue;
  const cell = `${Math.round(d.lat * 10)}|${Math.round(d.lon! * 10)}`;
  settledGrid.set(cell, [...(settledGrid.get(cell) ?? []), { id, lat: d.lat, lon: d.lon!, rank: d.rank }]);
}

const out: Record<string, Rec[]> = {};
for (const { d, id } of recs) {
  const rel: Rel[] = [];
  const parent = d.parentUnit ? idOfUnit.get(d.parentUnit) : undefined;
  if (parent && parent !== id) rel.push(['located_in', parent, { s: 0 }]);
  const whole = d.partOf ? idOfDraft.get(d.partOf) : undefined;
  if (whole) rel.push(['part_of', whole, { s: 0, by: 'name' }]);
  const reach = reachOf(d.gov, d.dist);
  if (reach) rel.push(['on_reach', reach, { s: 0, by: d.dist && reachOfDistrict.has(d.dist) ? 'district' : 'governorate' }]);
  const x = { ...d.x };
  if (reach && RIVER_REACH.has(reach) && d.lat !== undefined && d.kind !== 'governorate') {
    const pos = riverKm(d.lat, d.lon!, river);
    if (pos.offsetKm <= 80) { x.km = pos.km; x.off = Math.round(pos.offsetKm * 10) / 10; if (pos.branch !== 'main') x.branch = pos.branch; }
  }
  if (d.near && d.lat !== undefined) {
    let best: { id: string; km: number } | undefined;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const c of settledGrid.get(`${Math.round(d.lat * 10) + i}|${Math.round(d.lon! * 10) + j}`) ?? []) {
        const dist = km(d.lat, d.lon!, c.lat, c.lon);
        if (dist <= 10 && (!best || dist < best.km)) best = { id: c.id, km: dist };
      }
    }
    if (best) rel.push(['near', best.id, { s: 0, km: Math.round(best.km * 10) / 10, by: 'distance' }]);
  }
  const rec: Rec = {
    id, kind: d.kind, label: d.label, ...(d.names.length ? { names: d.names } : {}), ...(d.desc ? { desc: d.desc } : {}),
    ...(d.lat !== undefined ? { geo: [Math.round(d.lat * 1e5) / 1e5, Math.round(d.lon! * 1e5) / 1e5] as [number, number], geop: d.geop } : {}),
    rel, ...(d.facts.length ? { facts: d.facts } : {}), ext: d.ext, ...(Object.keys(x).length ? { x } : {}), src: d.src,
    prov: { by: BY, v: 1 }, imp: d.imp, ...(d.flags.length ? { flags: d.flags } : {}),
  };
  const key = `${d.cls}/${d.shard}`;
  (out[key] ??= []).push(rec);
  bump(`${d.cls} records: ${d.shard}`);
  bump(`kind: ${d.kind}`);
}

if (!DRY) {
  for (const [key, list] of Object.entries(out)) {
    const [cls, shard] = key.split('/') as [string, string];
    writeShards(cls, shard, list);
  }
}
const order = Object.keys(stats).sort();
for (const k of order) console.log(`${String(stats[k]).padStart(7)}  ${k}`);
if (WHY) for (const [k, list] of Object.entries(examples)) { console.log(`\n${k}`); for (const x of list) console.log(`   ${x}`); }
console.log(DRY ? 'Dry run: nothing written.' : 'Written.');
