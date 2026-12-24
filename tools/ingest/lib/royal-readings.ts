// The readings of the royal names, from the text fields of the infoboxes (tools/hiero/fetch-royal-readings.py):
// the name in English letters, the transliteration of the scholars, and the meaning. Pure functions.
// The fields are free text. A field gives a reading only when each of its lines can be told apart; the rest is
// left out, because a wrong label under a name is worse than none.
import { KIND_OF, type NameKind } from './royal-names.ts';

export type ReadingRow = { article: string; revision: number; parameter: string; text: string };
export type Reading = {
  /** The name in English letters: "Menkheperre". */
  say?: string;
  /** The transliteration: "mn-ḫpr-rꜥ". */
  tl?: string;
  /** The meaning, as the source translates it: "Lasting is the Manifestation of Re". */
  means?: string;
};

/** Letters that only the transliteration of Egyptian uses. */
const EGYPTIAN_LETTERS = /[ꜢꜣꜤꜥḤḥḪḫẖŠšṮṯḎḏḲḳỈỉꞼꞽȝˁˤ]|[A-Za-zˁ]3|3[a-z]/;
/** A transliteration without such a letter still has its dots or its sign of equality: "Bjk-nb.w", "jt=s". */
const EGYPTIAN_FORM = /^[A-Za-z]+(?:[-.=()][A-Za-z()]*)*[.=][a-z]{1,3}\)?(?:[-. ][A-Za-z.()=-]+)*$/;
const ENGLISH_WORDS = /\b(?:the|of|is|he|she|who|has|with|and|in|my|to|a|his|her|whose|for|like|by|from|are|on|lord|great|beloved|chosen|strong|powerful|possibly|probably|disputed|unknown)\b/i;

/** Wikitext to its lines of plain words. A line ends at a <br>. */
export function linesOf(wikitext: string): string[] {
  let s = wikitext
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<ref\b[^>]*\/>/gi, '')
    .replace(/<ref\b[^>]*>[\s\S]*?(?:<\/ref>|$)/gi, '')
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\{\{\s*(?:break|br|-)\s*\}\}/gi, '<br>');
  // The templates from the inside out: the ones that only wrap words give their last part, all others go.
  for (let i = 0; i < 6 && /\{\{[^{}]*\}\}/.test(s); i++) {
    s = s.replace(/\{\{([^{}]*)\}\}/g, (_m, body: string) => {
      const parts = body.split('|');
      const name = parts[0].trim().toLowerCase();
      if (/^(?:align|center|nowrap|small|big|smaller|larger|lang|transl|transliteration|script|unicode|resize)$/.test(name)) return parts[parts.length - 1].replace(/^\s*1\s*=/, '');
      return name === '!' ? '|' : '';
    });
  }
  // The field stops at the first signs, so a template that wraps them has no end here.
  s = s.replace(/\{\{\s*(?:center|nowrap|small)\s*\|(?:\s*1\s*=)?/gi, '').replace(/\{\{[\s\S]*$/, '').replace(/\}\}/g, '');
  s = s.replace(/\[https?:\S+\s*([^\]]*)\]/g, '$1');
  // A line that ends with a comma or with a small word goes on in the next one.
  s = s.replace(/(,|\b(?:and|of|the|who|in))\s*(?:'{2,}\s*)?<br\s*\/?>\s*/gi, '$1 ');
  return s.split(/<br\s*\/?>/i).map((l) => l.replace(/<[^>]*>/g, '').replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ')
    .replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').replace(/^[\s"“”‘,;:–-]+|[\s"“”,;–-]+$/g, '').trim()).filter(Boolean);
}

/** The reading of one field, or nothing when its lines cannot be told apart. */
export function readingOf(wikitext: string): Reading | undefined {
  const out: Reading = {};
  const lines = linesOf(wikitext);
  // 'Kanakht Merymaat ("Mighty Bull who loves Equity")': the name and its meaning in one line.
  const both = /^([^("“]+?)\s*\(["“]([^"”()]+)["”]\)$/.exec(lines[0] ?? '');
  if (both) lines.splice(0, 1, both[1], both[2]);
  for (const line of lines) {
    // "Alternative spelling:", "Second Horus name: …": what follows is another name.
    if (/:$|^(?:second|other|alternative|variant|also|epithet|later|with|in the)\b|\bname:|\buncertain\b/i.test(line)) break;
    if (line.length > 140 || /[=|[\]{}]/.test(line.replace(/[a-zꜣꜥ]=[a-z]/g, ''))) return Object.keys(out).length ? out : undefined;
    const english = ENGLISH_WORDS.test(line);
    // A first line in small letters only ("ptwlmys") is a transliteration too: a name in English letters has a capital.
    const egyptian = EGYPTIAN_LETTERS.test(line) || (!english && (EGYPTIAN_FORM.test(line) || /[a-z]j-[a-z]|\b[mr]rj?-[a-z]|\(j\)/.test(line) || (!out.tl && /^[a-z][a-z.() -]*$/.test(line))));
    if (egyptian) {
      // English words in the same line: the field runs its parts together.
      if (ENGLISH_WORDS.test(line.replace(/\S*[ꜢꜣꜤꜥḤḥḪḫẖŠšṮṯḎḏḲḳỈỉꞼꞽȝˁˤ]\S*/g, ''))) break;
      if (out.tl) break;
      out.tl = line;
    } else if (!out.say && !english && /^['’ʿ]?[A-Z]/.test(line) && !/[?]|\((?!Years? )[^)]*\)$/.test(line)) out.say = line;
    else if ((out.say || out.tl) && (english || / /.test(line))) {
      if (out.means) break;
      out.means = line;
    } else if (!out.say && !out.tl) return undefined;
  }
  // A meaning alone, or English letters that repeat the transliteration, say nothing.
  if (out.say && out.tl && out.say === out.tl) delete out.say;
  return out.say || out.tl ? out : undefined;
}

/** The readings of one article: one for each kind of name that its infobox explains. */
export function readingsOf(rows: ReadingRow[]): Partial<Record<NameKind, Reading>> {
  const out: Partial<Record<NameKind, Reading>> = {};
  for (const r of rows) {
    const kind = KIND_OF[r.parameter];
    const reading = kind && !out[kind] ? readingOf(r.text) : undefined;
    if (kind && reading) out[kind] = reading;
  }
  return out;
}
