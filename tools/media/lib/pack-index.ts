// The pack index in git: `derived/media/packs.json` and `derived/media/files-<nn>.jsonl`.
// The index says, for every published derivative, its hash, its size and the pack that holds it.
// Each family of packs (pack-family.ts) has its own files: `files-<nn>.jsonl`, `files-plates<nn>.jsonl`. The lines
// of one family are in the order of their keys.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../ingest/lib/paths.ts';
import { FAMILIES, familyOfIndexFile, familyOfKey } from './pack-family.ts';
import type { IndexLine } from './pack-plan.ts';

export type PackInfo = { name: string; sha256: string; bytes: number; files: number };
export type PackIndex = { packs: PackInfo[]; lines: IndexLine[] };

export const INDEX_DIR = join(ROOT, 'derived', 'media');
/** An index file is cut before it reaches this size, so that every file in git stays small enough to review. */
export const INDEX_FILE_BYTES = 5 * 1024 * 1024;

export function indexLine(l: IndexLine): string {
  return JSON.stringify({ k: l.k, h: l.h, n: l.n, p: l.p });
}

/** The lines cut into files: each file is as full as the limit allows, and the order of the lines is kept. */
export function cutIndex(lines: IndexLine[], limit = INDEX_FILE_BYTES): string[] {
  const files: string[] = [];
  let cur: string[] = [];
  let size = 0;
  for (const l of lines) {
    const text = indexLine(l);
    const bytes = Buffer.byteLength(text) + 1;
    if (cur.length && size + bytes > limit) { files.push(cur.join('\n') + '\n'); cur = []; size = 0; }
    cur.push(text);
    size += bytes;
  }
  if (cur.length) files.push(cur.join('\n') + '\n');
  return files;
}

export function readIndex(dir = INDEX_DIR): PackIndex {
  const packsFile = join(dir, 'packs.json');
  if (!existsSync(packsFile)) return { packs: [], lines: [] };
  const packs = (JSON.parse(readFileSync(packsFile, 'utf8')).packs ?? []) as PackInfo[];
  const lines: IndexLine[] = [];
  for (const f of readdirSync(dir).filter((x) => familyOfIndexFile(x)).sort()) {
    for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) if (line) lines.push(JSON.parse(line) as IndexLine);
  }
  return { packs, lines };
}

export function writeIndex(index: PackIndex, dir = INDEX_DIR): string[] {
  mkdirSync(dir, { recursive: true });
  const names: string[] = ['packs.json'];
  writeFileSync(join(dir, 'packs.json'), JSON.stringify({ v: 1, packs: index.packs }, null, 1) + '\n');
  for (const family of FAMILIES) {
    cutIndex(index.lines.filter((l) => familyOfKey(l.k) === family)).forEach((text, i) => {
      const name = `files-${family.tag}${String(i).padStart(2, '0')}.jsonl`;
      names.push(name);
      writeFileSync(join(dir, name), text);
    });
  }
  for (const f of readdirSync(dir)) if (familyOfIndexFile(f) && !names.includes(f)) rmSync(join(dir, f));
  return names;
}
