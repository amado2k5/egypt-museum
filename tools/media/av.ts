// Makes the files of the exhibit "Film, sound and shapes".
//   node tools/media/av.ts                   everything that is not there yet
//   node tools/media/av.ts stills            the still pictures of the vessels
//   node tools/media/av.ts <slug> [<slug>]   these films and sounds again
//
// Stills   $EGYPT_WORK/media-work/petrie/uc….png (tools/media/models.py) → $EGYPT_WORK/media/petrie/uc…-<width>.avif
// Films    the harvested file ($EGYPT_RAW, read only) → media/film/<slug>.mp4 (H.264 and AAC, at most 960 wide) and
//          one frame as the still, media/film/<slug>-<width>.avif
// Sounds   → media/sound/<slug>.m4a (AAC)
// The list of films and sounds, with the part that is shown, is schema/film-sound-shapes.json. A part is one piece
// with nothing taken out of its middle. The numbers of each file go to $EGYPT_WORK/media-work/<kind>/<slug>.json;
// tools/ingest/film-sound.ts reads them.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { RAW, ROOT, WORK } from '../ingest/lib/paths.ts';
import { ENCODE, FORMAT } from './lib/format.ts';
import { fileKey, widthsFor } from './lib/widths.ts';

const OUT = join(WORK, 'media');
const NOTES = join(WORK, 'media-work');

export type Piece = {
  slug: string; kind: 'film' | 'sound'; label: string;
  /** The harvested file, below $EGYPT_RAW. */
  from: string;
  /** The part that is shown, in seconds of the harvested file. Absent: the whole file. */
  cut?: [number, number];
  /** The second of the part whose frame is the still. */
  poster?: number;
  /** True when the film has no sound, or only an empty sound track. */
  silent?: boolean;
  /** Extra video filters: the size of a picture with black bars ("crop=…"), or "yadif" for an interlaced copy. */
  filter?: string;
  [more: string]: unknown;
};

function run(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ').slice(0, 300)}\n${r.stderr.slice(-1500)}`);
  return r.stdout;
}

/** The arguments of ffmpeg for one piece. Pure, so that a test can read them. */
export function encodeArgs(p: Piece, input: string, output: string): string[] {
  const part = p.cut ? ['-ss', String(p.cut[0]), '-t', String(Math.round((p.cut[1] - p.cut[0]) * 1000) / 1000)] : [];
  const sound = ['-c:a', 'aac', '-b:a', p.kind === 'film' ? '96k' : '128k'];
  const about = ['-map_metadata', '-1', '-map_chapters', '-1', '-metadata', `title=${p.label}`];
  if (p.kind === 'sound') return ['-v', 'error', '-y', ...part, '-i', input, '-vn', ...sound, '-ar', '44100', ...about, '-movflags', '+faststart', output];
  // At most 960 wide, never enlarged, with even sides and square pixels.
  const size = "scale='trunc(min(960,iw*sar)/2)*2':'trunc(min(960,iw*sar)*ih/(iw*sar)/2)*2',setsar=1";
  return ['-v', 'error', '-y', ...part, '-i', input, '-map', '0:v:0', ...(p.silent ? ['-an'] : ['-map', '0:a:0?']),
    '-vf', [p.filter, size, 'format=yuv420p'].filter(Boolean).join(','),
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '23', '-maxrate', '1500k', '-bufsize', '3000k', '-g', '120',
    ...(p.silent ? [] : sound), ...about, '-movflags', '+faststart', output];
}

async function stills(png: string | Buffer, base: string): Promise<{ w: number[]; ow: number; oh: number }> {
  const { width: ow = 0, height: oh = 0 } = await sharp(png).metadata();
  const w = widthsFor(ow);
  for (const width of w) await sharp(png).resize({ width }).avif(ENCODE).toFile(join(OUT, fileKey(base, width, FORMAT)));
  return { w, ow, oh };
}

function probe(file: string): { dur: number; w?: number; h?: number } {
  const d = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', file])) as
    { streams: { codec_type: string; width?: number; height?: number }[]; format: { duration: string } };
  const v = d.streams.find((s) => s.codec_type === 'video');
  return { dur: Math.round(Number(d.format.duration) * 10) / 10, ...(v ? { w: v.width, h: v.height } : {}) };
}

async function make(p: Piece): Promise<void> {
  const input = join(RAW, p.from);
  if (!existsSync(input)) throw new Error(`${p.slug}: no file ${input}`);
  const key = `${p.kind}/${p.slug}.${p.kind === 'film' ? 'mp4' : 'm4a'}`;
  const file = join(OUT, key), part = join(OUT, `${p.kind}/.${p.slug}.part.${p.kind === 'film' ? 'mp4' : 'm4a'}`);
  run('ffmpeg', encodeArgs(p, input, part));
  renameSync(part, file);
  const note: Record<string, unknown> = { key, n: statSync(file).size, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'), ...probe(file) };
  if (p.kind === 'film') {
    const png = join(NOTES, 'film', `${p.slug}.png`);
    run('ffmpeg', ['-v', 'error', '-y', '-ss', String(p.poster ?? 1), '-i', file, '-frames:v', '1', png]);
    note.still = await stills(png, `film/${p.slug}`);
  }
  writeFileSync(join(NOTES, p.kind, `${p.slug}.json`), JSON.stringify(note, null, 1) + '\n');
  console.log(`${key}  ${note.n} bytes  ${note.dur} s${note.w ? `  ${note.w}×${note.h}` : ''}`);
}

async function main(): Promise<void> {
  for (const k of ['petrie', 'film', 'sound']) { mkdirSync(join(OUT, k), { recursive: true }); mkdirSync(join(NOTES, k), { recursive: true }); }
  const asked = process.argv.slice(2);
  if (!asked.length || asked.includes('stills')) {
    let n = 0;
    for (const f of readdirSync(join(NOTES, 'petrie')).filter((x) => /^uc\w+\.png$/.test(x)).sort()) {
      const base = `petrie/${f.slice(0, -4)}`;
      if (!asked.length && existsSync(join(OUT, fileKey(base, 1920, FORMAT)))) continue;
      await stills(join(NOTES, 'petrie', f), base);
      n++;
    }
    console.log(`stills of vessels: ${n} made`);
  }
  const pieces = (JSON.parse(readFileSync(join(ROOT, 'schema', 'film-sound-shapes.json'), 'utf8')) as { pieces: Piece[] }).pieces;
  const slugs = asked.filter((a) => a !== 'stills');
  const unknown = slugs.filter((s) => !pieces.some((p) => p.slug === s));
  if (unknown.length) throw new Error(`no such piece: ${unknown.join(', ')}`);
  for (const p of pieces) {
    if (slugs.length ? !slugs.includes(p.slug) : asked.length || existsSync(join(NOTES, p.kind, `${p.slug}.json`))) continue;
    await make(p);
  }
}

if (import.meta.main) await main();
