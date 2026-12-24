"""Unit tests of tools/ingest/library-matches.py. Run by tests/library-matches.test.ts, or:
python3 tests/library/test_matches.py

The index of the library is not needed: the tests build a small index of their own in a temporary folder.
"""
from __future__ import annotations

import importlib.util
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('library_matches', ROOT / 'tools' / 'ingest' / 'library-matches.py')
lm = importlib.util.module_from_spec(spec)
sys.modules['library_matches'] = lm
spec.loader.exec_module(lm)


class Names(unittest.TestCase):
    def test_words_as_the_index_sees_them(self):
        self.assertEqual(lm.tokens("St. Michael's Monastery"), ['st', 'michael', 's', 'monastery'])
        self.assertEqual(lm.tokens('Dayr al-Baḥrī'), ['dayr', 'al', 'bahri'])
        self.assertEqual(lm.tokens('معبد آمون'), ['معبد', 'امون'])
        self.assertEqual(lm.tokens('—'), [])

    def test_names_of_a_record(self):
        rec = {'label': 'Amun', 'names': [
            {'t': 'آمون', 'lang': 'ar'}, {'t': 'Amon Ra', 'lang': 'en', 'type': 'variant'},
            {'t': 'amon-ra', 'lang': 'en', 'type': 'variant'}, {'t': '𓇋𓏠𓈖', 'lang': 'und', 'type': 'native'},
            {'t': 'Amón', 'lang': 'es'}, {'t': 'Ἄμμων', 'lang': 'grc', 'type': 'variant'}]}
        self.assertEqual(lm.names_of(rec), ['amun', 'امون', 'amon ra'])

    def test_short_names(self):
        self.assertTrue(lm.too_short(['amun']))
        self.assertTrue(lm.too_short(['kv17']))
        self.assertFalse(lm.too_short(['horus']))
        self.assertFalse(lm.too_short(['abu', 'mina']))
        self.assertFalse(lm.too_short(['ra', 'ii']))

    def test_volume_labels(self):
        self.assertEqual(lm.volume_label('2'), 2)
        self.assertEqual(lm.volume_label('35-n4-6'), '35-n4-6')
        self.assertEqual(lm.volume_label('02'), '02')

    def test_one_key_for_the_editions_of_a_work(self):
        a = lm.work_key('Monumental history of Egypt', 'Osburn, William, 1793-1875')
        b = lm.work_key('The monumental history of Egypt [microform] as recorded on the ruins', 'Osburn, William')
        self.assertEqual(a, b)
        self.assertNotEqual(a, lm.work_key('Monumental history of Egypt', 'Sharpe, Samuel'))
        self.assertNotEqual(lm.work_key('A history of Egypt from the earliest times', 'Budge, E. A. Wallis'),
                            lm.work_key('A history of Egypt under the Pharaohs', 'Budge, E. A. Wallis'))
        self.assertNotEqual(lm.work_key('History of Egypt'), lm.work_key('History of Egypt, part two'))


def place(slug: str, kind: str, label: str, holder: str | None = None, geo=None, imp: int = 2, *names) -> tuple[str, dict]:
    return 'place', {'id': f'place/{slug}', 'kind': kind, 'label': label, 'imp': imp, **({'geo': geo} if geo else {}),
                     'names': [{'t': t, 'lang': 'ar' if ord(t[0]) > 1500 else 'en', **({'type': 'variant'} if ord(t[0]) < 1500 else {})} for t in names],
                     'rel': [['located_in', f'place/{holder}', {}]] if holder else []}


