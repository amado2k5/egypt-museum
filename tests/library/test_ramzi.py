"""Tests of the tools that read Ramzi's dictionary of the villages (tools/library/ramzi*.py): the words of an entry, the
match with a place, and what two readings of one page must have in common. The texts are short sentences in the fixed
words of the book. Run by tests/villages.test.ts, or: python3 tests/library/test_ramzi.py
"""
from __future__ import annotations

import collections
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'library'))
import ramzi  # noqa: E402
import ramzi_facts as facts  # noqa: E402
import ramzi_match as places  # noqa: E402
from ramzi_text import read_entry  # noqa: E402


def entry(*paragraphs: str, name: str = 'أبو الغيط', **more) -> dict:
    """An entry with one line a paragraph, all on page 100 of part 2."""
    return {'part': 2, 'page': 100, 'head': name, 'head2': name, 'list': name, 'list2': name, 'markaz': 'قليوب', 'province': 'القليوبية',
            'old': True, 'text': [[[100, p]] for p in paragraphs], **more}


def said(*paragraphs: str, name: str = 'أبو الغيط') -> dict:
    """{witness: (name, province)} of an entry."""
    r = read_entry([[[100, p]] for p in paragraphs], name)
    return {m['w'] + (f"-{m['ah']}" if 'ah' in m else ''): (m.get('name'), m.get('unit')) for m in r['mentions']}


class Letters(unittest.TestCase):
    def test_key_joins_spellings_and_drops_spaces(self):
        self.assertEqual(ramzi.key('أبو الغيط'), ramzi.key('ابوالغيط'))
        self.assertEqual(ramzi.key('منية'), ramzi.key('منيه'))
        self.assertEqual(ramzi.key('كَفْر الشيخ ١٢'), 'كفرالشيخ12')

    def test_likeness(self):
        self.assertEqual(ramzi.similar('قليوب', 'قليوب'), 1.0)
        self.assertGreater(ramzi.similar('الأبعادية', 'أبعادية'), 0.9)
        self.assertLess(ramzi.similar('قليوب', 'بنها'), 0.5)
        self.assertEqual(ramzi.similar('', 'بنها'), 0.0)
        self.assertAlmostEqual(ramzi.ratio('abcd', 'abxd'), 0.75)

    def test_shape_forgets_the_dots(self):
        self.assertEqual(places.shape('جزيره'), places.shape('حريره'))


class Lines(unittest.TestCase):
    def test_boxes_at_one_height_are_one_line_from_the_right(self):
        rows = ramzi.rows_of([['قديمة', 1, [0.3, 0.8, 0.2, 0.02]], ['قرية', 1, [0.6, 0.801, 0.2, 0.02]], ['وردت', 1, [0.6, 0.76, 0.2, 0.02]]])
        self.assertEqual([r['t'] for r in rows], ['قرية قديمة', 'وردت'])

    def test_the_list_of_contents(self):
        line = lambda t: {'p': t}  # noqa: E731
        got = ramzi.contents({34: [line('مديرية القليوبية'), line('(1) مركز قليوب'), line('(أ) البلاد القديمة'), line('أبو الغيط - أجهور الكبرى - سندبيس'),
                                   line('(ب) البلاد الحديثة'), line('باسوس - كفر الحارث .')]}, 34, 34)
        self.assertEqual([(g['name'], g['old']) for g in got], [('أبو الغيط', True), ('أجهور الكبرى', True), ('سندبيس', True), ('باسوس', False), ('كفر الحارث', False)])
        self.assertEqual({(g['markaz'], g['province']) for g in got}, {('مركز قليوب', 'مديرية القليوبية')})

    def test_names_find_their_headings_in_order(self):
        line = lambda t: {'p': t, 'l': 0.7, 'r': 0.9}  # noqa: E731
        lines = [line('أبو الغيط'), line('قرية قديمة وردت'), line('أجهور الصفرى'), line('سندبيس')]
        self.assertEqual(ramzi.align(['أبو الغيط', 'أجهور الصغرى', 'المنيرة', 'سندبيس'], lines, [0.9, 0.0, 0.9, 0.9]), [0, 2, None, 3])


