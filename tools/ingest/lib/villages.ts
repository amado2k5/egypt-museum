// The history of the villages: what the books say of a place's older names, of the provinces and districts that it
// belonged to, and of the village that it was separated from. The places ingest makes the records; this file adds the
// facts of derived/gazetteer/*.jsonl to them, by the id of the place. It changes no id, no label and no existing name.
// Design: docs/engineering/08-places.md, "The history of the villages".
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl } from './jsonl.ts';
import { ROOT } from './paths.ts';
import { arKey } from './placenames.ts';
import type { Name, Rec } from './types.ts';

/** The book that `derived/gazetteer/ramzi.jsonl` comes from, and the day on which its pages were read. */
export const RAMZI = 'source/muhammad-ramzi-d-1945-al-qamus-al-jughrafi-li-l-bilad-al-misriyya-5';
const READ_AT = '2026-12-24';

/** The register of 883 AH (`derived/gazetteer/tuhfa.jsonl`) and the printed tables of the censuses (`census.jsonl`), by year. */
export const TUHFA = 'source/ibn-al-jian-al-tuhfa-al-saniyya-bi-asma-al-bilad-al-misriyya-khedivial';
export const CENSUS: Record<number, string> = {
  1897: 'source/census-of-egypt-1897-published-1898',
  1907: 'source/census-of-egypt-1907-al-matbaa-al-amiriyya-1909',
};

/** The parts of Ali Mubarak's al-Khitat al-Tawfiqiyya that tell of the towns and villages (`khitat.jsonl`): the scan of each, its pages in it, and the year of the Hijra on its title page. */
const KHITAT_SCAN = {
  a: 'source/ali-mubarak-al-khitat-al-tawfiqiyya-bulaq-1887-1888-ba-copy-164344',
  b: 'source/ali-mubarak-al-khitat-al-tawfiqiyya-al-jadida-bulaq-1305-1306-1887-1888',
  c: 'source/ali-mubarak-al-khitat-al-tawfiqiyya-bulaq-1887-1888-ba-copy-187873',
  d: 'source/ali-mubarak-al-khitat-al-tawfiqiyya-bulaq-1887-1888-part-from-vols',
};
export const KHITAT: Record<number, { src: string; from: number; to: number; ah: number }> = {
  8: { src: KHITAT_SCAN.a, from: 366, to: 462, ah: 1305 },
  9: { src: KHITAT_SCAN.b, from: 8, to: 111, ah: 1305 },
  10: { src: KHITAT_SCAN.b, from: 112, to: 213, ah: 1305 },
  11: { src: KHITAT_SCAN.b, from: 218, to: 315, ah: 1305 },
  12: { src: KHITAT_SCAN.b, from: 324, to: 472, ah: 1305 },
  13: { src: KHITAT_SCAN.c, from: 269, to: 358, ah: 1305 },
  14: { src: KHITAT_SCAN.c, from: 363, to: 507, ah: 1305 },
  15: { src: KHITAT_SCAN.c, from: 511, to: 613, ah: 1305 },
  16: { src: KHITAT_SCAN.d, from: 11, to: 100, ah: 1306 },
  17: { src: KHITAT_SCAN.d, from: 103, to: 169, ah: 1306 },
};

/** What a place belonged to: a province that older books name (`u`, `w`), or a district (`m`) of a province in a year. */
export type Unit = {
  /** The province: a key of `provinces` in schema/units.json. */
  u: string;
  /** The older books that name the place in this province: keys of schema/witnesses.json. */
  w?: string[];
  /** The district: a key of `districts` in schema/units.json. */
  m?: string;
  /** The place was in the district in this year; from this year on; until this year. */
  y?: number; from?: number; until?: number;
  s: number;
};

/** The start of a village: the village that it was separated from (`of`, and its record `id`) and when. */
export type Origin = {
  of?: string; id?: string;
  /** The year of the Hijra, the year of the common era, or the period, as the book gives it. */
  ah?: number; ce?: number; era?: 'ottoman';
  /** The separation was one of the administration, not of the land tax. */
  by?: 'administration';
  s: number;
};

/** What a register says of the land of a place: its area in feddans and the value by which it was taxed (the ʿibra). */
export type Land = {
  /** The register: a key of schema/witnesses.json. */
  w: string;
  /** The entry as the register writes it, where it joins the place with other land: the numbers are of all of it. */
  t?: string;
  /** Feddans; dinars of the army (dinar jayshi); and the value before it was changed. */
  feddan?: number; dinar?: number; was?: number;
  s: number;
};

