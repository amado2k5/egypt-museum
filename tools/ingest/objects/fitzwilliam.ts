// Objects of the Fitzwilliam Museum, Cambridge, from its collection data (CC0, records only).
//   node tools/ingest/objects/fitzwilliam.ts
// The data is one archive of 689,426 files. It is read as a stream and never unpacked to disk. An object is
// taken when one of its places is in Egypt: a place of finding ("collection") or a place of making ("creation")
// whose name holds the word "Egypt", or whose coordinates lie in Egypt. The coordinates matter: the archive also
// holds coins of Abydos on the Hellespont and of Thebes in Greece.
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { yearText } from '../lib/chronology.ts';
import { saidValue } from '../lib/house-style.ts';
import { readJsonl } from '../lib/jsonl.ts';
import { harvestMonth, manifestFor } from '../lib/manifest.ts';
import { RAW, WORK } from '../lib/paths.ts';
import { isListedPlace } from '../lib/resolve.ts';
import { tarEntries } from '../lib/tar.ts';
import { dynastyTerms, ObjectRun, type ObjIn } from './lib.ts';

type Place = { title: string; lat?: number; lng?: number };
export type Fitz = {
  priref: string; accession?: string; names: string[]; title?: string; description?: string; department?: string;
  categories: string[]; materials: string[]; techniques: string[]; dimensions: string[];
  found: Place[]; made: Place[]; periods: string[]; from?: string; to?: string; makers: string[];
  /** How exact the museum says each end of the date is: "circa", "about", "uncertain", "inferred", "probably". */
  fromP?: string; toP?: string;
  /** The era that the museum states for each end, when it states one: "BC", "BCE", "AD", "CE". */
  fromEra?: string; toEra?: string;
  acquisition?: string;
};

/** The data wraps every value in a list, and a single item is sometimes not in a list. This gives a list. */
const arr = (x: any): any[] => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x]);
/** The first plain value of a value that may be wrapped in lists. */
const one = (x: any): string | undefined => {
  let v = x;
  while (Array.isArray(v)) v = v[0];
  return v === undefined || v === null || typeof v === 'object' ? undefined : String(v);
};
const titles = (x: any): string[] => arr(x).map((t) => one(t?.summary_title)).filter((t): t is string => !!t);

function places(x: any): Place[] {
  return arr(x).map((p) => {
    const lat = Number(one(p?.coordinates?.lat));
    const lng = Number(one(p?.coordinates?.lng));
    return { title: one(p?.summary_title) ?? '', ...(Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : {}) };
  }).filter((p) => p.title);
}

/** True for a point inside Egypt's borders, taken as a box without the Negev and the lands east of the Gulf of Aqaba. */
export function inEgypt(lat: number, lng: number): boolean {
  if (lat < 22 || lat > 31.7 || lng < 24.9 || lng > 36.9) return false;
  if (lng > 34.9 && lat > 28) return false;
  if (lng > 34.25 && lat > 29.6) return false;
  return true;
}

export function isEgyptianPlace(p: Place): boolean {
  if (/\bEgypt\b/i.test(p.title)) return true;
  return p.lat !== undefined && p.lng !== undefined && inEgypt(p.lat, p.lng);
}

export function slimFitz(raw: any): Fitz | undefined {
  const d = raw?.data ?? raw;
  if (!d || typeof d !== 'object') return undefined;
  const ids = arr(d.identifier);
  const priref = one(ids.find((i) => one(i?.type) === 'priref')?.value);
  if (!priref) return undefined;
  const creation = arr(d.lifecycle?.creation)[0] ?? {};
  const date = arr(creation.date)[0] ?? {};
  const acq = arr(d.lifecycle?.acquisition)[0] ?? {};
  const acquisition = [one(acq.method), one(arr(acq.date)[0]?.value), ...arr(acq.agents?.agent).map((a) => one(a?.summary_title))]
    .filter(Boolean).join(', ');
  return {
    priref, accession: one(ids.find((i) => one(i?.type) === 'accession number')?.value),
    names: titles(d.name), title: one(arr(d.title)[0]?.value), description: one(arr(d.description)[0]?.value),
    department: one(d.department?.value ?? arr(d.department)[0]?.value), categories: titles(d.categories),
    materials: arr(d.component).flatMap((c) => titles(c?.materials)).concat(titles(d.materials)),
    techniques: titles(d.techniques),
    dimensions: arr(d.measurements?.dimensions).map((m) => [one(m?.dimension), one(m?.value), one(m?.units)].filter(Boolean).join(' ')).filter(Boolean),
    found: places(arr(d.lifecycle?.collection).flatMap((c) => arr(c?.places))),
    made: places(creation.places), periods: titles(creation.periods),
    from: one(date.from?.value) ?? one(date.value), to: one(date.to?.value) ?? one(date.value),
    fromP: one(date.from?.precision), toP: one(date.to?.precision),
    fromEra: one(date.from?.era), toEra: one(date.to?.era),
    makers: arr(creation.maker?.maker ?? creation.maker).map((m) => one(m?.summary_title)).filter((t): t is string => !!t),
    acquisition: acquisition || undefined,
  };
}

