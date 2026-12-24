import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { documentLicence, documentRecord, documentSlugs, isDocScan, LOCATOR, type DocScan } from '../tools/ingest/lib/documents.ts';
import { recordLine } from '../tools/ingest/lib/jsonl.ts';
import { isSlug } from '../tools/ingest/lib/slug.ts';
import { findBlocked } from '../tools/safety/blocked.ts';

const root = resolve(import.meta.dirname, '..');
const classes = JSON.parse(readFileSync(resolve(root, 'schema', 'licences.json'), 'utf8')).classes as Record<string, { copy: boolean }>;
const kinds = JSON.parse(readFileSync(resolve(root, 'schema', 'kinds.json'), 'utf8')).kinds as Record<string, Record<string, unknown>>;

const report: DocScan = {
  doc: 'crs-rl33003-2011-01-28', cat: 'egypt-modern', label: 'Egypt: Background and U.S. Relations (CRS report RL33003, 28 January 2011)',
  kind: 'document', year: 2011, body: 'Congressional Research Service', author: 'Jeremy M. Sharp', lang: 'en',
  covers: 'A report for the United States Congress.', slug: 'crs-rl33003-egypt-2011-01-28', how: 'pdf',
  url: 'https://www.everycrsreport.com/files/20110128_RL33003.pdf',
  licence: 'Congressional Research Service report: US government work (17 USC 105)', licence_from: 'harvest manifest',
  indexed: true, folder: 'egypt-modern/crs-rl33003-2011-01-28', pages: 32, text_pages: 32,
};

test('a line with `doc` is a document, a line of a book is not', () => {
  assert.equal(isDocScan(report), true);
  assert.equal(isDocScan({ ia: 'cu31924028717324', indexed: true }), false);
  assert.equal(isDocScan({ doc: '' }), false);
});

test('the record of a document: address, licence, one volume in the index', () => {
  const rec = documentRecord(report, 'source/crs-rl33003-egypt-2011-01-28', classes, 'ingest/library')!;
  assert.equal(rec.kind, 'document');
  assert.ok(kinds.source[rec.kind], 'the kind is a kind of source');
  assert.equal(rec.label, report.label);
  assert.equal(rec.desc, report.covers);
  assert.deepEqual(rec.start, { y: 2011, p: 'year' });
  assert.equal(rec.end, undefined);
  assert.equal(rec.lic, 'pd');
  // The address of the record is the public address of the harvest, never a file of the drive.
  assert.equal(rec.page, report.url);
  assert.deepEqual(rec.src, [{ id: rec.id, url: report.url }]);
  assert.deepEqual(rec.ext, { doc: 'crs-rl33003-2011-01-28' });
  const x = rec.x as { vols: { v: string; f?: string; n?: number }[]; indexed: boolean; pages: number; locator: string; basis: string };
  assert.deepEqual(x.vols, [{ v: '1', f: 'egypt-modern/crs-rl33003-2011-01-28', n: 32 }]);
  assert.equal(x.indexed, true);
  assert.equal(x.pages, 32);
  assert.equal(x.locator, LOCATOR.pdf);
  assert.equal(x.basis, 'harvest manifest: Congressional Research Service report: US government work (17 USC 105)');
  assert.deepEqual(rec.facts!.map((f) => [f.k, f.v, f.s]), [
    ['author', 'Jeremy M. Sharp', 0], ['year', 2011, 0], ['publisher', 'Congressional Research Service', 0], ['language', 'en', 0], ['pages', 32, 0],
  ]);
  assert.deepEqual(rec.prov, { by: 'ingest/library', v: 1 });
  // The line is in the canonical form that the check `schema` asks for.
  assert.equal(recordLine(JSON.parse(recordLine(rec))), recordLine(rec));
});

test('a document that is not in the index yet is a record without a folder', () => {
  const rec = documentRecord({ ...report, indexed: false, folder: undefined, pages: undefined, text_pages: undefined }, 'source/x', classes, 'ingest/library')!;
  const x = rec.x as { vols: unknown[]; indexed: boolean; pages?: number };
  assert.deepEqual(x.vols, [{ v: '1' }]);
  assert.equal(x.indexed, false);
  assert.equal(x.pages, undefined);
  assert.equal(rec.facts!.some((f) => f.k === 'pages'), false);
});