/** The inhabitants of a place in a census: all, men and women. `t`: the words of the line, where it counts more than this place, or has another extent. */
export type Count = { y: number; n: number; m: number; f: number; t?: string; s: number };

/** An entry on the place in al-Khitat al-Tawfiqiyya: the part, and the province and the district that the entry names. `s` is the page where it begins. */
export type Told = {
  part: number;
  /** A key of `provinces` in schema/units.json. */
  u?: string;
  /** A key of `districts` or `districts1888` in schema/units.json. */
  m?: string;
  s: number;
};

/** The event behind the name or the village (a founder, a tribe, a ruin, a move): one sentence of the museum on what Ramzi says, with his page (D278). */
export type Event = { t: string; s: number };

type EventLine = { id: string; v: number; p: number; t: string };

/**
 * A place of the older books that is no village any more, and that lay on the land of this one, as Muhammad Ramzi found:
 * its name, the provinces with the books that give them, the books that give none (`w`), and what stood there in his time.
 */
export type Gone = {
  t: string;
  units?: { u: string; w: string[] }[];
  w?: string[];
  now?: string;
  s: number;
};

type GoneLine = Omit<Gone, 's'> & { id: string; p: number };
type LandLine = Omit<Land, 'w' | 's'> & { id: string; p: number; u: string };
type CountLine = Omit<Count, 's'> & { id: string; p: number };
type ToldLine = Omit<Told, 's'> & { id: string; p: number };

type Line = {
  id: string; v: number; p: number;
  old?: { t: string; w: string[]; p: number; inf?: boolean }[];
  units: { u?: string; w?: string[]; m?: string; of?: string; y?: number; until?: number; p: number }[];
  origin?: Omit<Origin, 's'> & { p: number };
};

export type UnitTables = {
  provinces: Record<string, { ar: string; en: string }>;
  districts: Record<string, District>;
  districts1888: Record<string, District>;
  witnesses: Record<string, Witness>;
};
export type District = { en: string; of: string; id?: string };
export type Witness = { ar: string; en: string; ah?: number; ce?: number; died?: number; year?: 'ah' | 'ce'; in?: string; p?: number; rec?: string };

export function unitTables(): UnitTables {
  const read = (name: string) => JSON.parse(readFileSync(join(ROOT, 'schema', name), 'utf8'));
  const units = read('units.json');
  return { provinces: units.provinces, districts: units.districts, districts1888: units.districts1888, witnesses: read('witnesses.json').witnesses };
}

/** The witness of an id. The id of one of many registers ends with its year: "tari-1228" is the survey of 1228 AH. */
export function witnessOf(id: string, table: Record<string, Witness>): Witness | undefined {
  if (table[id]) return table[id];
  const m = /^(.+)-(\d{3,4})$/.exec(id);
  const w = m ? table[m[1]] : undefined;
  return w?.year ? { ...w, [w.year]: Number(m![2]) } : undefined;
}

/** A district that al-Khitat al-Tawfiqiyya names. */
export const districtOf1888 = (m: string, tables: UnitTables): District | undefined => tables.districts1888[m] ?? tables.districts[m];