class WhoCarriesAName(unittest.TestCase):
    """A name says which record is meant only when one record carries it."""
    RECORDS = [
        place('minya-governorate', 'governorate', 'Minya Governorate'), place('faiyum-governorate', 'governorate', 'Faiyum Governorate'),
        place('gharbia-governorate', 'governorate', 'Gharbia Governorate'),
        place('markaz-mallawi', 'district', 'Markaz Mallawi', 'minya-governorate'), place('markaz-tamiya', 'district', 'Markaz Tamiya', 'faiyum-governorate'),
        place('al-rawda-1', 'village', 'Al-Rawda Island', 'markaz-mallawi', None, 2, 'Ar Rawdah Village'), place('al-rawda-2', 'village', 'Ar Rawdah Village', 'markaz-tamiya'),
        place('tanta', 'city', 'Tanta', 'gharbia-governorate', [30.79, 31.0], 1), place('markaz-tanta', 'district', 'Markaz Tanta', 'gharbia-governorate', [30.7, 31.1], 2, 'Tanta'),
        place('mansoura', 'city', 'Mansoura', 'gharbia-governorate', None, 1), place('mansoura-hamlet', 'hamlet', 'Mansoura', 'markaz-tamiya', None, 3),
        place('al-qasr', 'village', 'Al-Qasr', 'markaz-tamiya', None, 2, 'القصر'), place('may', 'city', '15th of May', None, None, 2),
        place('abbas', 'village', 'Abbas', 'markaz-tamiya'), place('shaba', 'village', 'Shabas', 'markaz-tamiya'), place('shabas-ash', 'village', 'Shabas al-Shuhada', 'markaz-tamiya'),
        ('person', {'id': 'person/abbas-i', 'label': 'Abbas I', 'imp': 1, 'names': [{'t': 'Abbas', 'lang': 'en', 'type': 'variant'}]}),
        ('person', {'id': 'person/menes', 'label': 'Menes', 'imp': 1}), ('person', {'id': 'person/narmer', 'label': 'Narmer', 'imp': 1, 'names': [{'t': 'Menes', 'lang': 'en', 'type': 'variant'}]}),
        ('monument', {'id': 'monument/tomb-of-x', 'label': 'Tomb of X', 'imp': 2, 'names': [{'t': 'Grab 2', 'lang': 'de', 'type': 'variant'}, {'t': 'Tanta', 'lang': 'en', 'type': 'variant'}]}),
        ('person', {'id': 'person/fath', 'label': 'Ibn Qalaqis', 'imp': 2, 'names': [{'t': 'أبو الفتح', 'lang': 'ar', 'type': 'variant'}]}),
        ('monument', {'id': 'monument/amr-fustat', 'label': 'Mosque of Amr', 'imp': 1, 'names': [{'t': 'مسجد عمرو بن العاص', 'lang': 'ar'}]}),
        ('monument', {'id': 'monument/amr-damietta', 'label': 'Mosque of Amr in Damietta', 'imp': 3, 'names': [{'t': 'جامع عمرو بن العاص', 'lang': 'ar'}]}),
        ('event', {'id': 'event/battle-of-tanta', 'label': 'Battle of Tanta', 'imp': 2, 'names': [{'t': 'Tanta', 'lang': 'en', 'type': 'variant'}, {'t': 'الديك', 'lang': 'ar', 'type': 'variant'}]}),
        ('person', {'id': 'person/qaitbay', 'label': 'Qaitbay', 'imp': 1, 'names': [{'t': 'قايتباي', 'lang': 'ar'}]}),
        ('person', {'id': 'person/amenemhat-1', 'label': 'Amenemhat', 'imp': 2}), ('person', {'id': 'person/amenemhat-2', 'label': 'Amenemhat', 'imp': 2}),
    ]

    def setUp(self):
        self.carriers = lm.Carriers(self.RECORDS, {'qasr', 'قصر'})

    def keys(self, rid):
        return self.carriers.keys(*next((c, r) for c, r in self.RECORDS if r['id'] == rid))

    def test_a_name_of_several_places_needs_the_district_near_it(self):
        own, shared, out = self.keys('place/al-rawda-1')
        self.assertEqual(own, ['al rawda island'])
        self.assertEqual(sorted(shared['ar rawdah village']), ['mallawi', 'minya'])
        self.assertEqual(sorted(self.keys('place/al-rawda-2')[1]['ar rawdah village']), ['faiyum', 'tamiya'])

    def test_a_town_and_its_district_are_one_place(self):
        self.assertEqual(self.keys('place/tanta')[0], ['tanta'])
        self.assertEqual(self.keys('place/markaz-tanta'), (['markaz tanta'], {}, ['tanta']))

    def test_the_best_known_record_keeps_its_name(self):
        self.assertEqual(self.keys('place/mansoura')[0], ['mansoura'])
        self.assertEqual(self.keys('place/mansoura-hamlet'), ([], {}, ['mansoura']))
        self.assertEqual(self.keys('person/menes')[0], ['menes'])
        self.assertEqual(self.keys('person/narmer')[2], ['menes'])

    def test_two_people_of_one_name_have_no_list_by_it(self):
        self.assertEqual(self.keys('person/amenemhat-1'), ([], {}, ['amenemhat']))

    def test_a_common_word_a_person_or_a_date_is_no_place(self):
        for rid in ('place/al-qasr', 'place/may', 'place/abbas'):
            self.assertEqual(self.keys(rid)[:2], ([], {}), rid)

    def test_a_second_name_of_a_building_that_says_something_else(self):
        self.assertEqual(self.keys('monument/tomb-of-x'), (['tomb of x'], {}, ['grab 2', 'tanta']))
        self.assertEqual(self.keys('person/fath'), (['ibn qalaqis'], {}, ['ابو الفتح']))

    def test_a_mosque_is_masjid_or_jami(self):
        self.assertEqual(self.keys('monument/amr-fustat')[0], ['mosque of amr', 'مسجد عمرو بن العاص'])
        self.assertEqual(self.keys('monument/amr-damietta'), (['mosque of amr in damietta'], {}, ['جامع عمرو بن العاص']))

    def test_an_event_is_not_the_place_and_an_arabic_name_of_one_word_is_a_word(self):
        self.assertEqual(self.keys('event/battle-of-tanta'), (['battle of tanta'], {}, ['tanta', 'الديك']))
        self.assertEqual(self.keys('person/qaitbay')[0], ['qaitbay', 'قايتباي'])
        def word(cls, key, imp=2, *names):
            return lm.a_word(cls, {'label': 'X', 'imp': imp, 'names': [{'t': n, 'lang': 'ar'} for n in names]}, key)
        self.assertTrue(word('place', 'الداخله', 1), 'al-Dakhla is "the one inside"')
        self.assertTrue(word('place', 'عباسية', 1, 'العباسية', 'عباسية'))
        self.assertTrue(word('place', 'قرية دموه'))
        self.assertFalse(word('place', 'كفر الخضرة'))
        self.assertFalse(word('place', 'دندرة', 1))

    def test_an_arabic_name_of_two_words_belongs_to_many_people(self):
        def word(key, imp=2):
            return lm.a_word('person', {'label': 'X', 'imp': imp}, key)
        self.assertTrue(word('محمد فوزي'))
        self.assertTrue(word('مراد بك', 1), 'a title makes no name')
        for key in ('ابن بطوطة', 'المستنصر بالله', 'مصطفى الثالث', 'عز الدين بن عبد السلام'):
            self.assertFalse(word(key), key)
        self.assertFalse(word('سعد زغلول', 1))
        self.assertTrue(lm.a_word('monument', {'label': 'X', 'imp': 3}, 'جامع البحر'), 'each town has one')

    def test_a_name_of_two_words(self):
        self.assertEqual([lm.of_words(k) for k in ('al mustansir', 'الداخلة', 'kafr damallash', 'كفر دملاش')], [1, 1, 2, 2])

    def test_a_new_list_comes_only_from_a_sure_name(self):
        def sure(rid, own, shared=None):
            cls, rec = next((c, r) for c, r in self.RECORDS if r['id'] == rid)
            return lm.sure(self.carriers, cls, rec, own, shared or {})
        self.assertEqual(sure('event/battle-of-tanta', ['battle of tanta']), ([], {}))
        self.assertEqual(sure('person/qaitbay', ['qaitbay', 'الواثق بالله', 'عز الدين بن عبد السلام']), (['عز الدين بن عبد السلام'], {}))
        self.assertEqual(sure('place/shaba', ['kafr shabas', 'كفر شباس', 'الشيخ عبد الله', 'صلاح الدين']),
                         (['kafr shabas'], {'كفر شباس': ['tamiya', 'faiyum']}))

    def test_a_village_with_a_name_of_one_word_needs_its_district(self):
        self.assertEqual(self.keys('place/shaba')[1], {'shabas': ['tamiya', 'faiyum']})
        self.assertEqual(self.keys('place/shabas-ash')[0], ['shabas al shuhada'])


