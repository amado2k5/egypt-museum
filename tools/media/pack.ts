// Puts the derivatives into packs and writes the pack index.
//   node tools/media/pack.ts            plan, write the packs that are new or changed, write the index
//   node tools/media/pack.ts --dry      print the plan and change nothing
//   node tools/media/pack.ts --verify   also read every old pack again and compare its SHA-256 with the index
//   node tools/media/pack.ts --prune    also remove the derivatives that no media record publishes
//   node tools/media/pack.ts --family plates     the packs of another family (lib/pack-family.ts); "main" unless given
//
// A run plans, checks and writes the files of one family. The packs and the index lines of the other families stay
// as they are, and their pictures need not be on this disk.
//
// The packs are tar files in `$EGYPT_WORK/media-packs/` (never in git). They become the assets of a GitHub
// release; the deploy job downloads them and puts the files into R2. This tool does not upload anything.
// The index is in git: `derived/media/packs.json` and `derived/media/files-<nn>.jsonl`.
//
// Only the files that the media records in `data/media/` publish are packed: the list of files comes from the
// records, never from the folder. A file below `$EGYPT_WORK/media/` that no record publishes (a picture that lost
// its record, or that was flagged and must not be shown) is counted and left out. `--prune` removes those files;
// do not use it while `derive.ts` runs.
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { allRecords } from '../ingest/lib/jsonl.ts';
import { ROOT, WORK } from '../ingest/lib/paths.ts';
import { familyNamed, familyOfKey, familyOfPack } from './lib/pack-family.ts';
import { readIndex, writeIndex, type PackInfo } from './lib/pack-index.ts';
import { packNumber, planPacks, type FileEntry, type IndexLine } from './lib/pack-plan.ts';
import { FORMAT } from './lib/format.ts';
import { baseOfKey, publishedKeys } from './lib/published.ts';
import { TAR_END, tarHeader, tarPadding } from './lib/tar-write.ts';

const MEDIA_OUT = join(WORK, 'media');
const PACKS = join(WORK, 'media-packs');
const MEDIA_WORK = join(WORK, 'media-work');
const argv = process.argv.slice(2);
// A word that the tool does not know stops it before it reads or writes anything: "--help" was once a real run.
const OPTIONS = ['--dry', '--verify', '--prune', '--family'];
const strange = argv.find((a, i) => !OPTIONS.includes(a) && argv[i - 1] !== '--family');
if (strange !== undefined) {
  console.error(`tools/media/pack.ts does not know "${strange}". Its options are ${OPTIONS.join(', ')}; the first lines of the file say what each one does.`);
  process.exit(2);
}
const FAMILY = familyNamed(argv.includes('--family') ? argv[argv.indexOf('--family') + 1] ?? '' : 'main');
const HASHES = join(MEDIA_WORK, `hashes${FAMILY.tag ? `-${FAMILY.tag}` : ''}.jsonl`);
const args = new Set(argv);
const dry = args.has('--dry');

function sha256File(file: string): { sha256: string; bytes: number } {
  const hash = createHash('sha256');
  const data = readFileSync(file);
  hash.update(data);
  return { sha256: hash.digest('hex'), bytes: data.length };
}

/** Every file below the media folder, as a key (`met/546454-960.avif`). */
function onDisk(): string[] {
  const out: string[] = [];
  const walk = (dir: string, prefix: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(dir, e.name), `${prefix}${e.name}/`);
      else out.push(`${prefix}${e.name}`);
    }
  };
  if (existsSync(MEDIA_OUT)) walk(MEDIA_OUT, '');
  return out;
}

function expected(): Set<string> {
  const licences = JSON.parse(readFileSync(join(ROOT, 'schema', 'licences.json'), 'utf8')).classes as Record<string, { copy?: boolean }>;
  const keys = new Set<string>();
  for (const rec of allRecords(['media'])) {
    if (!rec.lic || !licences[rec.lic]?.copy) continue;
    for (const k of publishedKeys(rec)) if (familyOfKey(k) === FAMILY) keys.add(k);
  }
  return keys;
}

/** The hash of every wanted file. A hash is kept in a work file and used again while size and time are the same. */
function hashAll(keys: string[]): FileEntry[] {
  const cache = new Map<string, { n: number; t: number; h: string }>();
  if (existsSync(HASHES)) {
    for (const line of readFileSync(HASHES, 'utf8').split('\n')) {
      if (!line) continue;
      const c = JSON.parse(line) as { k: string; n: number; t: number; h: string };
      cache.set(c.k, c);
    }
  }
  const out: FileEntry[] = [];
  const lines: string[] = [];
  let read = 0;
  for (const k of keys) {
    const st = statSync(join(MEDIA_OUT, k));
    const t = Math.round(st.mtimeMs);
    const c = cache.get(k);
    let h = c && c.n === st.size && c.t === t ? c.h : '';
    if (!h) { h = sha256File(join(MEDIA_OUT, k)).sha256; read++; }
    out.push({ k, h, n: st.size });
    lines.push(JSON.stringify({ k, n: st.size, t, h }));
  }
  // The hashes are a work file, so a dry run keeps them too.
  writeFileSync(HASHES, lines.join('\n') + '\n');
  console.log(`hashes: ${keys.length} files, ${read} read now`);
  return out;
}

