// Builds the whole site into dist/. A build is a function of the commit: no clock, no random number, sorted output.
//
//   node site/build.ts [--out <folder>] [--only <class>[,<class>]] [--limit <n>]
//   node site/build.ts --sample 30   every page family, 30 records of each class (to look at the design quickly)
//   node site/build.ts --assets      writes only the styles, scripts and static files on top of the last build
//                                    (for work on the design; the manifest is not written)
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../tools/ingest/lib/paths.ts';
import { Out } from './lib/out.ts';
import { byImportance, byName, load, type R } from './lib/store.ts';
import { buildAssets } from './lib/assets.ts';
import { h } from './lib/html.ts';
import { t } from './lib/strings.ts';
import { fullName } from './lib/titles.ts';
import { arabicIndex } from './templates/arabic.ts';
import { azIndex, listPages } from './templates/lists.ts';
import { hasThumb } from './templates/parts.ts';
import { CLASS_INDEX, GROUP_CAP, groupSlug, recordPage } from './templates/record.ts';
import { governorateList, hallPages, placeWays } from './templates/halls.ts';
import { axisPages } from './templates/axes.ts';
import { calendarPages, surprises } from './templates/calendar.ts';
import { aboutPages, notFoundPage } from './templates/about.ts';
import { emitApi } from './lib/api.ts';
import { emitMeta } from './lib/meta.ts';
import { firstNames, guideFile, guides } from './lib/guides.ts';
import { emitIds, emitSearch, nameGroups } from './lib/search.ts';
import { emitTexts } from './lib/texts.ts';
import { emitAtlas } from './lib/atlas.ts';
import { atlasPage } from './templates/atlas.ts';
import { signsIndex } from './templates/signs.ts';
import { originsPages } from './templates/origins.ts';
import { visitPages } from './templates/visit.ts';
import { avPages } from './templates/av.ts';
import { storyPages } from './templates/story.ts';
import { connectionsPage } from './templates/connections.ts';
import { gallery } from './lib/early.ts';
import { picturePages } from './templates/pictures.ts';
import { setHonPages } from './lib/honorific.ts';

const NEIGHBOURS = JSON.parse(readFileSync(join(ROOT, 'schema', 'state-neighbours.json'), 'utf8')) as { neighbours: [string, string][] };

const args = process.argv.slice(2);
const arg = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const outDir = arg('--out') ?? join(ROOT, 'dist');
const only = arg('--only')?.split(',');
const limit = arg('--limit') ? Number(arg('--limit')) : Infinity;
// --sample <n>: every page family, but only the n most important records of each class (links to the others break).
const sample = arg('--sample') ? Number(arg('--sample')) : Infinity;
// --with <id>[,<id>]: records that a sample build makes in any case (a king, a sign).
const also = new Set(arg('--with')?.split(',') ?? []);
const sampled = (list: R[]) => { const s = list.slice().sort(byImportance); return [...s.slice(0, sample), ...s.slice(sample).filter((r) => also.has(r.id))]; };

const timings: [string, number][] = [];
let mark = performance.now();
const lap = (name: string) => { const now = performance.now(); timings.push([name, Math.round(now - mark)]); mark = now; };

const store = load();
// The record pages of people that islam.museum owns: a link to one of them can take an honorific after it.
setHonPages((store.byClass.get('person') ?? []).filter((r) => typeof r.ext?.im === 'string').map((r) => [`/${r.id}/`, r.ext!.im as string]));
// The early pictures get their addresses before the first page is made: record pages link to them.
gallery(store);
if (sample < Infinity) for (const r of surprises(store)) also.add(r.id);
lap('load and derive');
const assetsOnly = args.includes('--assets');
const out = new Out(outDir, assetsOnly);
if (assetsOnly) {
  buildAssets(store, out);
  console.log(`assets: ${out.files.size} files`);
  process.exit(0);
}
const counts: Record<string, number> = {};
const bump = (k: string, n = 1) => { counts[k] = (counts[k] ?? 0) + n; };

