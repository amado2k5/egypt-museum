"""Tests of tools/library/census.py: the rows of the village tables, their two proofs, and the place of each row."""
import collections
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'library'))
import census  # noqa: E402

C = collections.Counter


def row(n: int, word: str, m: int | None = None, f: int | None = None, p: int = 481, read: dict | None = None, **more) -> dict:
    got = {} if m is None else {'m': m, 'f': f, 't': m + f}
    return {'y': 1907, 'p': p, 'n': n, 'province': 'الغربية', 'markaz': 'طلخا', 'names': [word] * 3, 'votes': 9, 'at': 0.9 - n / 50, 'read': read or {'m': {}, 'f': {}, 't': {}}, **got, **more}


class Proof(unittest.TestCase):
    def test_men_and_women_make_the_sum(self):
        self.assertEqual(census.proof({'m': C({1480: 7, 1430: 2}), 'f': C({1408: 8}), 't': C({2888: 6})}), (1480, 1408, 21))

    def test_no_sum_no_number(self):
        self.assertIsNone(census.proof({'m': C({1480: 7}), 'f': C({1408: 8}), 't': C({2880: 6})}))

    def test_an_agreement_by_chance_is_no_proof(self):
        # 606 + 670 = 1276 is the row; once each number lost its last figure, and 60 + 67 = 127 fits too.
        self.assertEqual(census.proof({'m': C({606: 6, 60: 1}), 'f': C({670: 7, 67: 1}), 't': C({1276: 5, 127: 1})})[:2], (606, 670))
        self.assertIsNone(census.proof({'m': C({606: 6, 60: 1}), 'f': C({670: 7, 67: 1}), 't': C({1270: 5, 127: 1})}))


class Serials(unittest.TestCase):
    def test_a_misread_number_does_not_move_the_others(self):
        self.assertEqual(census.serials([.9, .88, .86, .84, .82], [C({7: 3}), C({8: 2}), C({4: 1}), C(), C({11: 3})], .02), [7, 8, 9, 10, 11])

    def test_a_gap_can_hold_a_row(self):
        self.assertEqual(census.serials([.9, .86, .84], [C({7: 3}), C({9: 3}), C({10: 3})], .02), [7, 9, 10])


class Totals(unittest.TestCase):
    def test_the_total_proves_all_rows(self):
        self.assertTrue(census.close([row(1, 'ا', 10, 12), row(2, 'ب', 20, 21)], (30, 33), C()))

    def test_an_open_row_gets_the_only_numbers_that_fit(self):
        rows = [row(1, 'ا', 100, 120), row(2, 'ب', read={'m': {'200': 3, '260': 2}, 'f': {'210': 4}, 't': {}})]
        self.assertTrue(census.close(rows, (300, 330), C()))
        self.assertEqual((rows[1]['m'], rows[1]['f'], rows[1]['by']), (200, 210, 'total'))

    def test_a_wrong_total_changes_nothing(self):
        rows = [row(1, 'ا', 100, 120), row(2, 'ب', 200, 210)]
        self.assertFalse(census.close(rows, (999, 999), C()))
        self.assertEqual([r['t'] for r in rows], [220, 410])


class Copies(unittest.TestCase):
    def test_a_leaf_that_is_there_twice_counts_once(self):
        a = [row(i, f'كفر {x}', 100 + i, 90 + i, p=481) for i, x in enumerate('ابجد', 1)]
        b = [row(i, f'كفر {x}', 100 + i, 90 + i, p=493) for i, x in enumerate('ابجد', 1)]
        self.assertEqual(len(census.join(a + b, C())), 4)

    def test_two_villages_with_like_names_stay_two(self):
        self.assertEqual(len(census.join([row(4, 'كفر بدواى القديم', 500, 510), row(5, 'كفر بدواى الجديد', 700, 710)], C())), 2)


class Names(unittest.TestCase):
    def test_a_line_of_two_villages(self):
        self.assertEqual(census.split('دندنا وكفر حسن سعد'), ['دندنا', 'كفر حسن سعد'])
        self.assertEqual(census.split('ميت غراب وكفرها'), ['ميت غراب'])
        self.assertEqual(census.split('مسجد وصيف'), ['مسجد وصيف'])

    def test_the_seat_of_the_markaz_is_no_part_of_the_name(self):
        self.assertEqual(census.lines_of([row(1, 'سمالوط محل المركز', 1, 1)])[0]['names'], ['سمالوط'] * 3)

    def test_the_place_in_the_alphabet_keeps_the_article(self):
        self.assertLess(census.rank('أبو حمص'), census.rank('البيضا'))
        self.assertLess(census.rank('البيضا'), census.rank('بنها'))


