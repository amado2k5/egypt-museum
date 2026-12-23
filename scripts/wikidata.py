"""Wikidata backbone for a country museum (CC0): every item tied to the country, its historical states, its ancient
civilisation and religion, saved as full entity JSON.

  python3 scripts/wikidata.py egypt            # ids, then full entities
  python3 scripts/wikidata.py egypt --ids-only

Writes wikidata/queries/<name>.json (the SPARQL text and the ids it returned), wikidata/ids.txt (the union) and
wikidata/entities/part-NNNNN.jsonl.gz (one entity JSON per line, 500 per part, from wbgetentities).
Resumable: a part already in the manifest is not fetched again.
"""
import argparse, gzip, io, json, os, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, RateLimiter, fetch, load_manifest, already_have, write_file, record

SPARQL = "https://query.wikidata.org/sparql"
API = "https://www.wikidata.org/w/api.php"
LICENSE = "CC0 1.0 (Wikidata)"
sparql_limiter, api_limiter = RateLimiter(0.5), RateLimiter(4)


def sparql(q):
    data, _, _ = fetch(SPARQL, sparql_limiter, timeout=120, accept="application/sparql-results+json",
                       data=urllib.parse.urlencode({"query": q}).encode())
    return json.loads(data)["results"]["bindings"]


def qids(rows, var="i"):
    return sorted({r[var]["value"].rsplit("/", 1)[1] for r in rows if r[var]["value"].rsplit("/", 1)[1].startswith("Q")})


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("country"); ap.add_argument("--ids-only", action="store_true")
    a = ap.parse_args()
    cfg = json.load(open(os.path.join(os.path.dirname(__file__), "countries", f"{a.country}.json")))["wikidata"]
    C = cfg["country"]
    states_rows = sparql(f"""SELECT DISTINCT ?i WHERE {{ ?i wdt:P36 ?c . ?c wdt:P17 wd:{C} .
        ?i wdt:P31/wdt:P279* wd:Q3024240 }}""")
    states = [q for q in qids(states_rows) if q not in cfg["states_exclude"]]
    parts = qids(sparql(" ".join(f"SELECT DISTINCT ?i WHERE {{ ?i wdt:P361 wd:{x} }}" for x in cfg["civilisations"][:1])))
    S = sorted(set([C] + cfg["civilisations"] + states + parts))
    vals = " ".join(f"wd:{s}" for s in S)
    queries = {
        "states": None,
        "located_in": f"SELECT DISTINCT ?i WHERE {{ VALUES ?s {{ {vals} }} ?i wdt:P17 ?s }}",
        "citizens": f"SELECT DISTINCT ?i WHERE {{ VALUES ?s {{ {vals} }} ?i wdt:P27 ?s }}",
        "origin": f"SELECT DISTINCT ?i WHERE {{ VALUES ?s {{ {vals} }} ?i wdt:P495 ?s }}",
        "born_or_died_here": f"SELECT DISTINCT ?i WHERE {{ ?p wdt:P17 wd:{C} . ?i wdt:P19|wdt:P20 ?p . ?i wdt:P31 wd:Q5 }}",
        "events_here": f"SELECT DISTINCT ?i WHERE {{ ?p wdt:P17 wd:{C} . ?i wdt:P276 ?p }}",
        "office_holders": f"SELECT DISTINCT ?i WHERE {{ VALUES ?s {{ {vals} }} ?pos wdt:P1001 ?s . ?i wdt:P39 ?pos }}",
        "positions": " UNION ".join(f"{{ ?i wdt:P39 wd:{p} }}" for p in cfg["positions"]).join(["SELECT DISTINCT ?i WHERE { ", " }"]),
        "religion": " UNION ".join(f"{{ ?i wdt:P140|wdt:P1049 wd:{r} }}" for r in cfg["religions"]).join(["SELECT DISTINCT ?i WHERE { ", " }"]),
        "periods_of": f"SELECT DISTINCT ?i WHERE {{ VALUES ?s {{ {vals} }} {{ ?i wdt:P2348 ?s }} UNION {{ ?per wdt:P361 ?s . ?i wdt:P2348 ?per }} }}",
        "about": f"SELECT DISTINCT ?i WHERE {{ VALUES ?s {{ {vals} {' '.join('wd:'+x for x in cfg['subjects'])} }} ?i wdt:P921 ?s }}",
        "part_of_states": f"SELECT DISTINCT ?i WHERE {{ VALUES ?s {{ {vals} }} ?i wdt:P361 ?s }}",
    }
    union = set(S)
    for name, q in queries.items():
        rel = f"wikidata/queries/{name}.json"
        p = os.path.join(ROOT, rel)
        if os.path.exists(p):
            ids = json.load(open(p))["ids"]
        else:
            try:
                ids = S if name == "states" else qids(sparql(q))
            except Exception as e:
                print(f"{name}: FAILED ({str(e)[:120]}); left out, run again later", flush=True); continue
            write_file(rel, json.dumps({"query": q, "ids": ids}, indent=0).encode())
        print(f"{name}: {len(ids)}", flush=True)
        union |= set(ids)
    ids = sorted(union, key=lambda q: int(q[1:]))
    write_file("wikidata/ids.txt", ("\n".join(ids) + "\n").encode())
    print(f"union: {len(ids)} items", flush=True)
    if a.ids_only: return
    done = load_manifest()
    PART = 500
    for n in range(0, len(ids), PART):
        rel = f"wikidata/entities/part-{n // PART:05d}.jsonl.gz"
        if already_have(done, rel): continue
        buf = io.BytesIO()
        with gzip.GzipFile(fileobj=buf, mode="wb") as gz:
            for m in range(n, min(n + PART, len(ids)), 50):
                batch = ids[m:m + 50]
                data, _, _ = fetch(API, api_limiter, timeout=120, data=urllib.parse.urlencode(
                    {"action": "wbgetentities", "ids": "|".join(batch), "format": "json"}).encode())
                for e in json.loads(data).get("entities", {}).values():
                    if "missing" not in e:
                        gz.write((json.dumps(e, ensure_ascii=False) + "\n").encode())
        write_file(rel, buf.getvalue())
        record("wikidata", f"{ids[n]}..{ids[min(n + PART, len(ids)) - 1]}", rel,
               f"{API}?action=wbgetentities", LICENSE, {"kind": "entities", "count": min(PART, len(ids) - n)})
        print(f"part {n // PART}: {min(n + PART, len(ids))}/{len(ids)}", flush=True)


if __name__ == "__main__":
    main()
