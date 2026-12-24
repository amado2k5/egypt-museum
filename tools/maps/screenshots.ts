// Take screenshots of the basemap test page in two or three browser engines, and measure the time to draw.
//
//   python3 tools/maps/serve.py --tiles /Volumes/egypt-build/out/tiles &
//   PLAYWRIGHT_BROWSERS_PATH=/Volumes/egypt-build/pw-browsers \
//     node tools/maps/screenshots.ts --out /Volumes/egypt-build/out/maps-work/screens
//
// Options: --base (address of the server), --browsers (comma-separated: chromium, webkit, firefox),
// --styles, --suffix (for example "-trial": the archive name becomes <style>-trial.pmtiles),
// --scale (device pixel ratio, 1 or 2), --views (comma-separated names), --demo (0: no sample markers).
// The script writes <style>-<view>-z<map zoom>-<browser>.png and report.json to the output folder.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, firefox, webkit } from 'playwright';

interface Shot {
  z: number;
  lat: number;
  lon: number;
}

/** Three map zooms for each of the three reaches of the brief, and the whole country. */
export const VIEWS: Record<string, Shot[]> = {
  'cairo-delta': [
    { z: 7, lat: 30.3, lon: 31.2 },
    { z: 9, lat: 30.75, lon: 31.1 },
    { z: 11, lat: 30.06, lon: 31.23 },
  ],
  luxor: [
    { z: 8, lat: 25.7, lon: 32.64 },
    { z: 10, lat: 25.7, lon: 32.64 },
    { z: 12, lat: 25.71, lon: 32.63 },
  ],
  aswan: [
    { z: 8, lat: 23.6, lon: 32.6 },
    { z: 10, lat: 24.0, lon: 32.88 },
    { z: 12, lat: 24.06, lon: 32.88 },
  ],
  egypt: [{ z: 6, lat: 26.8, lon: 30.8 }],
};

const ENGINES = { chromium, firefox, webkit };

const { values } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://127.0.0.1:8787' },
    out: { type: 'string' },
    browsers: { type: 'string', default: 'chromium,webkit' },
    styles: { type: 'string', default: 'black-land,papyrus' },
    suffix: { type: 'string', default: '' },
    scale: { type: 'string', default: '2' },
    views: { type: 'string', default: Object.keys(VIEWS).join(',') },
    demo: { type: 'string', default: '1' },
  },
});
if (!values.out) throw new Error('give the output folder with --out');
const out = values.out;
mkdirSync(out, { recursive: true });

const report: Record<string, unknown>[] = [];
for (const name of values.browsers.split(',')) {
  const engine = ENGINES[name as keyof typeof ENGINES];
  if (!engine) throw new Error(`unknown browser: ${name}`);
  const browser = await engine.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: Number(values.scale),
  });
  for (const style of values.styles.split(',')) {
    for (const view of values.views.split(',')) {
      for (const shot of VIEWS[view] ?? []) {
        const page = await context.newPage();
        const problems: string[] = [];
        page.on('console', (message) => {
          if (message.type() === 'error') problems.push(message.text());
        });
        page.on('pageerror', (error) => problems.push(String(error)));
        page.on('requestfailed', (request) => problems.push(`request failed: ${request.url()}`));
        const query = new URLSearchParams({
          style,
          lat: String(shot.lat),
          lon: String(shot.lon),
          z: String(shot.z),
          demo: values.demo,
        });
        if (values.suffix) query.set('file', `${style}${values.suffix}.pmtiles`);
        const start = Date.now();
        await page.goto(`${values.base}/tools/maps/preview.html?${query}`);
        try {
          await page.waitForFunction('window.mapIdle === true', undefined, { timeout: 60_000 });
        } catch {
          problems.push('the map did not finish drawing in 60 s');
        }
        const drawMs = Date.now() - start;
        const state = (await page.evaluate(
          '({ tiles: document.querySelectorAll(".leaflet-tile").length, errors: window.tileErrors })',
        )) as { tiles: number; errors: number };
        const file = `${style}-${view}-z${String(shot.z).padStart(2, '0')}-${name}.png`;
        await page.screenshot({ path: join(out, file) });
        await page.close();
        report.push({ browser: name, style, view, zoom: shot.z, file, drawMs, ...state, problems });
        console.log(`${file}: ${drawMs} ms, ${state.tiles} tiles, ${state.errors} tile errors, ${problems.length} problems`);
      }
    }
  }
  await browser.close();
}
writeFileSync(join(out, `report${values.suffix}-${values.browsers.replaceAll(',', '-')}.json`), JSON.stringify(report, null, 1) + '\n');
if (report.some((r) => (r['errors'] as number) > 0 || (r['problems'] as string[]).length > 0)) {
  console.error('some views had errors: see the report');
  process.exitCode = 1;
}
