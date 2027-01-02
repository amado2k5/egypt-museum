// The library: one source record for each scanned book that the museum is likely to cite.
// Input: $EGYPT_WORK/library/scans.jsonl, made by tools/ingest/library_export.py from the full-text index, the
// harvest lists, the harvest manifest and the Internet Archive's metadata. Output: data/source/library-NN.jsonl and
// derived/library/im-sources.jsonl (the scans of the books that islam.museum already keeps as sources).
//
//   uv run --with pyyaml python tools/ingest/library_export.py
//   node tools/ingest/library.ts
//
// The same input also holds the documents on modern Egypt (tools/library/modern-documents.json: reports, diplomatic
// papers, resolutions, laws, debates). Each becomes one record of the same shard; see lib/documents.ts.
//
// Rules: one record for a book, not for a volume; a title, an author and a year are copied only where the
// material states them; a book with no usable title gets no record; a book that islam.museum already has as a
// source keeps islam.museum's id and gets no second record. See docs/engineering/10-library-and-citations.md.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { documentRecord, documentSlugs, isDocScan, type DocScan } from './lib/documents.ts';
import { readJsonl, tidy, writeShards } from './lib/jsonl.ts';
import {
  cleanCreator, cleanTitle, compareVolumes, creatorKey, groupScans, hasArabic, hasLatin, isPart, langCodes, licenceOf, mainTitle, parseYear, scanKey,
  splitListLabel, stricter, titleKey, type Group, type Scan,
} from './lib/library.ts';
import { DATA, ROOT, WORK } from './lib/paths.ts';
import { Registry } from './lib/registry.ts';
import { slugify } from './lib/slug.ts';
import type { Fact, Name, Rec, Src } from './lib/types.ts';

const BY = 'ingest/library';
const DERIVED = join(ROOT, 'derived', 'library');
const licences = JSON.parse(readFileSync(join(ROOT, 'schema', 'licences.json'), 'utf8')).classes as Record<string, unknown>;
// Years that the catalogue of a scan has wrong, read on the page of the book itself, and lines about a source that
// its reader must know (schema/library-books.json, schema/source-parts.json).
const books = JSON.parse(readFileSync(join(ROOT, 'schema', 'library-books.json'), 'utf8')) as { years: { scan: string; stored: number; year: number; says: string }[]; no_record?: [string, string][] };
const sourceNotes = new Map((JSON.parse(readFileSync(join(ROOT, 'schema', 'source-parts.json'), 'utf8')) as { notes: [string, string][] }).notes);
const lines = [...readJsonl<Scan | DocScan>(join(WORK, 'library', 'scans.jsonl'))];
const noRecord = new Set((books.no_record ?? []).map(([scan]) => scan));
const scans = lines.filter((s): s is Scan => !isDocScan(s) && !noRecord.has(s.ia ?? s.book ?? ''));
const docScans = lines.filter(isDocScan);

// What an earlier run wrote: the id of each scan's book and the label of each cited volume.
type XVol = { v: string; ia?: string; pg?: string; f?: string; n?: number; file?: string };
type X = { ia?: string[]; vols?: XVol[]; indexed?: boolean; pages?: number; alt?: { ia?: string; f?: string }[]; im?: string[]; basis?: string };
const prevLabel = new Map<string, string>();
const prevId = new Map<string, string>();
// The records of this museum that an earlier run wrote. Texts cite them, so they stay when islam.museum gets the same book later.
const ownBefore = new Set<string>();
// The id that an earlier run gave to a document (ext.doc).
const prevDoc = new Map<string, string>();
// The same key as scanKey: the folder for a book of the islam.museum harvest and for one of several files of an
// item, else the identifier.
const volKey = (v: XVol, book: string | undefined, part: boolean): string =>
  (book ? `folder:${v.f ?? book}` : part && v.f ? `folder:${v.f}` : v.ia ? `ia:${v.ia}` : v.pg ? `gutenberg:${v.pg}` : `folder:${v.f}`);