/** A year of the data ("-1773", "1184", "2006-11-20") as a number; undefined for 0 and for other values. */
function year(v: string | undefined): number | undefined {
  const m = /^(-?\d{1,4})(?:-\d\d)?(?:-\d\d)?$/.exec((v ?? '').trim());
  const y = m ? Number(m[1]) : NaN;
  return Number.isInteger(y) && y !== 0 ? y : undefined;
}

/**
 * The years of the data as a reader would write them: "1773–1650 BCE", "30 BCE–14 CE", "1184–1193"; with "c."
 * before them when the museum marks an end of the date as circa, about, inferred or uncertain.
 */
export function dateWords(from: number | undefined, to: number | undefined, approximate = false, ceStated = false): string | undefined {
  if (from === undefined && to === undefined) return undefined;
  const c = approximate ? 'c. ' : '';
  // "120 CE–4 CE": the museum states the era of both years, and they run backward. The words show it as it is.
  if (from !== undefined && to !== undefined && from > to && to > 0 && ceStated) return `${c}${from} CE–${to} CE`;
  if (from === undefined || to === undefined || from === to) return `${c}${yearText((from ?? to)!)}`;
  if (from < 0 && to < 0) return `${c}${-from}–${-to} BCE`;
  // Across the eras both ends say theirs: "664 BCE–332" would be read as 332 BCE.
  if (from < 0 && to > 0) return `${c}${yearText(from)}–${to} CE`;
  return `${c}${yearText(from)}–${yearText(to)}`;
}

/**
 * A place name of the museum in its parts. The museum writes the spot, the site and the country in one string
 * with no mark between them: "foundation deposit of Ahmose Abydos Egypt", "Tell el Amarna ? Egypt". The site is
 * the longest run of up to four words at the end that the table of museum spellings knows; the words before it
 * are the spot. A string with no known site stays whole.
 */
