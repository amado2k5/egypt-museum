"""Unit tests of the citation tools (tools/cite). Run by tests/cite.test.ts, or: python3 tests/cite/test_cite.py

The index of the library is not needed: the tests build a small index of their own in a temporary folder.
"""
from __future__ import annotations

import importlib
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'cite'))
import citelib  # noqa: E402
import find  # noqa: E402
import verify  # noqa: E402

HARD = importlib.import_module('hard-facts')
FETCH = importlib.import_module('fetch-cited')

VECTORS = json.loads((ROOT / 'tests' / 'cite' / 'vectors.json').read_text(encoding='utf-8'))


class Markers(unittest.TestCase):
    def test_hash(self):
        for case in VECTORS['hashes']:
            self.assertEqual(citelib.sentence_hash(case['sentence']), case['hash'], case['sentence'])
        self.assertEqual(citelib.sentence_hash('e\u0301'), citelib.sentence_hash('\u00e9'))

    def test_inside_of_a_marker(self):
        for case in VECTORS['markers']:
            got = citelib.parse_marker(case['body'])
            if case.get('error'):
                self.assertIn('error', got, case['body'])
            else:
                self.assertEqual(got, case['want'], case['body'])

    def test_markers_and_sentences(self):
        for case in VECTORS['files']:
            got = citelib.find_markers(case['text'])
            self.assertEqual(len(got), len(case['want']), case['name'])
            for m, w in zip(got, case['want']):
                self.assertEqual(m['line'], w['line'], case['name'])
                self.assertEqual(m['slug'], w['slug'], case['name'])
                self.assertEqual(m['sentence'], w['sentence'], case['name'])
                self.assertEqual(m['hash'], citelib.sentence_hash(w['sentence']), case['name'])
                self.assertEqual('error' in m, bool(w.get('error')), f'{case["name"]}: {m.get("error")}')
                if not w.get('error'):
                    self.assertEqual(m['loc'], w['loc'], case['name'])
                self.assertEqual(m.get('hint'), w.get('hint'), case['name'])


class Quran(unittest.TestCase):
    def test_a_verse_is_cited_by_numbers_that_exist(self):
        self.assertEqual(citelib.quran_ref('12:21'), {'sura': 12, 'first': 21, 'last': 21, 'url': 'https://islam.museum/en/words/quran/12/#v21'})
        self.assertEqual(citelib.quran_ref('28:7-13')['last'], 13)
        self.assertNotIn('error', citelib.quran_ref('12:111'))
        for bad in ('12:112', '115:1', '0:1', '12:0', '12:30-21', 'Yusuf 21', ''):
            self.assertIn('error', citelib.quran_ref(bad), bad)


