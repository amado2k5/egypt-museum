"""Step 1 of the library ingest. Joins everything the harvested material states about the scanned books and writes
one JSON line for each scan (one PDF or one text) into the work folder. Step 2 is tools/ingest/library.ts.

  uv run --with pyyaml python tools/ingest/library_export.py [out.jsonl]

The default output is $EGYPT_WORK/library/scans.jsonl. Nothing on the drives is changed.

What is read (all read-only):
  - the full-text index  $EGYPT_RAW/index/books.sqlite  (tables books, volumes; the page count of each volume)
  - the register snapshot  $EGYPT_RAW/index/harvest-register-snapshot.yaml  (title, author, year, graph ids)
  - the harvest lists  scripts/countries/egypt-books.json and egypt-r*-books.json
  - the harvest manifest  $EGYPT_RAW/manifests/harvest_manifest.jsonl  (licence and rights of each file)
  - $EGYPT_RAW/books-public-domain/archive-org/<identifier>/_meta.json  (the Internet Archive's own metadata)
  - the list of documents on modern Egypt  tools/library/modern-documents.json  and, for their public address and
    licence, the manifest lines of the files under modern/ and the harvest lists scripts/countries/egypt*-files.json
  - the microSD harvest: work/egyptology/manifest.jsonl, work/egyptology/gutenberg.jsonl, library/manifest.jsonl and
    raw/library/<category>/<book>/SOURCE.txt

Only the fields named in META_KEYS are copied from `_meta.json`. That file also holds the e-mail addresses of
uploaders and scanning staff: they are never read into the output, and any e-mail address found in a copied string
is removed.
"""
import glob, json, os, re, sqlite3, sys
from collections import defaultdict
from urllib.parse import unquote

import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.environ.get("EGYPT_RAW", "/Volumes/LaCie/egypt-museum-raw")
WORK = os.environ.get("EGYPT_WORK", "/Volumes/egypt-build/out")
HARVEST = os.environ.get("HARVEST", "/Volumes/exmicroSD/islam-museum-harvest")
INDEX = os.environ.get("EGYPT_INDEX", os.path.join(RAW, "index", "books.sqlite"))
# The categories of the index that hold books about Egypt or books the museum is likely to cite.
CATEGORIES = ("egyptology", "tareekh", "geography", "travel", "extra-architecture")
# The documents on modern Egypt: the category of the index that holds their text, and the list that names them.
DOC_CATEGORY = "egypt-modern"
DOC_LIST = os.path.join(ROOT, "tools", "library", "modern-documents.json")
DOC_KEYS = ("label", "name_ar", "kind", "year", "year_end", "body", "author", "lang", "covers", "slug", "how")
META_KEYS = ("title", "creator", "date", "publisher", "language", "volume", "imagecount",
             "possible-copyright_status", "licenseurl", "rights")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+")


def clean(v):
    """A string, a list of strings joined with '; ', or None. E-mail addresses are removed."""
    if v is None:
        return None
    if isinstance(v, list):
        v = "; ".join(str(x) for x in v if x is not None)
    v = EMAIL.sub("", str(v)).strip()
    return v or None


def jsonl(path):
    if not os.path.exists(path):
        return
    for line in open(path, encoding="utf8"):
        line = line.strip()
        if not line:
            continue
        try:
            yield json.loads(line)
        except ValueError:
            continue  # a line that is still being written


def ia_from_url(url):
    m = re.search(r"archive\.org/(?:download|details|stream)/([^/?#\s]+)", url or "")
    return unquote(m.group(1)) if m else None


def load_register(path):
    reg = {}

    def walk(node):
        if isinstance(node, dict):
            if "id" in node and ("title" in node or "files" in node):
                reg[node["id"]] = node
            for v in node.values():
                walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)

    if os.path.exists(path):
        walk(yaml.load(open(path, encoding="utf8"), Loader=getattr(yaml, "CSafeLoader", yaml.SafeLoader)))
    return reg


