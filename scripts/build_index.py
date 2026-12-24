"""Full-text index (SQLite FTS5) over every OCR'd book in the islam.museum harvest, page by page, so a name, place or
event can be looked up and cited by book, volume and page.

  python3 scripts/build_index.py <harvest books dir> <register yaml> [index path]
  e.g. python3 scripts/build_index.py /Volumes/exmicroSD/islam-museum-harvest/books register.yaml index/books.sqlite

Tables: books(book_id, category, title, author, ocr_engine), volumes(vol_id, book_id, folder, source_pdf, pages),
pages(vol_id, page, text) and the FTS5 table pages_fts(text) over pages. Rebuilds a volume only when its files change.
Some harvests read one PDF twice: <book>/ holds the first reading and <book>/<book>/ a second one. That is one volume, under
the folder name <book>. It has the text of the first reading; a page of which the first reading has less than 70 % of the text
(a column was lost) comes from the second. Each volume is one transaction, so a reader never waits long.
Search:  sqlite3 index/books.sqlite "SELECT v.book_id, p.page, snippet(pages_fts,0,'[',']','…',12)
          FROM pages_fts JOIN pages p ON p.rowid=pages_fts.rowid JOIN volumes v USING(vol_id)
          WHERE pages_fts MATCH 'Hatshepsut' LIMIT 20"
"""
import json, os, sqlite3, sys
import yaml

books_dir, reg_path = sys.argv[1], sys.argv[2]
db_path = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.environ.get("EGYPT_RAW", "."), "index", "books.sqlite")
os.makedirs(os.path.dirname(db_path), exist_ok=True)
db = sqlite3.connect(db_path)
db.executescript("""
PRAGMA journal_mode=DELETE; PRAGMA synchronous=OFF;
CREATE TABLE IF NOT EXISTS books(book_id TEXT PRIMARY KEY, category TEXT, title TEXT, author TEXT, ocr_engine TEXT);
CREATE TABLE IF NOT EXISTS volumes(vol_id INTEGER PRIMARY KEY, book_id TEXT, folder TEXT UNIQUE, source_pdf TEXT, pages INT, stamp TEXT);
CREATE TABLE IF NOT EXISTS pages(rowid INTEGER PRIMARY KEY, vol_id INT, page INT, text TEXT);
CREATE INDEX IF NOT EXISTS pages_vol ON pages(vol_id);
CREATE VIRTUAL TABLE IF NOT EXISTS pages_fts USING fts5(text, content='pages', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER IF NOT EXISTS pages_ai AFTER INSERT ON pages BEGIN INSERT INTO pages_fts(rowid, text) VALUES (new.rowid, new.text); END;
CREATE TRIGGER IF NOT EXISTS pages_ad AFTER DELETE ON pages BEGIN INSERT INTO pages_fts(pages_fts, rowid, text) VALUES('delete', old.rowid, old.text); END;
""")

def walk_register(node):
    if isinstance(node, dict):
        if "id" in node and ("title" in node or "files" in node): reg[node["id"]] = node
        for v in node.values(): walk_register(v)
    elif isinstance(node, list):
        for v in node: walk_register(v)


reg = {}
walk_register(yaml.load(open(reg_path, encoding="utf8"), Loader=getattr(yaml, "CSafeLoader", yaml.SafeLoader)))


def page_texts(folder):
    pj, bt = os.path.join(folder, "pages.json"), os.path.join(folder, "book.txt")
    if os.path.exists(pj):
        for p in json.load(open(pj, encoding="utf8")):
            if (p.get("text") or "").strip(): yield int(p.get("page") or 0), p["text"]
    elif os.path.exists(bt):
        text = open(bt, encoding="utf8", errors="replace").read()
        parts = text.split("\f") if "\f" in text else [text[i:i + 3000] for i in range(0, len(text), 3000)]
        for i, t in enumerate(parts, 1):
            if t.strip(): yield i, t


def joined(first, second):
    """The pages of two readings of one PDF: the first, but the second where the first lost a part of the page."""
    a, b = dict(first), dict(second)
    for n in sorted(a.keys() | b.keys()):
        t, u = a.get(n, ""), b.get(n, "")
        yield n, u if len(t) < 0.7 * len(u) else t


def files_of(folder):
    return [os.path.join(folder, x) for x in ("pages.json", "book.txt") if os.path.exists(os.path.join(folder, x))]


n_vol = n_new = 0
for category in sorted(os.listdir(books_dir)):
    cdir = os.path.join(books_dir, category)
    if category.startswith(".") or not os.path.isdir(cdir): continue
    for book in sorted(os.listdir(cdir)):
        bdir = os.path.join(cdir, book)
        if book.startswith(".") or not os.path.isdir(bdir): continue
        r = reg.get(book, {})
        ocr = r.get("ocr") if isinstance(r.get("ocr"), dict) else {}
        db.execute("INSERT OR REPLACE INTO books VALUES (?,?,?,?,?)",
                   (book, category, str(r.get("title") or ""), str(r.get("author") or ""), str(ocr.get("engine") or "")))
        folders = [bdir] + [os.path.join(bdir, s) for s in sorted(os.listdir(bdir)) if os.path.isdir(os.path.join(bdir, s)) and not s.startswith(".")]
        second = os.path.join(bdir, book)  # a second reading of the same PDF, when the book folder has a reading of its own
        twice = second in folders and files_of(bdir) and files_of(second)
        if twice:
            folders.remove(second)
            old = db.execute("SELECT vol_id FROM volumes WHERE folder=?", (os.path.relpath(second, books_dir),)).fetchone()
            if old:
                db.execute("DELETE FROM pages WHERE vol_id=?", old); db.execute("DELETE FROM volumes WHERE vol_id=?", old)
                db.commit()
        for f in folders:
            files = files_of(f) + (files_of(second) if twice and f == bdir else [])
            if not files: continue
            stamp = ";".join(f"{os.path.getsize(x)}:{int(os.path.getmtime(x))}" for x in files)
            rel = os.path.relpath(f, books_dir)
            row = db.execute("SELECT vol_id, stamp FROM volumes WHERE folder=?", (rel,)).fetchone()
            n_vol += 1
            if row and row[1] == stamp: continue
            if row:
                db.execute("DELETE FROM pages WHERE vol_id=?", (row[0],)); db.execute("DELETE FROM volumes WHERE vol_id=?", (row[0],))
            meta = {}
            if os.path.exists(os.path.join(f, "meta.json")):
                try: meta = json.load(open(os.path.join(f, "meta.json")))
                except Exception: pass
            cur = db.execute("INSERT INTO volumes(book_id, folder, source_pdf, pages, stamp) VALUES (?,?,?,?,?)",
                             (book, rel, os.path.basename(str(meta.get("pdf") or "")), meta.get("pages"), stamp))
            vid = cur.lastrowid
            texts = joined(page_texts(f), page_texts(second)) if twice and f == bdir else page_texts(f)
            db.executemany("INSERT INTO pages(vol_id, page, text) VALUES (?,?,?)", ((vid, p, t) for p, t in texts))
            db.commit()
            n_new += 1
            if n_new % 50 == 0: print(f"indexed {n_new} volumes ({n_vol} seen)", flush=True)
db.commit()
print(json.dumps({"volumes_seen": n_vol, "volumes_indexed_now": n_new,
                  "pages": db.execute("SELECT count(*) FROM pages").fetchone()[0],
                  "books": db.execute("SELECT count(*) FROM books").fetchone()[0]}), flush=True)
