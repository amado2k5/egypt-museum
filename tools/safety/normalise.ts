// One form for every way of writing a name, for the hard block (blocked.ts). Pure functions.
//
// A name can stand in a title, an id (`a-b`), an address (`A_B`, `%D8%A7…`), with vowel marks, or over two lines. Before a
// pattern is tried, a text is brought to one form:
//   - percent-encoding is decoded (twice encoded too), and Unicode is taken apart (NFKD, which holds all of NFKC's foldings);
//   - marks are dropped: the accents of Latin letters, the vowel marks and the tatweel of Arabic script;
//   - Turkish İ, I, ı and i are one letter; the forms of alef, of yeh, of kaf, and of heh and teh marbuta are one letter each;
//   - hyphens, underscores, slashes, dots between letters, zero-width characters, apostrophes, Markdown signs and all white
//     space, line breaks included, are one space. An empty line is not: it ends the paragraph, and no name runs over it;
//   - an entity of HTML (`&nbsp;`, `&#x62f;`, `&eacute;`) and an escape of a program (`\\u062f`) are the letter that they stand for.
// `readings` adds what only the hard block needs: the tags of HTML taken out, brackets as separators, letters of Cyrillic
// and Greek that look like Latin ones read as Latin, and names that a tag, an entity or a line end cuts inside a word.
// Every character of the result knows where in the source it came from, so a hit can be reported with its line.

export interface Normal {
  /** The text with its capitals, for the few names that are a common word in small letters. */
  cased: string;
  /** The same text in small letters; both have the same length. */
  text: string;
  /** The letters without the folding of the Arabic forms, in small letters: the Urdu heh and the Arabic teh marbuta differ here. Same length. */
  exact: string;
  /**
   * The same text where a gap says what stood there, for the patterns of ids, slugs and addresses: `/` for a slash, `_` for a
   * hyphen, an underscore, a plus or a dot between letters, `*` for the emphasis of Markdown or HTML, a space for the rest.
   */
  slug: string;
  /** at[i] is the place in the source of the character i. */
  at: number[];
}

