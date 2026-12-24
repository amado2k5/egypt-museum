"""Large files (over ~500 MB, such as 3D-scan archives) listed in scripts/countries/<list>.json as
[source, source_id, url, local path, licence]: fetched with curl straight to disk, resumable, then recorded in the
manifest. files.py holds a whole file in memory, which is fine for small files only.

  python3 scripts/big_files.py egypt-r6-big
"""
import json, os, subprocess, sys, time
sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, load_manifest, already_have, record

done = load_manifest()
for source, sid, url, rel, lic in json.load(open(os.path.join(os.path.dirname(__file__), "countries", f"{sys.argv[1]}.json"))):
    if already_have(done, rel):
        print("kept", rel); continue
    path = os.path.join(ROOT, rel); os.makedirs(os.path.dirname(path), exist_ok=True)
    part = path + ".part"
    ok = False
    for attempt in range(4):
        r = subprocess.run(["curl", "-sfL", "-C", "-", "--retry", "3", "-A", "islam.museum research (https://islam.museum)",
                            "-o", part, url])
        if r.returncode == 0: ok = True; break
        time.sleep(30)
    if not ok:
        print(f"ERROR {rel}: curl exit {r.returncode}", flush=True); continue
    os.replace(part, path)
    record(source, sid, rel, url, lic, {"kind": "file"})
    print(f"saved {rel} ({os.path.getsize(path):,} bytes)", flush=True)
    time.sleep(1)
