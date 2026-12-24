"""Tests of tools/library/ramzi_lost.py: the places that are gone, the land that they lay on, and what the books say of them."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'library'))
import ramzi_lost  # noqa: E402

GONE = 'وردت فى التحفة من أعمال الغربية . وبالبحث عن هذه القرية تبين لى أنها اندثرت ومكانها اليوم عزبة شاكر الواقعة بحوض البر رقم 7 بأراضى ناحية كفر حجازى بمركز المحلة الكبرى بمديرية الغربية .'


class Land(unittest.TestCase):
    def test_the_village_of_the_land_and_its_markaz(self):
        land = ramzi_lost.land_of(GONE)
        self.assertIn('كفر حجازى', land['of'])
        self.assertEqual(land['markaz'], 'المحلة الكبرى')
        self.assertEqual(ramzi_lost.now_of(land['now']), 'عزبة شاكر')

    def test_land_that_was_added_to_a_village(self):
        land = ramzi_lost.land_of('وردت فى التحفة من أعمال الدقهلية . وبالبحث تبين لى أن وحدتها ألغيت وأضيف زمامها إلى ناحية المخزن بمركز السنبلاوين بمديرية الدقهلية .')
        self.assertIn('المخزن', land['of'])

    def test_a_field_that_still_exists_is_no_place_that_is_gone(self):
        self.assertFalse(ramzi_lost.land_of('هو حوض لا يزال موجودا بأراضى ناحية الحدين بمركز كوم حماده بمديرية البحيرة .'))

    def test_an_entry_that_only_leads_to_another_name(self):
        self.assertFalse(ramzi_lost.land_of('انظر دشنا قاعدة مركز دشنا .'))

    def test_the_name_of_what_stands_there_ends_before_the_words_that_describe_it(self):
        self.assertEqual(ramzi_lost.now_of('كفر أولاد وافى بأراضى'), 'كفر أولاد وافى')
        self.assertEqual(ramzi_lost.now_of('عزبة حسين عبد الرحمن الواقعة'), 'عزبة حسين عبد الرحمن')

    def test_an_entry_of_several_places_is_for_a_reader(self):
        land = ramzi_lost.land_of(GONE)
        self.assertFalse(ramzi_lost.unclear(GONE, land))
        self.assertTrue(ramzi_lost.unclear('( أولا ) أن هذه غير تلك . ' + GONE, land))


class BeforeSearch(unittest.TestCase):
    def test_a_book_after_the_search_is_no_witness(self):
        paragraphs = [[[1, 'وردت فى التحفة من أعمال الشرقية .']],
                      [[1, 'وبالبحث عنها تبين لى أنها اندثرت بدليل ورودها فى تاريع سنة 1228 ه بولاية الشرقية .']]]
        kept = ' '.join(t for para in ramzi_lost.before_search(paragraphs) for _, t in para)
        self.assertIn('التحفة', kept)
        self.assertNotIn('1228', kept)

    def test_the_words_before_the_search_in_the_same_line_stay(self):
        kept = ramzi_lost.before_search([[[4, 'وردت فى التحفة من أعمال الشرقية وبالبحث تبين لى أنها اندثرت .'], [4, 'وفى تاريع سنة 1228 ه .']]])
        self.assertEqual([[page for page, _ in para] for para in kept], [[4]])
        self.assertIn('التحفة', kept[0][0][1])
        self.assertNotIn('اندثرت', kept[0][0][1])


if __name__ == '__main__':
    unittest.main()
