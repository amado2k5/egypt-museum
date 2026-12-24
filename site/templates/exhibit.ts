// The card of an exhibit at the head of the page of its subject. "Islam in Egypt" was a name and one line, and the
// exhibit on the faiths of Egypt stood behind one small link far down. The pairs are chosen by hand: site/config/exhibits.json.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../tools/ingest/lib/paths.ts';
import { h, raw, type Raw } from '../lib/html.ts';
import { resolve } from '../lib/guides.ts';
import type { R, Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { kindLabel, link, neverShown, thumb } from './parts.ts';

let read: Record<string, string> | undefined;
export function exhibitOf(id: string): string | undefined {
  read ??= (JSON.parse(readFileSync(join(ROOT, 'site', 'config', 'exhibits.json'), 'utf8')) as { of: Record<string, string> }).of;
  return Object.hasOwn(read, id) ? read[id] : undefined;
}

/** The card, or nothing for a record that is the subject of no exhibit. */
export function exhibitSection(store: Store, r: R, target = exhibitOf(r.id)): Raw | '' {
  if (!target) return '';
  const at = resolve(store, target);
  const story = store.byId.get(target.split('#')[0]);
  if (!at || !story) throw new Error(`site/config/exhibits.json: ${r.id} names ${target}, and the museum has no such exhibit or part`);
  // Beside the name of a prophet no picture stands, also not the picture of an exhibit: it could be taken for his.
  return h`<aside class="exhibit" aria-labelledby="h-exhibit"><h2 id="h-exhibit">${t('rec.exhibit')}</h2>
<ul class="cards"><li class="card">${neverShown(r) ? '' : thumb(store, story)}<a href="${at.url}">${at.label}</a><span class="meta">${kindLabel(store, story)}</span>${
    story.desc ? h`<span class="desc">${story.desc}</span>` : ''}${
    target.includes('#') ? h`<span class="desc">${raw(t('rec.exhibit.whole', String(link(story))))}</span>` : ''}</li></ul></aside>`;
}
