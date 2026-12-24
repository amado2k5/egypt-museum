// The two axes: the pages of the thirty chapters (the Ribbon), of the eleven reaches (the River), of their
// crossings, and the calendar pages (centuries, years, days).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { centuryName, centuryOf, year } from '../lib/dates.ts';
import { h, num, raw, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import { accountSection, Notes } from '../lib/prose.ts';
import { byImportance, byName, byTime, STORY_CLASSES, type R, type Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { cards, countHead, crumbs, link } from './parts.ts';
import { listPages } from './lists.ts';
import { chapterYears, page } from './shell.ts';

const slugOf = (id: string) => id.slice(id.indexOf('/') + 1);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const SHOW = 12;
// The order of the classes on a chapter, a reach or a crossing page.
const ORDER = ['state', 'person', 'event', 'place', 'monument', 'object', 'work', 'topic', 'deity', 'group'];

function byClassOf(list: R[]): Map<string, R[]> {
  const m = new Map<string, R[]>();
  for (const r of list) { const l = m.get(r.cls); if (l) l.push(r); else m.set(r.cls, [r]); }
  return m;
}

/** The sections of a chapter, reach or crossing: the first records of each class and a link to the whole list. */
function classSections(store: Store, out: Out, base: string, heading: string, list: R[],
  ctx: { crumbs: [string, string][]; chapter?: string; reach?: string; hall: string }): { html: Raw; pages: number } {
  const groups = byClassOf(list);
  let pages = 0;
  const parts: Raw[] = [];
  for (const cls of ORDER) {
    const items = groups.get(cls);
    if (!items?.length) continue;
    const c = store.schema.classes[cls];
    const sorted = cls === 'event' || cls === 'state' ? items.slice().sort(byTime) : items;
    parts.push(h`<section class="group">${countHead(2, cap(c.plural), items.length)}${
      cards(store, (cls === 'event' ? items : sorted).slice(0, SHOW), { pic: cls === 'object' || cls === 'monument' })}${
      items.length > SHOW ? h`<p class="more"><a href="${base}${cls}/">See all ${num(items.length)} ${c.plural}</a></p>` : ''}</section>`);
    if (items.length > SHOW) {
      pages += listPages(store, out, {
        base: `${base}${cls}/`, title: `${cap(c.plural)}: ${heading}`, items: sorted, crumbs: ctx.crumbs,
        chapter: ctx.chapter, reach: ctx.reach, hall: ctx.hall, pic: cls === 'object',
      });
    }
  }
  return { html: h`${parts}`, pages };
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
    const facts: Raw[] = [];
    facts.push(h`<div><dt>Years</dt><dd>${cap(chapterYears(c))}${rec.src[0] ? notes.mark(rec.src[0]) : ''}</dd></div>`);
    const note = rec.facts?.find((f) => f.k === 'note');
    if (note) facts.push(h`<div><dt>Note</dt><dd>${String(note.v)}${notes.mark(rec.src[note.s ?? 0])}</dd></div>`);
    const dyn = (c.dynasties ?? []).map((n) => (store.byClass.get('state') ?? []).find((s) => s.x?.dynasty === n)).filter((x): x is R => Boolean(x));
    if (dyn.length) facts.push(h`<div><dt>Dynasties</dt><dd>${dyn.map((d, k) => h`${k ? ', ' : ''}${link(d)}`)} <span class="derived">${t('chapter.dynasties.years')}</span></dd></div>`);
    const river = reaches.map((r) => {
      const n = store.inCrossing.get(`${r.id}|${c.id}`)?.length ?? 0;
      return h`<li><a href="/at/${slugOf(r.id)}/${slug}/">${r.label}</a> <span class="count">${num(n)}</span></li>`;
    });
    const secs = classSections(store, out, `/${c.id}/`, c.label, list,
      { crumbs: [['/time/', 'Time'], [`/${c.id}/`, c.label]], chapter: c.id, hall: 'time' });
    pages += secs.pages;
    for (const s of rec.src) notes.add(s);
    const prev = chapters[i - 1];
    const next = chapters[i + 1];
    const body = h`<article class="rec rec-period">${crumbs([['/time/', 'Time']])}
<header class="rec-head"><p class="kicker">Chapter ${c.n} of ${chapters.length}</p><h1>${c.label}</h1>
<p class="when">${cap(chapterYears(c))}</p><p class="lede">${c.long}</p></header>
<section class="glance" aria-labelledby="h-glance"><h2 id="h-glance">At a glance</h2><dl class="facts">${facts}</dl></section>
${text ? accountSection(text, `content/en/period/${slug}.md`, notes, cites) : ''}
<section class="along" aria-labelledby="h-along"><h2 id="h-along">Along the River in this chapter</h2><ul class="tally">${river}</ul></section>
${secs.html}
<nav class="compass" aria-label="Four directions"><ul>${prev ? h`<li class="go-e"><a rel="prev" data-go="e" href="/${prev.id}/"><span class="dir">Earlier</span> <span class="to">${prev.label}</span></a></li>` : ''}${
      next ? h`<li class="go-l"><a rel="next" data-go="l" href="/${next.id}/"><span class="dir">Later</span> <span class="to">${next.label}</span></a></li>` : ''}</ul></nav>
${sourcesList(store, notes)}</article>`;
    out.page(`/${c.id}/`, page(store, { url: `/${c.id}/`, title: c.label, desc: `${c.long}. ${cap(chapterYears(c))}.`, chapter: c.id, hall: 'time', layout: 'p-record' }, body));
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
      return h`<li><a href="/at/${slug}/${slugOf(c.id)}/">${c.label}</a> <span class="count">${num(n)}</span></li>`;
    });
    const secs = classSections(store, out, `/${r.id}/`, r.label, list,
      { crumbs: [['/places/', 'Places'], [`/${r.id}/`, r.label]], reach: r.id, hall: 'places' });
    pages += secs.pages;
    const up = !r.beside ? reaches[i - 1] : undefined;
    const down = !r.beside && reaches[i + 1] && !reaches[i + 1].beside ? reaches[i + 1] : undefined;
    const body = h`<article class="rec rec-reach">${crumbs([['/places/', 'Places']])}
<header class="rec-head"><p class="kicker">Reach ${r.order} of ${reaches.length} of the River</p><h1>${r.label}</h1><p class="lede">${r.note}</p></header>
${govs.length ? h`<section class="group">${countHead(2, 'Governorates', govs.length)}${cards(store, govs, { desc: false })}</section>` : ''}
<section class="along" aria-labelledby="h-along"><h2 id="h-along">This reach through time</h2><ol class="tally">${through}</ol></section>
${secs.html}
<nav class="compass" aria-label="Four directions"><ul>${up ? h`<li class="go-u"><a data-go="u" href="/${up.id}/"><span class="dir">Upstream</span> <span class="to">${up.label}</span></a></li>` : ''}${
      down ? h`<li class="go-d"><a data-go="d" href="/${down.id}/"><span class="dir">Downstream</span> <span class="to">${down.label}</span></a></li>` : ''}</ul></nav>
</article>`;
    out.page(`/${r.id}/`, page(store, { url: `/${r.id}/`, title: r.label, desc: r.note, reach: r.id, hall: 'places', layout: 'p-record' }, body));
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
<p class="lede">${list.length ? `${num(list.length)} records of the museum belong to this reach and this chapter.` : 'The museum has no record yet that belongs to this reach and this chapter. The same reach in other chapters, and the same chapter in other reaches, are one step away.'}</p></header>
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

  pages += calendarPages(store, out);
  return pages;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const yearSlug = (y: number) => (y < 0 ? `${-y}-bce` : String(y));
const centurySlug = (c: number) => (c < 0 ? `${-c}-bce` : String(c));

/** Centuries, years and days. A person appears in the year of birth and the year of death. */
function calendarPages(store: Store, out: Out): number {
  let pages = 0;
  type Entry = { r: R; what: string };
  const byYear = new Map<number, Entry[]>();
  const byDay = new Map<string, (Entry & { y: number })[]>();
  const put = (y: number, e: Entry) => { const l = byYear.get(y); if (l) l.push(e); else byYear.set(y, [e]); };
  const exact = (d?: R['start']) => d && (d.p === 'year' || d.p === 'month' || d.p === 'day' || d.p === undefined);
  for (const r of store.byId.values()) {
    if (!STORY_CLASSES.includes(r.cls) || r.cls === 'place' || r.cls === 'topic' || r.cls === 'deity') continue;
    const s = r.start;
    const e = r.end;
    const words: Record<string, [string, string]> = { person: ['born', 'died'], event: ['', 'ended'], state: ['began', 'ended'],
      monument: ['built or founded', 'ended'], object: ['made', ''], work: ['', ''], group: ['founded', 'ended'] };
    const [w1, w2] = words[r.cls] ?? ['', ''];
    if (s && exact(s)) put(s.y, { r, what: w1 });
    if (e && exact(e) && r.cls !== 'object' && r.cls !== 'work' && e.y !== s?.y) put(e.y, { r, what: w2 });
    for (const [d, w] of [[s, w1], [e, w2]] as const) {
      if (d?.p === 'day' && d.m && d.d) {
        const k = `${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
        const l = byDay.get(k);
        const item = { r, what: w, y: d.y };
        if (l) l.push(item); else byDay.set(k, [item]);
      }
    }
  }
  const line = (e: Entry) => h`<li class="card"><a href="${e.r.url}">${e.r.label}</a>${e.what ? h` <span class="meta">${e.what}</span>` : ''}${e.r.desc ? h`<span class="desc">${e.r.desc}</span>` : ''}</li>`;
  const years = [...byYear.keys()].sort((a, b) => a - b);
  const centuries = new Map<number, number[]>();
  for (const y of years) { const c = centuryOf(y); const l = centuries.get(c); if (l) l.push(y); else centuries.set(c, [y]); }
  const cList = [...centuries.keys()].sort((a, b) => a - b);

  years.forEach((y, i) => {
    const entries = byYear.get(y)!.sort((a, b) => byImportance(a.r, b.r));
    const shown = entries.slice(0, 100);
    const url = `/year/${yearSlug(y)}/`;
    const c = centuryOf(y);
    const prev = years[i - 1];
    const next = years[i + 1];
    const chapter = store.chapters.find((ch) => y >= ch.start && y < (ch.end ?? 9999) && ch.n > 1)?.id;
    const body = h`<div class="list-page">${crumbs([['/time/', 'Time'], ['/time/centuries/', 'Centuries'], [`/century/${centurySlug(c)}/`, cap(centuryName(c))]])}
<header class="list-head"><h1>${year(y)}</h1><p class="list-count">${num(entries.length)} dated records</p></header>
<ul class="cards">${shown.map(line)}</ul>${entries.length > shown.length ? h`<p class="more">The ${num(shown.length)} most important are shown, of ${num(entries.length)}.</p>` : ''}
<nav class="compass" aria-label="Four directions"><ul>${prev !== undefined ? h`<li class="go-e"><a rel="prev" data-go="e" href="/year/${yearSlug(prev)}/"><span class="dir">Earlier</span> <span class="to">${year(prev)}</span></a></li>` : ''}${
      next !== undefined ? h`<li class="go-l"><a rel="next" data-go="l" href="/year/${yearSlug(next)}/"><span class="dir">Later</span> <span class="to">${year(next)}</span></a></li>` : ''}</ul></nav></div>`;
    out.page(url, page(store, { url, title: year(y), desc: `What the museum records for the year ${year(y)}.`, chapter, hall: 'time', layout: 'p-list' }, body));
    pages++;
  });

  cList.forEach((c) => {
    const ys = centuries.get(c)!;
    const url = `/century/${centurySlug(c)}/`;
    const top: R[] = [];
    for (const y of ys) for (const e of byYear.get(y)!) if ((e.r.imp ?? 3) <= 2 && !top.includes(e.r)) top.push(e.r);
    top.sort(byTime);
    const mid = c > 0 ? c * 100 - 50 : c * 100 + 50;
    const chapter = store.chapters.find((ch) => mid >= ch.start && mid < (ch.end ?? 9999) && ch.n > 1)?.id;
    const body = h`<div class="list-page">${crumbs([['/time/', 'Time'], ['/time/centuries/', 'Centuries']])}
<header class="list-head"><h1>The ${centuryName(c)}</h1></header>
<h2>Years with dated records</h2><ul class="tally years">${ys.map((y) => h`<li><a href="/year/${yearSlug(y)}/">${year(y)}</a> <span class="count">${num(byYear.get(y)!.length)}</span></li>`)}</ul>
${top.length ? h`<h2>In order of time</h2>${cards(store, top.slice(0, 100))}` : ''}</div>`;
    out.page(url, page(store, { url, title: `The ${centuryName(c)}`, chapter, hall: 'time', layout: 'p-list' }, body));
    pages++;
  });
  const cBody = h`<div class="list-page">${crumbs([['/time/', 'Time']])}<header class="list-head"><h1>Centuries</h1>
<p class="lede">Every century in which the museum has a dated record, from the earliest to the present.</p></header>
<ol class="tally">${cList.map((c) => h`<li><a href="/century/${centurySlug(c)}/">The ${centuryName(c)}</a> <span class="count">${num(centuries.get(c)!.reduce((n, y) => n + byYear.get(y)!.length, 0))}</span></li>`)}</ol></div>`;
  out.page('/time/centuries/', page(store, { url: '/time/centuries/', title: 'Centuries', hall: 'time', layout: 'p-list' }, cBody));
  pages++;

  // The 366 days of the calendar.
  const dayUrl = (m: number, d: number) => `/day/${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}/`;
  for (let m = 1; m <= 12; m++) {
    for (let d = 1; d <= DAYS_IN[m - 1]; d++) {
      const k = `${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const entries = (byDay.get(k) ?? []).sort((a, b) => byImportance(a.r, b.r) || a.y - b.y).slice(0, 100).sort((a, b) => a.y - b.y);
      const url = dayUrl(m, d);
      const pm = d > 1 ? [m, d - 1] : m > 1 ? [m - 1, DAYS_IN[m - 2]] : [12, 31];
      const nm = d < DAYS_IN[m - 1] ? [m, d + 1] : m < 12 ? [m + 1, 1] : [1, 1];
      const body = h`<div class="list-page">${crumbs([['/time/', 'Time'], ['/day/', 'The days of the year']])}
<header class="list-head"><h1>${d} ${MONTHS[m - 1]} in Egypt's history</h1></header>
${entries.length ? h`<ul class="cards">${entries.map((e) => h`<li class="card"><span class="meta">${year(e.y)}</span> <a href="${e.r.url}">${e.r.label}</a>${e.what ? h` <span class="meta">${e.what}</span>` : ''}${e.r.desc ? h`<span class="desc">${e.r.desc}</span>` : ''}</li>`)}</ul>` : h`<p>The museum has no record dated to this day yet.</p>`}
<nav class="compass" aria-label="Four directions"><ul><li class="go-e"><a rel="prev" data-go="e" href="${dayUrl(pm[0], pm[1])}"><span class="dir">The day before</span> <span class="to">${pm[1]} ${MONTHS[pm[0] - 1]}</span></a></li><li class="go-l"><a rel="next" data-go="l" href="${dayUrl(nm[0], nm[1])}"><span class="dir">The day after</span> <span class="to">${nm[1]} ${MONTHS[nm[0] - 1]}</span></a></li></ul></nav></div>`;
      out.page(url, page(store, { url, title: `${d} ${MONTHS[m - 1]} in Egypt's history`, hall: 'time', layout: 'p-list' }, body));
      pages++;
    }
  }
  const dBody = h`<div class="list-page" data-today>${crumbs([['/time/', 'Time']])}<header class="list-head"><h1>The days of the year</h1>
<p class="lede">What happened in Egypt on each day of the calendar: events, births and deaths that the sources date to the day.</p></header>
${MONTHS.map((name, mi) => h`<h2>${name}</h2><ol class="days">${Array.from({ length: DAYS_IN[mi] }, (_x, di) => h`<li><a href="${dayUrl(mi + 1, di + 1)}">${di + 1}</a></li>`)}</ol>`)}</div>`;
  out.page('/day/', page(store, { url: '/day/', title: 'The days of the year', hall: 'time', layout: 'p-list' }, dBody));
  pages++;
  return pages;
}
