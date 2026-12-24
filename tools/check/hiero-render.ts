// The browser test of the hieroglyph engine (docs/engineering/05-hieroglyphs.md, section 6).
//
// It draws every string of the test set three ways, side by side, in Chromium, Firefox and WebKit, in the dark
// and the light theme:
//   A. the build-time layout of site/lib/hiero (real characters, placed by classes);
//   B. the plain Unicode string in the NewGardiner Omni font, which reads the format controls itself;
//   C. the plain Unicode string in the Egyptian Text font, which does the same.
// It then
//   - compares the boxes of A across the three browsers: the box of each element, and the ink of each quadrat
//     as a screenshot shows it. They must agree within 2% of an em. The ink is read from a second page that
//     shows A alone at twice the size, where a device pixel is 0.005 em. In the page of the three renderings a
//     device pixel is 0.01 em, and the browsers round each sign to whole pixels, so the ink of that page
//     cannot be compared to 2% of an em; its largest difference is printed for information;
//   - selects each string of A and copies it, and requires the full Unicode sequence back;
//   - records the size of B and C in each browser, so a reader can see where the browsers differ;
//   - saves screenshots for a person to read.
// The page is served with a Content-Security-Policy that forbids inline styles.
//
// Run on the Mac, after tools/fonts/fetch-hiero.py and tools/fonts/subset-hiero.py:
//   PLAYWRIGHT_BROWSERS_PATH=/Volumes/egypt-build/pw-browsers node tools/check/hiero-render.ts
// Options:
//   --out <folder>     where the screenshots and report.json go (default /Volumes/egypt-build/out/hiero)
//   --omni <file>      the font of B, a file of site/fonts/src (default NewGardinerOmni2d4.ttf, the variant
//                      that its author says browsers handle best)
//   --engines <list>   the browsers to run, with commas (default chromium,firefox,webkit). A run with fewer
//                      than the three is for finding a fault; it is not the test.
//   --wikipedia        also fetch Wikipedia's own rendering of each string through the MediaWiki API and put
//                      it beside A in a reference sheet (wikipedia-reference.png). Nothing of it is committed.
// The check that runs in continuous integration is tools/check/hiero.ts; it needs no browser.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { chromium, firefox, webkit, type Browser, type BrowserType, type Page } from 'playwright';
import sharp from 'sharp';
import { renderHieroReport } from '../../site/lib/hiero/render.ts';
import { readTestSet, type TestString } from './hiero-set.ts';
import { ROOT } from './lib.ts';

const args = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const OUT = resolve(option('--out') ?? '/Volumes/egypt-build/out/hiero');
const WITH_WIKIPEDIA = args.includes('--wikipedia');
const OMNI = option('--omni') ?? 'NewGardinerOmni2d4.ttf';
const USER_AGENT = 'islam.museum research (https://islam.museum)';

const EM = 50; // CSS pixels of one em of hieroglyphic text in the test page
const INK_EM = 100; // the same in the page that the ink is read from
const SCALE = 2; // device pixels for each CSS pixel
const TOLERANCE = 0.02; // of an em
const ROWS_PER_SHEET = 8;
const THEMES = {
  dark: { background: '#0c0a07', text: '#d4af37' },
  light: { background: '#f6efe0', text: '#1c1710' },
} as const;
type Theme = keyof typeof THEMES;
const ALL_ENGINES: [string, BrowserType][] = [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]];
const WANTED = (option('--engines') ?? ALL_ENGINES.map(([name]) => name).join(',')).split(',');
const ENGINES = ALL_ENGINES.filter(([name]) => WANTED.includes(name));

const escapeText = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------- the page

function pageCss(): string {
  return `
@font-face{font-family:"Omni";src:url(/site/fonts/src/${OMNI}) format("truetype")}
@font-face{font-family:"Egyptian Text";src:url(/site/fonts/src/EgyptianText.ttf) format("truetype")}
html{font:16px/1.4 system-ui,sans-serif}
body{margin:16px}
html.dark{background:${THEMES.dark.background};color:${THEMES.dark.text}}
html.light{background:${THEMES.light.background};color:${THEMES.light.text}}
table{border-collapse:collapse;margin:0 0 24px}
th,td{border:1px solid rgba(128,128,128,.35);padding:14px 16px;text-align:left;vertical-align:middle}
th{font-weight:400;width:230px;font-size:13px}
th b{font-size:15px}
thead th{font-size:13px;padding:6px 16px}
td.a{font-size:${EM / 1.6}px;min-width:330px;white-space:nowrap}
td.b,td.c{font-size:${EM}px;line-height:1.3;min-width:330px;white-space:nowrap}
td.b{font-family:"Omni"}
td.c{font-family:"Egyptian Text";font-feature-settings:"ss01" 0}
td .rtl{direction:rtl;unicode-bidi:bidi-override}
.ref{display:inline-block;width:0;height:0;vertical-align:baseline}
#paste{display:block;width:240px;height:40px;font-size:12px}
html.noring .hiero .e,html.noring .hiero .e::before,html.noring .hiero .e::after{border-color:transparent;outline-color:transparent}
html.noring .hiero .cap{visibility:hidden}
.inkgrid{display:grid;grid-template-columns:repeat(2,max-content);font-size:${INK_EM / 1.6}px}
.inkgrid div{padding:26px 40px;white-space:nowrap}
`;
}