class Picking(unittest.TestCase):
    WHERE = {1: ('source/a', 0), 2: ('source/a', 0), 3: ('source/a', 1), 4: ('source/b', 0), 5: ('source/c', 0)}

    def test_one_hit_per_book_best_pages_first(self):
        pages = {1: 0.5, 2: 1.9, 3: 1.2, 4: 2.0, 5: 0.1}
        hits = lm.pick(pages, self.WHERE.get)
        self.assertEqual(hits, [{'s': 'source/b', 'row': 4, 'n': 1}, {'s': 'source/a', 'row': 2, 'n': 3},
                                {'s': 'source/c', 'row': 5, 'n': 1}])

    def test_equal_scores_give_a_fixed_order(self):
        pages = {1: 1.0, 3: 1.0, 4: 1.0, 5: 1.0}
        hits = lm.pick(pages, self.WHERE.get)
        self.assertEqual([(h['s'], h['row']) for h in hits], [('source/a', 1), ('source/b', 4), ('source/c', 5)])

    def test_only_one_edition_of_a_work(self):
        pages = {1: 0.5, 4: 2.0, 5: 1.0}
        works = {'source/a': 'osburn|history', 'source/b': 'osburn|history', 'source/c': 'petrie|history'}
        hits = lm.pick(pages, self.WHERE.get, works)
        self.assertEqual([h['s'] for h in hits], ['source/b', 'source/c'])

    def test_at_most_eight_hits(self):
        pages = {i: float(i) for i in range(1, 21)}
        hits = lm.pick(pages, lambda rowid: (f'source/book-{rowid:02d}', 0))
        self.assertEqual(len(hits), 8)
        self.assertEqual(hits[0]['s'], 'source/book-20')


