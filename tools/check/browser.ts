// Checks that need a real browser: accessibility (axe-core, WCAG 2.2 AA), and every layout at fourteen screen
// sizes, from a small phone to a 4K projector, in both themes, with and without JavaScript, and in Room mode. In Chromium
// it also measures how much each page moves while it comes over a slow network.
//
//   npm run build && npm run check:browser [-- --quick] [-- --dist <folder>] [-- --only /places/from-here/,/people/]
//                                          [-- --visitors 4] [-- --engine webkit]
//
// --visitors is the number of pages that are open at the same time.
// --only looks at the named pages alone, after a repair. A merge needs the whole list.
// --engine is chromium, webkit (the engine of Safari and of every browser on an iPhone) or firefox. CI runs chromium; run
// the other two before a launch and after a change of the style sheets (`npx playwright install webkit firefox`).
// It serves dist/ on a free local port, opens one page of each template, and reports each problem with the page,
// the size and the element. It exits with 1 when it finds a problem.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium, firefox, webkit, type Page } from 'playwright';
import { ROOT } from './lib.ts';

const option = (name: string): string | undefined => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
const DIST = resolve(ROOT, option('--dist') ?? 'dist');
const quick = process.argv.includes('--quick');
const only = option('--only')?.split(',').filter(Boolean);
if (!existsSync(join(DIST, 'index.html'))) { console.error('The site is not built; run `npm run build` first.'); process.exit(2); }