function pageHtml(theme: Theme, strings: TestString[]): string {
  const sheets: string[] = [];
  for (let from = 0; from < strings.length; from += ROWS_PER_SHEET) {
    const rows = strings.slice(from, from + ROWS_PER_SHEET).map((s) => {
      const a = renderHieroReport(s.text, { label: s.what, rtl: s.rtl }).html;
      const plain = `<span class="t${s.rtl ? ' rtl' : ''}" lang="egy">${escapeText(s.text)}</span>`;
      return (
        `<tr id="row-${s.id}"><th><b>${escapeText(s.id)}</b><br>${escapeText(s.what)}</th>` +
        `<td class="a"><span class="ref"></span>${a}</td><td class="b">${plain}</td><td class="c">${plain}</td></tr>`
      );
    });
    sheets.push(
      `<table id="sheet-${sheets.length + 1}"><thead><tr><th>String</th><th>A. Build-time layout</th>` +
        `<th>B. ${escapeText(OMNI.replace(/\.ttf$/, ''))}</th><th>C. Egyptian Text</th></tr></thead><tbody>${rows.join('\n')}</tbody></table>`,
    );
  }
  return (
    `<!doctype html><html lang="en" class="${theme}"><head><meta charset="utf-8"><title>Hieroglyph test</title>` +
    '<link rel="stylesheet" href="/site/styles/hiero.css"><link rel="stylesheet" href="/page.css"></head><body>' +
    `${sheets.join('\n')}<textarea id="paste" aria-label="Paste target"></textarea></body></html>`
  );
}

/** A alone, at twice the size and without the rings: the page that the ink of each quadrat is read from. */
function inkPageHtml(theme: Theme, strings: TestString[]): string {
  const cells = strings.map((s) => {
    const a = renderHieroReport(s.text, { label: s.what, rtl: s.rtl }).html;
    return `<div id="ink-${s.id}"><span class="ref"></span>${a}</div>`;
  });
  return (
    `<!doctype html><html lang="en" class="${theme} noring"><head><meta charset="utf-8"><title>Hieroglyph ink</title>` +
    '<link rel="stylesheet" href="/site/styles/hiero.css"><link rel="stylesheet" href="/page.css"></head><body>' +
    `<div class="inkgrid">${cells.join('\n')}</div></body></html>`
  );
}

// ---------------------------------------------------------------- Wikipedia's own rendering, as a reference

