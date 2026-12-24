"""Objects of Egypt after the pharaohs: what the first harvests of the museums left out (24 December 2026).

  python3 scripts/later_objects.py met-select        # reads the Met's Open Access CSV, writes the list of object ids
  python3 scripts/later_objects.py met-records       # the record of each id, from the collection API
  python3 scripts/later_objects.py met-images        # the picture of each public-domain record
  python3 scripts/later_objects.py cleveland         # CC0 works of Egypt outside the Egyptian department, with pictures
  python3 scripts/later_objects.py aic-records       # Art Institute of Chicago: works of Egypt the first harvest left out
  python3 scripts/later_objects.py aic-images        # pictures of the public-domain works of Egypt (one a second)

The Met: the first harvest (scripts/met.py) took department 10 only. The CSV of the Met (CC0) names the country, the
culture and the find place of each object of every department, so the choice needs no request. `met_wanted` says why
each object is taken; the reason is kept beside the id. The museum gives its data under CC0 for every object, and
its picture only where `isPublicDomain` is true; the record of another object is kept without a picture.

Rates: the servers of the Met answer 403 after about 80 requests in a short time, so each gets 5 requests in 4 seconds;
Cleveland gets 4 a second at most, and the Art Institute 1 a second, as its documentation asks. A server that answers
403 or 429 twice in a row ends the run: the museum does not press a server that says no.
Files are written once; a run can be stopped and started again.
"""
import csv, json, os, re, sys, time, unicodedata, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, UA, RateLimiter, already_have, load_manifest, record, safe_url, write_file

MET_API = "https://collectionapi.metmuseum.org/public/collection/v1"
MET_CSV = "met-open-access/openaccess-csv/MetObjects.csv"
MET_IDS = "met-open-access/later-objectIDs.json"
MET_META, MET_IMG = "met-open-access/metadata-later", "met-open-access/images-later"
MET_LICENSE = "CC0 1.0 (The Met Open Access, isPublicDomain=true)"
MET_DATA_LICENSE = "CC0 1.0 (The Met Open Access, data; the picture is not public domain)"
MAX_ORIGINAL = 15 * 1024 * 1024


class Refused(Exception):
    """The server said no twice."""


def get(url, limiter, timeout=120, headers=None, max_bytes=None, again=True):
    """GET. A 403 or 429 is tried once more after a pause and then ends the run; with `again` False it is given back
    to the caller at once. Returns None when the file is over max_bytes."""
    no = 0
    for attempt in range(5):
        limiter.wait()
        try:
            req = urllib.request.Request(safe_url(url), headers={"User-Agent": UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                if max_bytes and int(r.headers.get("Content-Length") or 0) > max_bytes: return None
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 429):
                if not again: raise
                no += 1
                if no == 2: raise Refused(f"{e.code} {url}")
                time.sleep(60)
            elif e.code >= 500: time.sleep(5 * (attempt + 1))
            else: raise
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError):
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"gave up: {url}")


def run_all(items, work, threads):
    """Runs work(item) in a few threads; the first Refused ends the run. Prints counts."""
    counts, errors, stop = {}, [], []

    def one(x):
        if stop: return
        try: k = work(x)
        except Refused as e: stop.append(str(e)); k = "refused"
        except Exception as e: errors.append(f"{x}: {str(e)[:160]}"); k = "error"
        counts[k] = counts.get(k, 0) + 1
        n = sum(counts.values())
        if n % 250 == 0: print(n, counts, flush=True)
    with ThreadPoolExecutor(threads) as pool: list(pool.map(one, items))
    print("done", counts)
    if stop: print("STOPPED, the server refused:", stop[0])
    for e in errors[:30]: print("ERROR", e)


# ── The Met ──────────────────────────────────────────────────────────────────────────────────────────────