export const SIZES: [string, number, number][] = [
  ['small phone', 320, 568], ['phone', 360, 740], ['phone', 390, 844], ['large phone', 430, 932],
  ['small phone on its side', 740, 360], ['phone on its side', 844, 390], ['tablet', 768, 1024], ['tablet on its side', 1024, 768],
  ['small laptop', 1280, 720], ['laptop', 1366, 768], ['laptop', 1440, 900], ['desktop or TV', 1920, 1080],
  ['large desktop', 2560, 1440], ['4K projector', 3840, 2160],
];

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };
// The pictures are not in dist/ (they are in the bucket). Each page says how large its pictures are, so the server
// remembers that and answers with an empty picture of the same shape: a page is measured with its pictures in place.
const pictures = new Map<string, [string, string]>();
let pictureWait = 0;
const remember = (html: string): void => {
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
    const [w, h] = [/\bwidth="(\d+)"/.exec(tag)?.[1], /\bheight="(\d+)"/.exec(tag)?.[1]];
    if (w && h) for (const [url] of tag.matchAll(/\/media\/[^\s"]+/g)) if (!pictures.has(url)) pictures.set(url, [w, h]);
  }
};
const server = createServer((req, res) => {
  let path = decodeURIComponent((req.url ?? '/').split('?')[0]);
  // No graph service stands behind this check: the address answers as the site Worker does when the service is away.
  if (path.startsWith('/api/graph/')) { res.writeHead(503, { 'content-type': 'application/json' }); res.end('{"error":"the graph service is away"}'); return; }
  if (path.endsWith('/')) path += 'index.html';
  const file = join(DIST, normalize(path));
  const size = pictures.get(path);
  if (size && !existsSync(file)) {
    // A real picture is large and comes after the words. In the part with the slow network this one waits too, so that a page
    // without room for it is found.
    setTimeout(() => {
      res.writeHead(200, { 'content-type': 'image/svg+xml' });
      res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}"><rect width="100%" height="100%" fill="#777"/></svg>`);
    }, pictureWait);
    return;
  }
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
    res.end(readFileSync(join(DIST, '404.html')));
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  const body = readFileSync(file);
  if (extname(file) === '.html') remember(body.toString('utf8'));
  res.end(body);
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const address = server.address();
const base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;

/** The addresses of all pages of this build. */
function sitemapUrls(): string[] {
  const urls: string[] = [];
  for (let i = 1; existsSync(join(DIST, 'sitemaps', `pages-${String(i).padStart(2, '0')}.xml`)); i++) {
    for (const m of readFileSync(join(DIST, 'sitemaps', `pages-${String(i).padStart(2, '0')}.xml`), 'utf8').matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)) urls.push(m[1]);
  }
  return urls;
}

/** One page of each template. Record pages: the first record of each class in the sitemap order. */
function samplePages(): string[] {
  const pages = ['/', '/time/', '/places/', '/collection/', '/people/', '/writing/', '/life/', '/stories/', '/search/', '/search/subjects/', '/places/from-here/', '/story/what-nobody-knows-yet/', '/place/luxor-governorate/from-here/', '/place/red-sea-governorate/from-here/', '/search/?q=mummies',
    '/people/all/', '/people/all/a/', '/time/centuries/', '/day/', '/day/07-23/', '/about/', '/about/licences/',
    '/about/data/', '/404.html',
    // The calendar: the rulers in order, and the two pages whose script sends the visitor on (see SENDS_ON).
    '/time/rulers/', '/time/today/', '/surprise/',
    // What to see: the choice of the governorate, and the longest list (Luxor), which is also made to be printed.
    '/places/to-see/', '/place/luxor-governorate/to-see/',
    // The search page with results that the script wrote: Latin, Arabic, and a common word with the filter.
    '/search/?q=kafr+el', '/search/?q=%D9%83%D9%81%D8%B1+%D8%A7%D8%A8%D9%88', '/search/?q=cairo',
    // A title before a name ("King Farouk" in Arabic), which the page drops and says so; and a subject asked for in Arabic.
    '/search/?q=%D8%A7%D9%84%D9%85%D9%84%D9%83+%D9%81%D8%A7%D8%B1%D9%88%D9%82', '/search/?q=%D8%B1%D9%85%D8%B6%D8%A7%D9%86',
    // A name that thousands of objects share (the answer is the list of them), and a museum number.
    '/search/?q=amulet', '/search/?q=26.7.1394',
    // The atlas: the first view, and a close view of the Delta with its villages.
    '/places/atlas/', '/places/atlas/#12/30.7865/31.0004',
    // The Writing hall: every sign on one page, and the list of the rulers with names in hieroglyphs.
    '/writing/signs/', '/writing/royal-names/',
    // The Connections explorer: the first view, and a question. The server of this check has no graph service, so
    // the second page is measured as a visitor sees it when the service is away.
    '/connections/', '/connections/?id=person/hatshepsut',
    // The gallery of early pictures: its first page, the plates of the book, a chapter, a list of a part, a plate,
    // a plate behind the notice, a photograph, and a search that finds a plate by its French title.
    '/collection/pictures/', '/collection/pictures/description-de-l-egypte/', '/collection/pictures/description-de-l-egypte/philae/',
    '/collection/pictures/description-de-l-egypte/part/antiquities-1/', '/collection/pictures/description-de-l-egypte/1268116/',
    '/collection/pictures/description-de-l-egypte/1267978/', '/collection/pictures/frith-egypt/1768041/', '/search/?q=mosqu%C3%A9e+de+Touloun',
    // Film, sound and shapes: the list, a film with captions in two languages, a sound, and an object with a 3D model.
    '/collection/film-sound-shapes/', '/collection/film-sound-shapes/frogs-ancient-egypt/', '/collection/film-sound-shapes/evening-tahrir-square/',
    '/object/petrie-uc15581/'];
  const urls = sitemapUrls();
  const first = (re: RegExp) => { const u = urls.find((x) => re.test(x)); if (u) pages.push(u); };
  for (const cls of ['person', 'place', 'monument', 'object', 'event', 'state', 'work', 'source', 'topic', 'deity', 'group', 'holder', 'sign', 'story', 'period', 'reach']) {
    first(new RegExp(`^/${cls}/[^/]+/$`));
  }
  // The slide show of a story: one slide to a screen, on a phone and on a television.
  first(/^\/story\/[^/]+\/show\/$/);
  first(/^\/at\/[^/]+\/[^/]+\/$/);
  first(/^\/year\/[^/]+\/$/);
  first(/^\/century\/[^/]+\/$/);
  first(/^\/[a-z]+\/[^/]+\/[a-z-]+\/2\/$/);
  // Records chosen because they are long or hold much mixed-script text.
  // Places: the Arabic index, a governorate with its long lists, a district, a city, a village with a name that
  // the museum spaced, and a place with a hand-written note.
  // Objects: the list of a shared name; an object with a picture, two whose picture is not shown (a depiction
  // of a prophet; the second had a picture that the review list hides), one whose picture is behind the notice
  // for human remains (a wrapped mummy), and a canopic jar whose picture needs no notice.
  first(/^\/collection\/named\/[^/]+\/$/);
  for (const u of ['/object/met-543866/', '/object/si-chndm-1902-1-14/', '/object/wellcome-bvfrue4z/', '/object/met-547696/', '/object/met-543952/']) if (urls.includes(u)) pages.push(u);
  first(/^\/places\/arabic\/$/);
  first(/^\/places\/arabic\/\d+\/$/);
  // A subject with its exhibit at the head, and a reach in a chapter of which no record is dated.
  for (const u of ['/topic/islam-in-egypt/', '/at/eastern-desert-red-sea/old-kingdom/']) if (urls.includes(u)) pages.push(u);
  for (const u of ['/place/giza-governorate/', '/place/markaz-zagazig/', '/place/cairo/', '/place/abd-al-halim/', '/place/tiran-island/',
    // A chapter that opens with a picture, an account that begins with the line under the title, a tomb with its owner.
    '/period/fatimid/', '/person/ibn-khaldun/', '/monument/kv11/', '/story/the-rosetta-stone/show/',
    '/person/hatshepsut/', '/monument/great-pyramid-of-giza/', '/period/new-kingdom/', '/at/thebes/new-kingdom/', '/person/saladin/',
    // Names in hieroglyphs: Hatshepsut above has a serekh and two cartouches; a ruler with a lost sign, and the
    // ruler with the widest cartouche. A sign with a few rulers, and a sign with more rulers than its page lists.
    '/person/djoser/', '/person/ptolemy-x-alexander-i/', '/sign/i6/', '/sign/n5/',
    // A person with a web address in the table of facts: the address and the number of its source are two targets.
    '/person/georges-moustaki/']) {
    if (urls.includes(u) && !pages.includes(u)) pages.push(u);
  }
  return quick ? pages.slice(0, 6) : pages;
}

/**
 * Pages whose script sends the visitor to another page, with the form of the address where the visitor must
 * arrive. With JavaScript the page that is measured is the page of arrival; without it, the page itself.
 */
const SENDS_ON: Record<string, RegExp> = { '/time/today/': /^\/day\/\d\d-\d\d\/$/, '/surprise/': /^\/[a-z]+\/[^/]+\/$/ };

type Finding = { page: string; where: string; message: string };
const findings: Finding[] = [];

/** Layout problems of the page as it is now. The code that runs in the page is in in-page.js. */
const IN_PAGE = readFileSync(join(import.meta.dirname, 'in-page.js'), 'utf8');
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(IN_PAGE) as Promise<string[]>;
}

const ENGINES = { chromium, firefox, webkit };
const engine = option('--engine') ?? 'chromium';
if (!(engine in ENGINES)) { console.error(`--engine is one of ${Object.keys(ENGINES).join(', ')}, not "${engine}".`); process.exit(2); }
const browser = await ENGINES[engine as keyof typeof ENGINES].launch();
const pages = only ?? samplePages();
console.log(`${engine} ${browser.version()}: ${pages.length} pages × ${SIZES.length} sizes, at ${base}${only ? ' (only the named pages, not the whole check)' : ''}`);

/** Looks at one page, at every size, and writes down what is wrong. */
async function look(page: Page, url: string, js: boolean): Promise<void> {
  let name = url;
  const add = (where: string, message: string) => { findings.push({ page: name, where, message }); };
  // A new fragment on the same page is no new load: leave the page first.
  if (url.includes('#')) await page.goto('about:blank');
  const res = await page.goto(base + url, { waitUntil: 'load' });
  if (!res || (res.status() !== 200 && url !== '/404.html')) return add('load', `the page answered ${res?.status()}`);
  if (js && SENDS_ON[url]) {
    const arrived = await page.waitForURL((u) => SENDS_ON[url].test(u.pathname) && u.pathname !== url, { timeout: 15_000, waitUntil: 'load' }).then(() => true, () => false);
    const now = new URL(page.url()).pathname;
    if (!arrived) return add('script', `the script did not send the visitor on in 15 s (the address is ${now})`);
    // The page of arrival must be a page of the museum. It is another one each time, so a finding names it.
    const there = await page.evaluate("fetch(location.pathname).then((r) => r.status)");
    if (there !== 200) return add('script', `the script sent the visitor to ${now}, which answers ${there}`);
    name = `${url} → ${now}`;
  }
  // A page that a script fills is measured when the script has finished. A script that does not finish is a finding.
  if (js) {
    const filled = url.startsWith('/search/?') ? '#results li, #results .find-note' : url.startsWith('/places/atlas/') ? '#atlas[data-ready]' : url.startsWith('/connections/') ? '#cx[data-ready]' : '';
    if (filled) await page.waitForSelector(filled, { state: 'attached', timeout: 60_000 }).catch(() => add('script', `the script of the page did not finish in 60 s (no ${filled})`));
  }
  // A show fits its text 200 ms after a change of size (site/scripts/show.js); a measure before that sees the old text.
  const settled = async () => {
    if (!js || !url.endsWith('/show/')) return;
    await page.waitForTimeout(400);
    await page.waitForSelector('[data-fitting]', { state: 'detached', timeout: 30_000 }).catch(() => add('script', 'the slides of the show did not come to rest in 30 s'));
  };
  // Without JavaScript four sizes are enough: the layout is the same, less the two switches.
  const sizes = js ? SIZES : SIZES.filter(([, w]) => w === 320 || w === 740 || w === 768 || w === 1920);
  for (const [label, w, hgt] of sizes) {
    await page.setViewportSize({ width: w, height: hgt });
    await settled();
    for (const message of await layoutProblems(page)) add(`${w}×${hgt} (${label})${js ? '' : ', no JavaScript'}`, message);
    // On a low screen the header leaves room for the page: its heading begins in the upper half.
    const top = hgt < 480 ? await page.evaluate("document.querySelector('h1')?.getBoundingClientRect().top + scrollY") as number : 0;
    if (top > hgt / 2) add(`${w}×${hgt} (${label})`, `the heading of the page begins at ${Math.round(top)}px, below the middle of the screen`);
  }
  if (!js) return;
  // Room mode, on a television and on a projector.
  for (const [w, hgt] of [[1920, 1080], [3840, 2160], [1280, 720]]) {
    await page.setViewportSize({ width: w, height: hgt });
    await page.evaluate("document.documentElement.setAttribute('data-room', '')");
    await settled();
    for (const message of await layoutProblems(page)) add(`${w}×${hgt}, Room mode`, message);
    await page.evaluate("document.documentElement.removeAttribute('data-room')");
  }
  // Accessibility, on a phone and on a laptop, in both themes.
  for (const scheme of ['dark', 'light'] as const) {
    // With reduced motion the colours change at once; without it axe can read a colour in the middle of the
    // 120 ms change from one theme to the other.
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.waitForTimeout(150);
    for (const [w, hgt] of [[390, 844], [1440, 900]]) {
      await page.setViewportSize({ width: w, height: hgt });
      // axe loses its place when a slide is divided while it reads.
      await settled();
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      for (const v of result.violations) {
        add(`axe, ${scheme}, ${w}×${hgt}`, `${v.id}: ${v.help} (${v.nodes.length} element${v.nodes.length > 1 ? 's' : ''}; first: ${v.nodes[0]?.target.join(' ')})`);
      }
    }
  }
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' });
}

/**
 * A page that comes over a slow network: nothing that the visitor sees jumps while it loads, nor while the visitor scrolls
 * and the pictures arrive. The number is Chromium's layout shift (0 is still; 0.1 is the limit that web.dev calls good), so
 * the other two engines skip this part. The first live day showed it: every file on this machine comes at once, and hid it.
 */
const STILL = 0.1;
async function lookAtMovement(page: Page, url: string): Promise<void> {
  for (const [w, hgt] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width: w, height: hgt });
    await page.goto('about:blank');
    await page.goto(base + url, { waitUntil: 'load' });
    await page.waitForTimeout(700);
    await page.evaluate("(async () => { for (let i = 0; i < 5 && scrollY + innerHeight < document.documentElement.scrollHeight - 8; i++) { scrollBy({ top: innerHeight * .9, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 260)); } })()");
    await page.waitForTimeout(700);
    const moves = await page.evaluate('window.__moves ?? []') as [number, string][];
    const sum = moves.reduce((a, [v]) => a + v, 0);
    if (sum > STILL) findings.push({ page: url, where: `${w}×${hgt}, a slow network`, message: `the page moves while it loads (${sum.toFixed(2)}, the limit is ${STILL}); most of all: ${moves.sort((a, b) => b[0] - a[0])[0]![1]}` });
  }
}
const WATCH = `window.__moves = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__moves.push([e.value, e.sources.slice(0, 3).map((s) => {
  const el = s.node?.nodeType === 1 ? s.node : s.node?.parentElement; return (el ? el.localName + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.split(' ')[0] : '') : '?') + ' from ' + Math.round(s.previousRect.y) + ' to ' + Math.round(s.currentRect.y); }).join(', ')]); }).observe({ type: 'layout-shift', buffered: true });`;

