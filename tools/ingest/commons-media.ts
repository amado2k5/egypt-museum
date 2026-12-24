// Media records for the harvested pictures of Wikimedia Commons: `data/media/commons-<nn>.jsonl`.
//   node tools/ingest/commons-media.ts                    the sets named in SETS below
//   node tools/ingest/commons-media.ts --list <set> …     writes no record: lists the pictures of these sets that
//                                                         the licence allows, for the contact sheets of a look
// Each record has the licence class, the author credit and the address of the Commons file page. Three things
// decide whether a picture gets a record and which flags it has:
//   1. the licence (`commonsLicence`), and that no AI tool made the picture;
//   2. the place: a picture that names a place elsewhere and none of Egypt is left out (schema/commons-places.json);
//   3. the look: every picture is looked at before the museum shows it. schema/media-review/commons.json holds
//      what the look found (flags given, flags cleared, pictures dropped) and, under `looked`, the sets that were
//      looked at. The tool stops when a set of SETS has a picture more or less than the list says.
// The records carry no edges: `tools/ingest/pictures.ts` links pictures to monuments, places and people.
// Run `node tools/media/probe.ts commons` first, and `node tools/media/derive.ts` and `node tools/media/pack.ts` after.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findBlocked } from '../safety/blocked.ts';
import { FORMAT } from '../media/lib/format.ts';
import { usablePictures } from '../media/lib/probe.ts';
import { widthsFor } from '../media/lib/widths.ts';
import {
  categoriesOf, commonsFlagWords, commonsMediaRecord, fileTitle, localPd, lookedProblems, plain, usGroundProblems, type Sidecar, type UsGrounds, clip,
} from './lib/commons-media.ts';
import { placeReader, placesProblems, type Places } from './lib/commons-places.ts';
import { sourceTitle, TITLE_LIMIT, titleOf } from './lib/english-titles.ts';
import { writeShards } from './lib/jsonl.ts';
import { harvestMonth, manifestFor } from './lib/manifest.ts';
import { MediaReview } from './lib/media-review.ts';
import { DATA, RAW, ROOT, WORK } from './lib/paths.ts';
import { readAdded } from './lib/pictures.ts';
import { numberCaptions, plainCaption } from './lib/plain-caption.ts';
import { loadJsonFolder } from './lib/rawcache.ts';
import type { Rec } from './lib/types.ts';

// The sets whose pictures are in the museum: folders of `images/commons/` in the harvest. To add a set: list its
// pictures (`--list <name>`), look at every one of them, write what you found and the `looked` entry in
// schema/media-review/commons.json, move the name from WAITING to SETS, run this tool, then
// `node tools/media/derive.ts --sets <name>` and `node tools/media/pack.ts`, and commit the records and the pack
// index together (the check `licences` asks for every file of every record).
/** The set of the lead pictures: files that were harvested by name, each the image statement of a record. */
export const LEADS = 'wikidata-leads';
/**
 * The set of the pictures that a person chose one by one: for the people, events and monuments of the first rank, and for
 * places whose page opened with a map or with the picture of another page.
 */
export const HAND = 'hand-picked';
export const SETS: string[] = [
  'bonfils', 'david-roberts-egypt', 'egyptian-revolution-1919', 'egyptian-revolution-1952', 'elephantine-papyri', 'frith-egypt',
  'history-of-cairo', 'islamic-architecture-cairo', 'lepsius-denkmaeler', 'prisse-d-avesnes',
  LEADS, HAND,
];
/**
 * Sets of the harvest that are not in the museum: nobody has looked at every one of their pictures yet.
 * `docs/engineering/13-media.md`, section 10, says why, and why the sets of the two wars and of 2011 wait longest.
 * The set `description-de-l-egypte` is not here: it has a tool of its own, `tools/ingest/description-plates.ts`.
 */
export const WAITING: string[] = [
  'egyptian-revolution-2011', 'october-war-1973', 'suez-crisis',
];

/** A JSON file of the repository whose problems stop the tool. */
function readChecked<T>(path: string[], problems: (v: unknown) => string[]): T {
  const file = join(ROOT, ...path);
  const value = JSON.parse(readFileSync(file, 'utf8')) as T;
  const found = problems(value);
  if (found.length) throw new Error(`${path.join('/')}:\n  ${found.join('\n  ')}`);
  return value;
}

