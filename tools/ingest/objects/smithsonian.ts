// Objects of four units of the Smithsonian Institution from its Open Access records (CC0): the National Museum of
// Asian Art (Freer and Sackler), Cooper Hewitt, the National Museum of American History and the anthropology
// department of the National Museum of Natural History.
//   node tools/ingest/objects/smithsonian.ts
// The harvest was a search for the word "Egypt", so it holds many things that only carry the word (a typeface
// named "Egyptian", a bank in Egypt, Pennsylvania). An object is taken when the museum places it in Egypt.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl } from '../lib/jsonl.ts';
import { harvestMonth, manifestFor } from '../lib/manifest.ts';
import { RAW } from '../lib/paths.ts';
import type { Fact } from '../lib/types.ts';
import { siSlug, SI_UNITS } from '../../media/lib/originals.ts';
import { ObjectRun, type ObjIn } from './lib.ts';

type Labelled = { label?: string; content?: string };
type Si = {
  id: string;
  content?: {
    freetext?: Record<string, Labelled[]>;
    indexedStructured?: { place?: string[]; object_type?: string[]; geoLocation?: Record<string, { type?: string; content?: string }>[] };
    descriptiveNonRepeating?: {
      record_ID?: string; title?: { content?: string }; record_link?: string; guid?: string; unit_code?: string;
      metadata_usage?: { access?: string }; online_media?: { media?: unknown[] };
    };
  };
};

const HOLDER: Record<string, { holder: string; name: string }> = {
  fsg: { holder: 'holder/freer-sackler', name: 'National Museum of Asian Art, Smithsonian Institution' },
  chndm: { holder: 'holder/cooper-hewitt', name: 'Cooper Hewitt, Smithsonian Design Museum' },
  nmah: { holder: 'holder/nmah', name: 'National Museum of American History, Smithsonian Institution' },
  nmnhanthro: { holder: 'holder/nmnh', name: 'National Museum of Natural History, Smithsonian Institution' },
};

const texts = (list: Labelled[] | undefined, labels?: RegExp): string[] =>
  (list ?? []).filter((x) => x.content && (!labels || labels.test(x.label ?? ''))).map((x) => x.content!.trim());

