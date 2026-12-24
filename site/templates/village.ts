// "History of the village": the older names of a place, the provinces and the district that it belonged to, and the
// village that it was separated from, as the books of the record say them (`x.units`, `x.origin`, names of the type
// "old"), with the event behind the name (`x.event`), its land and tax value in the register of 883 AH (`x.land`), its people in the censuses (`x.pop`) and the page
// of al-Khitat al-Tawfiqiyya that tells of it (`x.told`). After them stand the older places that lay on its land (`x.gone`). The order is the order of time, under the chapter of the museum that holds the date of each witness.
// Design: docs/engineering/08-places.md, "The history of the villages".
import { readFileSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import { commonEraYears, year } from '../lib/dates.ts';
import { honorify } from '../lib/honorific.ts';
import { esc, h, join, markScripts, num, raw, type Raw } from '../lib/html.ts';
import { locWords, type Notes } from '../lib/prose.ts';
import { scanAddress, type ScanVolume } from '../lib/scan.ts';
import type { R, Store } from '../lib/store.ts';
import { hasString, t } from '../lib/strings.ts';
import { CENSUS, districtOf1888, KHITAT, RAMZI, TUHFA, unitTables, witnessOf, type Count, type District, type Event, type Gone, type Land, type Origin, type Told, type Unit, type UnitTables, type Witness } from '../../tools/ingest/lib/villages.ts';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import type { Src } from '../../tools/ingest/lib/types.ts';
import { foreign } from './parts.ts';

/** When something was so: the year for the order, the words for the page, and the chapter where the book names it. */
type When = { y?: number; text?: string; in?: string };
type Item = { when: When; html: Raw };

let tables: UnitTables | undefined;

function whenOf(w: Witness): When {
  if (w.ah !== undefined) { const c = commonEraYears(w.ah); return { y: c.y, text: t('village.ah', w.ah, c.text), in: w.in }; }
  if (w.died !== undefined) { const c = commonEraYears(w.died); return { y: c.y, text: t('village.died', w.died, c.text), in: w.in }; }
  if (w.ce !== undefined) return { y: w.ce, text: year(w.ce), in: w.in };
  return { in: w.in };
}

/** The chapter that holds a year. Where two chapters overlap or meet, the one that began later. */
export function chapterOfYear(chapters: Store['chapters'], y: number): string | undefined {
  let best: Store['chapters'][number] | undefined;
  for (const c of chapters) if (c.start <= y && y <= (c.end ?? Infinity) && (!best || c.start > best.start)) best = c;
  return best?.id;
}

/** The section, or nothing for a place that no such book tells of. */
export function villageSection(store: Store, r: R, notes: Notes): Raw | '' {
  const units = (r.x?.units ?? []) as Unit[];
  const origin = r.x?.origin as Origin | undefined;
  const old = (r.names ?? []).filter((n) => n.type === 'old');
  const land = (r.x?.land ?? []) as Land[];
  const counts = (r.x?.pop ?? []) as Count[];
  const told = (r.x?.told ?? []) as Told[];
  const events = (r.x?.event ?? []) as Event[];
  const gone = (r.x?.gone ?? []) as Gone[];
  if (![events, units, old, land, counts, told, gone].some((l) => l.length) && !origin) return '';
  const table = (tables ??= unitTables());
  const pages = new Map<string, Src>();
  const scan = (src: Src): string | undefined => src.url ?? scanAddress(store.byId.get(src.id)?.x?.vols as ScanVolume[] | undefined, src.loc);
  const mark = (s: number): Raw | '' => {
    const src = r.src[s];
    if (!src) return '';
    const url = scan(src);
    const full = url ? { ...src, url } : src;
    pages.set(`${src.id}|${src.loc}`, full);
    return notes.mark(full);
  };
  const province = (id: string): Raw => { const p = table.provinces[id]; return h`<b>${p.en}</b> ${foreign(p.ar, 'ar')}`; };
  const district = (d: District, ar: string): Raw => {
    const today = d.id ? store.byId.get(d.id) : undefined;
    return h`${today ? h`<a href="${today.url}"><b>${d.en}</b></a>` : h`<b>${d.en}</b>`} ${foreign(ar, 'ar')}`;
  };
  const witness = (ids: string[]): { when: When; text: Raw }[] => ids.map((id) => {
    const w = witnessOf(id, table.witnesses)!;
    const when = whenOf(w);
    const rec = w.rec ? store.byId.get(w.rec) : undefined;
    const name = rec ? h`<a href="${rec.url}">${w.en}</a>` : h`${w.en}`;
    return { when, text: when.text ? h`${name} (${when.text})` : name };
  });
  const items: Item[] = [];
  // One fact that several books of one chapter give is one line with all of them.
  const said = (fact: Raw, ids: string[], s: number, after: Raw | '' = ''): void => {
    const groups = new Map<string, { when: When; text: Raw }[]>();
    for (const w of witness(ids)) {
      const c = w.when.in ?? (w.when.y !== undefined ? chapterOfYear(store.chapters, w.when.y) : undefined) ?? '';
      groups.set(c, [...(groups.get(c) ?? []), w]);
    }
    for (const list of groups.values()) {
      list.sort((a, b) => (a.when.y ?? Infinity) - (b.when.y ?? Infinity));
      items.push({ when: list[0].when, html: h`<p>${fact}${after}${mark(s)} <span class="by">${join(list.map((x) => x.text), '; ')}</span></p>` });
    }
  };
  const inferred = h` <span class="derived">${t('village.inferred')}</span>`;
  for (const n of old) {
    const fact = h`${t('village.name')} ${foreign(n.t, n.lang)}`;
    if (n.w?.length) said(fact, n.w, n.s ?? 0, n.inf ? inferred : '');
    else items.push({ when: {}, html: h`<p>${fact}${n.inf ? inferred : ''}${mark(n.s ?? 0)}</p>` });
  }
  for (const u of units) {
    if (u.w) { said(h`${t('village.province')} ${province(u.u)}`, u.w, u.s); continue; }
    const d = table.districts[u.m!];
    const y = u.y ?? u.from ?? u.until!;
    const words = u.until ? t('village.until', u.until) : u.from ? t('village.from', u.from) : t('village.in', u.y!);
    items.push({
      when: { y: u.until ? y - 0.5 : y },
      html: h`<p>${words}: ${t('village.district')} ${district(d, u.m!)}, ${t('village.ofProvince')} ${province(u.u)}.${mark(u.s)}</p>`,
    });
  }
  if (origin) {
    const mother = origin.id ? store.byId.get(origin.id) : undefined;
    const c = origin.ah !== undefined ? commonEraYears(origin.ah) : undefined;
    const when: When = c ? { y: c.y } : origin.ce !== undefined ? { y: origin.ce } : origin.era ? { in: `period/${origin.era}` } : {};
    const year0 = c ? t('village.own.in', t('village.own.ah', origin.ah!, c.text)) : origin.ce !== undefined ? t('village.own.in', year(origin.ce)) : '';
    const from = origin.of ? h`, ${t('village.separated')} ${mother ? h`<a href="${mother.url}">${foreign(origin.of, 'ar')}</a>` : foreign(origin.of, 'ar')}` : '';
    items.push({ when, html: h`<p>${t(origin.by === 'administration' ? 'village.own.admin' : 'village.own')}${year0 ? ` ${year0}` : ''}${from}.${mark(origin.s)}</p>` });
  }
  for (const l of land) {
    const facts = [l.feddan !== undefined ? t('village.feddan', num(l.feddan)) : '',
      l.dinar !== undefined ? t('village.dinar', num(l.dinar)) + (l.was !== undefined ? ` ${t('village.dinar.was', num(l.was))}` : '') : ''].filter(Boolean).join('; ');
    said(h`${t('village.land')} ${facts}`, [l.w], l.s, l.t ? h`. ${t('village.joint')} ${foreign(l.t, 'ar')}` : '');
  }
  for (const c of counts) items.push({ when: { y: c.y }, html: h`<p>${t('village.count', c.y, num(c.n), num(c.m), num(c.f))}${c.t ? h` ${t('village.count.line')} ${foreign(c.t, 'ar')}.` : ''}${mark(c.s)}</p>` });
  const mubarak = store.byId.get(table.witnesses.khitat.rec!);
  const author = mubarak ? h`<a href="${mubarak.url}">${t('village.told.author')}</a>` : h`${t('village.told.author')}`;
  for (const b of told) {
    const c = commonEraYears(KHITAT[b.part].ah);
    const url = r.src[b.s] ? scan(r.src[b.s]) : undefined;
    const tells = t('village.told');
    const unit = [b.m ? h`${t('village.district')} ${district(districtOf1888(b.m, table)!, b.m)}` : '', b.u ? h`${t('village.ofProvince')} ${province(b.u)}` : ''].filter(Boolean) as Raw[];
    items.push({ when: { y: c.y }, html: h`<p>${author} ${url ? h`<a href="${url}" rel="external">${tells}</a>` : tells} ${t('village.told.part', b.part, KHITAT[b.part].ah, c.text)}${unit.length ? h`: ${join(unit, ', ')}` : ''}.${mark(b.s)}</p>` });
  }
  // Under the chapters, in the order of time. What has a chapter and no year comes at the end of its chapter.
  const under = new Map<string, Item[]>();
  for (const i of items) {
    const c = i.when.in ?? (i.when.y !== undefined ? chapterOfYear(store.chapters, i.when.y) : undefined) ?? '';
    under.set(c, [...(under.get(c) ?? []), i]);
  }
  const order = [...store.chapters.map((c) => c.id), ''].filter((c) => under.has(c));
  const list = order.map((c) => {
    const rec = c ? store.byId.get(c) : undefined;
    const chapter = store.chapters.find((x) => x.id === c);
    const inside = under.get(c)!.map((i, n) => ({ i, n })).sort((a, b) => (a.i.when.y ?? Infinity) - (b.i.when.y ?? Infinity) || a.n - b.n);
    const head = chapter ? h`<h3>${rec ? h`<a href="${rec.url}">${chapter.label}</a>` : chapter.label}</h3>` : h`<h3>${t('village.noDate')}</h3>`;
    return h`<li>${head}${inside.map(({ i }) => i.html)}</li>`;
  });
  // The event behind the name stands above the list: it has no witness of its own and often no date.
  const event = events.map((e) => h`<p class="village-event">${raw(honorify(markScripts(esc(e.t)), notes.hon))}${mark(e.s)}</p>`);
  // The places that are gone: the name, the provinces with their books, the other books, and what stood there in Ramzi's time.
  const books = (ids: string[]): Raw => h`<span class="by">${join(witness(ids).sort((a, b) => (a.when.y ?? Infinity) - (b.when.y ?? Infinity)).map((x) => x.text), '; ')}</span>`;
  const lost = gone.map((g) => h`<li><p>${foreign(g.t, 'ar')}${mark(g.s)}</p>${(g.units ?? []).map((u) => h`<p>${t('village.province')} ${province(u.u)} ${books(u.w)}</p>`)}${g.w?.length ? h`<p>${t('village.gone.in')} ${books(g.w)}</p>` : ''}${g.now ? h`<p>${t('village.gone.now')} ${foreign(g.now, 'ar')}</p>` : ''}</li>`);
  const book = store.byId.get(RAMZI);
  // Each book that the section uses, with its pages. A book of one volume needs no number of the volume.
  const khitat = [...new Set(Object.values(KHITAT).map((p) => p.src))];
  const read = [RAMZI, TUHFA, ...khitat, ...Object.values(CENSUS)].flatMap((id) => {
    const of = [...pages.values()].filter((p) => p.id === id).sort((a, b) => (a.loc ?? '').localeCompare(b.loc ?? '', 'en', { numeric: true }));
    if (!of.length) return [];
    const one = (store.byId.get(id)?.x?.vols as ScanVolume[] | undefined)?.length === 1;
    const words = of.map((p) => { const w = locWords(one ? (p.loc ?? '').replace(/^v\.\S+ /, '') : p.loc ?? ''); return p.url ? h`<a href="${p.url}" rel="external">${w}</a>` : h`${w}`; });
    const census = Object.keys(CENSUS).find((y) => CENSUS[Number(y)] === id);
    return [h`${census ? t('village.book.census', census) : t(id === RAMZI ? 'village.book.ramzi' : id === TUHFA ? 'village.book.tuhfa' : 'village.book.khitat')}: ${join(words, ', ')}`];
  });
  const title = hasString(`village.h.${r.kind}`) ? t(`village.h.${r.kind}`) : t('village.h.place');
  return h`<section class="village" aria-labelledby="h-village"><h2 id="h-village">${title}</h2>
<p class="intro">${events.length || units.length || origin || old.length || gone.length ? h`${t('village.intro.a')} ${book ? h`<a href="${book.url}">${t('village.intro.book')}</a>` : t('village.intro.book')} ${t('village.intro.b')}` : t(land.length || told.length ? 'village.intro.books' : 'village.intro.count')}</p>
${event}${list.length ? h`<ol class="village-list">${list}</ol>
` : ''}${lost.length ? h`<h3>${t('village.gone')}</h3>
<p class="intro">${t('village.gone.intro')}</p>
<ul class="village-list village-gone">${lost}</ul>
` : ''}<p class="derived">${t('village.machine')} ${join(read, '; ')}.</p></section>`;
}

type Move = { under: string; en: string; kept: string; story: string; src: Src };
let moves: Move[] | undefined;

/** The note on a place that is the new home of people who had to leave the old one (schema/moved.json). */
export function movedNote(store: Store, r: R, notes: Notes): Raw | '' {
  if (r.cls !== 'place') return '';
  moves ??= (JSON.parse(readFileSync(joinPath(ROOT, 'schema', 'moved.json'), 'utf8')) as { moves: Move[] }).moves;
  const m = moves.find((x) => x.under === r.id || (r.rel ?? []).some(([p, to]) => p === 'located_in' && to === x.under));
  if (!m) return '';
  const story = store.byId.get(m.story);
  const old = [r.x?.units, r.x?.pop].some((l) => Array.isArray(l) && l.length > 0);
  return h`<aside class="notice moved"><p>${m.en}${notes.mark(m.src)}${old ? ` ${m.kept}` : ''}${story ? h` <a href="${story.url}">${story.label}</a>` : ''}</p></aside>`;
}
