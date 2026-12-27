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
import { fixesFile, formerIdsOfFixes } from './lib/fixes.ts';
import { formerIds, type OldRecord } from './lib/formerids.ts';
import { beyondLandBorder, kmToDistrict, kmToGovernorate, loadDivisions, loadRiver, locate, pointOf, riverKm, type Location } from './lib/geo.ts';
import { allRecords, readJsonl, writeShards } from './lib/jsonl.ts';
import { labelFile as labelRecords, labelOnly } from './lib/labelonly.ts';
import { keepRules, typesFile } from './lib/leftout.ts';
import { measureFacts, readMeasures } from './lib/measures.ts';
import { RAW, ROOT, WORK } from './lib/paths.ts';
import { arAgree, arCore, arDistance, arKey, arLoose, arPlain, arSlip, arSpellsLatin, countriesNote, countryOfToday, districtBase, districtType, dropUnitWord, isCodeName, isTerritory, listName, latinMayDecide, latFrame, latKey, latPlain, latSkeleton, likeLabels, namesAHamlet, namesAUnit, pleiadesText, Romaniser, saysOneCountryOnly, Spacer, tidyOad, titleName, translatesNew, unitNameParts } from './lib/placenames.ts';
import { Registry } from './lib/registry.ts';
import { slugify } from './lib/slug.ts';
import { tellApart } from './lib/tellapart.ts';
import { ownFigures, type Count } from './lib/townfigures.ts';
import { addVillages } from './lib/villages.ts';
import type { Fact, Name, Rec, Rel, Src } from './lib/types.ts';
import { best, classify, first, ids, quals, val, wdEntities, wdLabels, type WdEntity, type WdTime } from './lib/wd.ts';

