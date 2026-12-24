// Shared helpers for the checks. A check is a function that returns a list of problems; an empty list passes.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..', '..');

export type Problem = { file: string; line?: number; message: string };
/** `note` is what a run found out that a reader of the result needs ("compared with commit 1234567"). */
export type Check = { name: string; about: string; note?: string; run: () => Problem[] | Promise<Problem[]> };

/** Every file that git tracks or would track (not ignored), relative to the repository root. */
export function trackedFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: ROOT,
    maxBuffer: 1 << 28,
  });
  return out.toString('utf8').split('\0').filter(Boolean).sort();
}

export function read(file: string): Buffer {
  return readFileSync(resolve(ROOT, file));
}

export function size(file: string): number {
  return statSync(resolve(ROOT, file)).size;
}

const TEXT_EXT = new Set([
  'md', 'json', 'jsonl', 'ts', 'js', 'mjs', 'css', 'html', 'yml', 'yaml', 'toml', 'py', 'sh', 'txt', 'svg', 'csv',
  'tsv', 'xml', 'cypher', 'gitignore', 'gitattributes', 'editorconfig', 'nvmrc',
]);

export function isText(file: string): boolean {
  const base = file.split('/').pop() ?? '';
  const ext = base.includes('.') ? base.split('.').pop()!.toLowerCase() : base.toLowerCase();
  return TEXT_EXT.has(ext);
}

/** Folders that hold this museum's own writing and code. The strict rules apply here. */
const OWN = ['data/', 'derived/', 'content/', 'schema/', 'site/', 'tools/', 'workers/', 'tests/', 'docs/engineering/',
  'changelog.d/', '.github/'];

export function isOwn(file: string): boolean {
  return OWN.some((p) => file.startsWith(p)) || file === 'docs/making-of/build-journal.md' ||
    file === 'package.json';
}

// Unicode bidirectional controls. Embeddings, overrides and isolates must be closed in the line that opens them.
const OPEN_EMBED = new Set([0x202a, 0x202b, 0x202d, 0x202e]);
const POP_EMBED = 0x202c;
const OPEN_ISOLATE = new Set([0x2066, 0x2067, 0x2068]);
const POP_ISOLATE = 0x2069;

/** Returns a message when the bidirectional controls of one line are not balanced, else null. */
export function bidiProblem(line: string): string | null {
  let embed = 0;
  let isolate = 0;
  for (const ch of line) {
    const c = ch.codePointAt(0)!;
    if (OPEN_EMBED.has(c)) embed++;
    else if (c === POP_EMBED) { if (--embed < 0) return 'a bidirectional embedding is closed but was not opened'; }
    else if (OPEN_ISOLATE.has(c)) isolate++;
    else if (c === POP_ISOLATE) { if (--isolate < 0) return 'a bidirectional isolate is closed but was not opened'; }
  }
  if (embed > 0) return 'a bidirectional embedding or override is not closed';
  if (isolate > 0) return 'a bidirectional isolate is not closed';
  return null;
}

/** Returns a message for the first forbidden character of a line, else null. */
export function controlProblem(line: string): string | null {
  for (const ch of line) {
    const c = ch.codePointAt(0)!;
    if (c === 0xfffd) return 'the replacement character U+FFFD (a sign of a broken encoding)';
    if (c === 0xfeff) return 'a byte order mark or zero-width no-break space U+FEFF';
    if ((c < 0x20 && c !== 0x09) || (c >= 0x7f && c <= 0x9f)) {
      return `the control character U+${c.toString(16).toUpperCase().padStart(4, '0')}`;
    }
  }
  return null;
}