class Terms(unittest.TestCase):
    def test_names_and_numbers(self):
        cases = [
            ('Hatshepsut ruled for about 22 years.', ['Hatshepsut', '22']),
            ('The temple was begun in 1479 BCE under Thutmose III at Deir el-Bahari.',
             ['1479', 'Thutmose', 'Deir', 'Bahari']),
            ("Al-Maqrizi's account names Ibn Tulun and the mosque of \u02bfAmr.", ['Maqrizi', 'Tulun', 'Amr']),
            ('It held 1,200 men, 3.5 tons of grain and 7 boats.', ['1,200', '3.5']),
            ('The **great** hall of [Seti I](../person/seti-i.md) has 134 columns.', ['Seti', '134']),
            ('Building began under the Eighteenth Dynasty in Upper Egypt.', []),
            ('The walls show scenes of offering.', []),
            ('Karnak is large; the hall of Karnak is larger.', ['Karnak']),
            ('In 1922 Carter opened the tomb, and in 1922 the world heard of it.', ['1922', 'Carter']),
        ]
        for sentence, want in cases:
            self.assertEqual(citelib.extract_terms(sentence), want, sentence)

    def test_the_author_of_the_book_does_not_count(self):
        sentence = 'Petrie dated the obelisks of Karnak to the Sed festival.'
        self.assertEqual(citelib.extract_terms(sentence), ['Petrie', 'Karnak', 'Sed'])
        self.assertEqual(citelib.extract_terms(sentence, {'petrie', 'flinders'}), ['Karnak', 'Sed'])

    def test_how_many_terms_are_enough(self):
        self.assertEqual([citelib.needed(n) for n in range(8)], [0, 1, 2, 2, 2, 3, 3, 4])

    def test_folding(self):
        self.assertEqual(citelib.fold('Ma\u1e25m\u016bd \u02bfAl\u012b'), 'mahmud ali')
        self.assertEqual(citelib.fold('أَحْمَد إلى القاهرة ١٢٣'), 'احمد الي القاهره 123')
        self.assertEqual(citelib.words('1,200 men; 3.5 tons; 12.500 more'), ['1200', 'men', '3', '5', 'tons', '12500', 'more'])
        self.assertEqual(citelib.loose('maqrizi'), citelib.loose('makrizi'))
        self.assertEqual(citelib.loose('muhammad'), citelib.loose('mohammed'))
        self.assertEqual(citelib.loose('qaytbay'), citelib.loose('kaitbey'))
        self.assertEqual(citelib.loose('touloun'), citelib.loose('tulun'))
        self.assertNotEqual(citelib.loose('karnak'), citelib.loose('luxor'))

    def test_arabic_particles(self):
        self.assertEqual([citelib.stem(w) for w in ['بالفسطاط', 'والقاهرة', 'للسلطان', 'مصر', 'لبن', 'Cairo']],
                         ['فسطاط', 'قاهرة', 'سلطان', 'مصر', 'لبن', 'Cairo'])

    def test_what_a_page_shows(self):
        variants = citelib.load_variants()
        page = citelib.Page('The temple of Hat-\nshepsu at D\u00ear el-Bahri was begun by Thothmes; 1,200 men '
                            'worked there. Makrizi says: \u0628\u0627\u0644\u0641\u0633\u0637\u0627\u0637 '
                            '\u0648\u062c\u0627\u0645\u0639 \u0639\u0645\u0631\u0648 \u0666\u0664\u0661')
        for term in ['Hatshepsut', 'Thutmose', 'Bahari', '1,200', '1200', 'Maqrizi', 'الفسطاط', 'جامع عمرو', '641',
                     'Deir el-Bahari', 'temple']:
            self.assertTrue(page.has(term, variants), term)
        for term in ['Karnak', '1479', '200', '12', 'جامع الأزهر', 'Hat', '']:
            self.assertFalse(page.has(term, variants), term)
        self.assertFalse(page.has('Hatshepsut'), 'without the list of forms the old spelling does not count')

    def test_every_form_in_the_list_of_names_is_usable(self):
        groups = json.loads(citelib.VARIANTS_FILE.read_text(encoding='utf-8'))['names']
        for group in groups:
            self.assertGreaterEqual(len(group), 2, group)
            self.assertEqual(len(set(group)), len(group), group)
            for form in group:
                self.assertTrue(citelib.words(form), form)


