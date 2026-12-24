"""tools/library/two_readings.py: a page of Vision that lost a line gives way to the page of the text layer."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'library'))
import two_readings as tr  # noqa: E402

ENGLISH = set('''in this corridor discovered that precious sculpture known as the new tablet are seen one offering incense
other reciting hymn of praise king temple great opened door golden key formed like human hand they were'''.split())
LINE = 'known as the New Tablet of Abydos. In this tableau, the one offering incense, the other '
PAGE = 'In this corridor he discovered that precious sculpture {}reciting a hymn of praise. The King opened the door.'


class Join(unittest.TestCase):
    def test_a_lost_line_is_found(self):
        page = PAGE.format(LINE)
        runs = tr.lost_runs(page, PAGE.format(''), ENGLISH)
        self.assertEqual(len(runs), 1)
        x = tr.words(page)
        self.assertIn('Tablet of Abydos', page[x[runs[0][0]][1]:x[runs[0][1] - 1][2]])
        self.assertEqual(tr.lost_runs(PAGE.format(''), PAGE.format(LINE), ENGLISH), [])

    def test_letters_without_sense_are_no_line(self):
        noise = 'oo cee alir abgei glives fayq srrn ndsx akign aliax esvas orerh wackyif '
        self.assertEqual(tr.lost_runs(PAGE.format(noise), PAGE.format(''), ENGLISH), [])

    def test_a_line_in_another_place_is_not_lost(self):
        self.assertEqual(tr.lost_runs(PAGE.format(LINE), PAGE.format('') + ' ' + LINE, ENGLISH), [])

    def test_the_line_goes_back_to_its_place(self):
        layer = PAGE.format(LINE).replace('corridor', 'corr1dor').replace('King', 'K^ng')
        pages, back = tr.join({1: layer, 2: 'Eameses the King'}, {1: PAGE.format(''), 2: 'Rameses the King'}, ENGLISH)
        self.assertEqual(' '.join(pages[0]['text'].split()), PAGE.format(LINE))
        self.assertEqual(pages[1], {'page': 2, 'text': 'Rameses the King', 'source': 'ocr'})
        self.assertEqual(list(back), [1])

    def test_a_page_without_a_place_for_the_line_comes_from_the_layer(self):
        pages, _ = tr.join({1: LINE}, {1: 'Plate XII'}, ENGLISH)
        self.assertEqual(pages, [{'page': 1, 'text': LINE, 'source': 'layer'}])


if __name__ == '__main__':
    unittest.main()
