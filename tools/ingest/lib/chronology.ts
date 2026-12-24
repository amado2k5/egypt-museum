// Time helpers: the thirty chapters, dynasties, and the reading of period words that museums use.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';
import type { DateV } from './types.ts';

export type Chapter = {
  n: number; id: string; label: string; long: string; start: number; end: number | null; hue: number;
  dynasties?: number[]; src: Record<string, string>;
};

export const CHAPTERS: Chapter[] =
  JSON.parse(readFileSync(join(ROOT, 'schema', 'periods.json'), 'utf8')).chapters;

/** The precision of a year of a chapter: before 664 BCE the chronology is approximate. */
export const chapterPrecision = (y: number): 'circa' | 'year' => (y < -664 ? 'circa' : 'year');

const THIS_YEAR_CAP = 9999;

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
  return best;
}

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

/** The last year that a start can mean: "the 1st century BCE" (y -100) can be as late as 1 BCE (-1). */
function latestYear(d: DateV): number {
  const w = WIDTH[d.p ?? ''];
  if (!w) return d.y;
  return d.y < 0 ? -((Math.ceil(-d.y / w) - 1) * w + 1) : Math.ceil(d.y / w) * w;
}

/** The first year that an end can mean: "the 1st century" (y 100) can be as early as the year 1. */
function earliestYear(d: DateV): number {
  const w = WIDTH[d.p ?? ''];
  if (!w) return d.y;
  return d.y < 0 ? -Math.ceil(-d.y / w) * w : (Math.ceil(d.y / w) - 1) * w + 1;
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
export function yearText(y: number): string {
  return y < 0 ? `${-y} BCE` : `${y}`;
}
