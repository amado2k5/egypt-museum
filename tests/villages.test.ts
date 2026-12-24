// The history of the villages: the tools that read the dictionary, the facts in the records, and the section of the page.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { Notes } from '../site/lib/prose.ts';
import { scanAddress, volumeAndPage, type ScanVolume } from '../site/lib/scan.ts';
import type { R, Store } from '../site/lib/store.ts';
import { namesOf } from '../site/lib/search.ts';
import { arabicName } from '../site/templates/parts.ts';
import { chapterOfYear, movedNote, villageSection } from '../site/templates/village.ts';
import type { Rec } from '../tools/ingest/lib/types.ts';
import { addVillageBook, addVillageCounts, addVillageEvents, addVillageGone, addVillageHistory, addVillageLand, CENSUS, districtOf1888, KHITAT, RAMZI, TUHFA, unitTables, villageProblems, witnessOf, type UnitTables } from '../tools/ingest/lib/villages.ts';

const root = resolve(import.meta.dirname, '..');

// The tools need Python 3 and nothing else for their tests.
test('the tools that read the books of the villages pass their unit tests', () => {
  for (const file of ['test_ramzi.py', 'test_tuhfa.py', 'test_census.py', 'test_khitat.py', 'test_ramzi_lost.py']) {
    const run = spawnSync('python3', [`tests/library/${file}`], { cwd: root, encoding: 'utf8' });
    assert.equal(run.error, undefined, 'python3 must be on the path');
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  }
});

const VOLS: ScanVolume[] = [{ v: '1', ia: 'item', file: '01- الأول' }, { v: '2', ia: 'item', file: '02- a (b)' }];

test('the address of a scan page counts leaves from 0 and names the file of an item with several', () => {
  assert.deepEqual(volumeAndPage('v.2 p.100'), { v: '2', page: 100 });
  assert.equal(volumeAndPage('p. 100'), null);
  assert.equal(volumeAndPage(undefined), null);
  assert.equal(scanAddress(VOLS, 'v.2 p.100'), 'https://archive.org/details/item/02-%20a%20(b)/page/n99');
  assert.equal(scanAddress([{ v: '1', ia: 'alone' }], 'v.1 p.1'), 'https://archive.org/details/alone/page/n0');
  assert.equal(scanAddress([{ v: '1', ia: 'item' }, { v: '2', ia: 'item' }], 'v.2 p.100'), undefined, 'the file is not known, so there is no address');
  assert.equal(scanAddress(VOLS, 'v.3 p.1'), undefined);
  assert.equal(scanAddress(undefined, 'v.1 p.1'), undefined);
});

test('the dictionary of the villages has a file for each of its five volumes', () => {
  const line = readFileSync(join(root, 'data/source/library-00.jsonl'), 'utf8').split('\n').find((l) => l.includes(`"id":"${RAMZI}"`))!;
  const vols = JSON.parse(line).x.vols as ScanVolume[];
  assert.deepEqual(vols.map((v) => v.v), ['1', '2', '3', '4', '5']);
  assert.ok(vols.every((v) => v.ia && v.file));
  // The page that was opened in the reader on 24 December 2026.
  const page = scanAddress(vols, 'v.2 p.100')!;
  assert.match(decodeURIComponent(page), /^https:\/\/archive\.org\/details\/RMZ1994AR-5\/02- القاموس الجغرافي للبلاد المصرية -الجزء الثاني\/page\/n99$/);
});

test('a witness with a year in its id carries the year', () => {
  const { witnesses } = unitTables();
  assert.equal(witnessOf('tuhfa', witnesses)?.ah, 883);
  assert.equal(witnessOf('tari-1228', witnesses)?.ah, 1228);
  assert.equal(witnessOf('table-1880', witnesses)?.ce, 1880);
  assert.equal(witnessOf('tuhfa-900', witnesses), undefined, 'only a kind of register that has many years');
  assert.equal(witnessOf('nothing', witnesses), undefined);
});

