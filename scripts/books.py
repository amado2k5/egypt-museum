"""Books from the Internet Archive listed in scripts/countries/<country>-books.json: every PDF of each item, into
books-public-domain/archive-org/<identifier>/, plus the item's metadata JSON. Resumable through the manifest.

  python3 scripts/books.py egypt
"""
import json, os, re, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from common import RateLimiter, fetch, load_manifest, already_have, write_file, record

limiter = RateLimiter(1)
cfg = json.load(open(os.path.join(os.path.dirname(__file__), "countries", f"{sys.argv[1]}-books.json")))
done = load_manifest()
LIC = {"pd": "Public domain (published before 1931; US)",
       "egypt-pd": "Public domain in Egypt (author or legal-person term of 50 years expired, Law 82/2002 Arts. 160-162); US status not checked: read and cite, republish only after checking",
       "official": "Official document, excluded from protection by Egyptian Law 82/2002 Art. 141",
       "read-only": "Edition may be in copyright: read and cite only, never republish"}
# An item is [identifier, label, status, lang] or [identifier, label, status, lang, regex]: with a regex, only PDFs whose
# name matches it are fetched. A derived "<name>_text.pdf" is skipped when "<name>.pdf" is in the item (we OCR ourselves).
for item in cfg["items"]:
    ident, label, status, lang = item[:4]
    only = re.compile(item[4]) if len(item) > 4 else None
    base = f"books-public-domain/archive-org/{ident}"
    try:
        data, _, _ = fetch(f"https://archive.org/metadata/{ident}", limiter)
        meta = json.loads(data)
        if not already_have(done, f"{base}/_meta.json"):
            write_file(f"{base}/_meta.json", json.dumps(meta, ensure_ascii=False, indent=1).encode())
            record("archive-org", ident, f"{base}/_meta.json", f"https://archive.org/metadata/{ident}", LIC[status],
                   {"kind": "metadata", "label": label, "lang": lang})
        pdfs = [f for f in meta.get("files", []) if f["name"].lower().endswith(".pdf")]
        names = {f["name"] for f in pdfs}
        pdfs = [f for f in pdfs if not (f["name"].endswith("_text.pdf") and f["name"][:-9] + ".pdf" in names)]
        if only: pdfs = [f for f in pdfs if only.search(f["name"])]
        if not pdfs: print("NO PDF", ident, flush=True); continue
        for f in pdfs:
            rel = f"{base}/{f['name'].replace('/', '_')}"
            if already_have(done, rel): continue
            url = f"https://archive.org/download/{ident}/{urllib.parse.quote(f['name'])}"
            body, _, _ = fetch(url, limiter, timeout=3600)
            write_file(rel, body)
            record("archive-org", ident, rel, url, LIC[status], {"kind": "pdf", "label": label, "lang": lang,
                   "ia_sha1": f.get("sha1"), "rights": meta.get("metadata", {}).get("rights") or meta.get("metadata", {}).get("licenseurl")})
            print(f"saved {rel} ({len(body):,} bytes)", flush=True)
    except Exception as e:
        print(f"ERROR {ident}: {str(e)[:200]}", flush=True)
print("done", flush=True)