async function wikipediaSheet(strings: TestString[]): Promise<string | null> {
  const folder = resolve(OUT, 'wikipedia');
  mkdirSync(resolve(folder, 'img'), { recursive: true });
  const withMdc = strings.filter((s) => s.source === 'wikipedia' && s.mdc);
  const cache = resolve(folder, 'parse.json');
  const wikitext = withMdc.map((s) => `<div id="w-${s.id}"><hiero>${s.mdc}</hiero></div>`).join('\n');
  let html: string;
  if (existsSync(cache) && JSON.parse(readFileSync(cache, 'utf8')).wikitext === wikitext) {
    html = JSON.parse(readFileSync(cache, 'utf8')).html;
  } else {
    const body = new URLSearchParams({
      action: 'parse', format: 'json', formatversion: '2', contentmodel: 'wikitext', prop: 'text',
      disablelimitreport: '1', text: wikitext,
    });
    const response = await fetch('https://en.wikipedia.org/w/api.php', {
      method: 'POST', body, headers: { 'User-Agent': USER_AGENT },
    });
    if (!response.ok) return null;
    html = ((await response.json()) as { parse: { text: string } }).parse.text;
    writeFileSync(cache, JSON.stringify({ wikitext, html }));
  }
  // The sign pictures: fetch each once, slowly, and point the page at the local copy.
  const sources = new Set(Array.from(html.matchAll(/src="([^"]+)"/g), (m) => m[1]));
  for (const source of sources) {
    const name = source.split('/').pop()!.replace(/[^A-Za-z0-9_.-]/g, '_');
    const file = resolve(folder, 'img', name);
    if (!existsSync(file)) {
      const address = source.startsWith('//') ? `https:${source}` : new URL(source, 'https://en.wikipedia.org').href;
      const response = await fetch(address, { headers: { 'User-Agent': USER_AGENT } });
      if (response.ok) writeFileSync(file, Buffer.from(await response.arrayBuffer()));
      await new Promise((done) => setTimeout(done, 400));
    }
    html = html.split(`src="${source}"`).join(`src="/wikipedia/img/${name}"`);
  }
  // WikiHiero's own stylesheet and its font, so the reference looks as it does at Wikipedia.
  const cssFile = resolve(folder, 'wikihiero.css');
  if (!existsSync(cssFile)) {
    const response = await fetch('https://en.wikipedia.org/w/load.php?modules=ext.wikihiero&only=styles&lang=en&skin=vector', {
      headers: { 'User-Agent': USER_AGENT },
    });
    if (!response.ok) return null;
    let css = await response.text();
    const font = /url\(([^)]+\.woff2[^)]*)\)/.exec(css);
    if (font) {
      const fontResponse = await fetch(new URL(font[1], 'https://en.wikipedia.org').href, { headers: { 'User-Agent': USER_AGENT } });
      if (fontResponse.ok) writeFileSync(resolve(folder, 'img', 'wikihiero-font.woff2'), Buffer.from(await fontResponse.arrayBuffer()));
      css = css.split(font[1]).join('/wikipedia/img/wikihiero-font.woff2');
    }
    writeFileSync(cssFile, css);
  }
  const rows = withMdc.map((s) => {
    const cell = new RegExp(`<div id="w-${s.id}">([\\s\\S]*?)</div>\\s*(?=<div id="w-|</div>\\s*$|$)`).exec(html);
    const a = renderHieroReport(s.text, { label: s.what, rtl: s.rtl }).html;
    return (
      `<tr><th><b>${escapeText(s.id)}</b><br><code>${escapeText(s.mdc!)}</code></th>` +
      `<td class="a">${a}</td><td>${cell ? cell[1] : ''}</td></tr>`
    );
  });
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Wikipedia reference</title>' +
    '<link rel="stylesheet" href="/site/styles/hiero.css"><link rel="stylesheet" href="/wikipedia/wikihiero.css"><style>' +
    'body{font:13px system-ui;background:#fff;color:#000;margin:12px}table.ref{border-collapse:collapse}' +
    'table.ref>tbody>tr>th,table.ref>tbody>tr>td,table.ref>thead>tr>th{border:1px solid #ccc;padding:5px 12px;text-align:left}' +
    'table.ref>tbody>tr>th{max-width:330px;overflow-wrap:anywhere;font-weight:400}td.a{font-size:20px}' +
    '</style></head><body><table class="ref"><thead><tr><th>String, as Wikipedia has it</th><th>A. This engine</th>' +
    `<th>Wikipedia's own rendering</th></tr></thead><tbody>${rows.join('\n')}</tbody></table></body></html>`
  );
}

// ---------------------------------------------------------------- the server

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.woff2': 'font/woff2',
  '.ttf': 'font/ttf', '.png': 'image/png', '.svg': 'image/svg+xml',
};
// The policy of the site for styles: no inline style. 'report-sample' changes nothing that is allowed; it makes
// the browser say which text it refused.
const CSP = "default-src 'none'; style-src 'self' 'report-sample'; font-src 'self'; img-src 'self'";

function serve(pages: Map<string, string>): Promise<{ origin: string; close: () => void; fontBytes: Map<string, number> }> {
  const fontBytes = new Map<string, number>();
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname);
    const generated = pages.get(path);
    if (generated !== undefined) {
      const headers: Record<string, string> = { 'Content-Type': TYPES[extname(path)] };
      if (path !== '/wikipedia.html') headers['Content-Security-Policy'] = CSP;
      response.writeHead(200, headers).end(generated);
      return;
    }
    const file = path.startsWith('/site/')
      ? resolve(ROOT, path.slice(1))
      : path.startsWith('/wikipedia/') ? resolve(OUT, path.slice(1)) : '';
    const inside = file.startsWith(resolve(ROOT, 'site') + '/') || file.startsWith(resolve(OUT, 'wikipedia') + '/');
    if (!inside || !existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    const body = readFileSync(file);
    if (path.startsWith('/site/fonts/hiero/')) fontBytes.set(path.split('/').pop()!, body.length);
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  });
  return new Promise((done) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as { port: number };
      done({ origin: `http://127.0.0.1:${address.port}`, close: () => server.close(), fontBytes });
    });
  });
}

