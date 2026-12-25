import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cleanCreator, cleanTitle, compareVolumes, creatorKey, groupScans, indexTitle, isPeriodical, langCodes, licenceOf,
  mainTitle, parseVolume, parseYear, restriction, scanKey, splitListLabel, splitScripts, stricter, titleKey,
  volumeInTitle, type Scan,
} from '../tools/ingest/lib/library.ts';

const CLASSES = { pd: {}, 'egypt-pd': {}, 'read-only': {}, official: {}, nc: {}, unknown: {} };

test('catalogue titles and authors are cleaned', () => {
  assert.equal(cleanTitle('The Nile &amp; its banks :'), 'The Nile & its banks');
  assert.equal(cleanTitle('[A history of Egypt]'), 'A history of Egypt');
  assert.equal(cleanTitle('086901_النجوم_الزاهرة'), 'النجوم الزاهرة');
  assert.equal(cleanTitle('Cleopatra [from old catalog]'), 'Cleopatra');
  assert.equal(cleanTitle(undefined), '');
  assert.equal(cleanCreator('Latch, Edward, B[iddle] [from old catalog]'), 'Latch, Edward, B[iddle]');
  assert.equal(cleanCreator('"مبارك، علي"'), 'مبارك، علي');
  assert.equal(cleanCreator('Wilkinson, John Gardner, Sir, 1797-1875; Birch, Samuel, 1813-1885, ed.'),
    'Wilkinson, John Gardner, Sir, 1797-1875; Birch, Samuel, 1813-1885, ed');
});

test('the index title of a book of the islam.museum harvest', () => {
  assert.equal(indexTitle('khitat-maqrizi', 'khitat-maqrizi'), '', 'the book id is not a title');
  assert.equal(indexTitle('158361engo', '158361engo'), '');
  assert.equal(indexTitle('الخطط المقريزية (+4 more scans)', 'khitat-maqrizi'), 'الخطط المقريزية');
  assert.equal(indexTitle('', 'x'), '');
  assert.deepEqual(splitScripts('عجائب الآثار (Ajaib al-Athar)'), { title: 'Ajaib al-Athar', titleAr: 'عجائب الآثار' });
  assert.deepEqual(splitScripts('A history (second edition)'), { title: 'A history (second edition)' });
});

test('keys for titles and authors', () => {
  assert.equal(mainTitle('Ancient records of Egypt : historical documents'), 'Ancient records of Egypt');
  assert.equal(titleKey('The Manners and Customs of the Ancient Egyptians'), titleKey('Manners and customs of the ancient Egyptians.'));
  assert.equal(titleKey("L'archéologie égyptienne"), 'archeologie egyptienne');
  assert.equal(creatorKey('Carter, Howard, 1874-1939'), 'carter');
  assert.equal(creatorKey('Wilkinson, John Gardner, Sir; Birch, Samuel'), 'wilkinson');
  assert.equal(creatorKey(undefined), '');
});

test('a year is taken only from a date that is one year', () => {
  assert.equal(parseYear('1923'), 1923);
  assert.equal(parseYear('[1923]'), 1923);
  assert.equal(parseYear('c1923'), 1923);
  assert.equal(parseYear('1923-05-01'), 1923);
  assert.equal(parseYear('1923-1925'), undefined);
  assert.equal(parseYear('18--'), undefined);
  assert.equal(parseYear('0001'), undefined);
  assert.equal(parseYear(undefined), undefined);
});

test('volume labels', () => {
  assert.equal(parseVolume('V.1'), '1');
  assert.equal(parseVolume('Copy 1, Vol. 2'), '2');
  assert.equal(parseVolume('v.11-20'), '11-20');
  assert.equal(parseVolume('2, Plates'), '2-plates');
  assert.equal(parseVolume('copy 2'), undefined);
  assert.equal(parseVolume('new series'), undefined);
  assert.deepEqual(volumeInTitle('Ancient Records of Egypt - Volume 2'), { title: 'Ancient Records of Egypt', volume: '2' });
  assert.deepEqual(volumeInTitle('Ancient Egypt'), { title: 'Ancient Egypt' });
  assert.deepEqual(['10', '2', '1-plates', '1', 'atlas'].sort(compareVolumes), ['1', '1-plates', '2', '10', 'atlas']);
});

