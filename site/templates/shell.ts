// The parts that every page shares: the head, the header, the locator (the Ribbon and the River) and the footer.
// Nothing here may change between builds of the same schema: no date, no count, no version (decision D18).
import { API_CATALOG, API_PAGE, MCP_PATH, OPENAPI } from '../../workers/site/src/route.js';
import { FIRST_FONTS, HIERO_CSS } from '../lib/assets.ts';
import { h, raw, type Raw } from '../lib/html.ts';
import { span } from '../lib/dates.ts';
import { dataTermsLine } from '../lib/licence.ts';
import { t } from '../lib/strings.ts';
import { chapterPrecision } from '../../tools/ingest/lib/chronology.ts';
import type { Store } from '../lib/store.ts';
import { AV_HEAD, hasModel, MODEL_JS } from './model.ts';

export type PageOpts = {
  /** The address of the page, starting and ending with a slash. */
  url: string;
  title: string;
  desc?: string;
  /** Ids of the chapter and the reach that the page belongs to. */
  chapter?: string;
  reach?: string;
  /** The hall that is marked in the header. */
  hall?: string;
  /** Extra elements for the head (JSON-LD, extra styles or scripts for one page family). */
  head?: Raw;
  /** The picture of the page (the path of a derivative). A link preview shows its card (`cardOf`). */
  image?: string;
  /** Layout class on <body>. */
  layout?: string;
  /** False for pages that search engines should not list (the 404 page). */
  index?: boolean;
  /** Extra scripts at the end of the body. */
  scripts?: string[];
};

/** The card of a page that has no picture of its own (tools/dev/share-card.ts). */
const MUSEUM_CARD = '/share.jpg';
/**
 * The preview card of a picture: `/media/met/5-960.avif` gives `/media/share/met/5.jpg`. Many programs that make a
 * preview do not show AVIF, and every card has the shape that they ask for (tools/media/share.ts, D356).
 */
export function cardOf(image: string | undefined): string {
  const base = /^\/media\/(.+)-\d+\.avif$/.exec(image ?? '')?.[1];
  return base ? `/media/share/${base}.jpg` : MUSEUM_CARD;
}

const slugOf = (id: string) => id.slice(id.indexOf('/') + 1);

/** The years of a chapter, with "c." where the chronology is approximate: "c. 1548–c. 1086 BCE". */
export function chapterYears(c: { start: number; end: number | null; shown_start?: string }): string {
  const at = (y: number) => ({ y, p: chapterPrecision(y) });
  if (c.start < -100000) return span(undefined, at(c.end!), { until: 'to' });
  if (c.end === null) return `${c.start} to the present`;
  return span(at(c.start), at(c.end));
}

const locatorCache = new Map<string, Raw>();

/**
 * The locator. A page that has a reach keeps it when the visitor moves in time, and a page that has a chapter
 * keeps it when the visitor moves along the River: the links then go to the crossing of the two.
 */
function locator(store: Store, chapter?: string, reach?: string): Raw {
  const key = `${chapter ?? ''}|${reach ?? ''}`;
  const hit = locatorCache.get(key);
  if (hit) return hit;
  const cNow = store.chapters.find((c) => c.id === chapter);
  const rNow = store.reaches.find((r) => r.id === reach);
  const ribbon = store.chapters.map((c) => {
    const href = rNow ? `/at/${slugOf(rNow.id)}/${slugOf(c.id)}/` : `/${c.id}/`;
    // The chapter before and the chapter after the one of the page: a wide screen shows their names.
    const near = cNow && Math.abs(c.n - cNow.n) === 1;
    return h`<li${near ? raw(' class="nb"') : ''}><a href="${href}" data-c="${slugOf(c.id)}"${c.id === chapter ? raw(' aria-current="true"') : ''}><span class="n">${c.n}</span><span class="l">${c.label}<span class="y">, ${chapterYears(c)}</span></span></a></li>`;
  });
  const river = store.reaches.map((r) => {
    const href = cNow ? `/at/${slugOf(r.id)}/${slugOf(cNow.id)}/` : `/${r.id}/`;
    return h`<li class="${r.beside ? 'beside' : 'on-river'}"><a href="${href}" data-r="${slugOf(r.id)}"${r.id === reach ? raw(' aria-current="true"') : ''}><span class="l">${r.short}</span></a></li>`;
  });
  const out = h`<nav class="ribbon" aria-label="${t('loc.ribbon')}"><p class="now"><span class="k">${t('loc.when')}</span> ${cNow
    ? h`<a href="/${cNow.id}/">${cNow.label}</a> <span class="y">${chapterYears(cNow)}</span>`
    : h`<a href="/time/">${t('loc.allTime')}</a>`}</p>
<ol>${ribbon}</ol></nav>
<nav class="river" aria-label="${t('loc.river')}"><p class="now"><span class="k">${t('loc.where')}</span> ${rNow
    ? h`<a href="/${rNow.id}/">${rNow.label}</a>`
    : h`<a href="/places/">${t('loc.allPlaces')}</a>`}</p>
<ol>${river}</ol></nav>`;
  locatorCache.set(key, out);
  return out;
}