GEO = ["City", "State", "County", "Country", "Region", "Subregion", "Locale", "Locus", "Excavation", "River"]
EGYPT = re.compile(r"\begypt|\bcairo\b|\bfustat\b", re.I)
# "Egyptian Revival", and Alexandria and Cairo in the United States, are not Egypt.
NOT_EGYPT = re.compile(r"united states|virginia|egyptian revival|egyptomania", re.I)
# Words of a photograph's title that mean a place in Egypt or Nubia, or the voyage on the Nile. The title is read
# without its accents, because the French photographers of the 1850s wrote each name in several ways.
PHOTO = re.compile(r"\b(?:egypt\w*|egipt\w*|aegypten|cairo|caire|kaire|alexandri[ae]|alexandrie|nile|nil|nubi\w*|[dg]j?i[sz]eh|gi[sz]a|ghi[sz]eh|"
    r"pyramid\w*|sph[iy]nx|karna[kc]|louxor|luxor|lou[qk]sor|thebes|philae|philæ|philœ|philoe|phil‘|assouan|aswan|edfou|edfu|denderah?|dend[eo]ur|andour|"
    r"abydos|abydus|memphis|sakkarah?|saqqarah?|medinet[- ]h?abo?u|ramesseum|rhamesseum|rhamseion|ramasseum|memnonium|"
    r"k[oô]u?m[- ]ombou?|abou[- ]?s[ie]mb[ei]l|abu simbel|abo-sembil|ib[sz]amboul|ipsamboul|sinai|esneh?|memnon|"
    r"beni[- ]has[sc]?an|beni[- ]hacan|beni[- ]souef|kalab[sc]*h?eh?|dakkeh?|dandour|dendur|korosko|kosseir|girgeh|"
    r"syout|siout|assiout|osiout|minieh|h?erment|hermonthis|gournah|kournah|qournah|biban[- ]el|silsilis|selseleh|assassif|"
    r"sebou?ah?|sebona|saboua|amada|deir, |derr|deyr|ibrim|ibrym|semneh|halfa|cataractes?|cataracts?|kardassy|kardacy|kartas|"
    r"dj?[eg]rf[- ]hoss?ein|gerf[- ]hocein|djerf-hocein|maharakka|mahara?kk?ah?|deboud?e?|debod|tafah|tafa|teffah|kasr[- ]el|"
    r"suez|port[- ]said|mamluks?|mamelouks?|khalif[ae]?s?|califes?|boulak|boulaq|rhoda|gez[iy]reh?t?|choubrah?|shubra|heliopolis|dahchour|"
    r"abaziz|souadj|souhadj|el[- ]kab|garara|hamarneh|haou|djebel-el-teir|abou-hor|djebel-aboucir|batu-el-hadjar|"
    r"sultan (?:hassan|tarabey)|ibn touloun|ismail pacha|fouah|rosette|mosquee?(?=.*(?:kaire|caire)))\b", re.I)
PHOTO_ELSEWHERE = re.compile(r"virginia|\bva\.|n\.y\.|nevada|metropolitan museum|crystal palace|egyptian court|tropical department|"
    r"orange (?:and|&) alexandria|hotel gayoso|egyptian (?:bride|princess)|carving a sphinx|^nubia$|midway|"
    r"columbian exposition|confederate|railroad|rail road|recording studio|revival|ethiopia|algeria|cherchell|central park|new york|"
    r"jerusalem|baalbe[kc]|balbek|syri[ae]|palestin\w*|leban\w*|liban|damas\w*|beyrouth|beirut|\bgrece\b|"
    r"\bathenes\b|\bathens\b|\brome\b|constantinople|louvre|\bparis\b|london|\brhodes\b|\bsmyrn\w*|toulon|\balep\b", re.I)
PHOTO_KIND = re.compile(r"photograph|album|stereograph|photomechanical|negative|daguerreotype|lithograph", re.I)


# A book or an album of several countries that names Egypt first.
PHOTO_ALBUM = re.compile(r"^egypte?(?:,| and) (?:nubie|sinai|palestine)", re.I)


def plain(text):
    """The text without its accents: "Dendérah" gives "Denderah"."""
    return "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))


