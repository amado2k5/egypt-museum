// Makes the preview cards: the picture that a chat, a feed or a search result shows when somebody sends a link to a
// page of the museum. LinkedIn, Slack, iMessage, Mastodon, X and others did not show AVIF, so a card is a JPEG (D356).
//
// A card is 1200 × 630 pixels, the shape that these places ask for. The whole picture stands in it, never cut and
// never enlarged, on the night ground of the museum. It is made from the largest derivative up to 1,000 pixels wide.
// A picture of human remains or of a prophet gets no card (`shareKey` in lib/published.ts).
//
//   node tools/media/share.ts <folder of packs> [<folder of packs> …]
//
// It reads the derivatives from the packs (13-media.md, section 9) and not from their folder: on a slow disk a pack is
// one long read, and 31,000 small files are not. A folder may hold old packs: only a pack of `packs.json` with the
// same size is read.
//
// Output: `$EGYPT_WORK/media/share/<base>.jpg` (never in git). A file that exists is not made again, so the run can be
// stopped and started. Then: node tools/media/pack.ts --family share
import { existsSync, mkdirSync, openSync, readSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { allRecords } from '../ingest/lib/jsonl.ts';
import { WORK } from '../ingest/lib/paths.ts';
// @ts-expect-error The tools of the deploy are plain JavaScript and have no types.
import { readTarIndex } from '../deploy/lib/tar.mjs';
import { readIndex } from './lib/pack-index.ts';
import { shareKey } from './lib/published.ts';
import { fileKey } from './lib/widths.ts';

const CARD = { width: 1200, height: 630 } as const;
/** `--bg` of the dark theme (site/styles/tokens.css). */
const NIGHT = '#0c0a07';
const JPEG = { quality: 80, mozjpeg: true } as const;
const WIDEST = 1000;
/** Pictures in work at a time. Never above 4: other jobs run on this Mac. */
const WORKERS = 4;

const folders = process.argv.slice(2);
if (!folders.length || folders.some((f) => f.startsWith('-') || !existsSync(f))) {
  console.error('Use: node tools/media/share.ts <folder of packs> [<folder of packs> …]');
  process.exit(2);
}
sharp.concurrency(1);
sharp.cache(false);

/** The derivative that each card is made from → the file of the card. */
const wanted = new Map<string, string>();
let there = 0;
for (const rec of allRecords(['media'])) {
  const key = shareKey(rec);
  if (!key) continue;
  const to = join(WORK, 'media', key);
  if (existsSync(to) && statSync(to).size > 0) { there++; continue; }
  const widths = rec.file!.w;
  wanted.set(fileKey(rec.file!.base, widths.filter((x) => x <= WIDEST).at(-1) ?? widths[0]!, rec.file!.fmt), to);
}
type Job = { fd: number; offset: number; size: number; to: string };
const jobs: Job[] = [];
for (const pack of readIndex().packs) {
  const file = folders.map((f) => join(f, pack.name)).find((f) => existsSync(f) && statSync(f).size === pack.bytes);
  if (!file) continue;
  const fd = openSync(file, 'r');
  for (const [name, m] of (await readTarIndex(file)) as Map<string, { offset: number; size: number }>) {
    const to = wanted.get(name);
    if (to) { jobs.push({ fd, ...m, to }); wanted.delete(name); }
  }
}
console.log(`cards to make ${jobs.length}, there already ${there}, in no pack ${wanted.size}`);
if (wanted.size) { console.error(`No pack in these folders holds ${[...wanted.keys()].slice(0, 3).join(', ')}.`); process.exitCode = 1; }
let made = 0;
let bytes = 0;
let largest = 0;

async function card(data: Buffer, to: string): Promise<void> {
  const input = await sharp(data).resize({ ...CARD, fit: 'inside', withoutEnlargement: true }).png({ compressionLevel: 0 }).toBuffer();
  mkdirSync(dirname(to), { recursive: true });
  const { size } = await sharp({ create: { ...CARD, channels: 3, background: NIGHT } })
    .composite([{ input, gravity: 'centre' }]).jpeg(JPEG).toFile(`${to}.part`);
  renameSync(`${to}.part`, to);
  made++; bytes += size; largest = Math.max(largest, size);
  if (made % 5000 === 0) console.log(`${made} made`);
}

/** A pack is read in long pieces, because a disk that turns loses most of its time between two places. */
const PIECE = 128 * 1024 * 1024;
for (let at = 0; at < jobs.length;) {
  const { fd, offset } = jobs[at]!;
  let end = at;
  while (end < jobs.length && jobs[end]!.fd === fd && jobs[end]!.offset + jobs[end]!.size - offset <= PIECE) end++;
  if (end === at) end++; // one picture that is larger than a piece
  const last = jobs[end - 1]!;
  const piece = Buffer.alloc(last.offset + last.size - offset);
  if (readSync(fd, piece, 0, piece.length, offset) !== piece.length) throw new Error('a pack ends too early');
  const here = jobs.slice(at, end).reverse();
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    for (let job = here.pop(); job; job = here.pop()) await card(piece.subarray(job.offset - offset, job.offset - offset + job.size), job.to);
  }));
  at = end;
}
console.log(`cards made ${made}, ${(bytes / 1e6).toFixed(1)} MB, the largest ${largest} bytes`);