const TABLES: UnitTables = {
  provinces: { sharqiyya: { ar: 'الشرقية', en: 'al-Sharqiyya' }, 'of-1945-qalyubia': { ar: 'القليوبية', en: 'Qalyubia' } },
  districts: { 'قليوب': { en: 'Qalyub', of: 'of-1945-qalyubia', id: 'place/qalyub-markaz' }, 'طوخ': { en: 'Toukh', of: 'of-1945-qalyubia' } },
  districts1888: { 'الخانقاه': { en: 'El Khanka', of: 'of-1945-qalyubia', id: 'place/khanka' } },
  witnesses: unitTables().witnesses,
};
const village = (id: string, names: Rec['names']): Rec => ({ id, kind: 'village', label: id, names, src: [{ id: 'source/list' }], prov: { by: 'x', v: 1 } }) as unknown as Rec;

test('the facts of a village go to its record, each with its page, and change nothing that was there', () => {
  const a = village('place/a', [{ t: 'أبو الغيط', lang: 'ar', s: 0 }, { t: 'ججهور', lang: 'ar', type: 'variant', s: 0 }]);
  const b = village('place/b', [{ t: 'سندبيس', lang: 'ar', s: 0 }]);
  const stats: Record<string, number> = {};
  addVillageHistory([a, b], stats, [
    { id: 'place/a', v: 2, p: 100, old: [{ t: 'ججهور', w: ['ibn-mammati'], p: 101 }, { t: 'ابو الغيط', w: ['tuhfa'], p: 100 }, { t: 'الغيط', w: [], p: 100, inf: true }],
      units: [{ u: 'sharqiyya', w: ['ibn-mammati'], p: 100 }, { m: 'طوخ', until: 1938, p: 101 }, { m: 'قليوب', of: 'القليوبية', y: 1938, p: 101 }], origin: { of: 'سندبيس', id: 'place/b', ah: 1228, p: 100 } },
    { id: 'place/gone', v: 2, p: 5, units: [] },
  ], TABLES);
  assert.deepEqual(a.src.map((s) => s.loc), [undefined, 'v.2 p.100', 'v.2 p.101']);
  assert.deepEqual(a.names, [{ t: 'أبو الغيط', lang: 'ar', s: 0 }, { t: 'ججهور', lang: 'ar', type: 'old', w: ['ibn-mammati'], s: 2 }, { t: 'الغيط', lang: 'ar', type: 'old', inf: true, s: 1 }],
    'the variant became the older name; the name of today is no older name');
  assert.deepEqual(a.x, { units: [{ u: 'sharqiyya', w: ['ibn-mammati'], s: 1 }, { m: 'طوخ', u: 'of-1945-qalyubia', until: 1938, s: 2 }, { m: 'قليوب', u: 'of-1945-qalyubia', from: 1938, s: 2 }],
    origin: { of: 'سندبيس', ah: 1228, id: 'place/b', s: 1 } });
  assert.equal(b.x, undefined);
  assert.equal(stats['village history: the place of a line does not exist any more'], 1);
  assert.deepEqual(villageProblems(a, TABLES, new Set(['place/a', 'place/b'])), []);
  assert.throws(() => addVillageHistory([b], {}, [{ id: 'place/b', v: 2, p: 1, units: [{ m: 'بنها', y: 1945, p: 1 }] }], TABLES), /not in schema\/units\.json/);
});

test('the land of the register and the counts of the censuses go to the record with their pages', () => {
  const a = village('place/a', []);
  const stats: Record<string, number> = {};
  addVillageLand([a], stats, [{ id: 'place/a', p: 22, u: 'qalyubiyya', feddan: 7134, dinar: 41000, t: 'ناى وطنان' }, { id: 'place/gone', p: 3, u: 'x', feddan: 1 }, { id: 'place/a', p: 9, u: 'x' }]);
  addVillageCounts([a], stats, [{ id: 'place/a', p: 481, y: 1907, n: 2888, m: 1480, f: 1408 }, { id: 'place/a', p: 30, y: 1897, n: 2000, m: 1000, f: 1000, t: 'ناى وكفرها' }]);
  assert.deepEqual(a.x, { land: [{ w: 'tuhfa', t: 'ناى وطنان', feddan: 7134, dinar: 41000, s: 1 }], pop: [{ y: 1897, n: 2000, m: 1000, f: 1000, t: 'ناى وكفرها', s: 3 }, { y: 1907, n: 2888, m: 1480, f: 1408, s: 2 }] });
  assert.deepEqual(a.src.slice(1).map((s) => [s.id, s.loc]), [[TUHFA, 'v.1 p.22'], [CENSUS[1907], 'v.1 p.481'], [CENSUS[1897], 'v.1 p.30']]);
  assert.equal(stats['village land: no number'], 1);
  assert.deepEqual(villageProblems(a, TABLES, new Set(['place/a'])), []);
});