def met_wanted(x):
    """Why the object belongs to Egypt after the pharaohs, or None."""
    dep, geo = x["Department"], " | ".join(x[k] or "" for k in GEO)
    if dep == "Egyptian Art": return None
    end = int(x["Object End Date"]) if re.fullmatch(r"-?\d+", x["Object End Date"] or "") else None
    title = x["Title"] or ""
    if dep == "Photographs":
        if not PHOTO_KIND.search(x["Object Name"] or ""): return None
        title = plain(title)
        if PHOTO.search(title) and (PHOTO_ALBUM.search(title) or not PHOTO_ELSEWHERE.search(title)) and (end is None or end <= 1930): return "a photograph whose title names Egypt"
        return None
    # An ancient object of these departments belongs to the chapters that the first harvest filled.
    if end is not None and end < 250: return None
    where = f"{geo} | {x['Culture'] or ''}"
    if EGYPT.search(where) and not NOT_EGYPT.search(where): return "the museum names Egypt as a place or a culture"
    if dep in ("Islamic Art", "Arms and Armor", "Medieval Art") and re.search(r"mamluk|\bcoptic\b", x["Culture"] or "", re.I): return "the culture is Mamluk or Coptic"
    if re.search(r"(?:^|\|)\s*Egyptian\b", x["Artist Nationality"] or ""): return "the museum names the maker as Egyptian"
    return None


# The columns of the CSV that hold the place, and the names of the same fields in the API.
MET_PLACE = {"Geography Type": "geographyType", "Country": "country", "Region": "region", "Subregion": "subregion",
             "County": "county", "City": "city", "State": "state", "Locale": "locale", "Locus": "locus"}


def met_select():
    csv.field_size_limit(10 ** 8)
    out = {}
    with open(os.path.join(ROOT, MET_CSV), encoding="utf-8-sig") as f:
        for x in csv.DictReader(f):
            why = met_wanted(x)
            if not why: continue
            out[x["Object ID"]] = {"department": x["Department"], "why": why, "public": x["Is Public Domain"] == "True"}
            # The API gives one place of a record that has two ("Made in Syria, found in Egypt") and does not say so.
            if any("|" in (x[k] or "") for k in MET_PLACE): out[x["Object ID"]]["places"] = {a: x[k] or "" for k, a in MET_PLACE.items()}
            if x["Culture"]: out[x["Object ID"]]["culture"] = x["Culture"]
    write_file(MET_IDS, (json.dumps(out, indent=0) + "\n").encode())
    by = {}
    for v in out.values():
        k = f"{v['department']}: {v['why']}"; by.setdefault(k, [0, 0]); by[k][0] += 1; by[k][1] += v["public"]
    for k, v in sorted(by.items(), key=lambda t: -t[1][0]): print(f"{v[0]:6} (public domain {v[1]})  {k}")
    print(len(out), "objects")


MET_RATE = 1.25


def met_ids():
    """The chosen ids, those with a picture that may be copied first."""
    ids = json.load(open(os.path.join(ROOT, MET_IDS)))
    return sorted(ids, key=lambda i: (not ids[i]["public"], ids[i]["department"] == "Photographs", int(i)))


def met_records():
    done, limiter = load_manifest(), RateLimiter(MET_RATE)

    def one(oid):
        rel = f"{MET_META}/{oid}.json"
        if already_have(done, rel): return "kept"
        url = f"{MET_API}/objects/{oid}"
        try: obj = json.loads(get(url, limiter))
        except urllib.error.HTTPError as e: return f"http {e.code}"
        write_file(rel, json.dumps(obj, ensure_ascii=False, indent=1).encode())
        record("met", oid, rel, url, MET_LICENSE if obj.get("isPublicDomain") else MET_DATA_LICENSE, {"kind": "metadata"})
        return "saved"
    run_all([i for i in met_ids()], one, 4)


