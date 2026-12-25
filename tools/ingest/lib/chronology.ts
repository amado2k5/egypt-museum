// Time helpers: the thirty chapters, dynasties, and the reading of period words that museums use.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { centuryName, centuryOf } from '../../../site/lib/dates.ts';
import { ROOT } from './paths.ts';
import type { DateV, Rel } from './types.ts';

export type Chapter = {
  n: number; id: string; label: string; long: string; start: number; end: number | null; hue: number;
  dynasties?: number[]; src: Record<string, string>;
};

export const CHAPTERS: Chapter[] =
  JSON.parse(readFileSync(join(ROOT, 'schema', 'periods.json'), 'utf8')).chapters;

/** The precision of a year of a chapter: before 664 BCE the chronology is approximate. */
export const chapterPrecision = (y: number): 'circa' | 'year' => (y < -664 ? 'circa' : 'year');

const THIS_YEAR_CAP = 9999;

/** Every chapter that a dynasty belongs to, the earliest first. Dynasty 11 belongs to two. */
export const chaptersOfDynasty = (n: number): Chapter[] => CHAPTERS.filter((c) => c.dynasties?.includes(n));

/** The chapter that holds a year. Where chapters overlap, the shortest one that holds the year wins. */
export function chapterForYear(y: number): Chapter | undefined {
  let best: Chapter | undefined;
  let bestSpan = Infinity;
  for (const c of CHAPTERS) {
    const end = c.end ?? THIS_YEAR_CAP;
    if (y >= c.start && y < end) {
      const span = end - c.start;
      if (span < bestSpan) { best = c; bestSpan = span; }
    }
  }
  // Between two chapters lie the years 1801 to 1805. The last year of a chapter belongs to it (the French left Egypt in the autumn of 1801),
  // and the years after it to the next one, which tells how Muhammad Ali came to power.
  return best ?? CHAPTERS.find((c) => c.end === y) ?? (y > CHAPTERS[0]!.start ? CHAPTERS.filter((c) => c.start > y).sort((a, b) => a.start - b.start)[0] : undefined);
}

/**
 * The day on which a chapter began, for the years in which one followed another: the school of Bahr el-Baqar was bombed in April 1970, and Nasser
 * died in September. The chapter's page tells the event of the day.
 */
const FIRST_DAY: Record<number, [month: number, day: number]> = {
  868: [9, 15], 969: [7, 9], 1171: [9, 13], 1250: [5, 2], 1382: [11, 26], 1517: [1, 22], 1798: [6, 1], 1882: [7, 11], 1922: [2, 28], 1953: [6, 18], 1970: [9, 28], 2011: [1, 25],
};

/** The chapter of a dynasty number (1 to 31). Dynasty 11 belongs to two chapters; the earlier is returned. */
export function chapterForDynasty(n: number): Chapter | undefined {
  return CHAPTERS.find((c) => c.dynasties?.includes(n));
}

// Words that name a chapter, in the order they are tested. The first match in the text wins.
const WORDS: [RegExp, string][] = [
  [/pala?eolithic|neolithic|predynastic|pre-dynastic|badarian|naqada|protodynastic|dynasty 0\b/i, 'period/before-writing'],
  [/early dynastic|archaic period|thinite/i, 'period/early-dynastic'],
  [/old kingdom/i, 'period/old-kingdom'],
  [/first intermediate/i, 'period/first-intermediate'],
  [/middle kingdom/i, 'period/middle-kingdom'],
  [/second intermediate|hyksos/i, 'period/second-intermediate'],
  [/new kingdom|ramesside|amarna period|thutmoside/i, 'period/new-kingdom'],
  [/third intermediate|kushite period|libyan period/i, 'period/third-intermediate'],
  [/late period|saite|persian period|achaemenid/i, 'period/late-period'],
  [/ptolema|macedonian|hellenistic/i, 'period/ptolemaic'],
  [/roman/i, 'period/roman'],
  [/byzantine|coptic|late antique|late antiquity/i, 'period/byzantine-coptic'],
  [/rashidun/i, 'period/arab-conquest-rashidun'],
  [/umayyad/i, 'period/umayyad'],
  [/tulunid/i, 'period/tulunid'],
  [/ikhshidid/i, 'period/ikhshidid'],
  [/abbasid/i, 'period/abbasid'],
  [/fatimid/i, 'period/fatimid'],
  [/ayyubid/i, 'period/ayyubid'],
  [/bahri/i, 'period/bahri-mamluk'],
  [/burji|circassian/i, 'period/burji-mamluk'],
  [/ottoman/i, 'period/ottoman'],
  [/khedi/i, 'period/khedivate'],
];