test('the entry in the Khitat goes to the record with its part, its page and what it names', () => {
  const [a, b] = [village('place/a', []), village('place/b', [])];
  const stats: Record<string, number> = {};
  addVillageBook([a, b], stats, [{ id: 'place/a', part: 12, p: 343, u: 'القليوبية', m: 'الخانقاه' }, { id: 'place/b', part: 16, p: 61 }, { id: 'place/gone', part: 8, p: 400 }], TABLES);
  assert.deepEqual(a.x, { told: [{ part: 12, u: 'of-1945-qalyubia', m: 'الخانقاه', s: 1 }] });
  assert.deepEqual(a.src[1], { id: KHITAT[12].src, loc: 'v.1 p.343', at: a.src[1].at });
  assert.deepEqual(b.x, { told: [{ part: 16, s: 1 }] });
  assert.equal(stats['village book: the place of a line does not exist any more'], 1);
  assert.deepEqual([a, b].flatMap((r) => villageProblems(r, TABLES, new Set(['place/a', 'place/b']))), []);
  assert.throws(() => addVillageBook([b], {}, [{ id: 'place/b', part: 8, p: 400, u: 'السودان' }], TABLES), /not in schema\/units\.json/);
});

test('the event behind a name goes to the record with the page of the dictionary', () => {
  const a = village('place/a', []);
  const stats: Record<string, number> = {};
  addVillageEvents([a], stats, [{ id: 'place/a', v: 3, p: 291, t: 'It is named after a sultan.' }, { id: 'place/gone', v: 3, p: 1, t: 'It is gone.' }]);
  assert.deepEqual(a.x, { event: [{ t: 'It is named after a sultan.', s: 1 }] });
  assert.deepEqual([a.src[1].id, a.src[1].loc], [RAMZI, 'v.3 p.291']);
  assert.deepEqual(stats, { 'village event: places': 1, 'village event: the place of a line does not exist any more': 1 });
  assert.deepEqual(villageProblems(a, TABLES, new Set(['place/a'])), []);
});

test('each sentence of the file of events has a page inside the entry of its village', () => {
  const read = <T>(name: string): T[] => readFileSync(join(root, 'derived/gazetteer', name), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as T);
  const entries = new Map(read<{ id: string; v: number; p: number }>('ramzi.jsonl').map((l) => [l.id, l]));
  const lines = read<{ id: string; v: number; p: number; t: string }>('ramzi-events.jsonl');
  assert.ok(lines.length > 500);
  assert.equal(new Set(lines.map((l) => l.id)).size, lines.length, 'one line for a village');
  for (const l of lines) {
    const e = entries.get(l.id);
    assert.ok(e && e.v === l.v && l.p >= e.p && l.p <= e.p + 6, `${l.id}: page ${l.p} of part ${l.v} is not in its entry (${JSON.stringify(e && [e.v, e.p])})`);
    for (const [, ah, ce] of l.t.matchAll(/(\d+) AH(?: \((\d+)[^)]*\))?/g)) assert.ok(Math.abs(Number(ce) - (Number(ah) * 0.970224 + 621.57)) < 1.5, `${l.id}: ${ah} AH stands without its year of the common era, or with a wrong one`);
  }
  // The two that the review of the content asked for.
  const of = (id: string) => lines.find((l) => l.id === id)!;
  assert.deepEqual([of('place/el-dhahriyah-markaz-itay-el-barud').v, of('place/el-dhahriyah-markaz-itay-el-barud').p], [3, 291]);
  assert.deepEqual([of('place/katamet-el-ghaba').v, of('place/katamet-el-ghaba').p], [3, 149]);
});

