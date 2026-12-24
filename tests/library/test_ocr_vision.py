"""Tests of the pure parts of tools/library/ocr-vision.py. They need no PDF and no Apple Vision."""
import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('ocr_vision', ROOT / 'tools' / 'library' / 'ocr-vision.py')
v = importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)


def box(text, x, y, w=0.1, h=0.02, conf=1.0):
    return (text, conf, (x, y, w, h))


class Pages(unittest.TestCase):
    def test_page_list(self):
        self.assertEqual(v.page_list('5,120-123', 122), [5, 120, 121, 122])
        self.assertEqual(v.page_list('3, 1-2,2', 10), [1, 2, 3])
        self.assertEqual(v.page_list('', 10), [])


class Resolution(unittest.TestCase):
    def test_native_is_the_resolution_of_the_picture(self):
        self.assertEqual(v.dpi_of(288, 415, [(1200, 1730)], 'native', 0), 300)

    def test_a_picture_on_its_side(self):
        # A portrait page of 595 x 842 points with a picture of 3312 x 2339 points: the picture is turned.
        self.assertEqual(v.dpi_of(595, 842, [(3312, 2339)], 'native', 0), 283)

    def test_the_largest_picture_counts_and_no_picture_gives_200(self):
        self.assertEqual(v.dpi_of(288, 415, [(100, 60), (1200, 1730)], 'native', 0), 300)
        self.assertEqual(v.dpi_of(595, 842, [], 'native', 0), 200)

    def test_a_number_is_taken_as_it_is(self):
        self.assertEqual(v.dpi_of(288, 415, [(1200, 1730)], '200', 0), 200)

    def test_min_width_raises_the_resolution_but_not_above_twice(self):
        self.assertEqual(v.dpi_of(288, 415, [(1200, 1730)], 'native', 1800), 450)
        self.assertEqual(v.dpi_of(204, 326, [(850, 1357)], 'native', 4000), 600)
        self.assertEqual(v.dpi_of(595, 842, [(3312, 2339)], 'native', 1800), 283, 'wide enough already')

    def test_the_longer_side_is_never_more_than_6000_points(self):
        dpi = v.dpi_of(1289, 1799, [(5372, 7496)], 'native', 0)
        self.assertEqual(dpi, 240)
        self.assertLessEqual(1799 / 72 * dpi, 6000)


class Merge(unittest.TestCase):
    def test_each_line_from_the_reading_of_its_script(self):
        first = [box('مديرية الدقهليه', 0.6, 0.9, 0.2), box('DAQAHLYA PR0V', 0.1, 0.9, 0.2), box('٢٠٣', 0.9, 0.5, 0.03)]
        second = [box('Jlgizl| 2yl9', 0.6, 0.9, 0.2), box('DAQAHLIYA PROVINCE.', 0.1, 0.9, 0.2), box('T - T', 0.9, 0.5, 0.03),
                  box('Wine merchants', 0.1, 0.5, 0.2)]
        texts = [b[0] for b in v.merge(first, second)]
        self.assertEqual(sorted(texts), sorted(['مديرية الدقهليه', '٢٠٣', 'DAQAHLIYA PROVINCE.', 'Wine merchants']))

    def test_a_latin_box_of_the_first_reading_stays_where_the_second_reading_has_nothing(self):
        first = [box('1,295', 0.3, 0.4, 0.05)]
        self.assertEqual([b[0] for b in v.merge(first, [])], ['1,295'])

    def test_overlap(self):
        self.assertEqual(v.overlap((0, 0, 1, 1), (2, 2, 1, 1)), 0.0)
        self.assertAlmostEqual(v.overlap((0, 0, 1, 1), (0.5, 0, 1, 1)), 0.5)
        self.assertAlmostEqual(v.overlap((0, 0, 1, 1), (0.25, 0.25, 0.5, 0.5)), 1.0, msg='a small box inside a large one')