const PERCENT = /(?:%(?:25)*[0-9A-Fa-f]{2})+/y;
const PERCENT_UNIT = /%(?:25)*([0-9A-Fa-f]{2})/g;
/** Characters without a width, and the marks of direction. */
const ZERO_WIDTH = /[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/;
const APOSTROPHE = /['\u2018\u2019\u201a\u201b\u02b9-\u02bf\u02c8\u02cb\u0060\u00b4\u2032]/;
const SEPARATOR = /[\s\p{Z}\p{Pd}\p{Cc}_/\\|+*~#>\u00b7\u2022\u2044\u06d4]/u;
const DASH = /\p{Pd}/u;
const BRACKET = /[()[\]{}]/;
const HYPHEN_AT_LINE_END = /[-\u2010\u2011\u00ad][ \t]*\r?\n[ \t]*/y;
const LETTER = /\p{L}/u;
const MARK = /\p{M}/u;

/** The entities that stand for a sign without a letter. */
const SIGNS: Record<string, string> = {
  nbsp: '\u00a0', shy: '\u00ad', ensp: ' ', emsp: ' ', emsp13: ' ', emsp14: ' ', thinsp: ' ', hairsp: ' ', puncsp: ' ', numsp: ' ', MediumSpace: ' ', NonBreakingSpace: '\u00a0', Tab: '\t', NewLine: '\n',
  zwj: '\u200d', zwnj: '\u200c', lrm: '\u200e', rlm: '\u200f', ZeroWidthSpace: '\u200b', NoBreak: '\u2060', hyphen: '-', dash: '-', ndash: '-', mdash: '-', horbar: '-', lowbar: '_', UnderBar: '_', sol: '/', bsol: '\\', period: '.', middot: '\u00b7', bull: '\u2022',
  apos: "'", quot: '"', lsquo: "'", rsquo: "'", sbquo: "'", prime: "'", grave: "'", acute: "'", lpar: '(', rpar: ')', lsqb: '[', rsqb: ']', lt: '<', gt: '>', amp: '&', num: '#', ast: '*', plus: '+', percnt: '%', colon: ':', equals: '=', quest: '?',
  inodot: 'i', imath: 'i', szlig: 'ss', aelig: 'ae', AElig: 'AE', oelig: 'oe', OElig: 'OE', eth: 'd', thorn: 'th', fllig: 'fl', filig: 'fi',
  Alpha: 'A', Beta: 'B', Epsilon: 'E', Zeta: 'Z', Eta: 'H', Iota: 'I', Kappa: 'K', Mu: 'M', Nu: 'N', Omicron: 'O', Rho: 'P', Tau: 'T', Upsilon: 'Y', Chi: 'X', alpha: 'a', omicron: 'o', iota: 'i', kappa: 'k', nu: 'v', rho: 'p', upsilon: 'u', chi: 'x',
  Acy: 'A', Vcy: 'B', IEcy: 'E', Kcy: 'K', Mcy: 'M', Ncy: 'H', Ocy: 'O', Rcy: 'P', Scy: 'C', Tcy: 'T', KHcy: 'X', Ucy: 'Y', Iukcy: 'I', Jsercy: 'J', DScy: 'S', acy: 'a', iecy: 'e', ocy: 'o', rcy: 'p', scy: 'c', ucy: 'y', khcy: 'x', iukcy: 'i', jsercy: 'j', dscy: 's',
};
const ENTITY = /&(?:amp;)*(?:#(\d{1,7})|#[xX]([0-9A-Fa-f]{1,6})|([A-Za-z][A-Za-z0-9]{1,24}));/y;
const ACCENTED = /^([A-Za-z])(?:acute|grave|circ|uml|tilde|cedil|ring|caron|breve|macr|ogon|dot|slash|strok|dblac)$/;
const ESCAPE = /\\+u(?:([0-9A-Fa-f]{4})|\{([0-9A-Fa-f]{1,6})\})/y;
const point = (n: number): string => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '');
/** What an entity stands for, or nothing for a name that is no entity ("&section;"). */
function entity(m: RegExpExecArray): string | undefined {
  if (m[1] ?? m[2]) return point(m[1] ? Number(m[1]) : parseInt(m[2]!, 16)) || undefined;
  return Object.hasOwn(SIGNS, m[3]!) ? SIGNS[m[3]!] : ACCENTED.exec(m[3]!)?.[1];
}

/** A tag or a comment of HTML. */
const TAG = /<!--[\s\S]{0,2000}?-->|<\/?([A-Za-z][A-Za-z0-9:-]*)(?:\s[^<>]*|\s*\/)?>/y;
/** The tags that stand inside a word or a line; every other tag parts two words. */
const INLINE = new Set(['a', 'abbr', 'acronym', 'b', 'bdi', 'bdo', 'big', 'cite', 'code', 'data', 'dfn', 'em', 'font', 'i', 'ins', 'del', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr', 'c', 'v', 'lang', 'ruby', 'tspan']);
const EMPHASIS = new Set(['i', 'em', 'cite']);

/** Letters of Cyrillic and Greek with the shape of a Latin one. */
const LOOKS: Record<string, string> = {};
for (const [from, to] of [['АВЕКМНОРСТХУІЈЅԚԜҮҺӀЁЇ', 'ABEKMHOPCTXYIJSQWYHIEI'], ['авекмнорстхуіјѕԛԝүһӏԁгпьё', 'abekmhopctxyijsqwyhldrnbe'], ['ΑΒΕΖΗΙΚΜΝΟΡΤΥΧϹϺ', 'ABEZHIKMNOPTYXCM'], ['αβεηικμνορτυχϲγωϳ', 'abenikuvoptuxcywj']] as const) [...from].forEach((c, i) => { LOOKS[c] = [...to][i]!; });

const FOLD: Record<string, string> = { 'ı': 'i', 'ø': 'o', 'Ø': 'O', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D' };
for (const [to, from] of [['ا', 'ٱٲٳٵ'], ['ي', 'ىیېےۍێ'], ['ه', 'ةہھۃەۂ'], ['ك', 'کڪ'], ['ن', 'ں']] as const) for (const c of from) FOLD[c] = to;

/** The letters that one character of the source stands for: taken apart, without marks. */
const lettersOf = (ch: string): string[] => [...ch.normalize('NFKD')].filter((c) => !MARK.test(c) && c !== '\u0640');

export interface Options {
  /** What becomes of a zero-width character, of an apostrophe and of a hyphen at the end of a line: nothing, and not a space. */
  join?: boolean;
  /** Takes the tags of HTML out. A tag that stands inside a line (`<b>`, `<wbr>`) is a space, or nothing with `join`. */
  tags?: boolean;
  /** Brackets are separators, as in "Name_(qualifier)". */
  brackets?: boolean;
  /** One line break, a space that no line breaks at, and every tag are nothing: for a name that is cut inside a word. */
  glue?: boolean;
}
/** The small letters of a text, place for place. */
function small(cased: string): string {
  const text = cased.toLowerCase();
  // A letter whose small form is longer would move every place after it.
  return text.length === cased.length ? text : Array.from({ length: cased.length }, (_, i) => { const c = cased[i]!.toLowerCase(); return c.length === 1 ? c : cased[i]!; }).join('');
}

/**
 * The normal form of a text. `join` says what becomes of a zero-width character, of an apostrophe and of a hyphen at the
 * end of a line: a space, or nothing. Both readings are right somewhere ("Qa'ida", "l'État"), so the block tries both.
 */
export function normalise(source: string, { join = false, tags = false, brackets = false, glue = false }: Options = {}): Normal {
  let cased = '';
  let exact = '';
  let slug = '';
  /** What the open gap holds, for `slug`. */
  let sort = '';
  const at: number[] = [];
  let gap = -1;
  let breaks = 0;
  const flush = () => {
    if (gap < 0) return;
    const c = breaks > 1 ? '\n' : ' ';
    // A name is lent its line break only where the break is alone.
    if (!(glue && breaks === 1 && sort === '')) {
      cased += c;
      exact += c;
      slug += sort.includes('*') ? '*' : c === '\n' || sort.includes(' ') || breaks ? c : sort.includes('/') ? '/' : sort.includes('_') ? '_' : ' ';
      at.push(gap);
    }
    gap = -1;
    breaks = 0;
    sort = '';
  };
  const open = (i: number, what = ' ') => { if (gap < 0) gap = i; sort += what; };
  /** One character of the text as a reader sees it; `next` is what follows it. */
  const put = (ch: string, i: number, next: string) => {
    if (ZERO_WIDTH.test(ch)) { if (!join) open(i); return; }
    if (APOSTROPHE.test(ch)) { if (!join || /^s(?![\p{L}])/u.test(next)) open(i); return; }
    if (ch === '\n') { open(i, ''); breaks++; return; }
    if (glue && (ch === '\u00a0' || ch === '\r')) return;
    if (SEPARATOR.test(ch)) { open(i, ch === '/' || ch === '#' ? '/' : ch === '*' ? '*' : ch === '_' || ch === '+' || DASH.test(ch) ? '_' : ' '); return; }
    if (brackets && BRACKET.test(ch)) { open(i, '('); return; }
    if (ch === '.' && gap < 0 && cased && LETTER.test(cased.at(-1)!) && LETTER.test(next.charAt(0))) { open(i, '_'); return; }
    const letters = lettersOf(ch);
    if (!letters.length) return;
    flush();
    for (const c of letters) {
      const plain = SEPARATOR.test(c) ? ' ' : c;
      const folded = FOLD[plain] ?? plain;
      cased += folded;
      slug += folded;
      exact += plain;
      for (let k = 0; k < c.length; k++) at.push(i);
    }
  };
  for (let i = 0; i < source.length;) {
    const code = source.charCodeAt(i);
    // The common case first: a plain letter or digit.
    if ((code >= 97 && code <= 122) || (code >= 65 && code <= 90) || (code >= 48 && code <= 57)) { flush(); cased += source[i]; exact += source[i]; slug += source[i]; at.push(i); i++; continue; }
    if (code === 38) {
      ENTITY.lastIndex = i;
      const m = ENTITY.exec(source);
      const is = m && entity(m);
      if (m && is !== undefined && is !== null) {
        const after = source.slice(i + m[0].length, i + m[0].length + 2);
        for (const c of is) put(c, i, after);
        i += m[0].length;
        continue;
      }
    }
    if (code === 92) {
      ESCAPE.lastIndex = i;
      const m = ESCAPE.exec(source);
      const c = m && point(parseInt((m[1] ?? m[2])!, 16));
      if (m && c) { put(c, i, source.slice(i + m[0].length, i + m[0].length + 2)); i += m[0].length; continue; }
    }
    if (tags && code === 60) {
      TAG.lastIndex = i;
      const m = TAG.exec(source);
      if (m) {
        const name = m[1]?.toLowerCase();
        if (name && EMPHASIS.has(name) && !join) open(i, '*');
        else if (!glue && !(join && (!name || INLINE.has(name)))) open(i);
        i += m[0].length;
        continue;
      }
    }
    if (code === 37) {
      PERCENT.lastIndex = i;
      const m = PERCENT.exec(source);
      if (m) {
        const bytes = [...m[0].matchAll(PERCENT_UNIT)].map((u) => parseInt(u[1]!, 16));
        const chars = [...new TextDecoder().decode(new Uint8Array(bytes))];
        const after = source.slice(i + m[0].length, i + m[0].length + 2);
        chars.forEach((c, k) => put(c, i, chars.slice(k + 1, k + 3).join('') + after));
        i += m[0].length;
        continue;
      }
    }
    if (join) {
      HYPHEN_AT_LINE_END.lastIndex = i;
      const m = HYPHEN_AT_LINE_END.exec(source);
      if (m) { i += m[0].length; continue; }
    }
    const ch = String.fromCodePoint(source.codePointAt(i)!);
    put(ch, i, source.slice(i + ch.length, i + ch.length + 2));
    i += ch.length;
  }
  flush();
  return { cased, text: small(cased), exact: small(exact), slug: small(slug), at };
}

const WORD = /[\p{L}\p{N}]+/gu;
const LOOKALIKE = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;
/** A word that mixes the scripts, or that has only letters with the shape of a Latin one, is read as Latin. A real word of Russian or Greek is not. */
function asLatin(n: Normal): Normal {
  if (!LOOKALIKE.test(n.cased)) return n;
  const cased = n.cased.replace(WORD, (w) => (LOOKALIKE.test(w) && [...w].every((c) => !LOOKALIKE.test(c) || LOOKS[c]) ? [...w].map((c) => LOOKS[c] ?? c).join('') : w));
  if (cased === n.cased) return n;
  const text = small(cased);
  return { ...n, cased, text, slug: [...text].map((c, i) => (c === ' ' ? n.slug[i]! : c)).join('') };
}

const MAY_JOIN = /['\u2018\u2019\u201a\u201b\u02b9-\u02bf\u02c8\u02cb\u0060\u00b4\u2032\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff%&\\]|[-\u2010\u2011][ \t]*\r?\n/;
const HAS_TAG = /<(?:!--|\/?[A-Za-z])/;
const MAY_GLUE = /[\p{L}\p{M}][ \t]*\r?\n[ \t]*\p{L}|\u00a0|&(?:amp;)*(?:nbsp|NonBreakingSpace|#160|#[xX]0*[aA]0);|%C2%A0|<\/?[A-Za-z]/iu;
/**
 * The readings of a text that the block tries: apart; joined; both without the tags of HTML; and glued, for a name that a tag, an
 * entity or a line end cuts inside a word. A reading that gives nothing new is left out.
 */
export function readings(source: string): Normal[] {
  const out: Normal[] = [];
  const add = (o: Options) => {
    const n = asLatin(normalise(source, { brackets: true, ...o }));
    if (!out.some((x) => x.cased === n.cased && x.slug === n.slug)) out.push(n);
  };
  const joins = MAY_JOIN.test(source);
  const tags = HAS_TAG.test(source);
  add({});
  if (joins) add({ join: true });
  if (tags) { add({ tags }); add({ tags, join: true }); }
  if (MAY_GLUE.test(source)) add({ tags, join: true, glue: true });
  return out;
}

/** The line of a place in a text, counted from 1. */
export function lineAt(source: string, index: number): number {
  let line = 1;
  for (let i = source.indexOf('\n'); i !== -1 && i < index; i = source.indexOf('\n', i + 1)) line++;
  return line;
}