/** Every chapter named in a period text, in the order of their first appearance. */
export function chaptersInText(text: string | undefined): string[] {
  if (!text) return [];
  const hits: [number, string][] = [];
  for (const [re, id] of WORDS) {
    const m = re.exec(text);
    if (m) hits.push([m.index, id]);
  }
  hits.sort((a, b) => a[0] - b[0]);
  return [...new Set(hits.map((h) => h[1]))];
}

/**
 * The chapters that the period words of a museum object may mean. A word that spans two chapters gives both, and
 * the dates of the object choose between them: "Greco-Roman" is the time of the Ptolemies and of Rome (the word
 * "Roman" inside it does not make the object Roman), and "Mamluk" with no closer word is the Bahri or the Burji
 * line.
 */
export function periodChapters(text: string | undefined): string[] {
  if (!text) return [];
  const greco = /\bgr(?:a?e)co[- ]?roman\b/gi;
  const out = chaptersInText(text.replace(greco, ' '));
  const add = (ids: string[]) => { for (const id of ids) if (!out.includes(id)) out.push(id); };
  if (/\bgr(?:a?e)co[- ]?roman\b/i.test(text)) add(['period/ptolemaic', 'period/roman']);
  if (/\bmamluk/i.test(text) && !/\b(?:bahri|burji|circassian)\b/i.test(text)) add(['period/bahri-mamluk', 'period/burji-mamluk']);
  return out;
}

/** True when a chapter comes within `slack` years of the span from `lo` to `hi`. */
export function chapterNear(id: string, lo: number, hi: number, slack = 60): boolean {
  const c = CHAPTERS.find((x) => x.id === id);
  if (!c) return false;
  return hi + slack >= c.start && lo - slack <= (c.end ?? THIS_YEAR_CAP);
}

/** Dynasty numbers named in a text such as "Dynasty 12–13" or "Dynasty 18, early". */
export function dynastiesInText(text: string | undefined): number[] {
  if (!text) return [];
  const out: number[] = [];
  const m = /dynast(?:y|ies)\s+(\d{1,2})(?:\s*[–-]\s*(?:early |late |mid )?(?:dynasty\s+)?(\d{1,2}))?/i.exec(text);
  if (m) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a >= 0 && a <= 31 && b >= a && b <= 31) for (let i = a; i <= b; i++) out.push(i);
  }
  return out;
}

/** The width in years of a date that is not exact: a century is 100 years wide. */
const WIDTH: Record<string, number> = { decade: 10, century: 100, millennium: 1000 };

/**
 * The width of this date. A date "to the millennium" that says 1772 BCE was typed as a year that is not certain, and
 * not as "the 2nd millennium BCE", which Wikidata writes as 2000 BCE: the year itself is meant, and a round
 * hundred is its century. Wikidata writes the 1st century as the year 1 and also as the year 100.
 */
function widthOf(d: DateV): number {
  const w = WIDTH[d.p ?? ''] ?? 0;
  // The first year or the last one: "the 3rd millennium BCE" is stored as 3000 BCE and as 2001 BCE.
  const round = (n: number) => d.y % n === 0 || Math.abs(d.y % n) === 1;
  if (!w || round(w)) return w;
  return round(100) ? 100 : 0;
}

/** The last year that a start can mean: "the 1st century BCE" (y -100) can be as late as 1 BCE (-1). */
function latestYear(d: DateV): number {
  const w = widthOf(d);
  if (!w) return d.y;
  return d.y < 0 ? -((Math.ceil(-d.y / w) - 1) * w + 1) : Math.ceil(d.y / w) * w;
}

/**
 * The chapter of a date. A date that is known only to its millennium gives a chapter where the whole millennium
 * lies in one: "the 5th millennium BCE" is before writing, and "the 2nd millennium BCE" can be the Middle Kingdom,
 * the New Kingdom or the time between them.
 */