class Words(unittest.TestCase):
    def test_a_witness_with_its_name_and_its_province(self):
        got = said('هى من القرى القديمة وردت فى قوانين ابن مماتى باسم جزيرة الغيط من أعمال الشرقية ، وفى التحفة من أعمال القليوبية ، وفى تاريع سنة ١٢٢٨ ه باسمها الحالى .')
        self.assertEqual(got, {'ibn-mammati': ('جزيرة الغيط', 'sharqiyya'), 'tuhfa': (None, 'qalyubiyya'), 'tari-1228': ('أبو الغيط', None)})

    def test_one_province_for_two_books_that_stand_together(self):
        got = said('وردت فى قوانين ابن مماتى وفى تحفة الإرشاد من أعمال الغربية .')
        self.assertEqual({w: u for w, (_, u) in got.items()}, {'ibn-mammati': 'gharbiyya', 'irshad': 'gharbiyya'})

    def test_a_book_that_does_not_have_the_village(self):
        self.assertEqual(said('هى من القرى القديمة ولم ترد فى قوانين ابن مماتى ولا فى التحفة من أعمال الغربية .'), {})

    def test_a_distorted_form_is_no_name(self):
        for word in ('محرفة', 'محترفة', 'مصحفة', 'مشوهة'):         # the second is how the scan reads the first
            self.assertEqual(said(f'وردت فى التحفة {word} باسم أبو العنط من أعمال القليوبية .')['tuhfa'], (None, 'qalyubiyya'), word)

    def test_another_book_between_ends_the_words_of_a_witness(self):
        got = said('وردت فى التحفة من أعمال القليوبية ، وفى كتاب الضوء اللامع باسم كوم الغيط ، ومن سنة ١٢٥٩ ه باسم نزلة الغيط .')
        self.assertEqual(got, {'tuhfa': (None, 'qalyubiyya')})

    def test_from_another_village_on_nothing_is_of_this_one(self):
        self.assertEqual(said('هى من القرى القديمة . ويشترك معها فى الزمام قرية أخرى تسمى الطواحين وردت فى التحفة باسم الطواحين من أعمال الشرقية .', name='القرين'), {})
        self.assertEqual(said('وأراضيها كانت تابعة لقرية قديمة تسمى طهماية وردت فى تحفة الإرشاد باسم طهما من أعمال الشرقية .', name='الإبراهيمية'), {})
        self.assertEqual(said('رابعا : أن مصيل وردت فى تحفة الإرشاد باسم محلة مصيل من أعمال البحيرة .', name='فوة'), {})
        self.assertEqual(said('وأما بلقس فقد وردت فى التحفة من أعمال القليوبية .'), {})
        self.assertIn('gone', read_entry([[[1, 'كان يوجد قرية قديمة تسمى الناوية وردت فى التحفة من أعمال البهنساوية .']]], 'زاوية الناوية'))

    def test_a_name_of_a_later_time_is_not_the_name_of_the_book_before_it(self):
        self.assertEqual(said('وردت فى التحفة ، وهى التى تعرف اليوم باسم محلة منوف بمركز طنطا .', name='منوف')['tuhfa'][0], None)
        self.assertEqual(said('ضبطها صاحب تاج العروس ، والظاهر أنه عمل فيها معمل للبارود فعرفت باسم إتييه باروت .', name='إتياى البارود')['taj'][0], None)
        self.assertEqual(said('وردت فى دليل سنة ١٢٢٤ ه وكانت معروفة على لسان العامة باسم شيبين القناطر .', name='شبين القناطر')['dalil-1224'][0], None)

    def test_the_original_name(self):
        of = lambda text, name='ميت غمر': read_entry([[[7, text]]], name).get('original')  # noqa: E731
        self.assertEqual(of('هى من القرى القديمة اسمها الأصلى منية غمر وردت به فى نزهة المشتاق .'), {'name': 'منية غمر', 'p': 7})
        self.assertEqual(of('دلنى البحث على أنها كانت تسمى العسكرية ، وردت فى التحفة .'), {'name': 'العسكرية', 'p': 7, 'found': True})
        self.assertEqual(of('هذه القرية هى التى كانت تسمى البرلس .'), {'name': 'البرلس', 'p': 7})
        self.assertIsNone(of('لمجاورتها لناحية جريس التى كانت تسمى قديما الجريسات .', 'أشمون'))
        self.assertIsNone(of('وذكر بعض المؤرخين أن الطور كانت تسمى قديما ، رايتو ، وهذا خطأ .', 'الطور'))
        self.assertIsNone(of('وأهلها يقولون إنها كانت تسمى بنى السيوف .', 'بنى سويف'))

    def test_after_a_change_of_name_the_later_book_has_the_later_name(self):
        got = said('هى من القرى القديمة، إسمها الأصلى قمبشا ، وردت فى تاريخ الفيوم وبلاده، وفى التحفة من الأعمال الفيومية ، ثم حرف إسمها الى قلمشا ، '
                   'وردت به فى تربيع سنة ٩٣٣ ه .', name='قلمشاه')
        self.assertEqual({w: n for w, (n, _) in got.items()}, {'fayyum': 'قمبشا', 'tuhfa': 'قمبشا', 'tarabi-933': 'قلمشا'})
        got = said('هى من القرى القديمة، اسمها الأصلى شقاقيل ، وردت به فى قوانين ابن مماتى ، ثم حرف إلى شقلقيل ، فوردت به فى تحفة الارشاد .', name='شقلقيل')
        self.assertEqual({w: n for w, (n, _) in got.items()}, {'ibn-mammati': 'شقاقيل', 'irshad': 'شقلقيل'})

    def test_the_books_right_after_the_original_name_have_it(self):
        got = said('قرية قديمة اسمها الأصلى بيوقة وردت فى قوانين ابن مماتى وفى تحفة الارشاد من اعمال الغربية وفى التحفة أبيوقة من الاعمال المذكورة وفى تاريع سنة ١٢٢٨ ه باسمها الحالى .', name='أبيوقا')
        self.assertEqual({w: n for w, (n, _) in got.items()}, {'ibn-mammati': 'بيوقة', 'irshad': 'بيوقة', 'tuhfa': 'أبيوقة', 'tari-1228': 'أبيوقا'})
        # A sentence between the name and the book tells of something else.
        got = said('اسمها الأصلى بيوقة نسبة إلى جماعة نزلوا بها ، وردت فى قوانين ابن مماتى من اعمال الغربية .', name='كفر عمار')
        self.assertEqual(got['ibn-mammati'][0], None)

    def test_two_villages_that_a_register_has_in_one_line(self):
        got = said('اسمها الأصلى منية السلاميين وردت به مع منية أبو الحارث باسم منيتى السلاميين وأبو الحارث فى قوانين ابن مماتى وفى ن م د من أعمال السمنودية '
                   'ووردت فى تحفة الإرشاد محرفة باسم منية السلاطين .', name='السلامية')
        self.assertEqual(got['ibn-mammati'], ('منية السلاميين', 'samannudiyya'))

    def test_a_name_ends_where_the_sentence_goes_on(self):
        for tail in ('ثم حرف اسمها', 'لأنها تتاخم النيل', 'وهو اسمها الحالى', 'بمركز بنها', 'المستجدة من ترعة أبو المنجا'):
            self.assertEqual(said(f'وردت فى التحفة باسم منية العطار {tail} .')['tuhfa'][0], 'منية العطار', tail)
        self.assertEqual(said('وردت فى التحفة باسم بلة المستجدة .')['tuhfa'][0], 'بلة المستجدة')

    def test_where_a_village_came_from(self):
        of = lambda text: read_entry([[[9, text]]], 'كفر سعد').get('origin')  # noqa: E731
        self.assertEqual(of('أصلها من توابع ناحية ميت أبو غالب ثم فصلت عنها فى تاريع سنة ١٢٢٨ ه .'), {'of': 'ميت أبو غالب', 'p': 9, 'ah': 1228})
        self.assertEqual(of('أصلها من توابع ناحية الأقصر ثم فصلت عنها فى العهد العثمانى .'), {'of': 'الأقصر', 'p': 9, 'era': 'ottoman'})
        self.assertIsNone(of('هى من القرى القديمة .'))
        self.assertEqual(read_entry([[[9, 'تكونت من الوجهة الإدارية بقرار فى سنة ١٩٢٣ .']]], 'أولاد صقر').get('made'), {'ce': 1923, 'p': 9, 'by': 'administration'})

    def test_from_one_district_to_another(self):
        got = read_entry([[[9, 'وكانت تابعة لمركز الزقازيق فلما أنشئ مركز أبو حماد فى سنة ١٩٤٠ ألحقت به لقربها منه .']]], 'القرين')['moves']
        self.assertEqual(got, [{'from': 'الزقازيق', 'to': 'أبو حماد', 'ce': 1940, 'p': 9}])