test('a lost place goes to the village on whose land it lay, and never twice', () => {
  const a = village('place/a', [{ t: 'كفر حجازى', lang: 'ar', s: 0 }, { t: 'أم عيسى', lang: 'ar', type: 'old', s: 0 }]);
  const stats: Record<string, number> = {};
  addVillageGone([a], stats, [
    { id: 'place/a', p: 100, t: 'الربيطة', units: [{ u: 'sharqiyya', w: ['tuhfa'] }], w: ['irshad'], now: 'عزبة شاكر' },
    { id: 'place/a', p: 101, t: 'سنجيد' },
    { id: 'place/a', p: 102, t: 'ام عيسى' },
    { id: 'place/gone', p: 5, t: 'x' },
  ]);
  assert.deepEqual((a.x as { gone: unknown }).gone, [{ t: 'الربيطة', units: [{ u: 'sharqiyya', w: ['tuhfa'] }], w: ['irshad'], now: 'عزبة شاكر', s: 1 }, { t: 'سنجيد', s: 2 }]);
  assert.deepEqual(a.src.slice(1).map((s) => [s.id, s.loc]), [[RAMZI, 'v.1 p.100'], [RAMZI, 'v.1 p.101']]);
  assert.equal(stats['village lost: left out: an older name of the village itself'], 1);
  assert.equal(stats['village lost: places'], 2);
  assert.equal(stats['village lost: villages'], 1);
  assert.deepEqual(villageProblems(a, TABLES, new Set(['place/a'])), []);
  const names = namesOf({ ...a, cls: 'place', url: '/place/a/' } as unknown as R);
  assert.ok(names.includes('سنجيد'), 'the search finds the village by the lost place');
});

