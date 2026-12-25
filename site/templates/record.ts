// The page of one record. The order of the parts is the reading order of docs/engineering/02, section 4c.
import { calendarLink } from './calendar.ts';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { Fact, Src } from '../../tools/ingest/lib/types.ts';
import { officeWords } from '../lib/calendar.ts';
import { bounded, date, dayWords, hijriYears, isBound } from '../lib/dates.ts';
import { IM_VERSIONS } from '../../tools/ingest/lib/im-version.ts';
import { h, join as joinParts, num, raw, type Raw } from '../lib/html.ts';
import { licenceOf } from '../lib/licence.ts';
import { placeMapOf } from '../lib/placemap.ts';
import { accountSection, locWords, Notes, opensWith, plain, stripCites } from '../lib/prose.ts';
import { volumeAndPage } from '../lib/scan.ts';
import { byImportance, byName, type R, type Store } from '../lib/store.ts';
import { hasString, t } from '../lib/strings.ts';
import { partsOf } from '../lib/texts.ts';
import { listWay } from '../lib/ways.ts';
import { citedName, fullName } from '../lib/titles.ts';
import { cards, citeLine, countHead, crumbs, figure, foreign, kindLabel, langName, link, notShownNotice, keptBy, picturesOf, years } from './parts.ts';
import { exploreLink } from './connections.ts';
import { exhibitSection } from './exhibit.ts';
import { earlySection, thenNowSection } from './early.ts';
import { thenAndNow } from '../lib/early.ts';
import { filmSection } from './av.ts';
import { librarySection } from './library.ts';
import { modelSection } from './model.ts';
import { mosquesSection, nearbySection } from './nearby.ts';
import { mapLinks, placeMap } from './placemap.ts';
import { cardOf, page } from './shell.ts';
import { recordExtras } from './signs.ts';
import { originsLink } from './origins.ts';
import { visitLink } from './visit.ts';
import { movedNote, villageSection } from './village.ts';

/** How many related records a group shows on the record page before it links to its own list. */
export const GROUP_CAP = 12;
/** How many pictures the gallery of a record page shows after the lead picture. */
export const GALLERY_CAP = 11;
/** How many districts a governorate page shows, and how many places a district page shows. */
export const UNIT_CAP = 150;

const slugOf = (id: string) => id.slice(id.indexOf('/') + 1);
const sentence = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// Where the list of all records of a class is, and what the hall calls it.
export const CLASS_INDEX: Record<string, string> = {
  person: '/people/all/', group: '/people/groups/', place: '/places/all/', monument: '/places/monuments/',
  object: '/collection/all/', holder: '/collection/holders/', state: '/time/states/', event: '/time/events/',
  work: '/writing/works/', source: '/writing/library/', sign: '/writing/signs/', topic: '/life/subjects/',
  deity: '/life/deities/', story: '/stories/', period: '/time/', reach: '/places/',
};

export type Group = {
  key: string; title: string; list: R[];
  /** The doubt of the source about a connection, by the id of the other record: "possibly", "said to be". */
  cert: Map<string, string>;
  /** How many records the page shows, when not GROUP_CAP. */
  cap?: number;
};

/** The related records of a record, in groups: its own edges first, then the edges that point to it. */
/** Links whose name says already what stands at the other end. */
const ALONE = new Set(['born_in', 'died_in', 'buried_in', 'lived_in', 'worked_in', 'travelled_to', 'educated_at', 'occurred_at', 'near', 'found_at', 'made_in', 'ruler_of', 'member_of']);
/** The order of the groups on the page of a place, by the class of what they hold. */
const PLACE_ORDER = ['monument', 'object', 'person', 'event', 'place', 'holder', 'group', 'work', 'state', 'topic'];

