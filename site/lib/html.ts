// A very small HTML builder. `h` is a tagged template: every value put into it is escaped, unless it is a `Raw`
// (the result of another `h`, or of `raw()`). Arrays are joined. null, undefined and false give nothing.
// A string that lands in the text of an element also gets its words in other scripts marked (see markScripts).

export class Raw {
  readonly s: string;
  constructor(s: string) { this.s = s; }
  toString(): string { return this.s; }
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c]);
}

export function raw(s: string): Raw {
  return new Raw(s);
}

// ---- Other scripts are marked with their language ------------------------------------------------------------
// A label or a description from a source can hold a word in Arabic, Hebrew, Coptic, Greek or hieroglyphs. Wherever
// `h` puts a string into the text of a page, each run of such a script gets an element that names its language
// (WCAG 3.1.2), so a screen reader changes its voice, the browser takes the right typeface, and a right-to-left run
// does not move the brackets beside it. No template has to remember it.
const AR = '\\u0600-\\u06ff\\u0750-\\u077f\\u08a0-\\u08ff\\ufb50-\\ufdff\\ufe70-\\ufeff';
const HE = '\\u0590-\\u05ff';
const CO = '\\u2c80-\\u2cff\\u03e2-\\u03ef';
const GR = '\\u0370-\\u03e1\\u03f0-\\u03ff\\u1f00-\\u1fff';
const EG = '\\u{13000}-\\u{1345f}';
// What may stand between two words of one run: spaces, digits and plain punctuation. Not "&" or ";", so a run
// never cuts an HTML entity.
const BETWEEN = '\\s0-9.,:!?()\\[\\]\\-–—/«»';
const run = (set: string) => new RegExp(`[${set}](?:[${set}${BETWEEN}]*[${set}])?`, 'gu');
const SCRIPTS: [RegExp, string, string][] = [
  [run(AR), '<bdi lang="ar" dir="rtl">', '</bdi>'],
  [run(HE), '<bdi lang="he" dir="rtl">', '</bdi>'],
  [run(CO), '<span lang="cop">', '</span>'],
  [run(GR), '<span lang="el">', '</span>'],
  [run(EG), '<span lang="egy">', '</span>'],
];
const ANY_SCRIPT = new RegExp(`[${AR}${HE}${CO}${GR}${EG}]`, 'u');

/** Marks each run of another script in text that is already escaped. */
export function markScripts(escaped: string): string {
  if (!ANY_SCRIPT.test(escaped)) return escaped;
  let out = escaped;
  for (const [re, open, close] of SCRIPTS) out = out.replace(re, (m) => open + m + close);
  return out;
}

// Where a value lands decides what may be done with it. In the text of an element, runs are marked. Inside a tag
// (an attribute value), inside an element that takes no markup (title, script, style, textarea, option), and inside
// an element that already names a language, the value is only escaped.
const TEXT = 0, PLAIN = 1;
const NO_MARKUP = new Set(['title', 'script', 'style', 'textarea', 'option']);
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)|>|\slang=/g;
const places = new WeakMap<TemplateStringsArray, Uint8Array>();

function placesOf(strings: TemplateStringsArray): Uint8Array {
  let c = places.get(strings);
  if (c) return c;
  c = new Uint8Array(Math.max(strings.length - 1, 0));
  let inTag = false, closing = false, name = '', tagHasLang = false;
  let noMarkup = false, langElement = '';
  for (let i = 0; i < strings.length - 1; i++) {
    for (const m of strings[i].matchAll(TAG)) {
      if (m[0] === '>') {
        if (!inTag) continue;
        inTag = false;
        if (NO_MARKUP.has(name)) noMarkup = !closing;
        if (!closing && tagHasLang && name !== 'html') langElement = name;
        else if (closing && name === langElement) langElement = '';
      } else if (m[2]) {
        inTag = true; closing = m[1] === '/'; name = m[2].toLowerCase(); tagHasLang = false;
      } else if (inTag) tagHasLang = true;
    }
    c[i] = inTag || noMarkup || langElement !== '' ? PLAIN : TEXT;
  }
  places.set(strings, c);
  return c;
}

function put(v: unknown, place: number): string {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) { let out = ''; for (const x of v) out += put(x, place); return out; }
  if (typeof v === 'number') return String(v);
  const e = esc(String(v));
  return place === TEXT ? markScripts(e) : e;
}

export function h(strings: TemplateStringsArray, ...values: unknown[]): Raw {
  const place = placesOf(strings);
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += put(values[i], place[i]) + strings[i + 1];
  return new Raw(out);
}

/** Joins parts with a separator, leaving out empty ones. The result is for the text of an element. */
export function join(parts: unknown[], sep: Raw | string): Raw {
  const kept = parts.map((x) => put(x, TEXT)).filter((s) => s !== '');
  return new Raw(kept.join(sep instanceof Raw ? sep.s : esc(sep)));
}

/** A number with thin grouping: 22,639. */
export function num(n: number): string {
  return n.toLocaleString('en-US');
}

/** "1 object", "3 objects". */
export function count(n: number, one: string, many: string): string {
  return `${num(n)} ${n === 1 ? one : many}`;
}