test('the label of a harvest list gives title, volume, year, map and note', () => {
  assert.deepEqual(splitListLabel('Butler, The Ancient Coptic Churches of Egypt, vol. 1 (1884) [English]'),
    { title: 'Butler, The Ancient Coptic Churches of Egypt', volume: '1', year: 1884 });
  assert.deepEqual(splitListLabel('Lane-Poole, A History of Egypt in the Middle Ages (1901) [English]'),
    { title: 'Lane-Poole, A History of Egypt in the Middle Ages', year: 1901 });
  assert.deepEqual(splitListLabel('al-Manar, vol. 35 n4-6'), { title: 'al-Manar', volume: '35-n4-6' });
  assert.equal(splitListLabel('[map, 1:25,000] Survey of Egypt, Cairo sheet (1930)').map, true);
  assert.equal(splitListLabel('[map, 1:25,000] Survey of Egypt, Cairo sheet (1930)').year, 1930);
  const withNote = splitListLabel('Ali Mubarak, al-Khitat al-Tawfiqiyya; public domain in Egypt');
  assert.deepEqual(withNote, { title: 'Ali Mubarak, al-Khitat al-Tawfiqiyya', note: 'public domain in Egypt' });
  assert.equal(splitListLabel('al-Rafii, Asr Ismail (1932; author d. 1966)').year, 1932);
  assert.equal(splitListLabel('A book of no year').year, undefined);
});

test('periodicals and languages', () => {
  assert.ok(isPeriodical('Annales du Service des antiquités de l\'Égypte'));
  assert.ok(isPeriodical('al-Manar'));
  assert.ok(!isPeriodical('A history of Egypt'));
  assert.ok(isPeriodical('Ancient Egypt', 'British School of Archaeology in Egypt'));
  assert.ok(!isPeriodical('Ancient Egypt', 'George Rawlinson'), 'a book with the title of the journal');
  assert.deepEqual(langCodes('eng'), ['en']);
  assert.deepEqual(langCodes('ger; grc'), ['de', 'grc']);
  assert.deepEqual(langCodes('Arabic, French'), ['ar', 'fr']);
  assert.deepEqual(langCodes('xx'), []);
});

test('the licence class of a scan', () => {
  const list = (lic: string): Scan => ({ indexed: false, ia: 'x', list: { label: 'A', lic, lang: 'en', list: 'egypt-books.json' } });
  assert.equal(licenceOf(list('pd'), CLASSES).cls, 'pd');
  assert.equal(licenceOf(list('egypt-pd'), CLASSES).cls, 'egypt-pd');
  assert.equal(licenceOf(list('read-only'), CLASSES).cls, 'read-only');
  assert.equal(licenceOf({ indexed: true, ia: 'x' }, CLASSES).cls, 'unknown', 'nothing stated');
  assert.equal(licenceOf({ indexed: true, pg: '12' }, CLASSES).cls, 'pd');
  const manifest = (license: string[], rights: string[] = []): Scan =>
    ({ indexed: false, ia: 'x', manifest: { license, rights, pdfs: 1, bytes: 1 } });
  assert.equal(licenceOf(manifest(['Public domain']), CLASSES).cls, 'pd');
  assert.equal(licenceOf(manifest(['Public domain in Egypt (term expired); read and cite']), CLASSES).cls, 'egypt-pd');
  assert.equal(licenceOf(manifest(['Public domain', 'CC BY-NC-SA 4.0']), CLASSES).cls, 'nc', 'the least open class wins');
  const restricted = licenceOf(manifest(['Public domain'], ['This work is protected by copyright']), CLASSES);
  assert.equal(restricted.cls, 'read-only', 'a statement of the uploader that restricts reuse wins');
  assert.match(restricted.basis, /restricted by the rights statement/);
  assert.equal(licenceOf({ ...list('pd'), ia_meta: { 'possible-copyright_status': 'NOT_IN_COPYRIGHT', rights: 'Not in copyright' } }, CLASSES).cls, 'pd');
  assert.equal(restriction('Not in copyright in the United States'), undefined);
  assert.equal(restriction('https://creativecommons.org/licenses/by-nc-nd/4.0/'), 'nc');
  assert.equal(restriction(undefined), undefined);
  assert.equal(stricter('pd', 'egypt-pd'), 'egypt-pd');
  assert.equal(stricter('unknown', 'pd'), 'unknown');
});