class Shards(unittest.TestCase):
    def test_files_stay_under_the_limit_and_old_files_go(self):
        with tempfile.TemporaryDirectory() as tmp:
            old_out, old_max = lm.OUT, lm.MAX_FILE
            lm.OUT, lm.MAX_FILE = Path(tmp), 100
            try:
                (Path(tmp) / 'person-07.jsonl').write_text('old\n', encoding='utf-8')
                (Path(tmp) / 'im-sources.jsonl').write_text('keep\n', encoding='utf-8')
                lines = [json.dumps({'id': f'person/p{i:02d}', 'hits': []}) for i in range(10)]
                files = lm.write_shards('person', lines)
                self.assertGreater(len(files), 1)
                self.assertFalse((Path(tmp) / 'person-07.jsonl').exists())
                self.assertTrue((Path(tmp) / 'im-sources.jsonl').exists())
                read = []
                for name in files:
                    data = (Path(tmp) / name).read_bytes()
                    self.assertLessEqual(len(data), 100)
                    read += data.decode('utf-8').splitlines()
                self.assertEqual(read, lines)
                self.assertEqual(lm.write_shards('deity', []), [])
            finally:
                lm.OUT, lm.MAX_FILE = old_out, old_max


def build_index(folder: Path) -> Path:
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
    filler = 'the river and the fields and the people of the land ' * 6
    volumes = [
        ('egyptology/open-1/open-1', {1: 'Title page', 5: 'Hatshepsut. Hatshepsut. Hatshepsut built here.',
                                      9: 'A long page. ' + filler + ' Hatshepsut is named once.'}),
        ('egyptology/open-2/open-2', {2: 'The queen Hatasu and the temple of Karnak.', 3: 'Karnak again.'}),
        ('egyptology/closed/closed', {4: 'Hatshepsut in a book that is in copyright.'}),
        ('egyptology/gutenberg-9/pg9', {1: 'Hatshepsut in a text without pages.'}),
    ]
    for vol_id, (path, pages) in enumerate(volumes, start=1):
        db.execute('INSERT INTO books VALUES (?, ?, ?, ?, ?)', (f'b{vol_id}', 'egyptology', '', '', 'test'))
        db.execute('INSERT INTO volumes VALUES (?, ?, ?, ?, ?, ?)', (vol_id, f'b{vol_id}', path, '', 10, ''))
        for page, text in pages.items():
            db.execute('INSERT INTO pages(vol_id, page, text) VALUES (?, ?, ?)', (vol_id, page, text))
    db.commit()
    db.close()
    return index