const remember = (id: string, x: X | undefined, book: string | undefined): void => {
  const vols = x?.vols ?? [];
  for (const v of vols) {
    const part = v.ia !== undefined && vols.filter((o) => o.ia === v.ia && o.f !== undefined).length > 1;
    prevLabel.set(volKey(v, book, part), v.v);
    prevId.set(volKey(v, book, part), id);
    // The item itself also leads to the record, so that the record keeps its id when more files of it are read.
    if (!book && v.ia && !prevId.has(`ia:${v.ia}`)) prevId.set(`ia:${v.ia}`, id);
  }
};
const sourceDir = join(DATA, 'source');
for (const f of existsSync(sourceDir) ? readdirSync(sourceDir).sort() : []) {
  if (!/^library-\d\d\.jsonl$/.test(f)) continue;
  for (const rec of readJsonl<Rec>(join(sourceDir, f))) {
    if (rec.ext?.doc) prevDoc.set(rec.ext.doc, rec.id);
    else { remember(rec.id, rec.x as X | undefined, rec.ext?.book); ownBefore.add(rec.id); }
  }
}
const imFile = join(DERIVED, 'im-sources.jsonl');
if (existsSync(imFile)) for (const e of readJsonl<{ id: string; book?: string; x: X }>(imFile)) remember(e.id, e.x, e.book);

const groups = groupScans(scans, prevLabel);
const registry = Registry.load((rec) => rec.prov.by === BY);

// islam.museum's sources that are in this museum, by id and by the Internet Archive item of their address.
const imSources = new Map<string, Rec>();
const imByIa = new Map<string, string[]>();
for (const f of existsSync(sourceDir) ? readdirSync(sourceDir).sort() : []) {
  if (!/^im-\d\d\.jsonl$/.test(f)) continue;
  for (const rec of readJsonl<Rec>(join(sourceDir, f))) {
    imSources.set(rec.id, rec);
    const m = /archive\.org\/(?:details|stream|download)\/([^/?#]+)/.exec(rec.page ?? '');
    if (m) { const ia = decodeURIComponent(m[1]); (imByIa.get(ia) ?? imByIa.set(ia, []).get(ia)!).push(rec.id); }
  }
}
const norm = (t: string): string => t.normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u065f\u0670]/g, '').replace(/[أإآ]/g, 'ا')
  .replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const imByTitle = new Map<string, Rec[]>();
for (const rec of imSources.values()) {
  if (rec.kind !== 'book' && rec.kind !== 'journal') continue;
  const k = norm(rec.label);
  if (k.length >= 8) (imByTitle.get(k) ?? imByTitle.set(k, []).get(k)!).push(rec);
}
const factOf = (rec: Rec, k: string): string | undefined => { const f = rec.facts?.find((x) => x.k === k); return f ? String(f.v) : undefined; };

type Match = { group: Group; im: string; how: string; reuse: boolean };
const matches: Match[] = [];
const stats: Record<string, number> = {};
const bump = (k: string, n = 1) => { stats[k] = (stats[k] ?? 0) + n; };

const allScans = (g: Group): Scan[] => [...g.vols.map((v) => v.scan), ...g.alt];
const firstOf = <T>(g: Group, f: (s: Scan) => T | undefined): T | undefined => { for (const v of g.vols) { const x = f(v.scan); if (x !== undefined && x !== '') return x; } return undefined; };
/** The value that every volume states, when all that state one agree. */
const agreed = (g: Group, f: (s: Scan) => string | undefined): string | undefined => {
  const vals = new Set(g.vols.map((v) => f(v.scan)).filter((x): x is string => Boolean(x)).map((x) => tidy(x)));
  return vals.size === 1 ? [...vals][0] : undefined;
};
const creatorOf = (s: Scan): string | undefined => cleanCreator(s.ia_meta?.creator ?? s.eg?.creator ?? s.meta?.creator ?? s.reg?.author) || undefined;
/** The first author, when the volumes name the same first author but write the other names in different ways. */
const firstAuthor = (g: Group): string | undefined => {
  const stated = g.vols.map((v) => creatorOf(v.scan)).filter((x): x is string => Boolean(x));
  const keys = new Set(stated.map((c) => creatorKey(c)));
  return keys.size === 1 && !keys.has('') ? stated[0].split(';')[0].trim() : undefined;
};
const yearOf = (s: Scan): number | undefined => {
  const said = (s.list ? splitListLabel(s.list.label).year : undefined) ?? parseYear(s.ia_meta?.date) ?? parseYear(s.eg?.date) ??
    parseYear(s.meta?.date) ?? parseYear(s.reg?.year);
  const row = books.years.find((y) => y.scan === (s.ia ?? s.book));
  if (row && said !== row.stored) throw new Error(`schema/library-books.json (years) expects the year ${row.stored} for ${row.scan}; the catalogue has ${said}`);
  return row ? row.year : said;
};

