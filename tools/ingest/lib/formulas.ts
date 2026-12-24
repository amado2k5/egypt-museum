// Typed honorifics in harvested text. No text of the museum holds a typed honorific: the builder adds them
// (site/lib/honorific.ts). A source can carry one all the same (a Wikidata alias "… عليه السلام", a title on
// Wikimedia Commons), so every label, name and description passes through stripHonorifics() when a record is
// written, and the check `honorifics` uses the same patterns. One definition, two users.

// The Arabic formulas, longest first. A letter may carry vowel marks, and alif and ya have their variants.
const ARABIC = [
  'صلى الله عليه وعلى آله وسلم', 'صلى الله عليه وآله وسلم', 'صلى الله عليه و سلم', 'صلى الله عليه وسلم', 'عليه الصلاة والسلام',
  'عليه أفضل الصلاة والسلام', 'عليهما السلام', 'عليهم السلام', 'عليها السلام', 'عليه السلام',
  'رضي الله عنها وأرضاها', 'رضي الله عنه وأرضاه', 'رضي الله عنهم جميعا', 'رضي الله عنهم أجمعين', 'رضي الله تعالى عنه',
  'رضي الله عنهما', 'رضي الله عنهم', 'رضي الله عنها', 'رضي الله عنه',
  'رحمه الله تعالى', 'رحمة الله عليه', 'رحمهم الله', 'رحمها الله', 'رحمه الله',
];
// A praise of God ("عز وجل") is not in the list: it is not an honorific of a person, and the titles of old books hold it.
const MARKS = '[\\u064b-\\u0652\\u0670\\u0640]*';
const letter = (c: string) => (/[اأإآ]/.test(c) ? '[اأإآ]' : /[يى]/.test(c) ? '[يى]' : c === ' ' ? '\\s+' : c) + (c === ' ' ? '' : MARKS);
const AR = ARABIC.map((f) => [...f].map(letter).join('')).join('|');
// The single signs of Unicode: ﷺ ﷻ ﷽, the small signs above a name (U+0610 to U+0614), and the newer ligatures.
const SIGNS = '[\\ufdfa\\ufdfb\\ufdfd\\u0610-\\u0614\\ufd40-\\ufd4f\\ufdfe\\ufdff]';
const EN = '(?:peace (?:and blessings )?be upon (?:him|her|them)|may (?:God|Allah) be pleased with (?:him|her|them)|may (?:God|Allah) have mercy on (?:him|her|them)|sall[a\\u0101] ?ll[a\\u0101]hu [\\u02bf\']?alayhi wa ?sallam|\\bpbuh\\b|\\bPBUH\\b)';
const ANY = new RegExp(`${SIGNS}|(?<![\\u0621-\\u064a])(?:${AR})(?![\\u0621-\\u064a])|${EN}`, 'iu');
const ALL = new RegExp(`\\s*[(\\[]?\\s*(?:${SIGNS}|(?<![\\u0621-\\u064a])(?:${AR})(?![\\u0621-\\u064a])|${EN})\\s*[)\\]]?`, 'giu');

/** The first typed honorific in a text, or undefined. */
export function findHonorific(text: string): string | undefined {
  return ANY.exec(text)?.[0];
}

/** The text without typed honorifics. A separator that the formula leaves at the end is taken away with it. */
export function stripHonorifics(text: string): string {
  if (!ANY.test(text)) return text;
  return text.replace(ALL, ' ').replace(/[^\S\n]{2,}/g, ' ').replace(/\s+([,.;:\u060c])/g, '$1').replace(/[\s\u060c,\-\u2013\u2014]+$/u, '').trim();
}