/** What is wrong with the history of a place: `x.event`, `x.units`, `x.origin`, `x.land`, `x.pop`, `x.told`, `x.gone` and its older names. `ids` are all ids of the museum. */
export function villageProblems(rec: Rec, tables: UnitTables, ids: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const x = (rec.x ?? {}) as { event?: Event[]; units?: Unit[]; origin?: Origin; land?: Land[]; pop?: Count[]; told?: Told[]; gone?: Gone[] };
  const witnesses = (w: string[] | undefined, what: string) => {
    for (const id of w ?? []) if (!witnessOf(id, tables.witnesses)) out.push(`${what} names the witness "${id}", which is not in schema/witnesses.json`);
  };
  for (const n of rec.names ?? []) {
    if ((n.w || n.inf) && n.type !== 'old') out.push(`the name "${n.t}" has a witness or the mark "inf", which only an older name has`);
    witnesses(n.w, `the older name "${n.t}"`);
  }
  for (const e of x.event ?? []) {
    if (!/^[A-Z][^{}<>]*\.$/.test(e.t) || e.t.length > 260) out.push(`x.event is one or two plain sentences with a full stop, not "${e.t}"`);
    const src = rec.src[e.s];
    if (src && !(src.id === RAMZI && /^v\.[2-5] p\.\d+$/.test(src.loc ?? ''))) out.push(`x.event: the source ${e.s} is no page of parts 2 to 5 of Ramzi's dictionary`);
  }
  for (const u of x.units ?? []) {
    if (!tables.provinces[u.u]) out.push(`x.units names the province "${u.u}", which is not in schema/units.json`);
    witnesses(u.w, 'x.units');
    const years = [u.y, u.from, u.until].filter((y) => y !== undefined);
    if (u.w ? u.m !== undefined || years.length > 0 || !u.w.length : !u.m || years.length !== 1 || !Number.isInteger(years[0])) out.push('a line of x.units has either witnesses (w) or a district (m) with one year (y, from or until)');
    if (u.m !== undefined && !tables.districts[u.m]) out.push(`x.units names the district "${u.m}", which is not in schema/units.json`);
  }
  const o = x.origin;
  if (o) {
    if (o.id && (!ids.has(o.id) || o.id === rec.id)) out.push(`x.origin points to ${o.id}, which ${o.id === rec.id ? 'is the record itself' : 'does not exist'}`);
    if ([o.ah, o.ce, o.era].filter((y) => y !== undefined).length > 1) out.push('x.origin has more than one date');
    if (o.of === undefined && o.ah === undefined && o.ce === undefined) out.push('x.origin has neither a village nor a year');
  }
  const whole = (n: number | undefined) => n === undefined || (Number.isInteger(n) && n > 0);
  for (const l of x.land ?? []) {
    witnesses([l.w], 'x.land');
    if (![l.feddan, l.dinar, l.was].every(whole)) out.push('x.land has a number that is not a whole number above 0');
    if (l.feddan === undefined && l.dinar === undefined) out.push('x.land has neither an area nor a value');
    if (l.was !== undefined && l.dinar === undefined) out.push('x.land has an earlier value and no later one');
  }
  const years = (x.pop ?? []).map((c) => c.y);
  if (years.some((y, i) => i > 0 && y <= years[i - 1])) out.push('x.pop must have each census once, in the order of time');
  for (const c of x.pop ?? []) {
    if (!CENSUS[c.y]) out.push(`x.pop has the year ${c.y}, and the museum has read no census of it`);
    if (![c.n, c.m, c.f].every(whole) || c.m + c.f !== c.n) out.push(`x.pop: the men and the women of ${c.y} do not make the sum`);
  }
  for (const b of x.told ?? []) {
    const part = KHITAT[b.part];
    const page = Number(/^v\.1 p\.(\d+)$/.exec(rec.src[b.s]?.loc ?? '')?.[1]);
    if (!part) out.push(`x.told names part ${b.part}, which tells of no villages`);
    else if (rec.src[b.s] && !(rec.src[b.s].id === part.src && page >= part.from && page <= part.to)) out.push(`x.told: the source ${b.s} is no page of part ${b.part}`);
    if (b.u !== undefined && !tables.provinces[b.u]) out.push(`x.told names the province "${b.u}", which is not in schema/units.json`);
    if (b.m !== undefined && !(b.u && districtOf1888(b.m, tables))) out.push(`x.told names the district "${b.m}", which ${b.u ? 'is not in schema/units.json' : 'has no province'}`);
  }
  for (const g of x.gone ?? []) {
    if (!g.t) out.push('x.gone has a place without a name');
    witnesses(g.w, `x.gone "${g.t}"`);
    for (const u of g.units ?? []) {
      if (!tables.provinces[u.u]) out.push(`x.gone "${g.t}" names the province "${u.u}", which is not in schema/units.json`);
      if (!u.w?.length) out.push(`x.gone "${g.t}" has a province without a witness`);
      witnesses(u.w, `x.gone "${g.t}"`);
    }
    if (rec.src[g.s] && !(rec.src[g.s].id === RAMZI && /^v\.1 p\.\d+$/.test(rec.src[g.s].loc ?? ''))) out.push(`x.gone "${g.t}": the source ${g.s} is no page of the first part of the dictionary`);
  }
  for (const { s } of [...(x.event ?? []), ...(x.units ?? []), ...(o ? [o] : []), ...(x.land ?? []), ...(x.pop ?? []), ...(x.told ?? []), ...(x.gone ?? [])]) if (!rec.src[s]) out.push(`the history of the village names the source ${s}, which the record does not have`);
  return out;
}

/**
 * Adds the facts to the records. A name that the place bears today is not an older name and is left out; a spelling
 * that another source has as a variant becomes the older name, because this book says what it is.
 */