export function connections(store: Store, r: R): Group[] {
  const groups = new Map<string, Group>();
  const add = (key: string, title: string, id: string, cert?: unknown) => {
    const x = store.byId.get(id);
    if (!x || x.cls === 'media' || x.cls === 'period' || x.cls === 'reach') return;
    let g = groups.get(key);
    // "Spouse" reads the same in both directions, and "Written by" is the other side of "author of": one list.
    g ??= [...groups.values()].find((o) => o.title === title);
    if (!g) { g = { key, title, list: [], cert: new Map() }; groups.set(key, g); }
    // Two statements of one connection: the one without a doubt counts.
    if (!g.list.includes(x)) { g.list.push(x); if (typeof cert === 'string') g.cert.set(id, cert); }
    else if (typeof cert !== 'string') g.cert.delete(id);
  };
  for (const e of r.rel ?? []) {
    const p = store.schema.predicates[e[0]];
    if (p) add(`o-${e[0]}`, p.out, e[1], e[2]?.cert);
  }
  for (const e of r.inb) {
    const p = store.schema.predicates[e[0]];
    if (!p) continue;
    const x = store.byId.get(e[1]);
    if (!x) continue;
    // An edge that reads the same in both directions (two places with a like name beside each other): one list.
    if (p.sym) { add(`o-${e[0]}`, p.out, e[1]); continue; }
    // A governorate lists its districts, and a district its cities, towns, villages and quarters, in full.
    if (r.cls === 'place' && x.cls === 'place' && (e[0] === 'located_in' || e[0] === 'part_of') && (r.kind === 'governorate' || r.kind === 'district')) {
      if (x.kind === 'district') add('i-districts', t('rec.group.districts'), e[1]);
      else if (r.kind === 'district') add('i-unit-places', t('rec.group.unitPlaces'), e[1]);
      else add('i-gov-places', t('rec.group.govPlaces'), e[1]);
      continue;
    }
    // A place or a holder gathers many kinds of record; name the group by what the records are.
    const many = r.cls === 'place' || r.cls === 'holder' || r.cls === 'state' || r.cls === 'topic';
    const plural = store.schema.classes[x.cls]?.plural ?? x.cls;
    // "Monuments and sites here" on the page of a place; "Born here" needs no "people" after it.
    const title = !many ? p.in : r.cls === 'place' && e[0] === 'located_in' ? t('rec.group.here', sentence(plural)) : ALONE.has(e[0]) ? p.in : `${p.in}: ${plural}`;
    add(`i-${e[0]}${many ? '-' + x.cls : ''}`, title, e[1], e[2]?.cert);
  }
  const out = [...groups.values()];
  for (const g of out) {
    if (g.key === 'i-districts' || g.key === 'i-unit-places') { g.cap = UNIT_CAP; g.list.sort(g.key === 'i-districts' ? byName : byImportance); }
    else g.list.sort(byImportance);
  }
  // The units of a governorate or a district come first: they are what the visitor of such a page looks for.
  // On the page of a place follow the monuments, the finds, the people and the events; what holds the place comes last.
  const first = (g: Group) => (g.key === 'i-districts' ? 0 : g.key === 'i-unit-places' || g.key === 'i-gov-places' ? 1
    : r.cls !== 'place' ? 2 : g.key.startsWith('o-') ? 20 : 2 + ((PLACE_ORDER.indexOf(g.key.split('-').pop()!) + 1) || 12));
  out.sort((a, b) => first(a) - first(b));
  return out;
}

export function groupSlug(key: string): string {
  return key.replace(/_/g, '-');
}