class Places(unittest.TestCase):
    def entries(self, *names: str) -> list[dict]:
        return [{'id': f'place/{i}', 'province': 'الغربية', 'markaz': 'طلخا', 'names': [n], 'ar': n} for i, n in enumerate(names)]

    def test_the_same_name_in_the_markaz(self):
        got = census.match([row(1, 'بساط', 5, 6), row(2, 'درين', 7, 8)], self.entries('بساط', 'درين'), {}, C())
        self.assertEqual([(r['id'], r['n']) for r in got], [('place/0', 1), ('place/1', 2)])

    def test_two_villages_of_one_name_are_left_out(self):
        self.assertEqual(census.match([row(1, 'كفر العرب', 5, 6)], self.entries('كفر العرب', 'كفر العرب'), {}, C()), [])

    def test_two_rows_that_claim_one_village_are_left_out(self):
        self.assertEqual(census.match([row(1, 'ساو', 5, 6), row(9, 'ساو', 7, 8)], self.entries('ساو'), {}, C()), [])

    def test_a_like_name_in_the_wrong_place_of_the_alphabet_is_left_out(self):
        rows = [row(1, 'بانوب', 5, 6), row(2, 'بساط', 5, 6), row(3, 'ميت الغرقى', 5, 6), row(4, 'منيل', 5, 6)]
        es = self.entries('بانوب', 'بساط', 'منيل', 'ميت الغرقا')
        ids = {r['id'] for r in census.match(rows, es, {}, C())}
        self.assertNotIn('place/3', ids)
        self.assertIn('place/2', ids)

    def test_the_whole_way(self):
        with tempfile.TemporaryDirectory() as d:
            t = Path(d)
            def put(name: str, lines: list[dict]) -> str:
                (t / name).write_text('\n'.join(json.dumps(x, ensure_ascii=False) for x in lines), encoding='utf8')
                return str(t / name)
            (t / 'place').mkdir()
            names = {'a': 'دندنا', 'b': 'كفر حسن سعد', 'c': 'بنى هانى', 'd': 'درين', 'e': 'نبروه'}
            put('place/x.jsonl', [{'id': f'place/{k}', 'kind': 'village', 'label': k, 'names': [{'t': n, 'lang': 'ar'}], 'rel': [['located_in', 'place/m']], 'x': {'gov': 'EG05'}} for k, n in names.items()])
            es = [{'page': i, 'province': 'الغربية', 'markaz': 'طلخا', 'head': n, 'head2': n, 'list': n, 'list2': n} for i, n in enumerate(['دندنا', 'كفر حسن سعد', 'بنى هانى', 'درين'])]
            ms = [{'page': i, 'id': f'place/{k}'} for i, k in enumerate('abcd')]
            rows = [row(1, 'دندنا وكفر حسن سعد', 10, 11, name='دندنا وكفر حسن سعد'), row(2, 'الزريبه', 5, 6, name='الزريبه', **{'is': 'place/c'}), row(3, 'درين الجيش', 9, 0), row(4, 'درين', 7, 8), row(5, 'نبروه', 20, 22)]
            census.places([put('rows', rows)], put('entries', es), put('matches', ms), str(t / 'place'), str(t / 'out'), None)
            got = [json.loads(x) for x in (t / 'out').read_text(encoding='utf8').splitlines()]
        both = {'p': 481, 'y': 1907, 'n': 21, 'm': 10, 'f': 11, 't': 'دندنا وكفر حسن سعد'}
        self.assertEqual(got, [{'id': 'place/a', **both}, {'id': 'place/b', **both}, {'id': 'place/c', 'p': 481, 'y': 1907, 'n': 11, 'm': 5, 'f': 6},
                               {'id': 'place/d', 'p': 481, 'y': 1907, 'n': 15, 'm': 7, 'f': 8}, {'id': 'place/e', 'p': 481, 'y': 1907, 'n': 42, 'm': 20, 'f': 22}])


if __name__ == '__main__':
    unittest.main()
