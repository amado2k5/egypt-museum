// The atlas page: the map of every place and monument with a point, on the museum's own basemap.
// Without JavaScript the page shows the governorates by reach, the same way into the places as the Places hall.
import { h, num, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import type { Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { crumbs } from './parts.ts';
import { page } from './shell.ts';

export const ATLAS_URL = '/places/atlas/';

/** The address of the atlas at one point: zoom, latitude, longitude. */
export const atlasAt = (lat: number, lon: number, zoom = 12) => `${ATLAS_URL}#${zoom}/${lat.toFixed(4)}/${lon.toFixed(4)}`;

function strings(): Record<string, string> {
  const keys = ['g.s', 'g.a', 'g.m', 'g.n', 'count', 'countZoom', 'countMost'];
  return Object.fromEntries(keys.map((k) => [k, t(`atlas.${k}`)]));
}

export function atlasPage(store: Store, out: Out, info: { points: number }, lists: Raw): number {
  const head = h`<link rel="stylesheet" href="/assets/vendor/leaflet.css"><link rel="stylesheet" href="/assets/atlas.css">`;
  const body = h`<div class="hall hall-places atlas-page">${crumbs([['/places/', t('atlas.crumb')]])}<header class="hall-head"><h1>${t('atlas.title')}</h1><p class="lede">${t('atlas.lede', num(info.points))}</p></header>
<div class="atlas" id="atlas" hidden data-index="/atlas/index.json" data-tiles-dark="/tiles/black-land.pmtiles" data-tiles-light="/tiles/papyrus.pmtiles" data-strings="${JSON.stringify(strings())}">
<div class="atlas-tools" id="atlas-tools" role="group" aria-label="${t('atlas.tools')}">${['s', 'a', 'm', 'n'].map((g) => h`<label for="atlas-g-${g}" class="atlas-g atlas-g-${g}"><input type="checkbox" id="atlas-g-${g}" checked><span class="dot" aria-hidden="true"></span> ${t(`atlas.g.${g}s`)}</label>`)}</div>
<div class="atlas-map" id="atlas-map" role="region" aria-label="${t('atlas.mapLabel')}"></div>
<p class="atlas-note" id="atlas-note" hidden>${t('atlas.noBase')}</p>
<p class="atlas-credit">${t('atlas.credit')} <a href="/about/licences/#a-maps">${t('atlas.creditMore')}</a></p>
<section aria-labelledby="h-inview"><h2 id="h-inview">${t('atlas.inView')}</h2><p class="atlas-count" id="atlas-count" aria-live="polite"></p><ul class="cards" id="atlas-list"></ul></section>
</div>
<section aria-labelledby="h-govs"><h2 id="h-govs">${t('atlas.lists')}</h2><p>${t('atlas.listsLede')}</p>${lists}</section></div>`;
  out.page(ATLAS_URL, page(store, { url: ATLAS_URL, title: t('atlas.title'), hall: 'places', desc: t('atlas.lede', num(info.points)), layout: 'p-hall', head, scripts: ['/assets/atlas.js'] }, body));
  return 1;
}