export function fitzPlace(title: string): { site?: string; locale?: string; unsure: boolean } {
  const unsure = /\?|\(or\b|\bor\b/i.test(title);
  const t = title.replace(/\(\s*\?\s*\)|\?/g, ' ').replace(/\(Egypt\)/gi, ' ').replace(/[,\s]+Egypt\s*$/i, ' ').replace(/\s+/g, ' ').trim();
  if (!t || /^Egypt$/i.test(t)) return { unsure };
  // "Amarna, el-" is the index form of "el-Amarna".
  const turned = /^([^,]+),\s*(el-|al-|el |tell el-)$/i.exec(t);
  if (turned) return { site: `${turned[2]}${turned[1]}`, unsure };
  if (/[()]/.test(t)) return { site: t, unsure };
  const words = t.split(' ');
  for (let n = Math.min(4, words.length - 1); n >= 1; n--) {
    const tail = words.slice(-n).join(' ');
    const head = words.slice(0, -n).join(' ');
    if (isListedPlace(tail) && !/\b(?:and|or|near|of|el|al|tell|kom|deir|abu|beni|wadi)$/i.test(head)) return { site: tail, locale: head.replace(/[,;]$/, ''), unsure };
  }
  return { site: t, unsure };
}

export function mapFitz(f: Fitz): ObjIn {
  const found = f.found.filter(isEgyptianPlace);
  const made = f.made.filter(isEgyptianPlace);
  const where = found.length ? found : made;
  const chosen = where.find((p) => !/^\s*\??\s*Egypt\s*(?:\(\?\)|\?)?\s*$/i.test(p.title)) ?? where[0];
  const place = fitzPlace(chosen?.title ?? '');
  // "said to be from Dendera Egypt": the words before the site are a doubt about the find, and no spot.
  const saidToBe = /^said to be(?: from)?$/i.test(place.locale ?? '');
  const approximate = [f.fromP, f.toP].some((p) => !!p && /circa|about|approx|inferred|uncertain|probabl|poss|nearer/i.test(p));
  const ceStated = /^(?:CE|AD)$/i.test((f.toEra ?? '').trim());
  const from = year(f.from);
  const to = year(f.to);
  const uniq = (list: string[]) => [...new Set(list)];
  // 306 objects have the name "unknown": then the kind names the object ("Vessel"), and not the word "Unknown".
  const name = saidValue(f.names[0] ?? '') || undefined;
  return {
    sid: f.priref, url: `https://data.fitzmuseum.cam.ac.uk/id/object/${f.priref}`,
    name, title: f.title, classification: uniq([...f.categories, f.department ?? '']).filter(Boolean).join('; '),
    kindText: { name, title: f.title, classification: f.categories.join('; ') },
    medium: uniq([...f.materials, ...f.techniques]).join(', ') || undefined, about: f.description,
    dateText: dateWords(from, to, approximate, ceStated), begin: from, end: to, trustDates: 'numbers', endEraStated: ceStated,
    period: uniq(f.periods).join(', ') || undefined, dynasty: dynastyTerms(uniq(f.periods)),
    dimensions: f.dimensions.join('; ') || undefined, accession: f.accession,
    maker: uniq(f.makers).join('; ') || undefined,
    spot: {
      type: saidToBe && found.length ? 'Said to be from'
        : `${saidToBe ? 'said to be ' : place.unsure ? 'possibly ' : ''}${found.length ? 'found in' : 'made in'}`.replace(/^./, (c) => c.toUpperCase()),
      country: 'Egypt', site: place.site, locale: saidToBe ? undefined : place.locale,
      // The point that the museum gives for the place. It comes from a geocoder and is often wrong ("Ballas" lies
      // in the Western Desert there), so it never places anything: it only confirms a village of the same name.
      ...(chosen?.lat !== undefined && chosen.lng !== undefined ? { at: [chosen.lat, chosen.lng] as [number, number] } : {}),
    },
    moreFacts: f.acquisition ? [{ k: 'acquisition', v: f.acquisition }] : [],
  };
}

async function load(): Promise<{ rows: Fitz[]; scanned: number; cached: boolean }> {
  const tar = join(RAW, 'museums', 'fitzwilliam', 'fitz-collection-raw-data-main.tar.gz');
  const st = statSync(tar);
  const cacheDir = join(WORK, 'objects', 'raw');
  // v2 keeps how exact the museum says a date is (v1 did not, and 717 "circa" dates were stored as exact years).
  const cache = join(cacheDir, 'fitzwilliam.v2.jsonl');
  // The last part names the set of fields that the work file keeps; it changes when `slimFitz` keeps more.
  const stamp = `${st.size}:${Math.round(st.mtimeMs)}:eras`;
  if (existsSync(cache) && !process.env.EGYPT_FRESH) {
    const lines = [...readJsonl<any>(cache)];
    if (lines[0]?.stamp === stamp) return { rows: lines.slice(1) as Fitz[], scanned: lines[0].scanned, cached: true };
  }
  const rows: Fitz[] = [];
  let scanned = 0;
  for await (const e of tarEntries(tar, (name) => /\/objects-json\/object-\d+\.json$/.test(name))) {
    scanned++;
    // A fast first test on the bytes: most of the 267,125 objects have no place in or near Egypt.
    let raw: unknown;
    try { raw = JSON.parse(e.data.toString('utf8')); } catch { continue; }
    const f = slimFitz(raw);
    if (f && [...f.found, ...f.made].some(isEgyptianPlace)) rows.push(f);
  }
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cache, [JSON.stringify({ stamp, scanned }), ...rows.map((r) => JSON.stringify(r))].join('\n') + '\n');
  return { rows, scanned, cached: false };
}

async function main(): Promise<void> {
  const { rows, scanned, cached } = await load();
  console.log(`fitzwilliam: ${scanned} object files in the archive, ${rows.length} with a place in Egypt${cached ? ' (from the work file)' : ''}`);
  const manifest = manifestFor(['museums/fitzwilliam/']);
  const run = new ObjectRun({
    key: 'fitzwilliam', source: 'source/fitzwilliam-museum', holder: 'holder/fitzwilliam', by: 'ingest/objects-fitzwilliam',
    creditName: 'The Fitzwilliam Museum, Cambridge', at: harvestMonth(manifest.values()),
  });
  for (const f of rows.sort((a, b) => Number(a.priref) - Number(b.priref))) {
    if (/\b(?:replica|reproduction|electrotype|plaster cast|cast|forgery|fake|copy)\b/i.test(f.names.join(' '))) { run.leftOut('marked as a replica, a cast or a forgery'); continue; }
    if (!f.names.length && !f.title) { run.leftOut('no name and no title'); continue; }
    run.add(mapFitz(f));
  }
  run.finish();
}

if (import.meta.main) await main();
