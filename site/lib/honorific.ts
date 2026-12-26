// Honorifics. No text of the museum holds a typed honorific: the builder adds them (kickoff prompt, section 4:
// "Honorifics are not typed; the interface renders them"). The rule is the rule of islam.museum's interface
// (its site/src/lib/markdown.ts): on each page, the sign ﷺ after the first mention of the Prophet Muhammad, and
// the formula "(may God be pleased with him)" or "(… with her)" after the first mention of each Companion.
// Headings, tables and the numbers of notes are left alone. The names come from islam.museum's records
// (derived/names/honorifics.json, made by tools/ingest/honorifics.ts).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';

/** What one page has shown already: every prose part of a page shares one state. */
export type HonState = { prophet: boolean; companions: Set<string> };
export const newHonState = (): HonState => ({ prophet: false, companions: new Set() });

export type HonNames = {
  /** The name as the text writes it, to the key of the person (islam.museum's id) and the gender. */
  companions: Map<string, { key: string; f: boolean }>;
  /** The address of a record page of this museum ("/person/amr-ibn-al-as/") to the same. */
  pages: Map<string, { key: string; f: boolean }>;
  /** The names of the prophets other than Muhammad: "the Prophet Joseph" takes no sign. */
  prophets: string[];
};

// The sign is one Arabic letter form. Without its own <bdi> and the mark after it, the full stop and the number of
// a note that follow it would jump to its left.
// Many screen readers have no word for the sign and pass over it. So the sign is a picture of words, and its name is
// those words: the Arabic that the Unicode Standard gives as the spelling of the sign (its compatibility decomposition).
// The builder computes them from the sign; nobody types them.
export const SIGN_WORDS = '\uFDFA'.normalize('NFKD');
export const SIGN = `<bdi class="hon" lang="ar" role="img" aria-label="${SIGN_WORDS}">\uFDFA</bdi>&lrm;`;
export const FORMULA = { m: '(may God be pleased with him)', f: '(may God be pleased with her)' };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The text of a page is escaped HTML: an apostrophe can be the character or its entity.
const APOS = `(?:'|’|&#39;|&#x27;|&apos;)`;
const nameSource = (name: string) => esc(name).replace(/'|’/g, APOS);

/**
 * The names from the file of islam.museum's Companions, and the record pages of this museum that are a Companion's.
 * A label such as "Abu al-Darda' (Uwaymir)" is matched by the words before the parenthesis. A name of one word
 * ("Salim") is not looked for in running text: it is the name of many other people. Such a person still takes the
 * formula where the text links the record.
 */
export function honNames(file: { companions: [string, 'm' | 'f', string][]; prophets: string[] }, pages: Iterable<[string, string]> = []): HonNames {
  const companions = new Map<string, { key: string; f: boolean }>();
  const byKey = new Map<string, { key: string; f: boolean }>();
  for (const [label, g, key] of file.companions) {
    const who = { key, f: g === 'f' };
    byKey.set(key, who);
    const name = label.split('(')[0].trim();
    if (/\s/.test(name) && !companions.has(unApos(name))) companions.set(unApos(name), who);
  }
  const out: HonNames = { companions, pages: new Map(), prophets: file.prophets };
  for (const [href, key] of pages) { const who = byKey.get(key); if (who) out.pages.set(href, who); }
  return out;
}

let loaded: HonNames | undefined;
const pagesOfMuseum: [string, string][] = [];
/** The builder tells which of its record pages belong to a record of islam.museum: the address and islam.museum's id. */
export function setHonPages(pages: Iterable<[string, string]>): void {
  pagesOfMuseum.length = 0;
  pagesOfMuseum.push(...pages);
  loaded = undefined;
}
function names(): HonNames {
  if (loaded) return loaded;
  const p = join(ROOT, 'derived', 'names', 'honorifics.json');
  loaded = honNames(existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { companions: [], prophets: [] }, pagesOfMuseum);
  return loaded;
}

const PROPHET = /(?<![A-Za-z])(the Messenger of God|(?:the |The )?Prophet Muhammad|[Tt]he Prophet)(?![A-Za-z])/g;
const OF_A_GOD = /^\s+of\s+(?!God\b|Islam\b|Allah\b)/;
const POSSESSIVE = new RegExp(`^${APOS}s(?![A-Za-z])`);
// A name that follows one of these words is a part of another person's name: "Abdullah ibn Amr ibn al-As".
const PART_OF_A_NAME = /(?:\bibn|\bbin|\bbint|\bb\.|\bAbu|\bUmm|\bAbi)\s+$/;

// A name that goes on is a longer name, and often another person's: the tax official "Usama ibn Zayd al-Tanukhi"
// is not the Companion Usama ibn Zayd. A formula that is missing is a small fault; one on the wrong person is not.
// The longer names of the list ("Uqba ibn Amir al-Juhani") are looked for first, so they still match.
const NAME_GOES_ON = /^\s+(?:[Aa]l-|ibn\b|bin\b|bint\b|b\.\s)/;

const cache = new WeakMap<HonNames, { one: RegExp; other: { after: RegExp; before: RegExp } }>();
function patterns(n: HonNames) {
  let c = cache.get(n);
  if (!c) {
    const list = [...n.companions.keys()].sort((a, b) => b.length - a.length).map(nameSource);
    const prophets = n.prophets.map(nameSource).join('|');
    c = {
      one: list.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join('|')})(?![\\p{L}\\p{N}]|-\\p{L})`, 'gu') : /(?!)/g,
      other: {
        after: prophets ? new RegExp(`^\\s*(?:${prophets})(?![A-Za-z])`) : /(?!)/,
        before: prophets ? new RegExp(`(?:^|[^\\p{L}])(?<!(?:ibn|Ibn|bin|Abu|abu|Umm)\\s+)(?:${prophets})\\s*,?\\s*$`, 'u') : /(?!)/,
      },
    };
    cache.set(n, c);
  }
  return c;
}

function unApos(s: string): string { return s.replace(/&#39;|&#x27;|&apos;|’/g, "'"); }

/**
 * Adds the honorifics to the HTML of one prose part. `state` is the state of the page: a name takes its formula
 * once on a page. A name inside a link takes the formula after the link, so the words of the link stay clean.
 */
export function honorify(html: string, state: HonState, n: HonNames = names()): string {
  if (!html) return html;
  const { one, other } = patterns(n);
  let pending = '';   // what the link that is open now takes after its end
  let inLink = false;
  let skip = 0;       // inside a heading, a table or the number of a note
  const parts = html.split(/(<[^>]+>)/);
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i % 2 === 1) {
      if (/^<(?:h[1-6]|table|sup)[\s>]/i.test(part)) skip++;
      else if (/^<\/(?:h[1-6]|table|sup)>/i.test(part)) skip = Math.max(0, skip - 1);
      else if (/^<a[\s>]/i.test(part)) {
        inLink = true;
        const who = skip ? undefined : n.pages.get(/\shref="([^"#?]*)/.exec(part)?.[1] ?? '');
        if (who && !state.companions.has(who.key)) { state.companions.add(who.key); pending = ` ${who.f ? FORMULA.f : FORMULA.m}`; }
      } else if (/^<\/a>/i.test(part)) {
        inLink = false;
        if (pending) { parts[i] = part + pending; pending = ''; }
      }
      continue;
    }
    if (skip || !part) continue;
    // The words around this piece of text, without tags, to see a name that a link or an emphasis cuts in two.
    const before = () => parts.slice(Math.max(0, i - 6), i).filter((_, k, a) => (a.length - k) % 2 === 0).join('');
    const after = () => parts.slice(i + 1, i + 7).filter((_, k) => k % 2 === 1).join('');
    let text = part;
    // 1. The Prophet Muhammad: the first mention on the page.
    if (!state.prophet) {
      PROPHET.lastIndex = 0;
      for (let m = PROPHET.exec(text); m; m = PROPHET.exec(text)) {
        const rest = text.slice(m.index + m[0].length);
        const lead = before() + text.slice(0, m.index);
        const named = /Muhammad$/.test(m[0]);
        // "the Prophet of Atum" is the title of an Egyptian priest in an old translation, and "the Prophet Daniel"
        // is another prophet: neither is Muhammad.
        const otherProphet = !named && (OF_A_GOD.test(rest) || other.after.test(rest + after()) || (other.before.test(lead) && !POSSESSIVE.test(rest)));
        if (otherProphet) continue;
        state.prophet = true;
        const poss = POSSESSIVE.exec(rest)?.[0] ?? '';
        const end = m.index + m[0].length + poss.length;
        if (inLink) pending = ` ${SIGN}${pending}`;
        else text = `${text.slice(0, end)} ${SIGN}${text.slice(end)}`;
        break;
      }
    }
    // 2. The Companions: the first mention of each one on the page.
    one.lastIndex = 0;
    let out = '', last = 0;
    for (let m = one.exec(text); m; m = one.exec(text)) {
      const who = n.companions.get(unApos(m[0]));
      if (!who || state.companions.has(who.key)) continue;
      if (PART_OF_A_NAME.test(before() + text.slice(0, m.index))) continue;
      if (NAME_GOES_ON.test(text.slice(m.index + m[0].length) + after())) continue;
      state.companions.add(who.key);
      const formula = who.f ? FORMULA.f : FORMULA.m;
      const poss = POSSESSIVE.exec(text.slice(m.index + m[0].length))?.[0] ?? '';
      const end = m.index + m[0].length + poss.length;
      if (inLink) { pending += ` ${formula}`; continue; }
      out += `${text.slice(last, end)} ${formula}`;
      last = end;
      one.lastIndex = end;
    }
    parts[i] = out + text.slice(last);
  }
  return parts.join('');
}