def met_images():
    done, limiter = load_manifest(), RateLimiter(MET_RATE)

    def one(oid):
        rel, meta = f"{MET_IMG}/{oid}.jpg", os.path.join(ROOT, MET_META, f"{oid}.json")
        if already_have(done, rel): return "kept"
        if not os.path.exists(meta): return "no record yet"
        obj = json.load(open(meta, encoding="utf8"))
        if not obj.get("isPublicDomain"): return "not public domain"
        big, small = obj.get("primaryImage") or "", obj.get("primaryImageSmall") or ""
        if not (big or small): return "no picture"
        img, variant, src = None, "primaryImage", big
        if big:
            try: img = get(big, limiter, 180, max_bytes=MAX_ORIGINAL)
            except urllib.error.HTTPError as e:
                if not small: return f"http {e.code}"
        if img is None:
            variant, src = "primaryImageSmall", small or big
            try: img = get(src, limiter, 180)
            except urllib.error.HTTPError as e: return f"http {e.code}"
        if img[:3] != b"\xff\xd8\xff" and img[:4] != b"\x89PNG": return "not a picture"
        write_file(rel, img)
        record("met", oid, rel, src, MET_LICENSE, {"kind": "image", "image_variant": variant})
        return variant
    run_all(met_ids(), one, 4)


# ── The Cleveland Museum of Art ──────────────────────────────────────────────────────────────────────────

CMA_API = "https://openaccess-api.clevelandart.org/api/artworks/"
CMA_LICENSE = "CC0 1.0 (Cleveland Museum of Art Open Access)"
CMA_FIRST = "Egyptian and Ancient Near Eastern Art"


def cleveland():
    done, limiter = load_manifest(), RateLimiter(4)
    found = {}
    # The API looks for the word in the culture, in the find place and in the whole text; `cma_wanted` decides.
    for query in ({"culture": "Egypt"}, {"culture": "Mamluk"}, {"culture": "Coptic"}, {"culture": "Fatimid"}, {"q": "Egypt"}, {"q": "Cairo"}, {"q": "Fustat"}):
        skip = 0
        while True:
            page = json.loads(get(f"{CMA_API}?{urllib.parse.urlencode({**query, 'cc0': 1, 'skip': skip, 'limit': 100})}", limiter))
            for r in page["data"]: found[r["id"]] = r
            skip += 100
            if skip >= page["info"]["total"] or not page["data"]: break
        print(query, page["info"]["total"], "found so far", len(found), flush=True)

    def wanted(r):
        if r.get("department") == CMA_FIRST or (r.get("share_license_status") or "").upper() != "CC0": return False
        text = " ".join((r.get("culture") or []) + [r.get("find_spot") or "", r.get("collection") or ""])
        return bool(re.search(r"egypt|cairo|fustat|\bcoptic\b|mamluk", text, re.I))
    take = [r for r in found.values() if wanted(r)]
    print("works taken", len(take))

    def one(r):
        rid = r["id"]
        meta = f"cleveland-open-access/metadata-later/{rid}.json"
        if not already_have(done, meta):
            write_file(meta, json.dumps(r, ensure_ascii=False, indent=1).encode())
            record("cleveland", rid, meta, f"{CMA_API}{rid}", CMA_LICENSE, {"kind": "metadata", "accession_number": r.get("accession_number")})
        rel = f"cleveland-open-access/images-later/{rid}.jpg"
        if already_have(done, rel): return "kept"
        images = r.get("images") or {}
        # The "print" rendition (3,400 px at most) keeps the threads of a textile; "web" is about 900 px.
        for variant in ("print", "web"):
            url = (images.get(variant) or {}).get("url")
            if not url: continue
            img = get(url, limiter, 180, max_bytes=MAX_ORIGINAL)
            if img is None: continue
            write_file(rel, img)
            record("cleveland", rid, rel, url, CMA_LICENSE, {"kind": "image", "image_variant": variant, "accession_number": r.get("accession_number")})
            return variant
        return "no picture"
    run_all(sorted(take, key=lambda r: r["id"]), one, 2)


# ── The Art Institute of Chicago ─────────────────────────────────────────────────────────────────────────

AIC_API = "https://api.artic.edu/api/v1/artworks"
AIC_LICENSE = "CC0 1.0 (Art Institute of Chicago, is_public_domain=true)"
AIC_DATA_LICENSE = "CC0 1.0 (Art Institute of Chicago, data; the picture is not public domain)"
AIC_HEADERS = {"AIC-User-Agent": UA}


