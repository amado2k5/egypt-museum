// The exhibit "Film, sound and shapes" of the Collection hall: one page that lists every film, every sound and
// every 3D model of the museum, and a page for each film and each sound. The players are the browser's own
// (<video> and <audio> with controls), so a page works without JavaScript, and nothing plays by itself.
// Design: docs/engineering/13-media.md, section 11.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { descriptionsVtt, passages, readVtt } from '../../tools/media/lib/vtt.ts';
import type { DateV } from '../../tools/ingest/lib/types.ts';
import { date } from '../lib/dates.ts';
import { count, h, join as joinParts, num, raw, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import { Notes } from '../lib/prose.ts';
import type { R, Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { partsOf } from '../lib/texts.ts';
import { AV_HEAD, fileSize } from './model.ts';
import { captionLicence, cards, countHead, crumbs, foreign, langName, thumb } from './parts.ts';
import { sourceItems } from './record.ts';
import { chapterYears, page } from './shell.ts';

export const AV_URL = '/collection/film-sound-shapes/';
const CAPTIONS = 'content/en/av';

type Timed = [string, string][];
type Words = {
  licence_url?: string; ground: string; part?: string; silent?: boolean; seen?: Timed; heard?: Timed; basis?: string;
  speech?: { lang: string; how: string }; written: { by: string; on: DateV };
};
const wordsOf = (m: R) => (m.x ?? {}) as unknown as Words;

export const isPiece = (m: R | undefined): m is R => !!m?.play && (m.kind === 'film' || m.kind === 'sound');
export const pieceUrl = (m: R): string => `${AV_URL}${m.slug}/`;

/** "47 seconds", "5 minutes 35 seconds". The short form is for a list: "5 min 35 s". */
export function length(dur: number, short = false): string {
  const s = Math.max(1, Math.round(dur)), min = Math.floor(s / 60), sec = s % 60;
  if (short) return [min ? `${min} min` : '', sec || !min ? `${sec} s` : ''].filter(Boolean).join(' ');
  return [min ? count(min, 'minute', 'minutes') : '', sec || !min ? count(sec, 'second', 'seconds') : ''].filter(Boolean).join(' ');
}

/** Every film and sound, the oldest first. */
export function pieces(store: Store): R[] {
  const at = (d?: DateV) => (d ? d.y * 10000 + (d.m ?? 0) * 100 + (d.d ?? 0) : 0);
  return (store.byClass.get('media') ?? []).filter(isPiece).sort((a, b) => at(a.start) - at(b.start) || (a.id < b.id ? -1 : 1));
}

/** Every object with a 3D model. */
export function shapes(store: Store): R[] {
  return (store.byClass.get('object') ?? []).filter((r) => r.img?.some((id) => store.byId.get(id)?.kind === 'model'))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

function pieceCard(store: Store, m: R): Raw {
  const meta = joinParts([t(`av.kind.${m.kind}`), m.start ? date(m.start) : '', length(m.play!.dur!, true)], ' · ');
  return h`<li class="card">${thumb(store, { ...m, img: m.file ? [m.id] : [] } as R)}<a href="${pieceUrl(m)}">${m.label}</a><span class="meta">${meta}</span>${m.desc ? h`<span class="desc">${m.desc}</span>` : ''}</li>`;
}

/** The films and sounds that name a record, for the page of that record. */
export function filmSection(store: Store, r: R): Raw | '' {
  const ids = new Set(r.inb.map((e) => e[1]));
  const list = [...ids].map((id) => store.byId.get(id)).filter(isPiece);
  if (!list.length) return '';
  const order = new Map(pieces(store).map((m, i) => [m.id, i]));
  list.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  return h`<section class="films" aria-labelledby="h-films">${countHead(2, t('av.on.record'), list.length, 'h-films')}<ul class="cards">${list.map((m) => pieceCard(store, m))}</ul></section>`;
}

const times = (list: Timed) => h`<ol class="timed">${list.map(([at, text]) => h`<li><span class="at">${at}</span> <span>${text}</span></li>`)}</ol>`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;

/** The player. A film shows its poster and loads nothing else until the visitor starts it. */
function player(store: Store, m: R): Raw {
  const p = m.play!, x = wordsOf(m), src = `/media/${p.key}`;
  const lic = captionLicence(m, store.schema.licences);
  const instead = h`<p>${t('av.noplayer')} <a href="${src}">${t('av.file')}</a></p>`;
  const caption = h`<figcaption><span class="cap">${m.label}</span> <span class="credit">${t('av.credit')}: ${m.credit ?? ''}. ${t('fig.licence')}: ${
    lic?.url ? h`<a href="${lic.url}" rel="license external">${lic.label}</a>` : lic?.label ?? ''}. <a href="${m.page}" rel="external">${t('av.original')}</a>.</span></figcaption>`;
  if (m.kind === 'sound') {
    return h`<figure class="fig av-play"><audio controls preload="none" aria-label="${m.label}"><source src="${src}" type="audio/mp4">${instead}</audio>${caption}</figure>`;
  }
  const f = m.file!, w = f.w.find((n) => n >= 960) ?? f.w[f.w.length - 1];
  const langs = p.captions ?? [];
  // Captions are on from the start only where the speech is in a language that this page does not use.
  const on = x.speech && x.speech.lang !== 'en' ? 'en' : '';
  return h`<figure class="fig av-play"><video controls preload="none" playsinline poster="/media/${f.base}-${w}.${f.fmt}" width="${p.w}" height="${p.h}" aria-label="${m.label}">
<source src="${src}" type="video/mp4">${langs.map((l) => h`
<track kind="${x.speech && l !== x.speech.lang ? 'subtitles' : 'captions'}" src="/assets/captions/${m.slug}.${l}.vtt" srclang="${l}" label="${t('av.captions', langName(l))}"${l === on ? raw(' default') : ''}>`)}${x.seen ? h`
<track kind="descriptions" src="/assets/captions/${m.slug}.descriptions.vtt" srclang="en" label="${t('av.descriptions')}">` : ''}
${instead}</video>${caption}</figure>`;
}

/** The words that are spoken, passage by passage, with the time of each. */
function transcript(m: R, lang: string): Raw {
  const file = `${CAPTIONS}/${m.slug}.${lang}.vtt`;
  const list = passages(readVtt(readFileSync(join(ROOT, file), 'utf8'), file));
  return h`<ol class="timed"${lang === 'en' ? '' : raw(` lang="${lang}"`)}>${list.map((p) => h`<li><span class="at">${clock(p.from)}</span> <span>${p.who ? h`<b class="who">${p.who}:</b> ` : ''}${p.text}</span></li>`)}</ol>`;
}

function piecePage(store: Store, out: Out, m: R): void {
  const x = wordsOf(m), p = m.play!, notes = new Notes();
  const chapter = m.chapter ? store.byId.get(m.chapter) : undefined;
  for (const s of m.src) notes.add(s);
  const row = (k: string, v: Raw | string) => h`<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const maker = m.facts?.find((f) => f.k === 'maker')?.v;
  const title = m.names?.find((n) => n.type === 'title');
  const lic = captionLicence(m, store.schema.licences);
  const facts = [
    row(t('av.made'), h`${date(m.start!)}${m.start!.note ? h` <span class="derived">${m.start!.note}</span>` : ''}`),
    ...(maker ? [row(t('av.maker'), String(maker))] : []),
    ...(title ? [row(t('av.title.there'), foreign(title.t, title.lang))] : []),
    row(t('av.length'), length(p.dur!)),
    row(t('fig.licence'), lic?.url ? h`<a href="${lic.url}" rel="license external">${lic.label}</a>` : lic?.label ?? ''),
    row(t('av.file'), h`<a href="/media/${p.key}" download>${t(`av.file.${m.kind}`, fileSize(p.n))}</a>`),
  ];
  const others = [...new Set((m.rel ?? []).map((e) => e[1]))].map((id) => store.byId.get(id)).filter((r): r is R => !!r && r.cls !== 'media' && r.cls !== 'period');
  const speech = x.speech;
  const texts = h`${x.seen ? h`<section class="av-text" aria-labelledby="h-seen"><h2 id="h-seen">${t('av.seen')}</h2>${m.kind === 'film' && x.silent ? h`<p>${t('av.silent')}</p>` : ''}${times(x.seen)}</section>` : ''}
${x.heard ? h`<section class="av-text" aria-labelledby="h-heard"><h2 id="h-heard">${t('av.heard')}</h2>${times(x.heard)}${x.basis ? h`<p class="written">${x.basis}</p>` : ''}</section>` : ''}
${speech ? h`<section class="av-text" aria-labelledby="h-words"><h2 id="h-words">${t('av.words')}</h2>${(p.captions ?? []).slice().sort((a, b) => Number(a !== 'en') - Number(b !== 'en')).map((l) => h`${
    (p.captions ?? []).length > 1 ? h`<h3>${l === speech.lang ? t('av.words.in', langName(l)) : t('av.words.translated', langName(l))}</h3>` : ''}${transcript(m, l)}`)}<p class="written">${speech.how}</p></section>` : ''}
${x.part ? h`<section class="av-text" aria-labelledby="h-part"><h2 id="h-part">${t('av.part')}</h2><p>${x.part}</p></section>` : ''}
<section class="av-text" aria-labelledby="h-ground"><h2 id="h-ground">${t('av.ground')}</h2><p>${x.ground}</p></section>`;
  const body = h`<article class="rec rec-av">${crumbs([['/collection/', t('nav.collection')], [AV_URL, t('av.title')]])}
<header class="rec-head"><p class="kicker">${joinParts([t(`av.kind.${m.kind}`), chapter ? h`<a href="${chapter.url}">${chapter.label}</a>` : ''], ' · ')}</p>
<h1>${m.label}</h1><p class="when">${date(m.start!)}</p><p class="lede">${m.desc}</p></header>
${player(store, m)}
<div class="rec-cols"><aside class="rec-side" aria-labelledby="h-glance"><h2 id="h-glance">${t('rec.atAGlance')}</h2><dl class="facts">${facts}</dl></aside>
<div class="rec-main">${texts}
<p class="written av-text">${t(m.kind === 'film' ? 'av.written.film' : 'av.written.sound', x.written.by, date(x.written.on))} <a href="/about/method/">${t('rec.written.how')}</a>.</p>
${others.length ? h`<section class="conn" aria-labelledby="h-conn"><h2 id="h-conn">${t('av.in')}</h2>${cards(store, others)}</section>` : ''}
</div></div>
<section class="sources" aria-labelledby="h-sources"><h2 id="h-sources">${t('rec.sources')}</h2><ol class="src-list">${sourceItems(store, notes)}</ol></section></article>`;
  const f = m.file;
  out.page(pieceUrl(m), page(store, {
    url: pieceUrl(m), title: m.label, desc: m.desc, hall: 'collection', chapter: m.chapter, layout: 'p-record', head: AV_HEAD,
    ...(f ? { image: `/media/${f.base}-${f.w.find((n) => n >= 960) ?? f.w[f.w.length - 1]}.${f.fmt}` } : {}),
  }, body));
  store.texts.push({ url: pieceUrl(m), title: m.label, kind: t(`av.kind.${m.kind}`), parts: [{ id: '', heading: '', html: `<p>${h`${m.desc}`.s}</p>` }, ...partsOf(texts.s, 'h-seen')] });
}

/** The caption files and the described pictures, as the players and a screen reader load them. */
function captionFiles(out: Out, m: R): void {
  for (const lang of m.play!.captions ?? []) out.write(`assets/captions/${m.slug}.${lang}.vtt`, readFileSync(join(ROOT, CAPTIONS, `${m.slug}.${lang}.vtt`), 'utf8'));
  const seen = wordsOf(m).seen;
  if (m.kind === 'film' && seen) out.write(`assets/captions/${m.slug}.descriptions.vtt`, descriptionsVtt(seen, m.play!.dur!));
}

/** The figures of the exhibit, read from the records: films, sounds and shapes. */
export function avCounts(store: Store): { films: number; sounds: number; shapes: number } {
  const list = pieces(store);
  return { films: list.filter((m) => m.kind === 'film').length, sounds: list.filter((m) => m.kind === 'sound').length, shapes: shapes(store).length };
}

export function avPages(store: Store, out: Out): number {
  const all = pieces(store), models = shapes(store);
  if (!all.length && !models.length) return 0;
  for (const m of all) { piecePage(store, out, m); captionFiles(out, m); }
  const films = all.filter((m) => m.kind === 'film'), sounds = all.filter((m) => m.kind === 'sound');
  const kind = (key: string, list: Raw[]) => list.length ? h`<section aria-labelledby="h-${key}">${countHead(2, t(`av.${key}`), list.length, `h-${key}`)}<p>${t(`av.${key}.lede`)}</p><ul class="cards av-cards">${list}</ul></section>` : '';
  // The vessels have no year; each stands with the chapter that its record names.
  const byChapter = store.chapters.map((c) => ({ c, n: models.filter((r) => r.chapter === c.id).length })).filter((o) => o.n);
  const undated = models.length - byChapter.reduce((n, o) => n + o.n, 0);
  const years = h`<ol class="av-years">${byChapter.map((o) => h`<li><span class="at">${chapterYears(o.c)}</span> <span><a href="#h-shapes">${t(o.n === 1 ? 'av.year.shape' : 'av.year.shapes', num(o.n))}</a> <span class="meta">${o.c.label}</span></span></li>`)}${
    all.map((m) => h`<li><span class="at">${m.start!.p === 'circa' ? t('av.about', m.start!.y) : m.start!.y}</span> <span><a href="${pieceUrl(m)}">${m.label}</a> <span class="meta">${t(`av.kind.${m.kind}`)}, ${length(m.play!.dur!, true)}</span></span></li>`)}${
    undated ? h`<li><span class="at">${t('av.undated')}</span> <span><a href="#h-shapes">${t(undated === 1 ? 'av.year.shape' : 'av.year.shapes', num(undated))}</a></span></li>` : ''}</ol>`;
  const body = h`<div class="hall hall-av">${crumbs([['/collection/', t('nav.collection')]])}
<header class="hall-head"><h1>${t('av.title')}</h1><p class="lede">${t('av.lede', num(films.length), num(sounds.length), num(models.length))}</p></header>
<section class="av-text" aria-labelledby="h-how"><h2 id="h-how">${t('av.how')}</h2><p>${t('av.how.text')}</p><p>${t('av.how.access')}</p></section>
<section aria-labelledby="h-years"><h2 id="h-years">${t('av.years')}</h2>${years}</section>
${kind('films', films.map((m) => pieceCard(store, m)))}
${kind('sounds', sounds.map((m) => pieceCard(store, m)))}
${models.length ? h`<section aria-labelledby="h-shapes">${countHead(2, t('av.shapes'), models.length, 'h-shapes')}<p>${t('av.shapes.lede')}</p>${cards(store, models, { pic: true, cls: 'av-cards', from: 'holder/petrie-museum' })}</section>` : ''}</div>`;
  const lead = films.find((m) => m.file)?.file;
  out.page(AV_URL, page(store, {
    url: AV_URL, title: t('av.title'), desc: t('av.lede', num(films.length), num(sounds.length), num(models.length)), hall: 'collection', head: AV_HEAD,
    ...(lead ? { image: `/media/${lead.base}-${lead.w.find((n) => n >= 960) ?? lead.w[lead.w.length - 1]}.${lead.fmt}` } : {}),
  }, body));
  return all.length + 1;
}
