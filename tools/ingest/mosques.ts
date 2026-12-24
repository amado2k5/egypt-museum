// The mosques of each village, town and quarter, by their Arabic names.
//
//   node tools/ingest/mosques.ts
//
// Wikidata has about 65,000 mosques of Egypt that are a name and a point, and nothing more. They are not records of the
// museum (decision D178): a page with one line helps nobody. Their names stand on the page of the place that they
// belong to. The tool reads the compact copy of the Wikidata harvest and writes derived/local/mosques-00.jsonl,
// one line for each place: {"id": "place/x", "m": [["مسجد النور", 30.12345, 31.12345, "Q138…"], …]}, the nearest first.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { locate } from './lib/geo.ts';
import { allRecords } from './lib/jsonl.ts';
import { ROOT } from './lib/paths.ts';
import { cleanMosqueName, kmBetween } from './lib/mosques.ts';
import { best, first, val, wdEntities } from './lib/wd.ts';

/** The kinds of place that a mosque can stand in. A district or a governorate is not one of them. */
const HOMES = new Set(['village', 'hamlet', 'settlement', 'quarter', 'city', 'town']);
/** A mosque farther than this from every place of its district is left out: its place is not known. */
const MAX_KM = 3;

type Home = { id: string; lat: number; lon: number };
const byDistrict = new Map<string, Home[]>();
const records = new Set<string>();
for (const r of allRecords()) {
  if (r.ext?.wikidata) records.add(String(r.ext.wikidata));
  if (!r.id.startsWith('place/') || !HOMES.has(r.kind) || !r.geo) continue;
  const dist = String(r.x?.dist ?? locate(r.geo[0], r.geo[1])?.district ?? '');
  const l = byDistrict.get(dist);
  const home = { id: r.id, lat: r.geo[0], lon: r.geo[1] };
  if (l) l.push(home); else byDistrict.set(dist, [home]);
}

type Mosque = { name: string; lat: number; lon: number; q: string; km: number };
const out = new Map<string, Mosque[]>();
const left: Record<string, number> = {};
const skip = (why: string) => { left[why] = (left[why] ?? 0) + 1; };
let seen = 0;
for (const e of wdEntities()) {
  const kinds = (best(e, 'P31') as unknown[]).map((x) => val<string>(x));
  if (!kinds.includes('Q32815')) continue;
  seen++;
  if (records.has(e.q)) { skip('is a record of the museum'); continue; }
  const p = val<[number, number] | undefined>(first(e, 'P625'));
  if (!p) { skip('has no point'); continue; }
  const name = cleanMosqueName(e.ar);
  if (!name) { skip('has no Arabic name that says it is a mosque'); continue; }
  if (findBlocked([e.ar, e.en].filter(Boolean).join(' \n ')).length) { skip('is left out by the content-safety rule'); continue; }
  const [lat, lon] = p;
  const dist = locate(lat, lon)?.district;
  if (!dist) { skip('lies in no district'); continue; }
  let near: Home | undefined;
  let km = Infinity;
  for (const h of byDistrict.get(dist) ?? []) {
    const d = kmBetween(lat, lon, h.lat, h.lon);
    if (d < km || (d === km && near && h.id < near.id)) { km = d; near = h; }
  }
  if (!near || km > MAX_KM) { skip(`is more than ${MAX_KM} km from every place of its district`); continue; }
  const list = out.get(near.id) ?? [];
  // One mosque entered twice: the same name less than 80 metres away.
  if (list.some((m) => m.name === name && kmBetween(m.lat, m.lon, lat, lon) < 0.08)) { skip('is entered twice'); continue; }
  list.push({ name, lat, lon, q: e.q, km });
  out.set(near.id, list);
}

const round = (x: number) => Math.round(x * 1e5) / 1e5;
const lines = [...out].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, list]) => JSON.stringify({
  id, m: list.sort((a, b) => a.km - b.km || (a.q < b.q ? -1 : 1)).map((m) => [m.name, round(m.lat), round(m.lon), m.q]),
}));
mkdirSync(join(ROOT, 'derived', 'local'), { recursive: true });
writeFileSync(join(ROOT, 'derived', 'local', 'mosques-00.jsonl'), lines.join('\n') + '\n');
const sizes = [...out.values()].map((l) => l.length).sort((a, b) => a - b);
console.log(`${seen} mosques in the harvest; ${sizes.reduce((a, b) => a + b, 0)} under ${out.size} places`);
console.log(`a place has ${sizes[Math.floor(sizes.length / 2)]} (median), ${sizes[Math.floor(sizes.length * 0.95)]} (95 of 100), ${sizes[sizes.length - 1]} (most)`);
for (const [why, n] of Object.entries(left).sort((a, b) => b[1] - a[1])) console.log(`${String(n).padStart(6)} ${why}`);