class Facts(unittest.TestCase):
    WORDS = 'هى من القرى القديمة وردت فى قوانين ابن مماتى باسم {} من أعمال الشرقية .'

    def test_both_readings_must_agree(self):
        count: collections.Counter = collections.Counter()
        same = facts.facts_of(entry(self.WORDS.format('جزيرة الغيط')), entry(self.WORDS.format('جزيرة الغيط')), count)
        self.assertEqual(same['old'], [{'t': 'جزيرة الغيط', 'w': ['ibn-mammati'], 'p': 100}])
        self.assertEqual(same['units'], [{'u': 'sharqiyya', 'w': ['ibn-mammati'], 'p': 100}, {'m': 'قليوب', 'of': 'القليوبية', 'y': 1945, 'p': 100}])
        other = facts.facts_of(entry(self.WORDS.format('جزيرة الغيط')), entry(self.WORDS.format('جزيرة العنط')), count)
        self.assertNotIn('old', other)
        self.assertEqual(count['name left out: the readings differ'], 1)
        far = facts.facts_of(entry(self.WORDS.format('جزيرة الغيط')), entry(self.WORDS.format('جزيرة الغيط').replace('الشرقية', 'الغربية')), count)
        self.assertEqual([u for u in far['units'] if 'w' in u], [])

    def test_a_book_older_than_a_new_village_speaks_of_another_place(self):
        count: collections.Counter = collections.Counter()
        e = entry(self.WORDS.format('جزيرة الغيط'), old=False)
        self.assertNotIn('old', facts.facts_of(e, e, count))
        self.assertEqual(sum(v for k, v in count.items() if k.startswith('older book cited')), 1)

    def test_the_word_for_a_chief_town_is_no_part_of_the_name(self):
        e = entry('وردت فى الانتصار باسم المدينة قليوب .', name='قليوب')
        self.assertNotIn('old', facts.facts_of(e, e, collections.Counter()))

    def test_a_name_that_nothing_else_has_needs_the_eye(self):
        e = entry(self.WORDS.format('شبراهارس'))
        known = facts.Known([{42: 'منية العطار\nشبرا هارس'}], ['قليوب'])

        def settled(eye: dict, name: str) -> tuple[list, list]:
            r, unread = {'id': 'place/x', 'v': 2, 'p': 100, 'name': 'أبو الغيط', 'old': [{'t': name, 'w': ['tuhfa'], 'p': 100}]}, []
            facts.settle(r, e, known, eye, set(), collections.Counter(), unread)
            return [o['t'] for o in r.get('old', [])], unread
        self.assertEqual(settled({}, 'شبرا هارس'), (['شبرا هارس'], []), 'part 1 has it')
        self.assertEqual(settled({}, 'دمقلت')[0], [])
        self.assertEqual(settled({}, 'دمقلت')[1][0][3], 'دمقلت')
        at = (2, 100, 'old', 'دمقلت')
        self.assertEqual(settled({at: {'read': 'دمقلت'}}, 'دمقلت')[0], ['دمقلت'], 'read by eye, and right')
        self.assertEqual(settled({at: {'read': 'دمقلت', 'is': 'دملقت'}}, 'دمقلت')[0], ['دملقت'], 'read by eye, and corrected')
        self.assertEqual(settled({at: {'read': 'دمقلت', 'is': None}}, 'دمقلت')[0], [], 'not a name of the village')

    def test_two_villages_in_one_line_are_not_one_name(self):
        self.assertFalse(facts.one_name('الجريسات والجريسان'))
        self.assertFalse(facts.one_name('كفر'))
        self.assertTrue(facts.one_name('منية بنى سلسيل'))