test('a document without a public address or a label gets no record', () => {
  assert.equal(documentRecord({ ...report, url: undefined }, 'source/x', classes, 'ingest/library'), undefined);
  assert.equal(documentRecord({ ...report, url: '/Volumes/LaCie/egypt-museum-raw/modern/crs/rl33003-20110128.pdf' }, 'source/x', classes, 'ingest/library'), undefined);
  assert.equal(documentRecord({ ...report, label: '' }, 'source/x', classes, 'ingest/library'), undefined);
});

test('years of a document that covers several years; a volume of printed pages states no page count', () => {
  const rec = documentRecord({ ...report, how: 'frus', year: 1952, year_end: 1954, pages: 2651 }, 'source/x', classes, 'ingest/library')!;
  assert.deepEqual(rec.start, { y: 1952, p: 'year' });
  assert.deepEqual(rec.end, { y: 1954, p: 'year' });
  assert.equal(rec.facts!.find((f) => f.k === 'year')!.v, '1952–1954');
  assert.equal(rec.facts!.some((f) => f.k === 'pages'), false);
  assert.equal((rec.x as { locator: string }).locator, LOCATOR.frus);
});

test('the licence class is read from the sentence of the harvest; an unknown sentence is not copied', () => {
  const cls = (licence: string | undefined) => documentLicence({ ...report, licence }, classes).cls;
  assert.equal(cls('OGL'), 'ogl');
  assert.equal(cls('PD'), 'pd');
  assert.equal(cls('gov-work'), 'pd');
  assert.equal(cls('CC0 1.0 (US Department of State, Office of the Historian; LICENSE.md checked 23 Dec 2026)'), 'cc0');
  assert.equal(cls('CC BY 4.0 (PLOS ONE)'), 'cc-by');
  assert.equal(cls('Historic Hansard (UK Parliament); read and cite'), 'read-only');
  assert.equal(cls('Parliamentary copyright, Open Parliament Licence v3.0'), 'ogl');
  assert.equal(cls('Official document, excluded from protection by Egyptian Law 82/2002 Art. 141'), 'official');
  assert.equal(cls('UN official record: the UN does not seek copyright (ST/AI/189/Add.9/Rev.2)'), 'unknown');
  assert.equal(cls(undefined), 'unknown');
  assert.equal(classes.unknown.copy, false);
  assert.equal(classes['read-only'].copy, false);
});

test('the slugs to try: the one of the list, then the label, then the key', () => {
  const slugs = documentSlugs(report);
  assert.equal(slugs[0], 'crs-rl33003-egypt-2011-01-28');
  assert.equal(slugs.at(-1), 'crs-rl33003-2011-01-28');
  for (const s of slugs) assert.ok(isSlug(s), s);
  assert.deepEqual(documentSlugs({ ...report, slug: 'Not a slug' })[0], 'egypt-background-and-u-s-relations-crs-report-rl33003-28-january-2011-2011');
});

test('the list: a document has a label, a slug and a description, or a reason why it has no record', () => {
  const docs = JSON.parse(readFileSync(resolve(root, 'tools', 'library', 'modern-documents.json'), 'utf8')).documents as Record<string, unknown>[];
  const slugs = new Set<string>();
  for (const d of docs) {
    const key = String(d.key);
    if (d.label === undefined) {
      assert.equal(typeof d.no_record, 'string', `${key}: no label and no reason`);
      assert.equal(d.slug, undefined, key);
      continue;
    }
    assert.equal(d.no_record, undefined, key);
    assert.ok(isSlug(String(d.slug)), `${key}: ${d.slug}`);
    assert.equal(slugs.has(String(d.slug)), false, `${d.slug} twice`);
    slugs.add(String(d.slug));
    assert.ok(kinds.source[String(d.kind)], `${key}: ${d.kind}`);
    assert.ok(String(d.covers ?? '').length > 20, `${key}: what does it cover?`);
    for (const k of ['label', 'name_ar', 'covers', 'body', 'author', 'slug']) assert.deepEqual(findBlocked(String(d[k] ?? '')), [], `${key}: ${k}`);
  }
});

// tools/library/modern-text.py reads the documents on modern Egypt into pages. Its unit tests cover the rules that
// need no file of the harvest: which documents of a FRUS volume are taken, the printed page of a text, the columns
// of a Hansard page, and the list of documents itself.
test('the text tool for the documents on modern Egypt passes its unit tests', () => {
  const run = spawnSync('python3', ['tests/library/test_modern_text.py'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.error, undefined, 'python3 must be on the path');
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
});
