"""Unit tests of tools/library/ocr-queue.py. Run by tests/ocr-queue.test.ts, or:
python3 tests/library/test_ocr_queue.py

No PDF, no OCR and no drive is needed: the tests make small folders of their own in a temporary folder.
"""
from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('ocr_queue', ROOT / 'tools' / 'library' / 'ocr-queue.py')
oq = importlib.util.module_from_spec(spec)
sys.modules['ocr_queue'] = oq
spec.loader.exec_module(oq)


def pages(layer: int, ocr: int) -> str:
    out = [{'page': i + 1, 'text': 'text', 'source': 'layer'} for i in range(layer)]
    out += [{'page': layer + i + 1, 'text': '', 'source': 'ocr'} for i in range(ocr)]
    return json.dumps(out)


class Files(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old = oq.ARCHIVE
        oq.ARCHIVE = Path(self.tmp.name)

    def tearDown(self):
        oq.ARCHIVE = self.old
        self.tmp.cleanup()

    def folder(self, ident: str, names: list[str]) -> None:
        d = oq.ARCHIVE / ident
        d.mkdir()
        for n in names:
            (d / n).write_bytes(b'')

    def test_derived_pdfs_are_left_out(self):
        self.folder('item', ['item.pdf', 'item_bw.pdf', 'item_text.pdf', '_meta.json', '._item.pdf'])
        take, leave = oq.pdfs_of('item', False)
        self.assertEqual([p.name for p in take], ['item.pdf'])
        self.assertEqual([p.name for p in leave], ['item_bw.pdf', 'item_text.pdf'])

    def test_a_bw_pdf_without_its_scan_is_read(self):
        self.folder('alone', ['alone_bw.pdf', 'other.pdf'])
        take, leave = oq.pdfs_of('alone', False)
        self.assertEqual([p.name for p in take], ['alone_bw.pdf', 'other.pdf'])
        self.assertEqual(leave, [])

    def test_with_bw_reads_both(self):
        self.folder('both', ['both.pdf', 'both_bw.pdf', 'both_text.pdf'])
        take, leave = oq.pdfs_of('both', True)
        self.assertEqual([p.name for p in take], ['both.pdf', 'both_bw.pdf'])
        self.assertEqual([p.name for p in leave], ['both_text.pdf'])

    def test_several_scans_of_one_item_are_all_read(self):
        self.folder('census', ['vol2.pdf', 'insert_1.pdf', 'vol2-merged_text.pdf'])
        take, _ = oq.pdfs_of('census', False)
        self.assertEqual([p.name for p in take], ['insert_1.pdf', 'vol2.pdf'])

    def test_a_folder_that_is_not_there(self):
        self.assertEqual(oq.pdfs_of('nothing', False), ([], []))


class State(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_no_output(self):
        self.assertEqual(oq.state_of(self.out, 10, False), {'complete': False})

    def test_complete_needs_meta_and_the_page_count_of_the_pdf(self):
        (self.out / 'pages.json').write_text(pages(8, 2))
        self.assertFalse(oq.state_of(self.out, 10, False)['complete'])   # no meta.json: the script did not end
        (self.out / 'meta.json').write_text('{}')
        s = oq.state_of(self.out, 10, False)
        self.assertTrue(s['complete'])
        self.assertEqual((s['pages'], s['layer'], s['ocr'], s['empty']), (10, 8, 2, 2))
        self.assertFalse(oq.state_of(self.out, 11, False)['complete'])   # the PDF has another page
        self.assertFalse(oq.state_of(self.out, None, False)['complete'])  # the PDF cannot be opened

    def test_force_ocr_wants_every_page_from_vision(self):
        (self.out / 'pages.json').write_text(pages(8, 2))
        (self.out / 'meta.json').write_text('{}')
        self.assertFalse(oq.state_of(self.out, 10, True)['complete'])
        (self.out / 'pages.json').write_text(pages(0, 10))
        self.assertTrue(oq.state_of(self.out, 10, True)['complete'])
        self.assertTrue(oq.state_of(self.out, 10, False)['complete'])    # a Vision reading is not read again

    def test_a_stopped_run_is_not_complete(self):
        (self.out / 'pages.json').write_text(pages(10, 0))
        (self.out / 'meta.json').write_text('{}')
        (self.out / 'pages.partial.json').write_text(pages(3, 0))
        s = oq.state_of(self.out, 10, False)
        self.assertFalse(s['complete'])
        self.assertEqual(s['partial'], 3)


class Stage(unittest.TestCase):
    def test_only_finished_volumes_are_copied_and_they_keep_their_times(self):
        import os
        with tempfile.TemporaryDirectory() as tmp:
            books, target = Path(tmp) / 'books', Path(tmp) / 'stage'
            jobs = []
            for name, done in (('done', True), ('half', False), ('locked', True)):
                out = books / 'egyptology' / 'item' / name
                out.mkdir(parents=True)
                (out / 'pages.json').write_text(pages(0, 4))
                (out / 'book.txt').write_text('text')
                (out / 'meta.json').write_text('{}')
                if not done:
                    (out / 'pages.partial.json').write_text(pages(0, 2))
                if name == 'locked':
                    (out / 'queue.lock').write_text('1')
                os.utime(out / 'pages.json', (1_700_000_000, 1_700_000_000))
                jobs.append({'ident': 'item', 'pdf': Path(tmp) / f'{name}.pdf', 'out': out})
            old = oq.pdf_pages
            oq.pdf_pages = lambda pdf: 4
            try:
                self.assertEqual(oq.stage(jobs, books, target, True), 1)
            finally:
                oq.pdf_pages = old
            copied = target / 'egyptology' / 'item' / 'done'
            self.assertEqual(sorted(p.name for p in copied.iterdir()), ['book.txt', 'meta.json', 'pages.json'])
            self.assertEqual(int((copied / 'pages.json').stat().st_mtime), 1_700_000_000)
            self.assertFalse((target / 'egyptology' / 'item' / 'half').exists())
            self.assertFalse((target / 'egyptology' / 'item' / 'locked').exists())


class Arguments(unittest.TestCase):
    def test_a_slug_gives_the_identifiers_of_its_record(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'data' / 'source').mkdir(parents=True)
            (root / 'data' / 'source' / 'library-00.jsonl').write_text(
                json.dumps({'id': 'source/a-book-1900', 'x': {'ia': ['vol1item', 'vol2item']}}) + '\n'
                + json.dumps({'id': 'source/no-scan', 'x': {}}) + '\n')
            (root / 'archive' / 'loose-item').mkdir(parents=True)
            (root / 'list.txt').write_text('# a comment\na-book-1900\n\nloose-item\n')
            old = oq.ROOT, oq.ARCHIVE
            oq.ROOT, oq.ARCHIVE = root, root / 'archive'
            try:
                self.assertEqual(oq.identifiers(['a-book-1900']), [('a-book-1900', 'vol1item'), ('a-book-1900', 'vol2item')])
                self.assertEqual(oq.identifiers(['loose-item', 'not-there', 'no-scan']), [('loose-item', 'loose-item')])
                self.assertEqual(oq.identifiers([f'@{root / "list.txt"}', 'a-book-1900']),
                                 [('a-book-1900', 'vol1item'), ('a-book-1900', 'vol2item'), ('loose-item', 'loose-item')])
            finally:
                oq.ROOT, oq.ARCHIVE = old


if __name__ == '__main__':
    unittest.main()
