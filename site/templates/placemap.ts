// The locator map on the page of a record: Egypt, the Nile, the governorate and the place. It is an SVG that names
// one shared drawing, so it needs no script and takes few bytes. The words under it say the same as the picture.
import { FRAME } from '../lib/atlas.ts';
import { h, join as joinParts, raw, type Raw } from '../lib/html.ts';
import { MAP_FILE, MAP_H, MAP_W, type PlaceMap, type Spot } from '../lib/placemap.ts';
import type { R } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { atlasAt } from './atlas.ts';

/** "Minya Governorate (Middle Egypt)" */
const area = (s: Spot): string => (s.gov ? (s.reach ? t('pm.area', s.gov.label, s.reach.label) : s.gov.label) : '');

/** Where one spot is, without a full stop: "In Minya Governorate (Middle Egypt)". */
export function whereWords(m: PlaceMap['spots'][number]): string {
  const { spot, found, cert } = m;
  const at = area(spot);
  const outside = spot.notes.includes('abroad') ? t('pm.abroad') : spot.notes.includes('sea') ? t('pm.sea') : '';
  if (found) {
    const name = cert ? `${found.label} (${t('rec.cert', cert)})` : found.label;
    if (spot.gov === found) return t('pm.foundArea', cert ? `${at} (${t('rec.cert', cert)})` : at);
    return at ? t('pm.foundIn', name, at) : outside ? t('pm.foundOut', name, outside) : t('pm.found', name);
  }
  if (spot.mark === 'area' && !spot.notes.length) return at;
  if (outside) return spot.mark === 'about' ? `${t('pm.about')}, ${outside}` : outside.charAt(0).toUpperCase() + outside.slice(1);
  if (spot.mark === 'about') return at ? t('pm.aboutIn', at) : t('pm.about');
  return at ? t('pm.in', at) : t('pm.point');
}

/** All the words of the map: the places, then what the marks mean where a mark is not a plain dot. */
export function mapWords(map: PlaceMap): string {
  const list = map.spots.map(whereWords);
  const notes = new Set(map.spots.flatMap((m) => m.spot.notes).filter((n) => n !== 'abroad' && n !== 'sea').map((n) => t(`pm.note.${n}`)));
  // "near" is a word about the place, not a doubt.
  if (map.spots.some((m) => m.cert && m.cert !== 'near')) notes.add(t('pm.note.cert'));
  const first = list.length > 1 ? `${t('pm.several', list.length)} ${list.join('. ')}` : list[0]!;
  return [`${first}.`, ...notes].join(' ');
}

/** The two links to larger maps. The museum's own atlas comes first. */
export function mapLinks(lat: number, lon: number, own: boolean): Raw {
  const onAtlas = lat >= FRAME.south && lat <= FRAME.north && lon >= FRAME.west && lon <= FRAME.east;
  return joinParts([
    onAtlas ? h`<a href="${atlasAt(lat, lon)}">${t(own ? 'rec.onAtlas' : 'pm.onAtlas')}</a>` : '',
    h`<a class="ext" href="https://www.openstreetmap.org/?mlat=${lat}&amp;mlon=${lon}#map=13/${lat}/${lon}" rel="external">${t('rec.openMap')}</a>`,
  ], raw(' · '));
}

/** The figure of a record's map. */
export function placeMap(map: PlaceMap, r: R): Raw {
  const words = mapWords(map);
  const govs = [...new Set(map.spots.map((m) => m.spot.gov?.x?.gov as string | undefined).filter(Boolean))];
  const marks = map.spots.filter((m) => m.spot.at && m.spot.mark !== 'area').map(({ spot }) => {
    const [x, y] = spot.at!;
    return spot.mark === 'dot' ? h`<circle class="pm-dot" cx="${x}" cy="${y}" r="11"/>` : h`<circle class="pm-ring" cx="${x}" cy="${y}" r="20"/>`;
  });
  // On the atlas a place, a monument and the findspot of an object have a point of their own.
  const own = map.spots.some((m) => m.found) || r.cls === 'place' || r.cls === 'monument';
  return h`<figure class="pm"><svg viewBox="0 0 ${MAP_W} ${MAP_H}" role="img" aria-label="${t('pm.alt', words)}"><use href="${MAP_FILE}#egypt"/>${
    govs.map((g) => h`<use class="pm-gov" href="${MAP_FILE}#${g}"/>`)}${marks}</svg>
<figcaption><p>${words}</p><p>${mapLinks(map.lat, map.lon, own)}</p><p class="credit"><a href="/about/licences/#a-maps">${t('pm.credit')}</a></p></figcaption></figure>`;
}
