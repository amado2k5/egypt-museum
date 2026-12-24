// Reads a harvested folder of JSON files (one object in each file) through a work file.
// The LaCie is exFAT and slow with many small files: 13,817 Met records took 186 seconds to read on
// 23 December 2026. So each file is read once, reduced to the fields that the ingest uses, and kept in
// `$EGYPT_WORK/objects/raw/<name>.jsonl`. A later run reads only the files that are new. Harvested files are
// written once and never changed; set EGYPT_FRESH=1 to read everything again.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl } from './jsonl.ts';
import { WORK } from './paths.ts';

export type Loaded<T> = { items: { file: string; data: T }[]; read: number; cached: number; unreadable: string[] };

/**
 * Every JSON file of `dir`, reduced by `slim`. `name` names the work file. Files that macOS adds (`._*`), files
 * that a harvester is still writing (`*.part`) and files that do not parse are left out; the last are reported.
 */
export function loadJsonFolder<T>(name: string, dir: string, slim: (raw: any) => T, version = 1): Loaded<T> {
  const cacheDir = join(WORK, 'objects', 'raw');
  const cacheFile = join(cacheDir, `${name}.v${version}.jsonl`);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('._')).sort();
  const cache = new Map<string, T>();
  if (existsSync(cacheFile) && !process.env.EGYPT_FRESH) {
    for (const row of readJsonl<{ f: string; d: T }>(cacheFile)) cache.set(row.f, row.d);
  }
  const items: { file: string; data: T }[] = [];
  const unreadable: string[] = [];
  let read = 0;
  let cached = 0;
  for (const f of files) {
    let data = cache.get(f);
    if (data === undefined) {
      try {
        const text = readFileSync(join(dir, f), 'utf8');
        if (!text.trim()) { unreadable.push(f); continue; }
        data = slim(JSON.parse(text));
        read++;
      } catch { unreadable.push(f); continue; }
    } else cached++;
    items.push({ file: f, data });
  }
  if (read > 0 || cached !== cache.size) {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(cacheFile, items.map((i) => JSON.stringify({ f: i.file, d: i.data })).join('\n') + '\n');
  }
  return { items, read, cached, unreadable };
}

/** Parses RFC 4180 text (quoted fields, doubled quotes, line breaks inside quotes) into rows of fields. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;
  if (text.charCodeAt(0) === 0xfeff) i = 1;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** CSV text as objects keyed by the header row. */
export function csvObjects(text: string): Record<string, string>[] {
  const rows = parseCsv(text);
  const head = rows.shift() ?? [];
  return rows.filter((r) => r.length > 1 || r[0] !== '').map((r) => {
    const o: Record<string, string> = {};
    head.forEach((h, i) => { o[h] = r[i] ?? ''; });
    return o;
  });
}
