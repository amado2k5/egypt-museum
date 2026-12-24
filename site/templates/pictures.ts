// The gallery "Early pictures of Egypt": its first page, the page of each set, the chapters and the parts of the
// Description de l'Égypte, the page of each picture, and the list of all early pictures of one record.
// Every page is complete without a script. Design: docs/engineering/17-plates.md.
import { existsSync, readFileSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import { chapterForYear } from '../../tools/ingest/lib/chronology.ts';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { date } from '../lib/dates.ts';
import { bookParts, cutPages, gallery, PICTURES, placeInBook, riverSteps, storiesOf, titleAtSource, yearsOf, type Chapter, type EarlyPicture, type Gallery, type SetPictures } from '../lib/early.ts';
import { plainTitle, wholeTitle } from '../lib/early-names.ts';
import { h, join, num, raw, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import { anchorHeadings, leavesOf, Notes, prose, splitFront } from '../lib/prose.ts';
import type { R, Store } from '../lib/store.ts';
import { fullName } from '../lib/titles.ts';
import { t } from '../lib/strings.ts';
import { partsOf } from '../lib/texts.ts';
import { EARLY_CAP, EARLY_LIST, howMany, startOf, tiles } from './early.ts';
import { captionLicence, cards, citeLine, countHead, crumbs, figure, foreign, pager } from './parts.ts';
import { sourceItems } from './record.ts';
import { page } from './shell.ts';

const HALL = 'collection';
/** The chapter of the museum that the plates of the book belong to: the years in which they were drawn. */
const BOOK_CHAPTER = 'period/french-expedition';
/** The pictures on one page of a list. */
const PER_LIST = 100;
/** How many pictures of a set its entry on the first page shows. */
const TASTE = 6;

type Crumb = [string, string];
const TOP: Crumb = ['/collection/', t('nav.collection')];
const HOME: Crumb = [PICTURES, t('pic.short')];
const setUrl = (s: SetPictures) => `${PICTURES}${s.set.id}/`;
const chapterUrl = (s: SetPictures, id: string) => `${setUrl(s)}${id}/`;

/** "898 plates, dated 1809 to 1817 by the sources". */
function countLine(s: SetPictures): string {
  const [from, to] = yearsOf(s.list);
  const n = howMany(s.list.length, s.set);
  return from === to ? t('pic.countOne', n, from) : t('pic.count', n, from, to);
}

/** The museum's own text about the gallery or a set (content/en/gallery/<name>.md), with its sources. */
function text(store: Store, name: string, url: string, title: string, notes: Notes): Raw | '' {
  const file = joinPath(ROOT, 'content', 'en', 'gallery', `${name}.md`);
  if (!existsSync(file)) return '';
  const { front, body } = splitFront(readFileSync(file, 'utf8'), `content/en/gallery/${name}.md`);
  const cites = file.replace(/\.md$/, '.cites.json');
  const html = anchorHeadings(prose(body, notes, 0, leavesOf(existsSync(cites) ? readFileSync(cites, 'utf8') : null)).s);
  store.texts.push({ url, title, kind: 'Gallery', parts: partsOf(html) });
  return raw(`<section class="account">${html}${h`<p class="written">${t('rec.written', front.by, date(front.written))} ${(front.revised ?? []).map((r) => t('rec.revised', r.by, date(r.on))).join(' ')} <a href="/about/method/">${t('rec.written.how')}</a>.</p>`.s}</section>`);
}

function sources(store: Store, notes: Notes, title: string, url: string): Raw {
  return h`<section class="sources" aria-labelledby="h-sources"><h2 id="h-sources">${t('rec.sources')}</h2>${
    notes.list.length ? h`<p>${t('rec.sources.intro')}</p><ol class="src-list">${sourceItems(store, notes)}</ol>` : ''}
<h3>${t('rec.cite')}</h3>${citeLine(store, title, url)}</section>`;
}

/** The picture that stands for a list: the first one that is not behind the notice, a view if there is one. */
function faceOf(list: EarlyPicture[]): EarlyPicture | undefined {
  const open = list.filter((p) => !p.r.flags?.length);
  return open.find((p) => /\bview\b/i.test(p.title)) ?? open[0];
}

function imageOf(p: EarlyPicture | undefined): string | undefined {
  const f = p?.r.file;
  return f && !p.r.flags?.length ? `/media/${f.base}-${f.w.find((w) => w >= 960) ?? f.w[f.w.length - 1]}.${f.fmt}` : undefined;
}

/** A chapter of the book as an entry of a list: a picture, the name, the number of plates and one line. */
function chapterTile(s: SetPictures, c: Chapter, list: EarlyPicture[]): Raw {
  const f = faceOf(list)?.r.file;
  return h`<li class="tile"><a href="${chapterUrl(s, c.id)}">${f ? h`<img src="/media/${f.base}-${f.w[0]}.${f.fmt}" width="${f.w[0]}" height="${Math.round(f.w[0] * ((f.oh ?? 3) / (f.ow ?? 4)))}" alt="" loading="lazy" decoding="async">` : ''}<span class="t">${c.label}</span></a><span class="meta">${howMany(list.length, s.set)}</span><span class="d">${c.intro}</span></li>`;
}

/** Writes a list of pictures, cut into pages. Returns the number of pages. */
function listOf(store: Store, out: Out, o: {
  base: string; title: string; full?: string; lede: string; list: EarlyPicture[]; crumbs: Crumb[]; set?: SetPictures;
  chapter?: string; reach?: string; hall?: string; top?: Raw | ''; foot?: (notes: Notes) => Raw | ''; count?: string;
}): number {
  const cut = cutPages(o.list, PER_LIST);
  cut.forEach((list, i) => {
    const url = i === 0 ? o.base : `${o.base}${i + 1}/`;
    const notes = new Notes();
    const first = i === 0;
    const foot = first && o.foot ? o.foot(notes) : '';
    const body = h`<div class="list-page pictures">${crumbs(o.crumbs)}
<header class="list-head"><h1>${o.title}</h1><p class="list-count">${o.count ?? num(o.list.length)}${cut.length > 1 ? ` · ${t('list.page', i + 1, cut.length)}` : ''}</p>${first ? h`<p class="lede">${o.lede}</p>` : ''}</header>
${first ? o.top ?? '' : ''}
${tiles(list)}
${pager(o.base, i + 1, cut.length)}
${foot}
${first && notes.list.length ? sources(store, notes, o.full ?? o.title, url) : ''}</div>`;
    out.page(url, page(store, { url, title: cut.length > 1 ? `${o.full ?? o.title}, page ${i + 1}` : o.full ?? o.title, desc: o.lede, hall: o.hall ?? HALL, chapter: o.chapter, reach: o.reach, image: imageOf(faceOf(list)), layout: 'p-list' }, body));
  });
  return cut.length;
}

/** The first page of the gallery: what these pictures are, who made them and why, and the sets. */
function indexPage(store: Store, out: Out, g: Gallery): number {
  const notes = new Notes();
  const title = t('pic.title');
  const about = text(store, 'early-pictures', PICTURES, title, notes);
  const sets = g.sets.map((s) => {
    const rest = s.list.length - Math.min(TASTE, s.list.length);
    const taste = s.set.start ? startOf(s.set.start, s.list) : s.list.filter((p) => !p.r.flags?.length);
    // From a set without a start, pictures from the whole of its length: a set stands in the order of the river.
    const step = Math.max(1, Math.floor(taste.length / TASTE));
    const shown = s.set.start ? taste.slice(0, TASTE) : taste.filter((_p, i) => i % step === 0).slice(0, TASTE);
    return h`<section class="set" aria-labelledby="s-${s.set.id}"><h2 id="s-${s.set.id}"><a href="${setUrl(s)}">${s.set.title}</a></h2><p class="list-count">${countLine(s)}</p><p class="part-text">${s.set.lede}</p>${tiles(shown)}${
      rest > 0 ? h`<p class="more"><a href="${setUrl(s)}">${t('pic.setAll', num(s.list.length), s.set.many)}</a></p>` : ''}</section>`;
  });
  const body = h`<div class="list-page pictures">${crumbs([TOP])}
<header class="list-head"><h1>${title}</h1><p class="lede">${t('pic.lede')}</p></header>
${about}
${sets}
${sources(store, notes, title, PICTURES)}</div>`;
  out.page(PICTURES, page(store, { url: PICTURES, title, desc: t('pic.lede'), hall: HALL, image: imageOf(faceOf(g.sets[0].list)), layout: 'p-list' }, body));
  return 1;
}

/** The records of the set that are not in the gallery, each with its reason, said plainly. */
function leftLine(s: SetPictures): Raw | '' {
  const lines = [
    s.out === 1 ? t('pic.leftOne') : s.out ? t('pic.left', num(s.out)) : '',
    s.hidden === 1 ? t('pic.hiddenOne') : s.hidden ? t('pic.hidden', num(s.hidden)) : '',
  ].filter(Boolean);
  return lines.length ? h`<p class="library-note">${lines.join(' ')}</p>` : '';
}

/** The pages of the book: its first page, one page for each chapter, and one list for each part. */
function bookPages(store: Store, out: Out, g: Gallery, s: SetPictures): number {
  const url = setUrl(s);
  const notes = new Notes();
  const by = new Map<string, EarlyPicture[]>();
  for (const p of s.list) { const l = by.get(p.chapter!); if (l) l.push(p); else by.set(p.chapter!, [p]); }
  const parts = bookParts(s.list);
  const partUrl = (slug: string) => `${url}part/${slug}/`;
  const about = text(store, s.set.id, url, s.set.title, notes);
  const start = startOf(s.set.start, s.list);
  const body = h`<div class="list-page pictures">${crumbs([TOP, HOME])}
<header class="list-head"><h1>${s.set.title}</h1><p class="list-count">${countLine(s)}</p><p class="lede">${s.set.lede}</p></header>
${start.length ? h`<section aria-labelledby="h-start"><h2 id="h-start">${t('pic.start')}</h2>${tiles(start)}</section>` : ''}
<section aria-labelledby="h-chapters"><h2 id="h-chapters">${t('pic.chapters')}</h2>${g.groups.map((group) => {
    const mine = g.chapters.filter((c) => c.group === group.id && by.has(c.id));
    return mine.length ? h`<h3 id="g-${group.id}">${group.label}</h3><ul class="tiles">${mine.map((c) => chapterTile(s, c, by.get(c.id)!))}</ul>` : '';
  })}</section>
<section aria-labelledby="h-parts"><h2 id="h-parts">${t('pic.parts')}</h2><p>${t('pic.parts.note')}</p><ul class="tally">${parts.map((b) => h`<li><a href="${partUrl(b.slug)}">${b.label}</a> <span class="count">${num(b.list.length)}</span></li>`)}</ul></section>
${leftLine(s)}
${about}
${sources(store, notes, s.set.title, url)}</div>`;
  out.page(url, page(store, { url, title: s.set.title, desc: s.set.lede, hall: HALL, chapter: BOOK_CHAPTER, image: imageOf(start[0]), layout: 'p-list' }, body));
  let pages = 1;
  const river = g.chapters.filter((c) => by.has(c.id));
  river.forEach((c, i) => {
    const list = by.get(c.id)!;
    const near = (x: Chapter | undefined) => (x && x.group === c.group ? x : undefined);
    const onRiver = c.group === 'river';
    const step = (x: Chapter | undefined, key: string, word: string) => (x ? h`<li class="go-${key}"><a href="${chapterUrl(s, x.id)}" data-go="${key}"><span class="dir">${word}</span> <span class="to">${x.label}</span></a></li>` : '');
    const before = step(near(river[i - 1]), onRiver ? 'u' : 'e', onRiver ? t('compass.upstream') : t('pic.prev', t('pic.chapter').toLowerCase()));
    const after = step(near(river[i + 1]), onRiver ? 'd' : 'l', onRiver ? t('compass.downstream') : t('pic.next', t('pic.chapter').toLowerCase()));
    pages += listOf(store, out, {
      base: chapterUrl(s, c.id), title: c.label, full: `${c.label}, ${s.set.label}`, lede: c.intro, list, count: howMany(list.length, s.set), crumbs: [TOP, HOME, [url, s.set.label]],
      chapter: BOOK_CHAPTER, reach: onRiver ? reachOf(list) : undefined,
      foot: () => {
        const stories = storiesOf(store, c);
        return h`${stories.length ? h`<section aria-labelledby="h-read"><h2 id="h-read">${t('pic.read')}</h2>${cards(store, stories)}</section>` : ''}${
          before || after ? h`<nav class="compass" aria-label="${t('compass.label')}"><ul>${before}${after}</ul></nav>` : ''}`;
      },
    });
  });
  for (const b of parts) pages += listOf(store, out, {
    base: partUrl(b.slug), title: b.label, full: `${b.label}, ${s.set.label}`, lede: t('pic.part', b.label), list: b.list, count: howMany(b.list.length, s.set), crumbs: [TOP, HOME, [url, s.set.label]], chapter: BOOK_CHAPTER,
  });
  return pages;
}

/** The reach that most pictures of a list show. */
function reachOf(list: EarlyPicture[]): string | undefined {
  const n = new Map<string, number>();
  for (const p of list) { const r = p.shows.find((x) => x.reach)?.reach; if (r) n.set(r, (n.get(r) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
}

/** The chapter of the museum for a picture: the years of the expedition for a plate, else the one year of its date. */
function chapterOf(p: EarlyPicture): string | undefined {
  if (p.set.book) return BOOK_CHAPTER;
  const years = p.when.match(/(?<!\d)\d{4}(?!\d)/g) ?? [];
  return years.length === 1 && /^\D*\d{4}(-\d\d(-\d\d)?)?\D*$/.test(p.when) && !p.when.startsWith('not later') ? chapterForYear(p.year)?.id : undefined;
}

const factOf = (r: R, k: string): string => { const v = r.facts?.find((f) => f.k === k)?.v; return v === undefined ? '' : String(v); };

/** The longest text of a source that the page of a picture shows. */
const WORDS_MAX = 300;

/** What the source says about a picture, when it says more than the title. */
function wordsOf(p: EarlyPicture): string {
  const bare = (s: string) => plainTitle(s).replace(/[^\p{L}\p{N}]/gu, '');
  const text = (p.r.desc ?? '').replace(/\s+/g, ' ').trim();
  const has = bare(text);
  if (!has || bare(wholeTitle(p.r.label, p.r.desc)).includes(has) || bare(p.title).includes(has) || has.replace(/bonfils$/, '') === bare(p.title)) return '';
  return text.length > WORDS_MAX ? `${text.slice(0, WORDS_MAX).replace(/\s+\S*$/, '')} …` : text;
}

/** The page of one picture. */
export function picturePage(store: Store, g: Gallery, s: SetPictures, p: EarlyPicture): string {
  const { r, set } = p;
  const notes = new Notes();
  // Three photographers stood before the same Sphinx, and one of them came back: the set tells the pictures apart,
  // then the place in the book or the number of the picture on Commons.
  const twin = s.list.some((x) => x !== p && x.title.toLowerCase() === p.title.toLowerCase());
  const full = [p.title, set.label, twin ? placeInBook(p) || `Commons ${p.url.split('/').at(-2)}` : ''].filter(Boolean).join(', ');
  // No address on the page passes by the notice of human remains: the source leads to the page of the holder, not to the file.
  const veiled = r.flags?.includes('human-remains');
  for (const x of r.src) notes.add(veiled && r.page ? { ...x, url: r.page } : x);
  const chapter = p.chapter ? g.chapters.find((c) => c.id === p.chapter) : undefined;
  const mates = chapter ? s.list.filter((x) => x.chapter === chapter.id) : [];
  const lic = captionLicence(r, store.schema.licences);
  const rows: [string, Raw | string][] = [
    [t('pic.set'), h`<a href="${setUrl(s)}">${set.label}</a>`],
    ...(chapter ? [[t('pic.chapter'), h`<a href="${chapterUrl(s, chapter.id)}">${chapter.label}</a>`] as [string, Raw]] : []),
    ...(placeInBook(p) ? [[t('pic.place'), placeInBook(p)] as [string, string]] : []),
    ...(p.when ? [[set.book ? t('pic.date.library') : p.fromWords ? t('pic.date.words') : t('pic.date.source'), p.when] as [string, string]] : []),
    ...(factOf(r, 'author') ? [[t('pic.author'), factOf(r, 'author')] as [string, string]] : []),
    ...(p.title !== r.label && !r.names?.length ? [[t('pic.title.source'), wholeTitle(r.label, r.desc)] as [string, string]] : []),
    ...(!set.book && wordsOf(p) ? [[t('pic.words'), wordsOf(p)] as [string, string]] : []),
    ...(r.file?.ow && r.file.oh ? [[t('pic.size'), t('pic.size.px', num(r.file.ow), num(r.file.oh))] as [string, string]] : []),
    ...(lic ? [[t('pic.licence'), lic.url ? h`<a href="${lic.url}" rel="license external">${lic.label}</a>` : lic.label] as [string, Raw | string]] : []),
    ...(set.book || r.names?.length ? [[t('pic.english'), t('pic.english.by')] as [string, string]] : []),
  ];
  const old = (r.names ?? []).map((n) => h`<p class="old-title"><span class="k">${!set.book ? t('pic.title.source') : r.x?.read === 'plate' ? t('pic.fr.plate') : t('pic.fr.library')}</span> ${foreign(titleAtSource(p, n.t), n.lang)}</p>`);
  const at = mates.indexOf(p);
  const more = mates.length > 1 ? [1, 2, 3, 4, 5, 6].map((n) => mates[(at + n) % mates.length]).filter((x, i, l) => x !== p && l.indexOf(x) === i) : [];
  // A photograph has no chapter: it leads to the other early pictures of the thing that it shows.
  const same = set.book ? undefined : p.shows.find((x) => (g.of.get(x.id)?.length ?? 0) > 1);
  const others = same ? g.of.get(same.id)!.filter((x) => x !== p) : [];
  const { up, down } = riverSteps(g, p);
  // In the valley a plate leads to its place. A plate of a craft, an instrument or a plant leads to the story of its subject.
  const stories = chapter && chapter.group !== 'river' ? storiesOf(store, chapter) : [];
  const step = (x: EarlyPicture | undefined, key: string, word: string, rel = '') => (x ? h`<li class="go-${key}"><a href="${x.url}" data-go="${key}"${rel ? raw(` rel="${rel}"`) : ''}><span class="dir">${word}</span> <span class="to">${x.title}</span></a></li>` : '');
  const steps = [step(p.prev, 'e', t('pic.prev', set.one), 'prev'), step(p.next, 'l', t('pic.next', set.one), 'next'), step(up, 'u', t('compass.upstream')), step(down, 'd', t('compass.downstream'))];
  const kicker = join([h`<a href="${setUrl(s)}">${set.label}</a>`, chapter ? h`<a href="${chapterUrl(s, chapter.id)}">${chapter.label}</a>` : ''], ' · ');
  const body = h`<article class="rec picture">
${crumbs([TOP, HOME, [setUrl(s), set.label], ...(chapter ? [[chapterUrl(s, chapter.id), chapter.label] as Crumb] : [])])}
<header class="rec-head"><p class="kicker">${kicker}</p><h1>${p.title}</h1>${old}</header>
${figure(store, r.id, true)}
<div class="rec-cols"><aside class="rec-side" aria-labelledby="h-glance"><h2 id="h-glance">${t('rec.atAGlance')}</h2><dl class="facts">${rows.map(([k, v]) => h`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl></aside>
<div class="rec-main">
${p.shows.length ? h`<section aria-labelledby="h-shows"><h2 id="h-shows">${t('pic.shows')}</h2>${cards(store, p.shows)}</section>` : ''}
${p.about.length ? h`<section aria-labelledby="h-about"><h2 id="h-about">${t('pic.about')}</h2>${cards(store, p.about)}</section>` : ''}
${stories.length ? h`<section aria-labelledby="h-read"><h2 id="h-read">${t('pic.read')}</h2>${cards(store, stories)}</section>` : ''}
${!p.shows.length && !p.about.length && !stories.length ? h`<p class="library-note">${t('pic.nolink')}</p>` : ''}
${more.length && chapter ? h`<section aria-labelledby="h-more"><h2 id="h-more">${t('pic.more', chapter.label)}</h2>${tiles(more)}<p class="more"><a href="${chapterUrl(s, chapter.id)}">${t('pic.more.all', howMany(mates.length, set))}</a></p></section>` : ''}
${same ? h`<section aria-labelledby="h-same"><h2 id="h-same">${t('pic.of', same.label)}</h2>${tiles(others.slice(0, EARLY_CAP))}${others.length > EARLY_CAP ? h`<p class="more"><a href="${same.url}${EARLY_LIST}">${t('pic.sect.all', num(others.length + 1))}</a></p>` : ''}</section>` : ''}
</div></div>
${steps.some(Boolean) ? h`<nav class="compass" aria-label="${t('compass.label')}"><ul>${steps}</ul></nav>` : ''}
${sources(store, notes, full, p.url)}
</article>`;
  const f = r.file!;
  const ld = {
    '@context': 'https://schema.org', '@type': 'ImageObject', name: p.title, url: `${store.site.origin}${p.url}`,
    ...(veiled ? {} : { contentUrl: `${store.site.origin}/media/${f.base}-${f.w[f.w.length - 1]}.${f.fmt}` }), creditText: r.credit, ...(lic?.url ? { license: lic.url } : {}),
    ...(r.page ? { acquireLicensePage: r.page } : {}), ...(r.names?.length ? { alternateName: r.names.map((n) => n.t) } : {}),
    ...(p.shows.length ? { about: p.shows.map((x) => ({ '@type': 'Thing', name: x.label, url: `${store.site.origin}${x.url}` })) } : {}),
  };
  const what = `${set.one.charAt(0).toUpperCase()}${set.one.slice(1)}`;
  return page(store, {
    url: p.url, title: full, desc: `${p.title}. ${set.book ? `${what} of the ${set.label}, ${placeInBook(p)}` : `${what}, ${p.when}`}.`,
    hall: HALL, chapter: chapterOf(p), reach: p.shows.find((x) => x.reach)?.reach, image: imageOf(p), layout: 'p-record',
    head: raw(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`),
  }, body);
}

/** Writes the whole gallery. Returns the number of pages. */
export function picturePages(store: Store, out: Out): number {
  const g = gallery(store);
  if (!g.sets.length) return 0;
  let pages = indexPage(store, out, g);
  for (const s of g.sets) {
    if (s.set.book) pages += bookPages(store, out, g, s);
    else pages += listOf(store, out, {
      base: setUrl(s), title: s.set.title, lede: s.set.lede, list: s.list, count: countLine(s), crumbs: [TOP, HOME],
      foot: (notes) => h`${leftLine(s)}${text(store, s.set.id, setUrl(s), s.set.title, notes)}`,
    });
    for (const p of s.list) { out.page(p.url, picturePage(store, g, s, p)); pages++; }
  }
  // The whole list for a record with more early pictures than its page shows.
  for (const [id, list] of g.of) {
    if (list.length <= EARLY_CAP) continue;
    const r = store.byId.get(id)!;
    pages += listOf(store, out, {
      base: `${r.url}${EARLY_LIST}`, title: t('pic.of', r.label), full: t('pic.of', fullName(store, r)), lede: t('pic.of.lede', r.label), list, count: howMany(list.length, { one: t('pic.one'), many: t('pic.many') }),
      crumbs: [[r.url, r.label]], hall: store.schema.classes[r.cls].hall, chapter: r.chapter, reach: r.reach,
    });
  }
  return pages;
}
