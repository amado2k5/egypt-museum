// The records that the texts of the museum name: an account is about one, and a page or a guide of the search leads to one.
// An ingest tool must not take such a record away by a rule; a person decides.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT } from './paths.ts';
import { CLASSES } from './types.ts';

/** The record ids that a text names. An id stands alone: no letter, digit or hyphen beside it. */
export function idsInText(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?<![\w-])([a-z]+)\/([a-z0-9][a-z0-9-]*)(?![\w-])/g)) {
    if ((CLASSES as readonly string[]).includes(m[1]!)) out.add(`${m[1]}/${m[2]}`);
  }
  return out;
}

/** The record that a file is the account of, or undefined. */
export const accountOf = (file: string): string | undefined => {
  const m = /^content\/[a-z]+\/([a-z]+)\/([a-z0-9-]+)\.md$/.exec(file);
  return m && (CLASSES as readonly string[]).includes(m[1]!) ? `${m[1]}/${m[2]}` : undefined;
};

/** Every record that a text of content/ or a guide of the search names, with the first file that names it. */
export function idsInTexts(): Map<string, string> {
  const out = new Map<string, string>();
  const read = (path: string): void => {
    const file = relative(ROOT, path);
    const own = accountOf(file);
    if (own) out.set(own, file);
    for (const id of idsInText(readFileSync(path, 'utf8'))) if (!out.has(id)) out.set(id, file);
  };
  const walk = (dir: string): void => {
    for (const d of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = join(dir, d.name);
      if (d.isDirectory()) walk(path); else if (d.name.endsWith('.md')) read(path);
    }
  };
  walk(join(ROOT, 'content'));
  const guides = join(ROOT, 'schema', 'search-guides.json');
  if (existsSync(guides)) read(guides);
  return out;
}
