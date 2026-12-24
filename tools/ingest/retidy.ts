// Applies the current rules of tidy() to the records that are already in git, without a new ingest run.
// Use it after a change of tidy(). It rewrites only the lines that change and prints how many.
//
//   node tools/ingest/retidy.ts [--dry-run]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { recordLine } from './lib/jsonl.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const DATA = join(ROOT, 'data');
const dry = process.argv.includes('--dry-run');
let changed = 0, files = 0;
for (const cls of readdirSync(DATA).sort()) {
  if (cls.startsWith('.')) continue;
  for (const f of readdirSync(join(DATA, cls)).sort()) {
    if (!f.endsWith('.jsonl') || f.startsWith('.')) continue;
    const path = join(DATA, cls, f);
    const lines = readFileSync(path, 'utf8').split('\n');
    let touched = false;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i]) continue;
      const next = recordLine(JSON.parse(lines[i]));
      if (next !== lines[i]) {
        if (changed < 12) console.log(`${cls}/${f}:${i + 1}  ${JSON.parse(next).id}`);
        lines[i] = next; touched = true; changed++;
      }
    }
    if (touched) { files++; if (!dry) writeFileSync(path, lines.join('\n')); }
  }
}
console.log(`${changed} record(s) changed in ${files} file(s)${dry ? ' (dry run: nothing written)' : ''}`);
