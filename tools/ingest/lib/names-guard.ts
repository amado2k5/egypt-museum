// The guard of names. Anyone can write an "also known as" on Wikidata, and some write insults there: on 24 December 2026 the museum's own records
// carried obscene words, an accusation of murder and a cause of death as names of living people. A name goes into the search and on the page,
// so every record passes this guard when it is written (recordLine in jsonl.ts).
//
// 1. A name that holds an insult is dropped, in every class; a milder word counts only for people and groups of modern times. The words stand in schema/names-guard.json as hashes, not as words.
// 2. The alias of a person, a group or a holder of modern times that has nothing in common with the name of the record is dropped, unless a reader has
//    approved it (`reviewed` in the same file). A stage name or a birth name is approved there; "born on 8 November 1937" is no name.
// 3. A few single names that a reader found wrong stand under `wrong`.
// 4. A note in brackets at the end ("(footballer, born 1990)") is not a part of a name of Wikidata.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './paths.ts';

type Name = { t: string; lang?: string; type?: string };
type Guard = { insults: string[]; slurs: string[]; reviewed: Record<string, string[]>; wrong: Record<string, string[]> };
const guard = JSON.parse(readFileSync(join(ROOT, 'schema', 'names-guard.json'), 'utf8')) as Guard;
const INSULTS = new Set(guard.insults);
const SLURS = new Set(guard.slurs);

const ARABIC = /\p{Script=Arabic}/u;
/** Arabic without vowel marks and with one form of each letter that is written in more than one way. */
export const plain = (s: string): string => s.normalize('NFC').replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/İ/g, 'i').toLowerCase();
/** The words of a name in any script. A letter with its marks is inside a word: "Şükrü" is one, "ꦱꦶꦠꦶ" is one, and "خواجہ" keeps its last letter. */
export const words = (s: string): string[] => (plain(s).match(/\p{L}[\p{L}\p{M}]*/gu) ?? []).filter((w) => [...w].length > 1);
/** A word of Urdu, Persian or Kurdish with the letters of an Arabic keyboard: the same insult can be typed with either. */
const arabicKeys = (w: string): string => w.replace(/ی/g, 'ي').replace(/ک/g, 'ك').replace(/[ہھە]/g, 'ه');
const bare = (w: string): string => w.replace(/^ال/, '');
export const wordHash = (w: string): string => createHash('sha256').update(`egypt-names:${plain(w)}`).digest('hex').slice(0, 16);

/** True when a word of the name, or two words that stand side by side, is an insult; for a person of modern times also a milder word ("thief"), which can be the title of a film. */
export function holdsInsult(name: string, modern = false): boolean {
  const w = words(name);
  const bad = (x: string) => { const h = wordHash(x); return INSULTS.has(h) || (modern && SLURS.has(h)); };
  const either = (x: string) => bad(x) || (arabicKeys(x) !== x && bad(arabicKeys(x)));
  return w.some((x, i) => either(x) || (i > 0 && either(`${w[i - 1]} ${x}`)));
}

const SOUND: Record<string, string> = { ب: 'B', پ: 'B', ف: 'F', ڤ: 'F', ت: 'T', ط: 'T', ث: 'S', د: 'D', ض: 'D', ذ: 'S', ز: 'S', ظ: 'S', س: 'S', ص: 'S', ش: 'S', چ: 'G', ج: 'G', غ: 'G', گ: 'G', ق: 'K', ك: 'K', ک: 'K', خ: 'K', ح: 'H', ه: 'H', ر: 'R', ل: 'L', م: 'M', ن: 'N',
  // The letters that Urdu, Kurdish, Persian and Malay in Arabic letters add.
  ٹ: 'T', ڈ: 'D', ڑ: 'R', ں: 'N', ہ: 'H', ھ: 'H', ژ: 'S', ڕ: 'R', ڵ: 'L', ڠ: 'N', ڽ: 'N', ݢ: 'G', ڬ: 'G' };
const sound = (s: string): string => [...plain(s)].map((c) => SOUND[c] ?? '').join('');
function common(a: string, b: string): number {
  let p = new Array<number>(b.length + 1).fill(0);
  for (const x of a) { const q = [0]; for (let j = 0; j < b.length; j++) q.push(x === b[j] ? p[j] + 1 : Math.max(p[j + 1], q[j])); p = q; }
  return p[b.length];
}
function near(a: string, b: string): boolean {
  if (a === b || (a.length > 3 && b.length > 3 && (a.includes(b) || b.includes(a)))) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 3) return false;
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
}
/** True when two Arabic names share a word, or sound alike (two spellings of a foreign name). */
export function related(a: string, b: string): boolean {
  if (words(a).map(bare).some((x) => words(b).map(bare).some((y) => near(x, y)))) return true;
  const x = sound(a), y = sound(b);
  return Math.min(x.length, y.length) >= 2 && common(x, y) / Math.max(x.length, y.length) >= 0.7;
}

// "born …", "who is …", and marks that stand in no name.
const NO_NAME = /(?:^|\s)(?:مواليد|من هو)(?:\s|$)|[*<>]/;
const BRACKETS = /\s*[(（][^()（）]*[)）]\s*$/;
/** The name without the notes in brackets at its end; a name can have more than one. */
function withoutNotes(name: string): string {
  let t = name;
  while (BRACKETS.test(t) && t.replace(BRACKETS, '').length > 1) t = t.replace(BRACKETS, '');
  return t;
}
const MODERN = 1800;

export function guardNames(rec: Record<string, unknown>): void {
  if (!Array.isArray(rec.names)) return;
  const id = String(rec.id);
  const cls = id.slice(0, id.indexOf('/'));
  const wikidata = (rec.prov as { by?: string } | undefined)?.by === 'ingest/wikidata';
  const wrong = new Set(guard.wrong[id] ?? []);
  const reviewed = new Set(guard.reviewed[id] ?? []);
  const year = (rec.start as { y?: number } | undefined)?.y;
  const modern = wikidata && ['person', 'group', 'holder'].includes(cls) && (year === undefined || year >= MODERN);
  let names = (rec.names as Name[]).filter((n) => typeof n?.t !== 'string' || (!wrong.has(n.t) && !holdsInsult(n.t, modern)));
  if (wikidata) names = names.filter((n) => typeof n?.t !== 'string' || !NO_NAME.test(n.t));
  if (wikidata) names = names.map((n) => (typeof n?.t === 'string' ? { ...n, t: withoutNotes(n.t) } : n));
  if (modern) {
    const first = names.find((n) => ARABIC.test(n.t));
    names = names.filter((n) => n === first || !ARABIC.test(n.t) || reviewed.has(n.t) || related(n.t, first!.t));
  }
  const seen = new Set<string>();
  names = names.filter((n) => { const k = `${n.t}|${n.lang ?? ''}`; if (seen.has(k)) return false; seen.add(k); return true; });
  if (names.length) rec.names = names; else delete rec.names;
}
