// The sign records (tools/ingest/lib/signs.ts): the reader of Unikemet.txt and the record of one sign.
// The values come from tests/fixtures/signs/unikemet-sample.txt, an excerpt of the source file.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { recordLine } from '../tools/ingest/lib/jsonl.ts';
import { isSlug } from '../tools/ingest/lib/slug.ts';
import {
  BASIC_FIRST, BASIC_LAST, categoryOf, categoryOrder, codePointLabel, parseUnikemet, shortCode, signRecord, signSlug,
} from '../tools/ingest/lib/signs.ts';

const SAMPLE = readFileSync(new URL('./fixtures/signs/unikemet-sample.txt', import.meta.url), 'utf8');
const SOURCE = { url: 'https://www.unicode.org/Public/UCD/latest/ucd/Unikemet.txt', at: '2026-12', file: 'Unikemet-18.0.0.txt', date: '2026-05-19' };

test('parseUnikemet reads the name of the file, its date and the values of each sign', () => {
  const file = parseUnikemet(SAMPLE);
  assert.equal(file.name, 'Unikemet-18.0.0.txt');
  assert.equal(file.date, '2026-05-19');
  assert.equal(file.signs.size, 8);
  assert.deepEqual(Object.keys(file.signs.get(0x13000)!), ['kEH_Cat', 'kEH_Core', 'kEH_Desc', 'kEH_Func', 'kEH_UniK', 'kEH_JSesh', 'kEH_HG', 'kEH_IFAO']);
  assert.equal(file.signs.get(0x1318e)!.kEH_FVal, 'km');
  assert.equal(file.signs.get(0x1316b)!.kEH_Desc, undefined);
});

test('parseUnikemet reads lines that end in a carriage return and skips empty lines', () => {
  const file = parseUnikemet('# Unikemet-1.0.0.txt\r\n# Date: 2020-01-02\r\n\r\nU+13000\tkEH_UniK\tA001\r\n');
  assert.equal(file.name, 'Unikemet-1.0.0.txt');
  assert.equal(file.date, '2020-01-02');
  assert.deepEqual(file.signs.get(0x13000), { kEH_UniK: 'A001' });
});

test('parseUnikemet stops at a line that is not a code point, a tag and a value', () => {
  assert.throws(() => parseUnikemet('U+13000\tkEH_UniK'), /is not "U\+xxxxx, tag, value"/);
  assert.throws(() => parseUnikemet('13000\tkEH_UniK\tA001'), /is not "U\+xxxxx, tag, value"/);
  assert.throws(() => parseUnikemet('U+13000\tname\tA001'), /is not "U\+xxxxx, tag, value"/);
});

test('parseUnikemet stops when a sign has one tag twice', () => {
  assert.throws(() => parseUnikemet('U+13000\tkEH_UniK\tA001\nU+13000\tkEH_UniK\tA002'), /has the tag kEH_UniK twice/);
});

test('shortCode removes the padding zeros and writes the category AA as Aa', () => {
  assert.equal(shortCode('A001'), 'A1');
  assert.equal(shortCode('A005A'), 'A5A');
  assert.equal(shortCode('AA001'), 'Aa1');
  assert.equal(shortCode('NL001'), 'NL1');
  assert.equal(shortCode('Z015I'), 'Z15I');
  assert.equal(shortCode('D054'), 'D54');
  assert.throws(() => shortCode('A1'), /not a catalogue value/);
  assert.throws(() => shortCode('A-01-001'), /not a catalogue value/);
});

test('categoryOf gives the letters before the number', () => {
  assert.equal(categoryOf('A1'), 'A');
  assert.equal(categoryOf('Aa1'), 'Aa');
  assert.equal(categoryOf('NL5A'), 'NL');
  assert.equal(categoryOf('NU22A'), 'NU');
  assert.equal(categoryOf('Z15I'), 'Z');
  assert.throws(() => categoryOf('15'), /not a sign code/);
});

test('signSlug is a legal slug for every code of the sample', () => {
  const file = parseUnikemet(SAMPLE);
  for (const values of file.signs.values()) assert.ok(isSlug(signSlug(shortCode(values.kEH_UniK))), values.kEH_UniK);
  assert.equal(signSlug('Aa1'), 'aa1');
  assert.equal(signSlug('NL1'), 'nl1');
});

