// "Egypt at night", the picture of the home page: every place of the museum with a position is one light, and the
// valley, the Delta and the oases draw themselves. The picture is made from the records and from schema/geo at
// build time; nobody drew it. The lights stand in a static file, so the home page itself stays small.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { h, num, raw, type Raw } from './html.ts';
import type { R, Store } from './store.ts';
import { t } from './strings.ts';

export const NIGHT_FILE = 'egypt-night.svg';
const GEO = resolve(import.meta.dirname, '..', '..', 'schema', 'geo');

type Pt = [number, number];
type Frame = { w: number; h: number; at: (lon: number, lat: number) => Pt; inside: (lon: number, lat: number) => boolean };

const read = (f: string) => JSON.parse(readFileSync(join(GEO, f), 'utf8')) as { features: { geometry: { type: string; coordinates: any } }[] };
const rings = (f: string): Pt[][] => read(f).features.flatMap(({ geometry: g }) =>
  g.type === 'LineString' ? [g.coordinates as Pt[]] : g.type === 'Polygon' || g.type === 'MultiLineString' ? (g.coordinates as Pt[][]) : (g.coordinates as Pt[][][]).flat());

/** A plain projection that is right for a country of this size: degrees of longitude shortened by the middle latitude.
 *  `sea` leaves room for a name in the north. */
export function frameOf(outline: Pt[], pad = 0.12, scale = 100, sea = 0.35): Frame {
  const lons = outline.map((p) => p[0]), lats = outline.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...lons) - pad, Math.max(...lons) + pad, Math.min(...lats) - pad, Math.max(...lats) + pad + sea];
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180) * scale;
  return {
    w: Math.round((x1 - x0) * k), h: Math.round((y1 - y0) * scale),
    at: (lon, lat) => [Math.round((lon - x0) * k * 10) / 10, Math.round((y1 - lat) * scale * 10) / 10],
    inside: (lon, lat) => lon >= x0 && lon <= x1 && lat >= y0 && lat <= y1,
  };
}

const line = (f: Frame, pts: Pt[], close = false): string => {
  let last = '';
  const out: string[] = [];
  for (const [lon, lat] of pts) { const p = f.at(lon, lat).join(' '); if (p !== last) out.push(p); last = p; }
  return `M${out.join('L')}${close ? 'Z' : ''}`;
};

/** The places that shine (a record holds its position as latitude, longitude): every place inside the frame with a position that the museum does not doubt. */
export function lights(store: Store, f: Frame): R[] {
  return (store.byClass.get('place') ?? []).filter((r) => r.geo && f.inside(r.geo[1], r.geo[0]) && !(r.flags ?? []).includes('doubtful-position'));
}

/** The static picture. Lights that fall on one point are one dot; a city shines wider than a hamlet. */
export function nightSvg(store: Store, f: Frame, outline: Pt[]): string {
  const small = new Set<string>(), large = new Set<string>();
  for (const r of lights(store, f)) (['city', 'governorate'].includes(r.kind) ? large : small).add(f.at(r.geo![1], r.geo![0]).map((v) => Math.round(v * 2) / 2).join(' '));
  const dots = (set: Set<string>) => [...set].sort().map((p) => `M${p}h0`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f.w} ${f.h}"><rect width="${f.w}" height="${f.h}" fill="#0b0a10"/>` +
    `<path d="${line(f, outline, true)}" fill="#14121c" stroke="#3a3550" stroke-width="1.5"/>` +
    `<path d="${rings('water.json').map((p) => line(f, p)).join('')}" fill="#1d2a5c" stroke="#2f4386" stroke-width="1"/>` +
    `<path d="${rings('nile.json').map((p) => line(f, p)).join('')}" fill="none" stroke="#5f82e6" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<g fill="none" stroke-linecap="round"><path d="${dots(small)}" stroke="#f0c766" stroke-width="1.7" opacity=".8"/><path d="${dots(large)}" stroke="#ffe9b0" stroke-width="4.2"/></g></svg>\n`;
}

/** The picture on the home page, with the reaches of the River as doors. */
export function nightFigure(store: Store): { html: Raw; svg: string } {
  const outline = rings('egypt-outline.json')[0];
  const f = country();
  const n = lights(store, f).length;
  const doors = store.reaches.filter((r) => r.door).map((r) => {
    const [x, y] = f.at(...r.door!.at);
    const [tx, ty, anchor] = { left: [x - 16, y + 8, 'end'], right: [x + 16, y + 8, 'start'], top: [x, y - 78, 'middle'] }[r.door!.side] as [number, number, string];
    return h`<a href="/${r.id}/" tabindex="-1"><circle cx="${x}" cy="${y}" r="7"/><text x="${tx}" y="${ty}" text-anchor="${anchor}">${r.short}</text></a>`;
  });
  // The doors repeat the list of the River below the picture, so a screen reader and the Tab key skip them.
  const html = h`<figure class="night"><img src="/${NIGHT_FILE}" width="${f.w}" height="${f.h}" alt="${t('home.night.alt')}" fetchpriority="high"><svg class="night-doors" viewBox="0 0 ${f.w} ${f.h}" aria-hidden="true" focusable="false">${doors}</svg>
<figcaption>${t('home.night.caption', num(n))} <a href="/about/licences/">${t('home.night.credit')}</a></figcaption></figure>`;
  return { html, svg: nightSvg(store, f, outline) };
}

let whole: Frame | undefined;
const country = (): Frame => (whole ??= frameOf(rings('egypt-outline.json')[0]));

export type Stop = { n: number; geo?: [number, number] };

/**
 * The stops of a story on the night picture. With `lit`, the map comes close to that stop and shows it large, with
 * the stops before it and after it: from slide to slide the map moves along the river. A list beside the map says
 * the same in words, so the drawing is hidden from a screen reader. Nothing when no stop lies on the map.
 */
export function routeMap(stops: Stop[], lit?: number): Raw | '' {
  const f = country();
  const on = stops.filter((s) => s.geo && f.inside(s.geo[1], s.geo[0])).map((s) => ({ n: s.n, at: f.at(s.geo![1], s.geo![0]) }));
  const here = on.find((s) => s.n === lit);
  if (!on.length || (lit !== undefined && !here)) return '';
  const [w, h2] = here ? [260, 200] : [f.w, f.h];
  const clamp = (v: number, max: number) => Math.round(Math.max(0, Math.min(max, v)) * 10) / 10;
  const box = here ? `${clamp(here.at[0] - w / 2, f.w - w)} ${clamp(here.at[1] - h2 / 2, f.h - h2)} ${w} ${h2}` : `0 0 ${w} ${h2}`;
  const r = here ? 2.6 : 7;
  const marks = [...on.filter((s) => s !== here), ...(here ? [here] : [])].map((s) => `<circle class="${s === here ? 'here' : 'stop'}" cx="${s.at[0]}" cy="${s.at[1]}" r="${s === here ? r * 2 : r}"/>`).join('');
  const way = on.length > 1 ? `<path class="way" d="M${on.map((s) => s.at.join(' ')).join('L')}"/>` : '';
  return h`<figure class="route"><svg viewBox="${box}" width="${w}" height="${h2}" aria-hidden="true" focusable="false">${raw(`<image href="/${NIGHT_FILE}" width="${f.w}" height="${f.h}"/>${way}${marks}`)}</svg><figcaption>${t('story.map')}</figcaption></figure>`;
}
