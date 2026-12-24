// The home page, the seven halls and the search page.
import { h, num, raw, type Raw } from '../lib/html.ts';
import { holdings, holdingsLine, keepersLine } from '../lib/holdings.ts';
import type { Out } from '../lib/out.ts';
import { byImportance, byName, byTime, type R, type Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { nightFigure } from '../lib/night.ts';
import { openings } from '../lib/openings.ts';
import { cards, countHead, crumbs, faces, kindLabel, link, openingFigure, openingThumb } from './parts.ts';
import { listPages } from './lists.ts';
import { CLASS_INDEX } from './record.ts';
import { chapterYears, page } from './shell.ts';
import { guides, peopleToStartWith } from '../lib/guides.ts';
import { ORIGINS_INDEX } from './origins.ts';
import { firstObjects, firstWritings, startWith } from './start.ts';
import { AV_URL, pieces, shapes } from './av.ts';
import { LONG_VIEW } from '../lib/story.ts';
import { slideCount } from './story.ts';
import { homePage } from './home.ts';
import { gallery, PICTURES } from '../lib/early.ts';

const slugOf = (id: string) => id.slice(id.indexOf('/') + 1);
/** A capital at the start of a line. "c." before a year stays small. */
const cap = (s: string) => (s.startsWith('c. ') ? s : s.charAt(0).toUpperCase() + s.slice(1));

/** The Ribbon as a full list: each chapter with its years, its line and its number of records; with `pics`, its picture too. */
export function ribbonList(store: Store, opts: { pics?: boolean } = {}): Raw {
  return h`<ol class="chapters${opts.pics ? ' with-pics' : ''}">${store.chapters.map((c) => h`<li data-c="${slugOf(c.id)}">${opts.pics ? openingThumb(store, openings().chapters[slugOf(c.id)]) : ''}<a href="/${c.id}/"><span class="n">${c.n}</span> <span class="t">${c.label}</span></a><span class="y">${cap(chapterYears(c))}</span><span class="d">${c.long}</span><span class="count">${num(store.inChapter.get(c.id)?.length ?? 0)}</span></li>`)}</ol>`;
}

/** The River as a full list: each reach with its note and its number of records; with `pics`, its picture too. */
export function riverList(store: Store, opts: { pics?: boolean } = {}): Raw {
  return h`<ol class="reaches${opts.pics ? ' with-pics' : ''}">${store.reaches.map((r) => h`<li data-r="${slugOf(r.id)}">${opts.pics ? openingThumb(store, openings().reaches[slugOf(r.id)]) : ''}<a href="/${r.id}/"><span class="t">${r.label}</span></a><span class="d">${r.note}</span><span class="count">${num(store.inReach.get(r.id)?.length ?? 0)}</span></li>`)}</ol>`;
}

export function doors(items: [string, string, string][]): Raw {
  return h`<ul class="doors">${items.map(([href, title, text]) => h`<li><a href="${href}">${title}</a><span class="d">${text}</span></li>`)}</ul>`;
}

function classDoor(store: Store, cls: string, text: string): [string, string, string] {
  const c = store.schema.classes[cls];
  const n = store.byClass.get(cls)?.length ?? 0;
  return [CLASS_INDEX[cls], `${cap(c.plural)} (${num(n)})`, text];
}

/** The other ways to find a place: by its Arabic name, by its governorate, by its reach of the River. */
export function placeWays(store: Store): Raw {
  const withArabic = (store.byClass.get('place') ?? []).filter((p) => p.names?.some((n) => n.lang === 'ar')).length;
  return h`<section aria-labelledby="h-ways"><h2 id="h-ways">Other ways to find a place</h2>${doors([
    ['/places/arabic/', 'By Arabic name', `${num(withArabic)} places have a name in Arabic. They are listed in the order of the Arabic alphabet.`],
    ['/places/#h-govs', 'By governorate and district', 'Each governorate lists its districts. Each district lists its cities, towns, villages and quarters.'],
    ['/places/to-see/', t('visit.index.title'), t('visit.index.lede')],
    [ORIGINS_INDEX, t('from.index.title'), t('from.index.desc')],
    ['/places/#h-river', 'By reach of the River', 'From the border with Sudan to the sea, and the lands beside the valley.']])}</section>`;
}

/** The governorates under their reach, from south to north, with the number of districts and places of each. */
export function governorateList(store: Store): Raw {
  const places = store.byClass.get('place') ?? [];
  const govs = places.filter((p) => p.kind === 'governorate');
  const inGov = new Map<string, { districts: number; places: number }>();
  for (const p of places) {
    const g = typeof p.x?.gov === 'string' ? (p.x.gov as string) : '';
    if (!g || p.kind === 'governorate') continue;
    const c = inGov.get(g) ?? { districts: 0, places: 0 };
    if (p.kind === 'district') c.districts++; else c.places++;
    inGov.set(g, c);
  }
  return h`<ol class="gov-list">${store.reaches.map((reach) => {
    const mine = govs.filter((g) => g.reach === reach.id).sort(byName);
    if (!mine.length) return '';
    return h`<li><h3><a href="/${reach.id}/">${reach.label}</a></h3><ul class="cards">${mine.map((g) => {
      const c = inGov.get(String(g.x?.gov ?? '')) ?? { districts: 0, places: 0 };
      const ar = g.names?.find((x) => x.lang === 'ar')?.t;
      return h`<li class="card"><a href="${g.url}">${g.label}</a>${ar ? h` <bdi lang="ar" dir="rtl">${ar}</bdi>` : ''}<span class="meta">${num(c.districts)} districts · ${num(c.places)} places</span></li>`;
    })}</ul></li>`;
  })}</ol>`;
}

/** The words of the search script. They are in the page, so the script holds no text of the interface. */
function searchStrings(): Record<string, string> {
  const keys = ['title', 'one', 'many', 'none', 'noneHelp', 'untitled', 'inProvince', 'short', 'failed', 'filter', 'all', 'more', 'moreLetters', 'similar', 'similarOnly', 'similarHelp', 'year', 'texts', 'textsHelp', 'textsSome', 'textsOnly'];
  return Object.fromEntries(keys.map((k) => [k, t(`search.${k}`)]));
}

/** The classes that the search page can filter by, in the order of the halls, with their names. */
function searchClasses(store: Store): Record<string, string> {
  const order = ['place', 'monument', 'person', 'group', 'state', 'event', 'object', 'holder', 'work', 'source', 'topic', 'deity', 'period', 'reach', 'sign', 'story'];
  const out: Record<string, string> = {};
  for (const cls of order) {
    const c = store.schema.classes[cls];
    if (c && c.page !== false && store.byClass.get(cls)?.length) out[cls] = c.plural.charAt(0).toUpperCase() + c.plural.slice(1);
    // The early pictures have no class of their own: they stand after the objects (see classOf in search.js).
    if (cls === 'object' && gallery(store).byId.size) out.pictures = t('pic.short');
  }
  return out;
}

export function hallPages(store: Store, out: Out): number {
  let pages = 0;
  const n = (cls: string) => store.byClass.get(cls)?.length ?? 0;
  // Each hall opens with one large picture; together they show the ages of Egypt (site/config/openings.json). The
  // hall of the places opens with the night map.
  const head = (id: string): Raw | '' => {
    if (id === 'places') return nightFigure(store).html;
    const pic = openingFigure(store, openings().halls[id]);
    return pic ? h`<div class="hall-pic">${pic.html}</div>` : '';
  };
  const hall = (url: string, id: string, title: string, lede: string, body: Raw, extra: { desc?: string; scripts?: string[]; top?: Raw } = {}) => {
    out.page(url, page(store, { url, title, hall: id, desc: extra.desc ?? lede, layout: 'p-hall', scripts: extra.scripts },
      h`<div class="hall hall-${id}">${crumbs([])}<header class="hall-head"><div><h1>${title}</h1><p class="lede">${lede}</p>${extra.top ?? ''}</div>${head(id)}</header>${body}</div>`));
    pages++;
  };

  pages += homePage(store, out);

  // Time.
  const states = (store.byClass.get('state') ?? []).slice().sort(byTime);
  hall('/time/', 'time', 'Time', `The Ribbon: ${store.chapters.length} chapters of equal weight, from the first people in the valley to today.`,
    h`${ribbonList(store, { pics: true })}<section aria-labelledby="h-more"><h2 id="h-more">More ways through time</h2>${doors([
      classDoor(store, 'state', 'Dynasties, kingdoms, caliphates, sultanates and republics, in order.'),
      classDoor(store, 'event', 'Battles, treaties, foundations, revolutions and elections.'),
      ['/time/rulers/', 'The rulers in order', 'Who ruled, chapter by chapter, as the records say it, with the gaps.'],
      ['/time/centuries/', 'Centuries and years', 'Every century and every year that a dated record names.'],
      ['/day/', 'The days of the year', 'What happened on each day of the calendar.'],
      ['/time/today/', 'Today in Egypt\'s history', 'The page of today\'s date.'],
      ['/surprise/', 'Surprise me', 'One well-illustrated page, chosen by chance.']])}</section>
<section aria-labelledby="h-states">${countHead(2, 'States and dynasties in order of time', states.length, 'h-states')}${cards(store, states.slice(0, 100), { desc: false })}</section>`);

  // Places.
  const govs = (store.byClass.get('place') ?? []).filter((p) => p.kind === 'governorate').sort(byName);
  const start = startWith(store);
  hall('/places/', 'places', 'Places', `The River: ${store.reaches.length} reaches from the First Cataract to the sea, and the lands beside the valley.`,
    h`<section aria-labelledby="h-river"><h2 id="h-river" class="vh">The reaches of the River</h2>${riverList(store, { pics: true })}</section><section aria-labelledby="h-more"><h2 id="h-more">More ways through the land</h2>${doors([
      ['/places/to-see/', t('visit.index.title'), t('visit.index.lede')],
      [ORIGINS_INDEX, t('from.index.title'), t('from.index.desc')],
      ['/places/atlas/', 'The atlas', 'A map of Egypt with the places and the monuments of the museum. Come closer to see the villages.'],
      classDoor(store, 'place', 'Governorates, districts, cities, towns, villages, ancient places and natural features, by name.'),
      ['/places/arabic/', 'Places by Arabic name', 'Every place that has a name in Arabic, in the order of the Arabic alphabet.'],
      classDoor(store, 'monument', 'Pyramids, temples, tombs, mosques, churches, monasteries, forts, dams and archaeological sites.')])}</section>
${govs.length ? h`<section aria-labelledby="h-govs">${countHead(2, 'The governorates, by reach', govs.length, 'h-govs')}<p>Egypt has ${num(govs.length)} governorates. Each governorate is divided into districts: a <i lang="ar-Latn">markaz</i> is a town with the villages around it, and a <i lang="ar-Latn">qism</i> is a district of a city.</p>${governorateList(store)}</section>` : ''}
${start.length ? h`<section aria-labelledby="h-mon"><h2 id="h-mon">${t('start.title')}</h2><p>${t('start.note')}</p>${start.map(({ age, list }) =>
      h`<h3>${t(`start.${age}`)}</h3>${age === 'undated' ? h`<p>${t('start.undated.note')}</p>` : ''}${cards(store, list, { pic: true })}`)}</section>` : ''}`,
    { top: h`<p class="visit-link"><a href="/places/to-see/">${t('visit.index.title')}</a></p>` });

  // Collection.
  const objects = store.byClass.get('object') ?? [];
  const held = holdings(store);
  const kinds = new Map<string, number>();
  for (const o of objects) kinds.set(o.kind, (kinds.get(o.kind) ?? 0) + 1);
  const early = gallery(store).byId.size;
  const topObj = firstObjects(store);
  hall('/collection/', 'collection', 'Collection', 'Objects of Egypt\'s history that are kept in museums around the world. Each one names where it was found and where it is now, where the sources say so.',
    h`<section aria-labelledby="h-more"><h2 id="h-more">Ways into the collection</h2>${doors([
      [ORIGINS_INDEX, t('from.index.title'), t('from.index.desc')],
      classDoor(store, 'object', 'Every object, by name.'), classDoor(store, 'holder', `The keepers of the objects, and more museums and libraries of Egypt. ${num(held.holders)} of them keep an object of the collection.`),
      ...(shapes(store).length || pieces(store).length ? [[AV_URL, t('av.title'), t('av.door')] as [string, string, string]] : []),
      ...(early ? [[PICTURES, `${t('pic.title')} (${num(early)})`, t('pic.door')] as [string, string, string]] : [])])}</section>
${held.keepers.length ? h`<section aria-labelledby="h-hold"><h2 id="h-hold">Where the objects are now</h2><p>${keepersLine(store)}</p><ul class="tally">${held.keepers.slice(0, 40).map((o) => h`<li><a href="${o.x.url}">${o.x.label}</a> <span class="count">${num(o.n)}</span></li>`)}</ul></section>` : ''}
<section aria-labelledby="h-kinds"><h2 id="h-kinds">By kind of object</h2><ul class="tally">${[...kinds].sort((a, b) => b[1] - a[1]).map(([k, c]) => h`<li><a href="/collection/all/kind/${k}/">${cap(store.schema.kinds.object[k]?.[1] ?? k)}</a> <span class="count">${num(c)}</span></li>`)}</ul></section>
<section aria-labelledby="h-chap"><h2 id="h-chap">By chapter</h2><ol class="tally">${store.chapters.map((c) => { const k = (store.inChapter.get(c.id) ?? []).filter((r) => r.cls === 'object').length; return k ? h`<li><a href="/${c.id}/${k > 12 ? 'object/' : ''}">${c.label}</a> <span class="count">${num(k)}</span></li>` : ''; })}</ol></section>
<section aria-labelledby="h-top"><h2 id="h-top">${t('start.objects')}</h2><p>${t('start.objects.note')}</p>${topObj.map(({ age, list }) => h`<h3>${t(`start.${age}`)}</h3>${cards(store, list, { pic: true })}`)}</section>`);

  // People.
  const people = store.byClass.get('person') ?? [];
  const occ = new Map<string, R[]>();
  for (const p of people) for (const f of p.facts ?? []) if (f.k === 'occupation' && typeof f.v === 'string') { const l = occ.get(f.v); if (l) l.push(p); else occ.set(f.v, [p]); }
  const occList = [...occ].filter(([, l]) => l.length >= 8).sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
  const occSlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const seenSlug = new Set<string>();
  const occPages = occList.filter(([name]) => { const s = occSlug(name); if (!s || seenSlug.has(s)) return false; seenSlug.add(s); return true; });
  for (const [name, list] of occPages) {
    pages += listPages(store, out, { base: `/people/occupation/${occSlug(name)}/`, title: `People: ${name}`, items: list.slice().sort(byImportance),
      crumbs: [['/people/', 'People']], hall: 'people', intro: `People whose record gives the occupation "${name}".` });
  }
  const topPeople = peopleToStartWith(store);
  hall('/people/', 'people', 'People', 'Kings and queens, officials and scribes, saints and scholars, sultans and reformers, writers, singers, film-makers, scientists and athletes.',
    h`${topPeople.length ? h`<section aria-labelledby="h-top"><h2 id="h-top">Across five thousand years</h2><p>${t('people.wall.note', num(topPeople.length))}</p>${faces(store, topPeople)}</section>` : ''}
<section aria-labelledby="h-more"><h2 id="h-more">Ways to find a person</h2>${doors([
      classDoor(store, 'person', 'Everyone, by name.'), classDoor(store, 'group', 'Parties, universities, clubs, communities and institutions.')])}</section>
<section aria-labelledby="h-chap"><h2 id="h-chap">By chapter</h2><ol class="tally">${store.chapters.map((c) => { const k = (store.inChapter.get(c.id) ?? []).filter((r) => r.cls === 'person').length; return k ? h`<li><a href="/${c.id}/${k > 12 ? 'person/' : ''}">${c.label}</a> <span class="count">${num(k)}</span></li>` : ''; })}</ol></section>
<section aria-labelledby="h-occ"><h2 id="h-occ">By occupation</h2><ul class="tally">${occPages.slice(0, 120).map(([name, l]) => h`<li><a href="/people/occupation/${occSlug(name)}/">${cap(name)}</a> <span class="count">${num(l.length)}</span></li>`)}</ul></section>`);

  // Writing.
  const langs = (store.byClass.get('topic') ?? []).filter((r) => r.kind === 'language' || r.kind === 'script' || r.kind === 'hieroglyph').sort(byImportance);
  const first = firstWritings(store);
  hall('/writing/', 'writing', 'Writing', 'Egypt wrote in hieroglyphs, hieratic, Demotic, Greek, Coptic and Arabic. This hall holds the scripts, the works, and the library of sources that the museum cites.',
    h`<section aria-labelledby="h-more"><h2 id="h-more">In this hall</h2>${doors([
      classDoor(store, 'work', 'Texts, books, films, songs and journals.'),
      classDoor(store, 'source', 'Every book, dataset and collection that the museum cites.'),
      ...(n('sign') ? [classDoor(store, 'sign', 'The hieroglyphic signs, each as text, with its code and its meaning.'),
        ['/writing/royal-names/', t('name.index.title'), t('name.index.door')] as [string, string, string]] : [])])}</section>
<section aria-labelledby="h-first"><h2 id="h-first">${t('writing.first')}</h2><p>${raw(t('writing.first.note', String(link(store.byId.get('story/poems-stories-and-books')!))))}</p>${cards(store, first.list, { pic: true, lines: first.lines })}</section>
${langs.length ? h`<section aria-labelledby="h-lang">${countHead(2, 'Languages and scripts', langs.length, 'h-lang')}${cards(store, langs.slice(0, 60))}</section>` : ''}`);

  // Life.
  const topics = (store.byClass.get('topic') ?? []);
  const tk = new Map<string, number>();
  for (const x of topics) tk.set(x.kind, (tk.get(x.kind) ?? 0) + 1);
  const deities = (store.byClass.get('deity') ?? []).slice().sort(byImportance);
  const storyList = (store.byClass.get('story') ?? []).slice().sort(byImportance);
  const longViews = storyList.filter((s) => s.kind === LONG_VIEW);
  hall('/life/', 'life', 'Life', 'Religions, the Nile and the land, daily life, work, science, law, literature, art, music, cinema, food and living culture.',
    h`${longViews.length ? h`<section class="long-views" aria-labelledby="h-views">${countHead(2, t('life.views'), longViews.length, 'h-views')}<p>${t('life.views.lede')}</p>${cards(store, longViews, { pic: true })}</section>` : ''}
<section aria-labelledby="h-more"><h2 id="h-more">In this hall</h2>${doors([
      classDoor(store, 'topic', 'Ideas, offices, crafts, customs and terms.'), classDoor(store, 'deity', 'The gods and goddesses of ancient Egyptian religion.')])}</section>
<section aria-labelledby="h-kinds"><h2 id="h-kinds">Subjects by kind</h2><ul class="tally">${[...tk].sort((a, b) => b[1] - a[1]).map(([k, c]) => h`<li><a href="/life/subjects/kind/${k}/">${cap(store.schema.kinds.topic[k]?.[1] ?? k)}</a> <span class="count">${num(c)}</span></li>`)}</ul></section>
${deities.length ? h`<section aria-labelledby="h-dei">${countHead(2, 'Deities of ancient Egypt', deities.length, 'h-dei')}${cards(store, deities.slice(0, 48), { desc: false })}</section>` : ''}`);

  // Stories.
  const stories = [...storyList.filter((s) => s.kind !== LONG_VIEW), ...longViews];
  const groups = ['walk', 'tour', 'exhibit', LONG_VIEW].map((k) => ({ k, list: storyList.filter((s) => s.kind === k) })).filter((g) => g.list.length);
  const others = storyList.filter((s) => !groups.some((g) => g.k === s.kind));
  if (others.length) throw new Error(`the Stories hall has no group for the kind "${others[0].kind}" of ${others[0].id}`);
  hall('/stories/', 'stories', 'Stories', 'Feature exhibits on single subjects, and tours along the river. Each story can be shown on a classroom screen, one slide at a time.',
    h`${groups.map(({ k, list }) => h`<section aria-labelledby="h-${k}">${countHead(2, k === LONG_VIEW ? t('stories.more.life') : cap(store.schema.kinds.story[k][1]), list.length, `h-${k}`)}${cards(store, list, { pic: k !== LONG_VIEW })}</section>`)}
<section class="teach" aria-labelledby="h-teach"><h2 id="h-teach">${t('story.teach')}</h2><p>${t('story.teach.lede')}</p><ul class="cards">${stories.map((s) => {
      return h`<li class="card"><a href="${s.url}show/">${s.label}</a><span class="meta">${kindLabel(store, s)} · ${t('story.teach.meta', num(slideCount(store, store.stories.get(s.slug)!)))}</span></li>`;
    })}</ul></section>`);

  // Where to begin: the guides of the search page, all on one page that needs no script.
  const guideList = guides(store);
  out.page('/search/subjects/', page(store, { url: '/search/subjects/', title: t('guide.title'), hall: 'search', desc: t('guide.lede'), layout: 'p-list' },
    h`<div class="list-page">${crumbs([['/search/', t('search.title')]])}<header class="list-head"><h1>${t('guide.title')}</h1><p class="lede">${t('guide.lede')}</p></header>
<div class="guides">${guideList.map((g) => h`<section aria-labelledby="g-${g.slug}"><h2 id="g-${g.slug}">${g.title}</h2><ul class="plain">${g.links.map((l) => h`<li><a href="${l.url}">${l.label}</a>${l.hint ? h` <span class="meta">${l.hint}</span>` : ''}</li>`)}</ul></section>`)}</div></div>`));
  pages++;
  // Search. The script fills the results; without it the page points to the A–Z indexes.
  hall('/search/', 'search', 'Search', 'Type a name in English or in Arabic (a town, a person, a monument, an object, a museum number), or a subject such as cotton or medicine.',
    h`<form class="find find-big" action="/search/" role="search" aria-label="Search the museum"><label for="q2">Search the museum</label><div><input id="q2" name="q" type="search" autocomplete="off" spellcheck="false"><button type="submit">Search</button></div></form>
<div id="results" class="results" aria-live="polite" data-strings="${JSON.stringify(searchStrings())}" data-classes="${JSON.stringify(searchClasses(store))}"></div>
<section aria-labelledby="h-begin"><h2 id="h-begin">${t('guide.title')}</h2>${doors([['/search/subjects/', t('guide.title'), t('guide.door', num(guideList.length))]])}</section>
<section class="nojs-search" aria-labelledby="h-az"><h2 id="h-az">Find by name, from A to Z</h2><p>These lists hold every record of the museum and need no script.</p>${doors([
      classDoor(store, 'place', 'Towns, villages and other places.'), classDoor(store, 'person', 'People.'), classDoor(store, 'monument', 'Monuments and sites.'),
      classDoor(store, 'object', 'Objects.'), classDoor(store, 'event', 'Events.'), classDoor(store, 'work', 'Works.'), classDoor(store, 'state', 'States and dynasties.'),
      classDoor(store, 'topic', 'Subjects.'), classDoor(store, 'source', 'Sources.')])}</section>`, { scripts: ['/assets/search.js'] });
  return pages;
}
