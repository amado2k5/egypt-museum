// What the build writes beside the pages: robots.txt, the sitemaps, llms.txt, the redirect table, the open data,
// and the build report. The manifest is made after this, by tools/deploy/manifest.mjs.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { API_PAGE, CONTENT_SIGNAL, OPENAPI } from '../../workers/site/src/route.js';
import { TOOLS } from '../../workers/site/src/mcp.js';
import { holdingsLine } from './holdings.ts';
import { num } from './html.ts';
import type { Out } from './out.ts';
import type { Store } from './store.ts';
import { CLASS_INDEX } from '../templates/record.ts';
import { dataFiles, dataTermsLine, licenceName } from './licence.ts';
import { TEXTS_FILE, TEXTS_LICENCE, writings } from './writings.ts';

const SITEMAP_MAX = 45000;

export function emitMeta(store: Store, out: Out, info: { counts: Record<string, number>; timings: [string, number][]; pages: number }): void {
  const origin = store.site.origin as string;
  // Every page except the "not found" page goes into exactly one sitemap.
  const urls = [...out.files.keys()].filter((f) => f === 'index.html' || f.endsWith('/index.html'))
    .map((f) => '/' + f.slice(0, -'index.html'.length)).sort();
  const maps: string[] = [];
  for (let i = 0; i < urls.length; i += SITEMAP_MAX) {
    const name = `sitemaps/pages-${String(maps.length + 1).padStart(2, '0')}.xml`;
    out.write(name, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
      urls.slice(i, i + SITEMAP_MAX).map((u) => `<url><loc>${origin}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
    maps.push(name);
  }
  out.write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    maps.map((m) => `<sitemap><loc>${origin}/${m}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`);
  out.write('robots.txt', `# Every crawler is welcome, search engines, AI crawlers and AI agents included.\nUser-agent: *\nAllow: /\nContent-Signal: ${CONTENT_SIGNAL}\n\n# For programs and AI assistants: read-only, free, no key.\n# Open API: ${origin}/api/v1/index.json (OpenAPI: ${origin}/openapi/v1.json, guide: ${origin}/about/api/)\n# MCP server: ${origin}/v1/graph/mcp\n# Overview: ${origin}/llms.txt\n\nSitemap: ${origin}/sitemap.xml\n`);

  const n = (cls: string) => store.byClass.get(cls)?.length ?? 0;
  out.write('llms.txt', `# ${store.site.title}

> ${store.site.tagline} It is a sister museum of islam.museum. Every record names its sources. The text is CC BY-SA 4.0. ${dataTermsLine(store)} Each picture keeps the licence named beside it. AI agents built the museum; the method page says how.

## How the museum is organised

- [Time](${origin}/time/): ${store.chapters.length} chapters, from the first people in the valley to today.
- [Places](${origin}/places/): ${store.reaches.length} reaches of the River; ${num(n('place'))} places; ${num(n('monument'))} monuments and sites.
- [Collection](${origin}/collection/): ${holdingsLine(store)}.
- [People](${origin}/people/): ${num(n('person'))} people and ${num(n('group'))} groups.
- [Writing](${origin}/writing/): ${num(n('work'))} works and ${num(n('source'))} sources.
- [Life](${origin}/life/): ${num(n('topic'))} subjects and ${num(n('deity'))} deities.
- [Stories](${origin}/stories/): feature exhibits and tours.

## Addresses

- A record is at \`${origin}/<class>/<slug>/\`. Classes: ${Object.keys(CLASS_INDEX).join(', ')}.
- One reach in one chapter is at \`${origin}/at/<reach>/<period>/\`.
- A year is at \`${origin}/year/<n>/\` and a century at \`${origin}/century/<n>/\` (\`<n>-bce\` before the common era), a day at \`${origin}/day/<mm-dd>/\`.
- The rulers in the order of time, with the gaps of the records, are at \`${origin}/time/rulers/\`.

## Open API and MCP server

Read-only, free, no key and no account. Every record names its sources: quote those.

- [Guide](${origin}/about/api/), [OpenAPI description](${origin}/openapi/v1.json), [API catalogue](${origin}/.well-known/api-catalog).
- [Index](${origin}/api/v1/index.json): the classes and every other address.
- One record: \`${origin}/api/v1/<class>/<slug>.json\`, the address of its page with \`/api/v1\` before it and \`.json\` after it. Example: ${origin}/api/v1/person/hatshepsut.json
- The records of a class: \`${origin}/api/v1/<class>/index.json\`.
- The whole graph: ${origin}/api/v1/graph/nodes.ndjson.gz and ${origin}/api/v1/graph/edges.ndjson.gz.
- Live questions: \`${origin}/v1/graph/search?q=<name>\`, \`neighbours?id=\`, \`path?from=&to=\`, \`lineage?id=\`, \`provenance?id=\`.
- MCP server for AI assistants (Streamable HTTP, POST): ${origin}/v1/graph/mcp. Tools: ${TOOLS.map((x) => x.name).join(', ')}.

## Open data

- [Download the records](${origin}/about/data/): JSON Lines, one file for each class; the terms of each file are in ${origin}/data/index.json.
- [How to cite](${origin}/about/cite/), [Sources policy](${origin}/about/sources/), [Licences and credits](${origin}/about/licences/), [How it was made](${origin}/about/method/).
- Every page is in the sitemap: ${origin}/sitemap.xml. Every page is plain HTML and needs no script.
- Source code and data: ${store.site.repository}
`);

  // Former ids and the bare class addresses go to their new place.
  const redirects: Record<string, string> = {};
  for (const [cls, base] of Object.entries(CLASS_INDEX)) if (!out.has(`${cls}/index.html`)) redirects[`/${cls}/`] = base;
  const heir = new Map<string, string>();
  for (const r of store.byId.values()) for (const a of r.aliases ?? []) { redirects[`/${a}/`] = r.url; heir.set(a, r.url); }
  // The records that left when two were joined (tools/ingest/former.ts). In a part build the heir may be missing.
  const { former, pages = {} } = JSON.parse(readFileSync(join(ROOT, 'schema', 'former.json'), 'utf8')) as { former: Record<string, string>; pages?: Record<string, string> };
  for (const [from, to] of Object.entries(former)) {
    const url = store.byId.get(to)?.url ?? heir.get(to);
    if (url) redirects[`/${from}/`] = url;
  }
  // Where a program or a developer looks first.
  for (const from of ['/openapi.json', '/api/v1/openapi.json']) redirects[from] = OPENAPI;
  for (const from of ['/developers/', '/api/docs/', '/about/developers/']) redirects[from] = API_PAGE;
  // The pages that are no record and left (site/addresses.lock): each names the page that took its place.
  for (const [from, to] of Object.entries(pages)) if (!out.has(`${from.slice(1)}index.html`)) redirects[from] = to;
  out.write('_meta/redirects.json', JSON.stringify({ v: 1, map: Object.fromEntries(Object.entries(redirects).sort()) }));

  // The open data: the records of each class as one gzipped file, and a second file for the records under the
  // ODbL. The terms of each file come from the data sources of its records (site/lib/licence.ts).
  const files = dataFiles(store);
  const lineOf = new Map<string, string>();
  for (const cls of new Set(files.map((f) => f.cls))) {
    const dir = join(ROOT, 'data', cls);
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl')).sort()) {
      for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) if (line) lineOf.set((JSON.parse(line) as { id: string }).id, line);
    }
  }
  const data = files.map((f) => {
    const text = [...f.ids].sort().map((id) => lineOf.get(id)! + '\n').join('');
    const gz = gzipSync(Buffer.from(text, 'utf8'), { level: 9 });
    out.write(`data/${f.name}`, gz);
    return {
      class: f.cls, file: `/data/${f.name}`, records: f.ids.size, bytes: gz.length,
      terms: f.terms === 'by' ? 'credit' : f.terms, licence: f.licence,
      im_text: [...f.ids].filter((id) => { const r = store.byId.get(id); return r?.own === 'im' && Boolean(r.desc || r.x?.summary); }).length,
      credit: f.credit.map((c) => ({ source: c.source.id, name: c.source.label, licence: licenceName(store, c.source), page: c.source.page ?? '', records: c.records })),
    };
  });
  const texts = writings(store);
  const textsGz = gzipSync(Buffer.from(texts.map((w) => JSON.stringify(w) + '\n').join(''), 'utf8'), { level: 9 });
  out.write(`data/${TEXTS_FILE}`, textsGz);
  out.write('data/index.json', JSON.stringify({
    v: 2,
    about: 'The work of the museum on a record is CC0 1.0. "terms" of a file is "cc0", "credit" or "odbl". A file with "credit" has records made from sources that ask for credit: credit the sources in "credit", each under its own licence. Records from OpenStreetMap are in files of their own under the ODbL 1.0. The descriptions and the summaries of the records kept by islam.museum (the fields desc and x.summary of a record with own = "im") are text of islam.museum, under CC BY-SA 4.0; "im_text" is the number of such records in a file. The description of a record with x.ds is the text of the source at that index of its src list, under the licence of that source.',
    files: data,
    texts: { file: `/data/${TEXTS_FILE}`, texts: texts.length, bytes: textsGz.length, licence: TEXTS_LICENCE, about: 'The accounts, chapters and exhibits written for this museum by AI models: by, written, revised, the sources in cites, and the Markdown in text.' },
  }, null, 1) + '\n');

  // The build report holds counts only. Times change from run to run and are printed, not written.
  const records: Record<string, number> = {};
  for (const cls of [...store.byClass.keys()].sort()) records[cls] = n(cls);
  out.write('_meta/build.json', JSON.stringify({
    v: 1, pages: info.pages, records: [...store.byId.values()].length, by_class: records,
    page_families: Object.fromEntries(Object.entries(info.counts).sort()),
  }, null, 1) + '\n');

  // The manifest (_meta/manifest.json) is made by tools/deploy/manifest.mjs, the last step of `npm run build`.
}