test('the key of a scan', () => {
  assert.equal(scanKey({ indexed: true, cat: 'egyptology', book: 'b', ia: 'item1', folder: 'egyptology/b/b' }), 'ia:item1');
  assert.equal(scanKey({ indexed: true, cat: 'egyptology', book: 'gutenberg-7', pg: '7' }), 'gutenberg:7');
  // One item of the islam.museum harvest can hold many files, so the folder is the key there.
  assert.equal(scanKey({ indexed: true, cat: 'tareekh', book: 'b', ia: 'item1', folder: 'tareekh/b/item1__1' }), 'folder:tareekh/b/item1__1');
  assert.equal(scanKey({ indexed: false, ia: 'item2', list: { label: 'A', lic: 'pd', lang: 'en', list: 'l' } }), 'ia:item2');
  // One item of a harvest list with several files in the index: each file has its own key.
  assert.equal(scanKey({ indexed: true, cat: 'egyptology', book: 'item3', ia: 'item3', files: 5, folder: 'egyptology/item3/part 2' }),
    'folder:egyptology/item3/part 2');
});

test('an item with several files in the index is one book with a volume for each file', () => {
  const part = (name: string, label: string, text = 300): Scan => ({
    cat: 'egyptology', book: 'RMZ', ia: 'RMZ', indexed: true, files: 3, folder: `egyptology/RMZ/${name}`, pdf: `${name}.pdf`, pages: text + 5,
    text_pages: text, list: { label, lic: 'egypt-pd', lang: 'ar', list: 'l' },
  });
  const label = 'Muhammad Ramzi (d. 1945), al-Qamus al-Jughrafi, 5 parts (GEBO 1994 reprint): every village of Egypt; author dead 50+ years';
  const scans = [part('03 third', label), part('01 first', label), part('02 second', label)];
  const [book] = groupScans(scans);
  assert.deepEqual(book.vols.map((v) => [v.v, v.scan.folder]),
    [['1', 'egyptology/RMZ/01 first'], ['2', 'egyptology/RMZ/02 second'], ['3', 'egyptology/RMZ/03 third']]);
  assert.deepEqual(book.alt, []);
  assert.equal(groupScans(scans).length, 1);
  // A file keeps the label of an earlier run, and a new file takes the next free number.
  const later = groupScans([...scans, part('00 index', label)].map((s) => ({ ...s, files: 4 })),
    new Map([['folder:egyptology/RMZ/01 first', '1'], ['folder:egyptology/RMZ/02 second', '2'], ['folder:egyptology/RMZ/03 third', '3']]))[0];
  assert.deepEqual(later.vols.map((v) => [v.v, v.scan.folder!.slice(15)]), [['1', '01 first'], ['2', '02 second'], ['3', '03 third'], ['4', '00 index']]);
  // A label that names a volume: the files are one volume with loose inserts. The file with the most text is cited.
  const census = 'The Census of Egypt taken in 1917, vol. 2 (Cairo 1920-21)';
  const [one] = groupScans([part('insert_1', census, 2), part('vol2', census, 450), part('insert_2', census, 1)]);
  assert.deepEqual(one.vols.map((v) => [v.v, v.scan.folder]), [['2', 'egyptology/RMZ/vol2']]);
  assert.deepEqual(one.alt.map((s) => s.folder), ['egyptology/RMZ/insert_1', 'egyptology/RMZ/insert_2']);
});

const eg = (ia: string, title: string, extra: Partial<Scan> & { volume?: string; date?: string; creator?: string } = {}): Scan => ({
  cat: 'egyptology', book: ia, ia, indexed: true, folder: `egyptology/${ia}/${ia}`, text_pages: 100,
  meta: { title, volume: extra.volume, date: extra.date ?? '1878', creator: extra.creator ?? 'Wilkinson, John Gardner' },
  ...(extra.indexed === undefined ? {} : { indexed: extra.indexed }), ...(extra.text_pages ? { text_pages: extra.text_pages } : {}),
});

test('scans with one title, author and year are the volumes of one book', () => {
  const groups = groupScans([
    eg('mc03', 'Manners and customs of the ancient Egyptians', { volume: 'v.3' }),
    eg('mc01', 'Manners and customs of the ancient Egyptians', { volume: 'v.1' }),
    eg('mc02', 'The manners and customs of the ancient Egyptians.', { volume: 'v.2' }),
    eg('other', 'Topography of Thebes', { date: '1835' }),
    eg('mc1837', 'Manners and customs of the ancient Egyptians', { volume: 'v.1', date: '1837' }),
  ]);
  assert.equal(groups.length, 3, 'another year is another edition');
  const book = groups.find((g) => g.vols.length === 3)!;
  assert.deepEqual(book.vols.map((v) => [v.v, v.scan.ia]), [['1', 'mc01'], ['2', 'mc02'], ['3', 'mc03']]);
  assert.equal(book.kind, 'book');
});