function factRows(store: Store, r: R, notes: Notes, mapped: boolean): Raw[] {
  const rows: Raw[] = [];
  const mark = (s?: number) => (r.src[s ?? 0] ? notes.mark(r.src[s ?? 0]) : '');
  const row = (k: string, v: Raw | string, m: Raw | '' = '') => rows.push(h`<div><dt>${k}</dt><dd>${v}${m}</dd></div>`);
  // A century or a decade has no Hijri year of its own, so none is worked out from it.
  const hijri = ({ y, m, d, p }: NonNullable<R['start']>) => {
    if (p === 'century' || p === 'millennium' || p === 'decade') return '';
    const c = r.chapter ? store.chapters.find((x) => x.id === r.chapter) : undefined;
    const hy = c && c.n >= 13 && c.n <= 22 ? hijriYears(y, p === 'day' || p === 'month' ? m : undefined, p === 'day' ? d : undefined) : null;
    return hy ? h` <span class="derived">${t('rec.hijri', hy)}</span>` : '';
  };
  const dated = (key: string, d: NonNullable<R['start']>) =>
    row(t(key), h`${bounded(date(d), d.note)}${d.cal === 'julian' && d.p === 'day' ? ' (Julian calendar)' : ''}${hijri(d)}${d.note && !isBound(d) ? h` <span class="derived">${d.note}</span>` : ''}${calendarLink(store, r, d)}`, mark(d.s));
  if (r.cls === 'person') {
    if (r.start) dated('rec.born', r.start);
    if (r.end) dated('rec.died', r.end);
  } else if (r.cls !== 'period') {
    if (r.start && r.end) { dated('rec.from', r.start); dated('rec.until', r.end); }
    else if (r.start) dated('rec.dated', r.start);
    else if (r.end) dated(isBound(r.end) ? 'rec.dated' : 'rec.until', r.end);
  }
  // Facts with the same key share a row.
  const byKey = new Map<string, Fact[]>();
  for (const f of r.facts ?? []) {
    if (f.k === 'website' || f.k === 'note') continue;
    // A height is a fact of sport. For a person of long ago the source took it from the mummy, and does not say so.
    if (f.k === 'height' && r.cls === 'person' && (r.end ?? r.start ?? { y: 2000 }).y < 1850) continue;
    const l = byKey.get(f.k);
    if (l) l.push(f); else byKey.set(f.k, [f]);
  }
  for (const [k, list] of byKey) {
    const values = list.map((f) => {
      const v = typeof f.v === 'number' ? num(f.v) : f.v;
      const at = f.at ? ` (${f.at.replace(/^(-?\d+)\/(-?\d+)$/, '$1–$2').replace(/^(-?\d+)\/$/, 'from $1').replace(/^\/(-?\d+)$/, 'until $1')})` : '';
      return `${v}${f.u ? ' ' + f.u : ''}${at}`;
    });
    row(sentence(k), values.join('; '), mark(list[0].s));
  }
  // The offices that the record gives with a date, each with the source of the statement. The connections below
  // name the same offices without their years.
  const offices = (r.rel ?? []).filter((e) => e[0] === 'held_office' && store.byId.has(e[1]) && officeWords(e[2]));
  if (offices.length) {
    row(t('rec.offices'), joinParts(offices.map((e) => h`${link(store.byId.get(e[1])!)}, ${officeWords(e[2])}${mark(typeof e[2]?.s === 'number' ? e[2].s : undefined)}`), '; '));
  }
  const note = r.facts?.find((f) => f.k === 'note');
  if (note) row('Note', String(note.v), mark(note.s));
  const site = r.facts?.find((f) => f.k === 'website');
  if (site) row('Website', h`<a href="${String(site.v)}" rel="external">${String(site.v).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>`, mark(site.s));
  if (r.geo) {
    const [la, lo] = r.geo;
    const text = `${Math.abs(la).toFixed(4)}° ${la >= 0 ? 'N' : 'S'}, ${Math.abs(lo).toFixed(4)}° ${lo >= 0 ? 'E' : 'W'}`;
    // What kind of point it is, said plainly: the centre of a unit, a rough position, or a point that does not agree with the stated unit.
    const kindOfPoint = r.flags?.includes('doubtful-position') ? t('rec.geo.doubt') : r.flags?.includes('rough-position') ? t('rec.geo.rough') : r.geop === 'centroid' ? t('rec.geo.centroid') : '';
    // The links to larger maps stand under the locator map; a record without one has them here.
    row(t('rec.coords'), h`${text}${mapped ? '' : h` ${mapLinks(la, lo, r.cls === 'place' || r.cls === 'monument')}`}${
      kindOfPoint ? h` <span class="derived">${kindOfPoint}</span>` : ''}`, mark(typeof r.x?.gs === 'number' ? r.x.gs : undefined));
  }
  if (r.rk !== undefined && (r.cls === 'place' || r.cls === 'monument')) {
    const branch = r.rb === 'rosetta' || r.rb === 'damietta' ? `, ${t(`rec.river.${r.rb}`)}` : '';
    const where = r.ro !== undefined && r.ro >= 1 ? t('rec.river.off', num(Math.round(r.ro))) : t('rec.river.at');
    row(t('rec.river'), h`${t('rec.river.km', num(Math.round(r.rk)))}${branch}; ${where} <span class="derived">${t('rec.river.how')}</span>`);
  }
  if (r.cls === 'place' && r.kind === 'district' && typeof r.x?.type === 'string' && hasString(`rec.dtype.${r.x.type}`)) {
    row(t('rec.dtype'), t(`rec.dtype.${r.x.type}`), mark());
  }
  if (r.flags?.includes('snapped')) row(t('rec.note'), t('rec.flag.snapped'));
  // A dataset or a collection that the museum takes data from: its licence, the exact one where the museum has read it.
  if (r.cls === 'source' && (r.kind === 'dataset' || r.kind === 'museum-collection')) {
    const lic = licenceOf(store, r);
    if (lic) row(t('rec.licence'), lic.url ? h`<a href="${lic.url}" rel="license external">${lic.label}</a>` : lic.label);
  }
  return rows;
}

