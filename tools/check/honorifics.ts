// check:honorifics. No record and no prose file holds a typed honorific; the builder adds them on the page
// (site/lib/honorific.ts). The patterns are the ones that the ingest uses to clean harvested text
// (tools/ingest/lib/formulas.ts). A file name or an address is an identifier and is not text for a reader: the
// name of a file on Wikimedia Commons stays as the source has it.
import { findHonorific } from '../ingest/lib/formulas.ts';
import { read, trackedFiles, type Check, type Problem } from './lib.ts';

// Keys of a record whose value is an identifier: a file name, a path, an address.
const IDENTIFIER = new Set(['p18', 'f', 'file', 'url', 'page', 'img', 'loc', 'leaf', 'id', 'href', 'thumb', 'src_url', 'path', 'h', 'k', 'p', 'sha256']);

/** The texts of a record that a reader sees: every string that is not an identifier. */
export function texts(value: unknown, key: string, out: string[]): void {
  if (typeof value === 'string') { if (!IDENTIFIER.has(key) && !/^https?:\/\//.test(value)) out.push(value); return; }
  if (Array.isArray(value)) { for (const v of value) texts(v, key, out); return; }
  if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) texts(v, k, out);
}

export function honorificProblems(file: string, text: string): Problem[] {
  const problems: Problem[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i] || !findHonorific(lines[i])) continue; // the fast test on the whole line
    let found: string | undefined;
    if (file.endsWith('.jsonl')) {
      const parts: string[] = [];
      texts(JSON.parse(lines[i]), '', parts);
      for (const p of parts) { found = findHonorific(p); if (found) break; }
    } else found = findHonorific(lines[i]);
    if (found) problems.push({ file, line: i + 1, message: `a typed honorific ("${found}"); the museum types none, the builder adds them` });
  }
  return problems;
}

export const honorificsCheck: Check = {
  name: 'honorifics',
  about: 'no record and no prose file holds a typed honorific; the builder adds them',
  run() {
    const problems: Problem[] = [];
    for (const file of trackedFiles()) {
      const record = (file.startsWith('data/') || file.startsWith('derived/')) && file.endsWith('.jsonl');
      const prose = file.startsWith('content/') && file.endsWith('.md');
      if (record || prose) problems.push(...honorificProblems(file, read(file).toString('utf8')));
    }
    return problems;
  },
};