def register_year(y):
    """The register writes a year in several shapes. Returns the first year as text, or None."""
    if y is None:
        return None
    text = json.dumps(y, ensure_ascii=False) if isinstance(y, (dict, list)) else str(y)
    if isinstance(y, dict) and "ce" in y:
        text = str(y["ce"])
    m = re.search(r"(?<!\d)(\d{4})(?!\d)", text)
    return m.group(1) if m else None


def register_entry(r):
    """The checked fields of a register entry. A field listed under `unverified` is left out."""
    if not r:
        return None
    un = set(r.get("unverified") or [])
    out = {"title": clean(r.get("title"))}
    for k in ("author", "publisher", "edition", "language"):
        if k not in un and r.get(k):
            out[k] = clean(r[k])
    if "year" not in un:
        y = register_year(r.get("year"))
        if y:
            out["year"] = y
    ids = (r.get("ingestion") or {}).get("graph_ids") or []
    ids = [i for i in ids if isinstance(i, str) and i.startswith("source/")]
    if ids:
        out["graph_ids"] = ids
    return {k: v for k, v in out.items() if v}


def document_scans(manifest_path, volumes, text_pages):
    """
    One line for each document of the list that has a label. The public address and the licence sentence come from
    the manifest line of the file; a file that the manifest does not name (the United Nations files) takes them
    from the harvest list that the downloader used. `address_from` in the list names another file whose address is
    the public address (the page of the document, not the download link of its PDF).
    """
    if not os.path.exists(DOC_LIST):
        return []
    lines = {}
    for r in jsonl(manifest_path):
        path = r.get("local_path") or ""
        if path.startswith("modern/"):
            lines[path] = r
    listed = {}
    for name in sorted(os.path.basename(p) for p in glob.glob(os.path.join(ROOT, "scripts", "countries", "egypt*-files.json"))):
        data = json.load(open(os.path.join(ROOT, "scripts", "countries", name), encoding="utf8"))
        for it in (data["items"] if isinstance(data, dict) else data):
            if isinstance(it, list) and len(it) >= 5 and str(it[3]).startswith("modern/"):
                listed.setdefault(it[3], {"url": it[2], "licence": str(it[4]).split("|")[0].strip(), "list": name})
    by_folder = {}
    for vols in volumes.values():
        for vol_id, folder, _pdf, pages in vols:
            if folder.startswith(DOC_CATEGORY + "/"):
                by_folder[folder] = (vol_id, pages)
    out = []
    for d in json.load(open(DOC_LIST, encoding="utf8"))["documents"]:
        if not d.get("label"):
            continue
        s = {"doc": d["key"], "cat": DOC_CATEGORY, "indexed": False}
        for k in DOC_KEYS:
            if d.get(k) not in (None, ""):
                s[k] = d[k]
        own, own_list = lines.get(d["path"]), listed.get(d["path"])
        where = d.get("address_from") or d["path"]
        url = (lines.get(where) or {}).get("source_url") or (listed.get(where) or {}).get("url")
        if url:
            s["url"] = url
        if own and own.get("license"):
            s["licence"], s["licence_from"] = own["license"], "harvest manifest"
        elif own_list and own_list.get("licence"):
            s["licence"], s["licence_from"] = own_list["licence"], "harvest list " + own_list["list"]
        folder = DOC_CATEGORY + "/" + d["key"]
        if folder in by_folder:
            vol_id, pages = by_folder[folder]
            s.update({"indexed": True, "folder": folder, "pages": pages, "text_pages": text_pages.get(vol_id, 0)})
        out.append(s)
    return out


