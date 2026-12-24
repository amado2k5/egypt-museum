// The rulers of Islamic Egypt that the museums name on their objects, and the records of this museum.
//
// The records of Cleveland say "Caliphate of al-Mustansir or al-Musta'li, c. AH 475-495" and those of the Met "Mosque
// Lamp of Sultan Barquq". A name such as "al-Mustansir" belongs to three men in this museum, so no general search
// can answer for it. The table was read by hand: each entry gives the years in which the man ruled, and a name counts
// only on an object whose dates meet those years.
import type { Span } from './object-date.ts';

type Entry = { re: RegExp; id: string; from: number; to: number };

const RULERS: Entry[] = [
  { re: /al[’']Mu[’']tamid\b/i, id: 'person/al-mutamid', from: 870, to: 892 },
  { re: /Khumarawayh b\. Ahmad/i, id: 'person/khumarawayh-ibn-ahmad-ibn-tulun', from: 884, to: 896 },
  { re: /Harun b\. Khumarawayh/i, id: 'person/harun-ibn-khumarawayh', from: 896, to: 904 },
  { re: /al-Muktafi\b/i, id: 'person/al-muktafi', from: 902, to: 908 },
  { re: /al- ?Muqtadir\b/i, id: 'person/al-muqtadir', from: 908, to: 932 },
  { re: /al-Qahir\b/i, id: 'person/al-qahir', from: 932, to: 934 },
  { re: /al-Muttaqi\b/i, id: 'person/al-muttaqi', from: 940, to: 944 },
  { re: /al-Muti\b/i, id: 'person/al-muti', from: 946, to: 974 },
  { re: /al-['‘’]?Aziz\b/i, id: 'person/al-aziz-billah', from: 975, to: 996 },
  { re: /al-Hakim\b/i, id: 'person/al-hakim-bi-amr-allah', from: 996, to: 1021 },
  { re: /al[- ]Mustansir\b/i, id: 'person/al-mustansir-1029', from: 1036, to: 1094 },
  { re: /al-Musta[‘’']?l[iī](?![a-z])/i, id: 'person/al-mustali', from: 1094, to: 1101 },
  { re: /al-?['‘’]?Amir\b/i, id: 'person/al-amir-bi-ahkam-allah', from: 1101, to: 1130 },
  { re: /al-Hafiz\b/i, id: 'person/al-hafiz', from: 1130, to: 1149 },
  { re: /\bSultan Barquq\b/i, id: 'person/barquq', from: 1382, to: 1399 },
  { re: /\bQa[iy]tbay\b/i, id: 'person/qaitbay', from: 1468, to: 1496 },
];

/**
 * The rulers that the words name, on an object of these dates. The words count only when they speak of a reign or
 * give a title ("Caliphate of", "reign of", "under the", "Sultan", "Emir"). Two names with "or", and the words
 * "probably" and "or later", leave a doubt, and the edge says so.
 * The table has no entry for the Fatimid al-Zahir and the Abbasid al-Radi, of whom the museum has no record yet, and
 * none for al-Wathiq: the one object that names him is dated to the years after his death.
 */
export function rulersIn(words: string | undefined, span: Span): { id: string; cert?: string }[] {
  const t = words ?? '';
  if (!/\b(?:caliph\w*|reign|sultan|emir)\b|\bqa[iy]tbay\b/i.test(t)) return [];
  const lo = span.start?.y ?? span.end?.y;
  const hi = span.end?.y ?? span.start?.y;
  if (lo === undefined || hi === undefined) return [];
  const got = RULERS.filter((r) => r.re.test(t) && hi >= r.from && lo <= r.to);
  const doubt = /\b(?:probably|possibly|perhaps|or later|or)\b|\?/i.test(t.replace(/\([^)]*\)/g, ' '));
  return got.map((r) => ({ id: r.id, ...(doubt ? { cert: 'uncertain' } : {}) }));
}