/** A show in a classroom: on a screen that people sit in front of, no slide but the last is taller than the screen, and no word is small. */
async function lookAtShow(page: Page, url: string): Promise<void> {
  await page.goto(base + url, { waitUntil: 'load' });
  await page.evaluate("for (const i of document.querySelectorAll('img')) i.loading = 'eager'");
  for (const [w, hgt] of [[1920, 1080], [1280, 720], [1366, 768], [1024, 768]]) {
    await page.setViewportSize({ width: w!, height: hgt! });
    await page.waitForTimeout(400);
    await page.waitForSelector('[data-fitting]', { state: 'detached', timeout: 30_000 }).catch(() => findings.push({ page: url, where: `${w}×${hgt}, the show`, message: 'the slides did not come to rest in 30 s' }));
    const bad = await page.evaluate(`[...document.querySelectorAll('[data-slide]:not(.slide-end)')].flatMap((s, i) => {
      const small = [...s.querySelectorAll('h1, h2, h3, h4, p, li, figcaption')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 12).length;
      return [...(s.scrollHeight > innerHeight + 2 ? ['slide ' + (i + 1) + ' is ' + (s.scrollHeight - innerHeight) + ' pixels taller than the screen'] : []), ...(small ? ['slide ' + (i + 1) + ' has type under 12 pixels'] : [])];
    })`) as string[];
    for (const message of bad) findings.push({ page: url, where: `${w}×${hgt}, the show`, message });
  }
}