def build_fixture(folder: Path) -> Path:
    """A small library: an index with the shape that scripts/build_index.py gives it, and source records."""
    index = folder / 'books.sqlite'
    db = sqlite3.connect(index)
    db.executescript('''
        CREATE TABLE books(book_id TEXT PRIMARY KEY, category TEXT, title TEXT, author TEXT, ocr_engine TEXT);
        CREATE TABLE volumes(vol_id INTEGER PRIMARY KEY, book_id TEXT, folder TEXT UNIQUE, source_pdf TEXT,
                             pages INT, stamp TEXT);
        CREATE TABLE pages(rowid INTEGER PRIMARY KEY, vol_id INT, page INT, text TEXT);
        CREATE INDEX pages_vol ON pages(vol_id);
        CREATE VIRTUAL TABLE pages_fts USING fts5(text, content='pages', content_rowid='rowid',
                                                  tokenize='unicode61 remove_diacritics 2');
        CREATE TRIGGER pages_ai AFTER INSERT ON pages BEGIN
            INSERT INTO pages_fts(rowid, text) VALUES (new.rowid, new.text); END;
    ''')
    books = [
        # book id, category, folder, pages of the scan, {page: text}
        ('petrie', 'egyptology', 'egyptology/petrie/petrie', 5, {
            1: 'A HISTORY OF EGYPT during the XVIIth and XVIIIth dynasties',
            # Page 2 is a plate: the index holds no row for a page without text.
            3: 'The next most important works of the great queen are the obelisks at Karnak. The greater one '
               'was erected on the Sed festival in her sixteenth year. The scenes show Hat-\nshepsut and '
               'Tahutmes III. offering to Amen.',
            4: 'Thothmes III. ruled 54 years.',
        }),
        ('records-1', 'egyptology', 'egyptology/records-1/Records Vol-1', 3, {1: 'ANCIENT RECORDS. Volume I.'}),
        ('records-2', 'egyptology', 'egyptology/records-2/Records Vol-2', 200, {
            121: 'CORONATION BY ATUM. The queen on the left is led by Hathor into the presence of Atum. '
                 'Before them stands Thoth. Naville, Deir-el-Bahari, III.',
        }),
        ('khitat', 'geography', 'geography/khitat/part-1', 10, {
            7: 'أخبرنى العلامة شمس الدين أنه أدرك جامع عمرو بن العاص بمصر، قبل الوباء، بضعا وأربعين حلقة',
        }),
        ('gutenberg-1', 'egyptology', 'egyptology/gutenberg-1/pg1', 2, {
            1: 'Lettres écrites d\'Égypte. Première lettre.',
            2: 'Je vis d\'abord Louqsor, palais immense, précédé de deux obélisques de près de 80 pieds.',
        }),
        ('other', 'adab', 'adab/other/other', 1, {1: 'A book of another category names Karnak and obelisks.'}),
    ]
    for vol_id, (book_id, category, path, count, pages) in enumerate(books, start=1):
        db.execute('INSERT INTO books VALUES (?, ?, ?, ?, ?)', (book_id, category, book_id.title(), '', 'test'))
        db.execute('INSERT INTO volumes VALUES (?, ?, ?, ?, ?, ?)', (vol_id, book_id, path, '', count, ''))
        for page, text in pages.items():
            db.execute('INSERT INTO pages(vol_id, page, text) VALUES (?, ?, ?)', (vol_id, page, text))
    db.commit()
    db.close()

    def book(sid, vols, indexed=True, author=None):
        rec = {'id': sid, 'kind': 'book', 'label': sid, 'x': {'vols': vols, 'indexed': indexed}}
        if author:
            rec['facts'] = [{'k': 'author', 'v': author, 's': 0}]
        return rec

    records = [
        book('source/petrie-history', [{'v': '1', 'ia': 'petriehistory00', 'f': 'egyptology/petrie/petrie', 'n': 3}],
             author='Petrie, W. M. Flinders, 1853-1942'),
        book('source/breasted-records', [
            {'v': '1', 'ia': 'records-vol-1', 'f': 'egyptology/records-1/Records Vol-1', 'n': 1},
            {'v': '2', 'ia': 'records-vol-2', 'f': 'egyptology/records-2/Records Vol-2', 'n': 1},
            {'v': '3', 'ia': 'records-vol-3'}]),
        book('source/champollion-lettres', [{'v': '1', 'pg': '10764', 'f': 'egyptology/gutenberg-1/pg1', 'n': 2}]),
        book('source/lane-modern-egyptians', [{'v': '1', 'ia': 'b29287145_0001'}, {'v': '2', 'ia': 'b29287145_0002'}],
             indexed=False),
        {'id': 'source/wikidata', 'kind': 'dataset', 'label': 'Wikidata', 'page': 'https://www.wikidata.org/'},
        {'id': 'source/khitat-maqrizi', 'kind': 'book', 'label': 'Khitat'},
    ]
    (folder / 'data' / 'source').mkdir(parents=True)
    (folder / 'data' / 'source' / 'test-00.jsonl').write_text(
        ''.join(json.dumps(r, ensure_ascii=False) + '\n' for r in records), encoding='utf-8')
    (folder / 'derived' / 'library').mkdir(parents=True)
    reused = {'id': 'source/khitat-maqrizi', 'x': {'indexed': True, 'vols': [
        {'v': '1', 'ia': 'khitat-item', 'f': 'geography/khitat/part-1', 'n': 1},
        {'v': '2', 'ia': 'khitat-item'}]}}
    (folder / 'derived' / 'library' / 'im-sources.jsonl').write_text(json.dumps(reused, ensure_ascii=False) + '\n',
                                                                    encoding='utf-8')
    return index


