// check:cites. Every citation marker in the prose has a checked result, and no result is a failure.
// The citation checker (tools/cite/verify.py) needs the library index, which is only on the Mac. It writes its
// results to <slug>.cites.json beside each prose file. This check needs no index: it compares the markers of the
// prose with the stored results. A sentence that changed after it was checked has no result any more.
import { findMarkers } from '../cite/markers.ts';
import { read, trackedFiles, type Check, type Problem } from './lib.ts';

const BAD = new Set(['page-missing', 'terms-missing', 'source-missing']);
const STATUSES = new Set(['verified', 'unverifiable-by-index', ...BAD]);
const RUN = 'run `uv run python tools/cite/verify.py` on the Mac';

/** A pair of single braces that does not begin with "cite:" is a marker with a slip in it, and a visitor would read it as it stands. `{{name}}` belongs to the page templates. */
const STRAY = /(?<!\{)\{(?!\{|cite:)[^}\n]*\}?/g;

type Entry = { s?: unknown; loc?: unknown; hash?: unknown; status?: unknown };

/** The name of the file that holds the checked results of a prose file. */
export function citesFile(prose: string): string {
  return prose.replace(/\.md$/, '.cites.json');
}

/**
 * The problems of one prose file. `stored` is the text of its .cites.json file, or null when there is none.
 * `sources` holds the ids of the records in data/source/.
 */
export function citeProblems(file: string, prose: string, stored: string | null, sources: Set<string>): Problem[] {
  const problems: Problem[] = [];
  const markers = findMarkers(prose);
  prose.split('\n').forEach((text, i) => {
    for (const [raw] of text.matchAll(STRAY)) problems.push({ file, line: i + 1, message: `${raw}: not a citation marker; is the word "cite:" missing?` });
  });
  const results = citesFile(file);
  let entries: Entry[] = [];
  if (stored !== null) {
    try {
      const parsed = JSON.parse(stored) as { cites?: Entry[] };
      if (!Array.isArray(parsed.cites)) throw new Error('no list "cites"');
      entries = parsed.cites;
    } catch (err) {
      return [{ file: results, message: `is not a file of checked citations (${(err as Error).message}); ${RUN}` }];
    }
  }
  const key = (s: unknown, loc: unknown, hash: unknown): string => `${String(s)}\n${String(loc)}\n${String(hash)}`;
  const byKey = new Map<string, Entry>();
  for (const e of entries) {
    if (typeof e.status !== 'string' || !STATUSES.has(e.status)) {
      problems.push({ file: results, message: `has the unknown status "${String(e.status)}" for ${String(e.s)}` });
    }
    byKey.set(key(e.s, e.loc, e.hash), e);
  }
  const used = new Set<string>();
  for (const m of markers) {
    if (m.error) {
      problems.push({ file, line: m.line, message: `${m.raw}: ${m.error}` });
      continue;
    }
    if (m.slug === 'wikidata' && !/^Q[1-9][0-9]*$/.test(m.loc)) {
      problems.push({ file, line: m.line, message: `${m.raw}: a citation of Wikidata names one entity, for example {cite:wikidata Q560101}` });
      continue;
    }
    const source = `source/${m.slug}`;
    if (!sources.has(source)) {
      problems.push({ file, line: m.line, message: `${m.raw}: there is no record ${source} in data/source/` });
      continue;
    }
    const k = key(source, m.loc, m.hash);
    const entry = byKey.get(k);
    if (!entry) {
      const why = stored === null ? `there is no ${results}` : 'the sentence or the marker changed after the check';
      problems.push({ file, line: m.line, message: `${m.raw}: this citation has no checked result (${why}); ${RUN}` });
      continue;
    }
    used.add(k);
    if (typeof entry.status === 'string' && BAD.has(entry.status)) {
      problems.push({ file, line: m.line, message: `${m.raw}: the citation checker says "${entry.status}"` });
    }
  }
  const left = [...byKey.keys()].filter((k) => !used.has(k)).length;
  if (left > 0) {
    problems.push({ file: results, message: `holds ${left} result(s) for citations that are not in ${file}; ${RUN}` });
  }
  return problems;
}

export const cites: Check = {
  name: 'cites',
  about: 'every citation in the prose has a checked result; no page, term or source is missing',
  run() {
    const files = trackedFiles();
    const present = new Set(files);
    const sources = new Set<string>();
    for (const file of files) {
      if (!file.startsWith('data/source/') || !file.endsWith('.jsonl')) continue;
      for (const line of read(file).toString('utf8').split('\n')) {
        if (line.trim()) sources.add((JSON.parse(line) as { id: string }).id);
      }
    }
    const problems: Problem[] = [];
    for (const file of files) {
      if (!file.startsWith('content/')) continue;
      if (file.endsWith('.md')) {
        const results = citesFile(file);
        const stored = present.has(results) ? read(results).toString('utf8') : null;
        problems.push(...citeProblems(file, read(file).toString('utf8'), stored, sources));
      } else if (file.endsWith('.cites.json') && !present.has(file.replace(/\.cites\.json$/, '.md'))) {
        problems.push({ file, message: 'has no prose file beside it' });
      }
    }
    return problems;
  },
};