/** The museum with a remote control: from the home page to a story, to a door, along the rulers and back, with arrows and Enter only. */
async function lookWithRemote(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const at = () => new URL(page.url()).pathname;
  const open = async (url: string) => { await page.goto(`${base}${url}?room=1`, { waitUntil: 'load' }); await page.waitForSelector('.room-keys', { timeout: 10_000 }); };
  const press = async (key: string, want: RegExp | undefined, what: string) => {
    const from = at();
    await page.keyboard.press(key);
    if (!want) return;
    const there = await page.waitForURL((u) => want.test(u.pathname) && u.pathname !== from, { timeout: 5_000, waitUntil: 'load' }).then(() => true, () => false);
    if (!there) findings.push({ page: from, where: 'remote control', message: `${what}: the key ${key} led to ${at()}` });
  };
  await open('/');
  if (!(await page.textContent('.room-keys'))?.includes('Enter')) findings.push({ page: '/', where: 'remote control', message: 'no line names the keys' });
  await press('ArrowRight', /^\/story\/[^/]+\/show\/$/, 'the walk along the river');
  await open('/');
  for (const message of await layoutProblems(page)) findings.push({ page: '/', where: '1920×1080, with the line of the keys', message });
  await press('ArrowDown', undefined, '');
  await press('Enter', /^\/reach\/[^/]+\/$/, 'a door on the picture of the night');
  if (existsSync(join(DIST, 'person/hatshepsut/index.html')) && existsSync(join(DIST, 'person/thutmose-iii/index.html'))) {
    await open('/person/hatshepsut/');
    await press('ArrowRight', /^\/person\/thutmose-iii\/$/, 'later from Hatshepsut');
    await page.waitForSelector('.room-keys');
    await press('ArrowLeft', /^\/person\/hatshepsut\/$/, 'and back again');
  }
}