class TheAgeOfABook(unittest.TestCase):
    def test_the_last_year_that_a_text_can_know_of(self):
        self.assertEqual(lm.written_by('Baikie, James, 1866-1931', 1924), 1924)
        self.assertEqual(lm.written_by('Wilkinson, John Gardner, 1797-1875', 1878), 1875, 'printed after his death')
        self.assertEqual(lm.written_by('Peet, T. Eric (Thomas Eric), 1882-1934', 1830), 1934, 'an impossible year')
        self.assertEqual(lm.written_by('Birch, Samuel, 1813-1885; Society of Biblical Archaeology', 1890), 1890,
                         'the years of the second author are not known')
        self.assertEqual(lm.written_by('Champollion, Jean-François, 1790-1832', None), 1832)
        self.assertIsNone(lm.written_by('', None))

    def test_the_first_year_in_which_a_record_can_be_named(self):
        self.assertEqual(lm.named_from('person', {'start': {'y': 1874}}), 1889)
        self.assertEqual(lm.named_from('person', {'start': {'y': -1507}}), -1507)
        self.assertEqual(lm.named_from('work', {'start': {'y': 1997}}), 1997)
        self.assertIsNone(lm.named_from('place', {}))

    def test_the_list_of_books_names_records_that_are_there(self):
        ids = set()
        for file in (lm.DATA / 'source').glob('*.jsonl'):
            ids |= {json.loads(line)['id'] for line in file.read_text(encoding='utf-8').splitlines() if line.strip()}
        books = json.loads(lm.BOOKS.read_text(encoding='utf-8'))
        for sid, *rest in books['leave_out'] + books['written']:
            self.assertIn(sid, ids)
            self.assertGreater(len(rest[-1]), 20, f'{sid} has a reason')
        records = {rec['id'] for _, rec in lm.load_records({'work'})}
        self.assertIn('work/story-of-sinuhe', records)
        self.assertNotIn('work/destiny', records, 'a film')
        for rid, reason in books['not_searched']:
            self.assertNotIn(rid, records)
            self.assertGreater(len(reason), 20, f'{rid} has a reason')
        listed = {info[0] for info in lm.load_books().values()}
        self.assertFalse(listed & {row[0] for row in books['leave_out']})
        written = lm.load_written()
        self.assertTrue(all(written[sid] == year for sid, year, _ in books['written']))