function writePack(name: string, files: IndexLine[]): PackInfo {
  const part = join(PACKS, name + '.part');
  const fd = openSync(part, 'w');
  const hash = createHash('sha256');
  let bytes = 0;
  const put = (b: Buffer) => { writeSync(fd, b); hash.update(b); bytes += b.length; };
  for (const f of files) {
    const data = readFileSync(join(MEDIA_OUT, f.k));
    if (data.length !== f.n || createHash('sha256').update(data).digest('hex') !== f.h) {
      closeSync(fd);
      rmSync(part, { force: true });
      throw new Error(`${f.k} changed while the packs were written`);
    }
    put(tarHeader(f.k, data.length));
    put(data);
    put(tarPadding(data.length));
  }
  put(TAR_END);
  closeSync(fd);
  renameSync(part, join(PACKS, name));
  return { name, sha256: hash.digest('hex'), bytes, files: files.length };
}

/** The group of a key in the summary: the width of a picture, or the type of a model, a film or a sound. */
function groupOf(key: string): string {
  const w = /-(\d+|veil)\.[a-z0-9]+$/.exec(key)?.[1];
  if (w) return ['400', '960', '1920', 'veil'].includes(w) ? w : 'full width below 1920';
  return key.slice(key.lastIndexOf('.') + 1);
}

function main(): void {
  mkdirSync(PACKS, { recursive: true });
  mkdirSync(MEDIA_WORK, { recursive: true });
  const want = expected();
  const disk = onDisk();
  const have = new Set(disk);

  const extra = disk.filter((k) => familyOfKey(k) === FAMILY && !want.has(k));
  const prune = args.has('--prune') && !dry;
  if (extra.length) {
    console.log(`${extra.length} files below ${MEDIA_OUT} belong to no media record: ${prune ? 'removed' : 'left out of the packs (--prune removes them)'}`);
    if (prune) for (const k of extra) rmSync(join(MEDIA_OUT, k));
  }
  const missing = [...want].filter((k) => !have.has(k)).sort();
  if (missing.length) {
    writeFileSync(join(MEDIA_WORK, 'pack-missing.txt'), missing.join('\n') + '\n');
    console.error(`${missing.length} files are not made yet (first: ${missing.slice(0, 5).join(', ')}).`);
    console.error(`The list is in ${join(MEDIA_WORK, 'pack-missing.txt')}. Run "node tools/media/derive.ts" first.`);
    process.exit(1);
  }

  const now = hashAll([...want].sort());
  const index = readIndex();
  const old = {
    packs: index.packs.filter((p) => familyOfPack(p.name) === FAMILY),
    lines: index.lines.filter((l) => familyOfKey(l.k) === FAMILY),
  };
  const others = {
    packs: index.packs.filter((p) => familyOfPack(p.name) !== FAMILY),
    lines: index.lines.filter((l) => familyOfKey(l.k) !== FAMILY),
  };
  const last = Math.max(0, ...old.packs.map((p) => packNumber(p.name, FAMILY.prefix)));
  const plan = planPacks(old.lines, now, undefined, last, FAMILY.prefix);
  console.log(`plan: ${plan.lines.length} files; packs kept ${plan.keep.length}, written ${plan.write.length}, dropped ${plan.drop.length}`);
  if (plan.write.some((p) => old.packs.some((o) => o.name === p))) {
    console.log(`Old packs that lose a file and are written again: ${plan.write.filter((p) => old.packs.some((o) => o.name === p)).join(', ')}`);
  }
  if (dry) return;

  const byPack = new Map<string, IndexLine[]>();
  for (const l of plan.lines) {
    const list = byPack.get(l.p);
    if (list) list.push(l);
    else byPack.set(l.p, [l]);
  }
  const packs: PackInfo[] = [];
  for (const name of [...plan.keep, ...plan.write].sort()) {
    const before = old.packs.find((p) => p.name === name);
    if (plan.keep.includes(name) && before) {
      const file = join(PACKS, name);
      if (!existsSync(file)) console.log(`${name}: kept from the index; the file is not on this disk`);
      else if (statSync(file).size !== before.bytes) throw new Error(`${name} on disk has ${statSync(file).size} bytes; the index says ${before.bytes}`);
      else if (args.has('--verify') && sha256File(file).sha256 !== before.sha256) throw new Error(`${name} on disk does not have the SHA-256 of the index`);
      packs.push(before);
      continue;
    }
    const info = writePack(name, byPack.get(name) ?? []);
    console.log(`${name}: ${info.files} files, ${info.bytes} bytes, sha256 ${info.sha256}`);
    packs.push(info);
  }
  for (const name of plan.drop) rmSync(join(PACKS, name), { force: true });
  const written = writeIndex({
    packs: [...others.packs, ...packs].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
    lines: [...others.lines, ...plan.lines],
  });

  const perWidth: Record<string, { files: number; bytes: number }> = {};
  for (const l of plan.lines) {
    const key = groupOf(l.k);
    perWidth[key] ??= { files: 0, bytes: 0 };
    perWidth[key].files++;
    perWidth[key].bytes += l.n;
  }
  const summary = {
    files: plan.lines.length, bytes: plan.lines.reduce((s, l) => s + l.n, 0),
    pictures: new Set(plan.lines.filter((l) => l.k.endsWith(`.${FORMAT}`)).map((l) => baseOfKey(l.k))).size,
    perWidth, packs: packs.map((p) => ({ name: p.name, bytes: p.bytes, files: p.files })), index: written,
  };
  writeFileSync(join(MEDIA_WORK, 'pack-summary.json'), JSON.stringify(summary, null, 1) + '\n');
  console.log(JSON.stringify(summary, null, 1));
}

main();