let headerCache: Map<string, Raw> | undefined;
function header(store: Store, hall?: string): Raw {
  headerCache ??= new Map();
  const hit = headerCache.get(hall ?? '');
  if (hit) return hit;
  const halls = (store.site.halls as { id: string; path: string }[]).map((x) =>
    h`<li><a href="${x.path}"${x.id === hall ? raw(' aria-current="page"') : ''}>${t(`nav.${x.id}`)}</a></li>`);
  // What a visitor can give stands after the halls, on every page: time, a purchase, money (D377).
  const give = [h`<li class="give"><a href="/about/volunteer/">${t('nav.volunteer')}</a></li>`,
    h`<li class="give"><a href="${store.site.shop}" rel="external">${t('nav.shop')}</a></li>`,
    h`<li class="give"><a href="/about/donate/">${t('nav.donate')}</a></li>`];
  const out = h`<header class="site-head">
<a class="mark" href="/" aria-label="${t('site.home')}"><span class="mark-e" aria-hidden="true"></span><span class="mark-g" aria-hidden="true"></span><span class="mark-n">${t('mark.name')}</span> <span class="mark-s">${t('mark.sub')}</span></a>
<nav class="halls" aria-label="${t('nav.halls')}"><ul>${halls}${give}</ul></nav>
<a class="find-link" href="/search/"${hall === 'search' ? raw(' aria-current="page"') : ''}>${t('nav.search')}</a>
<form class="find" action="/search/" role="search" aria-label="${t('find.name')}"><label class="vh" for="q">${t('find.label')}</label><input id="q" name="q" type="search" placeholder="${t('find.placeholder')}" autocomplete="off" spellcheck="false"><button type="submit">${t('find.button')}</button></form>
<div class="switches" hidden><button type="button" class="sw" data-switch="theme"><span class="sw-i" aria-hidden="true"></span><span class="sw-t">${t('switch.theme')}</span></button><button type="button" class="sw" data-switch="room" aria-pressed="false" title="${t('switch.room.hint')}">${t('switch.room')}</button></div>
</header>`;
  headerCache.set(hall ?? '', out);
  return out;
}

let footerCache: Raw | undefined;
function footer(store: Store): Raw {
  if (footerCache) return footerCache;
  const link = (href: string, key: string) => h`<li><a href="${href}">${t(key)}</a></li>`;
  footerCache = h`<footer class="site-foot">
<nav aria-label="${t('foot.part')}"><h2>${t('foot.part')}</h2><ul>${[
    link('/about/volunteer/', 'foot.volunteer'), link('/about/donate/', 'foot.donate'),
    h`<li><a href="${store.site.shop}" rel="external">${t('foot.shop')}</a></li>`,
    link('/about/help/', 'foot.help'),
    h`<li><a href="mailto:${store.site.email}">${store.site.email}</a></li>`]}</ul></nav>
<nav aria-label="${t('foot.museum')}"><h2>${t('foot.museum')}</h2><ul>${[
    link('/about/', 'foot.about'), link('/about/method/', 'foot.method'), link('/about/sources/', 'foot.sources'),
    link('/about/cite/', 'foot.cite'), link('/about/changelog/', 'foot.changelog'),
    link('/about/press/', 'foot.press')]}</ul></nav>
<nav aria-label="${t('foot.legal')}"><h2>${t('foot.legal')}</h2><ul>${[
    link('/about/privacy/', 'foot.privacy'), link('/about/disclaimer/', 'foot.disclaimer'),
    link('/about/licences/', 'foot.licences'), link('/about/accessibility/', 'foot.accessibility'),
    link('/about/report/', 'foot.report')]}</ul></nav>
<nav aria-label="${t('foot.open')}"><h2>${t('foot.open')}</h2><ul>${[
    link('/about/data/', 'foot.data'), link('/about/api/', 'foot.api'), link('/about/api/#a-for-ai-assistants-mcp', 'foot.mcp'),
    h`<li><a href="${store.site.repository}" rel="external">${t('foot.code')}</a></li>`,
    h`<li><a href="${store.site.parent.url}" rel="external">${t('foot.parent')}</a></li>`]}</ul></nav>
<p class="foot-line"><span class="foot-e" aria-hidden="true"></span>${t('foot.line', dataTermsLine(store))}</p>
</footer>`;
  return footerCache;
}