// Which islam.museum sources belong to each book.
const imOfGroup = new Map<Group, Match[]>();
const relatedOnly: Match[] = [];
const claims = new Map<string, Group[]>();
for (const g of groups) {
  if (!g.title) continue;
  const found = new Map<string, string>();
  const related = new Map<string, string>();
  for (const s of allScans(g)) {
    for (const id of imByIa.get(s.ia ?? '') ?? []) found.set(id, `the same Internet Archive item (${s.ia})`);
    for (const id of s.reg?.graph_ids ?? []) if (imSources.has(id) && !found.has(id)) found.set(id, `islam.museum's harvest register names this source for the book ${s.book}`);
  }
  for (const title of [g.title, g.titleAr ?? '']) {
    for (const rec of imByTitle.get(norm(title)) ?? []) {
      if (found.has(rec.id)) continue;
      const a = creatorKey(firstOf(g, creatorOf));
      const b = norm(factOf(rec, 'author') ?? '');
      const y = firstOf(g, yearOf);
      if (!a || !b || !b.split(' ').includes(a.split(' ')[0])) continue;
      // The same work is the same book only when both state the same year: another year is another edition.
      if (y !== undefined && rec.start?.y === y) found.set(rec.id, `the same title, the same author and the same year (${y})`);
      else related.set(rec.id, 'the same title and the same author; the edition is not confirmed');
    }
  }
  const list = [...found].sort().map(([im, how]) => ({ group: g, im, how, reuse: false }));
  imOfGroup.set(g, list);
  for (const m of list) (claims.get(m.im) ?? claims.set(m.im, []).get(m.im)!).push(g);
  for (const [im, how] of [...related].sort()) if (!found.has(im)) relatedOnly.push({ group: g, im, how, reuse: false });
}
// A book reuses islam.museum's id only when the match is one to one and the id does not name a single volume.
for (const [g, list] of imOfGroup) {
  const whole = list.filter((m) => !/-v\d+$/.test(m.im));
  if (list.length === 1 && whole.length === 1) {
    const rivals = claims.get(whole[0].im)!;
    const slug = whole[0].im.slice('source/'.length);
    const exact = rivals.filter((r) => r.vols[0].scan.book === slug);
    if (rivals.length === 1 || (exact.length === 1 && exact[0] === g)) whole[0].reuse = true;
  }
  matches.push(...list);
}
matches.push(...relatedOnly);

const recs: Rec[] = [];
const imEntries: { id: string; how: string; book?: string; lic: string; x: X }[] = [];
const usedIds = new Set<string>();
const report: { id: string; from: string; cat: string; lic: string; kind: string; indexed: boolean; vols: number; label: string }[] = [];

function buildX(g: Group): X {
  const vols: XVol[] = g.vols.map(({ v, scan }) => ({
    v, ...(scan.ia ? { ia: scan.ia } : {}), ...(scan.pg ? { pg: scan.pg } : {}),
    ...(scan.indexed && scan.folder ? { f: scan.folder, n: scan.text_pages ?? 0 } : {}),
    // One of several files of an item: the reader's address of a page names the file (docs/engineering/10, section 1).
    ...(isPart(scan) && scan.ia && scan.pdf ? { file: scan.pdf.replace(/\.pdf$/i, '') } : {}),
  }));
  const ia = [...new Set(vols.map((v) => v.ia).filter((x): x is string => Boolean(x)))];
  const indexed = vols.some((v) => v.f !== undefined);
  const x: X = { ...(ia.length ? { ia } : {}), vols, indexed };
  if (indexed) x.pages = vols.reduce((n, v) => n + (v.n ?? 0), 0);
  if (g.alt.length) x.alt = g.alt.map((s) => (isPart(s) ? { ia: s.ia, f: s.folder } : s.ia ? { ia: s.ia } : { f: s.folder }));
  return x;
}

