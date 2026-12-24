"""Tests of tools/library/tuhfa.py: the entries of the register of 883 AH, and the numbers in them."""
import collections
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'library'))
import tuhfa  # noqa: E402


def box(text: str, y: float, x: float = 0.1, w: float = 0.8) -> list:
    return [text, 1.0, [x, y, w, 0.02]]


class Numbers(unittest.TestCase):
    def test_area_and_value(self):
        self.assertEqual(tuhfa.numbers('* منية رومى * مساحتها ٣٢٩ فدان بها رزق ٦ أفدنه عبرتها ٧٠٠ دينار للمقطعين'.translate(str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789'))),
                         {'feddan': 329, 'dinar': 700})

    def test_the_value_of_now_and_the_one_before(self):
        self.assertEqual(tuhfa.numbers('* نجير * مساحتها 796 فدان بها رزق 24 فدان عبرتها كانت 2100 دينار والان 1050 دينار للمقطعين'), {'feddan': 796, 'dinar': 1050, 'was': 2100})

    def test_the_year_of_the_change_is_no_value(self):
        self.assertEqual(tuhfa.numbers('* س * مساحتها 796 فدان عبرتها كانت 7000 دينار ثم استقرت فى سنة 780 5500 دينار'), {'feddan': 796, 'dinar': 5500, 'was': 7000})

    def test_a_change_in_other_words_gives_no_value(self):
        got = tuhfa.numbers('* القهوقية * مساحتها 887 فدان بها رزق 62 فدان عبرتها كانت 3600 دينار والان بحق النصف')
        self.assertNotIn('dinar', got)
        self.assertEqual(got['feddan'], 887)

    def test_a_dot_beside_a_number_is_a_lost_zero(self):
        self.assertNotIn('dinar', tuhfa.numbers('* سنديون * مساحتها 779 فدان عبرتها .500 دينار كانت'))
        self.assertNotIn('feddan', tuhfa.numbers('* الرملة * مساحتها 52، فدان عبرتها 5000 دينار'))

    def test_the_number_of_a_note_is_not_read(self):
        self.assertEqual(tuhfa.numbers('* قويسنا * مساحتها (5) 6550 فدان عبرتها 9000 دينار'), {'feddan': 6550, 'dinar': 9000})


class Agreement(unittest.TestCase):
    def test_two_readings_and_no_other(self):
        self.assertEqual(tuhfa.agreed([329, 329, None]), 329)
        self.assertIsNone(tuhfa.agreed([329, None, None]))
        self.assertIsNone(tuhfa.agreed([2505, 2505, 3505]), 'one reading has another number')


class Entries(unittest.TestCase):
    def test_an_entry_begins_at_a_star_and_goes_on_in_the_next_line(self):
        page = {'first': [box('* منزل حيان * مساحته 1915 فدان بهرزق 56 فدان عبرته', 0.60), box('2700 دينار كان باسم المقطعين والان باسمهم', 0.57), box('* منشية بركة * مساحتها 200 فدان', 0.54)]}
        got = tuhfa.entries({49: page})
        self.assertEqual([e['t'] for e in got], ['منزل حيان', 'منشية بركة'])
        self.assertEqual(tuhfa.numbers(got[0]['body']), {'feddan': 1915, 'dinar': 2700})
        self.assertEqual({e['u'] for e in got}, {'sharqiyya'})

    def test_a_page_that_the_scan_has_twice_is_read_once(self):
        page = {'first': [box('* بريم * مساحتها 1500 فدان', 0.6)]}
        self.assertEqual(len(tuhfa.entries({132: page, 146: page})), 1)

    def test_the_province_changes_inside_a_page(self):
        self.assertEqual(tuhfa.province_at(17, 0.80), 'dawahi-al-qahira')
        self.assertEqual(tuhfa.province_at(17, 0.70), 'qalyubiyya')
        self.assertIsNone(tuhfa.province_at(218, 0.4))

    def test_the_page_of_the_scan(self):
        self.assertEqual([tuhfa.pdf_page(n) for n in (13, 129, 130)], [22, 138, 153])


class Names(unittest.TestCase):
    def test_hamlets_do_not_change_the_village(self):
        self.assertEqual(tuhfa.bare('منقطين وكفورها'), 'منقطين')
        self.assertEqual(tuhfa.bare('ناى وطنان'), 'ناى وطنان')

    def test_the_words_of_the_register(self):
        self.assertEqual(tuhfa.old_form('ميت غمر'), tuhfa.old_form('منية غمر'))

    def test_the_list_at_the_end_of_the_book(self):
        page = {'first': [box('منية غمر ص 44 س 6', 0.5)]}
        (p, y, name), = tuhfa.index_names({230: page})
        self.assertEqual((p, name), (53, 'منية غمر'))
        regs = [{'p': 53, 'y': y, 'names': ['منية عمر']}]
        tuhfa.add_index(regs, [(p, y, name)], collections.Counter())
        self.assertEqual(regs[0]['index'], ['منية غمر'])


if __name__ == '__main__':
    unittest.main()
