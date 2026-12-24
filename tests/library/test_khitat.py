"""Tests of tools/library/khitat.py: the entries of Ali Mubarak's Khitat, what they name, and the place of each."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools' / 'library'))
import khitat  # noqa: E402


def page(*lines: str) -> dict:
    """A page as ocr-vision.py --boxes gives it: one box for a line, from the top down."""
    return {'first': [[t, 1.0, [0.1, 0.9 - 0.04 * i, 0.8, 0.02]] for i, t in enumerate(lines)]}


class Units(unittest.TestCase):
    def test_the_province_after_the_word_mudiriyya(self):
        self.assertEqual(khitat.province_of('قرية من مديرية الدقهلية بمركز دكرنس على الشاطئ الشرقى'), 'الدقهلية')
        self.assertEqual(khitat.province_of('قرية من مديرية المنيا بقسم الفشن'), 'المنية')
        self.assertEqual(khitat.province_of('بلدة كبيرة من قسم منفلوط بمديرية سيوط بحافة بساط الجبل'), 'أسيوط')
        self.assertIsNone(khitat.province_of('قرية قديمة على شاطئ النيل'))

    def test_a_province_far_from_the_name_is_not_read(self):
        far = 'قرية قديمة على شاطئ النيل ' + 'وبها مساجد ونخيل وأشجار ' * 6 + 'قرية من مديرية الغربية'
        self.assertIsNone(khitat.province_of(far))

    def test_the_district_and_its_spellings(self):
        self.assertEqual(khitat.district_of('قرية من مديرية الدقهلية بمركز ميت غمر فى الجنوب', 'الدقهلية'), ('الدقهلية', 'منية غمر'))
        self.assertEqual(khitat.district_of('قرية من قسم محلة منوف بمديرية الغربية', 'الغربية'), ('الغربية', 'محلة منوف'))
        self.assertEqual(khitat.district_of('قرية بقسيم محلة منوف بمديرية الغربية', 'الغربية'), ('الغربية', 'محلة منوف'))

    def test_a_town_that_is_the_seat_of_a_district_does_not_get_the_next_one(self):
        self.assertIsNone(khitat.district_of('بلدة شهيرة وهى مركز من مديرية الغربية وبحريها مركز سمنود', 'الغربية'))

    def test_a_district_without_a_province_must_be_of_one_province_only(self):
        self.assertEqual(khitat.district_of('قرية بمركز دكرنس على البحر الصغير', None), ('الدقهلية', 'دكرنس'))
        self.assertIsNone(khitat.district_of('قرية بمركز بلاد الأرز', None))


class Heads(unittest.TestCase):
    PAGE = page('(سرياقوس) هى قرية من قسم الخانقاه بمديرية القليوبية موضوعة على الشاطئ', 'الشرقى للترعة الاسماعيلية وبها جامع يقال له (الأشرف) أنشأه السلطان وهو جامع كبير',
                'وأكثر أهلها مسلمون وتكسبهم من الزراعة ولها سوق كل يوم أربعاء',
                '(السريرية) قرية من مديرية المنية بقسم قلوصنا على الشط الشرقى للنيل')

    def test_an_entry_is_a_name_in_brackets_before_a_village(self):
        got = khitat.heads({343: self.PAGE}, 343, 343)
        self.assertEqual([e['name'] for e in got], ['سرياقوس', 'السريرية'])
        self.assertEqual({e['page'] for e in got}, {343})
        self.assertNotIn('السريرية', got[0]['tail'], 'the text of an entry ends where the next one begins')

    def test_one_bracket_is_enough_before_a_village_of(self):
        got = khitat.heads({1: page('ويزرع بأرضها قصب السكر ( بنها قرية من مديرية القليوبية', 'وأغلب أبنيتها باللبن منية غمر) بلدة من مديرية الدقهلية')}, 1, 1)
        self.assertEqual([e['name'] for e in got], ['بنها', 'منية غمر'])

    def test_readings_are_paired_by_the_text_and_not_by_the_name(self):
        a = [{'page': 5, 'at': 0.1, 'name': 'شبرى ملس', 'tail': 'قرية من مديرية الغربية بمركز زفتة على ترعة الساحل'}, {'page': 5, 'at': 0.101, 'name': 'شبرى ملكان', 'tail': 'قرية من مديرية الغربية بمركز سمنود فى شرقى بحر شبين'}]
        b = [{'page': 5, 'at': 0.101, 'name': 'شبرى ملس', 'tail': 'قرية من مديرية الغربية بمركز سمنود فى شرقى بحر شبين'}]
        got = khitat.together([a, b])
        self.assertEqual([[h['name'] for h in e['heads']] for e in got], [['شبرى ملس'], ['شبرى ملكان', 'شبرى ملس']])


class Names(unittest.TestCase):
    def test_the_spelling_of_the_book_and_that_of_today(self):
        for a, b in (('منية رومى', 'ميت رومي'), ('شبرى ملس', 'شبرا ملس'), ('أبى جرج', 'أبو جرج'), ('سفط تراب', 'صفط تراب')):
            self.assertEqual(khitat.folded(a), khitat.folded(b), a)
        self.assertNotEqual(khitat.folded('كفر الباز'), khitat.folded('كفر البط'))

    def test_the_voices_of_the_readings(self):
        self.assertEqual(khitat.voted({'u': {'قنا': 2, 'إسنا': 1}}, 'u'), 'قنا')
        self.assertIsNone(khitat.voted({'u': {'قنا': 1, 'إسنا': 1}}, 'u'))
        self.assertIsNone(khitat.voted({'u': {}}, 'u'))


def entry(name: str, page_: int, u: str | None, m: str | None, tail: str = 'قرية من') -> dict:
    return {'part': 12, 'item': 'x', 'page': page_, 'print': page_ - 323, 'readings': 1, 'kind': 1, 'names': {name: 1}, 'list': [name], 'province': {u: 1} if u else {}, 'district': {m: 1} if m else {}, 'tails': [tail]}


class Places(unittest.TestCase):
    """The whole way, with six villages of two districts."""
    VILLAGES = {'a': ('سرياقوس', 'القليوبية', 'شبين القناطر'), 'b': ('الخصوص', 'القليوبية', 'شبين القناطر'), 'c': ('المرج', 'القليوبية', 'شبين القناطر'),
                'd': ('سنهور', 'الغربية', 'دسوق'), 'e': ('سنهور', 'الغربية', 'دسوق'), 'f': ('دندنا', 'الغربية', 'دسوق')}

    def run_(self, book: list[dict], eye: list[dict] | None = None) -> tuple[list[dict], list[dict]]:
        with tempfile.TemporaryDirectory() as d:
            t = Path(d)
            def put(name: str, lines: list[dict]) -> str:
                (t / name).write_text('\n'.join(json.dumps(x, ensure_ascii=False) for x in lines), encoding='utf8')
                return str(t / name)
            (t / 'place').mkdir()
            put('place/x.jsonl', [{'id': f'place/{k}', 'kind': 'village', 'label': k, 'names': [{'t': n, 'lang': 'ar'}], 'rel': [['located_in', 'place/m']], 'x': {'gov': u, 'dist': m}} for k, (n, u, m) in self.VILLAGES.items()])
            first = put('entries', [{'page': i, 'province': u, 'markaz': m, 'head': n, 'head2': n, 'list': n, 'list2': n} for i, (n, u, m) in enumerate(self.VILLAGES.values())])
            matches = put('matches', [{'page': i, 'id': f'place/{k}'} for i, k in enumerate(self.VILLAGES)])
            khitat.places(put('book', book), first, matches, str(t / 'place'), str(t / 'out'), str(t / 'all'), eye or [])
            return tuple([json.loads(x) for x in (t / n).read_text(encoding='utf8').splitlines()] for n in ('out', 'all'))

    KHANQAH = [entry('سرياقوس', 343, 'القليوبية', 'الخانقاه'), entry('الخصوص', 350, 'القليوبية', 'الخانقاه'), entry('المرج', 360, 'القليوبية', 'الخانقاه')]

    def test_the_name_the_province_and_the_district(self):
        out, _ = self.run_(self.KHANQAH)
        self.assertEqual(out[0], {'id': 'place/a', 'i': 'x', 'part': 12, 'p': 343, 'u': 'القليوبية', 'm': 'الخانقاه'})
        self.assertEqual([x['id'] for x in out], ['place/a', 'place/b', 'place/c'])

    def test_two_villages_of_one_name_and_another_province_are_left_out(self):
        out, all_ = self.run_(self.KHANQAH + [entry('سنهور', 380, 'الغربية', 'دسوق'), entry('دندنا', 390, 'قنا', 'فرشوط')])
        self.assertEqual([x['id'] for x in out], ['place/a', 'place/b', 'place/c'])
        self.assertTrue(all(e['why'] for e in all_[3:]))

    def test_what_was_read_by_eye_decides(self):
        out, _ = self.run_(self.KHANQAH, [{'part': 12, 'page': 343, 'name': 'سرياقوس', 'is': None}, {'part': 12, 'page': 350, 'name': 'الخصوص', 'is': 'place/b', 'u': 'القليوبية', 'm': 'قليوب'},
                                          {'part': 12, 'page': 400, 'name': 'دندنا', 'add': True, 'is': 'place/f', 'u': 'الغربية'}])
        got = {x['id']: x for x in out}
        self.assertNotIn('place/a', got)
        self.assertEqual(got['place/b']['m'], 'قليوب')
        self.assertEqual((got['place/f']['p'], got['place/f']['u'], got['place/f'].get('m')), (400, 'الغربية', None))


if __name__ == '__main__':
    unittest.main()