const DRY = process.argv.includes('--dry');
// --fresh gives every place a new id. Use it only before the first records are published.
const FRESH = process.argv.includes('--fresh');
const BY = 'ingest/places';
const AT = '2026-12-23';
/** The day of the planet file from which the extract was cut (tools/maps/geodata.py). */
const OSM_AT = '2026-12-21';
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
const leave = (reason: string, what: string) => { bump(reason); if (TRACE && what.includes(TRACE)) console.log(`trace ${what}: ${reason}`); if (WHY && (examples[reason] ??= []).length < (Number(process.env.EGYPT_WHY_MAX) || 12)) examples[reason]!.push(what); };
const km = (aLat: number, aLon: number, bLat: number, bLon: number): number => {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

// ---------------------------------------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------------------------------------

type Unit = { id: string; level: 1 | 2 | 3; en: string; ar: string; /** The Arabic name as the list writes it, when a note was taken out of it. */ arListed?: string; parent?: string; gov: string; lat: number; lon: number; url: string };
type Settle = { wikidata: string; types: string[]; parents: string[]; geonames: string[]; en?: string; ar?: string; coord?: [number, number]; population?: number };
type Gn = { id: string; name: string; ascii: string; ar: string[]; alt: string[]; lat: number; lon: number; fc: string; pop: number; elev?: number };
type GazRow = { id: string; en?: string | null; ar?: string | null; coord?: [number, number] | null; sources: { wikidata?: string; geonames?: string; osm?: string }; osm_place?: string };
type Pl = { id: string; title: string; desc: string; types: string[]; lat: number; lon: number; prec: string; min: number | null; max: number | null; periods: string[]; names: { t: string; tr: string; lang: string }[] };

// The hand-written rules (schema/place-notes.json). Each rule names the source that it was read from.
type PlaceNote = { same?: string; wikidata?: string; kind?: string; desc?: string; note?: string; noteSource?: Src };
type DistrictNote = { gov?: string; note?: string; noteSource?: Src };
type EntityNote = { skip?: string; keep?: string; heir?: string; noDesc?: boolean; dropNames?: string[]; kind?: string; desc?: string; noPoint?: boolean; inEgypt?: boolean; label?: string; labelSource?: Src;
  /** More units of the list that the thing lies in, each with a point of it: the district polygons must put the point there. */
  alsoIn?: { unit: string; at: [number, number]; what: string }[] };
const NOTES = readJson(join(ROOT, 'schema', 'place-notes.json')) as { units: Record<string, PlaceNote>; districts?: Record<string, DistrictNote>; entities?: Record<string, EntityNote> };
const placeNotes = NOTES.units;
const districtNotes = NOTES.districts ?? {};
const entityNotes = NOTES.entities ?? {};
/** The governorate of a district: the first four letters of its id, but for a district that a rule moves. */
const govOfDistrict = (id: string): string => districtNotes[id]?.gov ?? id.slice(0, 4);

const gaz = join(RAW, 'index', 'gazetteer');
const divisionsRaw = readJson(join(gaz, 'egypt-divisions.json')) as Record<string, any[]>;
// A unit of the third level can carry a note of the list in its name ("X, it includes Y", "X, formerly Y"):
// the name is the name without the note, and the record keeps the wording of the list (decision D129).
const nameOfList = (x: any): { en: string; ar: string; arListed?: string } => {
  const raw = { en: tidyOad(x.name.en), ar: String(x.name.local).replace(/\s+/g, ' ').trim() };
  if (x.level !== 3) return raw;
  const name = listName(raw.en, raw.ar);
  return name.ar === raw.ar ? name : { ...name, arListed: raw.ar };
};
const unitOf = (x: any): Unit => ({
  id: x.id, level: x.level, ...nameOfList(x),
  parent: x.parent?.id, gov: x.level === 1 ? String(x.id) : govOfDistrict(String(x.level === 2 ? x.id : x.parent.id)), lat: Number(x.geo.lat), lon: Number(x.geo.lon), url: x.source.url,
});
const govs = divisionsRaw['governorate']!.map(unitOf).sort((a, b) => (a.id < b.id ? -1 : 1));
const dists = divisionsRaw['district']!.map(unitOf).sort((a, b) => (a.id < b.id ? -1 : 1));
const units = divisionsRaw['shiyakha']!.map(unitOf).sort((a, b) => (a.id < b.id ? -1 : 1));
const unitById = new Map<string, Unit>([...govs, ...dists, ...units].map((u) => [u.id, u]));

const settle = new Map<string, Settle>();
// An entity that the table names as something else than a place (the Merimde culture), or as one with a record that is no place
// (New Amada, where the temple of Amada stands now), is no village, though the list of settlements has it.
const notPlaces = new Set([...(typesFile().named ?? []).filter((row) => row[2] !== 'place'), ...(typesFile().same ?? []).filter((row) => !row[2]!.startsWith('place/'))].map((row) => row[0]!));
for (const it of readJson(join(RAW, 'wikidata', 'queries', 'egypt-settlements.json')).items as Settle[]) if (!notPlaces.has(it.wikidata)) settle.set(it.wikidata, it);
const gnRows = new Map<string, Gn>();
for (const r of readJsonl<Gn>(join(WORK, 'places', 'geonames.jsonl'))) gnRows.set(r.id, r);
const gazRows = [...readJsonl<GazRow>(join(gaz, 'egypt-places.jsonl'))];
const pleiades = [...readJsonl<Pl>(join(WORK, 'places', 'pleiades.jsonl'))];

const TYPES = readJson(join(ROOT, 'schema', 'wikidata-types.json')) as { map: string[][] };
const PLACE_KIND = new Map<string, string>(TYPES.map.filter((r) => r[2] === 'place').map((r) => [r[0]!, r[3]!]));
/** The kind of one entity by hand (`named`): it wins over the kinds of its types. */
const NAMED_KIND = new Map<string, string>((typesFile().named ?? []).filter((r) => r[2] === 'place').map((r) => [r[0]!, r[3]!]));
const SETTLED = ['city', 'town', 'village', 'quarter', 'hamlet', 'settlement'];
const NATURAL_OR_OLD = new Set([...PLACE_KIND.values(), ...NAMED_KIND.values()].filter((k) => !SETTLED.includes(k) && k !== 'governorate' && k !== 'district'));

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
const storedIds = new Set<string>();
for (const e of wdEntities()) {
  storedIds.add(e.q);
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
/** Two or more countries of today, and Egypt is one: the museum says what the source says (decision D119). */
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
/** The first key of each record of the last run: the source that the record was made for. */
const prevFirstKey = new Map<string, string>();
/** Each record of the last run: its keys, the former ids that it holds, and the unit that it lay in. */
const prevRecs = new Map<string, OldRecord>();
/** A row of a source that has no record of its own, and the key of the entry whose record stands for it. */
const heirOf = new Map<string, string>();
const registry = Registry.load((rec) => {
  if (rec.prov.by !== BY) return false;
  // A record that a join took away (schema/record-fixes.json): its id is an alias of another record now, and so must
  // be every former id that it held.
  if (formerIdsOfFixes().has(rec.id)) {
    for (const a of rec.aliases ?? []) if (formerIdsOfFixes().get(a) !== formerIdsOfFixes().get(rec.id)) throw new Error(`schema/record-fixes.json (former) takes ${rec.id} away, and its former id ${a} has no row`);
    return true;
  }
  if (!FRESH) {
    const keys = Registry.keysOf(rec);
    for (const k of keys) if (!prev.has(k)) prev.set(k, rec.id);
    if (keys[0]) prevFirstKey.set(rec.id, keys[0]);
    prevRecs.set(rec.id, { keys: keys.filter((k) => !/^(?:enwiki|arwiki):/.test(k)), aliases: rec.aliases ?? [], within: rec.rel?.find((r) => r[0] === 'located_in')?.[1] });
  }
  return true;
});

// ---------------------------------------------------------------------------------------------------------
// One entry for each place of the gazetteer and of the Wikidata entities
// ---------------------------------------------------------------------------------------------------------

type G = {
  key: string; q?: string; e?: WdEntity; st?: Settle; gn?: Gn; osm?: { id: string; place?: string; en?: string; ar?: string };
  lat?: number; lon?: number; loc?: Location | null; kinds: string[]; parents: string[];
  role?: 'gov' | 'district' | 'unit' | 'own' | 'same'; unit?: string; ar: string[]; en: string[];
  /** Other entries for the same place: a second row of GeoNames with the same name beside this one. */
  also?: G[];
  /** Arabic names that only the list of other names of the Wikidata entity gives: not its label, not the title of its article, not a name of its GeoNames row. */
  alias?: Set<string>;
  /** The entity is a district by its own name or type, and which kind of district its name says. */
  district?: boolean; dtype?: 'markaz' | 'qism';
  /** Which source gave the point, and the hand-written rule of the entity. */
  posFrom?: 'wd' | 'gn' | 'osm'; note?: EntityNote; sWd?: number; sGn?: number; sOsm?: number;
  /** Wikidata types it as a district, and it is the town that gave the district its name. */
  town?: boolean;
  /** A point of Wikidata that is far from the governorate that Wikidata states: shown as a rough position, and used for nothing. */
  held?: { lat: number; lon: number };
};
const SETTLED_EARLY = ['city', 'town', 'village', 'quarter', 'hamlet'];
/**
 * The Arabic names of an entry that decide whether two entries are one place (decision D120). GeoNames gives an
 * Arabic name as one more spelling of a row, typed by a visitor: when it does not spell the Latin name of the
 * row ("طفر دنوهيا" for "Kafr Dunūhyā", "دنازة" for "Ar Rawḑah"), it is a slip of the keyboard or another name
 * of the place, and the Latin name decides, as for a row with no Arabic name.
 */
const firmAr = (g: G): string[] => (g.q || g.osm || !g.gn ? g.ar : g.ar.filter((n) => arSpellsLatin(n, g.gn!.name)));
const firmRowAr = (row: { name: string }, rowAr: string[]): string[] => rowAr.filter((n) => arSpellsLatin(n, row.name));
/** The point of a Wikidata entity: one inside Egypt comes first (`pointOf`). */
const wdPoint = (e: WdEntity): [number, number] | undefined => pointOf(e.c.P625 ?? [], (lat, lon) => locate(lat, lon, divisions) !== null);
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
  const g: G = { key, q, e, st, gn, kinds: [], parents: [], ar: [], en: [], note: (q ? entityNotes[q] : undefined) ?? entityNotes[key] };
  if (osmOnly) g.osm = { id: row!.sources.osm!, place: row!.osm_place, en: row!.en ?? undefined, ar: row!.ar ?? undefined };
  const types = e ? ids(e, 'P31') : st?.types ?? [];
  const byHand = q ? NAMED_KIND.get(q) : undefined;
  g.kinds = byHand ? [byHand] : [...new Set(types.map((t) => PLACE_KIND.get(t)).filter((k): k is string => Boolean(k)))];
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
  {
    const main = [e?.sl.ar, label, g.osm?.ar].filter((x): x is string => Boolean(x)).map(arPlain).filter(isArabic);
    const fromRow = gn ? gnArabic(gn, own) : [];
    g.alias = new Set(g.ar.filter((n) => !arAgree([n], [...main, ...fromRow])));
  }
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

/** Every join that a name decides is written to the file EGYPT_JOINS, one a line: the rule, the two sides, the distance. */
const logJoin = (rule: string, a: { key: string; en: string[]; ar: string[]; gn?: Gn }, b: { id: string; en: string; ar: string }, d?: number) => {
  if (JOINS) JOINS.push(`${rule}\t${a.key}\t${a.en[0] ?? a.gn?.name ?? ''}\t${a.ar[0] ?? ''}\t${b.id}\t${b.en}\t${b.ar}\t${d !== undefined ? d.toFixed(2) : ''}`);
};
const sideOf = (g: G) => ({ id: g.key, en: g.en[0] ?? g.gn?.name ?? '', ar: g.ar[0] ?? '' });

// A GeoNames id that Wikidata states for an entity (P1566) joins the row to the entity only when the two fit
// (decision D121). Wikidata is edited by hand and by machine: the id of "Hermopolis" of the Delta is the id of a
// village of Minya, 358 km away.
const unitsByName = new Map<string, Unit[]>();
for (const u of units) for (const k of new Set([arCore(u.ar), arLoose(u.ar)])) unitsByName.set(k, [...(unitsByName.get(k) ?? []), u]);
const statedGnOf = (q: string): string | undefined => {
  const e = compact.get(q);
  return [e ? first<string>(e, 'P1566') : undefined, ...(settle.get(q)?.geonames ?? [])].find((x): x is string => typeof x === 'string' && gnRows.has(x));
};
function statedRowFits(q: string, row: Gn): { ok: boolean; like: boolean; d: number; why?: string } {
  const e = compact.get(q);
  const st = settle.get(q);
  // The names of the entity itself: its label and the title of its article. Another name can be the name of the
  // row, copied from GeoNames by a machine ("Al Ghūrīyah" on the district "West Cairo").
  const ar = [e?.sl.ar, e?.ar ?? st?.ar].filter((x): x is string => Boolean(x)).map(arPlain).filter(isArabic);
  const en = [e?.sl.en ? titleName(e.sl.en) : undefined, e?.en ?? st?.en].filter((x): x is string => Boolean(x) && isLatin(x!));
  const rowAr = row.ar.map(arPlain).filter(isArabic);
  const sk = latSkeleton(row.name);
  const like = arAgree(ar, rowAr) || (sk.length >= 2 && en.some((n) => latSkeleton(n) === sk));
  const whole = (c?: [number, number] | null) => Boolean(c) && Number.isInteger(c![0]) && Number.isInteger(c![1]);
  const pos = (e ? wdPoint(e) : undefined) ?? (st?.coord && !whole(st.coord) ? st.coord : undefined);
  const d = pos ? km(pos[0], pos[1], row.lat, row.lon) : Infinity;
  // A governorate or a district is a wide land: its two points can be far from each other. (The row of a
  // populated place is a point, also when the entity is a district.)
  if (row.fc.startsWith('A.')) return { ok: true, like, d };
  if (!pos) return { ok: like, like, d, why: 'the entity has no point, and the names are not alike' };
  if (d > 10) return { ok: false, like, d, why: 'more than 10 km apart' };
  // The row bears the name of a unit of the list beside it, and the entity does not: the row is that unit's.
  if (!like && rowAr.some((n) => (unitsByName.get(arCore(n)) ?? []).some((u) => km(u.lat, u.lon, row.lat, row.lon) <= 5 && !arAgree(ar, [u.ar])))) return { ok: false, like, d, why: 'the row bears the name of a unit of the list that the entity does not bear' };
  return { ok: true, like, d };
}
const statedOwner = new Map<string, string>();
{
  const claims = new Map<string, { q: string; like: boolean; d: number }[]>();
  const qs = new Set<string>([...gazRows.map((r) => r.sources.wikidata).filter((x): x is string => Boolean(x)), ...compact.keys()]);
  for (const q of [...qs].sort()) {
    const id = statedGnOf(q);
    if (!id) continue;
    const row = gnRows.get(id)!;
    const fit = statedRowFits(q, row);
    if (!fit.ok) { leave(`a GeoNames id that Wikidata states is not used: ${fit.why}`, `${q} ${compact.get(q)?.en ?? settle.get(q)?.en ?? ''} | ${compact.get(q)?.ar ?? settle.get(q)?.ar ?? ''} | GeoNames ${id} ${row.name} | ${row.ar.join(' / ')} | ${Number.isFinite(fit.d) ? fit.d.toFixed(1) + ' km' : 'no point'}`); continue; }
    claims.set(id, [...(claims.get(id) ?? []), { q, like: fit.like, d: fit.d }]);
  }
  for (const [id, list] of claims) {
    list.sort((a, b) => Number(b.like) - Number(a.like) || a.d - b.d || (a.q < b.q ? -1 : 1));
    statedOwner.set(id, list[0]!.q);
    for (const other of list.slice(1)) leave('a GeoNames id that two entities of Wikidata state: it stays with the one of like name, or the nearer', `GeoNames ${id} ${gnRows.get(id)!.name}: kept by ${list[0]!.q}, not by ${other.q}`);
  }
}

// The joined gazetteer keeps one GeoNames id for each row, the last one that matched by name. Wikidata's own
// GeoNames id is the better one. A row of GeoNames that no entry keeps after this becomes an entry of its own.
const usedGn = new Set<string>();
const namedDistrict = (ar: string | undefined) => Boolean(ar) && ['markaz', 'qism'].includes(districtType(arPlain(ar!)));
for (const row of gazRows) {
  const q = row.sources.wikidata;
  const e = q ? compact.get(q) : undefined;
  const stated = q ? statedGnOf(q) : undefined;
  const own = stated && statedOwner.get(stated) === q ? stated : undefined;
  let gnId = own ?? row.sources.geonames;
  // The row that Wikidata states was not accepted, or it is the row of another entity: the gazetteer of the
  // groundwork does not join it either.
  if (q && !own && gnId && (gnId === stated || (statedOwner.has(gnId) && statedOwner.get(gnId) !== q))) gnId = undefined;
  // A row of GeoNames is one place: an entry before this one has it.
  if (gnId && usedGn.has(gnId)) { leave('a GeoNames row that two rows of the gazetteer name: it stays with the first', `${row.id} ${row.en ?? ''} | GeoNames ${gnId}`); gnId = undefined; }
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
  const stated = statedGnOf(e.q);
  const gnId = stated && statedOwner.get(stated) === e.q ? stated : undefined;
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
    // The same Arabic name; or the same Latin spelling; or, within 1 km, the same consonants in the Latin
    // spelling, when one of the two has no Arabic name (decision D120).
    const sameName = (g: G, d: number) => g.ar.some((n) => keysAr.has(arKey(n)) || keysAr.has(arLoose(n))) || g.en.some((n) => latKey(n) === keyLat)
      || (d <= 1 && skeleton.length >= 3 && latinMayDecide(g.ar, firmRowAr(row, rowAr)) && g.en.some((n) => latSkeleton(n) === skeleton));
    let twin: G | undefined;
    let again = false;
    for (let i = -1; i <= 1 && !twin && !again; i++) for (let j = -1; j <= 1 && !twin && !again; j++) {
      const near = cells.get(`${Math.round(row.lat * 10) + i}|${Math.round(row.lon * 10) + j}`) ?? [];
      twin = near.find((g) => !g.gn && !g.osm && Boolean(g.district) === isUnit && far(row.lat, row.lon, g.lat!, g.lon!) <= 3 && sameName(g, far(row.lat, row.lon, g.lat!, g.lon!)));
      // GeoNames has some places twice: a second row with the same name within 300 m of a row that an entry keeps.
      if (!twin) {
        const first = near.find((g) => g.gn && Boolean(g.district) === isUnit && far(row.lat, row.lon, g.lat!, g.lon!) <= 0.3 && sameName(g, 0));
        if (first) { again = true; heirOf.set(`geonames:${row.id}`, `geonames:${first.gn!.id}`); }
      }
    }
    if (again) { bump('GeoNames row for a place that another GeoNames row has, within 300 m: not used'); usedGn.add(row.id); continue; }
    if (twin) {
      const byAr = twin.ar.some((n) => keysAr.has(arKey(n)) || keysAr.has(arLoose(n)));
      logJoin(byAr ? 'row and entry, Arabic name, 3 km' : twin.en.some((n) => latKey(n) === keyLat) ? `row and entry, Latin spelling, 3 km${twin.ar.length && rowAr.length ? ' (the Arabic names differ)' : ''}` : 'row and entry, Latin consonants, 1 km',
        { key: `gn:${row.id}`, en: [row.name], ar: rowAr }, sideOf(twin), far(row.lat, row.lon, twin.lat!, twin.lon!));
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
        && (b.ar.some((n) => ar.has(arCore(n)) || ar.has(arLoose(n))) || (latinMayDecide(firmAr(a), firmAr(b)) && b.en.some((n) => sk.has(latSkeleton(n))))));
    }
    if (!twin) continue;
    logJoin(twin.ar.some((n) => ar.has(arCore(n)) || ar.has(arLoose(n))) ? 'entity and row, Arabic name, 1 km' : 'entity and row, Latin consonants, 1 km', a, sideOf(twin), far(a.lat, a.lon!, twin.lat!, twin.lon!));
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

const merged = new Map<string, G[]>(); // unit id -> entries
const join_ = (u: Unit, g: G, role: G['role']) => {
  g.role = role; g.unit = u.id;
  // Nothing of OpenStreetMap goes into the record of a unit: the entry is used up, and not joined (decision D51).
  if (g.osm) { heirOf.set(`osm:${g.osm.id}`, `oad:${u.id}`); bump('OpenStreetMap entry that is an administrative unit: not used'); return; }
  merged.set(u.id, [...(merged.get(u.id) ?? []), g]);
};
const hasKind = (g: G, k: string) => g.kinds.includes(k);
/**
 * The settled kind that Wikidata gives. A part of a city is not a city: an entity that Wikidata types as a
 * quarter and as a city or a town ("Al Mokattam", "Abdin"), or whose Arabic title calls it a hayy
 * ("الأربعين (حي)"), is a quarter.
 */
const typedCity = (g: G): boolean => ['city', 'town'].includes(SETTLED.find((x) => g.kinds.includes(x)) ?? '');
const settledKind = (g: G): string | undefined => {
  const k = SETTLED.find((x) => g.kinds.includes(x));
  if ((k === 'city' || k === 'town') && (g.kinds.includes('quarter') || /\(حي\)\s*$/.test(g.e?.sl.ar ?? '') || /^حي\s/.test(g.e?.ar ?? ''))) return 'quarter';
  return k;
};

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
// The list calls a district a qism and Wikidata calls it a markaz ("بئر العبد"), or the other way round. Where
// one district of the governorate bears the bare name, and no entity has it yet, it is that district.
for (const g of entries) {
  if (g.role || !g.district || !g.dtype || !g.q) continue;
  const gov = g.parents.map((p) => govOfQ.get(p)).find(Boolean) ?? g.loc?.governorate;
  if (!gov) continue;
  const cores = new Set(g.ar.map(arCore));
  const hs = dists.filter((u) => u.gov === gov && cores.has(districtBase(u.ar).core) && ['markaz', 'qism'].includes(districtType(u.ar)));
  if (hs.length !== 1 || (merged.get(hs[0]!.id) ?? []).some((o) => o.q)) continue;
  join_(hs[0]!, g, 'district'); districtOfQ.set(g.q, hs[0]!.id);
  leave('district of Wikidata and district of the list with the same bare name and another word for the unit (markaz, qism): one district', `${hs[0]!.id} ${hs[0]!.ar} | ${g.q} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''}`);
}
// A parent that is not matched by name still tells the district when its own point lies in one.
const districtOfParent = (q: string): string | undefined => {
  const known = districtOfQ.get(q);
  if (known) return known;
  const p = byQ.get(q);
  if (p && p.loc && !p.loc.snapped && (hasKind(p, 'district') || settledKind(p))) return p.loc.district;
  return undefined;
};

// A district has an entity that a name calls a district ("مركز كرداسة") and another that only its type calls
// one ("Kerdasa", with the population of the town): the second is the town, and it is matched with the units.
for (const [uid, gs] of merged) {
  const u = unitById.get(uid)!;
  if (u.level !== 2 || !gs.some((g) => g.q && g.dtype)) continue;
  const towns = gs.filter((g) => g.q && !g.dtype);
  if (!towns.length) continue;
  for (const g of towns) {
    g.role = undefined; g.unit = undefined; g.district = false; g.town = true;
    if (!settledKind(g)) g.kinds.push('settlement');
    leave('an entity that only its type calls a district, beside one that its name calls a district: it is the town', `${uid} ${u.ar}: ${g.q} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''}`);
  }
  merged.set(uid, gs.filter((g) => !towns.includes(g)));
}
// Wikidata types an entity as a district and as a human settlement, no name of it calls it a district, and one
// unit of that district bears its name ("Khusus", "El Hawamdeya", "Gamasa"): the article is about the town,
// and the town is that unit. Where no unit bears the name ("Montaza" of Alexandria), it stays the district.
for (const [uid, gs] of [...merged]) {
  const u = unitById.get(uid)!;
  if (u.level !== 2) continue;
  for (const g of gs) {
    if (!g.q || g.dtype || !g.kinds.includes('district') || !g.kinds.includes('settlement')) continue;
    const mine = new Set(g.ar.filter((n) => !g.alias?.has(n)).map(arCore));
    // A hayy is a quarter of a city, not a town ("حى الكوثر" of Sohag): its entity stays with the district.
    const towns = units.filter((x) => x.parent === uid && !/^ح[يى]\s/.test(x.ar) && unitNameParts(x.ar).some((part) => mine.has(arCore(part))));
    if (towns.length !== 1) continue;
    const town = towns[0]!;
    merged.set(uid, (merged.get(uid) ?? []).filter((x) => x !== g));
    districtOfQ.delete(g.q);
    g.role = 'unit'; g.unit = town.id; g.district = false; g.town = true;
    merged.set(town.id, [...(merged.get(town.id) ?? []), g]);
    leave('an entity typed as a district and as a settlement, with the name of one unit of the district: it is the town', `${uid} ${u.ar}: ${g.q} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} -> ${town.id} ${town.ar}`);
  }
}
/** The district of the list that a statement names itself. The point of a town or of a district that the list
 * does not have says nothing about the district of a place in it. */
const statedDistrict = (q: string): string | undefined => districtOfQ.get(q);
const ownStatedGov = (parents: string[]): string | undefined =>
  parents.map((p) => govOfQ.get(p) ?? (districtOfQ.get(p) ? govOfDistrict(districtOfQ.get(p)!) : undefined)).find(Boolean);
/**
 * The governorate that Wikidata states for an entity. Its own statement names the governorate or a district of
 * the list; or it names another place (a town, a district that the list does not have), and the statement of
 * that place names the governorate: `via` is that place, and the relation cites it.
 */
const statedGovOf = (g: G): { gov: string; via?: string } | undefined => {
  if (!g.q) return undefined;
  const own = ownStatedGov(g.parents);
  if (own) return { gov: own };
  for (const p of g.parents) {
    const o = byQ.get(p);
    const up = o && o !== g && o.q ? ownStatedGov(o.parents) : undefined;
    if (up) return { gov: up, via: p };
  }
  return undefined;
};
const statedGov = (g: G): string | undefined => statedGovOf(g)?.gov;
const kmToGov = (lat: number, lon: number, gov: string): number => kmToGovernorate(lat, lon, gov, divisions);
// The point says one governorate and the statement of Wikidata says another (decision D123). Within 50 km of a
// district of the stated governorate the statement stands, and the point stays (a point of Wikidata can be
// rough, and the polygons of the desert are wide). Farther than that the museum cannot use the point: nothing
// is computed from it, and the entity is matched by its name in the governorate that the statement names
// ("Sidfa", with a point at Giza). A record of its own still shows the point, as a rough position.
for (const g of entries) {
  if (g.role || g.lat === undefined || !g.loc || g.posFrom !== 'wd') continue;
  const stated = statedGov(g);
  if (!stated || stated === g.loc.governorate || kmToGov(g.lat, g.lon!, stated) <= 50) continue;
  const what = `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | point [${g.lat}, ${g.lon}] in ${g.loc.governorate}, stated ${stated}, ${kmToGov(g.lat, g.lon!, stated).toFixed(0)} km`;
  const rowLoc = g.gn ? locate(g.gn.lat, g.gn.lon, divisions) : null;
  if (g.gn && rowLoc?.governorate === stated) {
    g.lat = g.gn.lat; g.lon = g.gn.lon; g.loc = rowLoc; g.posFrom = 'gn';
    leave('the point of Wikidata is more than 50 km from the governorate that Wikidata states: the point of GeoNames is used', what);
  } else {
    g.held = { lat: g.lat, lon: g.lon! };
    g.lat = undefined; g.lon = undefined; g.loc = undefined;
    leave('the point of Wikidata is more than 50 km from the governorate that Wikidata states: the point is not used', what);
  }
}
// A unit of the list whose name begins with the word for a lake is the lake: the entity of Wikidata that is a
// lake and bears the name is the same place.
for (const u of units) {
  if (!/^بحير[ةه]/.test(u.ar)) continue;
  // The list writes some names without their spaces ("بحيرةناصر").
  const squeeze = (t: string) => arLoose(t).replace(/\s+/g, '');
  const lake = entries.find((g) => !g.role && g.kinds.includes('lake') && g.ar.some((n) => !g.alias?.has(n) && squeeze(n) === squeeze(u.ar)));
  if (lake) { lake.role = 'unit'; lake.unit = u.id; merged.set(u.id, [...(merged.get(u.id) ?? []), lake]); bump('a lake of the administrative list joined to the lake of Wikidata'); }
}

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
const unitsBySpelling = new Map<string, Unit[]>();
const unitsBySkeleton = new Map<string, Unit[]>();
const unitsByPlain = new Map<string, Unit[]>();
const unitsInDistrict = new Map<string, Unit[]>();
/** The key of a name for the join by consonants: three consonants, with the letter y counted in a short name. */
const consonantKey = (name: string): string | undefined => {
  const sk = latSkeleton(name);
  if (sk.length >= 3) return sk;
  const frame = latFrame(name);
  return sk.length === 2 && frame.length >= 3 ? `y:${frame}` : undefined;
};
const addUnitSkeleton = (name: string, u: Unit) => {
  const sk = consonantKey(name);
  if (!sk) return;
  const k = `${u.parent}|${sk}`;
  const l = unitsBySkeleton.get(k);
  if (!l) unitsBySkeleton.set(k, [u]); else if (!l.includes(u)) l.push(u);
};
for (const u of units) {
  for (const part of unitNameParts(u.ar)) { addUnitKey(arCore(part), u); addUnitKey(arLoose(part), u); }
  addUnitSkeleton(u.en, u);
  if (latKey(u.en).length >= 4) unitsBySpelling.set(`${u.parent}|${latKey(u.en)}`, [...(unitsBySpelling.get(`${u.parent}|${latKey(u.en)}`) ?? []), u]);
  unitsInDistrict.set(u.parent!, [...(unitsInDistrict.get(u.parent!) ?? []), u]);
  if (latPlain(u.en).length >= 4) unitsByPlain.set(`${u.parent}|${latPlain(u.en)}`, [...(unitsByPlain.get(`${u.parent}|${latPlain(u.en)}`) ?? []), u]);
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
/**
 * The city of the list. The list names the city of a district "مدينة …" and gives it a point that can be the
 * middle of a wide district, far from the town (Dahab, 27 km; Bawiti; El Alamein; Baris). A city or a town of
 * Wikidata with that name, in the same governorate, is that city when its statement names the district of the
 * unit, or its point is within 50 km of the point of the list (decision D125).
 */
/** Within this distance two entries with a like name are one place, and two consonants are enough (decision D126). */
const NEAR_KM = 0.3;
const isCityUnit = (u: Unit): boolean => u.level === 3 && /^مدين[ةه]\s?/.test(arPlain(u.ar));
/**
 * The seat of a district. Wikidata states "capital of" (P1376) the district of the unit, and the unit is a city
 * of that district in the list. The name of the list can then be a slip or a short form of the name: "ساقتله"
 * for "ساقلتة" (Saqulta), "سلسيل" for "ميت سلسيل" (Mit Salsil). Another city of the district does not pass:
 * Damietta is the capital of its markaz, whose one city in the list is Ezbet el-Borg.
 */
const isSeatOfList = (g: G, u: Unit): boolean => {
  if (!g.e || !isCityUnit(u) || !settledKind(g) || !ids(g.e, 'P1376').some((p) => districtOfQ.get(p) === u.parent)) return false;
  const mine = g.ar.filter((n) => !g.alias?.has(n)).map(arCore);
  const theirs = unitNameParts(u.ar).map(arCore);
  return mine.some((a) => theirs.some((b) => b.length >= 4 && (arDistance(a, b) <= 2 || a.endsWith(b))));
};
const isCityOfList = (g: G, u: Unit): boolean => {
  if (!g.q || !isCityUnit(u)) return false;
  if ((g.loc?.governorate ?? statedGov(g)) !== u.gov) return false;
  if (isSeatOfList(g, u)) return true;
  if (!['city', 'town'].includes(settledKind(g) ?? '')) return false;
  if (!arAgree(g.ar.filter((n) => !g.alias?.has(n)), unitNameParts(u.ar))) return false;
  return g.parents.some((p) => districtOfQ.get(p) === u.parent) || (g.lat !== undefined && km(g.lat, g.lon!, u.lat, u.lon) <= 50);
};
function unitFor(g: G): Unit | undefined {
  const here = new Set<string>([g.loc?.district, ...g.parents.map(districtOfParent)].filter((x): x is string => Boolean(x)));
  // A city is not the unit that is named for its police district ("قسم المنصورة" is a quarter of Mansoura).
  const isCity = ['city', 'town'].includes(settledKind(g) ?? '');
  const ok = (u: Unit) => !(isCity && ['markaz', 'qism'].includes(districtType(u.ar)));
  const candsOf = (names: string[]) => [...new Set(names.flatMap((n) => [...(unitsByKey.get(arCore(n)) ?? []), ...(unitsByKey.get(arLoose(n)) ?? [])]))].filter(ok);
  const byMain = candsOf(g.ar.filter((n) => !g.alias?.has(n)));
  // Another name of the Wikidata entity (not its label, not the title of its article) can be the name of a place
  // beside it: it names a unit only when the point of the entity is within 2 km of a point of that unit (in a
  // district of the desert, where one unit is a wide land: within the reach of the unit). An entity with no
  // point is the unit when a statement of the entity names the district of the unit (decision D121).
  const aliasCands = g.alias?.size ? candsOf([...g.alias]).filter((u) => !byMain.includes(u)) : [];
  const byAlias = aliasCands.filter((u) => (g.lat !== undefined ? kmToUnit(g, u) <= Math.max(2, reachKm(u) > 5 ? reachKm(u) : 2) : here.has(u.parent!)));
  if (aliasCands.length > byAlias.length && !byMain.length && !byAlias.length) leave('another name of a Wikidata entity names a unit, but the entity is not within 2 km of it: not joined by that name', `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | ${[...g.alias!].join(' / ')} | ${aliasCands.map((u) => `${u.id} ${u.ar} ${g.lat !== undefined ? kmToUnit(g, u).toFixed(1) + ' km' : 'no point'}${here.has(u.parent!) ? ' (in the district that the entity names or lies in)' : ''}`).join(', ')}`);
  // A GeoNames row with several Arabic names: the first is its name (the others can be of another language).
  // When the first names a unit of the district and another one names a second unit there (the row "Kafr
  // Shalshalamūn", whose first Arabic name is the one of Shalshalamun beside it), both units are candidates.
  const rowOther = !g.q && !g.osm && g.gn && byMain.some((u) => here.has(u.parent!))
    ? candsOf(g.gn.ar.map(arPlain).filter((n) => isArabic(n) && !g.ar.includes(n))).filter((u) => here.has(u.parent!) && !byMain.includes(u)) : [];
  const cands = [...byMain, ...byAlias, ...rowOther];
  // Several units of the district bear a name of the entry: the one with the consonants of the Latin name,
  // then the nearest.
  const inHere = cands.filter((u) => here.has(u.parent!));
  let pick = inHere.length > 1
    ? inHere.find((u) => g.en.some((n) => latSkeleton(n) === latSkeleton(u.en))) ?? (g.lat !== undefined ? [...inHere].sort((a, b) => kmToUnit(g, a) - kmToUnit(g, b))[0] : inHere[0])
    : inHere[0];
  if (!pick && g.lat !== undefined && cands.length) {
    const near = cands.map((u) => ({ u, d: kmToUnit(g, u) })).sort((a, b) => a.d - b.d)[0]!;
    if (near.d <= 4) pick = near.u;
  }
  if (!pick) {
    // The one city of the list with this name in the governorate, or the seat of the district that Wikidata states.
    const seats = g.e && settledKind(g) ? [...new Set(ids(g.e, 'P1376').map((p) => districtOfQ.get(p)).filter((d): d is string => Boolean(d)))].flatMap((d) => unitsInDistrict.get(d) ?? []).filter(ok) : [];
    const cities = [...new Set([...byMain, ...seats])].filter((u) => isCityOfList(g, u));
    if (cities.length === 1) { pick = cities[0]; bump('joined: a city of Wikidata and the city of the list with its name, in another district polygon'); logJoin('city of Wikidata and city of the list, Arabic name, 50 km or the stated district', g, { id: pick!.id, en: pick!.en, ar: pick!.ar }, g.lat !== undefined ? km(g.lat, g.lon!, pick!.lat, pick!.lon) : 0); }
  }
  if (!pick && g.lat === undefined && !here.size && cands.length) {
    // No point, and the statement names a governorate, or a district that the list does not have (Wikidata's
    // "markaz Monshaat Elkanater", whose villages the list keeps in markaz Imbaba): the one unit of that
    // governorate with the name.
    const gov = govOfEntry(g) ?? statedGov(g);
    const inGov = cands.filter((u) => gov && u.gov === gov);
    if (inGov.length === 1) pick = inGov[0];
  }
  if (!pick && g.loc && g.lat !== undefined && g.ar.length) {
    // The same Latin spelling, letter for letter (without marks and the article), in the same district, within
    // 1 km: "San Stefano" of Wikidata is "San Stefano" of the list, which writes the name with other vowels in
    // Arabic. The vowels are compared here, so "ʿUmar" is not "ʿAmr".
    const same = [...new Set(g.en.flatMap((n) => unitsBySpelling.get(`${g.loc!.district}|${latKey(n)}`) ?? []))].filter(ok)
      .map((u) => ({ u, d: kmToUnit(g, u) })).filter((x) => x.d <= 1).sort((a, b) => a.d - b.d);
    pick = same[0]?.u;
    if (pick) { bump('joined: an entry and a unit by the same Latin spelling, though the Arabic names differ'); logJoin('entry and unit, Latin spelling, 1 km (the Arabic names differ)', g, { id: pick.id, en: pick.en, ar: pick.ar }, kmToUnit(g, pick)); }
  }
  if (!pick && g.loc && g.lat !== undefined && latinMayDecide(firmAr(g), ['unit'])) {
    // The same consonants in the Latin spelling, in the same district, within 3 km: for an entry with no Arabic
    // name only ("Kafr Gharīn" of GeoNames is "Kafr Gharein" of the list). An entry with an Arabic name is the
    // unit when the Arabic names agree, and those were compared above (decision D120).
    const limit = 3;
    const near = (list: Unit[]) => [...new Set(list)].filter(ok).map((u) => ({ u, d: kmToUnit(g, u) })).filter((x) => x.d <= limit).sort((a, b) => a.d - b.d);
    let same = near(g.en.flatMap((n) => unitsBySkeleton.get(`${g.loc!.district}|${consonantKey(n)}`) ?? []));
    // A short name has two consonants only ("Tasa", "Sila"): the same spelling with its vowels, without marks,
    // doubled letters and the h of the feminine ending ("Tāsā", "Sīlah").
    if (!same.length) same = near(g.en.flatMap((n) => unitsByPlain.get(`${g.loc!.district}|${latPlain(n)}`) ?? []));
    pick = same[0]?.u;
    if (pick) {
      bump('joined: an entry and a unit by the consonants of the Latin spelling');
      // Every such join can be read: `--why` with EGYPT_JOINS=<file> writes them all, one a line.
      logJoin('entry and unit, Latin consonants, 3 km', g, { id: pick.id, en: pick.en, ar: pick.ar }, kmToUnit(g, pick));
    }
  }
  trace(g, `unit loop: district of the point ${g.loc?.district} (snapped ${g.loc?.snapped}), here ${[...here].join(',')}, candidates ${cands.map((u) => u.id).join(',')}, pick ${pick?.id}`);
  return pick;
}
/** An ancient city or an archaeological site in Wikidata: not the same record as the town of today beside it. */
const isOldEntry = (g: G) => g.kinds.some((k) => ['ancient-city', 'ancient-place', 'former-settlement'].includes(k))
  || Boolean(g.e && ids(g.e, 'P31').some((t) => t === 'Q839954' || t === 'Q15661340'));
const settledish = (g: G) => Boolean(settledKind(g)) || Boolean(g.gn?.fc.startsWith('P.')) || Boolean(g.osm);
const scoreOf = (g: G): number => (g.e?.sl.en ? 4000 : 0) + (g.e ? 2000 + Math.min(g.e.nsl, 900) : g.st ? 1500 : 0) + (g.gn ? 500 : 0);

// A record holds one entity of Wikidata: two entities are two subjects, each with its own articles (decision
// D122). One case is not two subjects: Wikidata has the same village twice (an item that a machine made from
// GeoNames, or the item of an article in another language). The second entity stays with the first only when
// it is a settlement of today and nothing else, it bears the name of the unit as its label or the title of its
// article (or has no Arabic name), the two have no article in the same Wikipedia, their points are within 2 km
// of each other, and an entity with no point names no other district.
const mainArabic = (g: G) => g.ar.filter((n) => !g.alias?.has(n));
function twiceInWikidata(u: Unit, a: G, b: G): boolean {
  if (isOldEntry(b) || !b.kinds.every((k) => SETTLED.includes(k))) return false;
  if (a.kinds.length && !settledKind(a)) return false;
  if ((a.e?.sl.en && b.e?.sl.en) || (a.e?.sl.ar && b.e?.sl.ar)) return false;
  const names = mainArabic(b);
  if (names.length && !arAgree(names, [...mainArabic(a), ...unitNameParts(u.ar)])) return false;
  if (a.lat !== undefined && b.lat !== undefined) return km(a.lat, a.lon!, b.lat, b.lon!) <= 2;
  if (b.lat !== undefined) return km(b.lat, b.lon!, u.lat, u.lon) <= 2;
  const named = b.parents.map(districtOfParent).filter((d): d is string => Boolean(d));
  return !named.length || named.includes(u.parent!);
}
/** The entity of Wikidata that a unit keeps: the one of a hand-written rule, then a settlement of today, then the others. */
function firstEntity(uid: string, gs: G[]): G | undefined {
  const rankOf = (g: G) => (sameByHand(uid, g) ? 0 : settledKind(g) ? 1 : 2);
  return gs.filter((g) => g.q).sort((a, b) => rankOf(a) - rankOf(b) || scoreOf(b) - scoreOf(a) || (a.q! < b.q! ? -1 : 1))[0];
}
function oneEntityForEachUnit(): void {
  for (const [uid, gs] of merged) {
    const u = unitById.get(uid)!;
    if (u.level !== 3 || gs.filter((g) => g.q).length < 2) continue;
    const first = firstEntity(uid, gs)!;
    const out: G[] = [];
    for (const g of gs) {
      if (!g.q || g === first) continue;
      const what = `${uid} ${u.ar} ${u.en}: ${first.q} ${first.en[0] ?? ''} | ${first.ar[0] ?? ''} and ${g.q} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''}`;
      if (twiceInWikidata(u, first, g)) { leave('unit record with two entities of Wikidata: Wikidata has the village twice', what); continue; }
      out.push(g);
      const elsewhere = g.parents.map(districtOfParent).some((d) => d && d !== u.parent);
      if (g.lat !== undefined || elsewhere) { g.role = undefined; g.unit = undefined; leave('a second entity of Wikidata with the name of a unit: a place of its own', what); }
      else { g.role = 'same'; g.unit = undefined; heirOf.set(`wikidata:${g.q}`, `oad:${uid}`); leave('left out: a second entity of Wikidata with the name of a unit, and no point of its own (the unit has the page)', what); }
    }
    if (out.length) merged.set(uid, gs.filter((g) => !out.includes(g)));
  }
}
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
    || (g.loc?.district === u.parent && ['city', 'town'].includes(settledKind(g) ?? ''))
    || isCityOfList(g, u)
    // A lake is a wide water: its point in Wikidata can be far from the point of the list.
    || (g.kinds.includes('lake') && /^بحير[ةه]/.test(u.ar)));
  // With no entry close to the point of the unit, the list and the gazetteer do not agree: an entry within 15 km stays.
  const anchor = close.length ? close : gs.filter((g) => km(g.lat!, g.lon!, u.lat, u.lon) <= Math.max(15, limit)).slice(0, 1);
  // The entries beside one that stays are the same place: the point of the list can be some kilometres off.
  const keep = gs.filter((g) => anchor.includes(g) || (g.lat !== undefined && anchor.some((a) => a.lat !== undefined && km(g.lat!, g.lon!, a.lat!, a.lon!) <= 1)));
  if (keep.length === gs.length) continue;
  for (const g of gs) if (!keep.includes(g)) { trace(g, `far from the unit ${uid}: a place of its own`); g.role = undefined; g.unit = undefined; bump('entry with the name of a unit but far from it: a place of its own'); }
  if (keep.length) merged.set(uid, keep); else merged.delete(uid);
}
oneEntityForEachUnit();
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
  // Two entries bear a like name when their Arabic names agree; or, when one of them has no Arabic name, when
  // the consonants of their Latin spellings are the same (decision D120). An entry with an Arabic name only is
  // compared by the spelling that the romaniser gives it, too.
  const latinOf = (g: G) => new Set([...g.en, g.gn?.name ?? '', (!g.en.length && !g.gn && g.ar.length ? romaniser.romanise(g.ar[0]!) : null) ?? ''].map(latSkeleton).filter((k) => k.length >= 3));
  const like = (a: G, b: G): 'Arabic name' | 'Latin consonants' | undefined => {
    if (arAgree(a.ar, b.ar)) return 'Arabic name';
    if (!latinMayDecide(firmAr(a), firmAr(b))) return undefined;
    const mine = latinOf(a);
    for (const k of latinOf(b)) if (mine.has(k)) return 'Latin consonants';
    return undefined;
  };
  const inUnits = new Map<string, { g: G; u: Unit }[]>();
  for (const [uid, gs] of merged) {
    const u = unitById.get(uid)!;
    if (u.level !== 3) continue;
    for (const g of gs) if (g.lat !== undefined) inUnits.set(cellOf(g), [...(inUnits.get(cellOf(g)) ?? []), { g, u }]);
  }
  // Within 300 m two entries with a like name are one place, also across the border of a district, and two
  // consonants are enough at this distance ("Abij" and "Abbīj"). The distance is the smallest one between a
  // point of the one and a point of the other: a unit has the point of the list and the points of its entries.
  // The Arabic names decide as everywhere when both have one, and a number is a part of a name (decision D126).
  const unitPoints = new Map<string, { u: Unit; lat: number; lon: number }[]>();
  for (const u of units) {
    if (u.level !== 3) continue;
    for (const p of [{ lat: u.lat, lon: u.lon }, ...(merged.get(u.id) ?? []).filter((o) => o.lat !== undefined).map((o) => ({ lat: o.lat!, lon: o.lon! }))]) {
      const c = `${Math.round(p.lat * 50)}|${Math.round(p.lon * 50)}`;
      unitPoints.set(c, [...(unitPoints.get(c) ?? []), { u, ...p }]);
    }
  }
  const short = (names: (string | undefined)[]) => new Set(names.filter((n): n is string => Boolean(n)).map(latSkeleton).filter((k) => k.length >= 2));
  const likeUnitNear = (g: G, u: Unit): 'Arabic name' | 'Latin consonants' | undefined => {
    const gs = merged.get(u.id) ?? [];
    if (arAgree(g.ar, [...unitNameParts(u.ar), ...gs.flatMap((o) => o.ar.filter((n) => !o.alias?.has(n)))])) return 'Arabic name';
    if (!latinMayDecide(firmAr(g), [u.ar])) return undefined;
    const mine = short([...g.en, g.gn?.name]);
    for (const k of short([u.en, dropUnitWord(u.en, u.ar), ...gs.flatMap((o) => [...o.en, o.gn?.name])])) if (mine.has(k)) return 'Latin consonants';
    return undefined;
  };
  // One of the two can have an Arabic name only and the other a Latin name only (a village of Wikidata with no
  // English label beside a row of GeoNames with no Arabic name): the Arabic name spells the Latin one.
  const spells = (x: G, y: G) => x.ar.some((n) => [...y.en, y.gn?.name].some((l) => l !== undefined && latSkeleton(l).length >= 2 && arSpellsLatin(n, l)));
  const likeNear = (a: G, b: G): 'Arabic name' | 'Latin consonants' | 'Arabic name that spells the Latin name' | undefined => {
    if (arAgree(a.ar, b.ar)) return 'Arabic name';
    if (!latinMayDecide(firmAr(a), firmAr(b))) return undefined;
    const mine = short([...a.en, a.gn?.name]);
    for (const k of short([...b.en, b.gn?.name])) if (mine.has(k)) return 'Latin consonants';
    if ((!a.ar.length && !b.en.length && !b.gn && spells(b, a)) || (!b.ar.length && !a.en.length && !a.gn && spells(a, b))) return 'Arabic name that spells the Latin name';
    return undefined;
  };
  const free = new Map<string, G[]>();
  for (const g of entries) {
    if (g.role || g.osm || g.lat === undefined || !settledish(g) || isOldEntry(g)) continue;
    const unit = around(g, inUnits).find((o) => km(g.lat!, g.lon!, o.g.lat!, o.g.lon!) <= 1 && o.u.parent === (g.loc?.district ?? o.u.parent) && like(g, o.g)
      && (!g.q || !firstEntity(o.u.id, merged.get(o.u.id) ?? []) || twiceInWikidata(o.u, firstEntity(o.u.id, merged.get(o.u.id) ?? [])!, g)));
    if (unit) {
      logJoin(`entry and entry of a unit, ${like(g, unit.g)}, 1 km`, g, { id: unit.u.id, en: unit.g.en[0] ?? unit.g.gn?.name ?? unit.u.en, ar: unit.g.ar[0] ?? '' }, km(g.lat!, g.lon!, unit.g.lat!, unit.g.lon!));
      join_(unit.u, g, 'unit'); bump('joined: an entry and a unit by a like name within 1 km of an entry of the unit'); continue;
    }
    const nearUnit = around(g, unitPoints).map((o) => ({ ...o, d: km(g.lat!, g.lon!, o.lat, o.lon) })).filter((o) => o.d <= NEAR_KM && likeUnitNear(g, o.u)
      && (!g.q || !firstEntity(o.u.id, merged.get(o.u.id) ?? []) || twiceInWikidata(o.u, firstEntity(o.u.id, merged.get(o.u.id) ?? [])!, g))).sort((a, b) => a.d - b.d)[0];
    if (nearUnit) {
      logJoin(`entry and unit, ${likeUnitNear(g, nearUnit.u)}, 300 m`, g, { id: nearUnit.u.id, en: nearUnit.u.en, ar: nearUnit.u.ar }, nearUnit.d);
      join_(nearUnit.u, g, 'unit'); bump('joined: an entry and a unit by a like name within 300 m of a point of the unit'); continue;
    }
    // Two entities of Wikidata stay two records: each has its own articles.
    const twin = around(g, free).find((o) => !(o.q && g.q) && ((km(g.lat!, g.lon!, o.lat!, o.lon!) <= 0.5 && like(g, o)) || (km(g.lat!, g.lon!, o.lat!, o.lon!) <= NEAR_KM && likeNear(g, o))));
    if (twin) {
      logJoin(`two entries, ${like(g, twin) ?? likeNear(g, twin)}, ${like(g, twin) ? '500 m' : '300 m'}`, g, sideOf(twin), km(g.lat!, g.lon!, twin.lat!, twin.lon!));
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
  // A city or a town of Wikidata and a row of GeoNames with the same Arabic name within 3 km are one place: the
  // point of a city can be far from its centre. The rule for rows and entries above has the same reach, and it
  // passes over an entity that Wikidata also types as a district ("El Shorouk").
  for (const c of [...free.values()].flat()) {
    if (!c.q || c.role || !['city', 'town'].includes(settledKind(c) ?? '')) continue;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const r of [...(free.get(`${Math.round(c.lat! * 50) + i}|${Math.round(c.lon! * 50) + j}`) ?? [])]) {
      if (r === c || r.q || r.role || !r.gn || km(c.lat!, c.lon!, r.lat!, r.lon!) > 3 || !arAgree(mainArabic(c), r.ar)) continue;
      logJoin('city of Wikidata and row of GeoNames, Arabic name, 3 km', r, sideOf(c), km(c.lat!, c.lon!, r.lat!, r.lon!));
      c.also = [...(c.also ?? []), r, ...(r.also ?? [])];
      r.also = undefined;
      r.role = 'same';
      const cell = free.get(cellOf(r))!;
      cell.splice(cell.indexOf(r), 1);
      bump('joined: a city of Wikidata and a GeoNames row with the same Arabic name within 3 km');
    }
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
  // The list wrote a note into the name: the record keeps the wording of the list, and the page shows it.
  if (u.arListed) { x.arList = u.arListed; x.listNote = true; bump('Arabic name of the list: a note of the list is taken out of the name, and the page shows the wording of the list'); }
  const key = arKey(u.ar);
  if (names.list.some((n) => n.lang === 'ar' && arKey(n.t) === key)) { bump('Arabic name of the list: another source has it with its spaces'); return; }
  const spaced = spacer.space(u.ar, u.en);
  if (spaced) { x.arList ??= u.ar; flags.push('ar-spaced'); bump('Arabic name of the list: spaces put back by the museum'); }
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
  /** The index of the source that states the unit of `located_in`, when it is not the first source. */
  parentSrc?: number;
  /** The settled places that a statement of Wikidata names as the place of this one, and the index of that source. */
  partOfQ?: string[]; sWd?: number;
  /** A wide land: the units that its source names, and no other. */
  statedUnits?: string[];
  alsoIn?: EntityNote['alsoIn'];
  /** A quarter that Wikidata also types as a city or a town. */
  wasCity?: boolean;
  /** The value of the tag "place" of a node of OpenStreetMap. */
  osmPlace?: string;
  /** The point is shown and used for nothing: no river position, no neighbour. */
  noPos?: boolean;
  /** The governorate is the one that Wikidata states for this entity (a town, a district), which the statement of the place names. */
  govVia?: string;
};
const drafts: Draft[] = [];
/** The record of each entity of Wikidata, to link a place with the town that its source names. */
const draftOfQ = new Map<string, Draft>();
const pushDraft = (d: Draft, gs: G[]): void => { drafts.push(d); for (const g of gs) for (const x of [g, ...(g.also ?? [])]) if (x.q && !draftOfQ.has(x.q)) draftOfQ.set(x.q, d); };

const SRC = {
  oad: (u: Unit): Src => ({ id: 'source/open-admin-data', loc: u.id, url: u.url, at: AT }),
  wd: (q: string): Src => ({ id: 'source/wikidata', loc: q, url: `https://www.wikidata.org/wiki/${q}`, at: AT }),
  gn: (r: Gn): Src => ({ id: 'source/geonames', loc: r.id, url: `https://www.geonames.org/${r.id}`, at: AT }),
  osm: (id: string): Src => ({ id: 'source/openstreetmap', loc: id, url: `https://www.openstreetmap.org/${id}`, at: OSM_AT }),
  pl: (id: string): Src => ({ id: 'source/pleiades', loc: id, url: `https://pleiades.stoa.org/places/${id}`, at: AT }),
  gb: (district: string): Src => ({ id: 'source/geoboundaries', loc: `EGY ADM2, ${district}`, url: 'https://www.geoboundaries.org/', at: AT }),
};

class Names {
  list: Name[] = [];
  seen = new Set<string>();
  private label: string;
  /** Names that a note of schema/place-notes.json takes away (`dropNames`). */
  private drop: Set<string>;
  constructor(label: string, list?: Name[], drop?: string[]) {
    this.label = label;
    this.drop = new Set(drop ?? []);
    this.seen.add(`en|${label}`);
    if (list) { this.list = list; for (const n of list) this.seen.add(`${n.lang}|${n.t}`); }
  }
  add(t: string | undefined, lang: string, s: number, type?: string): void {
    const text = (t ?? '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 90 || this.drop.has(text)) return;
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

const measures = readMeasures();
/** The dated counts of the inhabitants, the newest first. */
const countsOf = (e: WdEntity): Count[] => (e.c.P1082 ?? []).map((x) => ({ n: val<number>(x), y: dateFromWikidata(quals(x).P585 as WdTime | undefined)?.y }))
  .filter((x): x is Count => typeof x.n === 'number' && x.y !== undefined).sort((a, b) => b.y - a.y);
function wdFacts(e: WdEntity, s: number): Fact[] {
  const facts: Fact[] = [];
  const pops = countsOf(e);
  if (pops.length) facts.push({ k: 'population', v: pops[0]!.n, at: String(pops[0]!.y), s });
  // Elevation and area come with their own units (decision D182); a place has no height or length of its own.
  for (const f of measureFacts(measures.get(e.q), 'place', e.q)) if (f.k === 'elevation' || f.k === 'area') facts.push({ ...f, s });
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
    // "Markas of Egypt", "Markas (administrative territorial entity) of Egypt": the kind of unit and no more.
    && !/^mark[ae][sz](?: \([^)]*\))? (?:of|in) egypt$/i.test(e.den)
    ? e.den.charAt(0).toUpperCase() + e.den.slice(1) : undefined;
const impOf = (e: WdEntity | undefined): 1 | 2 | 3 => (e?.sl.en && e.nsl >= 15 ? 1 : e?.sl.en || e?.sl.ar ? 2 : 3);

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

/**
 * A slip of the keyboard is not a name. An Arabic name of a GeoNames row that does not spell the Latin name of
 * the row, and is one or two letters from a name of the record that does, is not shown.
 */
function dropSlips(names: Names, gs: G[]): void {
  for (const g of gs) {
    if (!g.gn || g.sGn === undefined) continue;
    const right = names.list.filter((n) => n.lang === 'ar' && arSpellsLatin(n.t, g.gn!.name));
    for (const n of [...names.list]) {
      if (n.lang !== 'ar' || n.s !== g.sGn || arSpellsLatin(n.t, g.gn.name) || !right.some((r) => arSlip(n.t, r.t))) continue;
      const i = names.list.indexOf(n);
      const wasFirst = names.list.findIndex((m) => m.lang === 'ar') === i;
      names.list.splice(i, 1);
      const first = names.list.find((m) => m.lang === 'ar');
      if (wasFirst && first?.type === 'variant') delete first.type;
      leave('GeoNames: an Arabic name that is a slip of the keyboard for a name of the record, not shown', `${g.gn.id} ${g.gn.name} | ${n.t} | ${right.map((r) => r.t).join(' / ')}`);
    }
  }
}

/**
 * A name that calls the place a markaz, a qism or a governorate does not stay on the record of a village, a city,
 * a quarter or an oasis ("مركز بيلا" on Abshan, "محافظة الفيوم" on the city of Faiyum): it is the name of the unit,
 * which has its own page. The name of the administrative list for its own unit stays ("قسم أول العريش"), and so
 * does a name of a record whose label holds the word ("Qism Awwal Fāqūs").
 */
function dropUnitNames(names: Names, label: string, src: Src[]): void {
  if (namesAUnit(label)) return;
  const own = (n: Name) => n.s !== undefined && src[n.s]?.id === 'source/open-admin-data';
  for (const n of [...names.list]) {
    if (own(n) || !namesAUnit(n.t)) continue;
    const i = names.list.indexOf(n);
    const wasFirst = names.list.findIndex((m) => m.lang === n.lang) === i;
    names.list.splice(i, 1);
    const first = names.list.find((m) => m.lang === n.lang);
    if (wasFirst && n.lang === 'ar' && first?.type === 'variant') delete first.type;
    // The only Arabic name of the record ("قسم مينا البصل" on Mīnā al Başal): the name in it stays, without the word.
    const rest = n.t.replace(/^\S+\s+/, '');
    if (n.lang === 'ar' && !first && arSpellsLatin(rest, label)) { names.list.splice(i, 0, { ...n, t: rest }); bump('the only Arabic name of a record calls it a markaz or a qism: shown without the word'); continue; }
    leave('a name that calls the place a markaz, a qism or a governorate, on another kind of record: not shown', `${label} | ${n.t}`);
  }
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
  // The point: the one of Wikidata (the seat of the governorate), named as its source; else the point of the list.
  const point = main?.lat !== undefined ? main : undefined;
  const gs_ = pointSource(point);
  if (point && gs_ !== undefined && gs_ > 0) x.gs = gs_;
  pushDraft({
    cls: 'place', shard: 'admin', keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind: 'governorate', names: names.list,
    desc: descOf(main?.e), lat: point?.lat ?? u.lat, lon: point?.lon ?? u.lon, geop: point ? 'approx' : 'centroid', gov: u.id, facts, ext, x, src,
    imp: 1, flags: [], rank: 0, rel: [],
  }, gs);
}

// Shiyakhas: the cities, villages and quarters of the administrative list.
const unitsOf = new Map<string, Unit[]>();
for (const u of units) unitsOf.set(u.parent!, [...(unitsOf.get(u.parent!) ?? []), u]);
for (const u of units) {
  const gs = (merged.get(u.id) ?? []).sort((a, b) => scoreOf(b) - scoreOf(a));
  const main = gs[0];
  const parent = unitById.get(u.parent!)!;
  const ptype = districtType(parent.ar);
  const saysCity = /^مدين[ةه]/.test(u.ar);
  const byHand = placeNotes[u.id];
  // A qism of a city is a small land of quarters. A qism of the desert (Siwa, Saint Catherine) is a wide land of
  // settlements: its units are not quarters.
  const wide = diagonalKm(u.parent) > 30;
  // A unit of a qism of a city that Wikidata types as a city because an ancient town stood there ("Karnak" in
  // the qism of Luxor): the type of the old place is not the kind of the unit of today.
  const oldInCity = (ptype === 'qism' || ptype === 'new-city') && !wide && !saysCity && gs.some((g) => isOldPlace(g) && ['city', 'town'].includes(settledKind(g) ?? ''));
  if (oldInCity) leave('unit of a qism of a city that Wikidata types as a city for the ancient town: a quarter', `${u.id} ${u.ar} | ${gs.map((g) => `${g.q} ${g.en[0] ?? ''}`).join(', ')}`);
  // The town that gave its district its name, which Wikidata types as the district: a city where the
  // description of Wikidata says so, else a town.
  const seat = gs.find((g) => g.town);
  const fromWd = oldInCity ? undefined : gs.map(settledKind).find((k) => k && k !== 'settlement') ?? (seat ? (saysCity || /\bcity\b/i.test(seat.e?.den ?? '') ? 'city' : 'town') : undefined);
  const byName = /^بحير[ةه]/.test(u.ar) ? 'lake' : /^خارج\s?الزمام/.test(u.ar) ? 'region' : undefined;
  // The name of the unit without the word for the unit, and the units beside it in its district.
  const bareCore = arCore(u.ar.replace(/^(?:مدين[ةه]|قسم|ح[يى])\s+/, ''));
  const beside = (unitsOf.get(u.parent!) ?? []).length - 1;
  const namesake = bareCore === districtBase(parent.ar).core;
  // "مدينة العمال" in the qism of Imbaba: a quarter of a great city that is called a "city" (Workers' City), not
  // a city of the list. The word is a part of its name.
  const cityQuarter = saysCity && ptype === 'qism' && !wide && beside > 0 && !namesake && !fromWd;
  if (cityQuarter) leave('unit named "city of …" among the quarters of a qism of a great city: a quarter', `${u.id} ${u.ar} | ${u.en} | in ${parent.ar}`);
  const kind = byHand?.kind ?? byName ?? fromWd ?? (saysCity && !cityQuarter ? 'city' : ptype === 'markaz' ? 'village' : (ptype === 'qism' || ptype === 'new-city') && !wide ? 'quarter' : 'settlement');
  // The label. The name of the list is the name of the unit of today. The title of the English article replaces
  // it when it is a spelling of the same name ("Sohag" for "Suhag"), or when the place is well known under
  // another name in English ("Rosetta" for "Rashid"). An ancient name does not replace it: the village of Sakha
  // is not "Xois".
  // The word for the unit ("Madinet", "Qism", "Hayy") is not a part of the name. It stays for a quarter that is
  // called a city, and for a section that bears the name of the city of its district beside other sections
  // ("Qism El-Mansoura" in the second qism of Mansoura): the city is another record.
  const keepWord = cityQuarter || (/^قسم\s/.test(u.ar) && namesake && beside > 0);
  const listName = tidyLabel(keepWord ? u.en : dropUnitWord(u.en, u.ar));
  if (listName !== tidyLabel(u.en)) bump('unit: the word for the unit (Madinet, Qism, Hayy) is not in the label');
  const dropped = new Set(gs.flatMap((g) => g.note?.dropNames ?? []));
  const title = [wdTitle(main?.e)].find((t) => t && !dropped.has(t));
  // Arabic has no letter p: the list writes "Paris" for باريس, which the article calls "Baris".
  const noP = (t: string) => latSkeleton(t).replace(/p/g, 'b');
  // The list can write a short form of the name of a seat ("Salsil" for Mit Salsil): the title has the whole name.
  const sameName = title !== undefined && (noP(title) === noP(listName) || (main !== undefined && isSeatOfList(main, u) && noP(listName).length >= 3 && noP(title).endsWith(noP(listName))));
  const oldByWords = /^(?:ancient|archaeological)\b/i.test(main?.e?.den ?? '');
  // "New Aswan" is the English for "Aswan El Gedida": the title, or the English label of an entity that has no
  // English article ("New Tushka"), is the name of the list, translated.
  const english = title ?? (main?.e?.en && !dropped.has(main.e.en) ? main.e.en : undefined);
  const translated = english !== undefined && translatesNew(english, listName) && arAgree(mainArabic(main!), unitNameParts(u.ar)) ? english : undefined;
  if (translated) bump('unit: the English name ("New …") translates the name of the list');
  let label = translated ?? (title && (sameName || (main!.e!.nsl >= 15 && !gs.some(isOldPlace) && !oldByWords)) ? title : listName);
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
  dropSlips(names, gs);
  dropUnitNames(names, label, src);
  names.add(u.en, 'en', 0, 'official');
  const point = gs.find((g) => g.lat !== undefined && sameByHand(u.id, g))
    // The city of the list: its point in the list can be the middle of a wide district; the point of Wikidata is the town.
    ?? gs.find((g) => g.lat !== undefined && isCityOfList(g, u))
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
  pushDraft({
    cls: 'place', shard: 'admin', keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind, names: names.list,
    desc: byHand?.desc ?? (byHand?.note || main?.note?.noDesc || (oldByWords && !sameName) || (several && uDesc && saysOneCountryOnly(uDesc, several.labels)) ? undefined : fits(uDesc, u.gov)), lat: point?.lat ?? u.lat, lon: point?.lon ?? u.lon, geop: 'approx', gov: u.gov, dist: u.parent, unitId: u.id,
    parentUnit: u.parent, facts, ext, x, src, imp: gs.length ? impOf(main?.e) : 3, flags, rank: 2 + (main?.e?.sl.en ? 0 : 1), rel: [], wasCity: kind === 'quarter' && gs.some(typedCity),
  }, gs);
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
// A wide land lies in no one unit (decision D124): a desert, a region, a river or a canal; and a lake, a
// depression, a plain or a peninsula for which the source gives an area of 100 km² or more (Lake Manzala, the
// Qattara Depression). A cape ("Ra's …") and a pond are not wide.
// A sea, a gulf, a strait and a delta are wide in the same way.
const WIDE_LAND_KINDS = new Set(['river', 'canal', 'road', 'region', 'desert', 'sea', 'gulf', 'strait', 'delta']);
const WIDE_BY_AREA = new Set(['lake', 'depression', 'plain', 'peninsula']);
const WIDE_AREA_KM2 = 100;
const what = (g: G): string => `${g.key} ${g.en[0] ?? ''} | ${g.ar[0] ?? ''} | ${g.kinds.join(',')} ${g.gn?.fc ?? ''} ${g.osm?.place ?? ''}`;
for (const g of entries) {
  if (g.role) continue;
  if (g.note?.skip) { leave('left out: a hand-written rule (schema/place-notes.json)', what(g)); continue; }
  const settled = settledKind(g);
  let kind: string | undefined = settled && settled !== 'settlement' ? settled : undefined;
  // An ancient city or an archaeological site that Wikidata also types as a city or a settlement: with no
  // population figure and no populated place of GeoNames, it is the old place (Pelusium, Taposiris Magna).
  const lives = Boolean(g.e?.c.P1082?.length) || Boolean(g.st?.population) || Boolean(g.gn && g.gn.fc.startsWith('P.') && !['P.PPLQ', 'P.PPLH', 'P.PPLW'].includes(g.gn.fc));
  // The same holds for a settlement for which Wikidata states an identifier of Pleiades (a gazetteer of the
  // ancient world), or which its description calls ancient ("Town of Ancient Egypt", "3rd-century BC village").
  const den = g.e?.den ?? '';
  const oldByWords = /\bancient\b|\bcentur(?:y|ies) BCE?\b/i.test(den);
  const old = isOldPlace(g) || oldByWords || Boolean(g.e && first<string>(g.e, 'P1584'));
  if (settled && old && (!lives || /^(?:ancient|archaeological)\b/i.test(den))) {
    kind = g.kinds.includes('ancient-city') || (!g.kinds.includes('former-settlement') && (g.kinds.includes('city') || /\b(?:city|capital)\b/i.test(den))) ? 'ancient-city' : g.kinds.includes('former-settlement') ? 'former-settlement' : 'ancient-place';
    if (!isOldPlace(g)) bump('own record: an old place by the identifier of Pleiades or by the words of the description, not a settlement of today');
  }
  // A bay that Wikidata also types as a resort town or a quarter ("Naama Bay", "Sharm el-Naqa"): the name is
  // the name of the water. Without the word in its name or description it is a quarter of the resort ("Old Sharm").
  if (g.kinds.includes('bay') && (kind === 'town' || kind === 'quarter' || settled === 'settlement')) {
    kind = /\b(?:bay|bight|dive site)\b/i.test(`${g.e?.en ?? ''} ${den}`) ? 'bay' : 'quarter';
    bump(`own record: a bay that Wikidata also types as a resort town: ${kind}`);
  }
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
  // Wikidata types it as a settlement or a village, and describes it as one that is no more: "Medieval port on
  // the west coast of the Red Sea" (Aydhab), "Abandoned village in the Egyptian depression of el-Kharga".
  if (kind && ['settlement', 'village', 'hamlet', 'town'].includes(kind) && /^(?:medieval|abandoned|ruined|deserted)\b/i.test(g.e?.den ?? '')) { kind = 'former-settlement'; bump('kind: Wikidata describes the settlement as medieval or abandoned: a former settlement'); }
  // A "former place" that is an archaeological site (a mine of the pharaohs) is an ancient place, not a former settlement.
  if (kind === 'former-settlement' && g.e && ids(g.e, 'P31').includes('Q839954')) kind = 'ancient-place';
  // OpenStreetMap alone calls it a city or a town, and its name calls it an ezba: a hamlet.
  if (g.osm && (kind === 'city' || kind === 'town') && g.ar.some(namesAHamlet)) kind = 'hamlet';
  // OpenStreetMap alone calls it a city or a town. Every town of Egypt is in the administrative list, in
  // GeoNames or in Wikidata: the rank of one map editor is not enough, and the record is a settlement.
  if (g.osm && !g.q && !g.gn && (kind === 'city' || kind === 'town')) { kind = 'settlement'; bump('OpenStreetMap alone calls it a city or a town: kept as a settlement'); }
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
  // a unit of the list places it (decision D119).
  const beyond = g.lat !== undefined && !loc && (Boolean(several) || beyondLandBorder(g.lat, g.lon!, divisions));
  // Position: the point, or the district or governorate that Wikidata names as its unit.
  let gov = loc?.governorate;
  let dist = loc?.district;
  let doubtfulPoint = false;
  let byPosition = Boolean(loc);
  // The point says one governorate and the statement of Wikidata says another (decision D123). The statement
  // stands when a district of the stated governorate is within 50 km of the point (a point of Wikidata farther
  // than that was taken away before the units were matched). The district of the polygon belongs to the other
  // governorate, so the place gets the district that the statement names, or the governorate alone.
  const sg = statedGovOf(g);
  const stated = sg?.gov;
  // The district of the list that the statement of the entity names itself.
  const ownDist = g.q ? g.parents.map(statedDistrict).find(Boolean) : undefined;
  let govVia: string | undefined;
  if (loc && gov && stated && stated !== gov && g.lat !== undefined) {
    const near = kmToGov(g.lat, g.lon!, stated);
    if (near <= 50) {
      leave('the point and the statement of Wikidata name two governorates: the statement stands', `${what(g)} | point ${gov}, stated ${stated}${sg!.via ? ` (by the statement of ${sg!.via})` : ''}, ${near.toFixed(1)} km`);
      gov = stated; dist = ownDist && govOfDistrict(ownDist) === stated ? ownDist : undefined; byPosition = false;
      if (!dist) govVia = sg!.via;
      if (near > 10) doubtfulPoint = true;
    } else {
      leave('the point and the statement of Wikidata name two governorates: the point stands', `${what(g)} | point ${gov}, stated ${stated}, ${near.toFixed(1)} km`);
      doubtfulPoint = true;
    }
  } else if (loc && gov && ownDist && dist !== ownDist && govOfDistrict(ownDist) === gov && !loc.snapped && g.lat !== undefined) {
    // The point lies in one district, and the statement names another district of the same governorate. Within
    // 10 km of the stated district the point is a rough one ("Mit Salsil", whose point of Wikidata is given in
    // whole minutes), and the statement stands. Farther than that the two do not agree, and the museum cannot
    // tell which is right: the statement is wrong for "Tell el-Balamun" (34 km), the point is wrong for
    // "Al-Nasiriya" of al-ʿAyyat (36 km), and the polygon is wrong for the town of Baris (110 km). The
    // governorate, on which both agree, is the unit then (decision D123).
    const off = kmToDistrict(g.lat, g.lon!, ownDist, divisions);
    if (off <= 10) {
      leave('the point lies in one district and the statement of Wikidata names another district of the governorate, within 10 km: the statement stands', `${what(g)} | point ${dist}, stated ${ownDist}, ${off.toFixed(1)} km`);
      dist = ownDist; byPosition = false;
    } else {
      leave('the point lies in one district and the statement of Wikidata names another district of the governorate, farther than 10 km: the governorate only', `${what(g)} | point ${dist}, stated ${ownDist}, ${off.toFixed(1)} km`);
      const viaQ = g.parents.find((p) => statedDistrict(p) === ownDist);
      if (viaQ && byQ.get(viaQ)?.parents.some((pp) => govOfQ.get(pp) === gov)) govVia = viaQ;
      dist = undefined; byPosition = false; doubtfulPoint = true;
    }
  }
  // A statement that names a town ("Alexandria") says that the place is a part of that town. The district of the
  // place comes from its own point, never from the point of the town.
  const partOfQ = g.parents.filter((p) => { const o = byQ.get(p); return Boolean(o && o !== g && o.role !== 'district' && o.role !== 'gov' && !o.district && settledKind(o)); });
  let govFromTown = false;
  if (!loc && !inSudan && beyond) {
    // Only the unit that the statement names itself: a district or a governorate of the list.
    dist = g.parents.map((p) => districtOfQ.get(p)).find(Boolean);
    gov = dist ? govOfDistrict(dist) : g.parents.map((p) => govOfQ.get(p)).find(Boolean);
    trace(g, `own place: the point is beyond a land border or outside the polygons (several countries: ${Boolean(several)}); stated district ${dist}, stated governorate ${gov}`);
  } else if (!loc && !inSudan) {
    // No point that the museum can use. The unit that the statement names: a district or a governorate of the
    // list; or the governorate that Wikidata states for the town or the district that the statement names.
    dist = ownDist;
    gov = dist ? govOfDistrict(dist) : stated;
    if (!dist && gov) govVia = sg!.via;
    if (!gov) {
      // The town that the statement names is a unit of the list, or has a point: the museum then knows the
      // governorate (for the reach and the lists), and states no unit that no source states.
      const townGov = (p: string) => { const o = byQ.get(p); return o && (settledKind(o) || hasKind(o, 'district')) ? (o.unit ? unitById.get(o.unit)?.gov : undefined) ?? o.loc?.governorate : undefined; };
      gov = g.parents.map(townGov).find(Boolean); govFromTown = Boolean(gov);
    }
  }
  // Neutral cases. A settlement of the years of Israeli rule in Sinai is a former settlement. A place that is
  // known from the Bible is a place named in scripture: its point is a proposal, not a fact of the ground.
  let ownDesc: string | undefined;
  const flags: string[] = [];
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
  // A wide land (a desert, a region, a river, a canal, a lake, a peninsula, a depression, a plain) lies in no one
  // unit: the museum computes none for it, and names only the units that its source names (decision D124).
  const size = g.e ? measureFacts(measures.get(g.e.q), 'place', g.e.q).find((f) => f.k === 'area') : undefined;
  const area = size?.u === 'km²' ? Number(size.v) : undefined;
  const wide = WIDE_LAND_KINDS.has(kind) || Boolean(g.note?.noPoint) || g.kinds.some((k) => k === 'desert' || k === 'region') || (WIDE_BY_AREA.has(kind) && typeof area === 'number' && area >= WIDE_AREA_KM2);
  let nearestDistrict: string | undefined;
  if (g.lat !== undefined && !loc && inEgypt && !gov && !beyond && !wide) {
    const nearest = dists.map((u) => ({ u, d: km(g.lat!, g.lon!, u.lat, u.lon) })).sort((a, b) => a.d - b.d)[0]!;
    // An island of the Red Sea can be far from the centre of its wide district.
    if (nearest.d <= (wdEgypt ? 400 : 150)) { gov = nearest.u.gov; parentUnit = gov; nearestDistrict = nearest.u.id; trace(g, `own place: outside every district; the governorate of the nearest district centre, ${nearest.u.id}, ${nearest.d.toFixed(0)} km`); }
    else if (wdEgypt && !(g.e && ids(g.e, 'P17').length > 1)) { leave('left out: its source names Egypt, but its point is far from Egypt', what(g)); continue; }
  }
  // A wide land abroad (the Levant) for which Wikidata gives no usable point, a pair of whole degrees: it is a record
  // without a point, on the same condition as every place abroad. (The Red Sea, which has Egypt among its countries,
  // is a record already by the rule of the wide lands.)
  const wideAbroad = wide && g.lat === undefined && !gov && Boolean(g.e) && !wdEgypt && !g.note?.inEgypt;
  const abroad = wideAbroad || (g.lat !== undefined && !loc && !gov && !(wide && wdEgypt && !beyond && !several));
  if (abroad && !(g.e?.en && (g.e.sl.en || g.e.sl.ar))) { leave('left out: outside Egypt, with no article', what(g)); continue; }
  if (abroad) {
    // A place abroad is a record only when Egypt's story needs it: an entity of another class names it as its
    // place, or it is a well-known place inside the frame of the museum's map.
    const linked = Boolean(g.q && referenced.has(g.q));
    const nearby = g.lat !== undefined && g.lat >= 20.3 && g.lat <= 33.2 && g.lon! >= 22.65 && g.lon! <= 38.85 && (g.e?.nsl ?? 0) >= 10;
    if (!linked && !nearby && !g.note?.keep) { leave('left out: outside Egypt, and no entity of another class names it as its place', what(g)); continue; }
  }
  // A nome with no point stays: it is a land of ancient Egypt, and the record says which.
  if (!abroad && !gov && !g.note?.inEgypt && kind !== 'nome' && !(wide && (loc || wdEgypt))) { leave('left out: no point and no unit that the administrative list has', what(g)); continue; }
  // A nome is not placed in the district of its point: the governorate of the point is named, no more.
  let wideByPosition: string | undefined;
  if (kind === 'nome' && gov && parentUnit !== gov) { if (byPosition && dist && parentUnit === dist) wideByPosition = dist; parentUnit = gov; dist = undefined; }
  let statedUnits: string[] | undefined;
  if (wide && !abroad) {
    const ds = [...new Set(g.parents.map((p) => districtOfQ.get(p)).filter((d): d is string => Boolean(d)))];
    const gvs = [...new Set(g.parents.map((p) => govOfQ.get(p)).filter((d): d is string => Boolean(d)))];
    statedUnits = [...gvs, ...ds.filter((d) => !gvs.includes(govOfDistrict(d)))];
    const all = [...new Set([...gvs, ...ds.map(govOfDistrict)])];
    gov = all.length === 1 ? all[0] : undefined;
    dist = undefined; parentUnit = undefined; byPosition = false; govFromTown = false;
    bump(statedUnits.length ? 'wide land: placed in the units that its source names' : 'wide land: its source names no unit of the list, and the museum computes none');
  }
  // The governorate was read from the town that the statement names: the record is a part of the town, and the
  // museum states no unit that the source does not state.
  if (govFromTown && parentUnit === gov) parentUnit = undefined;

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
  // A node that OpenStreetMap alone has, named with a number, a code or the word "Unknown" ("1", "73", "B1"):
  // a mark on a map of plots, not a name that a visitor looks for (decision D128).
  if (g.osm && !g.q && !g.gn && isCodeName(label)) { leave('left out: a node of OpenStreetMap whose name is a number, a code or "Unknown"', what(g)); continue; }
  if (loc?.snapped) flags.push('snapped');
  // The point and the unit that the source states do not agree, and the museum cannot tell which is right: the
  // page says so beside the point.
  if (doubtfulPoint || g.held) flags.push('doubtful-position');
  if (g.held) bump('own record with a point that is far from the governorate that its source states: shown as a rough position, nothing computed from it');

  const src: Src[] = [];
  const names = new Names(label);
  const ext: Record<string, string> = {};
  const x: Record<string, unknown> = {};
  const facts: Fact[] = [];
  fromEntries([g, ...(g.also ?? [])], label, src, names, ext, x, facts);
  dropSlips(names, [g, ...(g.also ?? [])]);
  dropUnitNames(names, label, src);
  if (g.note?.label && g.note.labelSource) {
    // The page lists a source once: what the rule says about the label goes to the entry that is there already.
    const ls = g.note.labelSource;
    const at = src.findIndex((r) => r.id === ls.id && r.loc === ls.loc);
    if (at < 0) x.ls = src.push(ls) - 1;
    else { x.ls = at; if (ls.note) src[at] = { ...src[at]!, note: ls.note }; }
  }
  // A place outside Egypt carries no picture of Wikidata: a photograph of the news of today is not the museum's choice.
  if (abroad) delete x.p18;
  if (several && !israeli && g.sWd !== undefined) { facts.push({ k: 'note', v: several.note, s: g.sWd }); bump('place for which Wikidata names two or more countries: a note says which'); }
  const gs_ = pointSource(g);
  if ((g.lat !== undefined || g.held) && gs_ !== undefined && gs_ > 0) x.gs = gs_;
  if (gov) x.gov = gov;
  if (dist) x.dist = dist;
  // The height of a river in Wikidata is the height of its source: not a fact of the river in Egypt.
  const kept = kind === 'river' ? facts.filter((f) => f.k !== 'elevation') : facts;
  const shard = g.osm ? 'osm' : abroad ? 'world' : 'gazetteer';
  const wdDesc = several && descOf(g.e) && saysOneCountryOnly(descOf(g.e)!, several.labels) ? undefined : descOf(g.e);
  const desc = ownDesc ?? (g.note?.noDesc ? undefined : gov ? fits(wdDesc, gov) : wdDesc);
  pushDraft({
    cls: 'place', shard, keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind, names: names.list, desc,
    lat: g.lat ?? g.held?.lat, lon: g.lon ?? g.held?.lon, geop: g.lat !== undefined || g.held ? 'approx' : undefined, gov, dist, parentUnit, facts: kept, ext, x, src,
    imp: impOf(g.e), flags, rank: 4 + (g.e?.sl.en ? 0 : g.e ? 1 : 2), rel: [], noPos: Boolean(g.held), wasCity: kind === 'quarter' && typedCity(g), ...(g.osm?.place ? { osmPlace: g.osm.place } : {}),
    // The unit was computed from the point: with the polygons, or (outside every polygon) as the governorate of the nearest district.
    byPosition: (byPosition && Boolean(dist) && parentUnit === dist) || Boolean(wideByPosition) || (Boolean(nearestDistrict) && parentUnit === gov),
    posUnit: wideByPosition ?? (nearestDistrict && parentUnit === gov ? nearestDistrict : undefined),
    partOfQ: partOfQ.length && !abroad ? partOfQ : undefined, sWd: g.sWd, statedUnits, alsoIn: g.note?.alsoIn, govVia: govVia && parentUnit === gov ? govVia : undefined,
  }, [g]);
  g.role = 'own';
}

// Places abroad that the story of Egypt needs and of which the harvest kept the label only (Damascus, Jerusalem,
// Mecca, Constantinople): the rows of schema/label-records.json. They have no point.
const everyLabel = (labelFile ??= wdLabels());
for (const { e, cls, kind } of labelOnly(labelRecords(), everyLabel, storedIds, new Map(), keepRules(everyLabel))) {
  if (cls !== 'place') continue;
  const names = new Names(e.en!);
  names.add(e.ar, 'ar', 0);
  pushDraft({
    cls: 'place', shard: 'world', keys: [`wikidata:${e.q}`], label: e.en!, kind, names: names.list, desc: descOf(e),
    facts: [], ext: { wikidata: e.q }, x: {}, src: [SRC.wd(e.q)], imp: 2, flags: [], rank: 6, rel: [],
  }, []);
  bump('place abroad from the harvest of labels (schema/label-records.json)');
}

// Districts. A district bears the name of its city, so its label is the kind of district and the English name of
// that city; the spelling of the administrative list stays as a second name.
// A quarter that Wikidata also types as a city ("Helwan", "El-Gamaliya") gives its spelling to the qism of its
// name as before, but the district is not a part of the quarter.
const cityOf = new Map<string, Draft>();
const KIND_ORDER = ['city', 'town', 'quarter'];
for (const d of [...drafts].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.imp - b.imp || a.rank - b.rank)) {
  if (!d.gov || !KIND_ORDER.includes(d.kind) || (d.kind === 'quarter' && !d.wasCity)) continue;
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
  // A rule that moves the district to another governorate names the source that says so: the relation cites it.
  let parentSrc: number | undefined;
  if (dn?.note && dn.noteSource) {
    let at = src.findIndex((y) => y.id === dn.noteSource!.id && y.loc === dn.noteSource!.loc);
    if (at < 0) at = src.push(dn.noteSource) - 1;
    facts.push({ k: 'note', v: dn.note, s: at });
    if (dn.gov) parentSrc = at;
    bump('district with a hand-written note (schema/place-notes.json)');
  }
  // A description of Wikidata is used only when it describes a district: some describe the city of the same name.
  const dDesc = descOf(main?.e);
  pushDraft({
    cls: 'place', shard: 'admin', keys: Object.entries(ext).filter(([k]) => !['enwiki', 'arwiki'].includes(k)).map(([k, v]) => `${k}:${v}`), label, kind: 'district', names: names.list,
    desc: dDesc && /district|markaz|markas|kism|qism|subdivision|division|region/i.test(dDesc) ? fits(dDesc, u.gov) : undefined, lat: u.lat, lon: u.lon, geop: 'centroid', gov: u.gov, dist: u.id, parentUnit: u.gov, facts, ext, x, src,
    imp: 2, flags, rank: 1, rel: [], parentSrc, ...(type === 'qism' && city && ['city', 'town'].includes(city.kind) ? { partOf: city } : {}),
  }, gs);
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
    // A name in Arabic letters is the name of the place in the Arabic of today ("رشيد" for Bolbitine): not an ancient one.
    if (n.t && lang === 'ar') names.add(arPlain(n.t), lang, s);
    else if (n.t && lang && lang !== 'egy' && lang !== 'akk') names.add(n.t, lang, s, 'ancient');
    const old = Boolean(n.lang && PL_LANG[n.lang] && PL_LANG[n.lang] !== 'ar');
    for (const part of n.tr.split(/,\s*/)) {
      const tr = pleiadesText(part, p.types);
      if (!tr || ['fr', 'de', 'it', 'es'].includes(n.lang)) continue;
      // Not names: an abbreviation that the comma cut off ("Mon."), and the mark of a survey ("Isna Site 13").
      if (/^\p{L}{1,4}\.$/u.test(tr) || /\bsites?(?:\s+\d+)?$/i.test(tr)) { bump('Pleiades: an abbreviation alone or the number of a survey site: not a name'); continue; }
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
  // A place that Pleiades puts in modern times only ("1918 to 2000", "New Kalabsha" from 1700): the years are those
  // of the period "modern" or of a map, and say nothing of the age of the place.
  if (p.min >= 1500) return undefined;
  const from = p.min <= -10000 ? 'prehistoric times' : yearText(p.min);
  return p.max >= 1900 ? `from ${from} to modern times` : `${from} to ${yearText(p.max)}`;
}
const WIDE_LAND = new Set(['governorate', 'district', 'nome', 'river', 'canal', 'region', 'desert', 'lake', 'wadi', 'valley', 'depression', 'oasis', 'peninsula', 'plain', 'protected-area', 'bay', 'sea', 'gulf', 'strait', 'delta']);
const OLD_KINDS = new Set(['ancient-city', 'ancient-place', 'former-settlement', 'site', 'scripture-place']);
/** A name of the place of Pleiades is a name of the record: the same consonants in a Latin spelling. */
function plLike(p: Pl, d: Draft): boolean {
  const mine = new Set([d.label, ...d.names.filter((n) => n.lang === 'en' || n.lang.endsWith('-Latn') || n.lang === 'la').map((n) => n.t)].map(latSkeleton).filter((k) => k.length >= 3));
  return [...p.title.split('/'), ...p.names.flatMap((n) => n.tr.split(/,\s*/))].some((t) => mine.has(latSkeleton(t)));
}
const plTitle = (p: Pl) => tidyLabel(pleiadesText(p.title, p.types).replace(/^the\s+(?=[A-Z])/, ''));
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

// The places of Pleiades that are an entity of Wikidata by hand (schema/record-fixes.json, `pleiadesOf`): a monument of the
// Wikidata tool, or a place of this tool. The points of a wide land ("Thebaid") can lie far apart.
const pleiadesJoined = new Map(fixesFile().pleiadesOf.map((row) => [row[2]!, row]));
for (const p of pleiades) {
  const joined = pleiadesJoined.get(p.id);
  const byHand = joined && draftOfQ.get(joined[0]!);
  if (joined) {
    if (joined[3] !== p.title) throw new Error(`schema/record-fixes.json (pleiadesOf) expects the title "${joined[3]}" for ${p.id}; the stored file has "${p.title}"`);
    if (!byHand) { bump('Pleiades: a monument of the Wikidata tool, by schema/record-fixes.json'); continue; }
    // A second entry for a place that has one ("Herakleion" and "Thonis"): the first id stays, and the address of the second leads here.
    if (byHand.ext.pleiades !== p.id) { byHand.ext.pleiades ??= p.id; byHand.keys.push(`pleiades:${p.id}`); }
    bump('Pleiades: joined to a place by schema/record-fixes.json');
  }
  const loc = locate(p.lat, p.lon, divisions);
  if (!loc && !byHand) { bump('Pleiades: outside Egypt'); continue; }
  let known = byHand ?? byPleiades.get(p.id);
  // The Pleiades id that Wikidata states joins the place of Pleiades to the record only when the two points are
  // within 10 km of each other (decision D121): "Abusir" of Lake Mariout bore the id of the Abusir of the pyramids.
  // A wide land (a lake, a nome, a river) has no one point. The point of an ancient place is a proposal: there
  // the same name is enough.
  if (known && !byHand && known.lat !== undefined && !WIDE_LAND.has(known.kind) && km(known.lat, known.lon!, p.lat, p.lon) > 10
    && !(OLD_KINDS.has(known.kind) && plLike(p, known))) {
    leave('a Pleiades id that Wikidata states is not used: more than 10 km apart', `${known.label} ${known.ext.wikidata ?? ''} | Pleiades ${p.id} ${p.title} | ${km(known.lat, known.lon!, p.lat, p.lon).toFixed(0)} km`);
    delete known.ext.pleiades;
    known.keys = known.keys.filter((k) => k !== `pleiades:${p.id}`);
    byPleiades.delete(p.id);
    known = undefined;
  }
  if (!known && !registry.lookup([`pleiades:${p.id}`]) && slugify(plTitle(p)).length >= 4) {
    const twin = sameNameNear(p.lat, p.lon, slugify(plTitle(p)), plTitle(p));
    if (twin && !twin.d) { bump('Pleiades: a monument of another tool has the same name within 2 km'); continue; }
    if (twin?.d && !twin.d.ext.pleiades) { known = twin.d; known.ext.pleiades = p.id; known.keys.push(`pleiades:${p.id}`); bump('Pleiades: joined to a place by the same name within 2 km'); }
  }
  if (known) {
    const s = known.src.push(SRC.pl(p.id)) - 1;
    const names = new Names(known.label, known.names, entityNotes[known.ext.wikidata ?? '']?.dropNames);
    names.add(plTitle(p), 'en', s);
    pleiadesNames(p, names, s);
    const a = attested(p);
    if (a && (known.ext.pleiades === p.id || !known.facts.some((f) => f.k === 'attested'))) known.facts.push({ k: 'attested', v: a, s });
    bump('Pleiades: ancient names added to a place');
    continue;
  }
  if (!loc) continue;
  if (registry.lookup([`pleiades:${p.id}`])) { bump('Pleiades: another tool keeps this place'); continue; }
  const pks = p.types.map((t) => PL_PLACE[t]).filter(Boolean);
  // "Nile Delta", which Pleiades types as a river: a delta is a land.
  const pk = /\bDelta$/i.test(plTitle(p) ?? '') ? 'region' : pks.find((k) => k !== 'ancient-place') ?? pks[0];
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
  // A wide land of Pleiades (a region, a lake, a river, a canal) gets no unit from its point (decision D124).
  const wideLand = cls === 'place' && WIDE_LAND_KINDS.has(pk!);
  if (wideLand) bump('wide land: its source names no unit of the list, and the museum computes none');
  drafts.push({
    cls, shard: 'pleiades', keys: [`pleiades:${p.id}`], label: title, kind: (pk ?? mk)!, names: names.list, desc,
    lat: p.lat, lon: p.lon, geop: 'approx', ...(wideLand ? {} : { gov: loc.governorate, dist: loc.district, parentUnit: loc.district }), facts,
    // The description is the text of Pleiades (CC BY 3.0): the page credits it (`ds` is the index of its source).
    ext: { pleiades: p.id }, x: { ...(wideLand ? {} : { gov: loc.governorate, dist: loc.district }), pleiades: p.types, ...(desc ? { ds: 0 } : {}) }, src, imp: 3, flags, rank: 7, rel: [],
    near: !wideLand, byPosition: !wideLand,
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
  // Nothing of the OpenStreetMap node goes into the other record, so this comparison stays wide: the consonants
  // of the label are enough, also when the Arabic names differ in a letter.
  const keysOf = (d: Draft) => new Set([...d.names.filter((n) => n.lang === 'ar').slice(0, 4).flatMap((n) => [arCore(n.t), arLoose(n.t)]), latSkeleton(d.label)].filter((k) => k.length >= 3));
  const twinOf = (d: Draft): Draft | undefined => {
    const mine = keysOf(d);
    const short = latSkeleton(d.label);
    // The tag of the node decides the reach: the museum keeps a node that OpenStreetMap alone calls a town as
    // a settlement, and it is still compared as a town.
    const reach = d.kind === 'city' || d.kind === 'town' || d.osmPlace === 'city' || d.osmPlace === 'town' ? 10 : 2;
    const span = reach > 5 ? 2 : 1;
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
      for (const c of grid.get(`${Math.round(d.lat! * 10) + i}|${Math.round(d.lon! * 10) + j}`) ?? []) {
        const far = km(d.lat!, d.lon!, c.lat!, c.lon!);
        if (far > reach) continue;
        for (const k of keysOf(c)) if (mine.has(k)) return c;
        // Within 300 m two consonants are enough: "Sebua" and "As Subū‘" at one point (decision D126).
        if (far <= NEAR_KM && short.length >= 2 && latSkeleton(c.label) === short) return c;
      }
    }
    return undefined;
  };
  // An oasis is a wide land: a node that bears its whole Arabic name ("الواحات الخارجة", the Kharga Oases) and
  // stands within 30 km of its point is the oasis, not a village of that name.
  const oases = drafts.filter((c) => c.shard !== 'osm' && c.cls === 'place' && c.kind === 'oasis' && c.lat !== undefined);
  const oasisOf = (d: Draft): Draft | undefined => {
    const mine = new Set(d.names.filter((n) => n.lang === 'ar').map((n) => arKey(n.t)));
    return mine.size ? oases.find((c) => km(d.lat!, d.lon!, c.lat!, c.lon!) <= 30 && c.names.some((n) => n.lang === 'ar' && /^(?:ال)?واح/.test(arPlain(n.t)) && mine.has(arKey(n.t)))) : undefined;
  };
  for (let i = drafts.length - 1; i >= 0; i--) {
    const d = drafts[i]!;
    if (d.shard !== 'osm' || d.lat === undefined) continue;
    const oasis = oasisOf(d);
    if (oasis) { drafts.splice(i, 1); heirOf.set(d.keys[0]!, oasis.keys[0]!); leave('OpenStreetMap node with the whole name of an oasis within 30 km: it is the oasis, not used', `${d.keys[0]} ${d.label} | ${d.names.find((n) => n.lang === 'ar')?.t} -> ${oasis.label}`); continue; }
    const twin = twinOf(d);
    if (!twin) continue;
    // The one thing that is taken from the node: its Arabic name, when the other record has none, the two
    // points are within 300 m, and the Arabic name spells the label of the other record. The name is given
    // with OpenStreetMap as its source.
    const ar = d.names.find((n) => n.lang === 'ar');
    if (ar && ar.s !== undefined && !twin.names.some((n) => n.lang === 'ar') && km(d.lat, d.lon!, twin.lat!, twin.lon!) <= NEAR_KM && arSpellsLatin(ar.t, twin.label)) {
      const s = twin.src.push({ ...d.src[ar.s]!, note: `the Arabic name; this node is ${Math.round(km(d.lat, d.lon!, twin.lat!, twin.lon!) * 1000)} m from the point of this record and bears a like name` }) - 1;
      twin.names.push({ t: ar.t, lang: 'ar', s });
      leave('OpenStreetMap place that another source has within 300 m: its Arabic name is taken, with its source', `${d.label} | ${ar.t} -> ${twin.label} ${twin.keys[0]}`);
    }
    drafts.splice(i, 1); heirOf.set(d.keys[0]!, twin.keys[0]!); bump('OpenStreetMap place that another source has: not used');
  }
}

if (TRACE) for (const g of entries) trace(g, `role ${g.role ?? 'none'}${g.unit ? `, unit ${g.unit}` : ''}`);
const labelCount = new Map<string, number>();
for (const d of drafts) if (d.cls === 'place') labelCount.set(slugify(d.label), (labelCount.get(slugify(d.label)) ?? 0) + 1);
oneOwnerForEachKey();

// The ids. A place keeps the id that it had in the last run. When a record of the last run is two records now,
// the one whose label gave the id keeps it (the exact slug first, then a slug that begins with it); then a
// record takes the id that one of its keys had, when it still holds the first key of that old record (the
// source that the old record was made for: a GeoNames row that has left the record of "New Nubariya" does not
// take the id "new-nubariya"). A new record gets a new id last, so that it cannot take the id of a record that
// is still there.
const idKept = new Map<Draft, string>();
{
  const oldIdsOf = (d: Draft) => [...new Set(d.keys.map((k) => prev.get(k)).filter((p): p is string => Boolean(p) && p!.startsWith(d.cls + '/')))];
  const fits: ((old: string, d: Draft, base: string) => boolean)[] = [
    (old, d, base) => old === `${d.cls}/${base}`,
    (old, d, base) => old.startsWith(`${d.cls}/${base}-`),
    (old, d) => { const first = prevFirstKey.get(old); return !first || d.keys.includes(first); },
  ];
  for (const fit of fits) {
    for (const d of drafts) {
      const base = slugify(d.label);
      if (!base || idKept.has(d)) continue;
      const old = oldIdsOf(d).find((p) => !registry.has(p) && fit(p, d, base));
      if (old) { registry.claim(old, d.keys); idKept.set(d, old); }
    }
  }
}
// An id is permanent. An id of the last run that no record keeps is a former id: no new record takes it, and the
// record of the same place has it among its aliases, so its old address leads there (decision D130).
const lost = [...prevRecs.keys()].filter((id) => !registry.has(id)).sort();
for (const id of lost) registry.claim(id);
for (const r of prevRecs.values()) for (const a of r.aliases) registry.claim(a);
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
  const id = idKept.get(d) ?? registry.mint(d.cls, cands, d.keys);
  if (!idKept.has(d) && prev.size) bump('records with a new id');
  if (d.ext.oad) idOfUnit.set(d.ext.oad, id);
  idOfDraft.set(d, id);
  recs.push({ d, id });
}

// Where a former id leads: to the record that holds the first key of the old record, or another key of it, or that
// has the source of the old record among its sources (a second row of GeoNames for one village); or to the record
// that stands for a row that is not used (an OpenStreetMap node of a place that another source has); or, by a
// hand-written rule (`heir`), to the record that the rule names. A record that is left out because it is no place
// of a visitor (a node named "73", the base of a company) leads to the unit that it lay in.
// The rule is `formerIds`; it stops the run when an id would be lost.
const SOURCE_KEY: Record<string, string> = { 'source/wikidata': 'wikidata', 'source/geonames': 'geonames', 'source/openstreetmap': 'osm', 'source/open-admin-data': 'oad', 'source/pleiades': 'pleiades' };
const recOfKey = new Map<string, string>();
for (const { d, id } of recs) for (const k of d.keys) if (!recOfKey.has(k)) recOfKey.set(k, id);
for (const { d, id } of recs) for (const r of d.src) { const k = `${SOURCE_KEY[r.id]}:${r.loc}`; if (SOURCE_KEY[r.id] && !recOfKey.has(k)) recOfKey.set(k, id); }
function heir(key: string): string | undefined {
  let k: string | undefined = key;
  for (let n = 0; k && n < 5; n++) {
    const id = recOfKey.get(k);
    if (id) return id;
    const note: EntityNote | undefined = entityNotes[k.replace(/^wikidata:/, '').replace(/^geonames:/, 'gn:')];
    k = note?.heir ?? heirOf.get(k);
  }
  return undefined;
}
const { aliases: aliasesOf, former } = formerIds(prevRecs, new Set(recs.map((r) => r.id)), heir);
for (const f of former) leave(f.how === 'same' ? 'a former id: an alias of the record of the same place' : 'a former id of an entry that is left out: an alias of the unit that it lay in', `${f.id} -> ${f.to}`);

// The settled places of today, to say which one an ancient place is near.
const settledGrid = new Map<string, { id: string; lat: number; lon: number; rank: number }[]>();
for (const { d, id } of recs) {
  if (d.cls !== 'place' || d.lat === undefined || d.noPos || d.near || !SETTLED.includes(d.kind) || !d.gov) continue;
  const cell = `${Math.round(d.lat * 10)}|${Math.round(d.lon! * 10)}`;
  settledGrid.set(cell, [...(settledGrid.get(cell) ?? []), { id, lat: d.lat, lon: d.lon!, rank: d.rank }]);
}

// A city that gives its name to its qism lies in the governorate: the qism is a part of the city, not the land
// around it (docs/engineering/08-places.md, section 7).
const districtDraft = new Map<string, Draft>();
for (const d of drafts) if (d.kind === 'district' && d.ext.oad) districtDraft.set(d.ext.oad, d);

const ANCIENT = new Set(['ancient-city', 'ancient-place']);
const NEAR_TODAY_KM = 2;
const todayTowns = recs.filter(({ d }) => d.cls === 'place' && d.lat !== undefined && !d.noPos && ['city', 'town', 'village'].includes(d.kind));

const out: Record<string, Rec[]> = {};
const recOf = new Map<Draft, Rec>();
for (const { d, id } of recs) {
  const rel: Rel[] = [];
  let parentUnit = d.parentUnit;
  if (parentUnit && d.gov && districtDraft.get(parentUnit)?.partOf === d) { parentUnit = d.gov; bump('city of a qism that bears its name: placed in the governorate'); }
  const parent = parentUnit ? idOfUnit.get(parentUnit) : undefined;
  // The source of the unit: the polygons when the museum computed it from the point, else the source that states it.
  let unitSrc = d.parentSrc ?? 0;
  if (parent && parent !== id) {
    if (d.byPosition && (parentUnit === d.dist || d.posUnit)) {
      // The museum found the district from the point, with the district polygons: that source is named.
      unitSrc = d.src.push(SRC.gb(d.posUnit ?? d.dist!)) - 1;
      rel.push(['located_in', parent, { s: unitSrc, by: 'position' }]);
    } else if (d.govVia) {
      // The source names a town or a district that the list does not have; the statement of that entity names
      // the governorate. The relation cites that entity, and says how the museum came to it.
      unitSrc = d.src.push({ ...SRC.wd(d.govVia), note: 'The statement of the place names this entity, and Wikidata places this entity, or the district that it names for it, in the governorate.' }) - 1;
      rel.push(['located_in', parent, { s: unitSrc, by: 'parent' }]);
      bump('own record in the governorate that Wikidata states for the town or district that its statement names');
    } else rel.push(['located_in', parent, { s: unitSrc }]);
  }
  for (const uid of d.statedUnits ?? []) {
    const target = idOfUnit.get(uid);
    if (target && target !== id && !rel.some((r) => r[0] === 'located_in' && r[1] === target)) rel.push(['located_in', target, { s: d.sWd ?? 0 }]);
  }
  // A canal through three governorates: the source names one. Each of the others has a point of the canal, and the polygons decide.
  for (const also of d.alsoIn ?? []) {
    const loc = locate(also.at[0], also.at[1], divisions);
    const target = idOfUnit.get(also.unit);
    if (!target || loc?.governorate !== also.unit) throw new Error(`schema/place-notes.json (alsoIn): ${id}: the point of "${also.what}" lies in ${loc?.governorate}, not in ${also.unit}`);
    if (!rel.some((r) => r[0] === 'located_in' && r[1] === target)) rel.push(['located_in', target, { s: d.src.push(SRC.gb(loc.district)) - 1, by: 'position' }]);
  }
  const whole = d.partOf ? idOfDraft.get(d.partOf) : undefined;
  if (whole) rel.push(['part_of', whole, { s: 0, by: 'name' }]);
  for (const q of d.partOfQ ?? []) {
    const town = draftOfQ.get(q);
    const target = town ? idOfDraft.get(town) : undefined;
    if (target && target !== id && town!.kind !== 'district' && town!.kind !== 'governorate' && !rel.some((r) => r[1] === target)) rel.push(['part_of', target, { s: d.sWd ?? 0 }]);
  }
  const reach = reachOf(d.gov, d.dist);
  if (reach) rel.push(['on_reach', reach, { s: unitSrc, by: d.dist && reachOfDistrict.has(d.dist) ? 'district' : 'governorate' }]);
  const x = { ...d.x };
  if (reach && RIVER_REACH.has(reach) && d.lat !== undefined && !d.noPos && d.kind !== 'governorate') {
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
  // An ancient town and the town of today beside it are two records (Latopolis and Esna, Tamiathis and Damietta): each page leads to
  // the other, and the reader sees which one is the ancient place.
  if (!d.near && ANCIENT.has(d.kind) && d.cls === 'place' && d.lat !== undefined && !d.noPos) {
    let best: { id: string; km: number; label: string } | undefined;
    for (const o of todayTowns) {
      if (Math.abs(o.d.lat! - d.lat) > 0.03 || Math.abs(o.d.lon! - d.lon!) > 0.03) continue;
      const dist = km(d.lat, d.lon!, o.d.lat!, o.d.lon!);
      if (dist <= NEAR_TODAY_KM && (!best || dist < best.km)) best = { id: o.id, km: dist, label: o.d.label };
    }
    if (best && !rel.some((r) => r[1] === best!.id)) {
      rel.push(['near', best.id, { s: d.sWd ?? 0, km: Math.round(best.km * 10) / 10, by: 'distance' }]);
      if (!d.desc) d.desc = `Ancient ${d.kind === 'ancient-city' ? 'city' : 'place'} near ${best.label}`;
      bump('an ancient place and the town of today beside it: each page leads to the other');
    }
  }
  // A town that gives its name to the markaz around it bears the figures of the whole markaz in some statements.
  if (d.cls === 'place' && d.facts.length) {
    const unit = parentUnit ? unitById.get(parentUnit) : undefined;
    const ofMarkaz = Boolean(unit) && districtType(unit!.ar) === 'markaz' && d.names.some((n) => n.lang === 'ar' && arCore(n.t) === districtBase(unit!.ar).core);
    const e = d.ext.wikidata ? byQ.get(d.ext.wikidata)?.e : undefined;
    d.facts = ownFigures(d.facts, d.kind, e ? countsOf(e) : [], gnRows.get(d.ext.geonames ?? '')?.pop, ofMarkaz, (why) => leave('a figure that is not of the place itself', `${id}: ${why}`));
  }
  const rec: Rec = {
    id, kind: d.kind, label: d.label, ...(d.names.length ? { names: d.names } : {}), ...(d.desc ? { desc: d.desc } : {}),
    ...(d.lat !== undefined ? { geo: [Math.round(d.lat * 1e5) / 1e5, Math.round(d.lon! * 1e5) / 1e5] as [number, number], geop: d.geop } : {}),
    rel, ...(d.facts.length ? { facts: d.facts } : {}), ext: d.ext, ...(Object.keys(x).length ? { x } : {}), src: d.src,
    prov: { by: BY, v: 1 }, imp: d.imp, ...(d.flags.length ? { flags: d.flags } : {}),
    ...(aliasesOf.has(id) ? { aliases: aliasesOf.get(id)! } : {}),
  };
  const key = `${d.cls}/${d.shard}`;
  (out[key] ??= []).push(rec);
  recOf.set(d, rec);
  bump(`${d.cls} records: ${d.shard}`);
  bump(`kind: ${d.kind}`);
}

// ---------------------------------------------------------------------------------------------------------
// Two places with a like name beside each other
// ---------------------------------------------------------------------------------------------------------
// The rules above keep some pairs as two records though their names are alike: two entities of Wikidata for one
// quarter, a row of GeoNames whose Arabic name differs in a letter from the name of the village beside it, two
// hamlets with one name. The museum does not know that such a pair is one place, and it does not know that it
// is two: each page leads to the other (decision D127). The relation is computed, not read: two place records
// within 1.5 km of each other, or within 3 km in the same district, whose first Arabic names agree (the loose
// comparison of lib/placenames.ts) or whose labels have the same consonants; and two cities or towns of one
// governorate within 10 km whose Arabic names agree, because the point of a city can be far from its centre.
// It is stored once: on the record from OpenStreetMap when one of the two is, else on the less important one,
// else on the later id. It names the source of each of the two points (`s` and `s2`) and carries the distance
// and `by: "distance"`.
{
  const LINK_KM = 1.5;
  const LINK_KM_DISTRICT = 3;
  const LINK_KM_CITY = 10;
  const pool = recs.filter(({ d }) => d.cls === 'place' && d.lat !== undefined && !d.noPos && Boolean(d.gov) && !d.statedUnits
    && d.kind !== 'governorate' && d.kind !== 'district' && !WIDE_LAND_KINDS.has(d.kind) && recOf.has(d));
  const cellOf = (d: Draft, i = 0, j = 0) => `${Math.round(d.lat! * 20) + i}|${Math.round(d.lon! * 20) + j}`;
  const grid = new Map<string, typeof pool>();
  for (const p of pool) grid.set(cellOf(p.d), [...(grid.get(cellOf(p.d)) ?? []), p]);
  const firstAr = (d: Draft) => d.names.filter((n) => n.lang === 'ar').slice(0, 1).map((n) => n.t);
  const pointSrc = (d: Draft): Src => d.src[typeof d.x.gs === 'number' ? d.x.gs : 0]!;
  const lesser = (a: { d: Draft; id: string }, b: { d: Draft; id: string }) =>
    (a.d.shard === 'osm') !== (b.d.shard === 'osm') ? a.d.shard === 'osm' : a.d.imp !== b.d.imp ? a.d.imp > b.d.imp : a.id > b.id;
  let n = 0;
  const link = (a: { d: Draft; id: string }, b: { d: Draft; id: string }, far: number) => {
    {
      const ra = recOf.get(a.d)!, rb = recOf.get(b.d)!;
      // A pair that another relation joins already (a quarter and its city, an ancient place and the town near it) needs no second one.
      if (ra.rel!.some((e) => e[1] === b.id) || rb.rel!.some((e) => e[1] === a.id)) return;
      const [from, to] = lesser(a, b) ? [a, b] : [b, a];
      const rec = recOf.get(from.d)!;
      const other = pointSrc(to.d);
      let s2 = rec.src.findIndex((x) => x.id === other.id && x.loc === other.loc);
      if (s2 < 0) s2 = rec.src.push({ id: other.id, ...(other.loc ? { loc: other.loc } : {}), ...(other.url ? { url: other.url } : {}), ...(other.at ? { at: other.at } : {}), note: `the point of "${to.d.label}", for the distance to it` }) - 1;
      rec.rel!.push(['namesake_near', to.id, { s: typeof from.d.x.gs === 'number' ? from.d.x.gs : 0, s2, km: Math.round(far * 10) / 10, by: 'distance' }]);
      n++;
    }
  };
  for (const a of pool) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of grid.get(cellOf(a.d, i, j)) ?? []) {
      if (a.id >= b.id) continue;
      const far = km(a.d.lat!, a.d.lon!, b.d.lat!, b.d.lon!);
      if (far > (a.d.dist && a.d.dist === b.d.dist ? LINK_KM_DISTRICT : LINK_KM)) continue;
      if (likeLabels(a.d.label, firstAr(a.d), b.d.label, firstAr(b.d))) link(a, b, far);
    }
  }
  const cities = pool.filter(({ d }) => d.kind === 'city' || d.kind === 'town');
  for (const a of cities) for (const b of cities) {
    if (a.id >= b.id || a.d.gov !== b.d.gov) continue;
    const far = km(a.d.lat!, a.d.lon!, b.d.lat!, b.d.lon!);
    if (far <= LINK_KM_CITY && firstAr(a.d).length > 0 && arAgree(firstAr(a.d), firstAr(b.d))) link(a, b, far);
  }
  stats['pairs of places with a like name near each other: each page leads to the other'] = n;
}

// Places that share a label, where the title of the article says which one it is: "Heliopolis, Cairo" (lib/tellapart.ts).
for (const c of tellApart('place', Object.entries(out).filter(([k]) => k.startsWith('place/')).flatMap(([, l]) => l), () => undefined)) leave('a label that two places share gets the word of the article title', `${c.id}: ${c.to}`);
addVillages(Object.values(out).flat(), stats);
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