// ---------------------------------------------------------------- measuring

type Box = { l: number; t: number; r: number; b: number };
type RowMeasure = {
  id: string;
  /** Boxes of the elements of A in ems, relative to the start of the line and its baseline. */
  boxes: { what: string; box: Box }[];
  /** Page boxes of each quadrat of A in CSS pixels, to find its ink in the screenshot. */
  quadrats: Box[];
  /** True for each quadrat that holds a sign to draw. */
  drawn: boolean[];
  origin: { x: number; y: number };
  selected: string;
  b: { w: number; h: number };
  c: { w: number; h: number };
};

// The code that runs in the page is kept as text: the project compiles without the browser's types.
const MEASURE = `(() => {
  const em = ${EM};
  const out = [];
  for (const row of document.querySelectorAll('tbody tr')) {
    const ref = row.querySelector('.ref').getBoundingClientRect();
    const root = row.querySelector('td.a .hiero');
    const boxes = [];
    const quadrats = [];
    const drawn = [];
    for (const el of root.querySelectorAll('.q, .s, .e, .cap, svg')) {
      const r = el.getBoundingClientRect();
      const kind = el.tagName === 'svg' ? 'svg' : el.className.toString().split(' ')[0];
      boxes.push({ what: kind, box: { l: (r.left - ref.left) / em, t: (r.top - ref.top) / em, r: (r.right - ref.left) / em, b: (r.bottom - ref.top) / em } });
      if (kind === 'q' || kind === 'svg') {
        quadrats.push({ l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY });
        drawn.push(kind === 'svg' ? el.querySelector('path') !== null : el.querySelector('.s') !== null);
      }
    }
    const selection = getSelection();
    selection.selectAllChildren(root);
    const selected = selection.toString();
    selection.removeAllRanges();
    const size = (selector) => {
      const r = row.querySelector(selector).getBoundingClientRect();
      return { w: r.width / em, h: r.height / em };
    };
    out.push({
      id: row.id.slice(4), boxes, quadrats, drawn, origin: { x: ref.left + scrollX, y: ref.top + scrollY }, selected,
      b: size('td.b .t'), c: size('td.c .t'),
    });
  }
  return out;
})()`;
const MEASURE_INK = `Array.from(document.querySelectorAll('.inkgrid > div'), (cell) => {
  const ref = cell.querySelector('.ref').getBoundingClientRect();
  const quadrats = [];
  for (const el of cell.querySelectorAll('.hiero .q, .hiero svg')) {
    const r = el.getBoundingClientRect();
    quadrats.push({ l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY });
  }
  return { id: cell.id.slice(4), quadrats, origin: { x: ref.left + scrollX, y: ref.top + scrollY } };
})`;
const SHEETS = `Array.from(document.querySelectorAll('table'), (table) => {
  const r = table.getBoundingClientRect();
  return { l: r.left + scrollX, t: r.top + scrollY, r: r.right + scrollX, b: r.bottom + scrollY };
})`;
const FONT_LOADED = `Array.from(document.fonts).some((face) => face.status === 'loaded' && face.family.replace(/"/g, '') === 'Museum Hieroglyphs')`;
// Each thing that the Content-Security-Policy refuses is kept, with the text that was refused.
const WATCH_POLICY = `(() => {
  window.__refused = [];
  document.addEventListener('securitypolicyviolation', (event) => {
    window.__refused.push({ directive: event.effectiveDirective, what: event.blockedURI, sample: event.sample });
  });
})()`;
type Refused = { directive: string; what: string; sample: string };
// In WebKit, Playwright adds this empty style element to the page each time it takes a screenshot
// (inPagePrepareForScreenshots, "syncAnimations"). The policy refuses it, which is right. It is not a part of
// the page, so it is counted and reported, and it is not a finding.
const isPlaywrightStyle = (r: Refused): boolean => /^style-src/.test(r.directive) && r.what === 'inline' && r.sample === 'body {}';