test('codePointLabel writes the code point as Unicode does', () => {
  assert.equal(codePointLabel(0x13000), 'U+13000');
  assert.equal(codePointLabel(0x1340d), 'U+1340D');
  assert.equal(codePointLabel(0x41), 'U+0041');
  assert.equal(BASIC_LAST - BASIC_FIRST + 1, 1072);
});

test('categoryOrder follows the first sign of each category in the block', () => {
  assert.deepEqual(categoryOrder([
    { cat: 'Aa', cp: 0x1340d }, { cat: 'A', cp: 0x13005 }, { cat: 'NL', cp: 0x13220 }, { cat: 'A', cp: 0x13000 }, { cat: 'I', cp: 0x1318e },
  ]), ['A', 'I', 'NL', 'Aa']);
});

test('signRecord holds the sign, its code and only the values of the file', () => {
  const file = parseUnikemet(SAMPLE);
  const rec = signRecord(0x1318e, file.signs.get(0x1318e)!, 'sign/i6', SOURCE);
  assert.equal(rec.id, 'sign/i6');
  assert.equal(rec.kind, 'hieroglyph');
  assert.equal(rec.label, 'I6');
  assert.deepEqual(rec.names, [{ t: String.fromCodePoint(0x1318e), lang: 'egy', s: 0 }]);
  assert.equal(rec.desc, file.signs.get(0x1318e)!.kEH_Desc);
  assert.deepEqual(rec.facts, [
    { k: 'code point', v: 'U+1318E', s: 0 },
    { k: 'function', v: 'Phonemogram', s: 0 },
    { k: 'phonetic value', v: 'km', s: 0 },
    { k: 'catalogue value of Unicode', v: 'I-04-008', s: 0 },
    { k: 'code in JSesh', v: 'I6', s: 0 },
  ]);
  assert.deepEqual(rec.x, { cp: '1318E', cat: 'I', unik: 'I006', core: 'C', ds: 0 });
  assert.deepEqual(rec.src, [{
    id: 'source/unikemet', loc: 'U+1318E in Unikemet-18.0.0.txt of 2026-05-19',
    url: 'https://www.unicode.org/Public/UCD/latest/ucd/Unikemet.txt', at: '2026-12',
  }]);
  assert.equal(rec.lic, 'open-attribution');
  assert.deepEqual(rec.prov, { by: 'ingest/signs', v: 1 });
});

test('signRecord gives no description and no value to a sign that has none in the file', () => {
  const file = parseUnikemet(SAMPLE);
  const rec = signRecord(0x1316b, file.signs.get(0x1316b)!, 'sign/g37a', SOURCE);
  assert.equal(rec.label, 'G37A');
  assert.equal(rec.desc, undefined);
  assert.deepEqual(rec.facts!.map((f) => f.k), ['code point', 'catalogue value of Unicode']);
  assert.deepEqual(rec.x, { cp: '1316B', cat: 'G', unik: 'G037A', core: 'L', alt: '1316A' });
});

test('signRecord keeps the marks "no mirror" and "no rotation"', () => {
  const file = parseUnikemet(SAMPLE);
  assert.equal(signRecord(0x130bb, file.signs.get(0x130bb)!, 'sign/d54', SOURCE).x!.noMirror, true);
  const z = signRecord(0x13403, file.signs.get(0x13403)!, 'sign/z15i', SOURCE);
  assert.equal(z.x!.noRotate, true);
  assert.equal(z.x!.noMirror, undefined);
});

test('signRecord stops when the file has no catalogue value for the sign', () => {
  assert.throws(() => signRecord(0x13000, { kEH_Cat: 'A-01-001' }, 'sign/a1', SOURCE), /no kEH_UniK for U\+13000/);
});

test('a sign record has one canonical line, the same each time', () => {
  const file = parseUnikemet(SAMPLE);
  const one = recordLine(signRecord(0x1340d, file.signs.get(0x1340d)!, 'sign/aa1', SOURCE));
  const two = recordLine(signRecord(0x1340d, file.signs.get(0x1340d)!, 'sign/aa1', SOURCE));
  assert.equal(one, two);
  assert.equal(JSON.parse(one).label, 'Aa1');
});

// ---- The generator: the page of one sign and the list of signs -----------------------------------------------
import { Notes } from '../site/lib/prose.ts';
import { usersOf } from '../site/lib/royal.ts';
import type { R, Store } from '../site/lib/store.ts';
import { categoryTitle, recordExtras, signBeside, signHead, signUsers, USES_CAP } from '../site/templates/signs.ts';