function namePlate(r: R): Raw | '' {
  const names = r.names ?? [];
  if (!names.length && !r.flags?.includes('romanised')) return '';
  const main = names.filter((n) => n.type !== 'variant');
  const variants = names.filter((n) => n.type === 'variant' && n.lang === 'en').map((n) => n.t);
  // Spellings in Latin letters: the source does not state the language, or it is a transliteration.
  const latin = names.filter((n) => n.type === 'variant' && n.lang !== 'en' && /-Latn$/.test(n.lang));
  const variantsOther = names.filter((n) => n.type === 'variant' && n.lang !== 'en' && !/-Latn$/.test(n.lang));
  // A city has twenty ancient names: the names in use stand in the plate, and the older ones open under it.
  const old = main.filter((n) => n.type === 'ancient');
  const folded = main.length > 6 && old.length > 3 ? old : [];
  const item = (n: (typeof main)[number]) => {
    const typeKey = n.type ? `rec.name.${n.type}` : '';
    const what = joinParts([langName(n.lang), n.type && n.type !== 'native' ? t(typeKey) : ''], ', ');
    return h`<li>${foreign(n.t, n.lang)} <span class="lg">${what}</span></li>`;
  };
  const items = main.filter((n) => !folded.includes(n)).map(item);
  return h`<div class="plate">${items.length ? h`<ul class="plate-names">${items}</ul>` : ''}${
    folded.length ? h`<details class="more-names"><summary>${t('rec.names.old', num(folded.length))}</summary><ul class="plate-names">${folded.map(item)}</ul></details>` : ''}${
    variants.length ? h`<p class="variants">${sentence(t('rec.name.variant'))}: ${variants.join(', ')}</p>` : ''}${
    latin.length ? h`<p class="variants">${t('rec.name.latin')}: ${joinParts(latin.map((n) => foreign(n.t, n.lang)), ', ')}</p>` : ''}${
    variantsOther.length ? h`<p class="variants">${joinParts(variantsOther.map((n) => foreign(n.t, n.lang)), ', ')}</p>` : ''}${
    r.flags?.includes('romanised') ? h`<p class="variants note-own">${t('rec.flag.romanised')}</p>` : ''}${
    r.x?.listNote === true && typeof r.x?.arList === 'string'
      ? h`<p class="variants note-own">${t('rec.listNote.a')} ${foreign(r.x.arList as string, 'ar')}. ${t('rec.listNote.b')}${r.flags?.includes('ar-spaced') ? ` ${t('rec.flag.arSpaced.b')}` : ''}</p>`
      : r.flags?.includes('ar-spaced') && typeof r.x?.arList === 'string' ? h`<p class="variants note-own">${t('rec.flag.arSpaced.a')} ${foreign(r.x.arList as string, 'ar')}. ${t('rec.flag.arSpaced.b')}</p>` : ''}</div>`;
}

