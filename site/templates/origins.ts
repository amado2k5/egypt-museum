// From here: for each governorate, who was born there, what was found there, and where those things are now.
// The page of a village or of a site lists its own people and finds. This one adds up all the places of a
// governorate, and it follows the finds to the museums that keep them.
import { h, num, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import { byImportance, byName, byTime, type R, type Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { governorateOf } from '../lib/where.ts';
import { listPages } from './lists.ts';
import { arabicName, cards, countHead, crumbs, foreign, hasThumb, link } from './parts.ts';
import { page } from './shell.ts';

export const originsUrl = (gov: R): string => `${gov.url}from-here/`;
export const ORIGINS_INDEX = '/places/from-here/';

export type Origins = {
  /** People born in the governorate. */
  people: R[];
  /** Objects found in the governorate. */
  finds: R[];
  /** The places where the finds were made, the richest first. */
  sites: { x: R; n: number }[];
  /** Who keeps the finds, the largest first. */
  keepers: { x: R; n: number }[];
  /** How many of the finds are kept in Egypt, as the records say. */
  inEgypt: number;
};

const add = <K>(m: Map<K, number>, k: K): void => { m.set(k, (m.get(k) ?? 0) + 1); };
const ranked = (m: Map<R, number>): { x: R; n: number }[] => [...m].map(([x, n]) => ({ x, n })).sort((a, b) => b.n - a.n || byName(a.x, b.x));

/**
 * Adds up births and finds. A person or an object counts once for a governorate, and an object whose record names
 * findspots in two governorates counts in neither: the source does not say which.
 */
export function originsByGovernorate(store: Store): Map<R, Origins> {
  const known = new Map<string, R | undefined>();
  const govOf = (id: string): R | undefined => {
    if (!known.has(id)) { const p = store.byId.get(id); known.set(id, p ? governorateOf(store, p) : undefined); }
    return known.get(id);
  };
  const ends = (r: R, rel: string): string[] => (r.rel ?? []).filter((e) => e[0] === rel).map((e) => e[1]);
  const only = (ids: string[]): R | undefined => { const s = new Set(ids.map(govOf).filter(Boolean)); return s.size === 1 ? [...s][0] : undefined; };
  const out = new Map<R, Origins>();
  const sites = new Map<R, Map<R, number>>();
  const keepers = new Map<R, Map<R, number>>();
  for (const g of store.byClass.get('place') ?? []) {
    if (g.kind !== 'governorate') continue;
    out.set(g, { people: [], finds: [], sites: [], keepers: [], inEgypt: 0 });
    sites.set(g, new Map());
    keepers.set(g, new Map());
  }
  for (const p of store.byClass.get('person') ?? []) { const g = only(ends(p, 'born_in')); if (g) out.get(g)?.people.push(p); }
  for (const o of store.byClass.get('object') ?? []) {
    const at = ends(o, 'found_at');
    const g = only(at);
    const here = g ? out.get(g) : undefined;
    if (!g || !here) continue;
    here.finds.push(o);
    // The narrowest findspot of the record: "Meidum" and not "Beni Suef Governorate".
    const site = at.map((id) => store.byId.get(id)).filter((x): x is R => Boolean(x) && govOf(x!.id) === g).sort((a, b) => (b.within?.length ?? 0) - (a.within?.length ?? 0))[0];
    if (site) add(sites.get(g)!, site);
    const keeper = store.byId.get(ends(o, 'held_by')[0] ?? '');
    if (keeper) {
      add(keepers.get(g)!, keeper);
      if (keeper.cls !== 'holder' || governorateOf(store, keeper)) here.inEgypt++;
    }
  }
  for (const [g, o] of out) { o.sites = ranked(sites.get(g)!); o.keepers = ranked(keepers.get(g)!); }
  return out;
}

/** The link to the page, for the page of a governorate. */
export function originsLink(r: R): Raw | '' {
  return r.cls === 'place' && r.kind === 'governorate' ? h`<p class="visit-link"><a href="${originsUrl(r)}">${t('from.link')}</a></p>` : '';
}

/** The best known of every chapter in turn, until there are enough: a row of pictures from one age would hide the others. */
export function acrossTime(store: Pick<Store, 'chapters'>, list: R[], many: number): R[] {
  const rows = store.chapters.map((c) => list.filter((r) => r.chapter === c.id).sort(byImportance)).filter((l) => l.length);
  rows.push(list.filter((r) => !r.chapter).sort(byImportance));
  const out: R[] = [];
  for (let i = 0; out.length < many && rows.some((l) => l.length > i); i++) for (const l of rows) if (l[i] && out.length < many) out.push(l[i]);
  return out.sort(byTime);
}

const PEOPLE = 48;
const PICTURES = 12;
const ROWS = 20;

/** The town of a museum, as its record says it: the fact "city", or the short description. */
function whereIs(x: R): string {
  const fact = (k: string) => x.facts?.find((f) => f.k === k)?.v;
  const city = fact('city');
  return typeof city === 'string' ? [city, fact('country')].filter((v) => typeof v === 'string').join(', ') : x.desc ?? '';
}

/** Rows with a bar: the longest bar is the largest number. The number stands beside the bar, so the bar is only a help for the eye. */
function bars(rows: { x: R; n: number }[], what: string, note: (x: R) => string): Raw {
  const most = rows[0]?.n ?? 1;
  return h`<table class="bars"><thead><tr><th scope="col">${what}</th><th scope="col">${t('from.number')}</th></tr></thead><tbody>${
    rows.slice(0, ROWS).map(({ x, n }) => h`<tr><th scope="row">${link(x)}${note(x) ? h` <span class="meta">${note(x)}</span>` : ''}</th><td><span class="n">${num(n)}</span><svg class="bar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect width="${Math.max(1, Math.round((n / most) * 100))}" height="4"/></svg></td></tr>`)}</tbody></table>${
    rows.length > ROWS ? h`<p class="more">${t('from.more', num(rows.length - ROWS))}</p>` : ''}`;
}

export function originsPages(store: Store, out: Out): number {
  const all = originsByGovernorate(store);
  const govs = [...all.keys()].sort(byName);
  const places: [string, string] = ['/places/', t('nav.places')];
  const index: [string, string] = [ORIGINS_INDEX, t('from.index.title')];
  let pages = 0;
  for (const g of govs) {
    const o = all.get(g)!;
    const url = originsUrl(g);
    const up: [string, string][] = [places, index, [g.url, g.label]];
    const people = o.people.slice().sort(byImportance);
    const best = people.slice(0, PEOPLE).sort(byTime);
    const shown = acrossTime(store, o.finds.filter((x) => hasThumb(store, x)), PICTURES);
    const title = t('from.title', g.label);
    const body = h`<article class="rec from-here">${crumbs(up)}
<header class="rec-head"><h1>${title}</h1><p class="lede">${t('from.lede')}</p></header>
<section aria-labelledby="h-people">${countHead(2, t('from.people'), people.length, 'h-people')}${
      people.length ? cards(store, best, { cls: 'tight' }) : h`<p>${t('from.people.none')}</p>`}${
      people.length > PEOPLE ? h`<p class="more"><a href="${url}people/">${t('from.people.all', num(people.length))}</a></p>` : ''}</section>
<section aria-labelledby="h-finds">${countHead(2, t('from.finds'), o.finds.length, 'h-finds')}${
      o.finds.length ? h`${shown.length ? cards(store, shown, { pic: true, desc: false }) : ''}${bars(o.sites, t('from.site'), () => '')}` : h`<p>${t('from.finds.none')}</p>`}</section>
${o.finds.length ? h`<section aria-labelledby="h-now">${countHead(2, t('from.now'), o.keepers.length, 'h-now')}<p>${
      o.inEgypt ? t('from.egypt', num(o.inEgypt), num(o.finds.length)) : t('from.egypt.none', num(o.finds.length))} ${t('from.limits')}</p>${bars(o.keepers, t('from.keeper'), whereIs)}</section>` : ''}
</article>`;
    out.page(url, page(store, { url, title, desc: t('from.desc', g.label), reach: g.reach, hall: 'places', layout: 'p-list' }, body));
    pages++;
    if (people.length > PEOPLE) {
      pages += listPages(store, out, { base: `${url}people/`, title: t('from.people.title', g.label), items: people.sort(byName), crumbs: [...up, [url, title]], hall: 'places', reach: g.reach });
    }
  }
  const total = govs.reduce((n, g) => n + all.get(g)!.finds.length, 0);
  const rows = govs.map((g) => ({ g, o: all.get(g)! })).sort((a, b) => b.o.finds.length - a.o.finds.length || byName(a.g, b.g));
  out.page(ORIGINS_INDEX, page(store, { url: ORIGINS_INDEX, title: t('from.index.title'), desc: t('from.index.desc'), hall: 'places', layout: 'p-list' },
    h`<article class="rec from-here">${crumbs([places])}<header class="rec-head"><h1>${t('from.index.title')}</h1><p class="lede">${t('from.index.lede', num(total))}</p></header>
<p>${t('from.limits')}</p>
<div class="table-wrap"><table><thead><tr><th scope="col">${t('from.gov')}</th><th scope="col">${t('from.people')}</th><th scope="col">${t('from.finds')}</th><th scope="col">${t('from.most')}</th></tr></thead><tbody>${
      rows.map(({ g, o }) => h`<tr><th scope="row"><a href="${originsUrl(g)}">${g.label}</a>${arabicName(g) ? h` ${foreign(arabicName(g)!, 'ar')}` : ''}</th><td>${num(o.people.length)}</td><td>${num(o.finds.length)}</td><td>${
        o.keepers[0] ? h`${link(o.keepers[0].x)} (${num(o.keepers[0].n)})` : '–'}</td></tr>`)}</tbody></table></div></article>`));
  return pages + 1;
}
