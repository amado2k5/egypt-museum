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
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { dateFromWikidata, yearText } from './lib/chronology.ts';
import { beyondLandBorder, loadDivisions, loadRiver, locate, riverKm, type Location } from './lib/geo.ts';
import { allRecords, readJsonl, writeShards } from './lib/jsonl.ts';
import { RAW, ROOT, WORK } from './lib/paths.ts';
import { arCore, arKey, arLoose, arPlain, countriesNote, countryOfToday, districtBase, districtType, isTerritory, latKey, latSkeleton, namesAHamlet, Romaniser, saysOneCountryOnly, Spacer, tidyOad, titleName, unitNameParts } from './lib/placenames.ts';
import { Registry } from './lib/registry.ts';
import { slugify } from './lib/slug.ts';
import type { Fact, Name, Rec, Rel, Src } from './lib/types.ts';
import { best, classify, first, ids, quals, val, wdEntities, wdLabels, type WdEntity, type WdTime } from './lib/wd.ts';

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
// --trace <text> prints what the tool decides for each entry whose key, Wikidata id, GeoNames id or name holds the text.
const TRACE = process.argv.includes('--trace') ? process.argv[process.argv.indexOf('--trace') + 1] ?? '' : '';
const traced = (g: { key: string; q?: string; gn?: { id: string }; ar: string[]; en: string[] }) =>
  Boolean(TRACE) && [g.key, g.q ?? '', g.gn?.id ?? '', ...g.ar, ...g.en].some((t) => t.includes(TRACE));
const trace = (g: Parameters<typeof traced>[0], what: string) => { if (traced(g)) console.log(`trace ${g.key} ${g.q ?? ''} gn:${g.gn?.id ?? ''} [${g.ar.join(' | ')}] [${g.en.join(' | ')}]: ${what}`); };
const JOINS: string[] | undefined = process.env.EGYPT_JOINS ? [] : undefined;
const leave = (reason: string, what: string) => { bump(reason); if (WHY && (examples[reason] ??= []).length < 12) examples[reason]!.push(what); };

// ---------------------------------------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------------------------------------

type Unit = { id: string; level: 1 | 2 | 3; en: string; ar: string; parent?: string; gov: string; lat: number; lon: number; url: string };
type Settle = { wikidata: string; types: string[]; parents: string[]; geonames: string[]; en?: string; ar?: string; coord?: [number, number]; population?: number };
type Gn = { id: string; name: string; ascii: string; ar: string[]; alt: string[]; lat: number; lon: number; fc: string; pop: number; elev?: number };
type GazRow = { id: string; en?: string | null; ar?: string | null; coord?: [number, number] | null; sources: { wikidata?: string; geonames?: string; osm?: string }; osm_place?: string };
type Pl = { id: string; title: string; desc: string; types: string[]; lat: number; lon: number; prec: string; min: number | null; max: number | null; periods: string[]; names: { t: string; tr: string; lang: string }[] };

// The hand-written rules (schema/place-notes.json). Each rule names the source that it was read from.
type PlaceNote = { same?: string; wikidata?: string; kind?: string; desc?: string; note?: string; noteSource?: Src };
type DistrictNote = { gov?: string; note?: string; noteSource?: Src };
type EntityNote = { skip?: string; noDesc?: boolean; dropNames?: string[]; kind?: string; desc?: string; noPoint?: boolean; inEgypt?: boolean; label?: string; labelSource?: Src };
const NOTES = readJson(join(ROOT, 'schema', 'place-notes.json')) as { units: Record<string, PlaceNote>; districts?: Record<string, DistrictNote>; entities?: Record<string, EntityNote> };
const placeNotes = NOTES.units;
const districtNotes = NOTES.districts ?? {};
const entityNotes = NOTES.entities ?? {};
/** The governorate of a district: the first four letters of its id, but for a district that a rule moves. */
const govOfDistrict = (id: string): string => districtNotes[id]?.gov ?? id.slice(0, 4);

