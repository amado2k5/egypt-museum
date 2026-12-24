// The pages of a story: the reading page /story/<slug>/ and the show /story/<slug>/show/, which is the same
// story as full-screen slides for a classroom screen, a television or a kiosk. Design: docs/engineering/15-stories.md.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { date, span } from '../lib/dates.ts';
import { h, raw, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import { leavesOf, Notes, prose, type Leaves } from '../lib/prose.ts';
import type { R, Store } from '../lib/store.ts';
import { longViewFaults, LONG_VIEW, type Part, type Story } from '../lib/story.ts';
import { t } from '../lib/strings.ts';
import { plainOf } from '../lib/texts.ts';
import { routeMap } from '../lib/night.ts';
import { crumbs, figure, kindLabel, link } from './parts.ts';
import { sourceItems } from './record.ts';
import { page } from './shell.ts';

const STORY_CSS = raw('<link rel="stylesheet" href="/assets/story.css">');

/** The greatest distance along the Nile of any place of the museum: the length of the gauge of a slide. */
let riverLength: number | undefined;
function lengthOfRiver(store: Store): number {
  if (riverLength === undefined) {
    let max = 1;
    for (const r of store.byId.values()) if (typeof r.rk === 'number' && r.rk > max) max = r.rk;
    riverLength = max;
  }
  return riverLength;
}

/** The record of a part's place, and the reach that it lies on. */
function placeOf(store: Store, p: Part): { rec: R; reach?: R } | undefined {
  const rec = p.place ? store.byId.get(p.place) : undefined;
  if (!rec) return undefined;
  return { rec, reach: rec.reach ? store.byId.get(rec.reach) : undefined };
}

/** When and where a part is: its period with the years, its place with the reach of the river. */
function whereLine(store: Store, p: Part): Raw | '' {
  const at = placeOf(store, p);
  const when = p.period ? store.byId.get(p.period) : undefined;
  if (!at && !when) return '';
  return h`<p class="where">${when ? h`<span class="when"><span class="k">${t('story.when')}</span> ${link(when)} <span class="years">${span(when.start, when.end)}</span></span>` : ''}${
    when && at ? ' ' : ''}${at ? h`<span class="at"><span class="k">${t('story.where')}</span> ${link(at.rec)}${at.reach ? h` · <a href="${at.reach.url}">${at.reach.label}</a>` : ''}</span>` : ''}</p>`;
}

function seeLine(store: Store, p: Part): Raw | '' {
  const recs = p.see.map((id) => store.byId.get(id)).filter((r): r is R => Boolean(r));
  if (!recs.length) return '';
  return h`<p class="see"><span class="k">${t('story.see')}</span> ${recs.map((r, i) => h`${i ? ' · ' : ''}${link(r)}`)}</p>`;
}

/** The accounts of a matter that is told in more than one way: side by side, each with its label, and no verdict. */
function views(p: Part, notes: Notes, leaves: Leaves, level: number): Raw | '' {
  if (!p.views.length) return '';
  return h`<div class="views" role="group" aria-label="${t('story.views')}">${p.views.map((v) =>
    raw(`<section class="view"><h${level}>${h`${v.label}`.s}</h${level}>${prose(v.text, notes, level - 1, leaves).s}</section>`))}</div>
<p class="views-note">${t('story.views.note')}</p>`;
}

/** The position of a stop: its own, or the position of the place that it stands in (a mosque in its quarter). */
function whereabouts(store: Store, r: R): [number, number] | undefined {
  if (r.geo) return r.geo;
  for (const [type, id] of r.rel ?? []) if (type === 'located_in' || type === 'part_of') { const g = store.byId.get(id)?.geo; if (g) return g; }
  return undefined;
}

/**
 * The Nile as a line from the southern border (top) to the sea (bottom), with a mark at each stop that lies on
 * the river. The south is at the top, as on the River of every page (decision D41). It is drawn from the river
 * kilometres of the records; the list beside it says the same in words.
 */
function riverGauge(store: Store, stops: { n: number; rec: R }[], lit?: number): Raw | '' {
  const on = stops.filter((s) => typeof s.rec.rk === 'number');
  if (!on.length) return '';
  const len = lengthOfRiver(store);
  const H = 400;
  const y = (rk: number) => Math.round((10 + (rk / len) * (H - 20)) * 10) / 10;
  const marks = on.map((s) => `<circle class="${s.n === lit ? 'stop lit' : 'stop'}" cx="12" cy="${y(s.rec.rk!)}" r="${s.n === lit ? 6 : 3.5}"/>`).join('');
  return raw(`<svg class="gauge" viewBox="0 0 24 ${H}" width="24" height="${H}" aria-hidden="true" focusable="false"><line class="nile" x1="12" y1="6" x2="12" y2="${H - 6}"/>${marks}</svg>`);
}

/** The stops of a story that has places, in the order of the story. */
function stopsOf(store: Store, story: Story): { n: number; title: string; rec: R; reach?: R }[] {
  return story.parts.flatMap((p) => { const at = placeOf(store, p); return at ? [{ n: p.n, title: p.title, ...at }] : []; });
}

function sawSection(store: Store, story: Story, level: 2 | 3, hrefOf: (n: number) => string): Raw | '' {
  const stops = stopsOf(store, story);
  if (stops.length < 3) return '';
  const list = h`<ol class="stops">${stops.map((s) => h`<li value="${s.n}"><a href="${hrefOf(s.n)}">${s.title}</a>${s.reach ? h` <span class="meta">${s.reach.label}</span>` : ''}</li>`)}</ol>`;
  // The whole way on the night picture; the line of the river where the stops have no position.
  const map = routeMap(stops.map((s) => ({ n: s.n, geo: whereabouts(store, s.rec) })));
  const gauge = map ? '' : riverGauge(store, stops);
  return raw(`<h${level} id="h-saw">${h`${t('story.saw')}`.s}</h${level}><div class="saw">${map ? map.s : ''}${gauge ? gauge.s : ''}${list.s}</div>${gauge ? `
<p class="saw-note">${h`${t('story.saw.note')}`.s}</p>` : ''}`);
}

function writtenLine(story: Story): Raw {
  return h`<p class="written">${[t('story.written', story.front.by, date(story.front.written)), ...(story.front.revised ?? []).map((r) => t('rec.revised', r.by, date(r.on)))].join(' ')} <a href="/about/method/">${t('rec.written.how')}</a>.</p>`;
}

function citeLine(store: Store, r: R): Raw {
  return h`<p class="cite-line">“${r.label}.” <cite>${t('site.title')}</cite>. ${store.site.origin}${r.url}</p>`;
}

function leavesFor(story: Story): Leaves {
  const f = join(ROOT, story.file.replace(/\.md$/, '.cites.json'));
  return leavesOf(existsSync(f) ? readFileSync(f, 'utf8') : null);
}

/** The hall that a story belongs to: a long view stands in the Life hall, every other story in the Stories hall. */
function hallOf(story: Story): 'life' | 'stories' {
  return story.kind === LONG_VIEW ? 'life' : 'stories';
}

/** The reading page: the whole story as one page, with a link to the show. */
function readingPage(store: Store, story: Story, r: R): string {
  const notes = new Notes();
  const leaves = leavesFor(story);
  const kind = kindLabel(store, r);
  const stops = stopsOf(store, story);
  const home = hallOf(story);
  const intro = prose(story.intro, notes, 1, leaves);
  const texts = plainOf(intro.s) ? [{ id: '', heading: '', html: intro.s }] : [];
  const partsHtml = story.parts.map((p) => {
    const text = `${p.text ? prose(p.text, notes, 1, leaves).s : ''}${(views(p, notes, leaves, 3) || raw('')).s}${p.after ? prose(p.after, notes, 1, leaves).s : ''}`;
    texts.push({ id: `s-${p.n}`, heading: p.title, html: text.replace(t('story.views.note'), '') });
    const body = raw(`<section class="story-part" id="s-${p.n}" aria-labelledby="h-s-${p.n}"><h2 id="h-s-${p.n}"><span class="n">${p.n}</span> ${h`${p.title}`.s}</h2>
${whereLine(store, p) ? (whereLine(store, p) as Raw).s : ''}
<div class="part-cols">${p.picture ? `<div class="part-pic">${(figure(store, p.picture) || raw('')).s}</div>` : ''}<div class="part-text">${text}${(seeLine(store, p) || raw('')).s}</div></div></section>`);
    return body;
  });
  store.texts.push({ url: r.url, title: story.title, kind: kind.charAt(0).toUpperCase() + kind.slice(1), parts: texts });
  const saw = sawSection(store, story, 2, (n) => `#s-${n}`);
  const body = h`<article class="story" data-kind="${story.kind}">${crumbs([[`/${home}/`, t(`nav.${home}`)]])}
<header class="story-head"><p class="eyebrow">${kind.charAt(0).toUpperCase() + kind.slice(1)} · ${stops.length >= 3 ? t('story.count.stops', String(story.parts.length)) : t('story.count.parts', String(story.parts.length))}</p>
<h1>${story.title}</h1><p class="lede">${story.line}</p>
<p class="to-show"><a class="btn" href="${r.url}show/">${t('story.show')}</a> <span class="hint">${t('story.show.hint')}</span></p></header>
<div class="story-intro">${intro}</div>
<nav class="story-nav" aria-label="${t('story.nav')}"><ol>${story.parts.map((p) => h`<li><a href="#s-${p.n}">${p.title}</a></li>`)}</ol></nav>
${partsHtml}
${saw ? h`<section class="story-saw" aria-labelledby="h-saw">${saw}</section>` : ''}
<section class="sources" aria-labelledby="h-sources"><h2 id="h-sources">${t('rec.sources')}</h2>
<p>${t('story.sources.intro')}</p><ol class="src-list">${sourceItems(store, notes)}</ol>
${writtenLine(story)}
<h3>${t('rec.cite')}</h3>${citeLine(store, r)}</section></article>`;
  return page(store, { url: r.url, title: story.title, desc: story.line, hall: home, layout: 'p-story', head: STORY_CSS,
    ...(lead(store, story) ? { image: lead(store, story) } : {}) }, body);
}

/** The address of the first picture of a story, for link previews. */
function lead(store: Store, story: Story): string | undefined {
  for (const p of story.parts) {
    const m = p.picture ? store.byId.get(p.picture) : undefined;
    if (m?.file && !m.flags?.includes('human-remains') && !m.flags?.includes('prophet-depiction')) {
      const w = m.file.w.find((x: number) => x >= 960) ?? m.file.w[m.file.w.length - 1];
      return `/media/${m.file.base}-${w}.${m.file.fmt}`;
    }
  }
  return undefined;
}

/**
 * The show: one slide for the title, one for each part, one for the stops of a tour, and one for the sources.
 * The slides are sections of a plain page that snap as the visitor scrolls, so the down key, the space bar and
 * a remote control work without a script. The script adds left and right, the count and the timed advance.
 */
/** The number of slides of a story's show: the title, one for each part, what you saw (when it has stops), the sources. */
export function slideCount(store: Store, story: Story): number {
  return 1 + story.parts.length + (sawSection(store, story, 2, (n) => `#s-${n}`) ? 1 : 0) + 1;
}

function showPage(store: Store, story: Story, r: R): string {
  const notes = new Notes();
  const leaves = leavesFor(story);
  const total = story.parts.length;
  const stops = stopsOf(store, story);
  const intro = prose(story.intro, notes, 1, leaves);
  const slides = story.parts.map((p) => {
    const at = placeOf(store, p);
    const gauge = at && typeof at.rec.rk === 'number' ? riverGauge(store, stops.map((s) => ({ n: s.n, rec: s.rec })), p.n) : '';
    // A stop without a picture shows where it lies: the night picture comes close to it.
    const map = !p.picture && at && !p.views.length ? routeMap(stops.map((s) => ({ n: s.n, geo: whereabouts(store, s.rec) })), p.n) : '';
    return raw(`<section class="slide${p.picture || map ? ' has-pic' : ''}${p.views.length ? ' has-views' : ''}" id="s-${p.n}" aria-labelledby="h-s-${p.n}" data-slide>
<div class="slide-text"><p class="slide-n">${h`${t('story.slide.n', String(p.n), String(total))}`.s}</p><h2 id="h-s-${p.n}">${h`${p.title}`.s}</h2>
${(whereLine(store, p) || raw('')).s}${p.text ? prose(p.text, notes, 1, leaves).s : ''}${(views(p, notes, leaves, 3) || raw('')).s}${p.after ? prose(p.after, notes, 1, leaves).s : ''}</div>
${p.picture || map ? `<div class="slide-pic">${(p.picture ? figure(store, p.picture) || raw('') : (map as Raw)).s}</div>` : ''}${gauge ? (gauge as Raw).s : ''}</section>`);
  });
  const saw = sawSection(store, story, 2, (n) => `#s-${n}`);
  const address = `${String(store.site.origin).replace(/^https?:\/\//, '')}${r.url}`;
  const body = h`<div class="show" data-show data-total="${String(total)}" data-play="${t('story.play')}" data-pause="${t('story.pause')}">
<p class="show-bar"><a class="leave" href="${r.url}">${t('story.leave')}</a> <span class="show-title">${story.title}</span> <span class="show-count" data-show-count></span></p>
<section class="slide slide-title" id="s-0" aria-labelledby="h-s-0" data-slide><div class="slide-text"><p class="eyebrow">${t('site.title')}</p>
<h1 id="h-s-0">${story.title}</h1><p class="lede">${story.line}</p>${intro}<p class="keys">${t('story.keys')}</p></div></section>
${slides}
${saw ? h`<section class="slide slide-saw" id="s-saw" aria-labelledby="h-saw" data-slide><div class="slide-text">${saw}</div></section>` : ''}
<section class="slide slide-end" id="s-end" aria-labelledby="h-sources" data-slide><div class="slide-text"><h2 id="h-sources">${t('rec.sources')}</h2>
<ol class="src-list">${sourceItems(store, notes)}</ol>
<p class="short-address"><span class="k">${t('story.address')}</span> <a href="${r.url}">${address}</a></p>
${writtenLine(story)}<p class="end-links"><a href="${r.url}">${t('story.read')}</a> · <a href="/stories/">${t('story.more')}</a> · <a href="/about/licences/">${t('foot.licences')}</a></p></div></section>
</div>`;
  return page(store, { url: `${r.url}show/`, title: `${story.title}: ${t('story.show.title')}`, desc: story.line, hall: hallOf(story), layout: 'p-show',
    head: STORY_CSS, scripts: ['/assets/show.js'] }, body);
}

/** Writes the pages of every story. Returns the number of pages. */
export function storyPages(store: Store, out: Out): number {
  let n = 0;
  for (const [slug, story] of store.stories) {
    const r = store.byId.get(`story/${slug}`)!;
    if (!store.schema.kinds.story?.[story.kind]) throw new Error(`${story.file}: "${story.kind}" is not a kind of story (schema/kinds.json)`);
    const faults = longViewFaults(story, (id) => store.byId.get(id)?.start?.y, store.site.long_view.half_from as number);
    if (faults.length) throw new Error(faults.join('\n'));
    // A story shows a picture on a classroom screen: the picture must be one that the museum shows to everyone.
    for (const p of story.parts) {
      if (!p.picture) continue;
      const m = store.byId.get(p.picture);
      if (!m?.file) throw new Error(`${story.file}: the picture ${p.picture} of the part "${p.title}" has no file in the museum`);
      if (m.flags?.length) throw new Error(`${story.file}: the picture ${p.picture} of the part "${p.title}" has the flag "${m.flags.join(', ')}"; a story does not use it`);
    }
    out.page(r.url, readingPage(store, story, r));
    out.page(`${r.url}show/`, showPage(store, story, r));
    n += 2;
  }
  return n;
}
