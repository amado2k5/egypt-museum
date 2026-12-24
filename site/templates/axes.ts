// The two axes: the pages of the thirty chapters (the Ribbon), of the eleven reaches (the River) and of their
// crossings. The calendar pages (centuries, years, days) are in calendar.ts.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { h, num, raw, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import { partsOf } from '../lib/texts.ts';
import { frontRow } from '../lib/front.ts';
import { accountSection, Notes } from '../lib/prose.ts';
import { byImportance, byName, byTime, STORY_CLASSES, type R, type Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { openings } from '../lib/openings.ts';
import { cards, countHead, crumbs, link, openingFigure, hasThumb } from './parts.ts';
import { librarySection } from './library.ts';
import { listPages } from './lists.ts';
import { chapterYears, page } from './shell.ts';
import { governorateCards } from './visit.ts';

const slugOf = (id: string) => id.slice(id.indexOf('/') + 1);
/** A capital at the start of a line. "c." before a year stays small. */
const cap = (s: string) => (s.startsWith('c. ') ? s : s.charAt(0).toUpperCase() + s.slice(1));
const SHOW = 12;
/** The styles of the opening of a chapter and of the page of the rulers: site/styles/time.css. */
export const TIME_CSS = raw('<link rel="stylesheet" href="/assets/time.css">');
// The order of the classes on a chapter, a reach or a crossing page.
const ORDER = ['state', 'person', 'event', 'place', 'monument', 'object', 'work', 'topic', 'deity', 'group'];

function byClassOf(list: R[]): Map<string, R[]> {
  const m = new Map<string, R[]>();
  for (const r of list) { const l = m.get(r.cls); if (l) l.push(r); else m.set(r.cls, [r]); }
  return m;
}

/** The sections of a chapter, reach or crossing: the first records of each class and a link to the whole list. */
function classSections(store: Store, out: Out, base: string, heading: string, list: R[],
  ctx: { crumbs: [string, string][]; chapter?: string; reach?: string; hall: string }): { html: Raw; pages: number; here: [string, string, number][] } {
  const groups = byClassOf(list);
  let pages = 0;
  const parts: Raw[] = [];
  const here: [string, string, number][] = [];
  for (const cls of ORDER) {
    const items = groups.get(cls);
    if (!items?.length) continue;
    const c = store.schema.classes[cls];
    const sorted = cls === 'event' || cls === 'state' ? items.slice().sort(byTime) : items;
    here.push([`h-${cls}`, cap(c.plural), items.length]);
    parts.push(h`<section class="group" aria-labelledby="h-${cls}">${countHead(2, cap(c.plural), items.length, `h-${cls}`)}${
      cards(store, cls === 'object' ? frontRow(items, SHOW, (r) => hasThumb(store, r)) : (cls === 'event' ? items : sorted).slice(0, SHOW), { pic: cls === 'object' || cls === 'monument' })}${
      items.length > SHOW ? h`<p class="more"><a href="${base}${cls}/">See all ${num(items.length)} ${c.plural}</a></p>` : ''}</section>`);
    if (items.length > SHOW) {
      pages += listPages(store, out, {
        base: `${base}${cls}/`, title: `${cap(c.plural)}: ${heading}`, items: sorted, crumbs: ctx.crumbs,
        chapter: ctx.chapter, reach: ctx.reach, hall: ctx.hall, pic: cls === 'object',
      });
    }
  }
  return { html: h`${parts}`, pages, here };
}

function contentFile(cls: string, slug: string, ending = '.md'): string | undefined {
  const f = join(ROOT, 'content', 'en', cls, `${slug}${ending}`);
  return existsSync(f) ? readFileSync(f, 'utf8') : undefined;
}

function sourcesList(store: Store, notes: Notes): Raw | '' {
  if (!notes.list.length) return '';
  return h`<section class="sources" aria-labelledby="h-sources"><h2 id="h-sources">${t('rec.sources')}</h2><ol class="src-list">${
    notes.list.map((s, i) => {
      const rec = store.byId.get(s.id);
      return h`<li id="src-${i + 1}">${rec ? link(rec) : s.id.replace(/^source\//, '')}${s.loc ? h`, <span class="loc">${s.loc}</span>` : ''}${s.note ? h`. ${s.note}` : ''}${
        s.url ? h`. <a href="${s.url}" rel="external">See it at the source</a>` : ''}</li>`;
    })}</ol></section>`;
}

/**
 * One line of a tally of crossings. Where the museum has no record with a date and a place there, the name is no link: the
 * page behind it is empty, and it said of a reach in the Old Kingdom that nothing is known while the account told of a king there.
 */
export function crossingLine(url: string, label: string, n: number): Raw {
  return n ? h`<li><a href="${url}">${label}</a> <span class="count">${num(n)}</span></li>` : h`<li><span class="none">${label}</span> <span class="count">0</span></li>`;
}

export function axisPages(store: Store, out: Out): number {
  let pages = 0;
  const chapters = store.chapters;
  const reaches = store.reaches;

  // The thirty chapters.
  chapters.forEach((c, i) => {
    const rec = store.byId.get(c.id)!;
    const list = store.inChapter.get(c.id) ?? [];
    const slug = slugOf(c.id);
    const notes = new Notes();
    const text = contentFile('period', slug);
    const cites = contentFile('period', slug, '.cites.json') ?? null;
    // The story stands first on the page, so its sources have the first numbers.
    const story = text ? accountSection(text, `content/en/period/${slug}.md`, notes, cites, (html) => store.texts.push({ url: `/${c.id}/`, title: c.label, kind: `Chapter ${c.n}`, parts: partsOf(html, 'h-account') })) : '';
    const facts: Raw[] = [];
    facts.push(h`<div><dt>Years</dt><dd>${cap(chapterYears(c))}${rec.src[0] ? notes.mark(rec.src[0]) : ''}</dd></div>`);
    const note = rec.facts?.find((f) => f.k === 'note');
    if (note) facts.push(h`<div><dt>Note</dt><dd>${String(note.v)}${notes.mark(rec.src[note.s ?? 0])}</dd></div>`);
    const dyn = (c.dynasties ?? []).map((n) => (store.byClass.get('state') ?? []).find((s) => s.x?.dynasty === n)).filter((x): x is R => Boolean(x));
    if (dyn.length) facts.push(h`<div><dt>Dynasties</dt><dd>${dyn.map((d, k) => h`${k ? ', ' : ''}${link(d)}`)} <span class="derived">${t('chapter.dynasties.years')}</span></dd></div>`);
    const river = reaches.map((r) => {
      const n = store.inCrossing.get(`${r.id}|${c.id}`)?.length ?? 0;
      return crossingLine(`/at/${slugOf(r.id)}/${slug}/`, r.label, n);
    });
    const secs = classSections(store, out, `/${c.id}/`, c.label, list,
      { crumbs: [['/time/', 'Time'], [`/${c.id}/`, c.label]], chapter: c.id, hall: 'time' });
    pages += secs.pages;
    for (const s of rec.src) notes.add(s);
    const prev = chapters[i - 1];
    const next = chapters[i + 1];
    const pic = openingFigure(store, openings().chapters[slug]);
    const jump: [string, string, number?][] = [...(story ? [['h-account', t('chapter.story')] as [string, string]] : []), ['h-along', t('chapter.along.short')], ...secs.here];
    const body = h`<article class="rec rec-period">${crumbs([['/time/', 'Time']])}
<header class="open${pic ? (pic.tall ? ' open-tall' : ' open-wide') : ''}"><div class="open-words"><p class="kicker">${t('chapter.of', c.n, chapters.length)}</p><h1>${c.label}</h1>
<p class="when">${cap(chapterYears(c))}</p><p class="lede">${c.long}</p></div>${pic ? h`<div class="open-pic">${pic.html}</div>` : ''}
<nav class="open-jump" aria-label="${t('chapter.jump')}"><ul>${jump.map(([id, label, n]) => h`<li><a href="#${id}">${label}</a>${n === undefined ? '' : h` <span class="count">${num(n)}</span>`}</li>`)}</ul></nav></header>
<div class="rec-cols">${story ? h`<div class="rec-story">${story}</div>` : ''}
<div class="rec-side"><section class="glance" aria-labelledby="h-glance"><h2 id="h-glance">${t('chapter.glance')}</h2><dl class="facts">${facts}</dl></section>
<section class="along" aria-labelledby="h-along"><h2 id="h-along">${t('chapter.along')}</h2><p class="tally-note">${t('along.note')}</p><ul class="tally">${river}</ul></section></div></div>
${secs.html}
${librarySection(store, c.id)}
<nav class="compass" aria-label="Four directions"><ul>${prev ? h`<li class="go-e"><a rel="prev" data-go="e" href="/${prev.id}/"><span class="dir">Earlier</span> <span class="to">${prev.label}</span></a></li>` : ''}${
      next ? h`<li class="go-l"><a rel="next" data-go="l" href="/${next.id}/"><span class="dir">Later</span> <span class="to">${next.label}</span></a></li>` : ''}</ul></nav>
${sourcesList(store, notes)}</article>`;
    out.page(`/${c.id}/`, page(store, { url: `/${c.id}/`, title: c.label, desc: `${c.long}. ${cap(chapterYears(c))}.`, chapter: c.id, hall: 'time', layout: 'p-record', head: TIME_CSS }, body));
    pages++;
  });

  // The eleven reaches.
  const governorates = (store.byClass.get('place') ?? []).filter((p) => p.kind === 'governorate');
  reaches.forEach((r, i) => {
    const list = store.inReach.get(r.id) ?? [];
    const slug = slugOf(r.id);
    const govs = governorates.filter((g) => r.governorates.includes(String(g.x?.gov ?? ''))).sort(byName);
    const through = chapters.map((c) => {
      const n = store.inCrossing.get(`${r.id}|${c.id}`)?.length ?? 0;
      return crossingLine(`/at/${slug}/${slugOf(c.id)}/`, c.label, n);
    });
    const secs = classSections(store, out, `/${r.id}/`, r.label, list,
      { crumbs: [['/places/', 'Places'], [`/${r.id}/`, r.label]], reach: r.id, hall: 'places' });
    pages += secs.pages;
    const up = !r.beside ? reaches[i - 1] : undefined;
    const down = !r.beside && reaches[i + 1] && !reaches[i + 1].beside ? reaches[i + 1] : undefined;
    const notes = new Notes();
    const text = contentFile('reach', slug);
    const cites = contentFile('reach', slug, '.cites.json') ?? null;
    const story = text ? accountSection(text, `content/en/reach/${slug}.md`, notes, cites, (html) => store.texts.push({ url: `/${r.id}/`, title: r.label, kind: 'Part of the River', parts: partsOf(html, 'h-account') })) : '';
    const pic = openingFigure(store, openings().reaches[slug]);
    const jump: [string, string, number?][] = [...(story ? [['h-account', t('rec.account')] as [string, string]] : []), ...(govs.length ? [['h-govs', t('reach.govs.short'), govs.length] as [string, string, number]] : []),
      ['h-along', t('reach.along.short')], ...secs.here];
    const along = h`<section class="along" aria-labelledby="h-along"><h2 id="h-along">${t('reach.along')}</h2><p class="tally-note">${t('along.note')}</p><ol class="tally">${through}</ol></section>`;
    // The thirty chapters stand beside the account, and the account is short: the governorates fill the column below it.
    const units = govs.length ? h`<section class="group">${countHead(2, t('visit.govs'), govs.length, 'h-govs')}${governorateCards(store, govs)}</section>` : '';
    const body = h`<article class="rec rec-reach">${crumbs([['/places/', 'Places']])}
<header class="open${pic ? (pic.tall ? ' open-tall' : ' open-wide') : ''}"><div class="open-words"><p class="kicker">Reach ${r.order} of ${reaches.length} of the River</p><h1>${r.label}</h1><p class="lede">${r.note}</p></div>${pic ? h`<div class="open-pic">${pic.html}</div>` : ''}
<nav class="open-jump" aria-label="${t('chapter.jump')}"><ul>${jump.map(([id, label, n]) => h`<li><a href="#${id}">${label}</a>${n === undefined ? '' : h` <span class="count">${num(n)}</span>`}</li>`)}</ul></nav></header>
${story ? h`<div class="rec-cols"><div class="rec-story">${story}</div><div class="rec-side">${along}</div><div class="rec-main">${units}</div></div>` : h`${units}${along}`}
${secs.html}
<nav class="compass" aria-label="Four directions"><ul>${up ? h`<li class="go-u"><a data-go="u" href="/${up.id}/"><span class="dir">Upstream</span> <span class="to">${up.label}</span></a></li>` : ''}${
      down ? h`<li class="go-d"><a data-go="d" href="/${down.id}/"><span class="dir">Downstream</span> <span class="to">${down.label}</span></a></li>` : ''}</ul></nav>
${sourcesList(store, notes)}</article>`;
    out.page(`/${r.id}/`, page(store, { url: `/${r.id}/`, title: r.label, desc: r.note, reach: r.id, hall: 'places', layout: 'p-record', head: TIME_CSS }, body));
    pages++;
  });

  // The crossings: one reach in one chapter.
  reaches.forEach((r, ri) => {
    chapters.forEach((c, ci) => {
      const url = `/at/${slugOf(r.id)}/${slugOf(c.id)}/`;
      const list = store.inCrossing.get(`${r.id}|${c.id}`) ?? [];
      const title = `${r.short} in ${c.label.replace(/^The /, 'the ')}`;
      const secs = classSections(store, out, url, title, list, { crumbs: [[`/${r.id}/`, r.label], [`/${c.id}/`, c.label], [url, title]], chapter: c.id, reach: r.id, hall: 'places' });
      pages += secs.pages;
      const go = (key: string, word: string, to: string | undefined, label?: string) => to ? h`<li class="go-${key}"><a data-go="${key}" href="${to}"><span class="dir">${word}</span> <span class="to">${label}</span></a></li>` : '';
      const prevC = chapters[ci - 1];
      const nextC = chapters[ci + 1];
      const upR = !r.beside ? reaches[ri - 1] : undefined;
      const downR = !r.beside && reaches[ri + 1] && !reaches[ri + 1].beside ? reaches[ri + 1] : undefined;
      const body = h`<article class="rec rec-crossing">${crumbs([[`/${r.id}/`, r.label], [`/${c.id}/`, c.label]])}
<header class="rec-head"><p class="kicker">One place on the River, one chapter of time</p><h1>${title}</h1>
<p class="when">${cap(chapterYears(c))}</p>
<p class="lede">${list.length ? t(list.length === 1 ? 'crossing.one' : 'crossing.many', num(list.length)) : t('crossing.none')}</p>${
        list.length ? '' : h`<p>${raw(t('crossing.read', String(h`<a href="/${r.id}/${contentFile('reach', slugOf(r.id)) ? '#h-account' : ''}">${r.label}</a>`), String(h`<a href="/${c.id}/${contentFile('period', slugOf(c.id)) ? '#h-account' : ''}">${c.label}</a>`)))}</p>`}</header>
${secs.html}
<nav class="compass" aria-label="Four directions"><ul>${[
        go('e', 'Earlier', prevC && `/at/${slugOf(r.id)}/${slugOf(prevC.id)}/`, prevC?.label),
        go('l', 'Later', nextC && `/at/${slugOf(r.id)}/${slugOf(nextC.id)}/`, nextC?.label),
        go('u', 'Upstream', upR && `/at/${slugOf(upR.id)}/${slugOf(c.id)}/`, upR?.short),
        go('d', 'Downstream', downR && `/at/${slugOf(downR.id)}/${slugOf(c.id)}/`, downR?.short)]}</ul></nav></article>`;
      out.page(url, page(store, { url, title, chapter: c.id, reach: r.id, hall: 'places', layout: 'p-record',
        desc: `${r.label} in ${c.label}: ${cap(chapterYears(c))}.` }, body));
      pages++;
    });
  });

  return pages;
}