test('of two scans of one volume one is cited, and an earlier choice is kept', () => {
  const scans = [
    eg('scan-a', 'A history of Egypt', { volume: 'v.1', text_pages: 50 }),
    eg('scan-b', 'A history of Egypt', { volume: 'v.1', text_pages: 300 }),
  ];
  const fresh = groupScans(scans)[0];
  assert.equal(fresh.vols[0].scan.ia, 'scan-b', 'the scan with more text');
  assert.deepEqual(fresh.alt.map((s) => s.ia), ['scan-a']);
  const kept = groupScans(scans, new Map([['ia:scan-a', '1']]))[0];
  assert.equal(kept.vols[0].scan.ia, 'scan-a', 'a citation never moves to another scan');
});

test('list items: the label decides, and a label without a volume stands alone', () => {
  const item = (ia: string, label: string): Scan => ({ indexed: false, ia, list: { label, lic: 'pd', lang: 'en', list: 'l' } });
  const groups = groupScans([
    item('b2', 'Butler, The Ancient Coptic Churches of Egypt, vol. 2 (1884) [English]'),
    item('b1', 'Butler, The Ancient Coptic Churches of Egypt, vol. 1 (1884) [English]'),
    item('k1', 'Ali Mubarak, al-Khitat al-Tawfiqiyya [Arabic]'),
    item('k2', 'Ali Mubarak, al-Khitat al-Tawfiqiyya [Arabic]'),
    item('m1', '[map, 1:50,000] Survey of Egypt, Giza (1912)'),
    item('j1', 'al-Manar, vol. 35 n4-6'),
    item('j2', 'al-Manar, vol. 35 n7-10'),
  ]);
  assert.equal(groups.length, 5);
  const butler = groups.find((g) => g.title.startsWith('Butler'))!;
  assert.deepEqual(butler.vols.map((v) => [v.v, v.scan.ia]), [['1', 'b1'], ['2', 'b2']]);
  assert.equal(groups.filter((g) => g.title.startsWith('Ali Mubarak')).length, 2);
  assert.equal(groups.find((g) => g.title.includes('Survey'))!.kind, 'map');
  const manar = groups.find((g) => g.title === 'al-Manar')!;
  assert.equal(manar.kind, 'journal');
  assert.deepEqual(manar.vols.map((v) => v.v), ['35-n4-6', '35-n7-10']);
});

test('a book of the islam.museum harvest is one book; its volumes keep their labels', () => {
  const vol = (folder: string, pdf: string, pages = 300): Scan => ({
    cat: 'tareekh', book: 'ajaib', ia: 'item', indexed: true, folder: `tareekh/ajaib/${folder}`, pdf, pages,
    idx: { title: 'عجائب الآثار (+2 more scans)' },
  });
  const scans = [vol('item__2', 'two.pdf'), vol('item__1', 'one.pdf'), vol('item__3', 'three.pdf')];
  const first = groupScans(scans)[0];
  assert.equal(first.from, 'harvest');
  assert.equal(first.title, 'عجائب الآثار');
  assert.deepEqual(first.vols.map((v) => [v.v, v.scan.folder]),
    [['1', 'tareekh/ajaib/item__1'], ['2', 'tareekh/ajaib/item__2'], ['3', 'tareekh/ajaib/item__3']]);
  // A new scan that sorts first takes the next free number; the old volumes keep theirs.
  const prev = new Map(first.vols.map((v) => [scanKey(v.scan), v.v] as [string, string]));
  const later = groupScans([vol('item__0', 'zero.pdf'), ...scans], prev)[0];
  assert.deepEqual(later.vols.map((v) => [v.v, v.scan.folder]), [['1', 'tareekh/ajaib/item__1'],
    ['2', 'tareekh/ajaib/item__2'], ['3', 'tareekh/ajaib/item__3'], ['4', 'tareekh/ajaib/item__0']]);
});

test('a scan without a usable title is a group with an empty title', () => {
  const g = groupScans([{ cat: 'egyptology', book: 'x', ia: 'x', indexed: true, meta: { title: '' } }]);
  assert.equal(g.length, 1);
  assert.equal(g[0].title, '');
});
