// The check `addresses`: no address of the published version is lost. An id of the museum is permanent, because it is an
// address on the web (D22, docs/engineering/02-concept-and-journeys.md, section 4b). A record that leaves gives its id to another record as an
// alias, or stands in schema/former.json with the record that took its place or the reason why it is gone. A record that the
// hard block took out stands in schema/read-out.json, which names nobody.
//
// A record is one half. The other half are the pages that are no record: the halls, the lists, the days and the years, the
// pages about the museum. Their addresses stand in site/addresses.lock, one on a line. The check `lock` compares the file
// with the build, and `node tools/check/addresses.ts --write` writes it from a whole build, so that a pull request shows
// every address that comes or goes. An address that goes needs a line under "pages" in schema/former.json.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readOut } from '../safety/read-out.ts';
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

export type Former = { former: Record<string, string>; gone: Record<string, string>; pages?: Record<string, string> };

/** The list of former addresses (schema/former.json). */
export function loadFormer(): Former {
  const f = join(ROOT, 'schema', 'former.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as Former : { former: {}, gone: {} };
}

/** The addresses of the old version that lead nowhere today. */
export function lostIds(before: Iterable<string>, today: Set<string>, list: Former): string[] {
  return [...new Set(before)].filter((id) => !today.has(id) && !today.has(list.former[id] ?? '') && !list.gone[id]?.trim() && !readOut(id)).sort();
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

export const LOCK = 'site/addresses.lock';
const DIST = join(ROOT, 'dist');
const lockLines = (text: string): string[] => text.split('\n').filter(Boolean);
const lockText = (addresses: Iterable<string>): string => [...new Set(addresses)].sort().map((a) => `${a}\n`).join('');

/**
 * The addresses to lock: every page that is not the page of a record, less the later pages of a list (`/collection/all/a/2/`), which
 * come and go with the number of its records. A later page has a number of 2 or more, and the page before it exists.
 */
export function ownAddresses(pages: readonly string[], ofRecord: (url: string) => boolean): string[] {
  const all = new Set(pages);
  return pages.filter((url) => {
    if (ofRecord(url)) return false;
    const [, base, n] = /^(.*\/)([1-9]\d*)\/$/.exec(url) ?? [];
    return !base || Number(n) < 2 || !all.has(base) || (Number(n) > 2 && !all.has(`${base}${Number(n) - 1}/`));
  }).sort();
}

/** The locked addresses that lead nowhere, and the pages that the file does not name yet. */
export function lockFaults(locked: readonly string[], own: readonly string[], pages: ReadonlySet<string>, redirects: Readonly<Record<string, string>>): string[] {
  const known = new Set(locked);
  return [
    ...locked.filter((a) => !pages.has(a) && !Object.hasOwn(redirects, a)).map((a) => `the address ${a} is not in the build and leads nowhere: name the page that took its place under "pages" in schema/former.json`),
    ...own.filter((a) => !known.has(a)).map((a) => `the page ${a} is not in the file; run "node tools/check/addresses.ts --write"`),
  ];
}

/** The pages of the build, and its redirect table. Null: the site is not built. */
function built(): { pages: string[]; own: string[]; redirects: Record<string, string> } | null {
  if (!existsSync(join(DIST, '_meta', 'manifest.json'))) return null;
  const files = Object.keys((JSON.parse(readFileSync(join(DIST, '_meta', 'manifest.json'), 'utf8')) as { files: Record<string, unknown> }).files);
  const pages = files.filter((f) => f === 'index.html' || f.endsWith('/index.html')).map((f) => `/${f.slice(0, -'index.html'.length)}`);
  const ids = new Set<string>();
  for (const cls of readdirSync(join(ROOT, 'data'))) {
    for (const f of readdirSync(join(ROOT, 'data', cls))) if (f.endsWith('.jsonl')) for (const id of idsOf(readFileSync(join(ROOT, 'data', cls, f), 'utf8')).ids) ids.add(`/${id}/`);
  }
  const redirects = (JSON.parse(readFileSync(join(DIST, '_meta', 'redirects.json'), 'utf8')) as { map: Record<string, string> }).map;
  return { pages, own: ownAddresses(pages, (url) => ids.has(url)), redirects };
}

export const lockCheck: Check = {
  name: 'lock',
  about: `every page that is no record stands in ${LOCK}, and every address there still leads to a page`,
  run() {
    const now = built();
    if (!now) return [{ file: 'dist/', message: 'the site is not built; run `npm run build` first' }];
    const text = existsSync(join(ROOT, LOCK)) ? readFileSync(join(ROOT, LOCK), 'utf8') : '';
    const messages = lockFaults(lockLines(text), now.own, new Set(now.pages), now.redirects);
    if (text !== lockText(lockLines(text))) messages.push('the addresses are not sorted, or one stands there twice');
    return messages.map((message) => ({ file: LOCK, message }));
  },
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const now = process.argv.slice(2).join(' ') === '--write' ? built() : null;
  if (!now) { console.error('usage: node tools/check/addresses.ts --write   (after `npm run build`)'); process.exit(2); }
  // An address that leads nowhere is an error, also here: the file is written when each of them has its line in former.json.
  const before = existsSync(join(ROOT, LOCK)) ? lockLines(readFileSync(join(ROOT, LOCK), 'utf8')) : [];
  const lost = lockFaults(before, [], new Set(now.pages), now.redirects);
  for (const line of lost) console.error(line);
  if (lost.length) process.exit(1);
  writeFileSync(join(ROOT, LOCK), lockText(now.own));
  console.log(`${LOCK}: ${now.own.length} addresses (${before.length} before)`);
}
