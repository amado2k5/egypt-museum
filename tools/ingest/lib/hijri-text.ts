// The texts of islam.museum give most years of the Middle Ages in the Hijri calendar, and many of them bare: "(b. 576) ... d. Shawwal
// 659". Beside years of the common era a reader takes them for the year 576. `sayHijri` writes "AH" after such a year. It
// touches a number only when it is a year by the words around it, and
// - a Hijri month stands before it, or
// - it does not fit the dates of the record as a year of the common era, and fits them as a Hijri year.
// A number that fits both ways stays as it is (decision D262).
import { dateFromHijriYear } from './chronology.ts';
import type { DateV } from './types.ts';

const MONTH = /(?:Muharram|Safar|Rabi['’‘ʿ] (?:II?|al-Awwal|al-Thani|al-Akhir)|Jumada (?:II?|al-Ula|al-Awwal|al-Thani|al-Akhira|al-Thaniya)|Rajab|Sha['’‘ʿ]ban|Ramadan|Shawwal|Dhu(?:['’‘]l| al)-(?:Qa['’‘ʿ]da|Hijja))(?: of)?,? $/i;
const YEAR_WORD = /(?:(?:^|\P{L})(?:in|since|until|till|from|to|after|before|by|around|about|between|and|through|into|year|died|born|dated|d\.|b\.|c\.|ca\.|circa|early|late|end of|start of|beginning of|summer of|spring of|autumn of|winter of) |\(|\[|~|; |— )$/iu;
/** "b. Ramla 807", "arriving Cairo 466", "on Ashura 862": a name before the year, and the end of the phrase after it. */
const NAME_BEFORE = /(?:^|\P{L})\p{Lu}[\p{L}'’‘ʿʾ-]+ $/u;
const NO_YEAR = /\b(?:pp?|vols?|nos?|juz|pages?|fols?|entry|hadith|chapter|sura|part|TT|KV)\.? ?(?:\d+(?:[-–, ]+)?)*$/i;
const AFTER = /^(?:s\b|[.,:/]\d|\/|\s*(?:AH|CE|BCE|BC|AD|H)\b|[-–]\d|\s*%)/;
const STOPS = /^(?:\s*$|\s*[)\],;.:!?—–…])/;
const GOES_ON = /^\s+(?:and|or|in|at|with|he|she|it|they|when|by|on|after|before|of|which|where|to|from|for|the|a|an|under|while|but|as|is|was|his|her|its|until|who|then|aged|near|during|against|having|leaving|buried|—|–|\{|\p{Lu})/u;

type Dates = { start?: DateV; end?: DateV };

export function sayHijri(text: string, dates: Dates, cls = 'person'): string {
  const [s, e] = [dates.start?.y, dates.end?.y];
  const life = cls === 'person' ? 90 : 30;
  const lo = s ?? (e !== undefined ? e - life : undefined);
  const hi = e ?? (s !== undefined ? s + life : undefined);
  const fits = (y: number, more: number): boolean => lo !== undefined && hi !== undefined && y >= lo - more && y <= hi + more;
  let out = '';
  let rest = text;
  let before = '';
  const RX = /(?<![\d.,/:–-])(\d{3,4})(?:[-–](\d{1,4}))?(?!\d)/;
  for (;;) {
    const m = RX.exec(rest);
    if (!m) return out + rest;
    const lead = before + rest.slice(0, m.index);
    const tail = rest.slice(m.index + m[0].length);
    const y = Number(m[1]);
    let add = '';
    const inCite = lead.lastIndexOf('{') > lead.lastIndexOf('}');
    if (!inCite && y <= 1450 && !AFTER.test(tail) && !NO_YEAR.test(lead)) {
      if (MONTH.test(lead)) add = ' AH';
      else if (lo !== undefined && !fits(y, 60) && ((YEAR_WORD.test(lead) && (STOPS.test(tail) || GOES_ON.test(tail))) || (NAME_BEFORE.test(lead) && STOPS.test(tail)))) {
        const ce = dateFromHijriYear(y)?.y;
        if (ce !== undefined && fits(ce, 25)) add = ' AH';
      }
    }
    out += rest.slice(0, m.index) + m[0] + add;
    before = (lead + m[0] + add).slice(-80);
    // An open brace must not be lost by the cut.
    if (inCite && !before.includes('{')) before = '{' + before;
    rest = tail;
  }
}