export function chapterForDate(d: DateV | undefined, y: number | undefined = d?.y, end?: DateV): Chapter | undefined {
  if (!d || y === undefined) return undefined;
  if (d.p === 'millennium' && widthOf(d)) {
    const [a, b] = [chapterForYear(earliestYear(d)), chapterForYear(latestYear(d))];
    return a && a === b ? a : undefined;
  }
  const first = FIRST_DAY[y];
  const before = (x: DateV): boolean => x.y < y || (x.y === y && x.m !== undefined && (x.m < first![0] || (x.m === first![0] && x.d !== undefined && x.d < first![1])));
  // An event that went on over that day belongs to the chapter that it led to: the Fatimids came in February 969 and took the country in July.
  if (first && d.y === y && before(d) && (!end || before(end))) return chapterForYear(y - 1);
  return chapterForYear(y);
}

/**
 * The chapter that the name of a state says ("Ptolemaic Kingdom", "Byzantine Empire"), where the years of the state
 * do not contradict it. A state often begins long before its time in Egypt: the first year of the Roman Republic is
 * 509 BCE.
 */
export function chapterOfState(label: string, start: DateV | undefined, end: DateV | undefined): string | undefined {
  if (/holy roman/i.test(label)) return undefined;
  return chaptersInText(label).find((id) => {
    const c = CHAPTERS.find((x) => x.id === id);
    if (!c) return false;
    return (!start || latestYear(start) < (c.end ?? THIS_YEAR_CAP)) && (!end || earliestYear(end) > c.start);
  });
}

/** The first year that an end can mean: "the 1st century" (y 100) can be as early as the year 1. */
function earliestYear(d: DateV): number {
  const w = widthOf(d);
  if (!w) return d.y;
  return d.y < 0 ? -Math.ceil(-d.y / w) * w : (Math.ceil(d.y / w) - 1) * w + 1;
}

/** The one year that stands for a date when a chapter is chosen: the middle of the time that the date can mean. */
export function yearFor(d: DateV): number {
  if (d.p === 'decade') return Math.floor(d.y / 10) * 10 + 5;
  return widthOf(d) ? Math.round((earliestYear(d) + latestYear(d)) / 2) || 1 : d.y;
}

/** True when a chapter comes near the time that the dates of a record allow. A record with no dates contradicts nothing. */
export function fitsDates(id: string, start: DateV | undefined, end: DateV | undefined): boolean {
  if (!start && !end) return true;
  const [lo, hi] = [earliestYear((start ?? end)!), latestYear((end ?? start)!)];
  // From the Late Period on the years of a chapter are known to the year; before it the chronologies differ by decades.
  return chapterNear(id, lo, hi, lo > -700 ? 5 : 60);
}

/**
 * True when the end of a record cannot belong to its start: the start is before the common era, the end is after
 * it, and the shortest span that the two dates allow is longer than a life (130 years) or than any dynasty of
 * Egypt (1,000 years). This is the mark of a slip of the sign in the source: Wikidata had "+0715" for the end of
 * the Twenty-second Dynasty, which began in 945 BCE, and "+1213" for the death of a man born in the second
 * millennium BCE. A man born "in the 1st century BCE" who died in 36 CE is not such a case: the span is counted
 * from the last year of that century. The museum does not guess the right year; the tool leaves the end out.
 */
export function endCannotBe(cls: string, kind: string, start: DateV | undefined, end: DateV | undefined): boolean {
  if (!start || !end || start.y >= 0 || end.y <= 0) return false;
  const span = earliestYear(end) - latestYear(start);
  if (cls === 'person') return span > 130;
  if (cls === 'state' && kind === 'dynasty') return span > 1000;
  return false;
}

const EXACT = new Set(['day', 'month', 'year']);
export const COARSE = new Set(['decade', 'century', 'millennium']);
/** A date that the source gives to the year or sharper, and does not mark as approximate. */
export const isExactDate = (d: DateV | undefined): d is DateV => d !== undefined && EXACT.has(d.p ?? 'year');

/**
 * Which of two dates stays when the end stands before the start. Wikidata writes "the 13th century" as the year 1300, so a man
 * who was born in that century and died in 1260 seems to die before his birth. The century holds the exact year, and the two do not
 * contradict: the exact one stays. Two exact dates, or two that cannot meet, say nothing that can be trusted.
 */
