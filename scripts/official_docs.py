"""Official documents named in Gemini's second list: Egyptian laws and constitutions from Manshurat (each node page,
then the PDF it embeds), the 1979 treaty text from Yale's Avalon Project, two 1936 Hansard debates, and the 2012
constitution in Arabic from the Constitute Project. Manshurat asks for a crawl delay of 10 seconds; it is kept.

  python3 scripts/official_docs.py
"""
import os, re, sys, urllib.parse
sys.path.insert(0, os.path.dirname(__file__))
from common import RateLimiter, fetch, load_manifest, already_have, write_file, record

done = load_manifest()
slow, normal = RateLimiter(0.1), RateLimiter(1)
ART141 = "Official document, excluded from protection by Egyptian Law 82/2002 Art. 141"
MANSHURAT = [("13148", "law-82-2002-intellectual-property"), ("1676", "constitution-1923"), ("14315", "constitution-1930"),
             ("1684", "constitution-1956"), ("1688", "constitution-1971"), ("4256", "constitution-2014"),
             ("63719", "law-48-1979-supreme-constitutional-court"),
             # from ChatGPT's second list
             ("14681", "law-178-1952-agrarian-reform"), ("38836", "suez-canal-company-nationalisation-1956"),
             ("1685", "uar-provisional-constitution-1958"), ("43758", "egypt-israel-treaty-approval-1979"),
             ("14675", "constitution-2014-amended-2019")]
for node, name in MANSHURAT:
    base = f"modern/law/manshurat/{name}"
    try:
        url = f"https://manshurat.org/node/{node}"
        if already_have(done, f"{base}.pdf"): continue
        html, _, _ = fetch(url, slow)
        write_file(f"{base}.html", html)
        record("manshurat", node, f"{base}.html", url, ART141, {"kind": "page"})
        m = re.search(r"sites%2Fdefault%2Ffiles%2Fdocs%2Fpdf%2F([0-9A-Za-z_\-]+)\.pdf", html.decode("utf-8", "replace")) or \
            re.search(r"sites/default/files/docs/pdf/([0-9A-Za-z_\-]+)\.pdf", html.decode("utf-8", "replace"))
        f = re.search(r'href="(/(?:en/)?file/\d+/download\?token=[\w-]+)"', html.decode("utf-8", "replace"))
        if not m and not f:
            print("no pdf on", url, "(the law's text is in the saved HTML page)", flush=True); continue
        purl = f"https://manshurat.org/sites/default/files/docs/pdf/{m.group(1)}.pdf" if m else "https://manshurat.org" + f.group(1)
        body, _, _ = fetch(purl, slow, timeout=300)
        write_file(f"{base}.pdf", body)
        record("manshurat", node, f"{base}.pdf", purl, ART141, {"kind": "pdf", "page": url})
        print("saved", base, len(body), flush=True)
    except Exception as e:
        print("ERROR", node, str(e)[:200], flush=True)
OTHER = [
    ("avalon", "isregypt", "https://avalon.law.yale.edu/20th_century/isregypt.asp", "modern/law/treaties/egypt-israel-treaty-1979-avalon.html",
     "Treaty text: an international agreement, excluded by Egyptian Law 82/2002 Art. 141 (Avalon's page wrapper is the Lillian Goldman Law Library's)"),
    ("hansard", "commons-1936-10-29", "https://api.parliament.uk/historic-hansard/commons/1936/oct/29/egypt-treaty-of-alliance",
     "modern/law/hansard/commons-1936-10-29-egypt-treaty-of-alliance.html", "Historic Hansard (UK Parliament); read and cite"),
    ("hansard", "lords-1936-11-25", "https://api.parliament.uk/historic-hansard/lords/1936/nov/25/anglo-egyptian-treaty",
     "modern/law/hansard/lords-1936-11-25-anglo-egyptian-treaty.html", "Historic Hansard (UK Parliament); read and cite"),
    ("hansard", "commons-1882-11-02", "https://api.parliament.uk/historic-hansard/commons/1882/nov/02/egypt-the-trial-of-arabi-pasha",
     "modern/law/hansard/commons-1882-11-02-trial-of-arabi-pasha.html", "Historic Hansard (UK Parliament); read and cite"),
    ("hansard", "lords-1919-03-18", "https://api.parliament.uk/historic-hansard/lords/1919/mar/18/the-situation-in-egypt",
     "modern/law/hansard/lords-1919-03-18-the-situation-in-egypt.html", "Historic Hansard (UK Parliament); read and cite"),
    ("hansard", "commons-1956-04-25", "https://api.parliament.uk/historic-hansard/commons/1956/apr/25/egypt-aswan-high-dam",
     "modern/law/hansard/commons-1956-04-25-egypt-aswan-high-dam.html", "Historic Hansard (UK Parliament); read and cite"),
    ("elections-eg", "pres-2024-result", "https://www.elections.eg/archive/pres-2024/pres-2024-result",
     "modern/elections/pres-2024-result.html", ART141),
    ("elections-eg", "pres-2024-result-by-gov", "https://www.elections.eg/archive/pres-2024/pres-2024-result-by-gov",
     "modern/elections/pres-2024-result-by-gov.html", ART141),
    ("constitute", "Egypt_2012-ar", "https://www.constituteproject.org/constitution/Egypt_2012.pdf?lang=ar",
     "modern/law/constitute/egypt-constitution-2012-ar.pdf", ART141),
]
for src, sid, url, rel, lic in OTHER:
    if already_have(done, rel): continue
    try:
        body, _, _ = fetch(url, normal, timeout=300)
        write_file(rel, body); record(src, sid, rel, url, lic, {"kind": os.path.splitext(rel)[1][1:]})
        print("saved", rel, len(body), flush=True)
    except Exception as e:
        print("ERROR", url, str(e)[:200], flush=True)
print("done", flush=True)
