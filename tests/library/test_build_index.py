"""scripts/build_index.py: two readings of one PDF are one volume; a volume is read again only when its files change."""
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / 'scripts' / 'build_index.py'
try:
    import yaml  # noqa: F401
    HAVE_YAML = True
except ImportError:
    HAVE_YAML = False


def write(folder: Path, pages: dict[int, str]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'pages.json').write_text(json.dumps([{'page': n, 'text': t} for n, t in pages.items()]), encoding='utf8')
    (folder / 'meta.json').write_text(json.dumps({'pdf': f'/x/{folder.name}.pdf', 'pages': len(pages)}), encoding='utf8')


@unittest.skipUnless(HAVE_YAML, 'needs PyYAML')
class BuildIndex(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.books = self.root / 'books'
        self.db = self.root / 'index' / 'books.sqlite'
        (self.root / 'register.yaml').write_text('[]', encoding='utf8')

    def tearDown(self):
        self.tmp.cleanup()

    def build(self) -> dict:
        out = subprocess.run([sys.executable, str(SCRIPT), str(self.books), str(self.root / 'register.yaml'), str(self.db)],
                             check=True, capture_output=True, text=True, env={**os.environ, 'EGYPT_RAW': str(self.root)})
        return json.loads(out.stdout.strip().splitlines()[-1])

    def rows(self, sql: str) -> list:
        db = sqlite3.connect(self.db)
        try:
            return db.execute(sql).fetchall()
        finally:
            db.close()

    def test_two_readings_are_one_volume(self):
        book = self.books / 'ei' / 'vol_1'
        write(book, {1: 'Tümen and Küčüm, the whole page', 2: 'half', 3: ''})
        write(book / 'vol_1', {1: 'Tiimen and Kiiciim, the whole page 7', 2: 'half of the page and the column that was lost', 3: 'a page'})
        self.assertEqual(self.build()['volumes_seen'], 1)
        self.assertEqual(self.rows('select folder, pages from volumes'), [('ei/vol_1', 3)])
        self.assertEqual(self.rows('select page, text from pages order by page'),
                         [(1, 'Tümen and Küčüm, the whole page'), (2, 'half of the page and the column that was lost'), (3, 'a page')])
        self.assertEqual(self.build()['volumes_indexed_now'], 0)

    def test_the_second_copy_of_an_older_index_goes(self):
        book = self.books / 'ei' / 'vol_1'
        write(book / 'vol_1', {1: 'the layer'})
        self.build()
        self.assertEqual(self.rows('select folder from volumes'), [('ei/vol_1/vol_1',)])
        write(book, {1: 'the reading by Vision'})
        self.build()
        self.assertEqual(self.rows('select folder from volumes'), [('ei/vol_1',)])
        self.assertEqual(self.rows("select count(*) from pages_fts where pages_fts match 'layer'"), [(0,)])
        self.assertEqual(self.rows("select count(*) from pages_fts where pages_fts match 'vision'"), [(1,)])

    def test_volumes_with_other_names_stay_apart(self):
        write(self.books / 'c' / 'book', {1: 'one'})
        write(self.books / 'c' / 'book' / 'part 2', {1: 'two'})
        write(self.books / 'c' / 'alone' / 'alone', {1: 'three'})
        self.build()
        self.assertEqual(self.rows('select folder from volumes order by folder'),
                         [('c/alone/alone',), ('c/book',), ('c/book/part 2',)])


if __name__ == '__main__':
    unittest.main()