test('each part of the Khitat has a scan in the library, and the tables know every district of the derived file', () => {
  const library = readFileSync(join(root, 'data/source/library-00.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Rec);
  for (const part of Object.values(KHITAT)) {
    const rec = library.find((r) => r.id === part.src);
    assert.equal((rec?.x?.vols as ScanVolume[] | undefined)?.length, 1, `${part.src} must be one volume, because its pages are "v.1 p.<page>"`);
  }
  const tables = unitTables();
  const lines = readFileSync(join(root, 'derived/gazetteer/khitat.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { id: string; part: number; p: number; m?: string });
  assert.equal(new Set(lines.map((l) => l.id)).size, lines.length, 'one entry for one place');
  for (const l of lines) {
    assert.ok(l.p >= KHITAT[l.part].from && l.p <= KHITAT[l.part].to, `${l.id}: page ${l.p} is not in part ${l.part}`);
    if (l.m) assert.ok(districtOf1888(l.m, tables), `${l.id}: ${l.m}`);
  }
  for (const [ar, d] of Object.entries(tables.districts1888)) assert.ok(tables.provinces[d.of] && lines.some((l) => l.m === ar), `${ar} has no province or no village`);
});

test('the check finds each kind of wrong fact', () => {
  const ids = new Set(['place/a']);
  const wrong = (x: Record<string, unknown>, names: Rec['names'] = []) => villageProblems({ ...village('place/a', names), x } as Rec, TABLES, ids);
  assert.match(wrong({ units: [{ u: 'nowhere', w: ['tuhfa'], s: 0 }] })[0], /province "nowhere"/);
  assert.match(wrong({ units: [{ u: 'sharqiyya', w: ['no-book'], s: 0 }] })[0], /witness "no-book"/);
  assert.match(wrong({ units: [{ u: 'sharqiyya', w: ['tuhfa'], y: 1945, s: 0 }] })[0], /either witnesses/);
  assert.match(wrong({ units: [{ u: 'of-1945-qalyubia', m: 'قليوب', s: 0 }] })[0], /either witnesses/);
  assert.match(wrong({ units: [{ u: 'of-1945-qalyubia', m: 'بنها', y: 1945, s: 0 }] })[0], /district "بنها"/);
  assert.match(wrong({ origin: { of: 'x', id: 'place/none', s: 0 } })[0], /does not exist/);
  assert.match(wrong({ origin: { of: 'x', id: 'place/a', s: 0 } })[0], /the record itself/);
  assert.match(wrong({ origin: { of: 'x', ah: 1228, ce: 1813, s: 0 } })[0], /more than one date/);
  assert.match(wrong({ origin: { s: 0 } })[0], /neither/);
  assert.match(wrong({ origin: { ah: 1228, s: 4 } })[0], /source 4/);
  assert.match(wrong({ event: [{ t: 'It has no full stop', s: 9 }] })[0], /full stop/);
  assert.match(wrong({ event: [{ t: 'It names a source {cite:x}.', s: 9 }] })[0], /plain sentences/);
  assert.match(wrong({ event: [{ t: 'It has a page of another book.', s: 0 }] })[0], /no page of parts 2 to 5/);
  assert.match(wrong({ event: [{ t: 'It has no page.', s: 9 }] })[0], /source 9/);
  assert.match(wrong({ gone: [{ t: '', s: 9 }] })[0], /without a name/);
  assert.match(wrong({ gone: [{ t: 'x', w: ['no-book'], s: 9 }] })[0], /witness "no-book"/);
  assert.match(wrong({ gone: [{ t: 'x', units: [{ u: 'nowhere', w: ['tuhfa'] }], s: 9 }] })[0], /province "nowhere"/);
  assert.match(wrong({ gone: [{ t: 'x', units: [{ u: 'sharqiyya', w: [] }], s: 9 }] })[0], /without a witness/);
  assert.match(wrong({ gone: [{ t: 'x', s: 0 }] })[0], /no page of the first part/);
  assert.match(wrong({ gone: [{ t: 'x', s: 9 }] })[0], /source 9/);
  assert.match(wrong({ land: [{ w: 'no-book', feddan: 5, s: 0 }] })[0], /witness "no-book"/);
  assert.match(wrong({ land: [{ w: 'tuhfa', s: 0 }] })[0], /neither an area nor a value/);
  assert.match(wrong({ land: [{ w: 'tuhfa', feddan: 5.5, s: 0 }] })[0], /whole number/);
  assert.match(wrong({ land: [{ w: 'tuhfa', feddan: 5, was: 9, s: 0 }] })[0], /no later one/);
  assert.match(wrong({ pop: [{ y: 1907, n: 10, m: 5, f: 4, s: 0 }] })[0], /do not make the sum/);
  assert.match(wrong({ pop: [{ y: 1850, n: 9, m: 5, f: 4, s: 0 }] })[0], /no census/);
  assert.match(wrong({ pop: [{ y: 1907, n: 9, m: 5, f: 4, s: 0 }, { y: 1897, n: 9, m: 5, f: 4, s: 0 }] })[0], /order of time/);
  assert.match(wrong({ told: [{ part: 7, s: 0 }] })[0], /part 7/);
  assert.match(wrong({ told: [{ part: 8, s: 0 }] })[0], /no page of part 8/);
  assert.match(wrong({ told: [{ part: 8, u: 'of-1945-qalyubia', m: 'بنها', s: 9 }] })[0], /district "بنها"/);
  assert.match(wrong({ told: [{ part: 8, m: 'قليوب', s: 9 }] })[0], /has no province/);
  assert.match(wrong({}, [{ t: 'x', lang: 'ar', type: 'variant', w: ['tuhfa'] }])[0], /only an older name/);
  assert.match(wrong({}, [{ t: 'x', lang: 'ar', type: 'old', w: ['no-book'] }])[0], /witness "no-book"/);
});

test('an older name is never shown as the name of today', () => {
  const names = [{ t: 'ججهور', lang: 'ar', type: 'old' }, { t: 'أبو الغيط', lang: 'ar', type: 'variant' }];
  assert.equal(arabicName({ names } as unknown as R), 'أبو الغيط');
  assert.equal(arabicName({ names: names.slice(0, 1) } as unknown as R), undefined);
});

const CHAPTERS = [
  { id: 'period/ayyubids', label: 'The Ayyubids', start: 1171, end: 1250 }, { id: 'period/burji', label: 'The Burji Mamluks', start: 1382, end: 1517 },
  { id: 'period/ottoman', label: 'Ottoman Egypt', start: 1517, end: 1805 }, { id: 'period/muhammad-ali', label: 'Muhammad Ali', start: 1805, end: 1867 }, { id: 'period/khedivate', label: 'The Khedivate', start: 1867, end: 1882 },
  { id: 'period/occupation', label: 'The British occupation', start: 1882, end: 1914 }, { id: 'period/kingdom', label: 'The Kingdom', start: 1922, end: 1953 },
] as unknown as Store['chapters'];

test('a year belongs to the chapter that holds it, and at a change to the one that began', () => {
  assert.equal(chapterOfYear(CHAPTERS, 1200), 'period/ayyubids');
  assert.equal(chapterOfYear(CHAPTERS, 1517), 'period/ottoman');
  assert.equal(chapterOfYear(CHAPTERS, 1882), 'period/occupation');
  assert.equal(chapterOfYear(CHAPTERS, 1300), undefined);
});

function storeWith(...recs: Partial<R>[]): Store {
  return { byId: new Map(recs.map((r) => [r.id!, r as R])), chapters: CHAPTERS } as unknown as Store;
}

test('the section of a village: in the order of time, with links to the chapter, the book and the page of the scan', () => {
  const store = storeWith({ id: RAMZI, label: 'The dictionary', url: '/source/ramzi/', x: { vols: VOLS } },
    { id: 'period/burji', label: 'The Burji Mamluks', url: '/period/burji/' }, { id: 'place/b', label: 'Sandabis', url: '/place/b/' });
  const r = { id: 'place/a', cls: 'place', kind: 'village', label: 'Abu al-Gheit', src: [{ id: 'source/list' }, { id: RAMZI, loc: 'v.2 p.100' }, { id: RAMZI, loc: 'v.2 p.99' }],
    names: [{ t: 'أبو الغيط', lang: 'ar' }, { t: 'ججهور', lang: 'ar', type: 'old', w: ['tuhfa'], s: 1 }, { t: 'الغيط', lang: 'ar', type: 'old', inf: true, s: 2 }],
    x: { units: [{ u: 'sharqiyya', w: ['tuhfa', 'ibn-mammati'], s: 1 }, { m: 'قليوب', u: 'of-1945-qalyubia', y: 1945, s: 1 }, { m: 'قليوب', u: 'of-1945-qalyubia', from: 1938, s: 1 }], origin: { of: 'سندبيس', id: 'place/b', ah: 1228, s: 1 } } } as unknown as R;
  const notes = new Notes();
  const html = (villageSection(store, r, notes) as { s: string }).s;
  const at = (s: string) => { const i = html.indexOf(s); assert.notEqual(i, -1, `"${s}" is missing in ${html}`); return i; };
  const order = ['The Ayyubids', 'The Burji Mamluks', 'Muhammad Ali', 'The Kingdom', 'Without a date in the book'].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(at('From 1938') < at('In 1945'));
  assert.ok(html.includes('<a href="/period/burji/">The Burji Mamluks</a>'));
  assert.equal(html.match(/<b>al-Sharqiyya<\/b>/g)?.length, 2, 'one line for each chapter that has a witness');
  assert.ok(html.includes('883 AH, 1478–1479'));
  assert.match(html, /<span[^>]* lang="ar"[^>]*>ججهور<\/span>|lang="ar" dir="rtl">ججهور</);
  assert.equal((html.match(/lang="ar"/g) ?? []).length, (html.match(/dir="rtl"/g) ?? []).length, 'Arabic always has its language and its direction');
  assert.ok(at('الغيط</') > 0 && html.includes('(according to Ramzi)'));
  assert.equal(html.match(/according to Ramzi/g)?.length, 1, 'only the name that he inferred');
  assert.match(html, /It became a village of its own in 1228 AH \(1813\), separated from <a href="\/place\/b\/">/);
  assert.ok(html.includes('A machine read these pages'));
  assert.ok(at('/page/n98" rel="external">volume 2, page 99 of the scan') < at('/page/n99" rel="external">volume 2, page 100 of the scan'));
  assert.deepEqual(notes.list.map((s) => s.url?.slice(-3)).sort(), ['n98', 'n99']);
});

test('the land and the counts stand under their chapters, each with its page', () => {
  const store = storeWith({ id: TUHFA, url: '/source/tuhfa/', x: { vols: [{ v: '1', ia: 'tuhfa' }] } }, { id: CENSUS[1907], url: '/source/census/', x: { vols: [{ v: '1', ia: 'census' }] } });
  const r = { id: 'place/a', cls: 'place', kind: 'village', label: 'Nay', src: [{ id: 'source/list' }, { id: TUHFA, loc: 'v.1 p.22' }, { id: CENSUS[1907], loc: 'v.1 p.481' }], names: [],
    x: { land: [{ w: 'tuhfa', t: 'ناى وطنان', feddan: 7134, dinar: 41000, was: 50000, s: 1 }], pop: [{ y: 1907, n: 2888, m: 1480, f: 1408, t: 'ناى وطنان', s: 2 }] } } as unknown as R;
  const html = (villageSection(store, r, new Notes()) as { s: string }).s;
  assert.match(html, /The Burji Mamluks<\/h3><p>Land in the register: 7,134 feddans; assessed for the tax \(ʿibra\) at 41,000 army dinars \(before that, 50,000\)\. The numbers are for all the land of the entry: /);
  assert.match(html, /The British occupation<\/h3><p>Census of 1907: 2,888 inhabitants, hamlets included \(1,480 male, 1,408 female\)\. The number is for all that the census lists as <bdi lang="ar" dir="rtl">ناى وطنان/);
  assert.ok(html.includes('al-Tuhfa al-Saniyya: <a href="https://archive.org/details/tuhfa/page/n21" rel="external">page 22 of the scan</a>; Census of 1907: <a href="https://archive.org/details/census/page/n480"'), html);
  assert.ok(!html.includes('Ramzi'), 'the dictionary is not named where it gives nothing');
});

test('the event behind the name stands above the list, with its page and its Arabic words marked', () => {
  const store = storeWith({ id: RAMZI, label: 'The dictionary', url: '/source/ramzi/', x: { vols: VOLS } });
  const r = { id: 'place/a', cls: 'place', kind: 'village', label: 'A', src: [{ id: 'source/list' }, { id: RAMZI, loc: 'v.2 p.100' }], names: [],
    x: { event: [{ t: 'It took the place of أزرى, a village of the Prophet\'s time.', s: 1 }], units: [{ m: 'قليوب', u: 'of-1945-qalyubia', y: 1945, s: 1 }] } } as unknown as R;
  const notes = new Notes();
  const html = (villageSection(store, r, notes) as { s: string }).s;
  assert.match(html, /<p class="village-event">It took the place of <bdi lang="ar" dir="rtl">أزرى<\/bdi>, a village of the Prophet[^<]*.*<sup class="cite"><a href="#src-1"/);
  assert.ok(html.indexOf('village-event') < html.indexOf('village-list') && html.indexOf('class="intro"') < html.indexOf('village-event'));
  assert.equal(notes.list[0].url?.slice(-4), '/n99');
  assert.ok(html.includes('volume 2, page 100 of the scan'), 'the page is in the last line too');
});

test('the lost places stand after the list, with their books, and the page has them even when it has nothing else', () => {
  const store = storeWith({ id: RAMZI, label: 'The dictionary', url: '/source/ramzi/', x: { vols: VOLS } });
  const gone = [{ t: 'الربيطة', units: [{ u: 'sharqiyya', w: ['tuhfa'] }], w: ['irshad'], now: 'عزبة شاكر', s: 1 }];
  const r = (x: object): R => ({ id: 'place/a', cls: 'place', kind: 'village', label: 'A', src: [{ id: 'source/list' }, { id: RAMZI, loc: 'v.1 p.100' }, { id: RAMZI, loc: 'v.2 p.100' }], names: [], x }) as unknown as R;
  const both = String(villageSection(store, r({ gone, units: [{ m: 'قليوب', u: 'of-1945-qalyubia', y: 1945, s: 2 }] }), new Notes()));
  assert.ok(both.indexOf('In 1945') < both.indexOf('Older places on this land'));
  const html = String(villageSection(store, r({ gone }), new Notes()));
  assert.match(html, /<h3>Older places on this land<\/h3>/);
  assert.ok(!html.includes('<ol'), 'no empty list');
  assert.match(html, /<ul class="village-list village-gone"><li><p>[^\n]*الربيطة/);
  assert.match(html, /Province: <b>al-Sharqiyya<\/b>[^\n]*al-Tuhfa al-Saniyya/);
  assert.match(html, /Named in <span class="by">[^<]*Irshad/);
  assert.match(html, /Its place in his time: <bdi lang="ar" dir="rtl">عزبة شاكر/);
  assert.ok(html.includes('volume 1, page 100 of the scan'));
});

test('the entry in the Khitat is a line with a link to its page of the scan', () => {
  const store = storeWith({ id: KHITAT[12].src, url: '/source/khitat/', x: { vols: [{ v: '1', ia: 'khitat' }] } }, { id: 'person/ali-mubarak', url: '/person/ali-mubarak/' });
  const r = { id: 'place/a', cls: 'place', kind: 'village', label: 'Saryaqus', src: [{ id: 'source/list' }, { id: KHITAT[12].src, loc: 'v.1 p.343' }], names: [], x: { told: [{ part: 12, u: 'of-1945-qalyubia', m: 'الخانقاه', s: 1 }] } } as unknown as R;
  const notes = new Notes();
  const html = (villageSection(store, r, notes) as { s: string }).s;
  assert.match(html, /The British occupation<\/h3><p><a href="\/person\/ali-mubarak\/">Ali Mubarak<\/a> <a href="https:\/\/archive\.org\/details\/khitat\/page\/n342" rel="external">tells of this place<\/a> in part 12 of his al-Khitat al-Tawfiqiyya \(printed in 1305 AH, 1887–1888\): district of <b>El Khanka<\/b> <bdi lang="ar" dir="rtl">الخانقاه<\/bdi>, province of <b>Qalyubia<\/b>/);
  assert.ok(html.includes('What older books and the censuses of Egypt say of this place.'));
  assert.ok(html.includes('al-Khitat al-Tawfiqiyya: <a href="https://archive.org/details/khitat/page/n342" rel="external">page 343 of the scan</a>'));
  assert.equal(notes.list.length, 1);
});

test('a place that no such book tells of has no section', () => {
  assert.equal(villageSection(storeWith(), { id: 'place/a', kind: 'village', src: [{ id: 'source/list' }], names: [] } as unknown as R, new Notes()), '');
});

test('a village of the resettled Nubians says that the old one lies under the lake', () => {
  const store = { byId: new Map([['story/drowned-temples', { id: 'story/drowned-temples', url: '/story/drowned-temples/', label: 'Drowned temples' }]]) } as unknown as Store;
  const place = (over: object): R => ({ id: 'place/x', cls: 'place', label: 'X', rel: [['located_in', 'place/markaz-nasr']], src: [], ...over }) as unknown as R;
  const plain = String(movedNote(store, place({}), new Notes()));
  assert.match(plain, /lake of the High Dam covered that valley/);
  assert.match(plain, /href="\/story\/drowned-temples\/"/);
  assert.doesNotMatch(plain, /that of the old village/);
  assert.match(String(movedNote(store, place({ x: { units: [{ m: 'عنيبة', y: 1945 }] } }), new Notes())), /that of the old village/);
  assert.match(String(movedNote(store, place({ id: 'place/markaz-nasr', rel: [] }), new Notes())), /covered that valley/);
  assert.equal(movedNote(store, place({ rel: [['located_in', 'place/markaz-kom-ombo']] }), new Notes()), '');
});