def main():
    out_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(WORK, "library", "scans.jsonl")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)

    # The harvest lists of this repository. The first list that names an item wins (egypt-books.json).
    lists = {}
    names = ["egypt-books.json"] + sorted(os.path.basename(p) for p in glob.glob(os.path.join(ROOT, "scripts", "countries", "egypt-r*-books.json")))
    for name in names:
        for it in json.load(open(os.path.join(ROOT, "scripts", "countries", name), encoding="utf8"))["items"]:
            lists.setdefault(it[0], {"label": it[1], "lic": it[2], "lang": it[3], "list": name})

    # The harvest manifest: licence and rights of each archive.org file on the LaCie.
    manifest = defaultdict(lambda: {"license": set(), "rights": set(), "pdfs": 0, "bytes": 0})
    mpath = os.path.join(RAW, "manifests", "harvest_manifest.jsonl")
    if not os.path.exists(mpath):
        mpath = os.path.join(ROOT, "manifests", "harvest_manifest.jsonl")
    for r in jsonl(mpath):
        if r.get("source") != "archive-org":
            continue
        m = manifest[r["source_id"]]
        if r.get("license"):
            m["license"].add(r["license"])
        if r.get("rights"):
            m["rights"].add(re.sub(r"<[^>]+>", " ", str(r["rights"])).strip())
        if r.get("kind") == "pdf":
            m["pdfs"] += 1
            m["bytes"] += int(r.get("file_size_bytes") or 0)

    # The microSD harvest.
    eg = {r["id"]: r for r in jsonl(os.path.join(HARVEST, "work", "egyptology", "manifest.jsonl"))}
    gut = {"gutenberg-" + r["pg"]: r for r in jsonl(os.path.join(HARVEST, "work", "egyptology", "gutenberg.jsonl"))}
    lib = defaultdict(dict)  # book id → pdf file name → {ia, title, creator}
    for r in jsonl(os.path.join(HARVEST, "library", "manifest.jsonl")):
        if r.get("status") != "file" or not r.get("file"):
            continue
        ia = r.get("item") or ia_from_url(r.get("source")) or ia_from_url(r.get("source_url"))
        lib[r["id"]][os.path.basename(r["file"])] = {
            "ia": ia, "title": clean(r.get("item_title") or r.get("title")), "creator": clean(r.get("creator"))}
    reg = load_register(os.path.join(RAW, "index", "harvest-register-snapshot.yaml"))

    def source_txt(cat, book):
        """The archive.org items named in raw/library/<category>/<book>/SOURCE.txt."""
        p = os.path.join(HARVEST, "raw", "library", cat, book, "SOURCE.txt")
        if not os.path.exists(p):
            return set()
        return {ia for ia in (ia_from_url(line) for line in open(p, encoding="utf8", errors="replace")) if ia}

    def ia_meta(ident):
        p = os.path.join(RAW, "books-public-domain", "archive-org", ident, "_meta.json")
        if not os.path.exists(p):
            return None
        try:
            md = json.load(open(p, encoding="utf8")).get("metadata") or {}
        except ValueError:
            return None
        out = {k: clean(md.get(k)) for k in META_KEYS}
        if out.get("rights"):
            out["rights"] = re.sub(r"<[^>]+>", " ", out["rights"]).strip()
        return {k: v for k, v in out.items() if v}

    db = sqlite3.connect(f"file:{INDEX}?mode=ro", uri=True)
    marks = ",".join("?" * len(CATEGORIES))
    books = db.execute(f"SELECT book_id, category, title, author FROM books WHERE category IN ({marks})", CATEGORIES).fetchall()
    volumes = defaultdict(list)
    for vol_id, book_id, folder, pdf, pages in db.execute("SELECT vol_id, book_id, folder, source_pdf, pages FROM volumes ORDER BY folder"):
        volumes[book_id].append((vol_id, folder, pdf or "", pages))
    text_pages = dict(db.execute("SELECT vol_id, count(*) FROM pages GROUP BY vol_id"))

    scans = []
    seen_ia = set()
    for book_id, cat, title, author in books:
        base = {"cat": cat, "book": book_id, "idx": {k: v for k, v in (("title", clean(title)), ("author", clean(author))) if v}}
        r = register_entry(reg.get(book_id))
        if r:
            base["reg"] = r
        if cat == "egyptology":
            if book_id in gut:
                g = gut[book_id]
                base["pg"] = g["pg"]
                base["meta"] = {k: v for k, v in (("title", clean(g.get("title"))), ("creator", clean(g.get("authors"))),
                                                  ("language", clean(g.get("lang"))), ("from", "gutenberg")) if v}
            elif book_id in eg:
                e = eg[book_id]
                base["ia"] = e.get("item") or book_id
                base["ia_how"] = "the book id is the identifier (work/egyptology/manifest.jsonl)"
                base["meta"] = {k: v for k, v in (
                    ("title", clean(e.get("title"))), ("creator", clean(e.get("creator"))), ("date", clean(e.get("date"))),
                    ("publisher", clean(e.get("publisher"))), ("language", clean(e.get("lang"))), ("volume", clean(e.get("volume"))),
                    ("licence", clean(e.get("licence"))), ("licence_basis", clean(e.get("licence_basis"))),
                    ("from", "egyptology-manifest")) if v}
            elif book_id in lists:
                # A book of a harvest list that was read into the index after the Egyptology harvest.
                base["ia"] = book_id
                base["ia_how"] = "the book id is the identifier of an item of a harvest list"
        vols = volumes.get(book_id, [])
        if not vols:
            scans.append({**base, "indexed": False})
            if base.get("ia"):
                seen_ia.add(base["ia"])
            continue
        named = source_txt(cat, book_id) if cat != "egyptology" else set()
        for vol_id, folder, pdf, pages in vols:
            s = {**base, "indexed": True, "folder": folder, "pdf": pdf, "pages": pages, "text_pages": text_pages.get(vol_id, 0)}
            if cat == "egyptology" and len(vols) > 1:
                # One item with several PDF files (the five parts of Ramzi's dictionary): each file is a scan.
                s["files"] = len(vols)
            if cat != "egyptology":
                hit = lib.get(book_id, {}).get(pdf)
                stem = pdf[:-4] if pdf.lower().endswith(".pdf") else pdf
                if hit and hit.get("ia"):
                    s["ia"] = hit["ia"]
                    s["ia_how"] = "library/manifest.jsonl names the item of this file"
                elif "__" in stem and stem.split("__")[0] in named:
                    s["ia"] = stem.split("__")[0]
                    s["ia_how"] = "the file name starts with the item, and SOURCE.txt names the item"
                if hit:
                    s["file"] = {k: v for k, v in (("title", hit.get("title")), ("creator", hit.get("creator"))) if v}
            if s.get("ia"):
                seen_ia.add(s["ia"])
            scans.append(s)

    # The items of the harvest lists that the index does not hold under their own identifier.
    for ident in sorted(lists):
        if ident in seen_ia:
            continue
        s = {"ia": ident, "ia_how": "the harvest list names the identifier", "indexed": False}
        if ident in eg:
            e = eg[ident]
            s["eg"] = {k: v for k, v in (
                ("title", clean(e.get("title"))), ("creator", clean(e.get("creator"))), ("date", clean(e.get("date"))),
                ("publisher", clean(e.get("publisher"))), ("language", clean(e.get("lang"))), ("volume", clean(e.get("volume")))) if v}
        scans.append(s)

    # What the harvest lists, the manifest and the Internet Archive's metadata say about every identifier.
    for s in scans:
        ident = s.get("ia")
        if not ident:
            continue
        if ident in lists:
            s["list"] = lists[ident]
        if ident in manifest:
            m = manifest[ident]
            s["manifest"] = {"license": sorted(m["license"]), "rights": sorted(m["rights"]), "pdfs": m["pdfs"], "bytes": m["bytes"]}
        md = ia_meta(ident)
        if md:
            s["ia_meta"] = md

    docs = document_scans(mpath, volumes, text_pages)
    scans.extend(docs)

    def key(s):
        return (s.get("cat") or "~", s.get("book") or s.get("doc") or "", s.get("folder") or "", s.get("ia") or "")

    scans.sort(key=key)
    with open(out_path, "w", encoding="utf8") as f:
        for s in scans:
            f.write(json.dumps(s, ensure_ascii=False, sort_keys=True) + "\n")
    n_idx = sum(1 for s in scans if s["indexed"] and not s.get("doc"))
    print(f"written {len(scans)} scans to {out_path}: {n_idx} indexed volumes of {len(books)} index books; "
          f"{sum(1 for s in scans if not s.get('cat'))} list items outside the index; "
          f"{sum(1 for s in scans if s.get('ia'))} with an Internet Archive identifier; "
          f"{len(docs)} documents on modern Egypt, {sum(1 for s in docs if s['indexed'])} of them in the index")


if __name__ == "__main__":
    main()
