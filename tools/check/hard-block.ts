// check:safety, the hard block (tools/safety/blocked.ts). It reads every file of the museum that git tracks or would track and
// that is text: records, prose, page sources, captions, manifests, derived files, tools, tests, and files without an
// extension. The bytes say whether a file is text, not its name. The names of the files are read too.
//
// A failure says the file, the line and the NUMBER of the entry in the list. It never says the name, and it never repeats the
// text: the output of a check is public, and the rule holds for it too.
import { findBlocked, findBlockedTitle, withoutReviewed, type Hit } from '../safety/blocked.ts';
import { lineAt } from '../safety/normalise.ts';
import { read, trackedFiles, type Check, type Problem } from './lib.ts';

/**
 * The files that hold names of the list on purpose: the patterns, and their tests. No other file is exempt.
 */
export const SAFETY_EXEMPT: ReadonlySet<string> = new Set(['tools/safety/blocked.ts', 'tests/safety.test.ts']);

/** The text of a file, or nothing for a file that holds none (a picture, an archive). The bytes decide: a text has no zero byte. */
export function textOfBytes(bytes: Uint8Array): string | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return bytes.includes(0) ? undefined : new TextDecoder().decode(bytes);
}

const say = (entry: number) => `content-safety: blocked entry ${entry}`;

/** Every string in a JSON value, the keys included. */
export function stringsOf(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) stringsOf(v, out);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { out.push(k); stringsOf(v, out); }
  return out;
}

/** The keys whose value is an id or a slug. An acronym in small letters counts there also when it is the whole value. */
const ID_KEYS = new Set(['id', 'slug', 'key', 'tag', 'aliases']);
const TITLE_KEYS = new Set(['title', 'label', 't']);
/** The strings of a JSON value that need a second look: ids as a part of an address, and the titles of sources. */
function special(value: unknown, source = false, out: { ids: string[]; titles: string[] } = { ids: [], titles: [] }): { ids: string[]; titles: string[] } {
  if (Array.isArray(value)) for (const v of value) special(v, source, out);
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    // A source is a record of the class, or any object that gives a title together with an address.
    const from = source || (typeof o.id === 'string' && o.id.startsWith('source/')) || typeof (o.url ?? o.page) === 'string';
    for (const [k, v] of Object.entries(o)) {
      if (ID_KEYS.has(k)) for (const x of [v].flat()) if (typeof x === 'string' && !/\s/.test(x)) out.ids.push(`id/${x}`);
      if (from && TITLE_KEYS.has(k) && typeof v === 'string') out.titles.push(v);
      special(v, from && k !== 'rel' && k !== 'facts', out);
    }
  }
  return out;
}

/** The entries that a JSON value names. The empty line between two strings keeps a name from running over both. */
function entriesOf(value: unknown): number[] {
  const { ids, titles } = special(value);
  const hits: Hit[] = [...findBlocked([...stringsOf(value), ...ids].join('\n\n')), ...titles.flatMap(findBlockedTitle)];
  return [...new Set(hits.map((h) => h.entry))].sort((a, b) => a - b);
}

const parsed = (text: string): unknown => { try { return JSON.parse(text); } catch { return undefined; } };
const JSON_START = /^\ufeff?\s*[[{]/;

/** The entries that one file names, each with the line where its first match starts. Pure. */
export function blockedIn(file: string, text: string): { line: number; entry: number }[] {
  const whole = JSON_START.test(text) && !file.endsWith('.jsonl') ? parsed(text) : undefined;
  // Lines of JSON, whatever the file is called (.jsonl, .ndjson, none).
  if (file.endsWith('.jsonl') || (whole === undefined && JSON_START.test(text) && parsed(text.slice(0, (text.indexOf('\n') + 1 || text.length + 1) - 1)) !== undefined)) {
    return text.split('\n').flatMap((line, i) => (line.trim() ? entriesOf(parsed(line) ?? line).map((entry) => ({ line: i + 1, entry })) : []));
  }
  const found = new Map(findBlocked(text).map((h) => [h.entry, lineAt(text, h.at)]));
  if (whole !== undefined) {
    // As written, a line break of a JSON file can be an escape. The values are read too.
    const place = (s: string) => lineAt(text, Math.max(0, text.indexOf(JSON.stringify(s))));
    const { ids, titles } = special(whole);
    const more = (hits: Hit[], s: string) => { for (const { entry } of hits) if (!found.has(entry)) found.set(entry, place(s)); };
    for (const s of new Set(stringsOf(whole))) more(findBlocked(s), s);
    for (const s of new Set(ids)) more(findBlocked(s), s.slice('id/'.length));
    for (const s of new Set(titles)) more(findBlockedTitle(s), s);
  }
  return [...found].map(([entry, line]) => ({ line, entry })).sort((a, b) => a.line - b.line || a.entry - b.entry);
}

/** The problems of a list of files. `textOf` gives the text of a file, or nothing for a file that holds none. Pure. */
export function safetyProblems(files: readonly string[], textOf: (file: string) => string | undefined, exempt: ReadonlySet<string> = new Set()): Problem[] {
  const problems: Problem[] = [];
  files.forEach((file, i) => {
    if (exempt.has(file)) return;
    const inName = findBlocked(file);
    // A file whose own name is blocked is named by its folder and its place in the list of git.
    const shown = inName.length ? `${file.split('/')[0]}/ (file ${i + 1} of the sorted list of git ls-files)` : file;
    for (const { entry } of inName) problems.push({ file: shown, message: `${say(entry)}, in the name of the file` });
    const raw = textOf(file);
    const text = raw === undefined ? undefined : withoutReviewed(file, raw);
    if (text !== undefined) for (const { line, entry } of blockedIn(file, text)) problems.push({ file: shown, line, message: say(entry) });
  });
  return problems;
}

/** A tracked file as text. A file that was deleted and not yet committed, and a link to a folder, hold none. */
function textOfTracked(file: string): string | undefined {
  try { return textOfBytes(read(file)); } catch (e) {
    if (['ENOENT', 'EISDIR'].includes((e as NodeJS.ErrnoException).code ?? '')) return undefined;
    throw e;
  }
}

export const safetyCheck: Check = {
  name: 'safety',
  about: 'no file of the museum that is text, and no file name, names a listed organisation (the content-safety rule)',
  run: () => safetyProblems(trackedFiles(), textOfTracked, SAFETY_EXEMPT),
};
