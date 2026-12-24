// The check `closed`: the museum cites no web page of a site whose robots.txt says no to automated reading.
// The list is schema/closed-sites.json. Sources that come from islam.museum's own records are not ours to judge: they are copied read-only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, type Check, type Problem } from './lib.ts';

interface Closed { sites: string[][] }
interface Source { id: string; url?: string; kind?: string; lic?: string }

/** The licences under which a museum gives its data out for everybody to use. */
const OPEN = new Set(['cc0', 'cc-by', 'cc-by-sa', 'public-domain']);

/** The row of the site that a URL belongs to, or undefined. A host stands for its subdomains. */
export function closedSite(url: string, sites: string[][]): string[] | undefined {
  let host: string;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return undefined; }
  return sites.find(([h]) => host === h || host.endsWith(`.${h}`));
}

export function closedProblems(sources: Source[], sites: string[][]): string[] {
  const out: string[] = [];
  for (const [host, why, day] of sites) if (!host || !why || !/^\d{4}-\d\d-\d\d$/.test(day ?? '')) out.push(`a row without a host, a reason or a day: ${host}`);
  for (const s of sources) {
    // The data file that a museum gives out under an open licence is no page that we read: its source names the museum (D343).
    if (s.kind === 'museum-collection' && OPEN.has(s.lic ?? '')) continue;
    const row = s.url ? closedSite(s.url, sites) : undefined;
    if (row) out.push(`${s.id} is a page of ${row[0]}, whose robots.txt says no (${row[1]}). Take another source.`);
  }
  return out;
}

export const closedCheck: Check = {
  name: 'closed',
  about: 'no source of the museum is a page of a site whose robots.txt says no (schema/closed-sites.json)',
  run: (): Problem[] => {
    const closed = JSON.parse(readFileSync(join(ROOT, 'schema/closed-sites.json'), 'utf8')) as Closed;
    const { sources } = JSON.parse(readFileSync(join(ROOT, 'schema/sources.json'), 'utf8')) as { sources: Source[] };
    return closedProblems(sources, closed.sites).map((message) => ({ file: 'schema/sources.json', message }));
  },
};
