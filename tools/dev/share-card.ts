// Draws the preview card of the pages that have no picture of their own: Egypt at night, the name of the museum and its
// address (D356). It needs a running preview of a build, because the map and the typefaces come from there.
//
//   node tools/dev/share-card.ts [http://localhost:8792]     writes site/static/share.jpg, and the small icons
//
// The card is in git: nothing in the build can draw it without a browser. Run it again when the map of the home page
// changes its look, not for every new place.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { ROOT } from '../ingest/lib/paths.ts';

const base = process.argv[2] ?? 'http://localhost:8792';
const NIGHT = '#0c0a07';
const HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="${base}/assets/site.css"><style>
html,body{margin:0;padding:0;border:0;background:${NIGHT}}
body::before,body::after{display:none}
#c{position:fixed;inset:0;width:1200px;height:630px;overflow:hidden;background:${NIGHT};color:#efe6cf;z-index:9}
#c img{position:absolute;right:-60px;top:-22px;height:674px;width:auto;max-width:none;max-height:none;mix-blend-mode:lighten;-webkit-mask-image:linear-gradient(90deg,transparent,#000 22%)}
#t{position:absolute;left:72px;top:150px;width:520px}
#c #e{left:74px;right:auto;top:48px;width:84px;height:84px;mix-blend-mode:normal;-webkit-mask-image:none}
#t h1{font:400 156px/1 "Gentium Book Plus";color:#d4af37;margin:0;letter-spacing:-2px;max-width:none}
#t p{font:400 42px/1.28 "Gentium Book Plus";margin:20px 0 0;max-width:none}
#t b{display:block;font:600 28px/1 "Noto Sans";color:#e7c65f;margin-top:56px}
#o{position:absolute;left:74px;bottom:26px;font:400 13px/1 "Noto Sans";color:#9c9070}
</style></head><body><div id="c"><img src="${base}/egypt-night.svg" alt=""><img id="e" src="${base}/emblem.svg" alt=""><div id="t"><h1>Egypt</h1><p>The whole story, from the first people in the valley to today</p><b>egypt.islam.museum</b></div><div id="o">River: © OpenStreetMap contributors</div></div></body></html>`;

/** An .ico file that holds one PNG of 48 × 48 pixels: a header of 6 bytes, one entry of 16, the picture. */
function ico(png: Buffer): Buffer {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); // an icon
  head.writeUInt16LE(1, 4); // one picture
  head.writeUInt8(48, 6); head.writeUInt8(48, 7);
  head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); // one plane, 32 bits for a pixel
  head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}

const browser = await chromium.launch();
try {
  // The Content-Security-Policy of the museum allows no styles inside a page, and this page is made of them.
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, bypassCSP: true });
  await page.goto(`${base}/about/`);
  await page.setContent(HTML, { waitUntil: 'networkidle' });
  // `load` answers with the faces that it found, so an empty answer means a typeface that is not the museum's.
  const fonts = await page.evaluate(`(async () => {
    const out = [];
    for (const f of ['400 44px "Gentium Book Plus"', '600 28px "Noto Sans"', '400 13px "Noto Sans"']) if (!(await document.fonts.load(f)).length) out.push(f);
    await document.fonts.ready;
    return out;
  })()`) as string[];
  if (fonts.length) throw new Error(`The typefaces ${fonts.join(' and ')} did not load from ${base}.`);
  const jpg = await sharp(await page.screenshot({ type: 'png' })).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  writeFileSync(join(ROOT, 'site', 'static', 'share.jpg'), jpg);
  console.log(`site/static/share.jpg: ${jpg.length} bytes`);
  // The sign of the museum for programs that read no SVG: the home screen of a phone, and /favicon.ico.
  const sign = join(ROOT, 'site', 'static', 'favicon.svg');
  const png = (size: number) => sharp(sign, { density: 600 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
  writeFileSync(join(ROOT, 'site', 'static', 'apple-touch-icon.png'), await png(180));
  writeFileSync(join(ROOT, 'site', 'static', 'icon-512.png'), await png(512));
  writeFileSync(join(ROOT, 'site', 'static', 'favicon.ico'), ico(await png(48)));
} finally {
  await browser.close();
}
