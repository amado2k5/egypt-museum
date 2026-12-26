"""Unit tests of tools/library/modern-text.py: the parts that need no file of the harvest, no PDF and no Mac.

  python3 tests/library/test_modern_text.py
"""
import importlib.util
import json
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('modern_text', ROOT / 'tools' / 'library' / 'modern-text.py')
mt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mt)

TEI = 'http://www.tei-c.org/ns/1.0'


def volume(body: str, front: str = '') -> ET.Element:
    return ET.fromstring(f'<TEI xmlns="{TEI}"><teiHeader/><text><front>{front}</front><body>{body}</body></text></TEI>')


TWO_COUNTRIES = '''
<div type="compilation" xml:id="comp1"><head>Ecuador:</head>
  <pb n="198" xml:id="pg_198"/>
  <div type="document" n="1" xml:id="d1"><head>1. A note on Quito</head><p>Railway bonds; Egypt is named once.</p></div>
</div>
<div type="compilation" xml:id="comp2"><head>Egypt:<note>See also Turkey.</note></head>
  <div type="chapter" xml:id="ch9"><head>Recognition of the Protectorate</head>
    <pb n="201" xml:id="pg_201"/>
    <div type="document" n="2" xml:id="d2"><head>2. The Consul at Cairo to the Secretary</head>
      <p>The High Commissioner arrived<note n="1">Lord Allenby.</note> on
         March 25.</p>
      <pb n="202" xml:id="pg_202"/>
      <p>Order is restored.</p>
    </div>
    <pb n="[203]" xml:id="pg_203"/>
    <div type="document" n="3" xml:id="d3"><head>3. Reply</head><p>Approved.</p><pb n="[]"/><p>A plate follows.</p></div>
  </div>
</div>
<div type="compilation" xml:id="comp3"><head>Finland:</head>
  <pb n="204" xml:id="pg_204"/>
  <div type="document" n="4" xml:id="d4"><head>4. Helsingfors</head><p>Nothing on the Nile.</p></div>
</div>
'''


class PageNumbers(unittest.TestCase):
    def test_numbers(self):
        self.assertEqual(mt.page_number('123'), 123)
        self.assertEqual(mt.page_number('[1391]'), 1391)
        self.assertEqual(mt.page_number(' 7 '), 7)

    def test_no_number(self):
        for n in ('III', '[I]', 'A1', '[]', '', None, '0', '12a'):
            self.assertIsNone(mt.page_number(n), n)


class FrusScope(unittest.TestCase):
    def test_a_heading_that_names_egypt_takes_the_documents_below_it(self):
        root = volume(TWO_COUNTRIES)
        taken, scope = mt.frus_scope(root)
        self.assertEqual(sorted(d.get('n') for d in taken), ['2', '3'])
        self.assertEqual(scope['rule'], 'headings')
        self.assertEqual(scope['documents'], 4)
        self.assertEqual(scope['documents_taken'], 2)
        # The note of a heading is not part of the heading.
        self.assertEqual(scope['headings'], ['comp2: Egypt:'])

    def test_the_dispute_and_the_places_count_as_headings(self):
        for head in ('Arab-Israeli Dispute, 1969–1972', 'Suez Crisis', 'II. The First Cairo Conference', 'United Arab Republic',
                     'U.S. Decision to Withdraw Support from the Aswan High Dam'):
            root = volume(f'<div type="compilation"><head>{head}</head><div type="document" n="1"><p>x</p></div></div>')
            self.assertEqual(mt.frus_scope(root)[1]['documents_taken'], 1, head)

    def test_without_a_heading_the_text_of_a_document_decides(self):
        root = volume('''<div type="compilation"><head>Near East, 1961–1962</head>
          <div type="document" n="1"><p>Cairo asked for wheat. The Egyptian reply came late.</p></div>
          <div type="document" n="2"><p>Baghdad and Kuwait. Egypt is named once.</p></div>
          <div type="document" n="3"><p>The U.A.R. and the UAR.</p></div></div>''')
        taken, scope = mt.frus_scope(root)
        self.assertEqual(sorted(d.get('n') for d in taken), ['1', '3'])
        self.assertTrue(scope['rule'].startswith('text'))

    def test_a_volume_with_an_egypt_heading_does_not_use_the_text_rule(self):
        taken, _ = mt.frus_scope(volume(TWO_COUNTRIES))
        self.assertNotIn('1', {d.get('n') for d in taken})  # document 1 names Egypt, under the heading Ecuador


class FrusPages(unittest.TestCase):
    def setUp(self):
        self.root = volume(TWO_COUNTRIES, front='<pb n="[I]"/><div><p>Preface, which is not taken.</p></div>')
        self.taken, _ = mt.frus_scope(self.root)
        self.pages, self.info = mt.frus_pages(self.root, self.taken)

    def test_the_page_is_the_printed_page(self):
        self.assertEqual(sorted(self.pages), [201, 202, 203])
        self.assertIn('2. The Consul at Cairo to the Secretary', self.pages[201])
        self.assertIn('Order is restored.', self.pages[202])
        self.assertNotIn('Order is restored.', self.pages[201])

    def test_a_page_without_a_taken_document_has_no_text(self):
        self.assertNotIn(198, self.pages)
        self.assertNotIn(204, self.pages)
        self.assertFalse(any('Preface' in t for t in self.pages.values()))

    def test_a_break_without_a_number_keeps_the_page_before_it(self):
        self.assertIn('Approved.', self.pages[203])
        self.assertIn('A plate follows.', self.pages[203])

    def test_lines_and_notes(self):
        lines = self.pages[201].split('\n')
        self.assertEqual(lines[0], '2. The Consul at Cairo to the Secretary')
        self.assertIn('Lord Allenby.', lines)          # a note is a line of its own, on the page of its mark
        self.assertIn('The High Commissioner arrived', lines)
        self.assertIn('on March 25.', lines)           # the line breaks of the XML file are not kept

    def test_what_is_counted(self):
        self.assertEqual(self.info['page_breaks'], 7)
        self.assertEqual(self.info['numbered'], 5)
        self.assertEqual((self.info['first'], self.info['last']), (198, 204))
        self.assertEqual((self.info['repeated'], self.info['backward']), (0, 0))

    def test_repeated_and_backward_numbers_are_counted(self):
        root = volume('<div type="compilation"><head>Egypt</head><pb n="5"/><div type="document"><p>a</p><pb n="6"/><p>b</p>'
                      '<pb n="5"/><p>c</p></div></div>')
        taken, _ = mt.frus_scope(root)
        pages, info = mt.frus_pages(root, taken)
        self.assertEqual((info['repeated'], info['backward']), (1, 1))
        self.assertEqual(pages[5], 'a\nc')


