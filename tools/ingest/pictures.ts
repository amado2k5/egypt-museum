// The picture linker: gives places, monuments, people, states, events and works the open pictures of Wikimedia
// Commons that belong to them. Run it after `commons-media.ts`, every time the media records change:
//
//   node tools/ingest/pictures.ts          # writes derived/pictures/<class>.jsonl
//   node tools/ingest/pictures.ts --dry    # prints the counts and writes nothing
//
// The rules are in `tools/ingest/lib/pictures.ts`. This file reads: the media records of Commons; the records of
// the classes with their image statement (`x.p18`) and Commons category (`x.commonscat`); and, for a record
// that names a Wikidata entity and carries neither (the records of islam.museum), the statements P18 and P373 of
// that entity in the compact work file of the Wikidata ingest.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { categoriesOf, type Sidecar } from './lib/commons-media.ts';
import { libraryNumber, SET as PLATES } from './lib/description-plates.ts';
import { RAW, ROOT, WORK } from './lib/paths.ts';
import { loadTargets, records } from './lib/picture-targets.ts';
import { loadJsonFolder } from './lib/rawcache.ts';
import sharp from 'sharp';
import { classOf, LINK_CLASSES, LINK_DIR, linkLine, linkPictures, printOf, readAdded, readLeads, readRefused, type Picture, type Plate, type Target } from './lib/pictures.ts';

const DRY = process.argv.includes('--dry');

