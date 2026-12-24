// The picture linker: gives places, monuments, people, states, events and works the open pictures of Wikimedia
// Commons that belong to them. Run it after `commons-media.ts`, every time the media records change:
//
//   node tools/ingest/pictures.ts          # writes derived/pictures/<class>.jsonl
//   node tools/ingest/pictures.ts --dry    # prints the counts and writes nothing
//
// The rules are in `tools/ingest/lib/pictures.ts`. This file reads: the media records of Commons; the records of
// the six classes with their image statement (`x.p18`) and Commons category (`x.commonscat`); and, for a record
// that names a Wikidata entity and carries neither (the records of islam.museum), the statements P18 and P373 of
// that entity in the compact work file of the Wikidata ingest.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonl } from './lib/jsonl.ts';
import { DATA, ROOT, WORK } from './lib/paths.ts';
import sharp from 'sharp';
import { classOf, LINK_CLASSES, LINK_DIR, linkLine, linkPictures, printOf, readRefused, type Picture, type Target } from './lib/pictures.ts';
import type { Rec } from './lib/types.ts';
import { best, val, type WdEntity } from './lib/wd.ts';

const DRY = process.argv.includes('--dry');

/** The records of one class, read line by line. `only` leaves out lines that do not hold the given text. */
function* records(cls: string, prefix = '', only?: string[]): Generator<Rec> {
  const dir = join(DATA, cls);
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl') && x.startsWith(prefix)).sort()) {
    for (const text of readFileSync(join(dir, f), 'utf8').split('\n')) {
      if (!text || (only && !only.some((o) => text.includes(o)))) continue;
      yield JSON.parse(text) as Rec;
    }
  }
}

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
// one scan. A fingerprint is read from the smallest derivative and kept in a work file; where the derivatives
// are not on the disk the pictures have none, and then no second copy is found.
const printsFile = join(WORK, 'pictures', 'prints.json');
const prints: Record<string, string> = existsSync(printsFile) ? JSON.parse(readFileSync(printsFile, 'utf8')) : {};
const sizes = new Map<string, number>();
for (const p of pictures) if (p.size) sizes.set(p.size, (sizes.get(p.size) ?? 0) + 1);
let read = 0;
for (const p of pictures) {
  if (!p.size || (sizes.get(p.size) ?? 0) < 2) continue;
  const file = smallest.get(p.id);
  if (!prints[p.id] && file && existsSync(file)) {
    prints[p.id] = printOf(await sharp(file).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer());
    read++;
  }
  if (prints[p.id]) p.print = prints[p.id];
}
if (read && !DRY) {
  mkdirSync(join(WORK, 'pictures'), { recursive: true });
  writeFileSync(printsFile, JSON.stringify(Object.fromEntries(Object.entries(prints).sort()), null, 0) + '\n');
}

// 2. The records, and the Wikidata entities of the records that carry no statement of their own.
const recs: Rec[] = [];
const ask = new Set<string>();
for (const cls of LINK_CLASSES) {
  for (const r of records(cls, '', ['"p18"', '"commonscat"', '"wikidata"'])) {
    const q = r.ext?.wikidata;
    const own = typeof r.x?.p18 === 'string' || typeof r.x?.commonscat === 'string';
    if (!own && !q) continue;
    recs.push(r);
    // A person who is never shown is asked for too: every image statement of the entity is kept away.
    if (q && (!own || r.flags?.includes('no-depiction'))) ask.add(q);
  }
}
const entities = new Map<string, WdEntity>();
const compact = join(WORK, 'wd', 'compact.jsonl');
if (ask.size) {
  if (!existsSync(compact)) throw new Error(`${compact} is not there; run tools/ingest/wikidata-compact.ts first`);
  for (const e of readJsonl<WdEntity>(compact)) if (ask.has(e.q)) entities.set(e.q, e);
}
const strings = (xs: unknown[]): string[] => xs.map((x) => val<unknown>(x)).filter((v): v is string => typeof v === 'string' && v !== '');
const targets: Target[] = recs.map((r) => {
  const e = r.ext?.wikidata ? entities.get(r.ext.wikidata) : undefined;
  const never = Boolean(r.flags?.includes('no-depiction'));
  const p18 = [
    ...(typeof r.x?.p18 === 'string' ? [r.x.p18] : []),
    // For a person who is never shown every statement counts, whatever its rank.
    ...(e ? strings(never ? e.c.P18 ?? [] : typeof r.x?.p18 === 'string' ? [] : best(e, 'P18')) : []),
  ];
  const cat = typeof r.x?.commonscat === 'string' ? r.x.commonscat : e ? strings(best(e, 'P373'))[0] : undefined;
  return { id: r.id, cls: classOf(r.id), label: r.label, flags: r.flags ?? [], p18: [...new Set(p18)], ...(cat ? { commonscat: cat } : {}) };
});

// 3. The links.
const { links, stats, left } = linkPictures(pictures, targets, readRefused());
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