buildAssets(store, out);
lap('assets');

// Record pages, and the full list of every group of connections that is longer than the page shows.
for (const [cls, list] of store.byClass) {
  if (!store.schema.classes[cls]?.page || cls === 'period' || cls === 'reach' || cls === 'story') continue;
  if (only && !only.includes(cls)) continue;
  let n = 0;
  for (const r of sample < Infinity ? sampled(list) : list) {
    if (n++ >= limit) break;
    const { html, groups } = recordPage(store, r);
    out.page(r.url, html);
    bump(`page:${cls}`);
    for (const g of groups) {
      if (g.list.length <= (g.cap ?? GROUP_CAP)) continue;
      bump('page:connections', listPages(store, out, {
        base: `${r.url}${groupSlug(g.key)}/`, title: `${fullName(store, r)}: ${g.title}`, items: g.list, from: r.id, cert: g.cert,
        crumbs: [[r.url, r.label]], hall: store.schema.classes[cls].hall, chapter: r.chapter, reach: r.reach,
      }));
    }
  }
  lap(`records: ${cls}`);
}

if (!only || only.includes('media')) {
  bump('page:pictures', picturePages(store, out));
  lap('early pictures');
}

if (!only) {
  // The A–Z index of each class.
  for (const [cls, base] of Object.entries(CLASS_INDEX)) {
    if (cls === 'period' || cls === 'reach' || cls === 'story') continue;
    // The signs have their own list, by category, and the list of the rulers with names in hieroglyphs.
    if (cls === 'sign') { bump('page:index', signsIndex(store, out)); continue; }
    const all = store.byClass.get(cls) ?? [];
    // The page of the states is about the states that ruled Egypt; the others have a list of their own (D264).
    const beside = cls === 'state' ? new Set(NEIGHBOURS.neighbours.map((x) => x[0])) : undefined;
    const list = beside ? all.filter((r) => !beside.has(r.id)) : all;
    const c = store.schema.classes[cls];
    const title = c.plural.charAt(0).toUpperCase() + c.plural.slice(1);
    const hallCrumb: [string, string][] = [[`/${c.hall}/`, c.hall.charAt(0).toUpperCase() + c.hall.slice(1)]];
    bump('page:index', azIndex(store, out, {
      base, title, full: t('list.az', title), items: list, crumbs: hallCrumb, hall: c.hall,
      featured: list.filter((r) => r.imp === 1).sort(byImportance).slice(0, 100),
      ...(cls === 'place' ? { top: placeWays(store) } : {}),
      ...(beside ? { intro: t('list.states.intro'), top: h`<p><a href="${base}neighbours/">${t('list.states.neighbours')}</a></p>` } : {}),
    }));
    if (beside) {
      bump('page:index', listPages(store, out, {
        base: `${base}neighbours/`, title: t('list.states.neighbours'), intro: t('list.states.neighbours.intro'), items: all.filter((r) => beside.has(r.id)).sort(byName), hall: c.hall,
        crumbs: [...hallCrumb, [base, title]],
      }));
    }
    if (cls === 'place') {
      bump('page:index', arabicIndex(store, out, {
        base: '/places/arabic/', title: 'Places by Arabic name', items: list, crumbs: hallCrumb, hall: c.hall,
        intro: 'Every place that has a name in Arabic, in the order of the Arabic alphabet. The article "ال" at the start of a name does not count. Names that begin with a common word, such as "عزبة" or "كفر", have lists of their own, in the order of the next word.',
      }));
    }
    // One list for each kind of the class that has records.
    const byKind = new Map<string, R[]>();
    for (const r of all) { const l = byKind.get(r.kind); if (l) l.push(r); else byKind.set(r.kind, [r]); }
    if (byKind.size > 1) {
      for (const [kind, items] of [...byKind].sort()) {
        const k = store.schema.kinds[cls]?.[kind];
        const kt = (k?.[1] ?? kind).replace(/^./, (ch) => ch.toUpperCase());
        bump('page:kind', listPages(store, out, {
          base: `${base}kind/${kind}/`, title: kt, full: `${title}: ${kt.charAt(0).toLowerCase()}${kt.slice(1)}`, items: items.slice().sort(byImportance), hall: c.hall,
          crumbs: [[`/${c.hall}/`, c.hall.charAt(0).toUpperCase() + c.hall.slice(1)], [base, title]],
        }));
      }
    }
  }
  lap('indexes');
  bump('page:axis', axisPages(store, out));
  lap('chapters, reaches and crossings');
  bump('page:calendar', calendarPages(store, out));
  lap('calendar');
  bump('page:hall', hallPages(store, out));
  lap('halls and home');
  bump('page:visit', visitPages(store, out));
  bump('page:from-here', originsPages(store, out));
  bump('page:story', storyPages(store, out));
  lap('stories');
  bump('page:film-sound', avPages(store, out));
  bump('page:connections', connectionsPage(store, out));
  bump('page:about', aboutPages(store, out));
  notFoundPage(store, out);
  lap('about pages');
  const atlas = emitAtlas(store, out);
  bump('page:atlas', atlasPage(store, out, atlas, governorateList(store)));
  console.log(`atlas: ${atlas.points} points in ${atlas.files} files, the largest ${atlas.largest} bytes`);
  lap('atlas');
  // A name that very many objects share gets one list, and one entry in the index that leads to it.
  const groups = nameGroups(store.byClass.get('object') ?? []);
  for (const g of groups.values()) {
    // "With a picture" means a picture that the list shows: a veiled picture is not shown in a list.
    const items = g.ids.map((id) => store.byId.get(id)!).sort((a, b) => Number(!hasThumb(store, a)) - Number(!hasThumb(store, b)) || byImportance(a, b));
    const anyPicture = items.some((r) => hasThumb(store, r));
    bump('page:named', listPages(store, out, {
      base: g.url, title: `Objects named “${g.name}”`, items, hall: 'collection', pic: true,
      // Most shared names are of objects that no museum gave a picture of; the list does not promise pictures then.
      intro: `Every object of the collection that has this name. ${anyPicture ? 'Objects with a picture come first. ' : ''}Each line names the museum that holds the object and the number that the museum gave to it, where the source gives them.`,
      crumbs: [['/collection/', 'Collection'], [CLASS_INDEX.object, 'Objects']],
    }));
  }
  out.write('search/guides.json', guideFile(guides(store), firstNames(store)));
  const idx = emitSearch(store, out, groups);
  console.log(`search index: ${idx.names} names of ${idx.records} records in ${idx.files} files, ${idx.bytes} bytes; ${idx.groups} shared names of objects`);
  console.log(`search by number: ${emitIds(store, out)} identifiers of Wikidata, Pleiades, GeoNames and VIAF`);
  const tx = emitTexts(store, out);
  console.log(`text index: ${tx.passages} passages of ${tx.pages} pages, ${tx.words} different words, in ${tx.files} files, ${tx.bytes} bytes`);
  lap('search index');
  const api = emitApi(store, out);
  console.log(`open API: ${api.records} records in ${api.packs} packs (the largest ${api.largest} bytes, ${api.bytes} together), ${api.files} files`);
  lap('open API');
}

const pages = [...out.files.keys()].filter((f) => f.endsWith('/index.html') || f === 'index.html').length;
emitMeta(store, out, { counts, timings, pages });
lap('sitemaps and manifest');

const total = timings.reduce((n, [, ms]) => n + ms, 0);
console.log(timings.map(([k, ms]) => `${String(ms).padStart(7)} ms  ${k}`).join('\n'));
console.log(`${pages} pages, ${out.files.size} files, ${Math.round(total / 100) / 10} s`);