// 1. The pictures of Commons.
const pictures: Picture[] = [];
const smallest = new Map<string, string>();
for (const m of records('media', 'commons-')) {
  const loc = m.src?.[0]?.loc;
  const also = Array.isArray(m.x?.also) ? (m.x.also as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  const titles = [...(typeof loc === 'string' && /^File:/.test(loc) ? [loc] : []), ...also];
  const cats = Array.isArray(m.x?.categories) ? (m.x.categories as unknown[]).filter((x): x is string => typeof x === 'string') : [];
  pictures.push({
    id: m.id, titles, categories: cats, flags: m.flags ?? [], pixels: (m.file?.ow ?? 0) * (m.file?.oh ?? 0),
    ...(m.file?.ow && m.file?.oh ? { size: `${m.file.ow}x${m.file.oh}` } : {}),
  });
  if (m.file) smallest.set(m.id, join(WORK, 'media', `${m.file.base}-${Math.min(...m.file.w)}.${m.file.fmt}`));
}

// The fingerprints of the pictures that share their size with another picture: only those can be two uploads of
// one scan. They are kept in the repository (`derived/picture-prints.json`), because the pictures themselves are not: a run
// without them would find no second copy, say nothing, and show one picture twice on a page. A new fingerprint is read from the
// smallest derivative in the work folder; when that file is not there, the run stops.
const PRINTS = join(ROOT, 'derived', 'picture-prints.json');
const known: Record<string, string> = existsSync(PRINTS) ? JSON.parse(readFileSync(PRINTS, 'utf8')) : {};
const prints: Record<string, string> = {};
const sizes = new Map<string, number>();
for (const p of pictures) if (p.size) sizes.set(p.size, (sizes.get(p.size) ?? 0) + 1);
const blind: string[] = [];
for (const p of pictures) {
  if (!p.size || (sizes.get(p.size) ?? 0) < 2) continue;
  const file = smallest.get(p.id);
  const print = known[p.id] ?? (file && existsSync(file) ? printOf(await sharp(file).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer()) : undefined);
  if (print) p.print = prints[p.id] = print; else blind.push(p.id);
}
if (blind.length) {
  throw new Error(`${blind.length} pictures share their size with another picture and have no fingerprint, and their files are not in ${join(WORK, 'media')} `
    + `(${blind.slice(0, 3).join(', ')} …). Set EGYPT_WORK to the folder that holds them, or run commons-media.ts first.`);
}
if (!DRY) {
  writeFileSync(PRINTS, JSON.stringify(Object.fromEntries(Object.entries(prints).sort(([x], [y]) => (x < y ? -1 : 1))), null, 0).replaceAll('","', '",\n"') + '\n');
}

// The plates of the Description de l'Égypte, for the records that no other picture fits. Commons holds each plate as
// several files; the categories of all of them count for the plate.
const plateCats = new Map<string, Set<string>>();
for (const { file, data } of loadJsonFolder<Sidecar>(`commons-${PLATES}`, join(RAW, 'images', 'commons', PLATES), (raw) => raw as Sidecar).items) {
  const key = libraryNumber(data.title) ?? `w${file.slice(0, -5)}`;
  plateCats.set(key, new Set([...(plateCats.get(key) ?? []), ...categoriesOf(data)]));
}
const plates: Plate[] = [];
for (const m of records('media', 'description-')) {
  plates.push({
    id: m.id, categories: [...(plateCats.get(m.id.slice('media/description-'.length)) ?? [])], flags: m.flags ?? [],
    pixels: (m.file?.ow ?? 0) * (m.file?.oh ?? 0), title: m.names?.find((n) => n.lang === 'fr')?.t ?? m.label,
    shows: (m.rel ?? []).filter((e) => e[0] === 'depicts' || e[0] === 'plate_of').map((e) => String(e[1])),
  });
}

// 2. The records, and the Wikidata entities of the records that carry no statement of their own.
// A record that a person gave a picture counts too, also without an image statement, a category or an entity.
const added = readAdded();
const targets: Target[] = loadTargets(new Set(added.map((a) => a.id)));

// The pictures of the other sources that a person gave to a record: an object of a museum, for example.
const byHand = new Set(added.map((a) => a.img).filter((m) => !/^media\/(?:commons|description)-/.test(m)));
const media: Picture[] = [];
if (byHand.size) for (const m of records('media')) {
  if (byHand.has(m.id) && m.file) media.push({ id: m.id, titles: [], categories: [], flags: m.flags ?? [], pixels: (m.file.ow ?? 0) * (m.file.oh ?? 0) });
}

// 3. The links.
const { links, stats, left } = linkPictures(pictures, targets, readRefused(), readLeads(), plates, added, media);
const byClass = new Map<string, string[]>();
for (const l of links) byClass.set(classOf(l.id), [...(byClass.get(classOf(l.id)) ?? []), linkLine(l)]);

const dir = join(ROOT, LINK_DIR);
if (!DRY) {
  mkdirSync(dir, { recursive: true });
  // The folder holds only the files of this tool: a class that has no link any more loses its file.
  for (const f of readdirSync(dir)) if (f.endsWith('.jsonl') && !byClass.has(f.slice(0, -6))) rmSync(join(dir, f));
  for (const [cls, lines] of byClass) writeFileSync(join(dir, `${cls}.jsonl`), lines.join('\n') + '\n');
  mkdirSync(join(WORK, 'pictures'), { recursive: true });
  writeFileSync(join(WORK, 'pictures', 'link-stats.json'), JSON.stringify({
    pictures: pictures.length, records: targets.length, stats: Object.fromEntries(Object.entries(stats).sort()), left,
  }, null, 1) + '\n');
}

console.log(`${pictures.length} pictures of Commons; ${targets.length} records with an image statement, a category or a Wikidata entity`);
console.log(`${links.length} records get ${links.reduce((n, l) => n + l.img.length, 0)} picture links${DRY ? ' (dry run: nothing written)' : `, written to ${LINK_DIR}/`}`);
console.log(Object.entries(stats).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `  ${v}  ${k}`).join('\n'));
if (left.length) console.log(`${left.length} kept apart by a rule (the list is in ${join(WORK, 'pictures', 'link-stats.json')}):\n${left.slice(0, 12).map((x) => `  ${x.id}: ${x.why}`).join('\n')}`);
