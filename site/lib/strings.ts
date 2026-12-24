// The interface strings. Every fixed word of the interface comes from site/strings/<lang>.json, so that a second
// language can be added without a change to the templates.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';

const table: Record<string, string> = JSON.parse(readFileSync(join(ROOT, 'site', 'strings', 'en.json'), 'utf8'));

/** The string for a key, with `{0}`, `{1}` replaced. A missing key stops the build. */
export function t(key: string, ...args: (string | number)[]): string {
  const s = table[key];
  if (s === undefined) throw new Error(`No interface string for "${key}" in site/strings/en.json`);
  return args.length ? s.replace(/\{(\d)\}/g, (_m, i) => String(args[Number(i)] ?? '')) : s;
}

export function hasString(key: string): boolean {
  return key in table;
}
