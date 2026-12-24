// The early pictures on the page of a record: up to six of them with a link to the rest, and the pair "then and
// now". The gallery itself is in templates/pictures.ts. Design: docs/engineering/17-plates.md.
import { h, num, type Raw } from '../lib/html.ts';
import { BOOK, gallery, PICTURES, placeInBook, thenAndNow, type EarlyPicture, type Pair } from '../lib/early.ts';
import type { R, Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { countHead, figure } from './parts.ts';

/** How many early pictures the page of a record shows before it links to the rest. */
export const EARLY_CAP = 6;
/** The last part of the address of the list of all early pictures of a record. */
export const EARLY_LIST = 'early-pictures/';

/** "898 plates", "1 photograph". */
export function howMany(n: number, set: { one: string; many: string }): string {
  return `${num(n)} ${n === 1 ? set.one : set.many}`;
}

/** The line under a picture in a list: the place in the book for a plate, the date for another picture. */
function under(p: EarlyPicture): string {
  return p.set.book ? placeInBook(p) : p.when;
}

/**
 * One picture in a list. The words are the link, so the picture itself has no text of its own. A picture of human
 * remains is named and not shown: it stands behind the notice of its own page.
 */
export function tile(p: EarlyPicture): Raw {
  const f = p.r.file!;
  const w = f.w[0];
  const ratio = f.ow && f.oh ? f.oh / f.ow : 0.75;
  const veiled = p.r.flags?.includes('human-remains');
  return h`<li class="tile"><a href="${p.url}">${veiled ? '' : h`<img src="/media/${f.base}-${w}.${f.fmt}" width="${w}" height="${Math.round(w * ratio)}" alt="" loading="lazy" decoding="async">`}<span class="t">${p.title}</span></a><span class="meta">${under(p)}</span>${
    veiled ? h`<span class="meta veiled">${t('pic.veiled')}</span>` : ''}</li>`;
}

export function tiles(list: EarlyPicture[]): Raw {
  return h`<ul class="tiles">${list.map(tile)}</ul>`;
}

/** The early pictures of a record that its page does not show elsewhere: not its own pictures, and not the pair. */
export function earlyOf(store: Store, r: Pick<R, 'id' | 'img'>): { all: EarlyPicture[]; shown: EarlyPicture[] } {
  const all = gallery(store).of.get(r.id) ?? [];
  const pair = thenAndNow(store, r)?.then;
  return { all, shown: all.filter((p) => !r.img?.includes(p.r.id) && p !== pair).slice(0, EARLY_CAP) };
}

/** The section "Early pictures" of a record page. The page of the book leads to the gallery of its plates. */
export function earlySection(store: Store, r: R): Raw | '' {
  const book = gallery(store).sets.find((s) => s.set.id === BOOK);
  if (book && r.id === book.list[0].r.rel?.find((e) => e[0] === 'plate_of')?.[1]) {
    return h`<section class="early" aria-labelledby="h-early"><h2 id="h-early">${t('pic.sect.work')}</h2><p>${t('pic.sect.work.text', num(book.list.length))} <a href="${PICTURES}${BOOK}/">${t('pic.sect.work.link')}</a>.</p>${tiles(startOf(book.set.start, book.list).slice(0, EARLY_CAP))}</section>`;
  }
  const { all, shown } = earlyOf(store, r);
  if (!shown.length) return '';
  return h`<section class="early" aria-labelledby="h-early">${countHead(2, t('pic.sect'), all.length, 'h-early')}${tiles(shown)}${
    all.length > EARLY_CAP ? h`<p class="more"><a href="${r.url}${EARLY_LIST}">${t('pic.sect.all', num(all.length))}</a></p>` : ''}</section>`;
}

/** The pictures that a set names as its start, in that order. */
export function startOf(start: string[] | undefined, list: EarlyPicture[]): EarlyPicture[] {
  return (start ?? []).map((end) => {
    const p = list.find((x) => x.r.id.endsWith(`-${end}`));
    if (!p) throw new Error(`schema/early-pictures/sets.json names the picture "${end}" as a start; its set does not have it`);
    return p;
  });
}

/**
 * An old plate and a photograph of our time of one monument, side by side, each with its date. When the photograph
 * leads the page (`lead`), a sentence points to it: a page does not show one picture twice.
 */
export function pairSection(store: Store, pair: Pair | undefined, lead?: string): Raw | '' {
  if (!pair) return '';
  return h`<section class="then-now" aria-labelledby="h-then"><h2 id="h-then">${t('pic.then')}</h2><p>${t('pic.then.note')}</p>
<div class="pair"><div><h3>${t('pic.then.old', pair.then.when)}</h3>${figure(store, pair.then.r.id)}</div>
<div><h3>${t('pic.then.new', pair.nowWhen)}</h3>${
    pair.now.id === lead ? h`<p>${t('pic.then.above')}</p>` : figure(store, pair.now.id)}</div></div></section>`;
}

export function thenNowSection(store: Store, r: R): Raw | '' {
  return r.cls === 'monument' || r.cls === 'place' ? pairSection(store, thenAndNow(store, r), r.img?.[0]) : '';
}
