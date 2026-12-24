// The ids that are out in the world: those of the commit that this work started from. An id is the address of a
// page. When a record goes and no other record carries its id as an alias, every link to that page breaks, so the
// check `ids` reads the ids of the base commit from git and compares.
import { execFileSync } from 'node:child_process';
import { ROOT } from './lib.ts';

const git = (args: string[], cwd: string): string | undefined => {
  try {
    return execFileSync('git', args, { cwd, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8');
  } catch { return undefined; }
};

/**
 * The commit to compare with. `IDS_BASE` names it when it is set; the workflow on GitHub sets the first parent of
 * the commit that it tests, which is the branch that a pull request goes into. Without it, it is the commit where
 * this branch left `origin/main`: an id that came to `origin/main` later is not here yet, and is not lost.
 */
export function baseCommit(asked = process.env.IDS_BASE, cwd = ROOT): string | undefined {
  if (asked) return git(['rev-parse', '--verify', '--quiet', `${asked}^{commit}`], cwd)?.trim();
  return git(['merge-base', 'HEAD', 'origin/main'], cwd)?.trim() || undefined;
}

/** The ids and the aliases of every record in `data/` at a commit. */
export function idsAt(commit: string, cwd = ROOT): string[] {
  const grep = (pattern: string) => (git(['grep', '-h', '-o', '-E', pattern, commit, '--', 'data/*.jsonl'], cwd) ?? '').split('\n').filter(Boolean);
  const ids = grep('^\\{"id":"[^"]+"').map((l) => l.slice('{"id":"'.length, -1));
  const aliases = grep('"aliases":\\[[^]]*\\]').flatMap((l) => JSON.parse(l.slice('"aliases":'.length)) as string[]);
  return [...ids, ...aliases];
}

/** The ids of `before` that are neither an id nor an alias now. Case does not count, as in the address of a page. */
export function lostIds(before: Iterable<string>, now: Iterable<string>): string[] {
  const here = new Set<string>();
  for (const id of now) here.add(id.toLowerCase());
  return [...new Set(before)].filter((id) => !here.has(id.toLowerCase())).sort();
}
