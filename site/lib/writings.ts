// The texts that were written for this museum as open data: the accounts of the records, the chapters, the exhibits and the galleries, one line
// for each, with the model that wrote it, the day, the sources that it cites, and its Markdown. The records are in the files of their
// classes; without this file the museum's own best work could be read here and not taken away (decision D277).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { Store } from './store.ts';

export const TEXTS_FILE = 'texts.jsonl.gz';
export const TEXTS_LICENCE = 'CC BY-SA 4.0';
export type Writing = { id: string; url: string; title: string; by: string; written: string; revised?: string; cites: string[]; text: string };

/** Splits a prose file into its front part and its Markdown. */
export function frontOf(file: string): { meta: Record<string, string>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(file);
  if (!m) throw new Error('a prose file needs a front part between two lines of ---');
  const meta: Record<string, string> = {};
  for (const line of m[1]!.split('\n')) { const i = line.indexOf(':'); if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  return { meta, body: m[2]!.trim() };
}

/** The sources that a text cites, in the order of their first use: "source/petrie-ancient-egypt v.13 p.139". */
export const citesOf = (body: string): string[] => [...new Set([...body.matchAll(/\{cite:([^"}]+?)\s*(?:"[^"]*")?\}/g)].map((m) => `source/${m[1]!.trim()}`))];

const cache = new WeakMap<Store, Writing[]>();
/** Every text whose page is in this build, ordered by id. */
export function writings(store: Store): Writing[] {
  const known = cache.get(store);
  if (known) return known;
  const out: Writing[] = [];
  const base = join(ROOT, 'content', 'en');
  for (const cls of readdirSync(base).sort()) {
    // The pages about the museum are not texts about Egypt, and `av` holds the captions of the films.
    if (cls === 'pages' || cls.startsWith('.') || (cls !== 'gallery' && !store.byClass.has(cls))) continue;
    const dir = join(base, cls);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.md') && !x.startsWith('.')).sort()) {
      const slug = f.slice(0, -3);
      // The galleries of early pictures are pages without a record.
      const r = cls === 'gallery' ? { id: `gallery/${slug}`, url: `/collection/pictures/${slug === 'early-pictures' ? '' : `${slug}/`}`, label: slug } : store.byId.get(`${cls}/${slug}`);
      if (!r) continue;
      const { meta, body } = frontOf(readFileSync(join(dir, f), 'utf8'));
      if (!meta.by || !meta.written) continue;
      out.push({ id: r.id, url: r.url, title: meta.title ?? r.label, by: meta.by, written: meta.written, ...(meta.revised ? { revised: meta.revised } : {}), cites: citesOf(body), text: body });
    }
  }
  cache.set(store, out);
  return out;
}
