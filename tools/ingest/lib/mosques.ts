// The names of the mosques in Wikidata's bulk import, and the distance between two points.

import { stripHonorifics } from './formulas.ts';

/** The words that say "mosque" at the start of a name: mosque, congregational mosque, small mosque, prayer room. */
const ARABIC = /^(?:ال)?(?:مسجد|جامع|زاوي[ةه]|مصلى|مصلي|مجمع)(?=\s|$)/u;

/**
 * The name of a mosque as people write it. The import gave a number to every repeated name ("مسجد الرحمة 604"), to
 * make it unique in Wikidata; the number is no part of the name. A name that does not say "mosque" (a street, a
 * cemetery, a family) gives nothing, because the entry may be something else. An entry with a name in Latin letters
 * only is left out too: those names are machine translations ("Hubert Grand Mosque"). A typed honorific is taken away as
 * in every record, and the brackets of a verse of the Qur'an become common ones: a second name of a mosque is no verse.
 */
export function cleanMosqueName(ar: string | undefined): string | undefined {
  if (!ar) return undefined;
  const name = stripHonorifics(ar.normalize('NFC')).replace(/\ufd3f/g, '(').replace(/\ufd3e/g, ')').replace(/\u0640/g, '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069{}]/g, '')
    .replace(/\s+/g, ' ').trim().replace(/[\s\-–_.,]*[0-9\u0660-\u0669]+$/u, '').replace(/[\s\-–_.,،]+$/u, '').trim();
  // An honorific that stood inside brackets can take the closing one with it.
  const whole = (name.match(/\(/g)?.length ?? 0) > (name.match(/\)/g)?.length ?? 0) ? `${name})` : name;
  // "مسجد" and nothing more is a kind and not a name.
  return ARABIC.test(whole) && /\s\S{2}/.test(whole) ? whole : undefined;
}

/** The distance between two points in kilometres (a sphere of the mean radius of the Earth). */
export function kmBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(a));
}
