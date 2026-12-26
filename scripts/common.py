"""Shared pieces for the Egypt museum open-access harvest: paths, a polite HTTP client with retry and backoff,
the append-only provenance manifest, and the idempotency check.

Everything lives under ROOT (the microSD folder). Run the scripts from ROOT:  cd /Volumes/exmicroSD/egypt-museum-raw
"""
import hashlib, json, os, random, threading, time, urllib.error, urllib.request
from datetime import datetime, timezone

ROOT = os.environ.get("EGYPT_RAW", "/Volumes/exmicroSD/egypt-museum-raw")
MANIFEST = os.path.join(ROOT, "manifests", "harvest_manifest.jsonl")
UA = "islam.museum research (https://islam.museum)"
_lock = threading.Lock()


class RateLimiter:
    """At most `rate` requests per second across all threads."""
    def __init__(self, rate):
        self.interval, self.next, self.lock = 1.0 / rate, 0.0, threading.Lock()

    def wait(self):
        with self.lock:
            now = time.monotonic()
            if self.next > now:
                time.sleep(self.next - now)
            self.next = max(now, self.next) + self.interval


def safe_url(url):
    """Percent-encode spaces and non-ASCII characters in a URL; leaves existing escapes and URL syntax alone."""
    import urllib.parse
    return urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%~")


def closed_hosts():
    """The hosts whose robots.txt says no (schema/closed-sites.json), each with the reason."""
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "schema", "closed-sites.json")
    with open(path, encoding="utf-8") as f: return {row[0]: row[1] for row in json.load(f)["sites"]}


def refuse_closed(url):
    """Stops before a request to such a host. The exact host counts here: a museum that closes its pages may give out its data at another one."""
    import urllib.parse
    host = (urllib.parse.urlsplit(url).hostname or "").lower()
    why = closed_hosts().get(host.removeprefix("www."))
    if why: raise PermissionError(f"{host} is closed to robots ({why}): nothing is fetched from it")


def fetch(url, limiter, timeout=60, tries=6, accept=None, data=None, content_type=None, ua=None):
    """GET with exponential backoff and jitter on 429, 5xx and network errors. Returns (bytes, final_url, headers)."""
    url = safe_url(url)
    refuse_closed(url)
    delay = 2.0
    for attempt in range(tries):
        limiter.wait()
        try:
            headers = {"User-Agent": ua or UA}
            if accept: headers["Accept"] = accept
            if content_type: headers["Content-Type"] = content_type
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=timeout) as r:
                body, enc = r.read(), (r.headers.get("Content-Encoding") or "").lower()
                if enc == "gzip": import gzip; body = gzip.decompress(body)
                elif enc == "zstd": from compression import zstd; body = zstd.decompress(body)
                elif enc == "br": import brotli; body = brotli.decompress(body)
                return body, r.geturl(), dict(r.headers)
        except urllib.error.HTTPError as e:
            if e.code == 404: raise
            if e.code not in (403, 429) and e.code < 500: raise
            retry_after = e.headers.get("Retry-After") if e.headers else None
            wait = float(retry_after) if retry_after and retry_after.isdigit() else delay
            why = f"HTTP {e.code}"
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            wait = delay
            why = f"{type(e).__name__}: {e}"
        if attempt == tries - 1: raise RuntimeError(f"gave up after {tries} tries ({why}): {url}")
        time.sleep(wait + random.uniform(0, 1)); delay = min(delay * 2, 120)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""): h.update(chunk)
    return h.hexdigest()


def load_manifest():
    """local_path -> entry, for every file already recorded (the idempotency check)."""
    done = {}
    if os.path.exists(MANIFEST):
        for line in open(MANIFEST, encoding="utf8"):
            if line.strip():
                e = json.loads(line); done[e["local_path"]] = e
    return done


def already_have(done, rel_path):
    """True when the manifest records rel_path and the file on disk still has that size."""
    e = done.get(rel_path); p = os.path.join(ROOT, rel_path)
    return bool(e) and os.path.exists(p) and os.path.getsize(p) == e["file_size_bytes"]


def write_file(rel_path, data):
    p = os.path.join(ROOT, rel_path); os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = p + ".part"
    with open(tmp, "wb") as f: f.write(data)
    os.replace(tmp, p)
    return p


def record(source, source_id, rel_path, source_url, license_, extra=None):
    """Append one provenance line for a file just written. Never records macOS junk files."""
    name = os.path.basename(rel_path)
    if name.startswith("._") or name == ".DS_Store": return None
    p = os.path.join(ROOT, rel_path)
    e = {"source": source, "source_id": str(source_id), "local_path": rel_path, "source_url": source_url,
         "license": license_, "sha256": sha256_file(p), "file_size_bytes": os.path.getsize(p),
         "timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    if extra: e.update(extra)
    with _lock, open(MANIFEST, "a", encoding="utf8") as f:
        f.write(json.dumps(e, ensure_ascii=False) + "\n")
    return e