function licenceOfGroup(g: Group): { cls: string; basis: string } {
  let cls = '';
  const bases = new Set<string>();
  for (const { scan } of g.vols) {
    const l = licenceOf(scan, licences);
    cls = cls === '' ? l.cls : stricter(cls, l.cls);
    bases.add(l.basis);
  }
  const all = [...bases];
  return { cls, basis: all.length > 2 ? `${all[0]} (and ${all.length - 1} other statements for other volumes)` : all.join(' | ') };
}

for (const g of [...groups].sort((a, b) => (scanKey(a.vols[0].scan) < scanKey(b.vols[0].scan) ? -1 : 1))) {
  const first = g.vols[0].scan;
  const cat = first.cat ?? 'harvest-list';
  // A title that is only the identifier of the scan ("158361engo") is not a title: the book gets no record.
  const ids = new Set(g.vols.flatMap((v) => [v.scan.ia, v.scan.book]).filter(Boolean).map((s) => String(s).toLowerCase()));
  if (!g.title || ids.has(g.title.toLowerCase())) { bump(`no usable title: ${cat}`); continue; }
  const lic = licenceOfGroup(g);
  const x = buildX(g);
  // One of several files of an item is known by its folder; the id of the record was given to the item.
  const keys = g.vols.flatMap((v) => (isPart(v.scan) && v.scan.ia ? [scanKey(v.scan), `ia:${v.scan.ia}`] : [scanKey(v.scan)]));
  const own = keys.some((k) => ownBefore.has(prevId.get(k) ?? ''));
  const reuse = (imOfGroup.get(g) ?? []).find((m) => m.reuse);
  if (reuse && own) {
    reuse.reuse = false;
    bump('islam.museum has the book too: the record of this museum stays, because texts cite it');
  }
  if (reuse?.reuse) {
    imEntries.push({ id: reuse.im, how: reuse.how, ...(g.from === 'harvest' ? { book: `${first.cat}/${first.book}` } : {}), lic: lic.cls, x });
    bump('islam.museum already has the book: its id is reused');
    report.push({ id: reuse.im, from: 'islam.museum', cat, lic: lic.cls, kind: imSources.get(reuse.im)!.kind, indexed: x.indexed === true, vols: g.vols.length, label: g.title });
    continue;
  }
  const related = [...(imOfGroup.get(g) ?? []), ...relatedOnly.filter((m) => m.group === g)].map((m) => m.im);
  if (related.length) x.im = [...new Set(related)].sort();
  x.basis = lic.basis;

  // The id: the one an earlier run gave to one of these volumes, else a new one from the title.
  const years = g.vols.map((v) => yearOf(v.scan)).filter((y): y is number => y !== undefined);
  const y0 = years.length ? Math.min(...years) : undefined;
  const y1 = years.length ? Math.max(...years) : undefined;
  let id = keys.map((k) => prevId.get(k)).find((p) => p && !usedIds.has(p) && !registry.has(p));
  if (id) registry.claim(id, []);
  else {
    // A family name is used only when it is plain Latin letters; a title is used only when it gives real words.
    const fam = g.from === 'list' ? '' : creatorKey(firstOf(g, creatorOf)).split(' ').slice(0, 2).join(' ');
    const family = /^[a-z][a-z ]*$/.test(fam) ? fam : '';
    const words = mainTitle(g.title).split(/\s+/).slice(0, 9).join(' ');
    const year = y0 !== undefined && y0 === y1 && !slugify(words).endsWith(String(y0)) ? String(y0) : '';
    const scanId = slugify(`${first.ia ? 'ia' : 'gutenberg'} ${first.ia ?? first.pg ?? ''}`);
    const real = /[a-z]{4}/.test(slugify(words));
    const candidates = g.from === 'harvest'
      ? [slugify(first.book!), slugify(`${first.book} scan`)]
      : real ? [slugify(`${family} ${words} ${year}`), slugify(`${family} ${words} ${year}`, 48) + '-' + scanId, scanId] : [scanId];
    id = registry.mint('source', candidates, []);
  }
  usedIds.add(id);

  const src: Src[] = [];
  const page = first.ia ? `https://archive.org/details/${encodeURIComponent(first.ia)}` : first.pg ? `https://www.gutenberg.org/ebooks/${first.pg}` : undefined;
  if (first.ia) src.push({ id: 'source/internet-archive', loc: first.ia, url: page });
  if (first.pg) src.push({ id: 'source/project-gutenberg', loc: first.pg, url: page });
  let sReg: number | undefined;
  if (g.from === 'harvest') { sReg = src.length; src.push({ id: 'source/islam-museum', note: "The harvest register of islam.museum's library names the title, the author and the edition of these scans." }); }
  const s0 = 0;
  const sMeta = g.from === 'harvest' ? sReg! : s0;

  const facts: Fact[] = [];
  const author = agreed(g, creatorOf) ?? firstAuthor(g);
  if (author) facts.push({ k: 'author', v: author, s: sMeta });
  if (y0 !== undefined) facts.push({ k: 'year', v: y0 === y1 ? y0 : `${y0}–${y1}`, s: sMeta });
  const publisher = agreed(g, (s) => s.ia_meta?.publisher ?? s.eg?.publisher ?? s.meta?.publisher ?? s.reg?.publisher);
  if (publisher) facts.push({ k: 'publisher', v: publisher, s: sMeta });
  const edition = agreed(g, (s) => s.reg?.edition);
  if (edition) facts.push({ k: 'edition', v: edition, s: sMeta });
  const langs: string[] = [];
  for (const { scan } of g.vols) {
    const codes = scan.list ? [scan.list.lang] : langCodes(scan.meta?.language ?? scan.ia_meta?.language ?? scan.reg?.language);
    for (const c of codes) if (!langs.includes(c)) langs.push(c);
  }
  if (langs.length) facts.push({ k: 'language', v: langs.join(', '), s: sMeta });
  facts.push({ k: 'volumes', v: g.vols.length, s: s0 });
  const counts = g.vols.map(({ scan }) => (scan.indexed ? scan.pages ?? undefined : scan.ia_meta?.imagecount ? Number(scan.ia_meta.imagecount) : undefined));
  if (counts.every((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0)) {
    facts.push({ k: 'pages', v: (counts as number[]).reduce((a, b) => a + b, 0), s: s0 });
  }
  const catalogue = g.from === 'list' ? cleanTitle(first.ia_meta?.title ?? first.eg?.title) : '';
  if (catalogue && titleKey(catalogue) !== titleKey(g.title)) facts.push({ k: 'catalogue title', v: catalogue, s: s0 });

  const names: Name[] = [];
  if (g.titleAr) names.push({ t: g.titleAr, lang: 'ar', s: sMeta });
  const label = g.title;
  const desc = g.from === 'list' && g.vols.length === 1 && tidy(first.list!.label) !== label ? first.list!.label : sourceNotes.get(id);
  const rec: Rec = {
    id, kind: g.kind, label, names, desc,
    ...(y0 !== undefined ? { start: { y: y0, p: 'year' as const } } : {}),
    ...(y1 !== undefined && y1 !== y0 ? { end: { y: y1, p: 'year' as const } } : {}),
    facts,
    ext: g.from === 'harvest' ? { book: `${first.cat}/${first.book}` } : first.ia ? { ia: first.ia } : { gutenberg: first.pg! },
    lic: lic.cls, page, x: x as Record<string, unknown>, src, prov: { by: BY, v: 1 }, imp: 3,
    ...(!hasLatin(label) && hasArabic(label) ? { flags: ['needs-english-name'] } : {}),
  };
  recs.push(rec);
  report.push({ id, from: g.from, cat, lic: lic.cls, kind: g.kind, indexed: x.indexed === true, vols: g.vols.length, label });
}

// The documents. One record for each; a document keeps the id of an earlier run.
for (const s of [...docScans].sort((a, b) => (a.doc < b.doc ? -1 : 1))) {
  const before = prevDoc.get(s.doc);
  let id: string;
  if (before && !usedIds.has(before) && !registry.has(before)) { id = before; registry.claim(id, []); }
  else id = registry.mint('source', documentSlugs(s), []);
  const rec = documentRecord(s, id, licences, BY);
  if (!rec) { bump('document without a public address or a label: no record'); continue; }
  usedIds.add(id);
  recs.push(rec);
  report.push({ id, from: 'documents', cat: s.cat, lic: rec.lic!, kind: rec.kind, indexed: s.indexed, vols: 1, label: rec.label });
}

const written = writeShards('source', 'library', recs);
mkdirSync(DERIVED, { recursive: true });
// Books of islam.museum whose scans carry no usable title: the volumes are written down by hand.
type ByHand = { id: string; book: string; vols: XVol[] };
for (const b of (JSON.parse(readFileSync(join(ROOT, 'schema', 'im-volumes.json'), 'utf8')) as { books: ByHand[] }).books) {
  if (imEntries.some((e) => e.id === b.id)) throw new Error(`schema/im-volumes.json: ${b.id} is found without help now; take it out of the list`);
  imEntries.push({ id: b.id, how: 'schema/im-volumes.json', book: b.book, lic: 'unknown', x: { vols: b.vols, indexed: true, pages: b.vols.reduce((n, v) => n + (v.n ?? 0), 0) } });
}
imEntries.sort((a, b) => (a.id < b.id ? -1 : 1));
writeFileSync(imFile, imEntries.map((e) => JSON.stringify(e)).join('\n') + (imEntries.length ? '\n' : ''));

// The report of the run, for the person who starts it. It is not in git.
const count = (f: (r: (typeof report)[number]) => string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const r of report) out[f(r)] = (out[f(r)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort());
};
const summary = {
  scans: scans.length, books: groups.length, documents: docScans.length, records_written: written, reused_from_islam_museum: imEntries.length,
  by_category: count((r) => r.cat), by_licence: count((r) => r.lic), by_kind: count((r) => r.kind),
  by_category_and_licence: count((r) => `${r.cat} | ${r.lic}`),
  indexed: report.filter((r) => r.indexed).length, not_indexed: report.filter((r) => !r.indexed).length,
  indexed_by_licence: Object.fromEntries(Object.entries(count((r) => (r.indexed ? r.lic : '-'))).filter(([k]) => k !== '-')),
  volumes_cited: report.reduce((n, r) => n + r.vols, 0),
  other_scans_of_the_same_volume: groups.reduce((n, g) => n + (g.title ? g.alt.length : 0), 0),
  stats,
  matches_with_islam_museum: matches.map((m) => ({ im: m.im, how: m.how, reused: m.reuse, book: m.group.title,
    scans: m.group.vols.map((v) => scanKey(v.scan)).slice(0, 3) })),
  no_title: groups.filter((g) => !g.title).map((g) => `${g.vols[0].scan.cat ?? 'harvest-list'}/${g.vols[0].scan.book ?? g.vols[0].scan.ia}`),
};
mkdirSync(join(WORK, 'library'), { recursive: true });
writeFileSync(join(WORK, 'library', 'report.json'), JSON.stringify(summary, null, 1) + '\n');
console.log(`source records written: ${written}; islam.museum ids reused: ${imEntries.length}; books with no usable title: ${summary.no_title.length}`);
console.log('by category', summary.by_category);
console.log('by licence class', summary.by_licence);
console.log('by kind', summary.by_kind);
console.log(`full text in the index: ${summary.indexed} books; not in the index: ${summary.not_indexed}`);
console.log(`matches with islam.museum's sources: ${matches.length} (${matches.filter((m) => m.reuse).length} reused)`);
console.log(`the full report is in ${join(WORK, 'library', 'report.json')}`);
// Keep the volume order check honest: a book's volumes are in the order of their labels.
for (const g of groups) for (let i = 1; i < g.vols.length; i++) if (compareVolumes(g.vols[i - 1].v, g.vols[i].v) > 0) throw new Error(`volumes out of order in ${g.title}`);
