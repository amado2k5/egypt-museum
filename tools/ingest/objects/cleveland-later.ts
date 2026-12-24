// The works of Egypt in the other departments of the Cleveland Museum of Art: Coptic and Islamic textiles, glass,
// metalwork, icons, coins, photographs. `cleveland.ts` hands them over.
//
// Cleveland writes the place, the time and the ruler into one line, its "culture": "Egypt, Tinnis, Tulunid period, Emir
// Khumarawayh b. Ahmad under Caliph al'Mu'tamid, dated 889–90". This file takes the line apart. The whole line stays
// on the record as its period.
import { laterSpan } from '../lib/later-date.ts';
import { rulersIn } from '../lib/later-rulers.ts';
import type { SpotIn } from '../lib/resolve.ts';
import { laterBase } from '../../media/lib/originals.ts';
import { cultureParts, dateWords, type Cma } from './cleveland.ts';
import type { ObjIn } from './lib.ts';

const EGYPT = /\begypt/i;
/** The towns of the line, and the name under which the resolver knows them. "Misr" is Fustat or all of Egypt: no link. */
const TOWNS: [RegExp, string][] = [
  [/\bTinnis\b/i, 'Tinnis'], [/\bAntino[eë]/i, 'Antinoe'], [/\bFustat\b/i, 'Fustat'], [/\bCairo\b/i, 'Cairo'],
  [/\bal-Bahnas[aá]/i, 'Bahnasa'], [/\bTunah\b/i, 'Tunah'], [/\bShata\b/i, 'Shata'], [/\bal Faiy[uû]m\b|\bFayyum\b/i, 'Fayum'],
  [/\bAssiut\b/i, 'Asyut'], [/\bAswan\b/i, 'Aswan'], [/\bAlexandr(?:ia|eia)\b/i, 'Alexandria'], [/\bAbu Mena\b/i, 'Abu Mena'],
];

/** Why a work is left out, or nothing. */
export function laterClevelandLeftOut(c: Pick<Cma, 'culture'>): string | undefined {
  const culture = c.culture?.[0] ?? '';
  // The mint of these coins is Abydos on the Dardanelles for most scholars; the record says "(Egypt)".
  if (/minted at Abydos/i.test(culture)) return 'a coin of a mint that is not surely in Egypt';
  return EGYPT.test(culture) ? undefined : 'the culture is not Egypt';
}

/** "Egypt or Syria", "Probably Egypt", "Egypt ?": the land with the doubt of the museum. */
export function landOf(culture: string): string {
  const first = culture.split(',')[0].trim();
  if (/^africa$/i.test(first)) return 'Egypt';
  const inside = /\(((?:[^()]*\b)?Egypt\b[^()]*)\)/i.exec(culture)?.[1];
  if (EGYPT.test(first) && !inside) return first.replace(/\s*\(?\?\)?/, ' (?)');
  if (inside) return inside.trim();
  return /\bEgypt or Syria\b/i.exec(culture)?.[0] ?? 'Egypt';
}

export function clevelandSpot(culture: string, findSpot?: string): SpotIn {
  if (findSpot) return { type: 'Found at', country: landOf(culture), site: findSpot };
  const country = landOf(culture);
  for (const [re, name] of TOWNS) {
    const m = re.exec(culture);
    if (!m) continue;
    const before = culture.slice(0, m.index);
    const doubt = /\bprobably\s+$/i.test(before) || /^\S*\s*\?/.test(culture.slice(m.index)) ? 'probably ' : '';
    return { type: 'Origin:', country: /fatimid egypt/i.test(country) ? 'Egypt' : country, site: `${doubt}${name}` };
  }
  return { type: 'Origin:', country };
}

/** "Fragment, Sleeve Ornament from a Tunic" of the type Textile is a textile; an icon of wool stays an icon. */
export function clevelandKind(c: Pick<Cma, 'title' | 'type'>): ObjIn['kindText'] {
  const title = c.title ?? '';
  if (/^(?:textile|embroidery|tapestry|lace|velvet)$/i.test(c.type ?? '')) return { name: /\bicon\b/i.test(title) ? 'icon' : 'textile' };
  if (/^garment$/i.test(c.type ?? '')) return { name: 'garment' };
  if (/^coins?$/i.test(c.type ?? '')) return { name: 'coin' };
  if (/^sculpture$/i.test(c.type ?? '') && /\b(?:head|bust|pan)\b/i.test(title)) return { name: 'sculpture' };
  if (/^sculpture$/i.test(c.type ?? '')) return { name: 'architectural element' };
  return { title, classification: c.type };
}

/**
 * The museum gives the front, the back and each piece of a set a record of its own beside the record of the whole:
 * 1933.480, 1933.480.a, 1933.480.b. The whole stands for the work; its parts are no pieces for a map of their own.
 */
export const isPart = (accession: string | undefined): boolean => /^\d{4}\.\d+\.[a-z0-9]{1,2}(?:\.[a-z])?$/i.test(accession ?? '');

export function mapClevelandLater(c: Cma, image: { url?: string; licence?: string } | undefined): ObjIn {
  const sid = String(c.id);
  const culture = c.culture?.[0] ?? '';
  const parts = cultureParts(culture);
  const span = laterSpan(dateWords(c.creation_date), c.creation_date_earliest, c.creation_date_latest);
  const old = (c.creation_date_latest ?? 1) < 250;
  return {
    sid, url: c.url || `https://www.clevelandart.org/art/${c.accession_number}`,
    wikidata: /Q\d+$/.exec(c.external_resources?.wikidata?.[0] ?? '')?.[0],
    title: c.title, classification: c.type, kindText: clevelandKind(c),
    medium: c.technique, about: [c.description, c.did_you_know].filter(Boolean).join(' '),
    dateText: dateWords(c.creation_date), begin: c.creation_date_earliest, end: c.creation_date_latest, trustDates: 'numbers',
    ...(old ? {} : { span }),
    // "Umayyad period (661–750)?" and "Egypt" alone: the line as the museum has it, without the land before it.
    period: /^egypt\s*\??$/i.test(culture.trim()) ? undefined : parts.period, dynasty: parts.dynasty,
    ...(old ? { reign: parts.reign } : { rulers: rulersIn(culture, span) }),
    dimensions: c.measurements, accession: c.accession_number, creditLine: c.creditline,
    provenance: (c.provenance ?? []).map((p) => p.description).filter(Boolean).join(' '),
    spot: clevelandSpot(culture, c.find_spot),
    highlight: c.is_highlight === true, minor: isPart(c.accession_number) || /\bfragments?\b/i.test(c.title ?? ''), shard: 'cleveland-later',
    images: image && c.share_license_status === 'CC0' ? [{ base: laterBase('cleveland', sid), url: image.url ?? c.images?.web?.url, licence: image.licence }] : [],
  };
}