const gaz = join(RAW, 'index', 'gazetteer');
const divisionsRaw = readJson(join(gaz, 'egypt-divisions.json')) as Record<string, any[]>;
const unitOf = (x: any): Unit => ({
  id: x.id, level: x.level, en: tidyOad(x.name.en), ar: String(x.name.local).replace(/\s+/g, ' ').trim(),
  parent: x.parent?.id, gov: x.level === 1 ? String(x.id) : govOfDistrict(String(x.level === 2 ? x.id : x.parent.id)), lat: Number(x.geo.lat), lon: Number(x.geo.lon), url: x.source.url,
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
// The places that an entity of another class names as the place where it is, was born, died, was buried or was
// found: the statements that the Wikidata ingest turns into links. A place outside Egypt is a record only when
// one of them names it.
const PLACE_LINKS = ['P131', 'P276', 'P706', 'P19', 'P20', 'P119', 'P189', 'P159', 'P740', 'P1376'];
const referenced = new Set<string>();
// The entities that Wikidata records as a settlement of Israel: the type "Israeli settlement" (Q582706) or "Nahal
// settlement" (Q1962175), the region Hevel Yamit (Q7211966), the country Israel (Q801) or the territories that
// Israel occupied (Q575187), or a description that says so. In Sinai they are former settlements.
const israeliQ = new Set<string>();
// The English label and the types of every entity of the stored copy: to name the countries of a place, and to tell
// a country of today from a state of the past.
const labelOfQ = new Map<string, string>();
const typesOfQ = new Map<string, string[]>();
// An item of the settlement list whose type is not a kind of place of the museum (a refugee camp): the entity is
// read only for the countries that it names.
const settleOther = new Map<string, WdEntity>();
for (const e of wdEntities()) {
  if (e.en) labelOfQ.set(e.q, e.en);
  if (e.c.P31) typesOfQ.set(e.q, ids(e, 'P31'));
  if (ids(e, 'P31').some((t) => t === 'Q582706' || t === 'Q1962175') || ids(e, 'P131').some((t) => t === 'Q7211966' || t === 'Q575187')
    || ids(e, 'P17').some((t) => t === 'Q801' || t === 'Q575187') || /\bisraeli\b/i.test(e.den ?? '')) israeliQ.add(e.q);
  const c = classify(e);
  if ((!c || c === 'skip' || c.cls !== 'place') && settle.has(e.q)) settleOther.set(e.q, e);
  if (!c || c === 'skip') continue;
  if (c.cls === 'place') compact.set(e.q, e);
  else for (const prop of PLACE_LINKS) for (const q of ids(e, prop)) referenced.add(q);
}

// An entity that the stored copy does not have (Sudan, Libya) has its label and its types in the harvested labels.
let labelFile: ReturnType<typeof wdLabels> | undefined;
const labelOf = (q: string): string | undefined => labelOfQ.get(q) ?? (labelFile ??= wdLabels()).get(q)?.en;
const typesOf = (q: string): string[] => typesOfQ.get(q) ?? (labelFile ??= wdLabels()).get(q)?.P31 ?? [];
/**
 * The countries and territories that Wikidata names for an entity today, in the order of Wikidata: a statement
 * with an end date is not one of them ("Israel, 1967 to 1982" on Nuweiba), and a state of the past is not one
 * ("Khedivate of Egypt" on Cairo). A value with no English label in the museum's copy is not used.
 */
function countriesOf(e: WdEntity | undefined): string[] {
  const out: string[] = [];
  if (!e) return out;
  for (const x of best(e, 'P17')) {
    const q = val<unknown>(x);
    if (typeof q !== 'string' || quals(x).P582 || out.includes(q)) continue;
    if (countryOfToday(typesOf(q)) && labelOf(q)) out.push(q);
  }
  return out;
}
/** Two or more countries of today, and Egypt is one: the museum says what the source says (decision D71). */
function severalCountries(e: WdEntity | undefined): { ids: string[]; labels: string[]; note: string } | undefined {
  const c = countriesOf(e);
  if (c.length < 2 || !c.includes('Q79')) return undefined;
  const labels = c.map((q) => labelOf(q)!);
  return { ids: c, labels, note: countriesNote('Wikidata', labels, c.some((q) => isTerritory(typesOf(q)))) };
}

const divisions = loadDivisions();
for (const d of divisions.districts) d.governorate = govOfDistrict(d.id);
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
  role?: 'gov' | 'district' | 'unit' | 'own' | 'same'; unit?: string; ar: string[]; en: string[];
  /** Other entries for the same place: a second row of GeoNames with the same name beside this one. */
  also?: G[];
  /** The entity is a district by its own name or type, and which kind of district its name says. */
  district?: boolean; dtype?: 'markaz' | 'qism';
  /** Which source gave the point, and the hand-written rule of the entity. */
  posFrom?: 'wd' | 'gn' | 'osm'; note?: EntityNote; sWd?: number; sGn?: number; sOsm?: number;
};
const SETTLED_EARLY = ['city', 'town', 'village', 'quarter', 'hamlet'];
/**
 * The point of a Wikidata entity. A pair of whole degrees ([30, 30]) is a placeholder, not a position. Of
 * several points (the source and the mouth of a river), one inside Egypt comes first.
 */
function wdPoint(e: WdEntity): [number, number] | undefined {
  const all = (e.c.P625 ?? []).map((x) => val<[number, number]>(x))
    .filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && !(Number.isInteger(p[0]) && Number.isInteger(p[1])));
  return all.find((p) => locate(p[0], p[1], divisions)) ?? all[0];
}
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
  const g: G = { key, q, e, st, gn, kinds: [], parents: [], ar: [], en: [], note: q ? entityNotes[q] : undefined };
  if (osmOnly) g.osm = { id: row!.sources.osm!, place: row!.osm_place, en: row!.en ?? undefined, ar: row!.ar ?? undefined };
  const types = e ? ids(e, 'P31') : st?.types ?? [];
  g.kinds = [...new Set(types.map((t) => PLACE_KIND.get(t)).filter((k): k is string => Boolean(k)))];
  g.parents = e ? ids(e, 'P131') : st?.parents ?? [];
  const wdGeo = e ? wdPoint(e) : undefined;
  const whole = (c?: [number, number] | null) => Boolean(c) && Number.isInteger(c![0]) && Number.isInteger(c![1]);
  const pos = g.note?.noPoint ? undefined : wdGeo ?? (st?.coord && !whole(st.coord) ? st.coord : undefined) ?? (gn ? [gn.lat, gn.lon] : osmOnly ? row!.coord ?? undefined : undefined);
  if (pos) {
    g.lat = pos[0]; g.lon = pos[1]; g.loc = locate(pos[0]!, pos[1]!, divisions);
    g.posFrom = wdGeo || (st?.coord && !whole(st.coord)) ? 'wd' : gn ? 'gn' : 'osm';
  }
  // The name in the title of the article comes before the label: a label is changed more easily, and wrongly.
  const drop = new Set(g.note?.dropNames ?? []);
  const label = e?.ar ?? st?.ar;
  const own = [e?.sl.ar, label, ...(e?.aar ?? []), g.osm?.ar].filter((x): x is string => Boolean(x)).map(arPlain).filter((x) => isArabic(x) && !drop.has(x));
  g.ar = [...new Set([...own, ...(gn ? gnArabic(gn, own) : [])])];
  const en = [e?.sl.en ? titleName(e.sl.en) : undefined, e?.en ?? st?.en, gn?.name, g.osm?.en].filter((x): x is string => Boolean(x) && isLatin(x!) && !drop.has(x!));
  g.en = [...new Set(en)];
  // A district by its own name ("مركز إسنا"), by the title of its article ("إسنا (مركز)"), or by its type.
  const said = label ? districtType(arPlain(label)) : 'other';
  const titled = /\(\s*مركز\s*\)\s*$/.test(e?.sl.ar ?? '') ? 'markaz' : /\(\s*قسم\s*\)\s*$/.test(e?.sl.ar ?? '') ? 'qism' : undefined;
  // The English label can say it too ("Qism Helwan" for the entity that is named "حلوان" in Arabic).
  const saidEn = /^Markaz\s/i.test(e?.en ?? '') ? 'markaz' : /^(?:Qism|Kism)\s/i.test(e?.en ?? '') ? 'qism' : undefined;
  g.dtype = said === 'markaz' || said === 'qism' ? said : titled ?? saidEn;
  g.district = Boolean(g.dtype) || (g.kinds.includes('district') && !g.kinds.some((k) => SETTLED_EARLY.includes(k))) || (!q && gn?.fc === 'A.ADM2');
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
    const rowAr = row.ar.map(arPlain).filter(isArabic);
    const keysAr = new Set(rowAr.flatMap((n) => [arKey(n), arLoose(n)]));
    const keyLat = latKey(row.name);
    const skeleton = latSkeleton(row.name);
    const sameName = (g: G, d: number) => g.ar.some((n) => keysAr.has(arKey(n)) || keysAr.has(arLoose(n))) || g.en.some((n) => latKey(n) === keyLat)
      || (d <= 1 && skeleton.length >= 3 && g.en.some((n) => latSkeleton(n) === skeleton));
    let twin: G | undefined;
    let again = false;
    for (let i = -1; i <= 1 && !twin && !again; i++) for (let j = -1; j <= 1 && !twin && !again; j++) {
      const near = cells.get(`${Math.round(row.lat * 10) + i}|${Math.round(row.lon * 10) + j}`) ?? [];
      twin = near.find((g) => !g.gn && !g.osm && Boolean(g.district) === isUnit && far(row.lat, row.lon, g.lat!, g.lon!) <= 3 && sameName(g, far(row.lat, row.lon, g.lat!, g.lon!)));
      // GeoNames has some places twice: a second row with the same name within 300 m of a row that an entry keeps.
      if (!twin) again = near.some((g) => g.gn && Boolean(g.district) === isUnit && far(row.lat, row.lon, g.lat!, g.lon!) <= 0.3 && sameName(g, 0));
    }
    if (again) { bump('GeoNames row for a place that another GeoNames row has, within 300 m: not used'); usedGn.add(row.id); continue; }
    if (twin) {
      const again = makeG(twin.key, twin.q, row.id);
      Object.assign(twin, again);
      bump('joined: a GeoNames row and an entry with the same name within 3 km');
    } else {
      const g = makeG(`gn:${row.id}`, undefined, row.id);
      entries.push(g);
      // The next rows are compared with this one too.
      if (g.lat !== undefined) { const c = `${Math.round(g.lat * 10)}|${Math.round(g.lon! * 10)}`; cells.set(c, [...(cells.get(c) ?? []), g]); }
      bump('GeoNames rows that are entries of their own');
    }
    usedGn.add(row.id);
  }
}
// A Wikidata entity and a GeoNames row that the gazetteer of the groundwork did not join, because their spellings
// differ ("Ezbet El Qunn" and "‘Izbat al Qinn"): one place when they lie within 1 km of each other and have the
// same Arabic name but for the article, or the same consonants in the Latin spelling.
{
  const far = (aLat: number, aLon: number, bLat: number, bLon: number) => Math.hypot(aLat - bLat, (aLon - bLon) * Math.cos((aLat * Math.PI) / 180)) * 111.2;
  const cells = new Map<string, G[]>();
  for (const g of entries) {
    if (!g.q || g.gn || g.osm || g.lat === undefined) continue;
    const c = `${Math.round(g.lat * 20)}|${Math.round(g.lon! * 20)}`;
    cells.set(c, [...(cells.get(c) ?? []), g]);
  }
  for (let at = entries.length - 1; at >= 0; at--) {
    const a = entries[at]!;
    if (a.q || !a.gn || a.osm || a.lat === undefined || !a.gn.fc.startsWith('P.')) continue;
    const ar = new Set(a.ar.flatMap((n) => [arCore(n), arLoose(n)]));
    const sk = new Set(a.en.map(latSkeleton).filter((k) => k.length >= 3));
    let twin: G | undefined;
    for (let i = -1; i <= 1 && !twin; i++) for (let j = -1; j <= 1 && !twin; j++) {
      twin = (cells.get(`${Math.round(a.lat * 20) + i}|${Math.round(a.lon! * 20) + j}`) ?? []).find((b) => !b.gn && !b.district && far(a.lat!, a.lon!, b.lat!, b.lon!) <= 1
        && (b.ar.some((n) => ar.has(arCore(n)) || ar.has(arLoose(n))) || b.en.some((n) => sk.has(latSkeleton(n)))));
    }
    if (!twin) continue;
    const key = twin.key;
    Object.assign(twin, makeG(key, twin.q, a.gn.id));
    byGn.set(a.gn.id, twin);
    entries.splice(at, 1);
    bump('joined: a Wikidata entity and a GeoNames row by a like name within 1 km');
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

// Districts: an entry that is a district by its own name or type (not by a second name: the city of Sohag has
// "مركز سوهاج" among its other names), with the name of the unit, in the same governorate.
const districtOfQ = new Map<string, string>();
const distByKey = new Map<string, Unit[]>();
for (const u of dists) distByKey.set(arKey(u.ar), [...(distByKey.get(arKey(u.ar)) ?? []), u]);
const govOfEntry = (g: G): string | undefined => g.loc?.governorate ?? g.parents.map((p) => govOfQ.get(p)).find(Boolean);
for (const g of entries) {
  if (g.role || !g.district) continue;
  const gov = govOfEntry(g);
  let hit: Unit | undefined;
  for (const n of g.ar) {
    const hs = (distByKey.get(arKey(n)) ?? []).filter((u) => !gov || u.gov === gov);
    if (hs.length === 1) { hit = hs[0]; break; }
  }
  if (!hit && gov) {
    // By the bare name and the kind of district: "إسنا" of the article "إسنا (مركز)" is "مركز إسنا".
    const cores = new Set(g.ar.map(arCore));
    const hs = dists.filter((u) => u.gov === gov && cores.has(districtBase(u.ar).core) && (g.dtype ? districtType(u.ar) === g.dtype : ['markaz', 'qism'].includes(districtType(u.ar))));
    if (hs.length === 1) hit = hs[0];
  }
  trace(g, `district loop: governorate ${gov}, kind of district ${g.dtype}, unit ${hit?.id}`);
  if (hit) { join_(hit, g, 'district'); if (g.q) districtOfQ.set(g.q, hit.id); }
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
for (const [uid, n] of Object.entries(placeNotes)) {
  const u = unitById.get(uid);
  if (!u) throw new Error(`schema/place-notes.json names the unit ${uid}, which the administrative list does not have.`);
  if (n.same?.startsWith('wikidata:')) {
    const g = byQ.get(n.same.slice(9));
    if (!g) throw new Error(`schema/place-notes.json: no entry for ${n.same}.`);
    join_(u, g, 'unit');
  }
  if (n.same?.startsWith('geonames:')) {
    const g = entries.find((x) => x.gn?.id === n.same!.slice(9));
    if (!g) throw new Error(`schema/place-notes.json: no entry for ${n.same}.`);
    if (g.role) throw new Error(`schema/place-notes.json: the entry for ${n.same} has a unit already.`);
    join_(u, g, 'unit');
  }
}
/** True when a hand-written rule says that this entry is the unit. */
const sameByHand = (uid: string, g: G): boolean => {
  const same = placeNotes[uid]?.same;
  return Boolean(same) && (same === `wikidata:${g.q}` || same === `geonames:${g.gn?.id}`);
};

// Shiyakhas (villages, cities, quarters): the same name in the same district, or within 4 km.
// A unit is found by each name that its list name holds, with and without the article of each word.
const unitsByKey = new Map<string, Unit[]>();
const addUnitKey = (k: string, u: Unit) => {
  if (k.length < 2) return;
  const l = unitsByKey.get(k);
  if (!l) unitsByKey.set(k, [u]); else if (!l.includes(u)) l.push(u);
};
const unitsBySkeleton = new Map<string, Unit[]>();
const addUnitSkeleton = (name: string, u: Unit) => {
  const sk = latSkeleton(name);
  if (sk.length < 3) return;
  const k = `${u.parent}|${sk}`;
  const l = unitsBySkeleton.get(k);
  if (!l) unitsBySkeleton.set(k, [u]); else if (!l.includes(u)) l.push(u);
};
for (const u of units) {
  for (const part of unitNameParts(u.ar)) { addUnitKey(arCore(part), u); addUnitKey(arLoose(part), u); }
  addUnitSkeleton(u.en, u);
}
// How far the point of an entry can be from the point of its unit: 5 km in the valley, more in a district of the
// desert, where one unit covers a wide land (a quarter of the diagonal of the district, at most 150 km).
const districtBox = new Map(divisions.districts.map((d) => [d.id, d.box]));
const diagonalKm = (district: string | undefined): number => {
  const b = district ? districtBox.get(district) : undefined;
  return b ? km(b.south, b.west, b.north, b.east) : 0;
};
const reachKm = (u: Unit): number => {
  const diag = diagonalKm(u.parent);
  return diag ? Math.max(5, Math.min(150, diag / 4)) : 5;
};
/** How far an entry is from a unit: from the point of the list, or from the point of an entry that the unit has already. */
const kmToUnit = (g: G, u: Unit): number => Math.min(km(g.lat!, g.lon!, u.lat, u.lon),
  ...(merged.get(u.id) ?? []).filter((o) => o.lat !== undefined).map((o) => km(g.lat!, g.lon!, o.lat!, o.lon!)));
function unitFor(g: G): Unit | undefined {
  const here = new Set<string>([g.loc?.district, ...g.parents.map(districtOfParent)].filter((x): x is string => Boolean(x)));
  // A city is not the unit that is named for its police district ("قسم المنصورة" is a quarter of Mansoura).
  const isCity = ['city', 'town'].includes(settledKind(g) ?? '');
  const ok = (u: Unit) => !(isCity && ['markaz', 'qism'].includes(districtType(u.ar)));
  const cands = [...new Set(g.ar.flatMap((n) => [...(unitsByKey.get(arCore(n)) ?? []), ...(unitsByKey.get(arLoose(n)) ?? [])]))].filter(ok);
  let pick = cands.find((u) => here.has(u.parent!));
  if (!pick && g.lat !== undefined && cands.length) {
    const near = cands.map((u) => ({ u, d: kmToUnit(g, u) })).sort((a, b) => a.d - b.d)[0]!;
    if (near.d <= 4) pick = near.u;
  }
  if (!pick && g.lat === undefined && !here.size && cands.length) {
    const gov = govOfEntry(g);
    const inGov = cands.filter((u) => gov && u.gov === gov);
    if (inGov.length === 1) pick = inGov[0];
  }
  if (!pick && g.loc && g.lat !== undefined) {
    // The same consonants in the Latin spelling, in the same district: within 3 km for an entry with no Arabic
    // name ("Kafr Gharīn" of GeoNames is "Kafr Gharein" of the list), within 1 km for an entry with one.
    const limit = g.ar.length ? 1 : 3;
    const same = [...new Set(g.en.flatMap((n) => unitsBySkeleton.get(`${g.loc!.district}|${latSkeleton(n)}`) ?? []))].filter(ok)
      .map((u) => ({ u, d: kmToUnit(g, u) })).filter((x) => x.d <= limit).sort((a, b) => a.d - b.d);
    pick = same[0]?.u;
    if (pick) {
      bump('joined: an entry and a unit by the consonants of the Latin spelling');
      // Every such join can be read: `--why` with EGYPT_JOINS=<file> writes them all, one a line.
      if (JOINS) JOINS.push(`${g.key}\t${g.en[0] ?? g.gn?.name ?? ''}\t${g.ar[0] ?? ''}\t${pick.id}\t${pick.en}\t${pick.ar}\t${g.lat !== undefined ? kmToUnit(g, pick).toFixed(2) : ''}`);
    }
  }
  trace(g, `unit loop: district of the point ${g.loc?.district} (snapped ${g.loc?.snapped}), here ${[...here].join(',')}, candidates ${cands.map((u) => u.id).join(',')}, pick ${pick?.id}`);
  return pick;
}
/** An ancient city or an archaeological site in Wikidata: not the same record as the town of today beside it. */
const isOldEntry = (g: G) => g.kinds.some((k) => ['ancient-city', 'ancient-place', 'former-settlement'].includes(k))
  || Boolean(g.e && ids(g.e, 'P31').some((t) => t === 'Q839954' || t === 'Q15661340'));
const settledish = (g: G) => Boolean(settledKind(g)) || Boolean(g.gn?.fc.startsWith('P.')) || Boolean(g.osm);
// First the entries of Wikidata. Their main names then tell more spellings of each unit ("بلمشط" of Wikidata and
// GeoNames is "بالمشط" of the list), and the other entries are matched with those too.
for (const g of entries) {
  if (g.role || !g.q || !settledish(g)) continue;
  const pick = unitFor(g);
  if (pick) join_(pick, g, 'unit');
}
for (const [uid, gs] of merged) {
  const u = unitById.get(uid)!;
  if (u.level !== 3) continue;
  for (const g of gs) {
    if (g.ar[0]) { addUnitKey(arCore(g.ar[0]), u); addUnitKey(arLoose(g.ar[0]), u); }
    for (const n of g.en) addUnitSkeleton(n, u);
  }
}
for (const g of entries) {
  if (g.role || g.q || !settledish(g)) continue;
  const pick = unitFor(g);
  if (pick) join_(pick, g, 'unit');
}
// An entry far from the point of its unit is another place with the same name: it stays a place of its own.
for (const [uid, gs] of merged) {
  const u = unitById.get(uid)!;
  if (u.level !== 3) continue;
  const limit = reachKm(u);
  const close = gs.filter((g) => g.lat === undefined || km(g.lat, g.lon!, u.lat, u.lon) <= limit || sameByHand(uid, g)
    // A city or a town with the name of the unit, in the district of the unit, is the unit.
    || (g.loc?.district === u.parent && ['city', 'town'].includes(settledKind(g) ?? '')));
  // With no entry close to the point of the unit, the list and the gazetteer do not agree: an entry within 15 km stays.
  const anchor = close.length ? close : gs.filter((g) => km(g.lat!, g.lon!, u.lat, u.lon) <= Math.max(15, limit)).slice(0, 1);
  // The entries beside one that stays are the same place: the point of the list can be some kilometres off.
  const keep = gs.filter((g) => anchor.includes(g) || (g.lat !== undefined && anchor.some((a) => a.lat !== undefined && km(g.lat!, g.lon!, a.lat!, a.lon!) <= 1)));
  if (keep.length === gs.length) continue;
  for (const g of gs) if (!keep.includes(g)) { trace(g, `far from the unit ${uid}: a place of its own`); g.role = undefined; g.unit = undefined; bump('entry with the name of a unit but far from it: a place of its own'); }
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
// The entries that are left, compared with their neighbours. The point of the list can be some kilometres from
// the place, so an entry can miss its unit when the names are not spelled the same; and GeoNames has some
// places in two rows. Two entries are one place when they have the same Arabic name but for the article, or
// the same consonants in a Latin spelling: within 1 km of an entry of a unit, within 500 m of each other.
{
  const cellOf = (g: G) => `${Math.round(g.lat! * 50)}|${Math.round(g.lon! * 50)}`;
  const around = <T,>(g: G, grid: Map<string, T[]>): T[] => {
    const out: T[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(grid.get(`${Math.round(g.lat! * 50) + i}|${Math.round(g.lon! * 50) + j}`) ?? []));
    return out;
  };
  // An entry with an Arabic name only is compared by the spelling that the romaniser gives it, too.
  const keysOf = (g: G) => new Set([...g.ar.flatMap((n) => [arCore(n), arLoose(n)]),
    ...[...g.en, g.gn?.name ?? '', (!g.en.length && !g.gn && g.ar.length ? romaniser.romanise(g.ar[0]!) : null) ?? ''].map(latSkeleton)].filter((k) => k.length >= 3));
  /** Two Arabic names that differ in one letter ("أبو النجا" and "أبو النجاة"). */
  const oneLetter = (x: string, y: string): boolean => {
    if (Math.abs(x.length - y.length) > 1 || Math.min(x.length, y.length) < 5 || !/[\u0600-\u06ff]/.test(x) || !/[\u0600-\u06ff]/.test(y)) return false;
    let i = 0;
    while (i < x.length && i < y.length && x[i] === y[i]) i++;
    return x.slice(i + 1) === y.slice(i + 1) || x.slice(i + 1) === y.slice(i) || x.slice(i) === y.slice(i + 1);
  };
  const shares = (a: Set<string>, b: Set<string>, veryNear = false) => {
    for (const k of a) if (b.has(k)) return true;
    if (veryNear) for (const k of a) for (const l of b) if (oneLetter(k, l)) return true;
    return false;
  };
  const inUnits = new Map<string, { g: G; u: Unit }[]>();
  for (const [uid, gs] of merged) {
    const u = unitById.get(uid)!;
    if (u.level !== 3) continue;
    for (const g of gs) if (g.lat !== undefined) inUnits.set(cellOf(g), [...(inUnits.get(cellOf(g)) ?? []), { g, u }]);
  }
  const free = new Map<string, G[]>();
  for (const g of entries) {
    if (g.role || g.osm || g.lat === undefined || !settledish(g) || isOldEntry(g)) continue;
    const mine = keysOf(g);
    const unit = around(g, inUnits).find((o) => km(g.lat!, g.lon!, o.g.lat!, o.g.lon!) <= 1 && o.u.parent === (g.loc?.district ?? o.u.parent)
      && shares(mine, keysOf(o.g), km(g.lat!, g.lon!, o.g.lat!, o.g.lon!) <= 0.3));
    if (unit) { join_(unit.u, g, 'unit'); bump('joined: an entry and a unit by a like name within 1 km of an entry of the unit'); continue; }
    // Two entities of Wikidata stay two records: each has its own articles.
    const twin = around(g, free).find((o) => !(o.q && g.q) && km(g.lat!, g.lon!, o.lat!, o.lon!) <= 0.5 && shares(mine, keysOf(o)));
    if (twin) {
      // The entry with a Wikidata entity, or with an Arabic name, is the record; the other gives its names and its source.
      const [first, second] = (g.q && !twin.q) || (!twin.q && g.ar.length && !twin.ar.length) ? [g, twin] : [twin, g];
      first.also = [...(first.also ?? []), second, ...(second.also ?? [])];
      second.also = undefined;
      second.role = 'same';
      if (first === g) { const c = free.get(cellOf(twin))!; c.splice(c.indexOf(twin), 1); free.set(cellOf(g), [...(free.get(cellOf(g)) ?? []), g]); }
      bump('joined: two entries with a like name within 500 m of each other');
      continue;
    }
    free.set(cellOf(g), [...(free.get(cellOf(g)) ?? []), g]);
  }
}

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
  /** The district was found from the point with the district polygons (not read from a source). */
  byPosition?: boolean; posUnit?: string;
};
const drafts: Draft[] = [];

const SRC = {
  oad: (u: Unit): Src => ({ id: 'source/open-admin-data', loc: u.id, url: u.url, at: AT }),
  wd: (q: string): Src => ({ id: 'source/wikidata', loc: q, url: `https://www.wikidata.org/wiki/${q}`, at: AT }),
  gn: (r: Gn): Src => ({ id: 'source/geonames', loc: r.id, url: `https://www.geonames.org/${r.id}`, at: AT }),
  osm: (id: string): Src => ({ id: 'source/openstreetmap', loc: id, url: `https://www.openstreetmap.org/${id}`, at: AT }),
  pl: (id: string): Src => ({ id: 'source/pleiades', loc: id, url: `https://pleiades.stoa.org/places/${id}`, at: AT }),
  gb: (district: string): Src => ({ id: 'source/geoboundaries', loc: `EGY ADM2, ${district}`, url: 'https://www.geoboundaries.org/', at: AT }),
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
    // Not names: a reading with a gap or a doubt ("Diospoli Q[ - ? - ]tibe"), a subject ("آثار الأقصر": the
    // antiquities of Luxor), a name with a number between words ("8 عزبة 7").
    if (/[\[\]?*{}<>|]/.test(text) || /^(?:آثار|اثار|تاريخ|خريطة|محافظة\s+\S+\s+\S+\s)/.test(text) || /^\d+\s.*\s\d+$/.test(text)) return;
    if (findBlocked(text).length) return;
    if (/[\u0370-\u03e1\u1f00-\u1fff]/.test(text) && lang !== 'grc' && lang !== 'el') lang = 'grc';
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
const goodAlt = (a: string) => /^[\p{Lu}‘’ʻ0-9]/u.test(a) && a.length <= 60 && !/[a-z][A-Z]/.test(a);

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
    const drop = new Set(g.note?.dropNames ?? []);
    const keep = (t: string | undefined) => (t && !drop.has(t) ? t : undefined);
    if (g.q && (g.e || g.st)) {
      const s = src.push(SRC.wd(g.q)) - 1;
      g.sWd = s;
      if (!ext.wikidata) {
        ext.wikidata = g.q;
        if (g.e) { wdExtras(g.e, ext, x); facts.push(...wdFacts(g.e, s)); }
      }
      // The names of the articles first, then the labels and the other names.
      names.add(keep(g.e?.sl.ar ? arPlain(g.e.sl.ar) : undefined), 'ar', s);
      names.add(keep(g.e?.ar ?? g.st?.ar ? arPlain((g.e?.ar ?? g.st?.ar)!) : undefined), 'ar', s);
      names.add(keep(g.e?.sl.en ? titleName(g.e.sl.en) : undefined), 'en', s);
      names.add(keep(g.e?.en ?? g.st?.en), 'en', s);
      for (const a of g.e?.aen ?? []) names.add(keep(a), 'en', s);
      for (const a of g.e?.aar ?? []) names.add(keep(arPlain(a)), 'ar', s);
    }
    if (g.gn) {
      const s = src.push(SRC.gn(g.gn)) - 1;
      g.sGn = s;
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
      g.sOsm = s;
      ext.osm = g.osm.id;
      names.add(g.osm.ar ? arPlain(g.osm.ar) : undefined, 'ar', s);
      names.add(g.osm.en, 'en', s);
    }
  }
  void label;
}

/** The name of an entity in English: the title of its English article, without the words that tell two articles apart. */
const wdTitle = (e: WdEntity | undefined): string | undefined => (e?.sl.en ? titleName(e.sl.en) : undefined);
/** A label as a reader expects it: no mark of doubt, a capital first, no word in capitals only. */
function tidyLabel(label: string): string {
  let t = label.replace(/^[*´`'‘’\s]+/, '').replace(/\?.*$/, '').replace(/\s+/g, ' ').trim();
  if (/\b[A-Z]{4,}\b/.test(t)) t = t.replace(/\b([A-Z])([A-Z]{3,})\b/g, (_m, a: string, b: string) => a + b.toLowerCase());
  return t.charAt(0).toUpperCase() + t.slice(1);
}
/** The index of the source that gave the point of an entry. */
const pointSource = (g: G | undefined): number | undefined => (g?.posFrom === 'wd' ? g.sWd : g?.posFrom === 'gn' ? g.sGn : g?.posFrom === 'osm' ? g.sOsm : undefined);
/** The Arabic name of the unit comes first: a name of another source that is not a spelling of it goes after it. */
function unitNameFirst(names: Names, u: Unit, exact: boolean): void {
  const keys = exact ? new Set([arKey(u.ar)]) : new Set(unitNameParts(u.ar).flatMap((part) => [arCore(part), arLoose(part)]));
  const isOwn = (n: Name) => n.lang === 'ar' && (exact ? keys.has(arKey(n.t)) : keys.has(arCore(n.t)) || keys.has(arLoose(n.t)));
  const firstAr = names.list.findIndex((n) => n.lang === 'ar');
  if (firstAr < 0 || isOwn(names.list[firstAr]!)) return;
  const i = names.list.findIndex(isOwn);
  if (i < 0) return;
  const [own] = names.list.splice(i, 1);
  const was = names.list[firstAr]!;
  if (!was.type) was.type = 'variant';
  // The first name of a language is its main name: it bears no "variant".
  if (own!.type === 'variant') delete own!.type;
  names.list.splice(firstAr, 0, own!);
  bump('Arabic name of the unit put before a name of another source');
}
/** A description of Wikidata that names another governorate than the one of the unit is not used. */
function fits(desc: string | undefined, gov: string): string | undefined {
  if (!desc) return desc;
  const m = /([A-Za-z][A-Za-z' -]*?)\s+Governorate/i.exec(desc);
  if (!m) return desc;
  const named = latSkeleton(m[1]!.replace(/^.*\b(?:in|of)\s+/i, ''));
  const own = latSkeleton(govLabel.get(gov) ?? '');
  if (named && own && named !== own) { bump('description of Wikidata names another governorate: not used'); return undefined; }
  return desc;
}
const OLD_TYPES = ['Q839954', 'Q15661340'];
const isOldPlace = (g: G) => g.kinds.includes('ancient-city') || g.kinds.includes('former-settlement') || Boolean(g.e && ids(g.e, 'P31').some((t) => OLD_TYPES.includes(t)));

const govLabel = new Map<string, string>();
const distLabel = new Map<string, string>();
// The kind of district, as the key of the sentence that the page prints (site/strings/en.json, rec.dtype.*).
const DTYPE: Record<string, string | undefined> = { markaz: 'markaz', qism: 'qism', 'new-city': 'new-city', outside: 'outside', other: undefined };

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
  // The list names a governorate by its bare name ("قنا"), and Luxor as "مدينة الأقصر" (the city of Luxor), from
  // before 2009. The page says "محافظة" with the name where a source gives that form.
  if (!/^مدين[ةه]\s/.test(u.ar)) names.add(u.ar, 'ar', 0, names.list.some((n) => n.lang === 'ar') ? 'official' : undefined);
  names.add(`${u.en} Governorate`, 'en', 0, 'official');
  {
    const i = names.list.findIndex((n) => n.lang === 'ar' && /^محافظ[ةه]\s/.test(n.t));
    const firstAr = names.list.findIndex((n) => n.lang === 'ar');
    if (i > firstAr && firstAr >= 0) { const [n] = names.list.splice(i, 1); if (!names.list[firstAr]!.type) names.list[firstAr]!.type = 'variant'; delete n!.type; names.list.splice(firstAr, 0, n!); }
  }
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
  // A qism of a city is a small land of quarters. A qism of the desert (Siwa, Saint Catherine) is a wide land of
  // settlements: its units are not quarters.
  const wide = diagonalKm(u.parent) > 30;
  const byName = /^بحير[ةه]\s/.test(u.ar) ? 'lake' : /^خارج\s?الزمام/.test(u.ar) ? 'region' : undefined;
  const kind = byHand?.kind ?? byName ?? fromWd ?? (saysCity ? 'city' : ptype === 'markaz' ? 'village' : (ptype === 'qism' || ptype === 'new-city') && !wide ? 'quarter' : 'settlement');
  // The label. The name of the list is the name of the unit of today. The title of the English article replaces
  // it when it is a spelling of the same name ("Sohag" for "Suhag"), or when the place is well known under
  // another name in English ("Rosetta" for "Rashid"). An ancient name does not replace it: the village of Sakha
  // is not "Xois".
  const listName = tidyLabel(saysCity ? u.en.replace(/^Mad[iy]n[ae][th]?\s+(?=\S{3})/i, '') : u.en);
  const dropped = new Set(gs.flatMap((g) => g.note?.dropNames ?? []));
  const title = [wdTitle(main?.e)].find((t) => t && !dropped.has(t));
  const sameName = title !== undefined && latSkeleton(title) === latSkeleton(listName);
  const oldByWords = /^(?:ancient|archaeological)\b/i.test(main?.e?.den ?? '');
  let label = title && (sameName || (main!.e!.nsl >= 15 && !gs.some(isOldPlace) && !oldByWords)) ? title : listName;
  if (title && label !== title) bump('unit: the name of the list is the label, not the title of the article');
  // The content-safety rule matches the English spelling of the list: the spelling that another source of the
  // unit gives is the label then. The rule itself is not changed, and it still reads every name of the record.
  if (blocked(label)) {
    const other = gs.flatMap((g) => [wdTitle(g.e), g.e?.en, g.st?.en, g.gn?.name]).find((t) => t && isLatin(t) && !dropped.has(t) && !blocked(t));
    if (other) { label = tidyLabel(other); bump('unit: the spelling of the list meets the content-safety rule, the spelling of another source is the label'); }
  }
  if (blocked(label, u.ar, main?.e?.den)) { leave('left out: the hard block', `${u.id} ${u.ar}`); continue; }
  const src: Src[] = [SRC.oad(u)];
  const names = new Names(label);
  const ext: Record<string, string> = { oad: u.id };
  const x: Record<string, unknown> = { gov: u.gov, dist: u.parent, level: 3 };
  const facts: Fact[] = [];
  fromEntries(gs, label, src, names, ext, x, facts);
  const flags: string[] = [];
  addListArabic(u, names, x, flags);
  unitNameFirst(names, u, false);
  names.add(u.en, 'en', 0, 'official');
  const point = gs.find((g) => g.lat !== undefined && sameByHand(u.id, g))
    ?? gs.find((g) => g.lat !== undefined && g.loc && !g.loc.snapped && (g.loc.district === u.parent || km(g.lat!, g.lon!, u.lat, u.lon) <= 4));
  // Which source gave the point: the page names it beside the position.
  const gs_ = pointSource(point);
  if (point && gs_ !== undefined && gs_ > 0) x.gs = gs_;
  if (gs.length > 1) bump('shiyakha with more than one gazetteer entry');
  // The hand-written rules: the identifiers of the same place in other sources, and the note with its source.
  if (byHand?.same?.startsWith('pleiades:')) ext.pleiades = byHand.same.slice(9);
  if (byHand?.wikidata && !ext.wikidata) ext.wikidata = byHand.wikidata;
  if (byHand?.note && byHand.noteSource) {
    let at = src.findIndex((x) => x.id === byHand.noteSource!.id && x.loc === byHand.noteSource!.loc);
    if (at < 0) at = src.push(byHand.noteSource) - 1;
    // The page lists a source once: what the rule says about its own reading of the source goes to that entry.
    else if (byHand.noteSource.note) src[at] = { ...src[at]!, note: byHand.noteSource.note };
    facts.push({ k: 'note', v: byHand.note, s: at });
    bump('place with a hand-written note (schema/place-notes.json)');
  }
  // Wikidata names two or more countries for the entity: the page says so, and a description that names one
  // country only is not used.
  const several = byHand?.note ? undefined : severalCountries(main?.e);
  if (several && main?.sWd !== undefined) { facts.push({ k: 'note', v: several.note, s: main.sWd }); bump('place for which Wikidata names two or more countries: a note says which'); }
  const uDesc = descOf(main?.e);
  drafts.push({
    cls: 'place', shard: 'admin', keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind, names: names.list,
    desc: byHand?.desc ?? (byHand?.note || main?.note?.noDesc || (oldByWords && !sameName) || (several && uDesc && saysOneCountryOnly(uDesc, several.labels)) ? undefined : fits(uDesc, u.gov)), lat: point?.lat ?? u.lat, lon: point?.lon ?? u.lon, geop: 'approx', gov: u.gov, dist: u.parent, unitId: u.id,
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

const SINAI = new Set(['EG34', 'EG35']);
const WIDE_KINDS = ['nome', 'river', 'region', 'desert'];
const what = (g: G): string => `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | ${g.kinds.join(',')} ${g.gn?.fc ?? ''} ${g.osm?.place ?? ''}`;
for (const g of entries) {
  if (g.role) continue;
  if (g.note?.skip) { leave('left out: a hand-written rule (schema/place-notes.json)', what(g)); continue; }
  const settled = settledKind(g);
  let kind: string | undefined = settled && settled !== 'settlement' ? settled : undefined;
  // An ancient city or an archaeological site that Wikidata also types as a city or a settlement: with no
  // population figure and no populated place of GeoNames, it is the old place (Pelusium, Taposiris Magna).
  const lives = Boolean(g.e?.c.P1082?.length) || Boolean(g.st?.population) || Boolean(g.gn && g.gn.fc.startsWith('P.') && !['P.PPLQ', 'P.PPLH', 'P.PPLW'].includes(g.gn.fc));
  if (settled && isOldPlace(g) && (!lives || /^(?:ancient|archaeological)\b/i.test(g.e?.den ?? ''))) kind = g.kinds.includes('ancient-city') ? 'ancient-city' : g.kinds.includes('former-settlement') ? 'former-settlement' : 'ancient-place';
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
  // Wikidata types it as a settlement only, and describes it as an ancient city ("Hermopolis Parva").
  if ((!kind || kind === 'settlement') && /^ancient (?:city|town|settlement|capital)\b/i.test(g.e?.den ?? '')) kind = 'ancient-city';
  // A "former place" that is an archaeological site (a mine of the pharaohs) is an ancient place, not a former settlement.
  if (kind === 'former-settlement' && g.e && ids(g.e, 'P31').includes('Q839954')) kind = 'ancient-place';
  // OpenStreetMap alone calls it a city or a town, and its name calls it an ezba: a hamlet.
  if (g.osm && (kind === 'city' || kind === 'town') && g.ar.some(namesAHamlet)) kind = 'hamlet';
  // Every item of the settlement list is a settlement for Wikidata, also when its exact type is not in the map.
  if (!kind && g.st) kind = g.ar.some(namesAHamlet) ? 'hamlet' : 'settlement';
  if (!kind) { leave(g.gn?.fc.startsWith('A.') || hasKind(g, 'district') || hasKind(g, 'governorate') ? 'left out: an administrative entry that the official list does not have' : g.osm ? 'left out: an OpenStreetMap node that is not a settlement (a locality)' : 'left out: no kind', what(g)); continue; }
  if (g.q && !g.e && registry.lookup([`wikidata:${g.q}`])) { leave('left out: another tool keeps this Wikidata entity', what(g)); continue; }
  const natural = NATURAL_OR_OLD.has(kind) && !g.gn && !g.osm;
  if (natural && !(g.e && substance(g.e))) { leave('left out: a natural feature or an old place with a name and a point only (decision D4)', what(g)); continue; }

  // A place that its source puts in Sudan is a place abroad, also when its point falls inside a district: the
  // polygons follow the 22nd parallel, and the land north of it at Wadi Halfa is administered by Sudan.
  const inSudan = Boolean(g.e && ids(g.e, 'P131').includes('Q1049'));
  // Two or more countries of today in Wikidata, and Egypt is one. A point of such an entity outside every
  // district polygon can be in the other country: it is not moved to the nearest district.
  const several = severalCountries(g.e ?? (g.q ? settleOther.get(g.q) : undefined));
  const loc = inSudan || (several && g.loc?.snapped) ? null : g.loc;
  // A point beyond a land border of Egypt (or outside the polygons, for an entity of several countries): the
  // museum computes no governorate, no district and no reach for it. Only a statement of the source that names
  // a unit of the list places it (decision D71).
  const beyond = g.lat !== undefined && !loc && (Boolean(several) || beyondLandBorder(g.lat, g.lon!, divisions));
  // Position: the point, or the district or governorate that Wikidata names as its unit.
  let gov = loc?.governorate;
  let dist = loc?.district;
  let doubtfulPoint = false;
  let byPosition = Boolean(loc);
  // The point says one governorate and the statement of Wikidata says another. A point of Wikidata can be rough
  // (a minute of arc is 1.8 km). Where a district of the stated governorate is near the point, the statement
  // stands: the place lies in that governorate, and the museum names no district for it.
  const stated = g.e ? g.parents.map((p) => govOfQ.get(p) ?? (districtOfParent(p) ? govOfDistrict(districtOfParent(p)!) : undefined)).find(Boolean) : undefined;
  if (loc && gov && stated && stated !== gov && g.lat !== undefined) {
    const near = dists.filter((u) => u.gov === stated).map((u) => km(g.lat!, g.lon!, u.lat, u.lon)).sort((a, b) => a - b)[0];
    if (near !== undefined && near <= 10) {
      leave('the point and the statement of Wikidata name two governorates: the statement stands', `${what(g)} | point ${gov}, stated ${stated}, ${near.toFixed(1)} km`);
      gov = stated; dist = g.parents.map(districtOfParent).find((d) => d && govOfDistrict(d) === stated); byPosition = false;
    } else {
      // Far from the stated governorate: the point or the statement is wrong. The point stays, with a flag.
      leave('the point and the statement of Wikidata name two governorates: the point stands', `${what(g)} | point ${gov}, stated ${stated}, ${near?.toFixed(1)} km`);
      doubtfulPoint = true;
    }
  }
  if (!loc && !inSudan && beyond) {
    // Only the unit that the statement names itself: a district or a governorate of the list.
    dist = g.parents.map((p) => districtOfQ.get(p)).find(Boolean);
    gov = dist ? govOfDistrict(dist) : g.parents.map((p) => govOfQ.get(p)).find(Boolean);
    trace(g, `own place: the point is beyond a land border or outside the polygons (several countries: ${Boolean(several)}); stated district ${dist}, stated governorate ${gov}`);
  } else if (!loc && !inSudan) {
    dist = g.parents.map(districtOfParent).find(Boolean);
    // The unit that Wikidata names: a governorate, or a city, a town or a village (the place lies where that
    // settlement lies). A region ("Upper Egypt") is no unit: its point says nothing about the place.
    const settledParent = (p: string) => { const o = byQ.get(p); return o && settledKind(o) ? o.loc?.governorate : undefined; };
    gov = dist ? govOfDistrict(dist) : g.parents.map((p) => govOfQ.get(p) ?? settledParent(p)).find(Boolean);
  }
  // Neutral cases. A settlement of the years of Israeli rule in Sinai is a former settlement. A place that is
  // known from the Bible is a place named in scripture: its point is a proposal, not a fact of the ground.
  let ownDesc: string | undefined;
  const flags: string[] = [];
  const den = g.e?.den ?? '';
  const israeli = Boolean(g.q) && gov !== undefined && SINAI.has(gov) && (israeliQ.has(g.q!) || /\((?:moshav|kibbutz)\)$/i.test(g.e?.en ?? g.st?.en ?? ''));
  if (israeli && (!kind || SETTLED.includes(kind) || kind === 'settlement' || kind === 'former-settlement')) { kind = 'former-settlement'; ownDesc = 'Former Israeli settlement in Sinai.'; bump('former Israeli settlement in Sinai'); }
  const scripture = Boolean(g.e) && (ids(g.e!, 'P31').includes('Q12404340') || (kind === 'settlement' && /\b(?:biblical|bible|israelites|old testament|exodus)\b/i.test(den)));
  if (scripture) { kind = 'scripture-place'; ownDesc = 'A place named in the Bible. The point is the position that Wikidata gives for it.'; flags.push('rough-position'); bump('place named in scripture'); }
  if (g.note?.kind) kind = g.note.kind;
  if (g.note?.desc) ownDesc = g.note.desc;
  // A city that gives its name to its governorate, or to more than one qism, lies in the governorate.
  let parentUnit = dist ?? gov;
  if ((kind === 'city' || kind === 'town') && gov && g.ar.length) {
    const core = arCore(g.ar[0]!);
    const named = dists.filter((u) => u.gov === gov && districtType(u.ar) !== 'markaz' && districtBase(u.ar).core === core);
    if (arCore(unitById.get(gov)!.ar) === core || named.length > 1) { dist = undefined; parentUnit = gov; } else if (named.length === 1) { dist = named[0]!.id; parentUnit = dist; }
  }
  // A point outside every district: an island or a reef of Egypt (the source names the country), or a place abroad.
  const wdEgypt = Boolean(g.e && ids(g.e, 'P17').includes('Q79')) && !inSudan;
  const inEgypt = wdEgypt || ((Boolean(g.st) || Boolean(g.gn) || Boolean(g.osm)) && !inSudan);
  if (g.lat !== undefined && !loc && inEgypt && !gov && !beyond) {
    const nearest = dists.map((u) => ({ u, d: km(g.lat!, g.lon!, u.lat, u.lon) })).sort((a, b) => a.d - b.d)[0]!;
    // An island of the Red Sea can be far from the centre of its wide district.
    if (nearest.d <= (wdEgypt ? 400 : 150)) { gov = nearest.u.gov; parentUnit = gov; trace(g, `own place: outside every district; the governorate of the nearest district centre, ${nearest.u.id}, ${nearest.d.toFixed(0)} km`); }
    else if (wdEgypt && !(g.e && ids(g.e, 'P17').length > 1)) { leave('left out: its source names Egypt, but its point is far from Egypt', what(g)); continue; }
  }
  const abroad = g.lat !== undefined && !loc && !gov;
  if (abroad && !(g.e?.en && (g.e.sl.en || g.e.sl.ar))) { leave('left out: outside Egypt, with no article', what(g)); continue; }
  if (abroad) {
    // A place abroad is a record only when Egypt's story needs it: an entity of another class names it as its
    // place, or it is a well-known place inside the frame of the museum's map.
    const linked = Boolean(g.q && referenced.has(g.q));
    const nearby = g.lat! >= 20.3 && g.lat! <= 33.2 && g.lon! >= 22.65 && g.lon! <= 38.85 && (g.e?.nsl ?? 0) >= 10;
    if (!linked && !nearby) { leave('left out: outside Egypt, and no entity of another class names it as its place', what(g)); continue; }
  }
  // A nome with no point stays: it is a land of ancient Egypt, and the record says which.
  if (!abroad && !gov && !g.note?.inEgypt && kind !== 'nome') { leave('left out: no point and no unit that the administrative list has', what(g)); continue; }
  // A land or a water that is wider than a district (a nome, a river, a region, a desert) is not placed in the
  // district of its point: the governorate of the point is named, no more.
  let wideByPosition: string | undefined;
  if (kind && WIDE_KINDS.includes(kind) && gov && parentUnit !== gov) { if (byPosition && dist && parentUnit === dist) wideByPosition = dist; parentUnit = gov; dist = undefined; }

  // The English name: the title of the article, a source's own name, or the museum's spelling from GeoNames words.
  // A name that a hand-written rule drops is not the label either; a hand-written label names its source.
  const dropped = new Set(g.note?.dropNames ?? []);
  const named = g.note?.label ?? [wdTitle(g.e), g.e?.en && !/^Q\d+$/.test(g.e.en) ? g.e.en : undefined, g.st?.en, g.gn?.name, g.osm?.en].find((t) => t && !dropped.has(t));
  let label = named ? tidyLabel(named) : undefined;
  if (label && /[\u0600-\u06ff]/.test(label)) label = undefined;
  // A watercourse of two countries whose English name is the Hebrew one ("Nahal …"), and that has an Arabic
  // name: the label is the museum's spelling of the Arabic name. The romaniser does not guess: where it cannot
  // spell the name, the label of the source stays.
  if (label && several && !g.note?.label && ['wadi', 'river', 'valley'].includes(kind) && /^Na[hẖḥ]al\s/i.test(label) && g.ar.length) {
    const made = romaniser.romanise(g.ar[0]!);
    if (made) { label = made; flags.push('romanised'); bump('watercourse of two countries: the label is the museum\'s spelling of the Arabic name'); }
    else bump('watercourse of two countries with a Hebrew name in English: the romaniser cannot spell the Arabic name');
  }
  if (!label) {
    const made = g.ar.length ? romaniser.romanise(g.ar[0]!) : null;
    if (!made) { leave(g.ar.length ? 'left out: Arabic name only, with a word that GeoNames does not spell' : 'left out: no name', what(g)); continue; }
    label = made;
    flags.push('romanised');
    bump('English name spelled by the museum from GeoNames words');
  }
  if (blocked(label, ...g.ar, g.e?.den)) { leave('left out: the hard block', what(g)); continue; }
  if (loc?.snapped) flags.push('snapped');
  if (doubtfulPoint && !flags.includes('rough-position')) flags.push('rough-position');

  const src: Src[] = [];
  const names = new Names(label);
  const ext: Record<string, string> = {};
  const x: Record<string, unknown> = {};
  const facts: Fact[] = [];
  fromEntries([g, ...(g.also ?? [])], label, src, names, ext, x, facts);
  if (g.note?.label && g.note.labelSource) x.ls = src.push(g.note.labelSource) - 1;
  // A place outside Egypt carries no picture of Wikidata: a photograph of the news of today is not the museum's choice.
  if (abroad) delete x.p18;
  if (several && !israeli && g.sWd !== undefined) { facts.push({ k: 'note', v: several.note, s: g.sWd }); bump('place for which Wikidata names two or more countries: a note says which'); }
  const gs_ = pointSource(g);
  if (g.lat !== undefined && gs_ !== undefined && gs_ > 0) x.gs = gs_;
  if (gov) x.gov = gov;
  if (dist) x.dist = dist;
  // The height of a river in Wikidata is the height of its source: not a fact of the river in Egypt.
  const kept = kind === 'river' ? facts.filter((f) => f.k !== 'elevation') : facts;
  const shard = g.osm ? 'osm' : abroad ? 'world' : 'gazetteer';
  const wdDesc = several && descOf(g.e) && saysOneCountryOnly(descOf(g.e)!, several.labels) ? undefined : descOf(g.e);
  const desc = ownDesc ?? (g.note?.noDesc ? undefined : gov ? fits(wdDesc, gov) : wdDesc);
  drafts.push({
    cls: 'place', shard, keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind, names: names.list, desc,
    lat: g.lat, lon: g.lon, geop: g.lat !== undefined ? 'approx' : undefined, gov, dist, parentUnit, facts: kept, ext, x, src,
    imp: impOf(g.e), flags, rank: 4 + (g.e?.sl.en ? 0 : g.e ? 1 : 2), rel: [], byPosition: (byPosition && Boolean(dist) && parentUnit === dist) || Boolean(wideByPosition), posUnit: wideByPosition,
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
  const plainOad = tidyLabel(u.en.replace(/^(?:Kesm|Kism|Qism|Markaz|Markz|Bandar|Mad[iy]n[ae]t)\s+/i, '').replace(/\b(?:Awal|Awwal|Than|Thani|Thaleth)\b\s*/gi, '')
    .replace(/[\s-]+\d$/, '').replace(/\s*police station$/i, '').replace(/^A L (?=[A-Z])/, 'Al-').trim() || u.en);
  const name = (city?.label ?? plainOad).replace(/^Markaz\s+/i, '');
  // A new city of the desert bears the name of the old city with the word "new" ("مدينة سوهاج الجديدة").
  const newOf = type === 'new-city' && /\sالجديد[ةه]$/.test(u.ar) ? cityOf.get(`${u.gov}|${arCore(u.ar.replace(/\sالجديد[ةه]$/, ''))}`) : undefined;
  const label = type === 'markaz' ? `Markaz ${name}` : type === 'qism' ? `Qism ${name}${base.n ? ` ${base.n}` : ''}`
    : /^خارج/.test(u.ar) ? `Outside the zimam (${govLabel.get(u.gov)})` : /^صحراء/.test(u.ar) ? `${govLabel.get(u.gov)} desert`
    : newOf && !/\bnew\b/i.test(u.en) ? `New ${newOf.label} City` : tidyLabel(u.en);
  distLabel.set(u.id, label);
  const src: Src[] = [SRC.oad(u)];
  const names = new Names(label);
  const ext: Record<string, string> = { oad: u.id };
  // A qism of the desert is a wide land with its settlements, not a district of a city.
  const x: Record<string, unknown> = { gov: u.gov, dist: u.id, level: 2, type: type === 'qism' && diagonalKm(u.id) > 30 ? 'qism-wide' : DTYPE[type] };
  const facts: Fact[] = [];
  const flags: string[] = [];
  // The names of the other sources first: where one of them writes the name of the list with its spaces, that
  // spelling is the Arabic name of the district.
  fromEntries(gs, label, src, names, ext, x, facts);
  addListArabic(u, names, x, flags);
  unitNameFirst(names, u, true);
  names.add(u.en, 'en', 0, 'variant');
  const dn = districtNotes[u.id];
  if (dn?.note && dn.noteSource) {
    let at = src.findIndex((y) => y.id === dn.noteSource!.id && y.loc === dn.noteSource!.loc);
    if (at < 0) at = src.push(dn.noteSource) - 1;
    facts.push({ k: 'note', v: dn.note, s: at });
    bump('district with a hand-written note (schema/place-notes.json)');
  }
  // A description of Wikidata is used only when it describes a district: some describe the city of the same name.
  const dDesc = descOf(main?.e);
  drafts.push({
    cls: 'place', shard: 'admin', keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind: 'district', names: names.list,
    desc: dDesc && /district|markaz|markas|kism|qism|subdivision|division|region/i.test(dDesc) ? fits(dDesc, u.gov) : undefined, lat: u.lat, lon: u.lon, geop: 'centroid', gov: u.gov, dist: u.id, parentUnit: u.gov, facts, ext, x, src,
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
      // A name of Pleiades in Latin letters is the transliteration of the name in its own language. A name with
      // no language is tagged by its letters: Greek letters are Greek, the signs of Egyptology are Egyptian, and
      // any other is a spelling in Latin letters of a language that the source does not state.
      const tag = lang ? (lang === 'la' ? 'la' : `${lang}-Latn`) : /[\u0370-\u03ff\u1f00-\u1fff]/.test(tr) ? 'grc' : /[ꜣꜥẖḫḥṯḏšʿȝ]|[a-zḥ]\d/.test(tr) ? 'egy-Latn'
        : n.lang === 'en' ? 'en' : GN_LATIN;
      names.add(tr, tag, s, old ? 'ancient' : 'variant');
    }
  }
}
/**
 * The time in which Pleiades has the place attested. Pleiades gives the first and the last year of its periods:
 * the last year of the period "modern" is 2100, and the first year of the Palaeolithic is 2,600,000 BCE. The
 * page does not print those bounds as dates.
 */
function attested(p: Pl): string | undefined {
  if (p.min === null || p.max === null) return undefined;
  const from = p.min <= -10000 ? 'prehistoric times' : yearText(p.min);
  return p.max >= 1900 ? `from ${from} to modern times` : `${from} to ${yearText(p.max)}`;
}
const plTitle = (p: Pl) => tidyLabel(p.title.replace(/^[*\s]+/, '').replace(/^the\s+(?=[A-Z])/, ''));
/** Pleiades marks a name with a question mark when the identification of the place is not certain. */
const plDoubt = (p: Pl) => /\?/.test(p.title);

// Records with a point: this tool's own, and the monuments of the other tools.
type Spot = { lat: number; lon: number; slugs: Set<string>; d?: Draft; skeletons?: Set<string> };
const spots = new Map<string, Spot[]>();
const addSpot = (sp: Spot) => { const c = `${Math.round(sp.lat * 20)}|${Math.round(sp.lon * 20)}`; spots.set(c, [...(spots.get(c) ?? []), sp]); };
for (const d of drafts) {
  if (d.lat === undefined) continue;
  const latin = [d.label, ...d.names.filter((n) => n.lang === 'en' || n.lang.endsWith('-Latn')).map((n) => n.t)];
  addSpot({ lat: d.lat, lon: d.lon!, d, slugs: new Set(latin.map((t) => slugify(t)).filter(Boolean)), skeletons: new Set(latin.map(latSkeleton).filter((k) => k.length >= 4)) });
}
for (const r of allRecords(['monument'])) {
  if (r.prov.by === BY || !r.geo) continue;
  addSpot({ lat: r.geo[0], lon: r.geo[1], slugs: new Set([r.label, ...(r.names ?? []).filter((n) => n.lang === 'en' || n.lang.endsWith('-Latn')).map((n) => n.t)].map((t) => slugify(t)).filter(Boolean)) });
}
function sameNameNear(lat: number, lon: number, slug: string, title: string): Spot | undefined {
  let best: { sp: Spot; km: number } | undefined;
  // The same spelling within 2 km, or the same consonants within 1 km ("Kalamon" and "Al-Qalamoun").
  const sk = latSkeleton(title);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    for (const sp of spots.get(`${Math.round(lat * 20) + i}|${Math.round(lon * 20) + j}`) ?? []) {
      const dist = km(lat, lon, sp.lat, sp.lon);
      const same = (dist <= 2 && sp.slugs.has(slug)) || (dist <= 1 && sk.length >= 4 && Boolean(sp.skeletons?.has(sk)));
      if (same && (!best || dist < best.km)) best = { sp, km: dist };
    }
  }
  return best?.sp;
}

for (const p of pleiades) {
  const loc = locate(p.lat, p.lon, divisions);
  if (!loc) { bump('Pleiades: outside Egypt'); continue; }
  let known = byPleiades.get(p.id);
  if (!known && !registry.lookup([`pleiades:${p.id}`]) && slugify(plTitle(p)).length >= 4) {
    const twin = sameNameNear(p.lat, p.lon, slugify(plTitle(p)), plTitle(p));
    if (twin && !twin.d) { bump('Pleiades: a monument of another tool has the same name within 2 km'); continue; }
    if (twin?.d && !twin.d.ext.pleiades) { known = twin.d; known.ext.pleiades = p.id; known.keys.push(`pleiades:${p.id}`); bump('Pleiades: joined to a place by the same name within 2 km'); }
  }
  if (known) {
    const s = known.src.push(SRC.pl(p.id)) - 1;
    const names = new Names(known.label, known.names);
    names.add(plTitle(p), 'en', s);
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
  const title = plTitle(p);
  if (!title || /^\(?untitled|^unnamed/i.test(title) || /[\[\]]/.test(title)) { bump('Pleiades: left out (no name)'); continue; }
  if (blocked(title, p.desc)) { bump('left out: the hard block'); continue; }
  const cls = pk ? 'place' : 'monument';
  const src: Src[] = [SRC.pl(p.id)];
  const names = new Names(title);
  pleiadesNames(p, names, 0);
  const facts: Fact[] = [];
  const a = attested(p);
  if (a) facts.push({ k: 'attested', v: a, s: 0 });
  if (plDoubt(p)) facts.push({ k: 'note', v: 'Pleiades writes this name with a question mark: the identification of the place with the name is not certain.', s: 0 });
  const desc = p.desc && !/^An ancient place, cited:/i.test(p.desc) && p.desc.length <= 400 ? p.desc : undefined;
  const flags = p.prec === 'precise' ? [] : ['rough-position'];
  if (loc.snapped) flags.push('snapped');
  drafts.push({
    cls, shard: 'pleiades', keys: [`pleiades:${p.id}`], label: title, kind: (pk ?? mk)!, names: names.list, desc,
    lat: p.lat, lon: p.lon, geop: 'approx', gov: loc.governorate, dist: loc.district, parentUnit: loc.district, facts,
    // The description is the text of Pleiades (CC BY 3.0): the page credits it (`ds` is the index of its source).
    ext: { pleiades: p.id }, x: { gov: loc.governorate, dist: loc.district, pleiades: p.types, ...(desc ? { ds: 0 } : {}) }, src, imp: 3, flags, rank: 7, rel: [],
    near: true, byPosition: true,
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

// A place of OpenStreetMap that another source has is left out: the museum takes from OpenStreetMap only the
// places that no other source has (decision D51). The same Arabic name, or the same consonants in the label,
// within 2 km; for a city or a town within 10 km, because the point of a city can be far from its centre.
{
  const grid = new Map<string, Draft[]>();
  const cell = (lat: number, lon: number) => `${Math.round(lat * 10)}|${Math.round(lon * 10)}`;
  for (const d of drafts) if (d.shard !== 'osm' && d.cls === 'place' && d.lat !== undefined && d.kind !== 'governorate' && d.kind !== 'district') grid.set(cell(d.lat, d.lon!), [...(grid.get(cell(d.lat, d.lon!)) ?? []), d]);
  const keysOf = (d: Draft) => new Set([...d.names.filter((n) => n.lang === 'ar').slice(0, 4).flatMap((n) => [arCore(n.t), arLoose(n.t)]), latSkeleton(d.label)].filter((k) => k.length >= 3));
  const twinOf = (d: Draft): Draft | undefined => {
    const mine = keysOf(d);
    const reach = d.kind === 'city' || d.kind === 'town' ? 10 : 2;
    const span = reach > 5 ? 2 : 1;
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
      for (const c of grid.get(`${Math.round(d.lat! * 10) + i}|${Math.round(d.lon! * 10) + j}`) ?? []) {
        if (km(d.lat!, d.lon!, c.lat!, c.lon!) > reach) continue;
        for (const k of keysOf(c)) if (mine.has(k)) return c;
      }
    }
    return undefined;
  };
  for (let i = drafts.length - 1; i >= 0; i--) {
    const d = drafts[i]!;
    if (d.shard !== 'osm' || d.lat === undefined) continue;
    if (twinOf(d)) { drafts.splice(i, 1); bump('OpenStreetMap place that another source has: not used'); }
  }
}

if (TRACE) for (const g of entries) trace(g, `role ${g.role ?? 'none'}${g.unit ? `, unit ${g.unit}` : ''}`);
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

// A city that gives its name to its qism lies in the governorate: the qism is a part of the city, not the land
// around it (docs/engineering/08-places.md, section 7).
const districtDraft = new Map<string, Draft>();
for (const d of drafts) if (d.kind === 'district' && d.ext.oad) districtDraft.set(d.ext.oad, d);

const out: Record<string, Rec[]> = {};
for (const { d, id } of recs) {
  const rel: Rel[] = [];
  let parentUnit = d.parentUnit;
  if (parentUnit && d.gov && districtDraft.get(parentUnit)?.partOf === d) { parentUnit = d.gov; bump('city of a qism that bears its name: placed in the governorate'); }
  const parent = parentUnit ? idOfUnit.get(parentUnit) : undefined;
  if (parent && parent !== id) {
    if (d.byPosition && (parentUnit === d.dist || d.posUnit)) {
      // The museum found the district from the point, with the district polygons: that source is named.
      const s = d.src.push(SRC.gb(d.posUnit ?? d.dist!)) - 1;
      rel.push(['located_in', parent, { s, by: 'position' }]);
    } else rel.push(['located_in', parent, { s: 0 }]);
  }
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
if (JOINS) writeFileSync(process.env.EGYPT_JOINS!, JOINS.join('\n') + '\n');
console.log(DRY ? 'Dry run: nothing written.' : 'Written.');
