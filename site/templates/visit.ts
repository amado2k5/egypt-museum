// What to see in a governorate: one page for each, made to be printed and carried, and the page that lists them.
// The list holds the monuments, the ancient places and the museums that the records place in the governorate, by
// chapter of time. It says nothing about tickets or hours: it leads to the ministry's own site for that.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { h, num, type Raw } from '../lib/html.ts';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { Out } from '../lib/out.ts';
import { byImportance, byName, type R, type Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { governorateOf } from '../lib/where.ts';
import { arabicName, countHead, crumbs, foreign, kindLabel, link, years } from './parts.ts';
import { chapterYears, page } from './shell.ts';

/**
 * Kinds of monument that a visitor does not go to see, or can no longer see. They keep their own pages and lists.
 * A street or a square is a way to the sights: the mosques and the houses on it have records of their own.
 */
const NOT_A_SIGHT = new Set(['airport', 'port', 'stadium', 'railway-station', 'railway', 'street', 'square', 'mine', 'well', 'lost-building']);
/**
 * The kind `building` holds two sorts of record: gates, chapels and old houses, and the offices, hotels and flats
 * of today. A building begun in 1950 or later is one of the second sort, and so is one that its own record calls so.
 */
const OF_TODAY = 1950;
const DAILY_USE = /\b(skyscraper|hotel|shopping|retail|residential tower|consulate|ministry|bank|headquarters|health cent(?:er|re)|detoxification|megaproject|power plant|solar park|pipeline|railway station|metro station|building in africa)\b/i;
/**
 * Places that are sights in themselves, when they are among the better known records. Most of the other ancient
 * places are names in papyri and in old geographers, and the records do not say that anything can be seen there.
 */
const PLACE_KINDS = new Set(['ancient-place', 'ancient-city']);

export const visitUrl = (gov: R): string => `${gov.url}to-see/`;

const isDailyUse = (r: Pick<R, 'kind' | 'label' | 'desc' | 'start'>): boolean =>
  r.kind === 'building' && ((r.start?.y ?? 0) >= OF_TODAY || DAILY_USE.test(`${r.label} ${r.desc ?? ''}`));

/** True for a record that a visitor goes to see. Whether it is in Egypt is the question of `governorateOf`. */
export function isSight(r: Pick<R, 'cls' | 'kind' | 'imp' | 'label' | 'desc' | 'start'>): boolean {
  if (r.cls === 'holder') return r.kind === 'museum';
  if (r.cls === 'place') return PLACE_KINDS.has(r.kind) && (r.imp ?? 3) < 3;
  return r.cls === 'monument' && !NOT_A_SIGHT.has(r.kind) && !isDailyUse(r);
}

/** The ancient places of a governorate that are not in its list. */
function otherAncient(store: Store): Map<R, number> {
  const out = new Map<R, number>();
  for (const r of store.byClass.get('place') ?? []) {
    if (!PLACE_KINDS.has(r.kind) || isSight(r)) continue;
    const g = governorateOf(store, r);
    if (g) out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
}

/** Words of a record that say: nothing stands there for a visitor. */
const GONE = /\b(demolished|destroyed|now submerged|flooded by|now covered by|proposed)\b/i;
/**
 * True for a sight that is gone: its own record says so, or it is a bridge or a museum with an end date. The end of a
 * temple or of a town is the end of its use: its ruins can still be there.
 */
export function isGone(r: Pick<R, 'cls' | 'kind' | 'desc' | 'end'>): boolean {
  return GONE.test(r.desc ?? '') || (Boolean(r.end) && (r.kind === 'bridge' || r.cls === 'holder'));
}

export type ToSee = { first: Record<string, string[]>; gone: Record<string, string> };
let lists: ToSee | undefined;
/** The lists made by hand (schema/to-see.json): what to see first, and what a visitor cannot see. */
const toSee = (): ToSee => (lists ??= JSON.parse(readFileSync(join(ROOT, 'schema', 'to-see.json'), 'utf8')) as ToSee);

/**
 * What a guide would name first in a governorate, in the order of the list. A record that is not in the museum, or
 * that lies in another governorate, stops the build: a traveller would go to the wrong place.
 */
export function firstSights(store: Store, gov: R, list: string[] = toSee().first[gov.slug] ?? []): R[] {
  return list.map((id) => {
    const r = store.byId.get(id);
    if (!r) throw new Error(`schema/to-see.json: ${id} is not in the museum`);
    const g = governorateOf(store, r);
    // A long water such as the canal lies in more than one governorate: its record names them all.
    if (g !== gov && !(r.rel ?? []).some(([p, to]) => p === 'located_in' && to === gov.id)) throw new Error(`schema/to-see.json: ${id} lies in ${g?.id ?? 'no governorate'}, not in ${gov.id}`);
    return r;
  });
}

const found = new WeakMap<Store, Map<R, R[]>>();
/** The sights of every governorate that has one. */
export function sightsByGovernorate(store: Store): Map<R, R[]> {
  const known = found.get(store);
  if (known) return known;
  const out = new Map<R, R[]>();
  found.set(store, out);
  for (const cls of ['monument', 'place', 'holder']) {
    for (const r of store.byClass.get(cls) ?? []) {
      if (!isSight(r) || isGone(r) || toSee().gone[r.id]) continue;
      const g = governorateOf(store, r);
      if (!g) continue;
      const l = out.get(g);
      if (l) l.push(r); else out.set(g, [r]);
    }
  }
  return out;
}

/** The place nearest to the sight that the records name, below the governorate: "Markaz Esna". */
function nearest(store: Store, r: R, gov: R): Raw | '' {
  // The land outside the villages is a unit of the lists of districts, not a place that a visitor looks for.
  const near = [...(r.within ?? [])].reverse().map((id) => store.byId.get(id)).find((x) => x && x !== gov && x.x?.type !== 'outside');
  return near ? h` · ${link(near)}` : '';
}

function line(store: Store, r: R, gov: R): Raw {
  const ar = arabicName(r);
  const when = years(r);
  const site = r.facts?.find((f) => f.k === 'website')?.v;
  return h`<li>${link(r)}${ar ? h` ${foreign(ar, 'ar')}` : ''} <span class="meta">${kindLabel(store, r)}${when ? ` · ${when}` : ''}${nearest(store, r, gov)}${
    typeof site === 'string' ? h` · <a href="${site}" rel="external">${t('visit.site')}</a>` : ''}</span></li>`;
}

/** The link to the list, for the page of a governorate. */
export function visitLink(store: Store, r: R): Raw | '' {
  if (r.cls !== 'place' || r.kind !== 'governorate') return '';
  return h`<p class="visit-link"><a href="${visitUrl(r)}">${t('visit.link')}</a></p>`;
}

/** The governorates of a reach, each with the link to its list. */
export function governorateCards(store: Store, govs: R[]): Raw {
  const sights = sightsByGovernorate(store);
  return h`<ul class="cards">${govs.map((g) => h`<li class="card"><a href="${g.url}">${g.label}</a>${arabicName(g) ? h` ${foreign(arabicName(g)!, 'ar')}` : ''}<span class="meta"><a href="${visitUrl(g)}">${
    t('visit.here', num(sights.get(g)?.length ?? 0))}</a></span></li>`)}</ul>`;
}

export function visitPages(store: Store, out: Out): number {
  const sights = sightsByGovernorate(store);
  const others = otherAncient(store);
  const govs = (store.byClass.get('place') ?? []).filter((p) => p.kind === 'governorate').sort(byName);
  const places: [string, string] = ['/places/', t('nav.places')];
  for (const g of govs) {
    const all = (sights.get(g) ?? []).slice().sort(byImportance);
    const top = firstSights(store, g);
    const museums = all.filter((r) => r.cls === 'holder');
    const rest = all.filter((r) => r.cls !== 'holder');
    const sections: Raw[] = [];
    const section = (id: string, title: string, list: R[], when = '') => {
      if (list.length) sections.push(h`<section aria-labelledby="${id}">${countHead(2, title, list.length, id)}${when ? h`<p class="when">${when}</p>` : ''}<ul class="to-see">${list.map((r) => line(store, r, g))}</ul></section>`);
    };
    // One chapter after the other; then what has no date in the records, by its kind.
    for (const c of store.chapters) section(`h-${c.id.slice(7)}`, c.label, rest.filter((r) => r.chapter === c.id), chapterYears(c));
    section('h-museums', t('visit.museums'), museums);
    const undated = rest.filter((r) => !r.chapter);
    const kinds = [...new Set(undated.map((r) => r.kind))].sort();
    if (undated.length) {
      sections.push(h`<section aria-labelledby="h-undated">${countHead(2, t('visit.undated'), undated.length, 'h-undated')}<p>${t('visit.undated.note')}</p>${
        kinds.map((k) => {
          const list = undated.filter((r) => r.kind === k);
          const name = kindLabel(store, list[0], true);
          return h`${countHead(3, name.charAt(0).toUpperCase() + name.slice(1), list.length)}<ul class="to-see">${list.map((r) => line(store, r, g))}</ul>`;
        })}</section>`);
    }
    const title = t('visit.title', g.label);
    const body = h`<article class="rec visit">${crumbs([places, ['/places/to-see/', t('visit.index.title')], [g.url, g.label]])}
<header class="rec-head"><h1>${title}</h1><p class="lede">${t('visit.lede', num(all.length))}</p></header>
<aside class="notice"><p>${t('visit.note')} <a href="${store.site.visitor_site.url}" rel="external">${store.site.visitor_site.name}</a>.</p><p class="print-hint">${t('visit.print')}</p></aside>
${top.length ? h`<section aria-labelledby="h-first">${countHead(2, t('visit.first'), top.length, 'h-first')}<ul class="to-see">${top.map((r) => line(store, r, g))}</ul></section>` : ''}
${sections.length ? sections : h`<p>${t('visit.none')}</p>`}
${others.get(g) ? h`<p class="more">${t('visit.others', num(others.get(g)!))} <a href="${g.url}">${g.label}</a></p>` : ''}
<p class="from">${store.site.origin}${visitUrl(g)}</p></article>`;
    out.page(visitUrl(g), page(store, { url: visitUrl(g), title, desc: t('visit.desc', g.label), reach: g.reach, hall: 'places', layout: 'p-list' }, body));
  }
  const items = govs.map((g) => h`<li class="card"><a href="${visitUrl(g)}">${g.label}</a>${arabicName(g) ? h` ${foreign(arabicName(g)!, 'ar')}` : ''}<span class="meta">${t('visit.count', num(sights.get(g)?.length ?? 0))}</span></li>`);
  out.page('/places/to-see/', page(store, { url: '/places/to-see/', title: t('visit.index.title'), desc: t('visit.index.lede'), hall: 'places', layout: 'p-list' },
    h`<article class="rec">${crumbs([places])}<header class="rec-head"><h1>${t('visit.index.title')}</h1><p class="lede">${t('visit.index.lede')}</p></header><ul class="cards">${items}</ul></article>`));
  return govs.length + 1;
}