/** Copies each string of A with the keyboard and pastes it into the text box. Returns what arrived. */
async function copyEach(page: Page, ids: string[]): Promise<Map<string, string>> {
  const pasted = new Map<string, string>();
  for (const id of ids) {
    await page.evaluate(`getSelection().selectAllChildren(document.querySelector('#row-${id} td.a .hiero'))`);
    await page.keyboard.press('ControlOrMeta+C');
    await page.evaluate(`(() => { const box = document.querySelector('#paste'); box.value = ''; box.focus(); })()`);
    await page.keyboard.press('ControlOrMeta+V');
    pasted.set(id, (await page.evaluate(`document.querySelector('#paste').value`)) as string);
    await page.evaluate(`document.querySelector('#paste').blur()`);
  }
  return pasted;
}

type Raw = { data: Buffer; width: number; height: number; channels: number };

/** The box of the pixels that are not the background, inside a region of the screenshot. Device pixels. */
function inkBox(image: Raw, background: number[], text: number[], region: Box): Box | null {
  // A pixel is ink when it is nearer to the text colour than to the background.
  const limit = (Math.abs(text[0] - background[0]) + Math.abs(text[1] - background[1]) + Math.abs(text[2] - background[2])) / 2;
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  const x0 = Math.max(0, Math.floor(region.l)), x1 = Math.min(image.width, Math.ceil(region.r));
  const y0 = Math.max(0, Math.floor(region.t)), y1 = Math.min(image.height, Math.ceil(region.b));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const at = (y * image.width + x) * image.channels;
      const difference =
        Math.abs(image.data[at] - background[0]) + Math.abs(image.data[at + 1] - background[1]) +
        Math.abs(image.data[at + 2] - background[2]);
      if (difference > limit) {
        if (x < l) l = x;
        if (x + 1 > r) r = x + 1;
        if (y < t) t = y;
        if (y + 1 > b) b = y + 1;
      }
    }
  }
  return r < 0 ? null : { l, t, r, b };
}

const hexColour = (hexText: string): number[] => [1, 3, 5].map((at) => parseInt(hexText.slice(at, at + 2), 16));

type Placed = { id: string; quadrats: Box[]; origin: { x: number; y: number } };

/** The ink of each quadrat in a screenshot without rings, in ems from the start of the line and its baseline. */
async function inkOf(shot: Buffer, theme: Theme, rows: Placed[], em: number): Promise<Map<string, (Box | null)[]>> {
  const { data, info } = await sharp(shot).raw().toBuffer({ resolveWithObject: true });
  const image: Raw = { data, width: info.width, height: info.height, channels: info.channels };
  const background = hexColour(THEMES[theme].background);
  const text = hexColour(THEMES[theme].text);
  const ink = new Map<string, (Box | null)[]>();
  for (const row of rows) {
    ink.set(
      row.id,
      row.quadrats.map((q) => {
        const found = inkBox(image, background, text, { l: q.l * SCALE, t: q.t * SCALE, r: q.r * SCALE, b: q.b * SCALE });
        if (!found) return null;
        const k = SCALE * em;
        return {
          l: found.l / k - row.origin.x / em, t: found.t / k - row.origin.y / em,
          r: found.r / k - row.origin.x / em, b: found.b / k - row.origin.y / em,
        };
      }),
    );
  }
  return ink;
}

type Run = {
  engine: string;
  theme: Theme;
  version: string;
  rows: RowMeasure[];
  /** Ink of each quadrat of A in ems, relative to the start of the line and its baseline, at INK_EM. */
  ink: Map<string, (Box | null)[]>;
  /** The same, read from the page of the three renderings, where a device pixel is 0.01 em. */
  inkCoarse: Map<string, (Box | null)[]>;
  pasted: Map<string, string> | null;
  /** What the Content-Security-Policy refused, other than Playwright's own style element. */
  refused: string[];
  /** How many times the policy refused Playwright's own style element. */
  refusedPlaywright: number;
  fontLoaded: boolean;
  /** The subset files that this page received. */
  fontFiles: string[];
};