/** A whole page. `body` is the content of <main>. */
export function page(store: Store, o: PageOpts, body: Raw): string {
  const site = store.site;
  const title = o.url === '/' ? t('site.title') : `${o.title} · ${t('site.title')}`;
  const canonical = `${site.origin}${o.url}`;
  const desc = (o.desc ?? site.tagline).replace(/\s+/g, ' ').trim().slice(0, 300);
  // The page of a record names the same record in the API, so a program that reads the page need not take it apart (D379).
  const asJson = store.byId.has(o.url.slice(1, -1)) ? `/api/v1${o.url.slice(0, -1)}.json` : undefined;
  const cSlug = o.chapter ? slugOf(o.chapter) : undefined;
  const rSlug = o.reach ? slugOf(o.reach) : undefined;
  // A page with a 3D model loads the viewer and its style.
  const model = hasModel(body);
  const scripts = ['/assets/site.js', ...(o.scripts ?? []), ...(model ? [MODEL_JS] : [])];
  // A page that shows hieroglyphs loads their stylesheet (the font subsets and the layout classes).
  const hiero = body.s.includes('class="hiero');
  // From the home page the walk along the whole river comes next: the right key of a remote control starts it. It is no
  // <link rel="next">: Firefox fetches such a page early, and the Content-Security-Policy refuses that with an error.
  const walk = o.url === '/' ? [...store.stories.values()].find((s) => s.kind === 'walk') : undefined;
  return h`<!doctype html>
<html lang="${site.lang}"${cSlug ? raw(` data-chapter="${cSlug}"`) : ''}${rSlug ? raw(` data-reach="${rSlug}"`) : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
${o.index === false ? raw('<meta name="robots" content="noindex">') : h`<link rel="canonical" href="${canonical}">`}
<meta name="color-scheme" content="dark light">
${raw(FIRST_FONTS)}
<link rel="stylesheet" href="/assets/site.css">${hiero ? raw(`\n<link rel="stylesheet" href="${HIERO_CSS}">`) : ''}${model ? h`
${AV_HEAD}` : ''}
<script src="/assets/theme.js"></script>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="sitemap" href="/sitemap.xml" type="application/xml">
<link rel="alternate" href="/llms.txt" type="text/plain" title="${t('site.llms')}">
<link rel="api-catalog" href="${API_CATALOG}" type="application/linkset+json">
<link rel="service-desc" href="${OPENAPI}" type="application/vnd.oai.openapi+json" title="${t('site.api')}">
<link rel="service-doc" href="${API_PAGE}" type="text/html">
<meta name="mcp-server" content="${site.origin}${MCP_PATH}">${asJson ? h`
<link rel="alternate" href="${asJson}" type="application/json">` : ''}
<meta property="og:site_name" content="${t('site.title')}">
<meta property="og:type" content="website">
<meta property="og:title" content="${o.title}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${site.origin}${cardOf(o.image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${cardOf(o.image) === MUSEUM_CARD ? t('share.alt') : o.title}">
<meta name="twitter:card" content="summary_large_image">
${o.head ?? ''}
</head>
<body${o.layout ? raw(` class="${o.layout}"`) : ''}${walk ? h` data-next="/story/${walk.slug}/show/" data-next-title="${walk.title}"` : ''}>
<a class="skip" href="#main">${t('site.skip')}</a>
${header(store, o.hall)}
${locator(store, o.chapter, o.reach)}
<main id="main" tabindex="-1">
${body}
</main>
${footer(store)}
${scripts.map((s) => h`<script type="module" src="${s}"></script>`)}
</body>
</html>
`.s;
}