class WithIndex(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        folder = Path(cls.tmp.name)
        cls.index = build_fixture(folder)
        cls.sources = citelib.load_sources(folder / 'data')
        cls.variants = citelib.load_variants()
        cls.books = verify.Books(cls.index)

    @classmethod
    def tearDownClass(cls):
        if cls.books.db is not None:
            cls.books.db.close()
        cls.tmp.cleanup()

    def check(self, prose: str):
        marker = citelib.find_markers(prose)[0]
        self.assertNotIn('error', marker, prose)
        return verify.verify_marker(marker, self.sources, self.books, self.variants)

    OBELISKS = 'The greater obelisk of Hatshepsut at Karnak was set up at the Sed festival. '

    def test_a_page_that_shows_the_terms(self):
        entry, _ = self.check(self.OBELISKS + '{cite:petrie-history p.3}')
        self.assertEqual(entry, {
            's': 'source/petrie-history', 'loc': 'p.3', 'hash': citelib.sentence_hash(self.OBELISKS.strip()),
            'status': 'verified', 'terms': ['Hatshepsut', 'Karnak', 'Sed'], 'offset': 0,
            'leaf': 'https://archive.org/details/petriehistory00/page/n2'})

    def test_the_page_before_and_the_page_after(self):
        entry, _ = self.check(self.OBELISKS + '{cite:petrie-history p.2}')
        self.assertEqual((entry['status'], entry['offset'], entry['leaf']),
                         ('verified', 1, 'https://archive.org/details/petriehistory00/page/n2'))
        entry, _ = self.check(self.OBELISKS + '{cite:petrie-history p.4}')
        self.assertEqual((entry['status'], entry['offset']), ('verified', -1))

    def test_other_spellings_of_a_name(self):
        entry, _ = self.check('Thutmose III ruled for 54 years. {cite:petrie-history p.4}')
        self.assertEqual((entry['status'], entry['terms'], entry['offset']), ('verified', ['Thutmose', '54'], 0))
        entry, _ = self.check('Hatshepsut and Thutmose III make offerings to Amun. {cite:petrie-history p.3}')
        self.assertEqual((entry['status'], entry['terms']), ('verified', ['Hatshepsut', 'Thutmose', 'Amun']))

    def test_the_author_is_not_a_term(self):
        entry, _ = self.check('Petrie dated the obelisks of Karnak to the Sed festival. {cite:petrie-history p.3}')
        self.assertEqual((entry['status'], entry['terms']), ('verified', ['Karnak', 'Sed']))

    def test_terms_that_are_not_on_the_page(self):
        entry, say = self.check('The greater obelisk of Hatshepsut at Karnak was set up at the Sed festival. '
                                '{cite:breasted-records v.2 p.121}')
        self.assertEqual((entry['status'], entry['missing']), ('terms-missing', ['Hatshepsut', 'Karnak', 'Sed']))
        entry, say = self.check('Thutmose III ruled for 54 years. {cite:petrie-history p.1}')
        self.assertEqual(entry['status'], 'terms-missing')
        self.assertIn('The terms are on p.4', say)
        entry, say = self.check('The walls show scenes of offering. {cite:petrie-history p.3}')
        self.assertEqual(entry['status'], 'terms-missing')
        self.assertIn('add a hint', say)

    def test_a_page_that_is_not_in_the_book(self):
        entry, say = self.check(self.OBELISKS + '{cite:petrie-history p.6}')
        self.assertEqual(entry['status'], 'page-missing')
        self.assertIn('5 pages', say)
        self.assertNotIn('leaf', entry)

    def test_volumes(self):
        sentence = 'The queen is led by Hathor into the presence of Atum, and Thoth stands before them. '
        entry, _ = self.check(sentence + '{cite:breasted-records v.2 p.121}')
        self.assertEqual((entry['status'], entry['terms'], entry['leaf']), (
            'verified', ['Hathor', 'Atum', 'Thoth'], 'https://archive.org/details/records-vol-2/page/n120'))
        entry, say = self.check(sentence + '{cite:breasted-records p.121}')
        self.assertEqual(entry['status'], 'page-missing')
        self.assertIn('name the volume', say)
        entry, say = self.check(sentence + '{cite:breasted-records v.9 p.121}')
        self.assertEqual(entry['status'], 'page-missing')
        entry, _ = self.check(sentence + '{cite:breasted-records v.3 p.12}')
        self.assertEqual((entry['status'], entry['leaf']),
                         ('unverifiable-by-index', 'https://archive.org/details/records-vol-3/page/n11'))

    def test_a_source_without_a_record(self):
        entry, _ = self.check('Hatshepsut ruled Egypt. {cite:a-book-that-is-not-there p.5}')
        self.assertEqual(entry['status'], 'source-missing')

    def test_a_source_that_is_not_in_the_index(self):
        entry, _ = self.check('Lane lived in Cairo. {cite:lane-modern-egyptians v.1 p.75}')
        self.assertEqual((entry['status'], entry['leaf']),
                         ('unverifiable-by-index', 'https://archive.org/details/b29287145_0001/page/n74'))
        entry, _ = self.check('The statue is in New York. {cite:wikidata Q129234}')
        self.assertEqual(entry, {'s': 'source/wikidata', 'loc': 'Q129234', 'status': 'unverifiable-by-index',
                                 'hash': citelib.sentence_hash('The statue is in New York.')})

    def test_a_hint_decides(self):
        sentence = 'Al-Maqrizi reports that more than forty study circles met in the mosque of Amr. '
        entry, _ = self.check(sentence + '{cite:khitat-maqrizi v.1 p.7 "جامع عمرو بن العاص|حلقة|الوباء"}')
        self.assertEqual((entry['status'], entry['hint'], entry['missing']),
                         ('verified', ['جامع عمرو بن العاص', 'حلقة', 'الوباء'], ['Maqrizi', 'Amr']))
        # The item of this volume holds two files, and the record does not name them: no address of a leaf.
        self.assertEqual(entry['leaf'], 'https://archive.org/details/khitat-item')
        entry, _ = self.check(sentence + '{cite:khitat-maqrizi v.1 p.7 "جامع عمرو|الأزهر"}')
        self.assertEqual((entry['status'], entry['hint'], entry['hint_missing']),
                         ('terms-missing', ['جامع عمرو'], ['الأزهر']))

    def test_the_page_of_one_of_several_files(self):
        # The reader opens the file that the address names. Checked in a browser on 24 December 2026: this address
        # opens part 2 at the entries أجهور الصغرى and أجهور الكبرى (printed page 53), page 100 of the scan.
        name = '02- القاموس الجغرافي للبلاد المصرية -الجزء الثاني'
        source = {'vols': [{'v': '1', 'ia': 'RMZ1994AR-5', 'file': '01- x'}, {'v': '2', 'ia': 'RMZ1994AR-5', 'file': name}]}
        encoded = ('02-%20%D8%A7%D9%84%D9%82%D8%A7%D9%85%D9%88%D8%B3%20%D8%A7%D9%84%D8%AC%D8%BA%D8%B1%D8%A7%D9%81%D9%8A%20'
                   '%D9%84%D9%84%D8%A8%D9%84%D8%A7%D8%AF%20%D8%A7%D9%84%D9%85%D8%B5%D8%B1%D9%8A%D8%A9%20-'
                   '%D8%A7%D9%84%D8%AC%D8%B2%D8%A1%20%D8%A7%D9%84%D8%AB%D8%A7%D9%86%D9%8A')
        self.assertEqual(citelib.leaf_address(source, source['vols'][1], 100),
                         f'https://archive.org/details/RMZ1994AR-5/{encoded}/page/n99')
        self.assertEqual(citelib.leaf_address(source, source['vols'][1], None), 'https://archive.org/details/RMZ1994AR-5')
        # A volume whose file has no name in the record: the item.
        source = {'vols': [{'v': '1', 'ia': 'x'}, {'v': '2', 'ia': 'x'}]}
        self.assertEqual(citelib.leaf_address(source, source['vols'][1], 100), 'https://archive.org/details/x')

    def test_a_marker_without_a_page(self):
        entry, say = self.check(self.OBELISKS + '{cite:petrie-history}')
        self.assertEqual((entry['status'], entry['found']), ('verified', 'p.3'))
        self.assertIn('put this page in the marker', say)
        entry, _ = self.check('The queen is led by Hathor to Atum. {cite:breasted-records}')
        self.assertEqual((entry['status'], entry['found']), ('verified', 'v.2 p.121'))
        entry, _ = self.check('Ramesses II fought at Kadesh. {cite:petrie-history}')
        self.assertEqual(entry['status'], 'terms-missing')

    def test_a_text_without_pages(self):
        sentence = 'At Luxor Champollion saw two obelisks of nearly 80 feet. '
        entry, _ = self.check(sentence + '{cite:champollion-lettres}')
        self.assertEqual((entry['status'], entry['terms'], entry['leaf']),
                         ('verified', ['Luxor', '80'], 'https://www.gutenberg.org/ebooks/10764'))
        self.assertNotIn('found', entry)
        entry, say = self.check(sentence + '{cite:champollion-lettres p.2}')
        self.assertEqual(entry['status'], 'page-missing')
        self.assertIn('no pages', say)

    def test_the_file_of_results_is_sorted_and_stable(self):
        prose = [self.OBELISKS + '{cite:petrie-history p.3}', 'The statue is in New York. {cite:wikidata Q129234}',
                 'Thutmose III ruled for 54 years. {cite:petrie-history p.4}']
        entries = [self.check(p)[0] for p in prose]
        text = verify.render(entries)
        self.assertEqual(text, verify.render(list(reversed(entries)) + [dict(entries[0])]))
        parsed = json.loads(text)
        self.assertEqual(parsed['v'], 1)
        self.assertEqual([(e['s'], e['loc']) for e in parsed['cites']], [
            ('source/petrie-history', 'p.3'), ('source/petrie-history', 'p.4'), ('source/wikidata', 'Q129234')])
        self.assertEqual(text.count('\n'), len(parsed['cites']) + 2)

    def test_the_index_must_be_there(self):
        with self.assertRaises(FileNotFoundError):
            citelib.open_index(Path(self.tmp.name) / 'no-such-index.sqlite')

    def test_search(self):
        self.assertEqual(find.fts_query('Hatshepsut, Karnak!', False), '"Hatshepsut" "Karnak"')
        self.assertEqual(find.fts_query('Sed festival', True), '"Sed festival"')
        self.assertEqual(find.merge([(10, 20), (1, 5), (6, 9), (30, 29), (40, 50)]), [(1, 20), (40, 50)])
        db = self.books._open()
        everywhere = find.search(db, find.fts_query('obelisks Karnak', False), None, 10)
        self.assertEqual(len(everywhere), 2)
        petrie = db.execute("select min(rowid), max(rowid) from pages where vol_id = 1").fetchone()
        limited = find.search(db, find.fts_query('obelisks Karnak', False), [petrie], 10)
        self.assertEqual(len(limited), 1)
        self.assertEqual(db.execute('select page from pages where rowid = ?', (limited[0][1],)).fetchone()[0], 3)
        self.assertEqual(find.search(db, find.fts_query('Karnak obelisks', True), None, 10), [])
        self.assertEqual(len(find.search(db, find.fts_query('جامع عمرو', True), None, 10)), 1)

    def test_search_finds_the_other_spellings_of_an_arabic_word(self):
        self.assertEqual(find.arabic_forms('Karnak'), ['Karnak'])
        self.assertEqual(find.arabic_forms('ادرك'), ['ادرك', 'أدرك', 'إدرك'])
        self.assertEqual(find.arabic_forms('أنه'), ['أنه', 'انه', 'إنه'])
        self.assertEqual(find.arabic_forms('علي'), ['علي', 'على'])
        self.assertLessEqual(len(find.arabic_forms('الاسكندراني')), 12)
        self.assertEqual(find.fts_query('Karnak ادرك', False), '"Karnak" AND ("ادرك" OR "أدرك" OR "إدرك")')
        db = self.books._open()
        # The page has «أخبرنى» and «أدرك جامع عمرو»; the query is typed without the hamza and with a dotted ya.
        self.assertEqual(db.execute('select count(*) from pages_fts where pages_fts match ?', ('"اخبرني"',)).fetchone()[0], 0)
        self.assertEqual(len(find.search(db, find.fts_query('اخبرني العلامة', False), None, 10)), 1)
        self.assertEqual(len(find.search(db, find.fts_query('ادرك جامع عمرو', True), None, 10)), 1)
        self.assertEqual(find.search(db, find.fts_query('ادرك جامع الأزهر', True), None, 10), [])



class HardFacts(unittest.TestCase):
    """The words of tools/cite/hard-facts.py --deep, on passages that writers had left out (reviews 7 to 9)."""

    def silent(self, kind: str, page: str, text: str) -> bool:
        on_page, in_text = HARD.DEEP[kind]
        return bool(on_page.search(page)) and not in_text.search(text)

    def test_a_text_that_tells_of_one_death_can_be_silent_on_another_deed(self):
        self.assertTrue(self.silent('torture', 'held, by beating with a double rod', 'Eight thieves confessed. The king was killed.'))
        self.assertFalse(self.silent('torture', 'held, by beating with a double rod', 'They were questioned under blows with a double rod.'))
        self.assertTrue(self.silent('captives', 'فنزل على بلبيس حتى أخذها عنوة فسبى أهلها', 'He burned the city and had his rival killed.'))
        self.assertTrue(self.silent('captives', 'Captivity which his majesty brought', 'Craftsmen are painted there.'))
        self.assertTrue(self.silent('massacre', 'he spared neither age nor sex', 'The vizier was killed.'))
        self.assertFalse(self.silent('massacre', 'he spared neither age nor sex', 'They killed people of every age.'))
        self.assertTrue(self.silent('women', 'even women of respectability were not safe', 'He rode through the streets at night.'))

    def test_every_kind_knows_a_page_and_a_text(self):
        for kind, (on_page, in_text) in HARD.DEEP.items():
            self.assertFalse(on_page.search('The king built a temple of white stone.'), kind)
            self.assertFalse(in_text.search('The king built a temple of white stone.'), kind)



class FetchCited(unittest.TestCase):
    """The tool that reads the cited web pages obeys robots.txt before anything else."""

    def test_a_site_that_shuts_out_everybody_or_claude_is_closed(self):
        self.assertTrue(FETCH.shut('User-agent: *\nDisallow: /'))
        self.assertTrue(FETCH.shut('User-agent: *\nAllow: /\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /'))
        self.assertTrue(FETCH.shut('# Text and data mining needs our permission.\nUser-agent: *\nAllow: /'))
        self.assertFalse(FETCH.shut('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin'))
        self.assertFalse(FETCH.shut(''))

    def test_the_longest_rule_decides_about_a_path(self):
        rules = 'User-agent: *\nDisallow: /w/\nDisallow: /*?print=\nAllow: /w/open\nDisallow: /end$'
        self.assertFalse(FETCH.allowed(rules, '/w/index.php'))
        self.assertTrue(FETCH.allowed(rules, '/w/open/page'))
        self.assertFalse(FETCH.allowed(rules, '/a?print=1'))
        self.assertFalse(FETCH.allowed(rules, '/end'))
        self.assertTrue(FETCH.allowed(rules, '/ending'))
        self.assertFalse(FETCH.allowed('User-agent: *\nAllow: /\n\nUser-agent: Claude-User\nDisallow: /news', '/news/1'))

    def test_the_wait_is_never_shorter_than_three_seconds(self):
        self.assertEqual(FETCH.delay('User-agent: *\nCrawl-delay: 1'), 3.0)
        self.assertEqual(FETCH.delay('User-agent: *\nCrawl-delay: 10\nDisallow: /x'), 10.0)

    def test_a_picture_is_not_read_as_a_page(self):
        self.assertIsNone(FETCH.reader('image/jpeg'))
        self.assertEqual(FETCH.reader('text/plain; charset=utf-8')('Zehn Männer'.encode()), 'Zehn Männer')

    def test_only_the_words_of_a_page_are_kept(self):
        page = '<html><head><style>p{}</style><script>x()</script></head><body><nav>Menu</nav><p>Ten men &amp; a boy.</p><footer>End</footer></body></html>'
        self.assertEqual(FETCH.words(page), 'Ten men & a boy.')


if __name__ == '__main__':
    unittest.main()