export function sharperDate(start: DateV, end: DateV): 'start' | 'end' | undefined {
  if (isExactDate(start) === isExactDate(end) || earliestYear(start) > latestYear(end)) return undefined;
  return isExactDate(end) ? 'end' : 'start';
}

/** The months of the Hijri year, in the spellings of islam.museum. */
const HIJRI_MONTHS: [RegExp, number][] = [
  [/^muharram$/i, 1], [/^safar$/i, 2], [/^rabi' (?:i|al-awwal)$/i, 3], [/^rabi' (?:ii|al-thani|al-akhir)$/i, 4],
  [/^jumada (?:i|al-ula)$/i, 5], [/^jumada (?:ii|al-akhira|al-thaniya)$/i, 6], [/^rajab$/i, 7], [/^sha'ban$/i, 8], [/^ramadan$/i, 9],
  [/^shawwal$/i, 10], [/^dhu(?:'l| al)-qa'da$/i, 11], [/^dhu(?:'l| al)-hijja$/i, 12],
];
/**
 * The year of the common era of a death, when the text gives the month beside the Hijri year: "died Dhu'l-Hijja 874" is June 1470,
 * and a table of years alone says 1469. Nothing when the text names no month, or when the month lies in two years.
 */
export function yearOfHijriDeath(text: string, ah: number): number | undefined {
  const plain = text.replace(/[\u2019\u02bf\u02be]/g, "'");
  const m = new RegExp(`(?:\\bd\\.|\\bdied|\\bdeath)[^.;()0-9]{0,40}?(?:(\\d{1,2})(?:st|nd|rd|th)?\\s+)?((?:muharram|safar|rabi'|jumada|rajab|sha'ban|ramadan|shawwal|dhu(?:'l| al)-(?:qa'da|hijja))(?: (?:ii?|al-[a-z]+))?)\\s+${ah}\\b`, 'i').exec(plain);
  const month = m && HIJRI_MONTHS.find(([re]) => re.test(m[2]!))?.[1];
  if (!month) return undefined;
  const first = hijriNewYear(ah) + 30 * (month - 1) - Math.floor((month - 1) / 2);
  const [a, b] = m![1] ? [first + Number(m![1]) - 1, first + Number(m![1]) - 1] : [first, first + 28];
  return yearOfDay(a) === yearOfDay(b) ? yearOfDay(a) : undefined;
}

/**
 * What is wrong with the two dates of a life, or nothing.
 * - Two exact dates that are more than 130 years apart belong to no one. Which of the two is wrong is not known.
 * - A birth to the day or the month in one of the years 1 to 99, with no death, is a year of two digits: "+0085-03"
 *   stands for 1985.
 */
export function lifeCannotBe(start: DateV | undefined, end: DateV | undefined): 'both' | 'start' | undefined {
  if (isExactDate(start) && isExactDate(end) && end.y - start.y > 130) return 'both';
  if (start && !end && start.y > 0 && start.y < 100 && (start.p === 'day' || start.p === 'month')) return 'start';
  return undefined;
}

/**
 * The chapters of a state that is known by its first and its last year, the one it lived in longest first. Hatti began
 * ten years before the end of the Middle Kingdom, and it is a state of the New Kingdom. A chapter that it filled almost
 * as long is named too (the Mamluk sultanate has two), and the first one in which it lived for twenty years.
 */
export function chaptersOfSpan(start: DateV | undefined, end: DateV | undefined): string[] {
  if (!start || !end || end.y <= start.y) return [];
  const spans = CHAPTERS.map((c) => ({ id: c.id, years: Math.min(end.y, c.end ?? THIS_YEAR_CAP) - Math.max(start.y, c.start) })).filter((x) => x.years > 0);
  const longest = [...spans].sort((a, b) => b.years - a.years)[0];
  if (!longest) return [];
  const more = spans.filter((x) => x !== longest && (x.years >= 0.8 * longest.years || x === spans.find((f) => f.years >= 20)));
  return [longest, ...more].slice(0, 3).map((x) => x.id);
}

/**
 * True for a person whom the source describes as an ancient Egyptian and whose years lie in the Middle Ages or later:
 * "Ancient Egyptian high priest", died 1259. The year has lost its minus. An "Ancient
 * Egypt contemporary poet" born in 1935 is no ancient Egyptian, and an ancient Egyptian astrologer of the fifth century is one.
 */
export const signIsMissing = (desc: string | undefined, start: DateV | undefined, end: DateV | undefined): boolean =>
  /^(?:ancient egyptian\b|\d+(?:st|nd|rd|th) dynasty\b)/i.test(desc ?? '') && ((end ?? start)?.y ?? 0) >= 700;

/**
 * The years in which a person was active, as one text: "1978/2008". A date that the source gives to the century
 * is one year there ("+0300"), and that year must not stand on a page: it is "3rd century".
 */
export function activeText(from: DateV | undefined, to: DateV | undefined): string {
  const coarse = (d: DateV | undefined) => (d?.p === 'century' ? centuryName(centuryOf(d.y)) : undefined);
  const [a, b] = [coarse(from), coarse(to)];
  if (a || b) return [...new Set([a ?? (from ? yearText(from.y) : undefined), b ?? (to ? yearText(to.y) : undefined)])].filter(Boolean).join(' to ');
  return `${from?.y ?? ''}/${to?.y ?? ''}`;
}
/**
 * A life of more than 110 years that is not longer than 130: the dates stay, for tradition gives Shenute 118 years, and
 * the note of the death says how long a life the two dates make.
 */
export const longLife = (start: DateV | undefined, end: DateV | undefined): string | undefined =>
  isExactDate(start) && isExactDate(end) && end.y - start.y > 110 && end.y - start.y <= 130 ? `the two dates of the source make a life of ${end.y - start.y} years` : undefined;

/** A note with one more remark. */
export const addNote = (d: DateV, more: string): DateV => ({ ...d, note: d.note ? `${d.note}; ${more}` : more });

/** The Julian day number of the first day of a year of the Hijra, in the tabular calendar (16 July 622). */
const hijriNewYear = (h: number): number => 1948440 + 354 * (h - 1) + Math.floor((3 + 11 * h) / 30);
/** The year of the common era that holds a day: Julian before 15 October 1582, as the sources write it. */
function yearOfDay(jd: number): number {
  const greg = jd >= 2299161;
  const a = greg ? jd + 32044 : jd + 32082;
  const b = greg ? Math.floor((4 * a + 3) / 146097) : 0;
  const c = greg ? a - Math.floor((146097 * b) / 4) : a;
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return 100 * b + d - 4800 + Math.floor(m / 10);
}
/**
 * A year of the Hijra as a date of the common era. The year falls in two years of the common era, and the source
 * does not say in which: the date is "about" the first of them, and the note gives the year of the source and both.
 */
export function dateFromHijriYear(h: number): DateV | undefined {
  if (!Number.isInteger(h) || h < 1 || h > 1500) return undefined;
  const a = yearOfDay(hijriNewYear(h));
  const b = yearOfDay(hijriNewYear(h + 1) - 1);
  return a === b ? { y: a, p: 'year', note: `AH ${h}` } : { y: a, p: 'circa', note: `AH ${h}, which is ${a} to ${b}` };
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];
/**
 * The years that stand at the head of the name of an event: "1948 Palestine war", "1935-36 protests in Egypt",
 * "November 2011 uprising in Egypt". Used where the source gives the event no date.
 */
export function yearsInName(label: string): { start: DateV; end?: DateV } | undefined {
  const note = 'from the name of the event';
  const m = /^(?:([A-Z][a-z]+) )?(1\d{3}|20\d{2})(?:\s*[-\u2013/]\s*(\d{4}|\d{2}))?(?=[ ,])/.exec(label);
  if (!m) return undefined;
  const y = Number(m[2]);
  const month = m[1] ? MONTH_NAMES.indexOf(m[1]) + 1 : 0;
  if (m[1] && !month) return undefined;
  if (!m[3]) return { start: month ? { y, m: month, p: 'month', note } : { y, p: 'year', note } };
  const to = m[3].length === 2 ? Math.floor(y / 100) * 100 + Number(m[3]) : Number(m[3]);
  return to > y && to - y < 100 ? { start: { y, p: 'year', note }, end: { y: to, p: 'year', note } } : undefined;
}

/** A date in a few words, for a note: "March 1969", "1166 BCE". */
export const shortDate = (d: DateV): string => `${d.m ? `${MONTH_NAMES[d.m - 1]} ` : ''}${yearText(d.y)}`;

/** A Wikidata time value ("+1250-00-00" with a precision) as a date. Returns undefined for unusable values. */
export function dateFromWikidata(v: { t: string; p: number; j?: number } | undefined): DateV | undefined {
  if (!v || typeof v.t !== 'string') return undefined;
  const m = /^([+-])(\d{1,7})-(\d\d)-(\d\d)/.exec(v.t);
  if (!m) return undefined;
  let y = Number(m[2]);
  if (y === 0) return undefined;
  if (m[1] === '-') y = -y;
  const month = Number(m[3]);
  const day = Number(m[4]);
  const out: DateV = { y };
  if (v.p >= 11 && month >= 1 && month <= 12 && day >= 1 && day <= 31) { out.m = month; out.d = day; out.p = 'day'; }
  else if (v.p === 10 && month >= 1 && month <= 12) { out.m = month; out.p = 'month'; }
  else if (v.p === 9) out.p = 'year';
  else if (v.p === 8) out.p = 'decade';
  else if (v.p === 7) out.p = 'century';
  else if (v.p <= 6) out.p = 'millennium';
  if (v.j && y > 1582) out.cal = 'julian';
  return out;
}

/** "2686 BCE", "641", "about 1350 BCE". Used in descriptions; pages use their own formatter. */
/**
 * The years of a life that the description of the source states, "Egyptian actress (1901–1983)", where one of the two
 * is the year of the record and the other is not. A reign or an office ("Emperor (69–79)") is no life.
 */
export function otherYearInDescription(desc: string | undefined, start: DateV | undefined, end: DateV | undefined): { at: 'start' | 'end'; year: number } | undefined {
  const m = /\((?:born |b\. |c\. )?(\d{3,4})\s*[-–—\/]\s*(?:c\. )?(\d{3,4})\)/.exec(desc ?? '');
  if (!m || !start || !end || COARSE.has(start.p ?? '') || COARSE.has(end.p ?? '')) return undefined;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if (b - a < 20 || !isLife(desc!.slice(0, m.index), a, b, start, end)) return undefined;
  if (b === end.y && a !== start.y) return { at: 'start', year: a };
  if (a === start.y && b !== end.y) return { at: 'end', year: b };
  return undefined;
}

/** A person who rules, or who holds an office: two years behind such a word are as a rule the years of the office. */
const RULES = /\b(?:king|queen|emperor|empress|pharaoh|sultan|caliph|shah|emir|amir|khedive|vizier|wazir|w[aā]li|viceroy|governor|satrap|minister|president|chairman|chairperson|head|leader|founder|consort|patriarch|archbishop|bishop|pope|priest|imam|judge|commander|activist)s?\b/i;
/** The largest distance between two sources for the year of one birth or one death. */
const NEAR = 15;

/** True when two years in a description are a life, and no reign: both are near the dates of the record, or a person of no office lived so long. */
function isLife(before: string, from: number, to: number, start: DateV | undefined, end: DateV | undefined): boolean {
  if (start && end && Math.abs(from - start.y) <= NEAR && Math.abs(to - end.y) <= NEAR) return true;
  return to - from >= 40 && !RULES.test(before);
}

const YEARS_OF_LIFE = /\s*\(\s*(?<sign>born|died|b\.|d\.|\*|†)?\s*(?:(?:in|on|c\.?|ca\.?|circa|about|after|before)\s*)*(?:(?:\d{1,2}(?:st|nd|rd|th)?\s+)?[A-Z][a-z]+\.?\s+(?:\d{1,2},\s*)?)?(?<a>\d{3,5})\s*(?<e1>BCE|B\.C\.(?:E\.)?|CE|AD|BC)?(?:\s*(?:[-–—/]+|to)\s*(?:(?:c\.?|ca\.?|circa|about|d\.|died)\s*)*(?:(?:\d{1,2}\s+)?[A-Z][a-z]+\s+)?(?<b>\d{2,5})?\s*(?<e2>BCE|B\.C\.(?:E\.)?|CE|AD|BC)?)?\s*\)/gu;

/** Other ways to write a life: "1868-1919, Egyptian politician", "Palestinian historian, 1944-2004", "Footballer, born 2003", "(b. 1927, d. 2013)", "(6/4/1939-19/11/2015)". */
const LIFE_FORMS: RegExp[] = [
  /^(?:c\. ?)?(\d{3,4})\s*[-–—]\s*(?:c\. ?)?(?:[A-Z][a-z]+ )?(\d{3,4})\s*,?\s+(?=\p{L})/u,
  /,?\s+(\d{3,4})\s*[-–—]\s*(\d{3,4})$/u,
  /\s*\(b\. (\d{3,4}), d\. (\d{3,4})\)/u,
  /\s*\((?:\d{1,2}\/){2}(\d{4})\s*[-–—]\s*(?:\d{1,2}\/){2}(\d{4})\)/u,
  /\s*\([-–—](\d{3,4})\)/u,
  /,?\s+(?:who was )?born (?:in |on )?(?:\d{1,2} )?(?:[A-Z][a-z]+ )?(\d{4})$/u,
];

/**
 * The line of a person without the years of the life, when the record has a date of its own: the page prints that date
 * with its source, and in 129 lines the source gives another year there than in its statement. "Egyptian actress
 * (1901–1983)" becomes "Egyptian actress". The years of a reign stay: "Roman emperor (69–79)". Two numbers without an era
 * behind a person of before our era are always a machine's ("Egyptian pharaoh (1000–0874)") and go.
 */
export function withoutLifeYears(desc: string, start: DateV | undefined, end: DateV | undefined): string {
  if (!start && !end) return desc;
  let out = desc.replace(YEARS_OF_LIFE, (all: string, ...rest: unknown[]) => {
    const g = rest.at(-1) as { sign?: string; a: string; b?: string; e1?: string; e2?: string };
    const at = rest.at(-3) as number;
    if (g.sign) return '';
    const bce = /^B/.test(g.e2 ?? g.e1 ?? '');
    const [a, b] = [Number(g.a) * (bce ? -1 : 1), g.b === undefined ? undefined : Number(g.b) * (bce ? -1 : 1)];
    if (b === undefined) return /[-–—]\s*\)$/.test(all) && start && Math.abs(a - start.y) <= NEAR ? '' : all;
    if (!bce && ((end ?? start)!.y < 0 || b < a || b > 2100)) return '';
    return isLife(desc.slice(0, at), a, b, start, end) ? '' : all;
  }).replace(/\s{2,}/g, ' ').replace(/\s+([,;.])/g, '$1').trim();
  for (const form of LIFE_FORMS) {
    const m = form.exec(out);
    if (!m) continue;
    const [a, b] = [Number(m[1]), m[2] === undefined ? undefined : Number(m[2])];
    const near = b === undefined ? [start, end].some((d) => d && Math.abs(d.y - a) <= NEAR) : isLife(out.slice(0, m.index) + out.slice(m.index + m[0].length), a, b, start, end);
    if (near) out = (out.slice(0, m.index) + out.slice(m.index + m[0].length)).trim();
  }
  return out && out.charAt(0).toUpperCase() + out.slice(1);
}

export function yearText(y: number): string {
  return y < 0 ? `${-y} BCE` : `${y}`;
}

/** Year of the Roman conquest of Egypt. */
const ROMAN = -30;
/**
 * A person of ancient Egypt for whom the source names two fathers or two mothers: Siptah, son of Seti II and son of
 * Amenmesse. One of the two at most is right, so both are marked as uncertain. Under the Romans the second father is as a
 * rule the one who adopted (Augustus and Caesar), and both statements stand. Returns the number of relations marked.
 */
export function twoParents(rel: Rel[], year: number | undefined): number {
  if (year === undefined || year >= ROMAN) return 0;
  let marked = 0;
  for (const role of ['father', 'mother']) {
    const of = rel.filter((r) => r[0] === 'child_of' && r[2]?.role === role);
    if (new Set(of.map((r) => r[1])).size < 2) continue;
    for (const r of of) if (r[2]!.cert === undefined) { r[2]!.cert = 'uncertain'; marked++; }
  }
  return marked;
}
