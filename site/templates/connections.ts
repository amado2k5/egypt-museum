// The Connections explorer: the one page of the museum that asks the graph service (/api/graph/…).
// Design: docs/engineering/16-connections.md. Every other page is complete without the service, and this page
// says so: without the script, or when the service is away, it points to the record pages, which list the same
// connections from the same records.
import { NOT_LOADED } from '../../tools/graph/project.ts';
import { h, raw, type Raw } from '../lib/html.ts';
import type { Out } from '../lib/out.ts';
import type { R, Store } from '../lib/store.ts';
import { t } from '../lib/strings.ts';
import { crumbs } from './parts.ts';
import { page } from './shell.ts';

export const CONNECTIONS_URL = '/connections/';
const CSS = raw('<link rel="stylesheet" href="/assets/connections.css">');

/** True when the graph holds the record: the classes that the projection leaves out have no node, and a story is made by the build. */
export function inGraph(r: R): boolean {
  return !(NOT_LOADED as readonly string[]).includes(r.cls) && r.cls !== 'story';
}

/** The address of the explorer with one record in the middle, or with the way between two records. */
export function connectionsUrl(id: string, to?: string): string {
  return `${CONNECTIONS_URL}?id=${id}${to ? `&to=${to}` : ''}`;
}

// Records to start with. A record that the museum does not hold (yet) is left out, so the page never links to nothing.
const ONE = ['person/hatshepsut', 'person/ramesses-ii', 'person/cleopatra', 'person/ahmad-ibn-tulun', 'person/baybars', 'person/muhammad-ali',
  'person/umm-kulthum', 'object/rosetta-stone', 'monument/great-pyramid-of-giza', 'monument/karnak-temple-complex', 'place/aswan', 'state/fatimid-caliphate'];
const TWO: [string, string][] = [['person/hatshepsut', 'person/thutmose-iii'], ['object/rosetta-stone', 'place/alexandria'],
  ['person/imhotep', 'monument/great-pyramid-of-giza'], ['person/tutankhamun', 'person/ramesses-ii'], ['person/cleopatra', 'person/muhammad-ali'],
  ['place/aswan', 'place/cairo']];

/** The words of the script. They are in the page, so the script holds no text of the interface. */
export function scriptStrings(): Record<string, string> {
  const keys = ['loading', 'away', 'busy', 'missing', 'bad', 'none', 'noneFound', 'open', 'pageOf', 'page', 'links', 'noLinks', 'firstOf', 'lines',
    'step1', 'steps', 'cut', 'prov', 'in', 'fromTo', 'found1', 'foundN', 'way', 'notFound', 'weak', 'allOf', 'graph', 'bce', 'ce',
    'line.back.child_of', 'line.forward.child_of', 'line.back.follows', 'line.forward.follows', 'line.back.successor_of', 'line.forward.successor_of'];
  return Object.fromEntries(keys.map((k) => [k, t(`cx.${k}`)]));
}

/** The kinds whose name is not the kind itself with spaces ("pyramid-complex" reads "pyramid complex" without help). */
function kindNames(store: Store): Record<string, string> {
  const out: Record<string, string> = {};
  for (const kinds of Object.values(store.schema.kinds)) {
    for (const [slug, [one]] of Object.entries(kinds)) if (one.toLowerCase() !== slug.replaceAll('-', ' ')) out[slug] = one;
  }
  return out;
}

export function connectionsPage(store: Store, out: Out): number {
  const have = (id: string) => { const r = store.byId.get(id); return r && inGraph(r) ? r : undefined; };
  const one = ONE.map(have).filter((r): r is R => !!r);
  const two = TWO.map(([a, b]) => [have(a), have(b)] as const).filter((p): p is readonly [R, R] => !!p[0] && !!p[1]);
  const predicates = Object.fromEntries(Object.entries(store.schema.predicates).map(([k, p]) => [k, [p.out, p.in]]));
  const body = h`<div class="hall hall-connections">${crumbs([])}
<header class="hall-head"><h1>${t('cx.title')}</h1><p class="lede">${t('cx.lede')}</p></header>
<form id="cx-form" class="cx-form" action="${CONNECTIONS_URL}" method="get" hidden>
<div class="cx-pick"><label for="cx-a">${t('cx.pickA')}</label><input id="cx-a" type="search" autocomplete="off" spellcheck="false" placeholder="${t('cx.tryA')}"><input type="hidden" name="id"></div>
<div class="cx-pick"><label for="cx-b">${t('cx.pickB')} <span class="opt">${t('cx.optional')}</span></label><input id="cx-b" type="search" autocomplete="off" spellcheck="false" placeholder="${t('cx.tryB')}"><input type="hidden" name="to"></div>
<button type="submit">${t('cx.show')}</button>
</form>
<p id="cx-status" class="cx-status" role="status"></p>
<div id="cx" data-strings="${JSON.stringify(scriptStrings())}" data-predicates="${JSON.stringify(predicates)}" data-kinds="${JSON.stringify(kindNames(store))}"></div>
<noscript><p class="cx-note">${t('cx.noscript')}</p></noscript>
${one.length ? h`<section aria-labelledby="h-one"><h2 id="h-one">${t('cx.startOne')}</h2><ul class="cx-try">${one.map((r) => h`<li><a href="${connectionsUrl(r.id)}">${r.label}</a></li>`)}</ul></section>` : ''}
${two.length ? h`<section aria-labelledby="h-two"><h2 id="h-two">${t('cx.startTwo')}</h2><ul class="cx-try">${two.map(([a, b]) => h`<li><a href="${connectionsUrl(a.id, b.id)}">${t('cx.pair', a.label, b.label)}</a></li>`)}</ul></section>` : ''}
<section aria-labelledby="h-how"><h2 id="h-how">${t('cx.howTitle')}</h2>
<p>${t('cx.how1')}</p><p>${t('cx.how2')}</p>
<p><a href="/about/data/">${t('cx.howData')}</a></p></section></div>`;
  out.page(CONNECTIONS_URL, page(store, { url: CONNECTIONS_URL, title: t('cx.title'), desc: t('cx.lede'), layout: 'p-hall', head: CSS,
    scripts: ['/assets/connections.js'] }, body));
  return 1;
}

/** The link from a record page to the explorer with that record in the middle. */
export function exploreLink(r: R): Raw | '' {
  return inGraph(r) ? h`<p class="cx-link"><a href="${connectionsUrl(r.id)}">${t('cx.fromRecord', r.label)}</a></p>` : '';
}