const asR = (cp: number, id: string): R => {
  const file = parseUnikemet(SAMPLE);
  const rec = signRecord(cp, file.signs.get(cp)!, id, SOURCE);
  return { ...rec, cls: 'sign', slug: id.slice(5), url: `/${id}/`, sort: rec.label.toLowerCase(), inb: [] } as unknown as R;
};

test('the head of a sign page draws the sign large and names its category and its code point', () => {
  const html = String(signHead(asR(0x1340d, 'sign/aa1')));
  assert.ok(html.includes('<span class="hiero hiero-xl" lang="egy" role="img" aria-label="The hieroglyph Aa1">'));
  assert.ok(html.includes(String.fromCodePoint(0x1340d)));
  assert.ok(html.includes('<a href="/writing/signs/#cat-aa">Category Aa: Unclassified</a>'));
  assert.ok(html.includes('U+1340D'));
  assert.ok(!/\sstyle=/.test(html));
});

test('the style sheet knows the number of signs of each category, so a category off the screen gets nearly its real height', () => {
  const dir = new URL('../data/sign/', import.meta.url), n = new Map<string, number>();
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.jsonl') || f.startsWith('.')) continue;
    for (const line of readFileSync(new URL(f, dir), 'utf8').split('\n')) {
      if (!line) continue;
      const cat = String(JSON.parse(line).x.cat).toLowerCase();
      n.set(cat, (n.get(cat) ?? 0) + 1);
    }
  }
  const css = readFileSync(new URL('../site/styles/sign-list.css', import.meta.url), 'utf8');
  const said = new Map([...css.matchAll(/#cat-([a-z]+) \{ --n: (\d+); \}/g)].map((m) => [m[1]!, Number(m[2])] as const));
  assert.deepEqual([...said].sort(), [...n].sort());
});

test('every category of the sign list has a name', () => {
  for (const cat of new Set([...parseUnikemet(SAMPLE).signs.keys()].map((cp) => String(asR(cp, `sign/${cp}`).x?.cat)))) assert.match(categoryTitle(cat), /^Category [A-Z][A-Za-z]?: \S/, cat);
});

test('a sign page lists the rulers whose names use the sign, and the signs beside it', () => {
  const signs = [asR(0x13000, 'sign/a1'), asR(0x13005, 'sign/a5a'), asR(0x1318e, 'sign/i6')];
  // The rulers of the sign I6, as the names file gives them; three of them are records of this small store.
  const ids = usersOf(0x1318e);
  assert.ok(ids.length >= 1);
  const rulers = ids.slice(0, 3).map((id, i) => ({ id, cls: 'person', label: id, url: `/${id}/`, sort: id, inb: [], src: [], ty: -i }) as unknown as R);
  const store = { byId: new Map<string, R>([...signs, ...rulers].map((r) => [r.id, r])), byClass: new Map([['sign', signs]]) } as unknown as Store;
  const users = signUsers(store, signs[2]);
  assert.deepEqual(users.map((r) => r.id).sort(), rulers.map((r) => r.id).sort());
  // In the order of time: the earliest first.
  assert.deepEqual(users.map((r) => r.ty), users.map((r) => r.ty).slice().sort((a, b) => a! - b!));
  const extra = recordExtras(store, signs[2], new Notes());
  assert.equal(extra.head, '');
  assert.ok(String(extra.top).includes('aria-label="The hieroglyph I6"'));
  assert.deepEqual(extra.groups.map((g) => [g.key, g.cap, g.list.length]), [['in-names', USES_CAP, rulers.length]]);
  // A sign that no name uses has no group.
  assert.deepEqual(recordExtras(store, signs[1], new Notes()).groups, []);
  // The signs beside it, by code point: the first sign has only a sign after it.
  const first = String(signBeside(store, signs[0]));
  assert.ok(first.includes('href="/sign/a5a/" rel="next"') && !first.includes('rel="prev"'));
  const last = String(signBeside(store, signs[2]));
  assert.ok(last.includes('href="/sign/a5a/" rel="prev"') && !last.includes('rel="next"'));
  assert.ok(last.includes(`<span class="hiero" lang="egy" aria-hidden="true">${String.fromCodePoint(0x13005)}</span>`));
});
