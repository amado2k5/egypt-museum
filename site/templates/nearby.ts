// The sections "Nearby" and "Mosques" of the page of a village, a town, a quarter or a monument.
import { h, num, type Raw } from '../lib/html.ts';
import { nearbyOf, type Near } from '../lib/nearby.ts';
import type { R, Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { arabicName, countHead, foreign, kindLabel, link } from './parts.ts';

/** More mosques than this, and the rest stand in a part that the visitor opens. */
const OPEN_MOST = 12;

/** "350 m", "2.4 km", "12 km": no more exact than the points are. */
export function distance(km: number): string {
  if (km < 0.95) return t('near.m', String(Math.max(50, Math.round(km * 20) * 50)));
  return t('near.km', km < 9.95 ? String(Math.round(km * 10) / 10) : String(Math.round(km)));
}

function list(store: Store, items: Near[]): Raw {
  return h`<ul class="near">${items.map(({ r, km, dir }) => {
    const ar = arabicName(r);
    return h`<li>${link(r)}${ar ? h` ${foreign(ar, 'ar')}` : ''}<span class="meta">${kindLabel(store, r)} · ${distance(km)} ${t(`near.dir.${dir}`)}</span></li>`;
  })}</ul>`;
}

export function nearbySection(store: Store, r: R): Raw | '' {
  const { old, settled } = nearbyOf(store, r);
  if (!old.length && !settled.length) return '';
  return h`<section class="nearby" aria-labelledby="h-nearby"><h2 id="h-nearby">${t('near.title')}</h2>
${old.length ? h`<h3>${t('near.old')}</h3>${list(store, old)}` : ''}${settled.length ? h`<h3>${t('near.settled')}</h3>${list(store, settled)}` : ''}
<p class="library-note">${t('near.note')}</p></section>`;
}

export function mosquesSection(store: Store, r: R): Raw | '' {
  const all = store.mosques.get(r.id) ?? [];
  if (!all.length) return '';
  const item = ([name, , , q]: [string, number, number, string]) => h`<li><a href="https://www.wikidata.org/wiki/${q}" rel="external">${foreign(name, 'ar')}</a></li>`;
  const first = all.length > OPEN_MOST + 3 ? all.slice(0, OPEN_MOST) : all;
  const rest = all.slice(first.length);
  return h`<section class="mosques" aria-labelledby="h-mosques">${countHead(2, t('mosques.title'), all.length, 'h-mosques')}
<ul class="names-ar">${first.map(item)}</ul>${rest.length ? h`<details><summary>${t('mosques.more', num(rest.length))}</summary><ul class="names-ar">${rest.map(item)}</ul></details>` : ''}
<p class="library-note">${t('mosques.note')}</p></section>`;
}
