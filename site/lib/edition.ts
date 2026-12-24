// The day of the state of the museum: the day of the commit that the site is built from, so a build stays a function
// of the commit. It stands on one page and in one small file, never in the pages of the records (decision D291).
import { execFileSync } from 'node:child_process';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { dayWords } from './dates.ts';

/** Where the script of a page finds the day. */
export const EDITION_FILE = 'about/cite/edition.json';

let known: { day: string; words: string } | undefined;

export function editionDay(): { day: string; words: string } {
  if (known) return known;
  let day = '';
  try { day = execFileSync('git', ['log', '-1', '--format=%cs'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* no git here */ }
  // A copy of the source without its history has no commit to ask: the day of the build stands in.
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) day = new Date().toISOString().slice(0, 10);
  known = { day, words: dayWords(day) };
  return known;
}