async function run(name: string, type: BrowserType, origin: string, theme: Theme, ids: string[]): Promise<Run> {
  const browser: Browser = await type.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: SCALE });
    if (name === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const page = await context.newPage();
    // Policy messages of the console: those of the page itself, and those that come while a screenshot is taken.
    const messages = { page: [] as string[], screenshot: [] as string[] };
    let phase: keyof typeof messages = 'page';
    page.on('console', (message) => {
      if (/content security policy|content-security-policy/i.test(message.text())) messages[phase].push(message.text());
    });
    const fontFiles: string[] = [];
    page.on('response', (response) => {
      const path = new URL(response.url()).pathname;
      if (response.status() === 200 && path.startsWith('/site/fonts/hiero/')) fontFiles.push(path.split('/').pop()!);
    });
    await page.goto(`${origin}/${theme}.html`);
    await page.evaluate(WATCH_POLICY);
    await page.evaluate('document.fonts.ready');
    const fontLoaded = await page.waitForFunction(FONT_LOADED, null, { timeout: 5000 }).then(() => true, () => false);
    const rows = (await page.evaluate(MEASURE)) as RowMeasure[];
    // Playwright hides the text caret with a style sheet of its own unless it is told not to.
    const plain = { fullPage: true, caret: 'initial', animations: 'allow' } as const;
    phase = 'screenshot';
    const shot = await page.screenshot(plain);
    writeFileSync(resolve(OUT, `${name}-${theme}.png`), shot);
    // The page again without the rings, so that the curve of a ring is not taken for a part of a sign.
    await page.evaluate(`document.documentElement.classList.add('noring')`);
    const bare = await page.screenshot(plain);
    phase = 'page';
    await page.evaluate(`document.documentElement.classList.remove('noring')`);
    const inkCoarse = await inkOf(bare, theme, rows, EM);
    const info = await sharp(shot).metadata();
    // Sheets of a few rows each, for a person to read.
    const sheets = (await page.evaluate(SHEETS)) as Box[];
    for (const [index, sheet] of sheets.entries()) {
      const left = Math.max(0, Math.floor(sheet.l * SCALE) - 8);
      const top = Math.max(0, Math.floor(sheet.t * SCALE) - 8);
      await sharp(shot)
        .extract({
          left, top,
          width: Math.min(info.width - left, Math.ceil((sheet.r - sheet.l) * SCALE) + 16),
          height: Math.min(info.height - top, Math.ceil((sheet.b - sheet.t) * SCALE) + 16),
        })
        .toFile(resolve(OUT, `${name}-${theme}-sheet-${index + 1}.png`));
    }
    const pasted = theme === 'dark' ? await copyEach(page, ids) : null;
    const events = (await page.evaluate('window.__refused')) as Refused[];
    // The ink: A alone at twice the size.
    await page.goto(`${origin}/ink-${theme}.html`);
    await page.evaluate(WATCH_POLICY);
    await page.evaluate('document.fonts.ready');
    await page.waitForFunction(FONT_LOADED, null, { timeout: 5000 }).catch(() => undefined);
    const placed = (await page.evaluate(MEASURE_INK)) as Placed[];
    phase = 'screenshot';
    const inkShot = await page.screenshot(plain);
    phase = 'page';
    writeFileSync(resolve(OUT, `${name}-${theme}-ink.png`), inkShot);
    const ink = await inkOf(inkShot, theme, placed, INK_EM);
    events.push(...((await page.evaluate('window.__refused')) as Refused[]));
    const refusedPlaywright = events.filter(isPlaywrightStyle).length;
    const refused = [
      ...messages.page,
      ...events.filter((r) => !isPlaywrightStyle(r)).map((r) => `${r.directive} refused ${r.what} ${JSON.stringify(r.sample)}`),
    ];
    // A console message during a screenshot must be one of the counted refusals of Playwright's own element.
    if (messages.screenshot.length > refusedPlaywright) refused.push(...messages.screenshot.slice(refusedPlaywright));
    return { engine: name, theme, version: browser.version(), rows, ink, inkCoarse, pasted, refused, refusedPlaywright, fontLoaded, fontFiles };
  } finally {
    await browser.close();
  }
}

// ---------------------------------------------------------------- comparing

const gap = (a: Box, b: Box): number =>
  Math.max(Math.abs(a.l - b.l), Math.abs(a.t - b.t), Math.abs(a.r - b.r), Math.abs(a.b - b.b));

