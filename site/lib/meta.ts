// What the build writes beside the pages: robots.txt, the sitemaps, llms.txt, the redirect table, the open data,
// and the build report. The manifest is made after this, by tools/deploy/manifest.mjs.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { Out } from './out.ts';
import type { Store } from './store.ts';
import { CLASS_INDEX } from '../templates/record.ts';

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
  out.write('robots.txt', `# Every crawler is welcome, search engines and AI crawlers included.\nUser-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);

  const n = (cls: string) => store.byClass.get(cls)?.length ?? 0;
  out.write('llms.txt', `# ${store.site.title}

> ${store.site.tagline} It is a sister museum of islam.museum. Every record names its sources. The text is CC BY-SA 4.0, the data is CC0, and each picture keeps the licence named beside it. AI agents built the museum; the method page says how.

## How the museum is organised

- [Time](${origin}/time/): ${store.chapters.length} chapters, from the first people in the valley to today.
- [Places](${origin}/places/): ${store.reaches.length} reaches of the River; ${n('place')} places; ${n('monument')} monuments and sites.
- [Collection](${origin}/collection/): ${n('object')} objects held by ${n('holder')} museums and libraries.
- [People](${origin}/people/): ${n('person')} people and ${n('group')} groups.
- [Writing](${origin}/writing/): ${n('work')} works and ${n('source')} sources.
- [Life](${origin}/life/): ${n('topic')} subjects and ${n('deity')} deities.
- [Stories](${origin}/stories/): feature exhibits and tours.

## Addresses

- A record is at \`${origin}/<class>/<slug>/\`. Classes: ${Object.keys(CLASS_INDEX).join(', ')}.
- One reach in one chapter is at \`${origin}/at/<reach>/<period>/\`.
- A year is at \`${origin}/year/<n>/\` (\`<n>-bce\` before the common era), a day at \`${origin}/day/<mm-dd>/\`.

## Open data

- [Download the records](${origin}/about/data/): JSON Lines, one file for each class, CC0.
- [How to cite](${origin}/about/cite/), [Sources policy](${origin}/about/sources/), [Licences and credits](${origin}/about/licences/), [How it was made](${origin}/about/method/).
- Source code and data: ${store.site.repository}
`);

  // Former ids and the bare class addresses go to their new place.
  const redirects: Record<string, string> = {};
  for (const [cls, base] of Object.entries(CLASS_INDEX)) if (!out.has(`${cls}/index.html`)) redirects[`/${cls}/`] = base;
  for (const r of store.byId.values()) for (const a of r.aliases ?? []) redirects[`/${a}/`] = r.url;
  out.write('_meta/redirects.json', JSON.stringify({ v: 1, map: Object.fromEntries(Object.entries(redirects).sort()) }));

  // The open data: the shards of each class as one gzipped file. Records are CC0.
  const data: { class: string; file: string; records: number; bytes: number }[] = [];
  for (const cls of [...store.byClass.keys()].sort()) {
    const dir = join(ROOT, 'data', cls);
    const text = readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort().map((f) => readFileSync(join(dir, f), 'utf8')).join('');
    const gz = gzipSync(Buffer.from(text, 'utf8'), { level: 9 });
    out.write(`data/${cls}.jsonl.gz`, gz);
    data.push({ class: cls, file: `/data/${cls}.jsonl.gz`, records: n(cls), bytes: gz.length });
  }
  out.write('data/index.json', JSON.stringify({ v: 1, licence: 'CC0-1.0', files: data }, null, 1) + '\n');

  // The build report holds counts only. Times change from run to run and are printed, not written.
  const records: Record<string, number> = {};
  for (const cls of [...store.byClass.keys()].sort()) records[cls] = n(cls);
  out.write('_meta/build.json', JSON.stringify({
    v: 1, pages: info.pages, records: [...store.byId.values()].length, by_class: records,
    page_families: Object.fromEntries(Object.entries(info.counts).sort()),
  }, null, 1) + '\n');

  // The manifest (_meta/manifest.json) is made by tools/deploy/manifest.mjs, the last step of `npm run build`.
}
