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

type Line = {
  id: string; v: number; p: number;
  old?: { t: string; w: string[]; p: number; inf?: boolean }[];
  units: { u?: string; w?: string[]; m?: string; of?: string; y?: number; until?: number; p: number }[];
  origin?: Omit<Origin, 's'> & { p: number };
};

export type UnitTables = {
  provinces: Record<string, { ar: string; en: string }>;
  districts: Record<string, { en: string; of: string; id?: string }>;
  witnesses: Record<string, Witness>;
};
export type Witness = { ar: string; en: string; ah?: number; ce?: number; died?: number; year?: 'ah' | 'ce'; in?: string; p?: number; rec?: string };

export function unitTables(): UnitTables {
  const read = (name: string) => JSON.parse(readFileSync(join(ROOT, 'schema', name), 'utf8'));
  const units = read('units.json');
  return { provinces: units.provinces, districts: units.districts, witnesses: read('witnesses.json').witnesses };
}

/** The witness of an id. The id of one of many registers ends with its year: "tari-1228" is the survey of 1228 AH. */
export function witnessOf(id: string, table: Record<string, Witness>): Witness | undefined {
  if (table[id]) return table[id];
  const m = /^(.+)-(\d{3,4})$/.exec(id);
  const w = m ? table[m[1]] : undefined;
  return w?.year ? { ...w, [w.year]: Number(m![2]) } : undefined;
}

/** What is wrong with the history of a place: `x.units`, `x.origin` and its older names. `ids` are all ids of the museum. */
export function villageProblems(rec: Rec, tables: UnitTables, ids: ReadonlySet<string>): string[] {
  const out: string[] = [];
  const x = (rec.x ?? {}) as { units?: Unit[]; origin?: Origin };
  const witnesses = (w: string[] | undefined, what: string) => {
    for (const id of w ?? []) if (!witnessOf(id, tables.witnesses)) out.push(`${what} names the witness "${id}", which is not in schema/witnesses.json`);
  };
  for (const n of rec.names ?? []) {
    if ((n.w || n.inf) && n.type !== 'old') out.push(`the name "${n.t}" has a witness or the mark "inf", which only an older name has`);
    witnesses(n.w, `the older name "${n.t}"`);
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
