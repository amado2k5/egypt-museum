// The check `addresses`: no address of the published version is lost. An id of the museum is permanent, because it is an
// address on the web (D22, docs/engineering/02-concept-and-journeys.md, section 4b). A record that leaves gives its id to another record as an
// alias, or stands in schema/former.json with the record that took its place or the reason why it is gone.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, type Check, type Problem } from './lib.ts';

/** The published version: the main branch as GitHub has it. A workflow names another commit here. */
const BASE = process.env.EGYPT_BASE_REF || 'origin/main';

const git = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 1 << 30, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** The ids and the aliases that stand in the lines of a shard. */
export function idsOf(text: string): { ids: string[]; aliases: string[] } {
  const ids: string[] = [];
  const aliases: string[] = [];
  for (const line of text.split('\n')) {
    const id = /^\{"id":"([^"]+)"/.exec(line)?.[1];
    if (!id) continue;
    ids.push(id);
    // Few records have former ids: only their lines are read as a whole.
    if (line.includes('"aliases":[')) aliases.push(...((JSON.parse(line) as { aliases?: string[] }).aliases ?? []));
  }
  return { ids, aliases };
}

export type Former = { former: Record<string, string>; gone: Record<string, string> };

/** The list of former addresses (schema/former.json). */
export function loadFormer(): Former {
  const f = join(ROOT, 'schema', 'former.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Former : { former: {}, gone: {} };
}

/** The addresses of the old version that lead nowhere today. */
export function lostIds(before: Iterable<string>, today: Set<string>, list: Former): string[] {
  return [...new Set(before)].filter((id) => !today.has(id) && !today.has(list.former[id] ?? '') && !list.gone[id]?.trim()).sort();
}

/** The ids of today, and the lines of the published version that hold an id that is lost. Null: the version is not in this clone. */
export function compare(base = BASE): { today: Set<string>; lost: { file: string; id: string; line: string }[] } | null {
  try { git('rev-parse', '--verify', '--quiet', `${base}^{commit}`); } catch { return null; }
  const classes = JSON.parse(readFileSync(join(ROOT, 'schema', 'classes.json'), 'utf8')).classes as Record<string, { page?: boolean }>;
  const list = loadFormer();
  const today = new Set<string>();
  for (const cls of readdirSync(join(ROOT, 'data'))) {
    for (const f of readdirSync(join(ROOT, 'data', cls))) {
      if (!f.endsWith('.jsonl')) continue;
      const { ids, aliases } = idsOf(readFileSync(join(ROOT, 'data', cls, f), 'utf8'));
      for (const id of [...ids, ...aliases]) today.add(id);
    }
  }
  const lost: { file: string; id: string; line: string }[] = [];
  // Only the shards that differ from the published version can have lost an id.
  const changed = git('diff', '--name-only', '--no-renames', '-z', base, '--', 'data').split('\0').filter((f) => f.endsWith('.jsonl') && classes[f.split('/')[1]]?.page !== false);
  for (const file of changed) {
    let old = '';
    // A shard that is new has no older version.
    try { old = git('show', `${base}:${file}`); } catch { continue; }
    const { ids, aliases } = idsOf(old);
    const missing = new Set(lostIds([...ids, ...aliases], today, list));
    if (!missing.size) continue;
    for (const line of old.split('\n')) {
      if (!line) continue;
      const one = idsOf(line);
      for (const id of [...one.ids, ...one.aliases]) if (missing.has(id)) lost.push({ file, id, line });
    }
  }
  return { today, lost };
}

export function addressProblems(base = BASE): Problem[] {
  const list = loadFormer();
  const file = 'schema/former.json';
  const problems: Problem[] = [];
  const got = compare(base);
  if (!got) return [{ file: 'data/', message: `the published version "${base}" is not in this clone; run: git fetch origin main:refs/remotes/origin/main` }];
  for (const { file: f, id } of got.lost) problems.push({ file: f, message: `the address /${id}/ of the published version leads nowhere; run "node tools/ingest/former.ts", or write the reason in ${file}` });
  for (const [from, to] of Object.entries(list.former)) {
    if (got.today.has(from)) problems.push({ file, message: `${from} is a living id, and is also listed as a former one` });
    if (!got.today.has(to)) problems.push({ file, message: `${from} leads to ${to}, which is no record` });
  }
  // The address of a story is the name of its file.
  for (const f of git('diff', '--name-only', '--no-renames', '--diff-filter=D', '-z', base, '--', 'content/en/story').split('\0').filter((x) => x.endsWith('.md'))) {
    const id = `story/${f.split('/').pop()!.replace(/\.md$/, '')}`;
    if (!list.gone[id]?.trim() && !list.former[id]) problems.push({ file: f, message: `the story ${id} of the published version is gone; write the reason in ${file}` });
  }
  return problems;
}

export const addressesCheck: Check = { name: 'addresses', about: 'every address of the published version still leads to a page', run: () => addressProblems() };