class Matching(unittest.TestCase):
    """Five villages teach the tool that the markaz of Qalyub lies in the district d1 of today."""

    @staticmethod
    def place(pid: str, name: str, dist: str = 'd1', kind: str = 'village', geo=(30.2, 31.2), listed: bool = True) -> dict:
        return {'id': pid, 'kind': kind, 'gov': 'EG14', 'dist': dist, 'geo': list(geo), 'listed': listed, 'keys': {ramzi.key(name)}, 'label': pid, 'ar': name}

    LEARN = ['سندبيس', 'بلقس', 'طنان', 'نامول', 'ميت حلفا']

    def run_with(self, names: list[str], more: list[dict]) -> list[dict]:
        entries = [entry(name=n) for n in self.LEARN + names]
        return places.match(entries, [self.place(f'place/l{i}', n) for i, n in enumerate(self.LEARN)] + more)[0][len(self.LEARN):]

    def test_name_and_district(self):
        got = self.run_with(['أبو الغيط'], [self.place('place/a', 'أبو الغيط'), self.place('place/b', 'أبو الغيط', dist='d9', listed=False)])
        self.assertEqual(got[0]['id'], 'place/a')

    def test_two_places_of_the_name_are_left_out(self):
        got = self.run_with(['أبو الغيط'], [self.place('place/a', 'أبو الغيط'), self.place('place/b', 'أبو الغيط', geo=(30.4, 31.4))])
        self.assertNotIn('id', got[0])
        self.assertEqual(got[0]['why'], 'more than one place has the name')

    def test_two_entries_of_the_name_are_left_out(self):
        got = self.run_with(['أبو الغيط', 'أبو الغيط'], [self.place('place/a', 'أبو الغيط')])
        self.assertEqual([r.get('id') for r in got], [None, None])

    def test_another_district_is_no_match(self):
        got = self.run_with(['أبو الغيط'], [self.place('place/b', 'أبو الغيط', dist='d9', geo=(31.4, 31.2))])
        self.assertNotIn('id', got[0])

    def test_a_dot_that_the_scan_lost(self):
        got = self.run_with(['أبو العبط'], [self.place('place/a', 'أبو الغيط')])
        self.assertEqual((got[0].get('id'), got[0].get('way')), ('place/a', 'shape'))

    def test_the_seat_of_a_district_is_the_city_of_that_name(self):
        got = self.run_with(['قليوب'], [self.place('place/qalyub', 'قليوب', dist='urban', kind='city', listed=False), self.place('place/v', 'قليوب', dist='d9', geo=(31.4, 31.2), listed=False)])
        self.assertEqual((got[0].get('id'), got[0].get('way')), ('place/qalyub', 'seat'))


if __name__ == '__main__':
    unittest.main()
