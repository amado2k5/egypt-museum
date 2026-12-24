// The calendar of the Time hall: the pages of the centuries, the years and the 366 days, "Today", the rulers in
// order, and "Surprise me". The rules that put a record on a page are pure functions in site/lib/calendar.ts.
// Every line of these pages comes from a record. See docs/engineering/14-calendar.md.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chapterForDynasty, chapterForYear, chaptersOfDynasty, type Chapter } from '../../tools/ingest/lib/chronology.ts';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { DateV } from '../../tools/ingest/lib/types.ts';
import {
  allDays, calendarOf, centuriesOf, centuryUrl, centuryYears, chaptersIn, dayKey, dayName, dayNeighbours, dayUrl, DAYS_IN,
  isExact, knowsCentury, MONTHS, reignsIn, reignsOf, reignWords, reignYears, ruleYears, rulersByChapter, surpriseList, whenWords,
  yearsWords, yearUrl, CALENDAR_CLASSES, SPAN_CLASSES, type Calendar, type DayEntry, type Reign, type RulerRules,
} from '../lib/calendar.ts';
import { centuryName, centuryOf, hijriYears, year } from '../lib/dates.ts';
import { h, num, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import { byImportance, byTime, type R, type Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { inOrder, namedBefore, rulerRules, type Place } from '../lib/succession.ts';
import { cards, countHead, crumbs, kindLabel, pager, PER_PAGE, thumb } from './parts.ts';
import { TIME_CSS } from './axes.ts';
import { chapterYears, page } from './shell.ts';

/** A capital at the start of a line. "c." before a year stays small. */
const cap = (s: string) => (s.startsWith('c. ') ? s : s.charAt(0).toUpperCase() + s.slice(1));
const slugOf = (id: string) => id.slice(id.indexOf('/') + 1);
/** The most records of one group on a century page, a year page and a day page. */
const CENTURY_CAP = 24;
const YEAR_CAP = 48;
const DAY_CAP = 300;
/** The last part of the address of the whole list of a group: /century/15/people/. */
const GROUP_SLUG: Record<string, string> = { event: 'events', person: 'people', state: 'states', monument: 'monuments', work: 'works', object: 'objects', group: 'groups' };

type Index = { cal: Calendar<R>; years: number[]; centuries: number[]; reigns: Reign[]; rules: RulerRules; isHouse: (id: string) => boolean };
let cache: { store: Store; index: Index } | undefined;

/** The calendar of the store. It is made once: the record pages ask for it before the calendar pages are written. */
function indexOf(store: Store): Index {
  if (cache?.store === store) return cache.index;
  const cal = calendarOf(store.byId.values(), new Date().getUTCFullYear());
  const rules = rulerRules(ROOT, store.chapters);
  for (const o of rules.offices) {
    const r = store.byId.get(o.id);
    // A sample build holds a part of the records, so a missing record is no error; another label is one.
    if (r && r.label !== o.label) throw new Error(`schema/rulers.json expects the label "${o.label}" for ${o.id}; the record has "${r.label}"`);
  }
  const isHouse = (id: string) => {
    const s = store.byId.get(id);
    return s !== undefined && s.cls === 'state' && (rules.houses.includes(id) || typeof s.x?.dynasty === 'number');
  };
  const reigns: Reign[] = [];
  for (const r of store.byClass.get('person') ?? []) reigns.push(...reignsOf(r, rules, isHouse));
  for (const x of reigns) { const n = x.house ? store.byId.get(x.house)?.x?.dynasty : undefined; if (typeof n === 'number') x.dynasty = n; }
  const index: Index = {
    cal, rules, isHouse, reigns,
    years: [...cal.years.keys()].sort((a, b) => a - b),
    centuries: [...cal.centuries.keys()].sort((a, b) => a - b),
  };
  cache = { store, index };
  return index;
}

/**
 * For a date on a record page: a link to the page of its year, or of its century where the date is less exact.
 * An object or a work with a span of years gets the link of a century only where that page lists it.
 */
export function calendarLink(store: Store, r: R, d: DateV): Raw | '' {
  const { cal } = indexOf(store);
  const span = SPAN_CLASSES.has(r.cls) && r.start !== undefined && r.end !== undefined && r.start.y !== r.end.y;
  if (!span && isExact(d) && cal.years.has(d.y)) return h` <a class="cal-link" href="${yearUrl(d.y)}">${t('cal.link.year', year(d.y))}</a>`;
  const c = centuryOf(d.y);
  if (knowsCentury(d) && cal.centuries.has(c) && (!span || centuriesOf(r).includes(c))) return h` <a class="cal-link" href="${centuryUrl(c)}">${t('cal.link.century', centuryName(c))}</a>`;
  return '';
}

/** One record in a list of the calendar: its name, its kind, and its dates in words with their precision. */
function entry(store: Store, r: R, o: { pic?: boolean; desc?: boolean; lead?: Raw | '' } = {}): Raw {
  const kind = r.kind === r.cls ? '' : kindLabel(store, r);
  const when = whenWords(r);
  return h`<li class="card">${o.pic ? thumb(store, r) : ''}${o.lead ?? ''}<a href="${r.url}">${r.label}</a><span class="meta">${kind}${kind && when ? ' · ' : ''}${when}</span>${o.desc !== false && r.desc ? h`<span class="desc">${r.desc}</span>` : ''}</li>`;
}

function compass(prev: [string, string] | undefined, next: [string, string] | undefined, words: [string, string]): Raw {
  return h`<nav class="compass" aria-label="${t('cal.compass')}"><ul>${prev ? h`<li class="go-e"><a rel="prev" data-go="e" href="${prev[0]}"><span class="dir">${words[0]}</span> <span class="to">${prev[1]}</span></a></li>` : ''}${
    next ? h`<li class="go-l"><a rel="next" data-go="l" href="${next[0]}"><span class="dir">${words[1]}</span> <span class="to">${next[1]}</span></a></li>` : ''}</ul></nav>`;
}

function chapterList(store: Store, list: Chapter[]): Raw {
  return h`<ul class="chapters">${list.map((c) => h`<li data-c="${slugOf(c.id)}"><a href="/${c.id}/"><span class="n">${c.n}</span> ${c.label}</a><span class="y">${cap(chapterYears(c))}</span></li>`)}</ul>`;
}

/**
 * The words of a record about the rule of a person: the office, and the ruling house. The house is left out where
 * the row stands under a heading that names it.
 */
function officeWords(store: Store, x: Reign, withHouse = true, linkHouse = true): Raw {
  const office = x.officeId ? store.byId.get(x.officeId) : undefined;
  const house = withHouse && x.house ? store.byId.get(x.house) : undefined;
  const label = x.via === 'ruler_of' ? h`${store.schema.predicates.ruler_of.out}: ${office ? h`<a href="${office.url}">${office.label}</a>` : ''}`
    : x.kind === 'word' ? h`${t('cal.rulers.word', x.office)}` : h`${x.office}`;
  return h`${label}${house ? h` · ${linkHouse ? h`<a href="${house.url}">${house.label}</a>` : house.label}` : ''}`;
}

/** Words that a row of the page of rulers says already: the office, the country, the dynasty and its number. */
const SAID = /^(an?|the|of|in|and|from|during|who|ruled|reigned|egypt|egyptian|ancient|pharaoh|pharaohs|king|kings|queen|monarch|ruler|statesman|politician|sultan|governor|dynasty|dynasties|bce?|ce|c|ca|circa|\d+(st|nd|rd|th)?|first|second|third|(four|fif|six|seven|eigh|nin|ten|eleven|twelf|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)th|twent(ieth|y)|thirt(ieth|y))$/i;
/** Whether a description says something that the row does not say already ("Pharaoh of ancient Egypt" does not). */
export const saysMore = (desc: string): boolean => (desc.match(/[\p{L}\p{N}]+/gu) ?? []).some((w) => !SAID.test(w));

/** The reigns of a span of years as a list: the years, the person, the words of the record. */
function reignList(store: Store, list: Reign[]): Raw {
  return h`<ol class="reigns brief">${list.map((x) => {
    const p = store.byId.get(x.person)!;
    return h`<li><span class="when">${reignWords(x)}</span> <span class="what"><a href="${p.url}">${p.label}</a> <span class="meta">${officeWords(store, x)}</span></span></li>`;
  })}</ol>`;
}

function rulersSection(store: Store, a: number, b: number, none: string): Raw {
  const list = reignsIn(indexOf(store).reigns, a, b);
  return h`<section aria-labelledby="h-rulers"><h2 id="h-rulers">${t('cal.rulers.head')}</h2>${
    list.length ? h`<p class="cal-note">${t('cal.rulers.only')}</p>${reignList(store, list)}` : h`<p>${none}</p>`}<p class="more"><a href="/time/rulers/">${t('cal.rulers.all')}</a></p></section>`;
}

/**
 * The groups of a century page or a year page: the first records of each class, and a list with pages for a
 * group that has more. Returns the sections and the count of list pages written.
 */
function groups(store: Store, out: Out, base: string, list: R[], o: { cap: number; order: (a: R, b: R) => number; name: string; crumbs: [string, string][]; chapter?: string }): { html: Raw; pages: number } {
  const by = new Map<string, R[]>();
  for (const r of list) { const l = by.get(r.cls); if (l) l.push(r); else by.set(r.cls, [r]); }
  let pages = 0;
  const html: Raw[] = [];
  for (const cls of CALENDAR_CLASSES) {
    const all = by.get(cls);
    if (!all) continue;
    const plural = cap(store.schema.classes[cls].plural);
    const shown = all.slice().sort(byImportance).slice(0, o.cap).sort(o.order);
    let more: Raw | '' = '';
    if (all.length > shown.length) {
      const url = `${base}${GROUP_SLUG[cls]}/`;
      const title = t('cal.group.title', plural, o.name);
      const sorted = all.slice().sort(o.order);
      const count = Math.ceil(sorted.length / PER_PAGE);
      for (let p = 1; p <= count; p++) {
        const at = p === 1 ? url : `${url}${p}/`;
        const body = h`<div class="list-page cal">${crumbs(o.crumbs)}
<header class="list-head"><h1>${title}</h1><p class="list-count">${num(sorted.length)}${count > 1 ? h` · ${t('list.page', p, count)}` : ''}</p></header>
<ul class="cards">${sorted.slice((p - 1) * PER_PAGE, p * PER_PAGE).map((r) => entry(store, r, { pic: cls === 'object' }))}</ul>
${pager(url, p, count)}</div>`;
        out.page(at, page(store, { url: at, title: count > 1 ? `${title}, page ${p}` : title, desc: t('cal.group.desc', plural.toLowerCase(), o.name), chapter: o.chapter, hall: 'time', layout: 'p-list' }, body));
        pages++;
      }
      more = h`<p class="more">${t('cal.group.shown', num(shown.length), num(all.length))} <a href="${url}">${t('cal.group.all', num(all.length), plural.toLowerCase(), o.name)}</a></p>`;
    }
    html.push(h`<section aria-labelledby="h-${cls}">${countHead(2, plural, all.length, `h-${cls}`)}<ul class="cards">${shown.map((r) => entry(store, r, { pic: cls === 'object' }))}</ul>${more}</section>`);
  }
  return { html: h`${html}`, pages };
}

function centuryPages(store: Store, out: Out): number {
  const { cal, years, centuries } = indexOf(store);
  let pages = 0;
  centuries.forEach((c, i) => {
    const url = centuryUrl(c);
    const name = `the ${centuryName(c)}`;
    const [a, b] = centuryYears(c);
    const list = cal.centuries.get(c)!;
    const chapters = chaptersIn(store.chapters, a, b);
    const own = chapterForYear(c > 0 ? a + 49 : a + 50)?.id;
    const trail: [string, string][] = [['/time/', 'Time'], ['/time/centuries/', t('cal.centuries.title')]];
    const g = groups(store, out, url, list, { cap: CENTURY_CAP, order: byTime, name, crumbs: [...trail, [url, cap(name)]], chapter: own });
    pages += g.pages;
    const ys = years.filter((y) => y >= a && y <= b);
    const prev = centuries[i - 1];
    const next = centuries[i + 1];
    const body = h`<div class="list-page cal">${crumbs(trail)}
<header class="list-head"><h1>${cap(name)}</h1><p class="list-count">${yearsWords(a, b)} · ${t('cal.count', num(list.length))}</p>
<p class="lede">${t('cal.century.lede')}</p></header>
${chapters.length ? h`<section aria-labelledby="h-chapters"><h2 id="h-chapters">${t('cal.chapters.head')}</h2>${chapterList(store, chapters)}</section>` : ''}
${rulersSection(store, a, b, t('cal.rulers.none.century'))}
${g.html}
${ys.length ? h`<section aria-labelledby="h-years"><h2 id="h-years">${t('cal.century.years')}</h2><ul class="tally years">${ys.map((y) => h`<li><a href="${yearUrl(y)}">${year(y)}</a> <span class="count">${num(cal.years.get(y)!.length)}</span></li>`)}</ul></section>` : ''}
<div class="notice"><p>${t('cal.century.rule')}</p></div>
${compass(prev !== undefined ? [centuryUrl(prev), cap(`the ${centuryName(prev)}`)] : undefined, next !== undefined ? [centuryUrl(next), cap(`the ${centuryName(next)}`)] : undefined, [t('cal.earlier'), t('cal.later')])}</div>`;
    out.page(url, page(store, { url, title: cap(name), desc: t('cal.century.desc', name, yearsWords(a, b)), chapter: own, hall: 'time', layout: 'p-list' }, body));
    pages++;
  });
  const body = h`<div class="list-page cal">${crumbs([['/time/', 'Time']])}<header class="list-head"><h1>${t('cal.centuries.title')}</h1>
<p class="lede">${t('cal.centuries.lede')}</p></header>
<ol class="tally">${centuries.map((c) => h`<li><a href="${centuryUrl(c)}">${cap(`the ${centuryName(c)}`)}</a> <span class="count">${num(cal.centuries.get(c)!.length)}</span></li>`)}</ol></div>`;
  out.page('/time/centuries/', page(store, { url: '/time/centuries/', title: t('cal.centuries.title'), desc: t('cal.centuries.lede'), hall: 'time', layout: 'p-list' }, body));
  return pages + 1;
}

function yearPages(store: Store, out: Out): number {
  const { cal, years } = indexOf(store);
  let pages = 0;
  years.forEach((y, i) => {
    const url = yearUrl(y);
    const c = centuryOf(y);
    const list = cal.years.get(y)!;
    const hy = hijriYears(y);
    const chapters = chaptersIn(store.chapters, y, y);
    const own = chapterForYear(y)?.id;
    const trail: [string, string][] = [['/time/', 'Time'], ['/time/centuries/', t('cal.centuries.title')], [centuryUrl(c), cap(`the ${centuryName(c)}`)]];
    const g = groups(store, out, url, list, { cap: YEAR_CAP, order: byImportance, name: year(y), crumbs: [...trail, [url, year(y)]], chapter: own });
    pages += g.pages;
    const prev = years[i - 1];
    const next = years[i + 1];
    const body = h`<div class="list-page cal">${crumbs(trail)}
<header class="list-head"><h1>${year(y)}</h1><p class="list-count">${t('cal.count', num(list.length))}${hy ? h` · <span class="derived">${t('rec.hijri', hy)}</span>` : ''}</p>
<p class="lede">${t('cal.year.lede', year(y))}</p></header>
<div class="notice"><p>${t('cal.year.rule1')}</p><p>${t('cal.year.rule2')} <a href="${centuryUrl(c)}">${cap(`the ${centuryName(c)}`)}</a></p></div>
${chapters.length ? h`<section aria-labelledby="h-chapters"><h2 id="h-chapters">${t('cal.chapters.head')}</h2>${chapterList(store, chapters)}</section>` : ''}
${rulersSection(store, y, y, t('cal.rulers.none.year'))}
${g.html}
${compass(prev !== undefined ? [yearUrl(prev), year(prev)] : undefined, next !== undefined ? [yearUrl(next), year(next)] : undefined, [t('cal.earlier'), t('cal.later')])}</div>`;
    out.page(url, page(store, { url, title: year(y), desc: t('cal.year.desc', year(y)), chapter: own, hall: 'time', layout: 'p-list' }, body));
    pages++;
  });
  return pages;
}

/** The twelve months with their days as links. */
function monthLists(): Raw {
  return h`${MONTHS.map((name, mi) => h`<section aria-labelledby="h-m${mi + 1}"><h2 id="h-m${mi + 1}">${name}</h2><ol class="days">${Array.from({ length: DAYS_IN[mi] }, (_x, di) => h`<li><a href="${dayUrl(mi + 1, di + 1)}">${di + 1}</a></li>`)}</ol></section>`)}`;
}

const rank = (r: R): number => r.imp ?? 3;
/** Words of a line under a name that tie a person to Egypt. */
const OF_EGYPT = /Egypt|Cair|Alexandri|Copt|Nile\b|Nubia|Suez|pharaoh|Ptolemai|Mamluk|Fatimid|Ayyubid|Tulunid|Ikhshidid|Khediv/i;

/**
 * How near an entry of a day stands to the history of Egypt: 0 for the first rank, which is chosen by hand; 1 for a well-known event; 2 for a
 * well-known person whose own line names Egypt; 3 and 4 for the lesser known of both. Undefined for everybody else: the birth of a Roman
 * emperor or of a Norwegian author is in the list of the day, but it is no day in the history of Egypt (decision D276).
 */
export function dayPlace(r: { cls: string; imp?: 1 | 2 | 3; desc?: string; own?: string }): number | undefined {
  if (r.imp === 1) return 0;
  const low = (r.imp ?? 3) > 2 ? 2 : 0;
  if (r.cls === 'event') return 1 + low;
  return r.own === 'im' || OF_EGYPT.test(r.desc ?? '') ? 2 + low : undefined;
}

/** What the home page shows of a day: at most four entries, those that stand nearest to the history of Egypt; then by year. */
export function dayBest(list: DayEntry<R>[], n = 4): DayEntry<R>[] {
  return list.map((e) => ({ e, at: dayPlace(e.r) })).filter((x): x is { e: DayEntry<R>; at: number } => x.at !== undefined)
    .sort((p, q) => p.at - q.at || byImportance(p.e.r, q.e.r) || p.e.y - q.e.y)
    .slice(0, n).map((x) => x.e).sort((p, q) => p.y - q.y || p.r.sort.localeCompare(q.r.sort));
}

/** "Born", "Died", or the kind of the record. */
function dayWord(store: Store, e: DayEntry<R>): string {
  return e.r.cls === 'person' ? t(e.what === 'end' ? 'home.today.died' : 'home.today.born') : cap(kindLabel(store, e.r));
}

function dayPages(store: Store, out: Out): number {
  const { cal } = indexOf(store);
  const country = String(store.site.country?.name ?? '');
  const trail: [string, string][] = [['/time/', 'Time'], ['/day/', t('cal.days.title')]];
  const has = (key: string) => cal.days.has(key);
  // One entry: the year first, then the record with its dates in words. A Julian day says so in those words.
  const line = (e: DayEntry<R>) => entry(store, e.r, {
    lead: h`<span class="when">${cal.years.has(e.y) ? h`<a href="${yearUrl(e.y)}">${year(e.y)}</a>` : year(e.y)}</span> `,
  });
  const section = (id: string, head: string, list: DayEntry<R>[]): Raw | '' => {
    if (!list.length) return '';
    // Where a day has more than the cap, the best-known stay. They are shown in the order of the years.
    const shown = list.slice().sort((p, q) => byImportance(p.r, q.r) || p.y - q.y).slice(0, DAY_CAP).sort((p, q) => p.y - q.y || p.r.sort.localeCompare(q.r.sort));
    return h`<section aria-labelledby="h-${id}">${countHead(2, head, list.length, `h-${id}`)}<ul class="cards by-year">${shown.map(line)}</ul>${
      list.length > shown.length ? h`<p class="more">${t('cal.group.shown', num(shown.length), num(list.length))}</p>` : ''}</section>`;
  };
  // The key of the day after a day, around the end of the year.
  const ring = allDays();
  const next = (day: [number, number]) => { const n = ring[(ring.findIndex(([mm, dd]) => mm === day[0] && dd === day[1]) + 1) % ring.length]; return dayKey(n[0], n[1]); };
  for (const [m, d] of allDays()) {
    const url = dayUrl(m, d);
    const list = cal.days.get(dayKey(m, d)) ?? [];
    const title = t('cal.day.title', dayName(m, d), country);
    const near = dayNeighbours(has, m, d);
    const body = h`<div class="list-page cal">${crumbs(trail)}
<header class="list-head"><h1>${title}</h1><p class="list-count">${t('cal.count', num(list.length))}</p>
<p class="lede">${t('cal.day.lede')}</p></header>
${list.length ? h`${section('events', t('cal.day.events'), list.filter((e) => e.r.cls === 'event'))}
${section('births', t('cal.day.births'), list.filter((e) => e.r.cls === 'person' && e.what === 'start'))}
${section('deaths', t('cal.day.deaths'), list.filter((e) => e.r.cls === 'person' && e.what === 'end'))}
${section('other', t('cal.day.other'), list.filter((e) => e.r.cls !== 'event' && e.r.cls !== 'person'))}
<div class="notice"><p>${t('cal.day.rule')}</p></div>` : h`<p>${t('cal.day.none')}</p>`}
${compass(near.prev ? [dayUrl(...near.prev), dayName(...near.prev)] : undefined, near.next ? [dayUrl(...near.next), dayName(...near.next)] : undefined,
    [t(near.prev && next(near.prev) === dayKey(m, d) ? 'cal.day.before' : 'cal.day.before.has'), t(near.next && dayKey(...near.next) === next([m, d]) ? 'cal.day.after' : 'cal.day.after.has')])}</div>`;
    out.page(url, page(store, { url, title, desc: t('cal.day.desc', dayName(m, d), country), hall: 'time', layout: 'p-list' }, body));
    out.write(`${url.slice(1)}today.json`, JSON.stringify({ title, all: t('home.today.all', num(list.length)), items: dayBest(list).map((e) => ({ u: e.r.url, l: e.r.label, y: year(e.y), m: dayWord(store, e), ...(e.r.desc ? { d: e.r.desc } : {}) })) }));
  }
  const index = h`<div class="list-page cal">${crumbs([['/time/', 'Time']])}<header class="list-head"><h1>${t('cal.days.title')}</h1>
<p class="lede">${t('cal.days.lede', country)}</p><p class="more"><a href="/time/today/">${t('cal.today.title', country)}</a></p></header>
${monthLists()}</div>`;
  out.page('/day/', page(store, { url: '/day/', title: t('cal.days.title'), desc: t('cal.days.lede', country), hall: 'time', layout: 'p-list' }, index));
  // "Today": the script goes to the day of the visitor's own clock. With no script the months are the way.
  const today = h`<div class="list-page cal">${crumbs([['/time/', 'Time'], ['/day/', t('cal.days.title')]])}<header class="list-head"><h1>${t('cal.today.title', country)}</h1>
<p class="lede">${t('cal.today.lede')}</p></header>
${monthLists()}</div>`;
  out.page('/time/today/', page(store, { url: '/time/today/', title: t('cal.today.title', country), desc: t('cal.today.desc', country), hall: 'time', layout: 'p-list', scripts: ['/assets/today.js'] }, today));
  return 366 + 2;
}

/**
 * The rulers under their chapters, as the page shows them. The report tool `tools/dev/rulers.ts` reads the same
 * list, so a number in a document is the number of the page.
 */
export function rulersOf(store: Store): { got: ReturnType<typeof rulersByChapter>; reigns: Reign[]; rules: RulerRules } {
  const { reigns, rules } = indexOf(store);
  const person = (x: Reign) => store.byId.get(x.person)!;
  // A ruler with no years stands under the chapter of the numbered dynasty, or under the chapter of the person.
  // The Eleventh Dynasty belongs to two chapters: there the years decide, and with no years the earlier chapter.
  const houseOf = (x: Reign) => { const c = x.dynasty === undefined ? [] : chaptersOfDynasty(x.dynasty); return c.length === 1 ? c[0]!.id : undefined; };
  const placeOf = (x: Reign) => (x.dynasty === undefined ? undefined : chapterForDynasty(x.dynasty)?.id) ?? person(x).chapter ?? (x.house ? store.byId.get(x.house)?.chapter : undefined);
  const houseOrder = (id?: string) => { const s = id ? store.byId.get(id) : undefined; return s ? (typeof s.x?.dynasty === 'number' ? s.x.dynasty * 10 - 100000 : s.ty ?? 99999) : 100000; };
  const byHouse = reigns.slice().sort((p, q) => houseOrder(p.house) - houseOrder(q.house) || (person(p).ty ?? 99999) - (person(q).ty ?? 99999) || person(p).sort.localeCompare(person(q).sort));
  const got = rulersByChapter(byHouse, store.chapters, (y) => chapterForYear(y)?.id, placeOf, new Date().getUTCFullYear(), houseOf);
  // The page and the steps "Earlier" and "Later" of the rulers keep one order (succession.ts).
  const said = namedBefore(store.byClass.get('person') ?? [], rules);
  const at = (r: (typeof got.chapters)[number]['rows'][number]): Place => {
    if (!r.reign) return { person: '', a: r.gap[0], b: r.gap[1], dynasty: 999 };
    const y = ruleYears(r.reign)!;
    return { person: r.reign.person, a: y[0], b: y[1], dynasty: r.reign.dynasty };
  };
  for (const c of got.chapters) c.rows = inOrder(c.rows, at, said);
  return { got, reigns, rules };
}

/**
 * The years of a chapter as one line: a block for each rule, a low line for the years with no ruler in the records.
 * It is a drawing of the list below it, so a screen reader does not hear it.
 */
function reignLine(c: ReturnType<typeof rulersByChapter>['chapters'][number], ch: { start: number; end: number | null }): Raw | '' {
  const spans = c.rows.flatMap((r) => { const y = r.reign ? ruleYears(r.reign) : undefined; return y ? [y] : []; });
  if (!spans.length) return '';
  const a = Math.max(ch.start, Math.min(...spans.map((y) => y[0])) - 400);
  const b = ch.end ?? Math.max(...spans.map((y) => y[1]));
  if (b <= a) return '';
  const at = (y: number) => Math.round(((Math.min(b, Math.max(a, y)) - a) / (b - a)) * 1000);
  // Each block is a thick line from the first year to the last. A small space keeps two rules apart.
  const line = (list: [number, number][]) => [...new Set(list.map(([p, q]) => `M${at(p)} 6h${Math.max(3, at(q) - at(p) - 2)}`))].join('');
  const gaps = c.gaps.map((g) => [g[0], g[1]] as [number, number]);
  return h`<svg class="reign-line" viewBox="0 0 1000 12" preserveAspectRatio="none" aria-hidden="true"><path class="r" d="${line(spans as [number, number][])}"/>${gaps.length ? h`<path class="g" d="${line(gaps)}"/>` : ''}</svg>`;
}

function rulersPage(store: Store, out: Out): { pages: number; rows: number; gaps: number } {
  const { got, rules } = rulersOf(store);
  const country = String(store.site.country?.name ?? '');
  const person = (x: Reign) => store.byId.get(x.person)!;
  // A row with no years stands in a list under the name of its ruling house: the row does not repeat the house.
  const undatedRow = (x: Reign, inList = false) => {
    const p = person(x);
    const life = whenWords(p);
    // A date of rule that the source gives to the decade, the century or the millennium is no year: it is said in words.
    const coarse = reignWords(x);
    return h`<li><a href="${p.url}">${p.label}</a> <span class="meta">${officeWords(store, x, !inList)}${coarse ? h` · ${t('cal.rulers.coarse', coarse)}` : ''}${life ? h` · ${t('cal.rulers.life', life)}` : ''}</span>${p.desc && (saysMore(p.desc) || (!x.house && /dynasty/i.test(p.desc))) ? h`<span class="desc">${p.desc}</span>` : ''}</li>`;
  };
  // The name of a house is a link in its first row of a chapter: the page is long, and the rows after it say the same.
  const datedRow = (x: Reign, linkHouse = true) => {
    const p = person(x);
    // The office of a state that came to the country later: the row gives the years of the office as the record
    // has them, and says which of them the page counts.
    const all = reignYears(x);
    const counts = ruleYears(x);
    const cut = all && counts && (all[0] !== counts[0] || all[1] !== counts[1]) ? h` · ${t('cal.rulers.cut', yearsWords(counts[0], counts[1]))}` : '';
    return h`<li><span class="when">${reignWords(x)}</span> <span class="what"><a href="${p.url}">${p.label}</a> <span class="meta">${officeWords(store, x, true, linkHouse)}${cut}</span></span></li>`;
  };
  // A reign that stands under two chapters is one row of the count.
  const counted = new Set<Reign>(got.unplaced);
  let gaps = 0;
  const sections = got.chapters.map((c) => {
    const ch = store.chapters.find((x) => x.id === c.id)!;
    const slug = slugOf(c.id);
    for (const r of c.rows) if (r.reign) counted.add(r.reign);
    for (const [, l] of c.undated) for (const x of l) counted.add(x);
    gaps += c.gaps.length;
    const linked = new Set<string>();
    const firstOf = (x: Reign) => { const first = !linked.has(x.house ?? ''); linked.add(x.house ?? ''); return first; };
    const dated = c.rows.length ? h`<ol class="reigns">${c.rows.map((r) => {
      if (r.gap) return h`<li class="gap"><span class="when">${yearsWords(r.gap[0], r.gap[1])}</span> <span class="what">${t(r.open ? 'cal.rulers.gap.open' : 'cal.rulers.gap')}</span></li>`;
      return datedRow(r.reign, firstOf(r.reign));
    })}</ol>` : '';
    const undated = c.undated.length ? h`<h3 id="u-${slug}">${t('cal.rulers.undated')}</h3>${!c.rows.length ? h`<p>${t('cal.rulers.noyears')}</p>` : ''}${c.undated.map(([house, list]) => {
      const s = house ? store.byId.get(house) : undefined;
      return h`<h4>${s ? h`<a href="${s.url}">${s.label}</a>` : t('cal.rulers.nohouse')}</h4><ul class="reigns undated">${list.map((x) => undatedRow(x, true))}</ul>`;
    })}` : '';
    const people = c.rows.filter((r) => r.reign).map((r) => r.reign!);
    const all = new Set([...people, ...c.undated.flatMap(([, l]) => l)].map((x) => x.person));
    const named = people.length ? people : c.undated.flatMap(([, l]) => l);
    const from = named[0] && person(named[0]).label;
    const to = named.length > 1 ? person(named.at(-1)!).label : undefined;
    const says = !from ? t('cal.rulers.none') : `${to && to !== from ? t('cal.rulers.from', from, to) : from}${c.gaps.length ? ` · ${c.gaps.length === 1 ? t('cal.rulers.gap.one') : t('cal.rulers.gap.many', num(c.gaps.length))}` : ''}`;
    // Each chapter is folded: its line says who it holds, and the lines together are the menu of the page.
    return h`<details class="reign-ch" data-c="${slug}"><summary><span class="n">${ch.n}</span> <h2 id="c-${slug}">${ch.label}</h2> <span class="y">${cap(chapterYears(ch))}</span> <span class="count">${
      all.size === 1 ? t('cal.rulers.one') : t('cal.rulers.many', num(all.size))}</span> <span class="says">${says}</span>${reignLine(c, ch)}</summary>
<div class="reign-in"><p class="to-ch"><a href="/${ch.id}/">${t('cal.rulers.read', ch.label)}</a></p>${dated}${undated}</div></details>`;
  });
  const lost = got.unplaced.length ? h`<details class="reign-ch"><summary><h2 id="c-none">${t('cal.rulers.unplaced')}</h2> <span class="count">${got.unplaced.length === 1 ? t('cal.rulers.one') : t('cal.rulers.many', num(got.unplaced.length))}</span></summary><div class="reign-in"><ul class="reigns">${got.unplaced.map((x) => (ruleYears(x) ? datedRow(x) : undatedRow(x)))}</ul></div></details>` : '';
  const rows = counted.size;
  const url = '/time/rulers/';
  const body = h`<div class="list-page cal rulers">${crumbs([['/time/', 'Time']])}
<header class="list-head"><h1>${t('cal.rulers.title')}</h1><p class="list-count">${t('cal.rulers.count', num(rows), store.chapters.length)}</p>
<p class="lede">${t('cal.rulers.lede', country)}</p></header>
<p class="cal-note">${t('cal.rulers.key')}</p>
<div class="reign-chs" data-fold="${t('cal.rulers.open')}|${t('cal.rulers.close')}">${sections}${lost}</div>
<section class="reign-how" aria-labelledby="h-how"><h2 id="h-how">${t('cal.rulers.how')}</h2><p>${t('cal.rulers.rule1')}</p><p>${t('cal.rulers.rule2')}</p><p>${t('cal.rulers.rule3', num(rules.exclude.length))}</p></section></div>`;
  out.page(url, page(store, { url, title: t('cal.rulers.title'), desc: t('cal.rulers.lede', country), hall: 'time', layout: 'p-list', head: TIME_CSS, scripts: ['/assets/fold.js'] }, body));
  return { pages: 1, rows, gaps };
}

/** The records that "Surprise me" can lead to. A sample build makes their pages too, so that no visitor of it meets a 404. */
export function surprises(store: Store): R[] {
  const usable = (r: R) => thumb(store, r) !== '' && store.schema.classes[r.cls]?.page === true;
  const hasText = (r: R) => existsSync(join(ROOT, 'content', 'en', `${r.id}.md`));
  return surpriseList(store.byId.values(), usable, hasText);
}

function surprisePage(store: Store, out: Out): { pages: number; count: number } {
  const list = surprises(store);
  const url = '/surprise/';
  const body = h`<div class="list-page cal">${crumbs([])}
<header class="list-head"><h1>${t('cal.surprise.title')}</h1><p class="list-count">${t('cal.surprise.count', num(list.length))}</p>
<p class="lede">${t('cal.surprise.lede')}</p></header>
${list.length ? h`<div data-surprise>${cards(store, list.slice().sort(byTime), { pic: true })}</div>` : h`<p>${t('cal.surprise.none')}</p>`}</div>`;
  out.page(url, page(store, { url, title: t('cal.surprise.title'), desc: t('cal.surprise.desc'), layout: 'p-list', scripts: ['/assets/surprise.js'] }, body));
  return { pages: 1, count: list.length };
}

/** All pages of the calendar. Returns the count of pages written. */
export function calendarPages(store: Store, out: Out): number {
  const { cal, years, centuries } = indexOf(store);
  const c = centuryPages(store, out);
  const y = yearPages(store, out);
  const d = dayPages(store, out);
  const r = rulersPage(store, out);
  const s = surprisePage(store, out);
  const withRecord = allDays().filter(([m, dd]) => cal.days.has(dayKey(m, dd))).length;
  console.log(`calendar: ${centuries.length} centuries, ${years.length} years, ${withRecord} of 366 days with a record, ${c + y - centuries.length - years.length - 1} list pages, ` +
    `${r.rows} rulers and ${r.gaps} gaps, ${s.count} pages to surprise, ${cal.late.length} records with a date in the future left out`);
  for (const late of cal.late.slice(0, 20)) console.log(`  date in the future: ${late.id} (${whenWords(late)})`);
  return c + y + d + r.pages + s.pages;
}
