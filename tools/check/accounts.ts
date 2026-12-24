// check:accounts. Every account of a record has its record. The museum's own account of a person or a monument is a file
// content/en/<class>/<slug>.md, and the page of the record <class>/<slug> prints it. An account whose record is gone, or
// has another id now, is printed nowhere, and no other check sees it.
//
// check:textlinks. Every link of a text to the page of a record leads to a record. The check `links` sees the same fault,
// but only in the built site, a full build later.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { allRecords } from '../ingest/lib/jsonl.ts';
import { ROOT, type Check, type Problem } from './lib.ts';

/** The folders of content/en/ whose files are no accounts of a record: they have pages of their own. */
export const NO_ACCOUNTS = new Set(['gallery', 'pages', 'period', 'story']);

/** The accounts in `files` (paths from the root) that have no record. `heir` gives the present id of a former one. */
export function accountsWithoutRecord(files: string[], ids: Set<string>, heir: Map<string, string>): Problem[] {
  const problems: Problem[] = [];
  for (const file of files) {
    const m = /^content\/en\/([^/]+)\/(.+?)(?:\.cites\.json|\.md)$/.exec(file);
    if (!m || NO_ACCOUNTS.has(m[1]!)) continue;
    const id = `${m[1]}/${m[2]}`;
    if (ids.has(id)) continue;
    const to = heir.get(id);
    problems.push({ file, message: to
      ? `the record is ${to} now; run tools/ingest/content-ids.ts, which renames the account`
      : `there is no record ${id}, so no page prints this account` });
  }
  return problems;
}

export const accounts: Check = {
  name: 'accounts',
  about: 'every account of content/en/<class>/ has its record',
  run() {
    const ids = new Set<string>();
    const heir = new Map<string, string>();
    for (const r of allRecords()) { ids.add(r.id); for (const a of r.aliases ?? []) heir.set(a, r.id); }
    const base = join('content', 'en');
    const files = readdirSync(join(ROOT, base), { withFileTypes: true }).filter((d) => d.isDirectory())
      .flatMap((d) => readdirSync(join(ROOT, base, d.name)).sort().map((f) => `content/en/${d.name}/${f}`));
    return accountsWithoutRecord(files, ids, heir);
  },
};

/** The links `](/class/slug/)` of a text that name a class of records and no record of it. */
export function linksToNoRecord(file: string, text: string, ids: Set<string>, heir: Map<string, string>, classes: Set<string>): Problem[] {
  const problems: Problem[] = [];
  text.split('\n').forEach((line, i) => {
    for (const m of line.matchAll(/\]\(\/([a-z]+)\/([^)/#?]+)\/?(?:[#?][^)]*)?\)/g)) {
      const id = `${m[1]}/${m[2]}`;
      if (!classes.has(m[1]!) || ids.has(id)) continue;
      const to = heir.get(id);
      problems.push({ file, line: i + 1, message: to ? `a link to ${id}, which is ${to} now` : `a link to ${id}, and there is no such record` });
    }
  });
  return problems;
}

export const textlinks: Check = {
  name: 'textlinks',
  about: 'every link of a text to the page of a record leads to a record',
  run() {
    const ids = new Set<string>();
    const heir = new Map<string, string>();
    const classes = new Set<string>();
    for (const r of allRecords()) { ids.add(r.id); classes.add(r.id.split('/')[0]!); for (const a of r.aliases ?? []) heir.set(a, r.id); }
    const base = join('content', 'en');
    return (readdirSync(join(ROOT, base), { recursive: true }) as string[]).filter((f) => f.endsWith('.md')).sort()
      .flatMap((f) => linksToNoRecord(`content/en/${f}`, readFileSync(join(ROOT, base, f), 'utf8'), ids, heir, classes));
  },
};