def aic_records():
    """The first harvest asked for the place "Egypt" and the public domain. This one asks for the rest: other names
    of the place ("Egypt or Syria", "Cairo"), and the works of Egypt whose picture is not in the public domain. The
    search gives 1,000 results at most for one question (its documentation says so), so there are several."""
    done, limiter = load_manifest(), RateLimiter(1)
    egypt = {"term": {"place_of_origin.keyword": "Egypt"}}
    words = [{"match_phrase": {"place_of_origin": w}} for w in ("Egypt", "Cairo", "Fustat", "Fayum", "Alexandria")]
    questions = [{"bool": {"should": words, "minimum_should_match": 1, "must_not": [egypt]}},
                 {"bool": {"must": [egypt], "must_not": [{"term": {"is_public_domain": True}}]}}]
    # The first harvest met the same limit: it holds 998 of the 1,224 public-domain works. The dates divide them.
    for low, high in ((None, -1500), (-1500, -600), (-600, 0), (0, 300), (300, 900), (900, None)):
        span = {**({"gte": low} if low is not None else {}), **({"lt": high} if high is not None else {})}
        questions.append({"bool": {"must": [egypt, {"range": {"date_start": span}}]}})
    seen = {}
    for question in questions:
        page = 1
        while True:
            q = {"query": question, "limit": 100, "page": page, "fields": "*"}
            d = json.loads(get(f"{AIC_API}/search?params={urllib.parse.quote(json.dumps(q))}", limiter, headers=AIC_HEADERS))
            for o in d["data"]: seen[o["id"]] = o
            if page >= min(10, d["pagination"]["total_pages"]): break
            page += 1
        print("question", json.dumps(question)[-90:], d["pagination"]["total"], flush=True)
    new = 0
    for oid, o in sorted(seen.items()):
        if os.path.exists(os.path.join(ROOT, f"museums/aic/metadata/{oid}.json")): continue
        rel = f"museums/aic/metadata-later/{oid}.json"
        if already_have(done, rel): continue
        write_file(rel, json.dumps(o, ensure_ascii=False, indent=1).encode())
        record("aic", oid, rel, o["api_link"], AIC_LICENSE if o.get("is_public_domain") else AIC_DATA_LICENSE, {"kind": "metadata"})
        new += 1
        print(oid, o.get("place_of_origin"), "|", o.get("title"), "|", o.get("date_display"), "|", o.get("is_public_domain"))
    print("records of these places", len(seen), "new", new)


def aic_images():
    """One request a second, one thread, the size that the documentation recommends. The server refuses some single
    pictures (403) and gives the next one; three refusals in a row mean that it refuses us, and the run ends."""
    done, limiter = load_manifest(), RateLimiter(1)
    items, row = [], [0]
    for folder in ("metadata", "metadata-later"):
        d = os.path.join(ROOT, "museums/aic", folder)
        if os.path.isdir(d): items += [os.path.join(d, f) for f in sorted(os.listdir(d)) if f.endswith(".json") and not f.startswith("._")]

    def one(path):
        oid = os.path.basename(path)[:-5]
        rel = f"museums/aic/images/{oid}.jpg"
        if already_have(done, rel): return "kept"
        o = json.load(open(path, encoding="utf8"))
        if o.get("is_public_domain") is not True: return "not public domain"
        if not o.get("image_id"): return "no picture"
        url = f"https://www.artic.edu/iiif/2/{o['image_id']}/full/843,/0/default.jpg"
        try: img = get(url, limiter, headers=AIC_HEADERS, again=False)
        except urllib.error.HTTPError as e:
            row[0] += 1
            if row[0] >= 3: raise Refused(f"three in a row, last {e.code} {url}")
            print("refused", oid, e.code, flush=True)
            return f"http {e.code}"
        row[0] = 0
        if img[:3] != b"\xff\xd8\xff": return "not a picture"
        write_file(rel, img)
        record("aic", oid, rel, url, AIC_LICENSE, {"kind": "image", "image_variant": "843"})
        return "saved"
    run_all(items, one, 1)


JOBS = {"met-select": met_select, "met-records": met_records, "met-images": met_images, "cleveland": cleveland,
        "aic-records": aic_records, "aic-images": aic_images}

if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in JOBS: sys.exit(f"one of: {', '.join(JOBS)}")
    JOBS[sys.argv[1]]()