/** The parts of a text between commas. A comma inside round brackets does not split: "Fayum District (Fayyum, Faiyum)". */
export function commaParts(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

export type SiPlace = { type: string; country: string; region?: string; subregion?: string; site?: string; /** The region is a governorate of today. */ governorate?: boolean };

const WIDE_PART = /^(?:Upper|Lower|Middle|Northern|Southern)(?: Egypt)?$|^(?:Upper|Lower|Middle) Egypt \/ /i;

/**
 * One place statement of a Smithsonian record in its parts. The units write it in three ways:
 * "Helwan, Cairo, Lower Egypt, Egypt, Africa" (smallest first), "Egypt: Al Uqşur, Luxor" (governorate, then
 * town) and "Port Said, Egypt". Notes in brackets say how sure the museum is ("not certain", "near") or that the
 * object was only bought there ("purchased here"). Undefined when the statement does not place the object in Egypt.
 */
export function siPlace(label: string | undefined, content: string): SiPlace | undefined {
  const l = (label ?? '').toLowerCase();
  if (/depicted/.test(l)) return undefined;
  if (/United States|North America/i.test(content)) return undefined;
  let hedge = /possibly|probably/.exec(l)?.[0] ?? '';
  let bought = false;
  let near = false;
  const note = (s: string): string => s
    .replace(/\s*\(not certain\)/gi, () => { hedge ||= 'possibly'; return ''; })
    .replace(/\s*\(purchased here\)/gi, () => { bought = true; return ''; })
    .replace(/\s*\((?:near|at or near)\)/gi, () => { near = true; return ''; })
    .replace(/^(possibly|probably)\s+/i, (_, w: string) => { hedge ||= w.toLowerCase(); return ''; })
    .trim();
  let country = '';
  let region: string | undefined;
  let subregion: string | undefined;
  let site: string | undefined;
  let governorate = false;
  const colon = /^Egypt\s*:\s*(.+)$/i.exec(content);
  if (colon) {
    const rest = commaParts(colon[1]).map(note);
    country = 'Egypt';
    site = rest[rest.length - 1];
    if (rest.length > 1 && rest[0] !== site) { region = rest[0]; governorate = true; }
  } else {
    const raw = commaParts(content).filter((p) => !/^Africa\b/i.test(p));
    const at = raw.findIndex((p) => /^(?:possibly |probably )?Egypt\b(?! \/)|\/ Egypt$/i.test(p) && !WIDE_PART.test(p));
    if (at === -1) return undefined;
    if (raw.length > at + 1 || / or | and /i.test(raw[at])) {
      // A list of countries: "Egypt, Syria, Lebanon, Palestine, Israel", "Egypt or Syria".
      country = raw.slice(at).map(note).join(', ');
    } else country = note(raw[at]);
    const closer = raw.slice(0, at).map(note).filter((p) => p && !/^Not Given$/i.test(p));
    const wide = closer.filter((p) => WIDE_PART.test(p));
    const rest = closer.filter((p) => !WIDE_PART.test(p));
    region = wide.join(', ') || undefined;
    site = rest[0];
    subregion = rest.slice(1).join(', ') || undefined;
  }
  const kind = /made|origin/.test(l) ? 'made in' : /issue/.test(l) ? 'issued in' : /used/.test(l) ? 'used in'
    : /associated/.test(l) ? 'associated with' : 'from';
  const words = bought ? 'purchased in' : `${hedge ? `${hedge} ` : ''}${kind}${near ? ' near' : ''}`;
  return { type: words[0].toUpperCase() + words.slice(1), country, region, subregion, site, ...(governorate ? { governorate } : {}) };
}

/** The statement that places the object in Egypt, if the record has one. The closest statement wins. */
export function egyptPlace(r: Si): SiPlace | undefined {
  const all = (r.content?.freetext?.place ?? []).filter((p) => p.content)
    .map((p) => siPlace(p.label, p.content!.trim())).filter((p): p is SiPlace => !!p);
  return all.find((p) => p.site && /made|from/i.test(p.type)) ?? all.find((p) => p.site) ?? all.find((p) => /made|from/i.test(p.type)) ?? all[0];
}

/**
 * The number of the object and the number of its lot. The Freer, the Sackler and Cooper Hewitt give each object an
 * accession number of its own. The two other museums number the gift or the purchase ("003289" is on 93 objects)
 * and give the object an "ID Number" (American History) or a "USNM Number" (Natural History). "999999" on 91 objects
 * of Natural History stands for a lot that is not known, and is left out.
 */
export function siNumbers(unit: string, ids: Labelled[] | undefined): { accession?: string; own?: Fact; lot?: Fact } {
  const accession = texts(ids, /^accession number$/i)[0];
  if (unit !== 'nmah' && unit !== 'nmnhanthro') return { accession };
  const usnm = texts(ids, /^usnm number$/i)[0];
  const id = texts(ids, /^id number$/i)[0];
  const lot = accession ?? texts(ids, /^nonaccession number$/i)[0];
  return {
    ...(usnm ? { own: { k: 'USNM number', v: usnm } } : id ? { own: { k: 'ID number', v: id } } : {}),
    ...(lot && !/^9{5,}$/.test(lot) ? { lot: { k: 'accession lot', v: lot } } : {}),
  };
}

export function mapSi(r: Si, unit: string, place: SiPlace): ObjIn {
  const d = r.content?.descriptiveNonRepeating ?? {};
  const ft = r.content?.freetext ?? {};
  const sid = d.record_ID!;
  const types = texts(ft.objectType);
  const dims = (ft.physicalDescription ?? []).filter((x) => /dimension|measure|width|length|height|diameter|depth|circumference/i.test(x.label ?? ''))
    .map((x) => (/^(?:dimensions|measurements)$/i.test(x.label ?? '') ? x.content : `${x.label}: ${x.content}`)).join('; ');
  const siteName = texts(ft.name, /^site name$/i)[0];
  const numbers = siNumbers(unit, ft.identifier);
  return {
    sid, slug: siSlug(sid), url: d.record_link || d.guid || `https://collections.si.edu/search/results.htm?q=record_ID:${sid}`,
    name: types.join(', ') || undefined, title: d.title?.content,
    classification: (r.content?.indexedStructured?.object_type ?? []).join('; ') || undefined,
    medium: texts(ft.physicalDescription, /^(?:medium|physical description)$/i).join('; ').replace(/^Medium:\s*/i, '') || undefined,
    about: texts(ft.notes, /^(?:description|description \(brief\)|notes)$/i).join(' '),
    dateText: texts(ft.date, /^(?:date|date made|period of administration|regnal date|associated date)$/i)[0],
    period: texts(ft.date, /^period$/i)[0], culture: texts(ft.culture).join('; ') || undefined,
    dimensions: dims || undefined,
    accession: numbers.accession,
    moreFacts: [numbers.own, numbers.lot].filter((f): f is Fact => !!f),
    creditLine: texts(ft.creditLine)[0],
    provenance: texts(ft.notes, /^provenance$/i).join(' ') || undefined,
    maker: texts(ft.name, /^(?:artist|maker|manufacturer|issuing authority)$/i).join('; ') || undefined,
    spot: {
      type: place.type, country: place.country, region: place.region, subregion: place.subregion, site: place.site, locale: siteName,
      ...(place.governorate ? { regionIs: 'governorate' as const } : {}),
    },
    x: { unit },
    // "Note" in the National Numismatic Collection is paper money: the name of the collection tells the kind.
    kindText: {
      name: types.join(', ') || undefined, title: d.title?.content,
      classification: (r.content?.indexedStructured?.object_type ?? []).join('; ') || undefined,
      collection: texts(ft.setName).join('; ') || undefined,
    },
  };
}

function main(): void {
  const manifest = manifestFor(['museums/smithsonian/']);
  const run = new ObjectRun({
    key: 'si', source: 'source/smithsonian-open-access', by: 'ingest/objects-smithsonian',
    holder: (o) => HOLDER[String(o.x?.unit)].holder, creditName: (o) => HOLDER[String(o.x?.unit)].name,
    at: harvestMonth(manifest.values()),
  });
  for (const unit of SI_UNITS) {
    const file = join(RAW, 'museums', 'smithsonian', unit, 'records.jsonl');
    if (!existsSync(file)) { console.log(`smithsonian: no records for ${unit}`); continue; }
    for (const r of readJsonl<Si>(file)) {
      const d = r?.content?.descriptiveNonRepeating;
      if (!d?.record_ID) { run.leftOut('not a record'); continue; }
      if (d.metadata_usage?.access !== 'CC0') { run.leftOut('the record is not under CC0'); continue; }
      const place = egyptPlace(r);
      if (!place) { run.leftOut('the museum does not place the object in Egypt'); continue; }
      run.add(mapSi(r, unit, place));
    }
  }
  run.finish();
}

if (import.meta.main) main();