export function addVillageHistory(recs: Iterable<Rec>, stats: Record<string, number>, lines?: Iterable<Line>, tables: UnitTables = unitTables()): void {
  const file = join(ROOT, 'derived', 'gazetteer', 'ramzi.jsonl');
  if (!lines && !existsSync(file)) return;
  const byId = new Map<string, Rec>();
  for (const r of recs) byId.set(r.id, r);
  const provinceOf = new Map(Object.entries(tables.provinces).filter(([k]) => k.startsWith('of-1945-')).map(([k, v]) => [v.ar, k]));
  const bump = (k: string, n = 1) => { stats[`village history: ${k}`] = (stats[`village history: ${k}`] ?? 0) + n; };
  for (const l of lines ?? readJsonl<Line>(file)) {
    const rec = byId.get(l.id);
    if (!rec) { bump('the place of a line does not exist any more'); continue; }
    const s = (p: number): number => {
      const loc = `v.${l.v} p.${p}`;
      const at = rec.src.findIndex((x) => x.id === RAMZI && x.loc === loc);
      return at >= 0 ? at : rec.src.push({ id: RAMZI, loc, at: READ_AT }) - 1;
    };
    s(l.p);
    const today = new Set((rec.names ?? []).filter((n) => n.lang === 'ar' && n.type !== 'variant').map((n) => arKey(n.t)));
    const old: Name[] = [];
    for (const o of l.old ?? []) {
      const key = arKey(o.t);
      if (today.has(key)) { bump('older name left out: the place bears it today'); continue; }
      old.push({ t: o.t, lang: 'ar', type: 'old', ...(o.w.length ? { w: o.w } : {}), ...(o.inf ? { inf: true } : {}), s: s(o.p) });
    }
    if (old.length) {
      const keys = new Set(old.map((n) => arKey(n.t)));
      rec.names = [...(rec.names ?? []).filter((n) => !(n.lang === 'ar' && n.type === 'variant' && keys.has(arKey(n.t)))), ...old];
      bump('places with an older name'); bump('older names', old.length);
    }
    const units: Unit[] = l.units.map(({ p, of, y, until, u, w, m }, i) => {
      if (u) return { u, w, s: s(p) };
      const district = tables.districts[m!];
      if (!district) throw new Error(`${l.id}: the district "${m}" is not in schema/units.json`);
      const moved = until === undefined && l.units[i - 1]?.until === y;
      return { m, u: of ? provinceOf.get(of) ?? district.of : district.of, ...(until ? { until } : moved ? { from: y } : { y }), s: s(p) };
    });
    const x = (rec.x ??= {}) as Record<string, unknown>;
    if (units.length) x.units = units;
    if (units.some((u) => u.w)) bump('places with a province of an older book');
    if (l.origin) {
      const { p, id, ...rest } = l.origin;
      const known = id && id !== rec.id && byId.has(id);
      x.origin = { ...rest, ...(known ? { id } : {}), s: s(p) };
      if (rest.of) bump('places separated from another village');
    }
    bump('places');
  }
}

/** The page of a book among the sources of a record. Most of these books have one volume. */
function sourcePage(rec: Rec, id: string, page: number, volume = 1): number {
  const loc = `v.${volume} p.${page}`;
  const at = rec.src.findIndex((x) => x.id === id && x.loc === loc);
  return at >= 0 ? at : rec.src.push({ id, loc, at: READ_AT }) - 1;
}

const derived = <T>(name: string): Iterable<T> => {
  const file = join(ROOT, 'derived', 'gazetteer', name);
  return existsSync(file) ? readJsonl<T>(file) : [];
};

/** Adds the event behind a name or a village, in the words of the museum (`ramzi-events.jsonl`, written by hand). */
export function addVillageEvents(recs: Iterable<Rec>, stats: Record<string, number>, lines: Iterable<EventLine> = derived<EventLine>('ramzi-events.jsonl')): void {
  const byId = new Map<string, Rec>();
  for (const r of recs) byId.set(r.id, r);
  const bump = (k: string) => { stats[`village event: ${k}`] = (stats[`village event: ${k}`] ?? 0) + 1; };
  for (const { id, v, p, t } of lines) {
    const rec = byId.get(id);
    if (!rec) { bump('the place of a line does not exist any more'); continue; }
    const x = (rec.x ??= {}) as { event?: Event[] };
    x.event = [...(x.event ?? []), { t, s: sourcePage(rec, RAMZI, p, v) }];
    bump('places');
  }
}