/** The day on which a source was read, or the version of islam.museum that a record was copied from. */
function readWords(at?: string): Raw | '' {
  if (!at) return '';
  const version = IM_VERSIONS[at];
  return h` <span class="derived">(${version ? t('src.version', dayWords(version)) : t('src.read', dayWords(at))})</span>`;
}

/** The numbered sources of a page, one list item for each: the name, the place in it, and the link to it. */
export function sourceItems(store: Store, notes: Notes): Raw[] {
  return notes.list.map((s: Src, i) => {
    const rec = store.byId.get(s.id);
    const name = rec ? link(rec) : s.id.replace(/^source\//, '');
    return h`<li id="src-${i + 1}">${name}${s.loc ? h`, <span class="loc">${volumeAndPage(s.loc) ? locWords(s.loc) : s.loc}</span>` : ''}${s.note ? h`. ${s.note}` : ''}${
      s.url ? h`. <a href="${s.url}" rel="external">See it at the source</a>` : ''}${readWords(s.at)}</li>`;
  });
}

function sourcesSection(store: Store, r: R, notes: Notes): Raw {
  // Every source of the record is listed, used by a mark or not.
  for (const s of r.src) notes.add(s);
  const items = sourceItems(store, notes);
  return h`<section class="sources" aria-labelledby="h-sources"><h2 id="h-sources">${t('rec.sources')}</h2>
<p>${t('rec.sources.intro')}</p><ol class="src-list">${items}</ol>
<h3>${t('rec.cite')}</h3>${citeLine(store, citedName(store, r), r.url)}</section>`;
}

function identifiers(r: R): Raw | '' {
  const ext = r.ext ?? {};
  const rows: Raw[] = [];
  const add = (label: string, href: string, text: string) => rows.push(h`<li>${label}: <a href="${href}" rel="external">${text}</a></li>`);
  if (ext.wikidata) add('Wikidata', `https://www.wikidata.org/wiki/${ext.wikidata}`, ext.wikidata);
  if (ext.enwiki) add('Wikipedia (English)', `https://en.wikipedia.org/wiki/${encodeURIComponent(ext.enwiki.replace(/ /g, '_'))}`, ext.enwiki);
  if (ext.arwiki) rows.push(h`<li>Wikipedia (Arabic): <a href="https://ar.wikipedia.org/wiki/${encodeURIComponent(ext.arwiki.replace(/ /g, '_'))}" rel="external">${foreign(ext.arwiki, 'ar')}</a></li>`);
  if (ext.pleiades) add('Pleiades', `https://pleiades.stoa.org/places/${ext.pleiades}`, ext.pleiades);
  if (ext.geonames) add('GeoNames', `https://www.geonames.org/${ext.geonames}`, ext.geonames);
  if (ext.viaf) add('VIAF', `https://viaf.org/viaf/${ext.viaf}`, ext.viaf);
  if (ext.whs) add('UNESCO World Heritage', `https://whc.unesco.org/en/list/${ext.whs}`, ext.whs);
  if (ext.im && r.own !== 'im') add(t('rec.also'), `https://islam.museum/en/${ext.im}/`, ext.im);
  return rows.length ? h`<section class="ids"><h3>${t('rec.ids')}</h3><ul>${rows}</ul></section>` : '';
}

function compass(store: Store, r: R): Raw | '' {
  const nb = r.nb ?? {};
  const item = (key: 'e' | 'l' | 'u' | 'd', word: string, rel?: string) => {
    const x = nb[key] ? store.byId.get(nb[key]!) : undefined;
    return x ? h`<li class="go-${key}"><a href="${x.url}" data-go="${key}"${rel ? raw(` rel="${rel}"`) : ''}><span class="dir">${word}</span> <span class="to">${fullName(store, x)}</span></a></li>` : '';
  };
  const items = [item('e', t('compass.earlier'), 'prev'), item('l', t('compass.later'), 'next'),
    item('u', t('compass.upstream')), item('d', t('compass.downstream'))];
  if (items.some(Boolean)) return h`<nav class="compass" aria-label="${t('compass.label')}"><ul>${items}</ul></nav>`;
  // No neighbour in time and none on the River: the list that the record stands in.
  const index = CLASS_INDEX[r.cls];
  // The page of a sign has the signs before and after it at its head (signs.ts).
  if (!index || r.cls === 'sign') return '';
  const way = listWay(store, r, index);
  const step = (key: string, word: string, url: string, label: string, rel = '') =>
    h`<li class="go-${key}"><a href="${url}" data-go="${key}"${rel ? raw(` rel="${rel}"`) : ''}><span class="dir">${word}</span> <span class="to">${label}</span></a></li>`;
  return h`<nav class="compass" aria-label="${t('way.label')}"><ul>${way.prev ? step('e', t('way.prev'), way.prev.url, fullName(store, way.prev), 'prev') : ''}${
    way.next ? step('l', t('way.next'), way.next.url, fullName(store, way.next), 'next') : ''}${step('u', t(r.cls === 'place' && r.within?.length ? 'way.in' : 'way.list'), way.up.url, way.up.label)}</ul></nav>`;
}

const LD_TYPE: Record<string, string> = {
  person: 'Person', place: 'Place', monument: 'LandmarksOrHistoricalBuildings', object: 'VisualArtwork', event: 'Event',
  work: 'CreativeWork', group: 'Organization', holder: 'Museum', state: 'Thing', topic: 'Thing', deity: 'Thing',
  source: 'CreativeWork', story: 'Article', period: 'Thing', reach: 'Place', sign: 'Thing',
};

function jsonLd(store: Store, r: R, image: string | undefined): Raw {
  const o: Record<string, unknown> = {
    '@context': 'https://schema.org', '@type': LD_TYPE[r.cls] ?? 'Thing', name: r.label,
    url: `${store.site.origin}${r.url}`,
  };
  if (r.desc) o.description = stripCites(r.desc);
  if (image) o.image = `${store.site.origin}${cardOf(image)}`;
  const alt = (r.names ?? []).map((n) => n.t);
  if (alt.length) o.alternateName = alt;
  const same: string[] = [];
  if (r.ext?.wikidata) same.push(`https://www.wikidata.org/wiki/${r.ext.wikidata}`);
  if (r.own === 'im' && r.ext?.im) same.push(`https://islam.museum/en/${r.ext.im}/`);
  if (same.length) o.sameAs = same;
  const holder = r.within?.length ? store.byId.get(r.within[r.within.length - 1]) : undefined;
  if (holder) o.containedInPlace = { '@type': 'Place', name: holder.label, url: `${store.site.origin}${holder.url}` };
  if (r.geo && (r.cls === 'place' || r.cls === 'monument')) o.geo = { '@type': 'GeoCoordinates', latitude: r.geo[0], longitude: r.geo[1] };
  // The closing tag of a script can not appear in JSON text once "<" is escaped.
  return raw(`<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`);
}

/** The prose of a record: the museum's own account in content/, or the summary copied from islam.museum. */
function account(store: Store, r: R, notes: Notes): Raw | '' {
  const take = (html: string) => { store.texts.push({ url: r.url, title: r.label, kind: sentence(kindLabel(store, r)), parts: partsOf(html, 'h-account') }); };
  const rel = `content/en/${r.cls}/${r.slug}.md`;
  const file = join(ROOT, rel);
  if (existsSync(file)) {
    const cites = file.replace(/\.md$/, '.cites.json');
    return accountSection(readFileSync(file, 'utf8'), rel, notes, existsSync(cites) ? readFileSync(cites, 'utf8') : null, take);
  }
  const summary = typeof r.x?.summary === 'string' ? (r.x.summary as string) : '';
  if (summary && summary !== r.desc) {
    const html = plain(summary, notes);
    take(html.s);
    return h`<section class="account" aria-labelledby="h-account"><h2 id="h-account">${t('rec.account')}</h2>${html}</section>`;
  }
  return '';
}

export type RecordPage = { html: string; groups: Group[] };

/**
 * Credit for text and data that keep their own terms. A description that is the text of a source (`x.ds` is the
 * index of that source) is credited under the licence of the source. A record made from OpenStreetMap carries
 * the credit that the ODbL asks for.
 */
function descCredit(store: Store, r: R, hidden: boolean): Raw | '' {
  const lines: Raw[] = [];
  const at = typeof r.x?.ds === 'number' ? r.x.ds : undefined;
  const source = at !== undefined && r.desc && !hidden && r.src[at] ? store.byId.get(r.src[at]!.id) : undefined;
  if (source) {
    const lic = licenceOf(store, source);
    const name = h`<a href="${source.url}">${source.label}</a>`;
    const licence = lic ? (lic.url ? h`<a href="${lic.url}" rel="license external">${lic.label}</a>` : h`${lic.label}`) : h``;
    if (lic) lines.push(h`<p class="credit">${raw(t('rec.desc.by', String(name), String(licence)))}</p>`);
  }
  if (r.src.some((x) => x.id === 'source/openstreetmap')) lines.push(h`<p class="credit">${t('rec.osm.credit')}</p>`);
  return lines.length ? h`${lines}` : '';
}

export function recordPage(store: Store, r: R): RecordPage {
  const notes = new Notes();
  const cls = store.schema.classes[r.cls];
  const hall = cls?.hall;
  const hallLabel = hall ? t(`nav.${hall}`) : '';
  const chapter = r.chapter ? store.byId.get(r.chapter) : undefined;
  const reach = r.reach ? store.byId.get(r.reach) : undefined;
  const kicker = joinParts([sentence(kindLabel(store, r)), reach ? h`<a href="${reach.url}">${reach.label}</a>` : '',
    chapter && r.cls !== 'period' ? h`<a href="${chapter.url}">${chapter.label}</a>` : ''], ' · ');
  const when = years(r);
  // The museum that holds an object, and its number there: many objects share a name.
  const kept = r.cls === 'object' ? keptBy(store, r) : '';
  // The hieroglyphs of a king's names, or the large sign of a sign page (site/templates/signs.ts).
  // The account comes first, so its sources have the first numbers.
  const body = account(store, r, notes);
  const extra = recordExtras(store, r, notes);
  const map = placeMapOf(store, r);
  const locator = map ? placeMap(map, r) : '';
  // The map of an object shows its findspot, so the links of its own position stay in the row "Position".
  const facts = factRows(store, r, notes, map !== null && !map.spots.some((m) => m.found));
  const groups: Group[] = [...connections(store, r), ...extra.groups.map((g) => ({ ...g, cert: new Map<string, string>() }))];
  // The pictures: the lead picture under the head, the others in the gallery. A person who is never shown has none.
  const pictures = picturesOf(r);
  const lead = pictures[0] ? figure(store, pictures[0], true, r) : '';
  // The photograph of "Then and now" stands beside its plate, so the gallery does not show it a second time.
  const now = r.cls === 'monument' || r.cls === 'place' ? thenAndNow(store, r)?.now.id : undefined;
  const more = pictures.slice(1).filter((m) => m !== now).slice(0, GALLERY_CAP).map((m) => figure(store, m, false, r));
  const desc = r.desc ? stripCites(r.desc) : '';
  // The line under the title is left out when the account opens with the same words.
  const repeated = desc !== '' && body !== '' && opensWith(String(body), desc);
  const ids = identifiers(r);

  const moved = movedNote(store, r, notes);
  const village = r.cls === 'place' ? villageSection(store, r, notes) : '';
  const conn = groups.map((g) => {
    const shown = g.list.slice(0, g.cap ?? GROUP_CAP);
    const rest = g.list.length - shown.length;
    return h`<section class="group">${countHead(3, g.title, g.list.length)}${cards(store, shown, { desc: false, from: r.id, cert: g.cert })}${
      rest > 0 ? h`<p class="more"><a href="${r.url}${groupSlug(g.key)}/">${t('rec.seeAll', num(g.list.length))}</a></p>` : ''}</section>`;
  });

  // The way back: the hall, then the list of the class, or for a place the units that hold it.
  const holders = (r.within ?? []).map((id) => store.byId.get(id)).filter((x): x is R => Boolean(x));
  const trail: [string, string][] = [
    ...(hall ? [[`/${hall}/`, hallLabel] as [string, string]] : []),
    ...(holders.length ? holders.map((x) => [x.url, x.label] as [string, string])
      : CLASS_INDEX[r.cls] && CLASS_INDEX[r.cls] !== `/${hall}/` ? [[CLASS_INDEX[r.cls], sentence(cls.plural) === hallLabel ? t('crumb.all', cls.plural) : sentence(cls.plural)] as [string, string]] : []),
  ];
  const main = h`<article class="rec rec-${r.cls}">
${crumbs(trail)}
<header class="rec-head">
<p class="kicker">${kicker}</p>
<h1>${r.label}</h1>
${kept ? h`<p class="rec-no">${kept}</p>` : ''}
${extra.top || namePlate(r)}
${when ? h`<p class="when">${when}</p>` : ''}
${desc && !repeated ? h`<p class="lede">${desc}</p>` : ''}
${descCredit(store, r, repeated)}
${visitLink(store, r)}${originsLink(r)}
${extra.head}
</header>
${exhibitSection(store, r)}
${lead}
${lead ? '' : notShownNotice(r.flags, r.src[0]?.url)}
${r.own === 'im' ? h`<aside class="notice kept"><h2>${t('rec.keptBy')}</h2><p>${t('rec.keptBy.text')} <a href="https://islam.museum/en/${r.ext?.im ?? r.id}/" rel="external">${t('rec.keptBy.link')}</a>.</p></aside>` : ''}
${moved}
<div class="rec-cols${locator || facts.length || ids ? '' : ' no-side'}">
${body ? h`<div class="rec-story">${body}</div>` : ''}
${locator || facts.length || ids ? h`<aside class="rec-side" aria-labelledby="h-glance"><h2 id="h-glance">${t('rec.atAGlance')}</h2>${locator}${facts.length ? h`<dl class="facts">${facts}</dl>` : ''}${ids}</aside>` : ''}
<div class="rec-main">
${extra.names}
${more.length ? h`<section class="gallery">${more}</section>` : ''}
${village}
${modelSection(store, r)}
${filmSection(store, r)}
${thenNowSection(store, r)}
${earlySection(store, r)}
${conn.length ? h`<section class="conn" aria-labelledby="h-conn"><h2 id="h-conn">${t('rec.connections')}</h2>${conn}${exploreLink(r)}</section>` : ''}
${extra.main}
${nearbySection(store, r)}
${mosquesSection(store, r)}
${librarySection(store, r.id)}
</div></div>
${compass(store, r)}
${sourcesSection(store, r, notes)}
</article>`;

  const leadMedia = pictures[0] ? store.byId.get(pictures[0]) : undefined;
  const image = leadMedia?.file && !leadMedia.flags?.length
    ? `/media/${leadMedia.file.base}-${leadMedia.file.w.find((w) => w >= 960) ?? leadMedia.file.w[leadMedia.file.w.length - 1]}.${leadMedia.file.fmt}` : undefined;
  const name = fullName(store, r);
  // A search engine shows this line under the title. An object says where it was found and who keeps it.
  const found = r.cls === 'object' ? r.rel?.find((e) => e[0] === 'found_at')?.[1] : undefined;
  const plainLine = `${sentence(kindLabel(store, r))}${found && store.byId.has(found) ? `, found at ${store.byId.get(found)!.label}` : ''}${when ? ', ' + when : ''}.`;
  const line = `${desc ? `${desc}${/[.!?…]$/.test(desc) ? '' : '.'}` : plainLine}${kept ? ` ${kept}.` : name !== r.label ? ` ${name}.` : ''}`;
  const html = page(store, {
    url: r.url, title: name, desc: line,
    chapter: r.chapter, reach: r.reach, hall, head: jsonLd(store, r, image), image, layout: 'p-record',
  }, main);
  return { html, groups };
}

export { slugOf };