// Several visitors at a time, each with a browser context of its own, take the next page from one list. A page that
// cannot be looked at (it does not load, the browser loses it) is a finding and does not end the check.
const VISITORS = Math.max(1, Number(option('--visitors') ?? 4));
try {
  for (const js of [true, false]) {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(VISITORS, pages.length) }, async () => {
      const context = await browser.newContext({ javaScriptEnabled: js, colorScheme: 'dark' });
      let page = await context.newPage();
      while (next < pages.length) {
        const url = pages[next++]!;
        try { await look(page, url, js); } catch (e) {
          findings.push({ page: url, where: js ? 'browser' : 'browser, no JavaScript', message: `the check could not finish: ${String(e).split('\n')[0]}` });
          await page.close().catch(() => {});
          page = await context.newPage();
        }
      }
      await context.close();
    }));
  }
  // The pages over a slow network. The two pages that send the visitor on are measured as pages of their own kind.
  if (engine === 'chromium') {
    const list = pages.filter((u) => !SENDS_ON[u] && !u.endsWith('/show/') && u !== '/404.html');
    let at = 0;
    pictureWait = 500;
    await Promise.all(Array.from({ length: Math.min(VISITORS, list.length) }, async () => {
      const context = await browser.newContext({ colorScheme: 'dark' });
      const page = await context.newPage();
      await page.addInitScript(WATCH);
      const wire = await context.newCDPSession(page);
      await wire.send('Network.enable');
      await wire.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1_250_000, uploadThroughput: 500_000 });
      while (at < list.length) {
        const url = list[at++]!;
        await lookAtMovement(page, url).catch((e) => { findings.push({ page: url, where: 'a slow network', message: `the check could not finish: ${String(e).split('\n')[0]}` }); });
      }
      await context.close();
    }));
  }
  pictureWait = 0;
  // Every show, and the way through the museum with a remote control.
  const shows = quick ? [] : (only ?? sitemapUrls()).filter((u) => /^\/story\/[^/]+\/show\/$/.test(u));
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(VISITORS, shows.length) }, async () => {
    const context = await browser.newContext({ colorScheme: 'dark', reducedMotion: 'reduce' });
    const page = await context.newPage();
    while (next < shows.length) await lookAtShow(page, shows[next++]!);
    await context.close();
  }));
  if (!only || only.includes('/')) {
    const context = await browser.newContext({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await lookWithRemote(await context.newPage()).catch((e) => { findings.push({ page: '/', where: 'remote control', message: `the check could not finish: ${String(e).split('\n')[0]}` }); });
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
findings.sort((x, y) => pages.indexOf(x.page.split(' ')[0]) - pages.indexOf(y.page.split(' ')[0]));
// The same problem on many sizes is reported once, with the number of places.
const grouped = new Map<string, { n: number; first: Finding }>();
for (const f of findings) {
  const key = `${f.page}|${f.message.replace(/\d+px/g, 'px').replace(/\d+×\d+/g, '')}`;
  const g = grouped.get(key);
  if (g) g.n++; else grouped.set(key, { n: 1, first: f });
}
for (const { n, first } of grouped.values()) console.log(`FAIL  ${first.page}  [${first.where}${n > 1 ? ` and ${n - 1} more` : ''}]  ${first.message}`);
console.log(findings.length ? `\n${grouped.size} problems (${findings.length} findings).` : '\nNo problem found.');
process.exit(findings.length ? 1 : 0);
