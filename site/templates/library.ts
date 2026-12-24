// "In the library": the pages of open books that name a record, with a link to the scanned page. A machine makes
// the list (tools/ingest/library-matches.py), and the section says so. Rules: docs/engineering/10, section 7.
import { h, num, type Raw } from '../lib/html.ts';
import type { LibraryHit, R, Store } from '../lib/store.ts';
import { partAt } from '../lib/source-parts.ts';
import { t } from '../lib/strings.ts';

type Volume = { v?: string; ia?: string; pg?: string };

/**
 * Where a page of a book opens. A scan of the Internet Archive opens at the page: page N of the index is the leaf
 * n<N-1> of its reader (lesson index-page-is-the-scan-leaf). Any other book opens at its own page on the web.
 */
export function placeOfHit(book: R, hit: LibraryHit): string | undefined {
  const vols = (Array.isArray(book.x?.vols) ? book.x.vols : []) as Volume[];
  const vol = hit.v === undefined ? vols[0] : vols.find((x) => String(x.v) === String(hit.v));
  if (vol?.ia && hit.p) return `https://archive.org/details/${vol.ia}/page/n${hit.p - 1}`;
  return book.page;
}

/** The section of a record page, or nothing when no open book names the record. */
export function librarySection(store: Store, id: string): Raw | '' {
  const rows: Raw[] = [];
  for (const hit of store.library.get(id) ?? []) {
    // A part of a scan can be a work of its own: a modern translation bound with an old text.
    const part = hit.p ? partAt(hit.s, hit.v, hit.p) : undefined;
    const book = store.byId.get(part?.id ?? hit.s);
    const to = part?.url ?? (book && placeOfHit(store.byId.get(hit.s) ?? book, hit));
    if (!book || !to) continue;
    const fact = (k: string) => book.facts?.find((f) => f.k === k)?.v;
    const author = fact('author');
    // The years of the author's life and the word "author" are for a catalogue: a reader wants the name and the year of the book.
    const name = typeof author === 'string' ? author.split(';')[0].replace(/,?\s*(?:b\.|d\.|ca\.)?\s*\d{0,4}\??\s*-\s*(?:ca\.)?\s*\d{0,4}\??(?=,|$)/g, '').replace(/,\s*(?:author|editor|ed|translator|tr)\.?$/i, '').replace(/[\s,]+$/, '').trim() : '';
    const by = [name, String(fact('year') ?? '')].filter(Boolean).join(' · ');
    const vols = Number(fact('volumes') ?? 1);
    const where = part ? part.loc[0].toUpperCase() + part.loc.slice(1) : hit.p
      ? (vols > 1 && hit.v !== undefined ? t('rec.library.volPage', String(hit.v), String(hit.p)) : t('rec.library.page', String(hit.p)))
      : t('rec.library.open');
    rows.push(h`<li><a class="book" href="${book.url}">${book.label}</a>${by ? h` <span class="by">${by}</span>` : ''}
<span class="at"><a class="ext" href="${to}" rel="external">${where}</a>${hit.n > 1 ? h` · ${t('rec.library.pages', num(hit.n))}` : ''}</span></li>`);
  }
  if (!rows.length) return '';
  return h`<section class="library" aria-labelledby="h-library"><h2 id="h-library">${t('rec.library')}</h2>
<p class="library-note">${t('rec.library.note')}</p><ul class="books">${rows}</ul></section>`;
}