class Order(unittest.TestCase):
    def test_rows_put_the_cells_of_a_row_on_one_line(self):
        boxes = [box('٤٢٠٧٨', 0.2, 0.80), box('أسيوط', 0.6, 0.801), box('٢١٤٦٦', 0.8, 0.799),
                 box('١٣٤٧', 0.2, 0.75), box('البوره', 0.6, 0.75),
                 box('Total', 0.1, 0.60), box('1,295', 0.5, 0.60)]
        self.assertEqual(v.rows_order(boxes), '٢١٤٦٦ | أسيوط | ٤٢٠٧٨\nالبوره | ١٣٤٧\nTotal | 1,295')

    def test_columns_right_then_left_when_a_page_has_two_columns(self):
        right = [box(f'r{i}', 0.55, 0.9 - i * 0.05, 0.4) for i in range(8)]
        left = [box(f'l{i}', 0.05, 0.9 - i * 0.05, 0.4) for i in range(8)]
        head = [box('head', 0.1, 0.97, 0.8)]
        lines = v.columns_order(left + head + right).split('\n')
        self.assertEqual(lines, ['head'] + [f'r{i}' for i in range(8)] + [f'l{i}' for i in range(8)])

    def test_one_column_from_the_top_down(self):
        boxes = [box('b', 0.1, 0.5, 0.8), box('a', 0.1, 0.9, 0.8), box('c', 0.1, 0.1, 0.8)]
        self.assertEqual(v.columns_order(boxes), 'a\nb\nc')


class ReadingOrder(unittest.TestCase):
    def test_the_short_last_lines_of_one_column_stay_in_their_paragraphs(self):
        # Ten paragraphs of an Arabic page: a full line, then a short one that ends the sentence at the right side.
        boxes, want = [], []
        for i in range(10):
            boxes += [box(f'short{i}', 0.6, 0.90 - i * 0.08, 0.3), box(f'full{i}', 0.1, 0.94 - i * 0.08, 0.8)]
            want += [f'full{i}', f'short{i}']
        self.assertEqual(v.reading_order(boxes, True).split('\n'), want)

    def two_columns(self):
        left = [box(f'l{i}', 0.05, 0.9 - i * 0.05, 0.4) for i in range(8)]
        right = [box(f'r{i}', 0.55, 0.9 - i * 0.05, 0.4) for i in range(8)]
        head, foot = box('head', 0.1, 0.97, 0.8), box('foot', 0.1, 0.02, 0.8)
        return left, right, [foot] + right + left + [head]

    def test_two_columns_in_the_direction_of_the_script(self):
        left, right, boxes = self.two_columns()
        names = lambda bs: [b[0] for b in bs]   # noqa: E731
        self.assertEqual(v.reading_order(boxes, False).split('\n'), ['head'] + names(left) + names(right) + ['foot'])
        self.assertEqual(v.reading_order(boxes, True).split('\n'), ['head'] + names(right) + names(left) + ['foot'])

    def test_a_line_across_the_page_divides_it(self):
        above = [box(f'{c}{i}', x, 0.9 - i * 0.05, 0.4) for c, x in (('a', 0.05), ('b', 0.55)) for i in range(4)]
        below = [box(f'{c}{i}', x, 0.5 - i * 0.05, 0.4) for c, x in (('c', 0.05), ('d', 0.55)) for i in range(4)]
        order = v.reading_order(below + [box('across', 0.05, 0.6, 0.9)] + above, False).split('\n')
        self.assertEqual(order, [f'{c}{i}' for c in 'ab' for i in range(4)] + ['across'] + [f'{c}{i}' for c in 'cd' for i in range(4)])

    def test_the_pieces_of_one_line_follow_the_script(self):
        boxes = [box('one', 0.1, 0.5, 0.2), box('two', 0.4, 0.5, 0.2), box('next', 0.1, 0.4, 0.8)]
        self.assertEqual(v.reading_order(boxes, False), 'one\ntwo\nnext')
        self.assertEqual(v.reading_order(boxes, True), 'two\none\nnext')

    def test_no_line_is_lost(self):
        _, _, boxes = self.two_columns()
        self.assertEqual(sorted(v.reading_order(boxes, True).split('\n')), sorted(b[0] for b in boxes))
        self.assertEqual(v.reading_order([], True), '')


if __name__ == '__main__':
    unittest.main()
