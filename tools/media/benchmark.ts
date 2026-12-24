// Benchmark of AVIF against WebP on harvested Met pictures, at the three widths of a derivative.
// It measures the bytes, the time to encode and the structural similarity (SSIM) to the resized original.
// The result decides the format and the settings of tools/media/derive.ts; see docs/engineering/08-media.md.
//
//   node tools/media/benchmark.ts [count]        (count: pictures to test, 40 by default)
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { RAW, WORK } from '../ingest/lib/paths.ts';
import { luma, ssim } from './lib/ssim.ts';
import { widthsFor } from './lib/widths.ts';

type Setting = { name: string; fmt: 'avif' | 'webp'; opts: Record<string, unknown> };
const SETTINGS: Setting[] = [
  { name: 'avif q50 e4 4:4:4', fmt: 'avif', opts: { quality: 50, effort: 4, chromaSubsampling: '4:4:4' } },
  { name: 'avif q60 e4 4:4:4', fmt: 'avif', opts: { quality: 60, effort: 4, chromaSubsampling: '4:4:4' } },
  { name: 'avif q60 e4 4:2:0', fmt: 'avif', opts: { quality: 60, effort: 4, chromaSubsampling: '4:2:0' } },
  { name: 'avif q60 e2 4:4:4', fmt: 'avif', opts: { quality: 60, effort: 2, chromaSubsampling: '4:4:4' } },
  { name: 'avif q60 e3 4:2:0', fmt: 'avif', opts: { quality: 60, effort: 3, chromaSubsampling: '4:2:0' } },
  { name: 'avif q60 e2 4:2:0', fmt: 'avif', opts: { quality: 60, effort: 2, chromaSubsampling: '4:2:0' } },
  { name: 'avif q70 e4 4:4:4', fmt: 'avif', opts: { quality: 70, effort: 4, chromaSubsampling: '4:4:4' } },
  { name: 'webp q75 e4', fmt: 'webp', opts: { quality: 75, effort: 4 } },
  { name: 'webp q82 e4', fmt: 'webp', opts: { quality: 82, effort: 4 } },
  { name: 'webp q90 e4', fmt: 'webp', opts: { quality: 90, effort: 4 } },
];
const WORKERS = 4;
// One thread for each encode, so that four encodes at a time use four cores.
sharp.concurrency(1);
sharp.cache(false);

const count = Number(process.argv[2] ?? 40);
const dir = join(RAW, 'met-open-access', 'images');
const all = readdirSync(dir).filter((f) => /^\d+\.jpg$/.test(f)).sort((a, b) => parseInt(a) - parseInt(b));
// Every n-th picture of the sorted list: the same sample at every run, spread over the whole collection.
const step = Math.floor(all.length / count);
const sample = Array.from({ length: count }, (_, i) => all[i * step + Math.floor(step / 2)]);

type Row = { file: string; ow: number; oh: number; width: number; setting: string; bytes: number; ms: number; ssim: number };
const rows: Row[] = [];
const loadStart = loadavg()[0];

async function one(file: string): Promise<void> {
  const input = readFileSync(join(dir, file));
  const meta = await sharp(input).metadata();
  const ow = meta.autoOrient?.width ?? meta.width;
  const oh = meta.autoOrient?.height ?? meta.height;
  for (const width of widthsFor(ow)) {
    // The reference: the original resized to this width, in sRGB, as raw pixels.
    const ref = await sharp(input).rotate().resize({ width, withoutEnlargement: true }).toColourspace('srgb')
      .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const refLuma = luma(ref.data, ref.info.channels);
    for (const s of SETTINGS) {
      const t0 = performance.now();
      const base = sharp(input).rotate().resize({ width, withoutEnlargement: true });
      const out = s.fmt === 'avif' ? await base.avif(s.opts).toBuffer() : await base.webp(s.opts).toBuffer();
      const ms = performance.now() - t0;
      const dec = await sharp(out).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
      if (dec.info.width !== ref.info.width || dec.info.height !== ref.info.height) throw new Error(`${file}: size differs`);
      const q = ssim(refLuma, luma(dec.data, dec.info.channels), ref.info.width, ref.info.height);
      rows.push({ file, ow, oh, width, setting: s.name, bytes: out.length, ms, ssim: q });
    }
  }
}

const queue = [...sample];
const failed: string[] = [];
await Promise.all(Array.from({ length: WORKERS }, async () => {
  for (let f = queue.shift(); f; f = queue.shift()) {
    try { await one(f); } catch (e) { failed.push(`${f}: ${(e as Error).message}`); }
    process.stderr.write('.');
  }
}));
process.stderr.write('\n');

const widths = [...new Set(rows.map((r) => r.width))].sort((a, b) => a - b);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const summary: Record<string, unknown>[] = [];
for (const s of SETTINGS) {
  for (const w of [400, 960, 1920]) {
    const rs = rows.filter((r) => r.setting === s.name && r.width === w);
    if (!rs.length) continue;
    summary.push({
      setting: s.name, width: w, pictures: rs.length,
      meanBytes: Math.round(mean(rs.map((r) => r.bytes))),
      meanMs: Math.round(mean(rs.map((r) => r.ms))),
      meanSsim: Number(mean(rs.map((r) => r.ssim)).toFixed(4)),
      minSsim: Number(Math.min(...rs.map((r) => r.ssim)).toFixed(4)),
    });
  }
}
const perSetting = SETTINGS.map((s) => {
  const rs = rows.filter((r) => r.setting === s.name);
  const files = new Set(rs.map((r) => r.file)).size;
  return {
    setting: s.name,
    bytesPerPicture: Math.round(rs.reduce((n, r) => n + r.bytes, 0) / files),
    secondsPerPicture: Number((rs.reduce((n, r) => n + r.ms, 0) / files / 1000).toFixed(2)),
    meanSsim: Number(mean(rs.map((r) => r.ssim)).toFixed(4)),
  };
});
const outDir = join(WORK, 'media-work');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'benchmark.json'), JSON.stringify({
  pictures: sample, workers: WORKERS, loadAverage: [loadStart, loadavg()[0]], otherWidths: widths.filter((w) => ![400, 960, 1920].includes(w)),
  failed, summary, perSetting, rows,
}, null, 1));
console.log(`pictures ${sample.length}, failed ${failed.length}, load average ${loadStart.toFixed(1)} → ${loadavg()[0].toFixed(1)}`);
console.log('| Setting | Width | Pictures | Mean bytes | Mean encode ms | Mean SSIM | Lowest SSIM |');
console.log('|---|---|---|---|---|---|---|');
for (const r of summary) console.log(`| ${r.setting} | ${r.width} | ${r.pictures} | ${r.meanBytes} | ${r.meanMs} | ${r.meanSsim} | ${r.minSsim} |`);
console.log('\n| Setting | Bytes for one picture, all widths | Seconds for one picture, all widths | Mean SSIM |');
console.log('|---|---|---|---|');
for (const r of perSetting) console.log(`| ${r.setting} | ${r.bytesPerPicture} | ${r.secondsPerPicture} | ${r.meanSsim} |`);
if (failed.length) console.log('failed:\n' + failed.join('\n'));
