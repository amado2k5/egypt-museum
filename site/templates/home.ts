// The home page: Egypt at night with the reaches as doors, "Find your town", today in history, records from every
// age, the two ways (the River and the Ribbon), the ways in and the halls. Design: docs/engineering/03, section 8.
import { h, num, raw, type Raw } from '../lib/html.ts';
import { renderHiero } from '../lib/hiero/render.ts';
import { holdingsLine } from '../lib/holdings.ts';
import { NIGHT_FILE, nightFigure } from '../lib/night.ts';
import type { Out } from '../lib/out.ts';
import { byImportance, type R, type Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { doors, ribbonList, riverList } from './halls.ts';
import { cards, hasThumb } from './parts.ts';
import { page } from './shell.ts';

const rank = (r: R): number => r.imp ?? 3;
const CLASSES = ['object', 'monument', 'person', 'object', 'monument', 'work', 'object', 'person'];

/**
 * Records from every age: the chapters are cut into `n` spans of the same length, and each span gives its best-known
 * record with a picture. The kinds take turns, and no museum gives more than two, so that no age and no museum
 * fills the row.
 */
export function acrossAges(store: Store, n = 12): R[] {
  const picked: R[] = [];
  const keepers = new Map<string, number>();
  const keeper = (r: R) => r.rel?.find((e) => e[0] === 'held_by')?.[1] ?? '';
  for (let i = 0; i < n; i++) {
    const from = Math.round((i * store.chapters.length) / n), to = Math.round(((i + 1) * store.chapters.length) / n);
    const pool = store.chapters.slice(from, to).flatMap((c) => store.inChapter.get(c.id) ?? [])
      .filter((r) => rank(r) <= 2 && hasThumb(store, r) && !picked.includes(r) && (keepers.get(keeper(r)) ?? 0) < (keeper(r) ? 2 : Infinity));
    const want = CLASSES[i % CLASSES.length];
    const best = pool.sort((a, b) => rank(a) - rank(b) || Number(b.cls === want) - Number(a.cls === want) || byImportance(a, b)).find((r) => CLASSES.includes(r.cls));
    if (!best) continue;
    picked.push(best);
    if (keeper(best)) keepers.set(keeper(best), (keepers.get(keeper(best)) ?? 0) + 1);
  }
  return picked;
}

export function homePage(store: Store, out: Out): number {
  // The chapters that begin when Ptolemaic rule ends or later: the part of the story that other sites leave out.
  const ptolemaic = store.chapters.find((c) => c.id === 'period/ptolemaic');
  if (!ptolemaic || ptolemaic.end === null) throw new Error('The home page needs the chapter period/ptolemaic with an end year.');
  const afterCleo = store.chapters.filter((c) => c.start >= ptolemaic.end!).length;
  const n = (cls: string) => store.byClass.get(cls)?.length ?? 0;
  const country = String(store.site.country?.name ?? '');
  // The walk along the whole river has its own door.
  const walk = [...store.stories.values()].find((s) => s.kind === 'walk');
  // The name of the country in its oldest script, from the page of a book (docs/engineering/05-hieroglyphs.md).
  const mark = store.site.mark as { text: string; reading: string; name: string; english: string; note: string; loc: string; url: string } | undefined;
  const night = nightFigure(store);
  out.write(NIGHT_FILE, night.svg);
  const young = ((store.site.children ?? []) as string[]).map((slug) => store.byId.get(`story/${slug}`)).filter((r): r is R => Boolean(r));
  const picks = acrossAges(store);
  const section = (id: string, title: string, body: Raw, cls = ''): Raw => h`<section${cls ? raw(` class="${cls}"`) : ''} aria-labelledby="h-${id}"><h2 id="h-${id}">${title}</h2>${body}</section>`;

  const body = h`<div class="home">
<header class="home-head"><div class="home-lead">
<h1><span class="h-egypt">Egypt</span> <span class="h-sub">the whole story</span></h1>
${mark ? h`<p class="home-kemet">${raw(renderHiero(mark.text, { label: `${mark.reading}: ${mark.name}`, sizeClass: 'hiero-xl' }))}
<span class="kemet-note"><i lang="egy-Latn">${mark.reading}</i>, ${mark.name}, “${mark.english}”: ${mark.note}. <a class="ext" href="${mark.url}" rel="external">${mark.loc}</a></span></p>` : ''}
<p class="lede">${store.site.tagline}</p>
<form class="find find-big" action="/search/" role="search"><label for="q2">Find your town, a person, a monument or an object</label><div><input id="q2" name="q" type="search" placeholder="Try: Aswan, أسوان, Hatshepsut, Ibn Tulun" autocomplete="off" spellcheck="false"><button type="submit">Search</button></div></form></div>
${night.html}</header>
${section('today', t('cal.today.title', country), h`<div data-today><p>${t('home.today.lede')}</p><p class="more"><a href="/day/">${t('cal.days.title')}</a></p></div>`, 'home-today')}
${picks.length ? section('feat', t('home.ages'), h`<p>${t('home.ages.lede')}</p>${cards(store, picks, { pic: true })}`) : ''}
${young.length ? section('young', t('home.young'), h`<p>${t('home.young.lede')}</p>${cards(store, young, { pic: true })}`) : ''}
<section class="home-axes" aria-labelledby="h-two"><h2 id="h-two">Two ways through everything</h2>
<p>Everything in Egypt's history has two addresses: a place on the river and a moment in time. Choose a reach of the River, or a chapter of the Ribbon. On every page of the museum the same two lines show where you are. Many pages also take you on: earlier, later, upstream, downstream.</p>
<div class="axes-2"><section aria-labelledby="h-river"><h3 id="h-river">The River <span class="sub">where</span></h3>${riverList(store)}</section>
<section aria-labelledby="h-ribbon"><h3 id="h-ribbon">The Ribbon <span class="sub">when</span></h3>${ribbonList(store)}</section></div></section>
${section('ways', 'Ways in', doors([
    ['/places/all/', 'Find your town or village', 'Every governorate, district, town and village, by its English and its Arabic name.'],
    ...(walk ? [[`/story/${walk.slug}/`, walk.title, walk.line] as [string, string, string]] : []),
    ['/stories/#h-teach', t('story.teach'), 'Stories as slide shows for a classroom screen, each with its sources.'],
    ['/places/to-see/', 'Plan a journey', 'What to see in each governorate, by period: lists to print.'],
    ['/time/', 'Follow the chapters', `${store.chapters.length} chapters, from the first people in the valley to today. ${afterCleo} of them come after Cleopatra.`],
    ['/collection/', 'See what left, and where it is now', 'Objects from Egypt in museums around the world, with the place where each was found and the museum that keeps it, where the sources name them.'],
    ['/time/rulers/', 'The rulers in order', 'Who ruled, chapter by chapter, as the records say it, with the gaps.'],
    ['/surprise/', 'Surprise me', 'One well-illustrated page, chosen by chance.'],
    ['/about/data/', 'Take the data', 'Every record is open data. Download it, or ask the graph service.']]), 'home-ways')}
${section('halls', 'The halls', doors([
    ['/time/', 'Time', `${store.chapters.length} chapters, ${num(n('state'))} states and dynasties, ${num(n('event'))} events.`],
    ['/places/', 'Places', `${store.reaches.length} reaches of the River, ${num(n('place'))} places, ${num(n('monument'))} monuments and sites.`],
    ['/collection/', 'Collection', `${holdingsLine(store)}.`],
    ['/people/', 'People', `${num(n('person'))} people and ${num(n('group'))} groups and institutions.`],
    ['/writing/', 'Writing', `${num(n('work'))} works, ${num(n('source'))} sources, and the scripts of Egypt.`],
    ['/life/', 'Life', `${num(n('topic'))} subjects and ${num(n('deity'))} deities.`],
    ['/stories/', 'Stories', 'Feature exhibits and tours.']]), 'home-halls')}</div>`;
  out.page('/', page(store, { url: '/', title: store.site.title, desc: store.site.tagline, layout: 'p-home', scripts: ['/assets/home.js'] }, body));
  return 1;
}