/** Adds the area and the tax value of the register of 883 AH. A line without a number adds nothing. */
export function addVillageLand(recs: Iterable<Rec>, stats: Record<string, number>, lines: Iterable<LandLine> = derived<LandLine>('tuhfa.jsonl')): void {
  const byId = new Map<string, Rec>();
  for (const r of recs) byId.set(r.id, r);
  const bump = (k: string) => { stats[`village land: ${k}`] = (stats[`village land: ${k}`] ?? 0) + 1; };
  for (const { id, p, t, feddan, dinar, was } of lines) {
    const rec = byId.get(id);
    if (!rec) { bump('the place of a line does not exist any more'); continue; }
    if (feddan === undefined && dinar === undefined) { bump('no number'); continue; }
    ((rec.x ??= {}) as Record<string, unknown>).land = [{ w: 'tuhfa', ...(t ? { t } : {}), ...(feddan ? { feddan } : {}), ...(dinar ? { dinar } : {}), ...(was ? { was } : {}), s: sourcePage(rec, TUHFA, p) }] satisfies Land[];
    bump('places');
  }
}

/** Adds the inhabitants of the censuses, in the order of time. */
export function addVillageCounts(recs: Iterable<Rec>, stats: Record<string, number>, lines: Iterable<CountLine> = derived<CountLine>('census.jsonl')): void {
  const byId = new Map<string, Rec>();
  for (const r of recs) byId.set(r.id, r);
  const bump = (k: string) => { stats[`village census: ${k}`] = (stats[`village census: ${k}`] ?? 0) + 1; };
  for (const { id, p, y, n, m, f, t } of lines) {
    const rec = byId.get(id);
    if (!rec) { bump('the place of a line does not exist any more'); continue; }
    const x = (rec.x ??= {}) as { pop?: Count[] };
    x.pop = [...(x.pop ?? []), { y, n, m, f, ...(t ? { t } : {}), s: sourcePage(rec, CENSUS[y], p) }].sort((a, b) => a.y - b.y);
    bump(`places in ${y}`);
  }
}

/** Adds the entry in Ali Mubarak's al-Khitat al-Tawfiqiyya. The line names the province in the spelling of the book. */
export function addVillageBook(recs: Iterable<Rec>, stats: Record<string, number>, lines: Iterable<ToldLine> = derived<ToldLine>('khitat.jsonl'), tables: UnitTables = unitTables()): void {
  const byId = new Map<string, Rec>();
  for (const r of recs) byId.set(r.id, r);
  const provinceOf = new Map(Object.entries(tables.provinces).filter(([k]) => /^of-(1888|1945)-/.test(k)).map(([k, v]) => [v.ar, k]));
  provinceOf.set('المنية', 'of-1945-minya');
  const bump = (k: string) => { stats[`village book: ${k}`] = (stats[`village book: ${k}`] ?? 0) + 1; };
  for (const { id, part, p, u, m } of lines) {
    const rec = byId.get(id);
    if (!rec) { bump('the place of a line does not exist any more'); continue; }
    const province = u ? provinceOf.get(u) : undefined;
    if (u && !province) throw new Error(`${id}: the province "${u}" is not in schema/units.json`);
    const x = (rec.x ??= {}) as { told?: Told[] };
    x.told = [...(x.told ?? []), { part, ...(province ? { u: province } : {}), ...(m ? { m } : {}), s: sourcePage(rec, KHITAT[part].src, p) }];
    bump('places'); if (province) bump('places with a province'); if (m) bump('places with a district');
  }
}

/** Adds the places of the older books that lay on the land of a village, from the first part of the dictionary. One that is an older name of the village itself is there already. */
export function addVillageGone(recs: Iterable<Rec>, stats: Record<string, number>, lines: Iterable<GoneLine> = derived<GoneLine>('lost-villages.jsonl')): void {
  const byId = new Map<string, Rec>();
  for (const r of recs) byId.set(r.id, r);
  const bump = (k: string) => { stats[`village lost: ${k}`] = (stats[`village lost: ${k}`] ?? 0) + 1; };
  for (const { id, p, t, units, w, now } of lines) {
    const rec = byId.get(id);
    if (!rec) { bump('the place of a line does not exist any more'); continue; }
    if (rec.names?.some((n) => n.type === 'old' && arKey(n.t) === arKey(t))) { bump('left out: an older name of the village itself'); continue; }
    const x = (rec.x ??= {}) as { gone?: Gone[] };
    if (!x.gone) bump('villages');
    x.gone = [...(x.gone ?? []), { t, ...(units ? { units } : {}), ...(w ? { w } : {}), ...(now ? { now } : {}), s: sourcePage(rec, RAMZI, p) }];
    bump('places');
  }
}

/** All that the books of `derived/gazetteer/` say of the villages. */
export function addVillages(recs: Rec[], stats: Record<string, number>): void {
  addVillageHistory(recs, stats);
  addVillageEvents(recs, stats);
  addVillageLand(recs, stats);
  addVillageCounts(recs, stats);
  addVillageBook(recs, stats);
  addVillageGone(recs, stats);
}