function main(): void {
  const args = process.argv.slice(2);
  const listOnly = args.includes('--list');
  const named = args.filter((a) => !a.startsWith('--'));
  if (named.length && !listOnly) throw new Error('Name sets only with --list: without it the tool writes the sets of SETS, all of them');
  if (listOnly && !named.length) throw new Error('--list needs the name of a set');
  const root = join(RAW, 'images', 'commons');
  const sets = listOnly ? named : SETS;
  const pictures = usablePictures();
  const at = harvestMonth(manifestFor(['images/commons/']).values());
  const where = placeReader(readChecked<Places>(['schema', 'commons-places.json'], placesProblems));
  const review = MediaReview.load();
  const us = new Map(readChecked<UsGrounds>(['schema', 'commons-us-grounds.json'], usGroundProblems).grounds.map((g) => [g.id, g.why]));
  const usMet = new Set<string>();
  // A picture that was chosen by hand may lie in a set that waits: it enters alone, as a picture of the set "hand-picked".
  const chosen = new Set(readAdded().map((e) => e.img));
  const waits = (path: string) => WAITING.some((w) => path.startsWith(`images/commons/${w}/`));
  const recs: Rec[] = [];
  const stats: Record<string, number> = {};
  const bump = (k: string) => { stats[k] = (stats[k] ?? 0) + 1; };
  const flagSamples: Record<string, string[]> = { 'human-remains': [], 'prophet-depiction': [] };
  const perSet: Record<string, number> = {};
  // The pictures of each set that the licence allows: each of them must have been looked at.
  const candidates: Record<string, number> = {};
  const listed: Record<string, unknown>[] = [];
  const notOfEgypt: string[] = [];
  const dropped: string[] = [];
  const cleared: string[] = [];
  for (const set of sets) {
    const dir = join(root, set);
    if (!existsSync(dir)) throw new Error(`There is no Commons set "${set}" in the harvest`);
    candidates[set] = 0;
    // The sidecars are read once and kept in a work file: the harvest drive is slow with many small files.
    const loaded = loadJsonFolder<Sidecar>(`commons-${set}`, dir, (raw) => raw as Sidecar);
    for (const f of loaded.unreadable) { bump('the sidecar is not JSON'); console.log(`  not JSON: ${set}/${f}`); }
    const items = [...loaded.items];
    if (set === HAND) {
      const have = new Set(items.map((x) => x.file));
      for (const img of chosen) {
        const f = `${img.slice('media/commons-'.length)}.json`;
        const from = img.startsWith('media/commons-') && !have.has(f) ? WAITING.map((w) => join(root, w, f)).find((x) => existsSync(x)) : undefined;
        if (from) items.push({ file: f, data: JSON.parse(readFileSync(from, 'utf8')) as Sidecar });
      }
    }
    for (const { file: f, data: s } of items) {
      if (!/^\d+\.json$/.test(f)) continue;
      const pageid = f.slice(0, -5);
      const p = pictures.get(`commons/${pageid}`);
      // A file is kept by the first set that holds it; the probe index says which path that is.
      if (!p) { bump('no usable picture (not a raster file, too small, unreadable, or failed)'); continue; }
      if (!p.path.startsWith(`images/commons/${set}/`) && !(set === HAND && waits(p.path) && chosen.has(`media/commons-${pageid}`))) { bump('kept by another set'); continue; }
      const side: Sidecar = { ...s, pageid, set };
      const id = `media/commons-${pageid}`;
      const drop = review.dropped(id);
      const made = commonsMediaRecord(side, { base: p.base, w: widthsFor(p.ow!), ow: p.ow!, oh: p.oh!, fmt: FORMAT }, at, (flags) => review.apply(id, flags), us.get(id));
      if (us.has(id)) {
        usMet.add(id);
        // An entry that the file does not need would hide a change of its ground on Commons.
        if (!localPd(side)) throw new Error(`schema/commons-us-grounds.json: Commons names no ground of one country for ${id}; take the entry out`);
      }
      if ('why' in made) { bump(made.why.replace(/"[^"]*"/, '…')); continue; }
      if (findBlocked(JSON.stringify(made.rec)).length) { bump('left out by the content-safety rule'); continue; }
      candidates[set]++;
      const words = commonsFlagWords(side);
      // A lead picture was asked for by name, as the image statement of a record of the museum: the place words
      // of its title do not decide whether it belongs here.
      const place = set === LEADS || set === HAND ? { cls: 'egypt' as const } : where([fileTitle(s.title), ...categoriesOf(side)]);
      const line = `${made.rec.id} | ${set} | ${made.rec.label}`;
      if (listOnly) {
        listed.push({
          id: made.rec.id, set, title: fileTitle(s.title), path: p.path, cats: categoriesOf(side), desc: plain(s.description).slice(0, 300),
          place: place.cls, ...(place.elsewhere ? { elsewhere: place.elsewhere } : {}), words: words.map((w) => w.flag),
          flags: made.rec.flags ?? [], ...(drop ? { drop } : {}),
        });
        continue;
      }
      if (place.cls === 'elsewhere') {
        bump('not of Egypt (the title or a category names a place elsewhere, and none of Egypt)');
        notOfEgypt.push(`${line} | because of: ${place.elsewhere}`);
        continue;
      }
      if (drop) { bump('left out after a look'); dropped.push(`${line} | because: ${drop}`); continue; }
      for (const { flag, why } of words) {
        if (made.rec.flags?.includes(flag)) continue;
        bump(`flag ${flag} of the words, cleared after a look`);
        cleared.push(`${line} | ${flag} | the words: ${why}`);
      }
      for (const flag of made.rec.flags ?? []) {
        const word = words.find((w) => w.flag === flag);
        bump(`flag ${flag}`);
        if (!word) bump(`flag ${flag} given after a look`);
        flagSamples[flag]?.push(`${line} | because of: ${word ? word.why : 'a look at the picture'}`);
      }
      recs.push(made.rec);
      perSet[set] = (perSet[set] ?? 0) + 1;
      bump('written');
    }
  }
  mkdirSync(join(WORK, 'objects'), { recursive: true });
  if (listOnly) {
    const file = join(WORK, 'objects', `commons-candidates-${named.join('+')}.json`);
    writeFileSync(file, JSON.stringify(listed, null, 1) + '\n');
    console.log(`commons: ${listed.length} pictures of ${named.join(', ')} listed in ${file}; no record written`);
    return;
  }
  // No set enters the museum with a picture that nobody looked at.
  const problems = lookedProblems(review.lookedSets(), candidates);
  // An entry that met no picture is a misspelt id, or the picture leaves by a rule and needs no entry (D132).
  const written = new Set(recs.map((r) => r.id));
  for (const e of review.entries) {
    if (!e.id.startsWith('media/commons-')) continue;
    if (e.list !== 'drop' && !written.has(e.id)) problems.push(`${e.list} ${e.id}: the picture has no record; take the entry out, or make it a drop`);
  }
  for (const e of review.unused('commons')) if (e.list === 'drop') problems.push(`drop ${e.id}: no set of SETS has this picture`);
  for (const id of us.keys()) if (!usMet.has(id)) problems.push(`schema/commons-us-grounds.json: ${id}: no set of SETS has this picture`);
  if (problems.length) throw new Error(`schema/media-review/commons.json:\n  ${problems.join('\n  ')}\nNo record was written.`);
  plainCaptions(recs);
  if (recs.length) writeShards('media', 'commons', recs);
  else for (const f of existsSync(join(DATA, 'media')) ? readdirSync(join(DATA, 'media')) : []) if (/^commons-\d\d\.jsonl$/.test(f)) rmSync(join(DATA, 'media', f));
  writeFileSync(join(WORK, 'objects', 'commons-stats.json'), JSON.stringify({ sets, perSet, candidates, stats, flagSamples, cleared, dropped, notOfEgypt }, null, 1) + '\n');
  console.log(`commons: sets ${sets.join(', ') || '(none)'}; ${JSON.stringify(stats)}`);
}

/** Gives each picture without a caption written by hand a plain one (tools/ingest/lib/plain-caption.ts). */
function plainCaptions(recs: Rec[]): void {
  const made = new Set<string>();
  const was = new Map<string, string>();
  for (const r of recs) {
    if (titleOf(r.id)) continue;
    const title = sourceTitle(r);
    const next = clip(plainCaption(title, r.desc), TITLE_LIMIT);
    if (next === clip(title, TITLE_LIMIT)) continue;
    was.set(r.id, r.label);
    r.label = next;
    made.add(r.id);
  }
  numberCaptions(recs, made);
  for (const r of recs) if (made.has(r.id) && r.desc === was.get(r.id)) r.desc = r.label;
  console.log(`commons: ${made.size} captions made plain`);
}

if (import.meta.main) main();