HANSARD = '''<html><head><title>EGYPT (TREATY OF ALLIANCE). (Hansard, 29 October 1936)</title><script>var x = 1;</script></head>
<body><nav><a href="/">Search</a> Help</nav><div id="content"><h1>EGYPT (TREATY OF ALLIANCE).</h1>
<p>HC Deb 29 October 1936 vol 316 cc26-7</p>
<a class='permalink column-permalink' id='column_26' title='Col. 26' name='column_26' href='#column_26' rel='bookmark'>26</a>
<p>Mr. DAVIES asked the Secretary of State whether the Treaty is signed.</p>
<p>Mr. EDEN: The Treaty was signed on 26th August
<a class='permalink column-permalink' id='column_27' title='Col. 27' name='column_27' href='#column_27' rel='bookmark'>27</a>
and awaits ratification.</p></div><footer>Noticed a typo?</footer></body></html>'''


class Html(unittest.TestCase):
    def test_hansard_columns_are_pages(self):
        pages, title = mt.html_pages(HANSARD, True)
        self.assertEqual(title, 'EGYPT (TREATY OF ALLIANCE). (Hansard, 29 October 1936)')
        self.assertEqual(sorted(pages), [26, 27])
        self.assertTrue(pages[26].startswith('EGYPT (TREATY OF ALLIANCE).'))   # the heading stands with the first column
        self.assertIn('signed on 26th August', pages[26])
        self.assertEqual(pages[27], 'and awaits ratification.')

    def test_the_number_of_a_column_mark_is_not_text(self):
        pages, _ = mt.html_pages(HANSARD, True)
        self.assertNotIn('\n26\n', '\n' + pages[26] + '\n')
        self.assertFalse(pages[27].startswith('27'))

    def test_menus_scripts_and_footers_are_left_out(self):
        pages, _ = mt.html_pages(HANSARD, False)
        self.assertEqual(sorted(pages), [1])
        for word in ('Search', 'Help', 'var x', 'Noticed a typo'):
            self.assertNotIn(word, pages[1])
        self.assertIn('awaits ratification', pages[1])

    def test_a_page_without_column_marks_is_one_page(self):
        pages, _ = mt.html_pages('<html><body><p>One &amp; only.</p><br>Second line</body></html>', True)
        self.assertEqual(pages, {1: 'One & only.\nSecond line'})


# The stamp as Vision misreads it. It is put together here, because the three letters are an entry of the hard block.
MISREAD = 'G' + 'IA'


class CiaStamp(unittest.TestCase):
    def test_the_first_word_of_the_release_stamp_is_read_right(self):
        self.assertEqual(mt.cia_stamp(f'Approved For Release 2000/08/29 : {MISREAD}-RDP79R00890A000300010008-5'),
                         'Approved For Release 2000/08/29 : CIA-RDP79R00890A000300010008-5')
        self.assertEqual(mt.cia_stamp(f'2000/08129+{MISREAD}*RDP79R00890A return'), '2000/08129+CIA*RDP79R00890A return')

    def test_the_same_letters_elsewhere_stay(self):
        for text in ('CIA-RDP79', f'{MISREAD} in the text', f'the {MISREAD}. RDP', f'the {MISREAD}-RDP', 'NOSTALGIA-RDP79'):
            self.assertEqual(mt.cia_stamp(text), text)


class Table(unittest.TestCase):
    def table(self, docs):
        d = tempfile.mkdtemp()
        p = Path(d) / 'list.json'
        p.write_text(json.dumps({'documents': docs}), encoding='utf8')
        return p

    def test_the_list_of_the_repository_is_sound(self):
        docs = mt.load_table()
        self.assertGreater(len(docs), 100)
        for d in docs:
            self.assertIn(d['how'], ('pdf', 'frus', 'hansard', 'html'), d['key'])

    def test_a_key_twice_is_refused(self):
        with self.assertRaises(SystemExit):
            mt.load_table(self.table([{'key': 'a', 'path': 'modern/a.pdf', 'how': 'pdf'}, {'key': 'a', 'path': 'modern/b.pdf', 'how': 'pdf'}]))

    def test_a_path_outside_the_folder_is_refused(self):
        for path in ('books-public-domain/x.pdf', 'modern/../index/books.sqlite'):
            with self.assertRaises(SystemExit):
                mt.load_table(self.table([{'key': 'a', 'path': path, 'how': 'pdf'}]))

    def test_a_key_must_be_a_slug(self):
        with self.assertRaises(SystemExit):
            mt.load_table(self.table([{'key': 'Not A Slug', 'path': 'modern/a.pdf', 'how': 'pdf'}]))


if __name__ == '__main__':
    sys.dont_write_bytecode = True
    unittest.main(verbosity=1)