class WithIndex(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        folder = Path(cls.tmp.name)
        cls.index = build_index(folder)
        # Folder -> (source id, order of the volume, volume label, no pages). The closed book is not listed.
        cls.books = {
            'egyptology/open-1/open-1': ('source/open-one', 0, '1', False),
            'egyptology/open-2/open-2': ('source/open-two', 1, '2', False),
            'egyptology/gutenberg-9/pg9': ('source/a-text', 0, '1', True),
        }
        cls.cache = folder / 'work' / 'search-cache.jsonl'
        cls.lib = lm.Library(cls.index, cls.books, cls.cache)

    @classmethod
    def tearDownClass(cls):
        cls.lib.close()
        cls.lib.db.close()
        cls.tmp.cleanup()

    def test_a_search_sees_only_the_open_books(self):
        found = self.lib.search('hatshepsut')
        self.assertEqual(found['n'], 3, 'two pages of the open book and the text without pages')
        scores = dict((row, score) for row, score in found['rows'])
        dense, thin = [r for r in scores if self.lib.page(r) == 5][0], [r for r in scores if self.lib.page(r) == 9][0]
        self.assertGreater(scores[dense], scores[thin], 'a page that names her three times is better')
        self.assertTrue(all(0 < s <= 2.2 for s in scores.values()))
        self.assertEqual(self.lib.search('no such name')['n'], 0)

    def test_the_hits_of_a_record(self):
        result = lm.match_record(self.lib, ['hatshepsut', 'hatasu', 'amun', 'karnak'])
        self.assertEqual(result['short'], ['amun'])
        self.assertEqual(result['used'], ['hatshepsut', 'hatasu', 'karnak'])
        self.assertEqual(result['hits'][0], {'s': 'source/open-one', 'v': 1, 'p': 5, 'n': 2})
        by_source = {h['s']: h for h in result['hits']}
        self.assertEqual(by_source['source/open-two'], {'s': 'source/open-two', 'v': 2, 'p': 3, 'n': 2})
        self.assertEqual(by_source['source/a-text'], {'s': 'source/a-text', 'n': 1}, 'no page for a text without pages')

    def test_a_shared_name_counts_only_near_the_other_name(self):
        everywhere = lm.match_record(self.lib, ['hatshepsut'])
        near = lm.match_record(self.lib, [], shared={'hatshepsut': ['karnak']})
        self.assertLess(sum(h['n'] for h in near['hits']), sum(h['n'] for h in everywhere['hits']))
        self.assertEqual(lm.match_record(self.lib, [], shared={'hatshepsut': ['nowhere']})['hits'], [])

    def test_a_book_that_the_record_links_already_gives_no_second_link(self):
        hits = lm.match_record(self.lib, ['hatshepsut', 'karnak'], linked={'source/open-one'})['hits']
        self.assertEqual({h['s'] for h in hits}, {'source/open-two', 'source/a-text'})
        village = {'src': [{'id': 'source/ramzi', 'loc': 'v.2 p.5'}, {'id': 'source/wikidata'}]}
        self.assertEqual(lm.linked_books('place', village), {'source/ramzi'})
        self.assertEqual(lm.linked_books('person', village), set())

    def test_a_book_cannot_name_what_is_younger_than_itself(self):
        written = {'source/open-one': 1902, 'source/open-two': 1852}
        def books(since):
            return {h['s'] for h in lm.match_record(self.lib, ['hatshepsut', 'karnak'], since=since,
                                                    written=written)['hits']}
        everything = {'source/open-one', 'source/open-two', 'source/a-text'}
        self.assertEqual(books(None), everything, 'a record without a beginning')
        self.assertEqual(books(-1479), everything)
        self.assertEqual(books(1889), {'source/open-one', 'source/a-text'}, 'the text of unknown age stays')
        self.assertEqual(books(1997), {'source/a-text'})

    def test_a_name_on_too_many_pages_is_left_out(self):
        rules = dict(lm.RULES, max_pages=1)
        result = lm.match_record(self.lib, ['hatshepsut', 'hatasu'], None, rules)
        self.assertEqual((result['common'], result['used']), (['hatshepsut'], ['hatasu']))
        self.assertEqual([h['s'] for h in result['hits']], ['source/open-two'])

    def test_searches_are_kept_for_the_next_run(self):
        self.lib.search('karnak')
        self.lib.cache_out.flush()
        again = lm.Library(self.index, self.books, self.cache)
        try:
            self.assertIn('karnak', again.cache)
            before = again.queries
            self.assertEqual(again.search('karnak')['n'], 2)
            self.assertEqual(again.queries, before, 'no new search')
        finally:
            again.close()
            again.db.close()
        # Another set of open books makes the kept searches void.
        fewer = dict(list(self.books.items())[:1])
        other = lm.Library(self.index, fewer, Path(self.tmp.name) / 'work' / 'other-cache.jsonl')
        try:
            self.assertNotEqual(other.setup, self.lib.setup)
        finally:
            other.close()
            other.db.close()


if __name__ == '__main__':
    unittest.main()