async function main(): Promise<number> {
  mkdirSync(OUT, { recursive: true });
  const { strings, problems } = readTestSet();
  if (problems.length) {
    console.error(problems.join('\n'));
    return 1;
  }
  const pages = new Map<string, string>([['/page.css', pageCss()]]);
  for (const theme of Object.keys(THEMES) as Theme[]) {
    pages.set(`/${theme}.html`, pageHtml(theme, strings));
    pages.set(`/ink-${theme}.html`, inkPageHtml(theme, strings));
  }
  if (WITH_WIKIPEDIA) {
    const sheet = await wikipediaSheet(strings);
    if (sheet) pages.set('/wikipedia.html', sheet);
    else console.error('Wikipedia did not answer; the reference sheet is not made.');
  }
  const server = await serve(pages);
  const ids = strings.map((s) => s.id);
  const runs: Run[] = [];
  try {
    for (const [name, type] of ENGINES) {
      for (const theme of Object.keys(THEMES) as Theme[]) {
        runs.push(await run(name, type, server.origin, theme, ids));
        console.log(`${name} ${theme}: measured`);
      }
    }
    if (pages.has('/wikipedia.html')) {
      const browser = await chromium.launch();
      const page = await browser.newPage({ viewport: { width: 1250, height: 900 }, deviceScaleFactor: 1.5 });
      await page.goto(`${server.origin}/wikipedia.html`);
      await page.evaluate('document.fonts.ready');
      await page.screenshot({ fullPage: true, path: resolve(OUT, 'wikipedia-reference.png') });
      await browser.close();
    }
  } finally {
    server.close();
  }

  const failures: string[] = [];
  const lines: string[] = [];
  const expected = new Map(strings.map((s) => [s.id, s.text]));

  // 1. Copy and selection.
  for (const one of runs) {
    const badSelection = one.rows.filter((row) => row.selected !== expected.get(row.id)).map((row) => row.id);
    if (badSelection.length) failures.push(`${one.engine} ${one.theme}: the selection is not the text for ${badSelection.join(', ')}`);
    if (one.pasted) {
      const badPaste = ids.filter((id) => one.pasted!.get(id) !== expected.get(id));
      if (badPaste.length) failures.push(`${one.engine}: copy and paste does not give the text for ${badPaste.join(', ')}`);
      lines.push(`${one.engine} ${one.version}: selection ${ids.length - badSelection.length}/${ids.length}, copy and paste ${ids.length - badPaste.length}/${ids.length}`);
    }
    for (const what of one.refused) failures.push(`${one.engine} ${one.theme}: the Content-Security-Policy refused a part of the page: ${what}`);
    if (one.refusedPlaywright) {
      lines.push(`${one.engine} ${one.theme}: the policy refused Playwright's own empty style element ${one.refusedPlaywright} times (it adds one for each screenshot); nothing of the page was refused`);
    }
    if (!one.fontLoaded) failures.push(`${one.engine} ${one.theme}: the browser does not report the hieroglyph font as loaded`);
    if (!one.fontFiles.some((file) => file.startsWith('hiero-common.'))) failures.push(`${one.engine} ${one.theme}: the page did not receive the subset of the common signs`);
    for (const row of one.rows) {
      const ink = one.ink.get(row.id)!;
      for (const [k, has] of row.drawn.entries()) {
        if (has && !ink[k]) failures.push(`${one.engine} ${one.theme} ${row.id}: quadrat #${k} holds a sign and shows no ink`);
      }
    }
  }

  // 2. The boxes of A across browsers, for each theme.
  const summary: Record<string, unknown> = {};
  for (const theme of Object.keys(THEMES) as Theme[]) {
    const of = runs.filter((one) => one.theme === theme);
    let worstBox = { gap: 0, where: '' };
    let worstInk = { gap: 0, where: '' };
    let worstCoarse = { gap: 0, where: '' };
    let compared = 0;
    let inkCompared = 0;
    for (let i = 0; i < of.length; i++) {
      for (let j = i + 1; j < of.length; j++) {
        for (const [index, row] of of[i].rows.entries()) {
          const other = of[j].rows[index];
          if (row.boxes.length !== other.boxes.length) {
            failures.push(`${theme} ${row.id}: ${of[i].engine} and ${of[j].engine} have different elements`);
            continue;
          }
          for (const [k, item] of row.boxes.entries()) {
            const g = gap(item.box, other.boxes[k].box);
            compared++;
            if (g > worstBox.gap) worstBox = { gap: g, where: `${row.id} ${item.what} #${k}, ${of[i].engine} and ${of[j].engine}` };
            if (g > TOLERANCE + 1e-6) failures.push(`${theme} ${row.id}: the box of ${item.what} #${k} differs by ${g.toFixed(3)} em between ${of[i].engine} and ${of[j].engine}`);
          }
          const inkA = of[i].ink.get(row.id)!;
          const inkB = of[j].ink.get(row.id)!;
          for (const [k, a] of inkA.entries()) {
            const b = inkB[k];
            if (!a || !b) {
              if (a !== b) failures.push(`${theme} ${row.id}: quadrat #${k} has ink in only one of ${of[i].engine} and ${of[j].engine}`);
              continue;
            }
            const g = gap(a, b);
            inkCompared++;
            if (g > worstInk.gap) worstInk = { gap: g, where: `${row.id} quadrat #${k}, ${of[i].engine} and ${of[j].engine}` };
            if (g > TOLERANCE + 1e-6) failures.push(`${theme} ${row.id}: the ink of quadrat #${k} differs by ${g.toFixed(3)} em between ${of[i].engine} and ${of[j].engine}`);
          }
          const coarseA = of[i].inkCoarse.get(row.id)!;
          const coarseB = of[j].inkCoarse.get(row.id)!;
          for (const [k, a] of coarseA.entries()) {
            const b = coarseB[k];
            if (!a || !b) continue;
            const g = gap(a, b);
            if (g > worstCoarse.gap) worstCoarse = { gap: g, where: `${row.id} quadrat #${k}, ${of[i].engine} and ${of[j].engine}` };
          }
        }
      }
    }
    lines.push(`${theme}: ${compared} element boxes compared, largest difference ${worstBox.gap.toFixed(4)} em (${worstBox.where || 'none'})`);
    lines.push(`${theme}: ${inkCompared} ink boxes compared at ${INK_EM * SCALE} device pixels for an em, largest difference ${worstInk.gap.toFixed(4)} em (${worstInk.where || 'none'})`);
    lines.push(`${theme}: for information, the same ink at ${EM * SCALE} device pixels for an em, largest difference ${worstCoarse.gap.toFixed(4)} em (${worstCoarse.where || 'none'})`);
    summary[theme] = { boxes: compared, worstBox, inkBoxes: inkCompared, worstInk, worstInkAtHalfSize: worstCoarse };
  }

  // 3. B and C: how wide and how high each browser drew the plain string, in ems.
  const dark = runs.filter((one) => one.theme === 'dark');
  const plain: Record<string, Record<string, { b: { w: number; h: number }; c: { w: number; h: number } }>> = {};
  let bDiffer = 0;
  let cDiffer = 0;
  for (const [index, id] of ids.entries()) {
    plain[id] = {};
    for (const one of dark) plain[id][one.engine] = { b: one.rows[index].b, c: one.rows[index].c };
    const widths = (key: 'b' | 'c'): number[] => dark.map((one) => one.rows[index][key].w);
    if (Math.max(...widths('b')) - Math.min(...widths('b')) > TOLERANCE) bDiffer++;
    if (Math.max(...widths('c')) - Math.min(...widths('c')) > TOLERANCE) cDiffer++;
  }
  lines.push(`B (${OMNI}): the browsers disagree on the width of ${bDiffer} of ${ids.length} strings`);
  lines.push(`C (Egyptian Text): the browsers disagree on the width of ${cDiffer} of ${ids.length} strings`);
  lines.push(`font files that the test page loaded: ${server.fontBytes.size}, ${[...server.fontBytes.values()].reduce((a, b) => a + b, 0)} bytes`);

  const report = {
    em: EM, tolerance: TOLERANCE, strings: ids.length, fontOfB: OMNI,
    browsers: Object.fromEntries(dark.map((one) => [one.engine, one.version])),
    summary, plain, fontFiles: Object.fromEntries(server.fontBytes),
    // The ink of each quadrat of A as each browser drew it, in ems from the start of the line and its baseline.
    ink: Object.fromEntries(runs.map((one) => [`${one.engine} ${one.theme}`, Object.fromEntries(one.ink)])),
    inkAtHalfSize: Object.fromEntries(runs.map((one) => [`${one.engine} ${one.theme}`, Object.fromEntries(one.inkCoarse)])),
    copy: Object.fromEntries(dark.map((one) => [one.engine, Object.fromEntries(one.pasted ?? [])])),
    failures,
  };
  writeFileSync(resolve(OUT, 'report.json'), JSON.stringify(report, null, 1));
  console.log(lines.join('\n'));
  if (ENGINES.length < ALL_ENGINES.length) {
    console.log(`This run had only ${ENGINES.map(([name]) => name).join(' and ')}. It is not the test of the three browsers.`);
  }
  console.log(failures.length ? `FAILED: ${failures.length} findings\n${failures.slice(0, 40).join('\n')}` : 'All checks passed.');
  console.log(`Screenshots and report.json are in ${OUT}`);
  if (failures.length) return 1;
  return ENGINES.length < ALL_ENGINES.length ? 2 : 0;
}

process.exit(await main());
