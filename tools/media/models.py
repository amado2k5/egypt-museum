# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["numpy", "open3d", "pymeshlab", "pillow"]
# ///
"""Makes the 3D models of the museum smaller, measures what was lost, and renders one still picture of each.

  uv run tools/media/models.py                  every vessel of the deposit
  uv run tools/media/models.py UC6192 UC4356    some vessels

Input (read only): the packages of Zenodo record 24487860 under $EGYPT_RAW/3d/zenodo-24487860/ (CC BY 4.0,
ScanCivilization). Of each package it takes one MEASURED capture (role "Publish"), never the "Aesthetic"
reconstruction. Where a package has two measured captures, one that the makers did not repair comes first; of two
that are alike in this, it takes the one that the deposit shows first (its picture variant is "primary").

Output:
  $EGYPT_WORK/media/petrie/<accession>.glb          the smaller model: standard glTF 2.0, no extension, metres, Y up
  $EGYPT_WORK/media-work/petrie/<accession>.png     the still picture, 1920 by 1440, for tools/media/av.ts
  $EGYPT_WORK/media-work/petrie/<accession>.json    the numbers: triangles before and after, the distance between the
                                                    two surfaces, the size, and the catalogue data of the package; the ingest
                                                    tool (tools/ingest/objects/petrie.ts) reads them

The distance is measured in both directions, from points of one surface to the nearest point of the other surface:
400,000 points spread by area on each, and every vertex of the original. The number that the museum states is the
larger of the two directions.
"""
import hashlib, json, os, struct, sys, zipfile
import numpy as np

RAW = os.environ.get("EGYPT_RAW", "/Volumes/LaCie/egypt-museum-raw")
WORK = os.environ.get("EGYPT_WORK", "/Volumes/egypt-build/out")
DEPOSIT = os.path.join(RAW, "3d", "zenodo-24487860")
OUT = os.path.join(WORK, "media", "petrie")
NOTES = os.path.join(WORK, "media-work", "petrie")
TRIANGLES = 40_000
SAMPLES = 400_000
# The camera of the still picture. site/scripts/model.js begins with the same view.
FOV, ELEVATION, MARGIN = 28.0, 20.0, 0.86
SIZE = (1920, 1440)
STONE, INSIDE, GROUND = (0.80, 0.775, 0.735), (0.42, 0.30, 0.22), (0.105, 0.094, 0.078)


UNTOUCHED = "Publication copy of one whole raw capture."


def pick(obj):
    """The measured capture to publish. A capture that the makers did not repair comes first ("Publication copy of
    one whole raw capture"); then the one whose picture the deposit shows first; and never a choice without a rule."""
    left = [f for f in obj["files"] if f["role"] == "Publish"]
    shown = {f["capture"] for f in obj["files"] if f["role"] == "Aesthetic" and f.get("display_variant") == "primary"}
    for rule in (lambda f: f["method"].startswith(UNTOUCHED), lambda f: f["capture"] in shown):
        left = [f for f in left if rule(f)] or left
    if len(left) != 1:
        raise SystemExit(f"{obj['accession']}: no rule says which of {sorted(f['capture'] for f in left)} to take")
    return left[0]


def read_stl(data):
    n = int.from_bytes(data[80:84], "little")
    kind = np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
    if len(data) != 84 + n * kind.itemsize:
        raise SystemExit("not a binary STL file")
    corners = np.ascontiguousarray(np.frombuffer(data, kind, n, 84)["v"].reshape(-1, 3))
    key, faces = np.unique(corners.view(np.dtype((np.void, 12))).ravel(), return_inverse=True)
    return np.frombuffer(key.tobytes(), "<f4").reshape(-1, 3).astype(np.float64), faces.reshape(-1, 3).astype(np.int32)


def reduce(v, f):
    import pymeshlab
    ms = pymeshlab.MeshSet(verbose=False)
    ms.add_mesh(pymeshlab.Mesh(v, f))
    ms.meshing_remove_duplicate_faces()
    ms.meshing_remove_null_faces()
    ms.meshing_decimation_quadric_edge_collapse(targetfacenum=TRIANGLES, qualitythr=0.4, preserveboundary=True,
                                                boundaryweight=2.0, preservenormal=True, optimalplacement=True,
                                                planarquadric=True, autoclean=True)
    ms.meshing_remove_unreferenced_vertices()
    m = ms.current_mesh()
    return m.vertex_matrix().astype(np.float32), m.face_matrix().astype(np.uint32)


def scene(v, f):
    import open3d as o3d
    s = o3d.t.geometry.RaycastingScene(nthreads=6)
    s.add_triangles(o3d.core.Tensor(v.astype(np.float32)), o3d.core.Tensor(f.astype(np.uint32)))
    return s


def tensor(a):
    import open3d as o3d
    return o3d.core.Tensor(a.astype(np.float32))


def spread(v, f, k, rng):
    """k points spread evenly over the surface."""
    t = v[f]
    area = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1)
    i = rng.choice(len(f), k, p=area / area.sum())
    r = rng.random((k, 2))
    s = np.sqrt(r[:, :1])
    return t[i, 0] * (1 - s) + t[i, 1] * s * (1 - r[:, 1:]) + t[i, 2] * s * r[:, 1:]


def distances(v, f, v2, f2):
    rng = np.random.default_rng(1)
    small, large = scene(v2, f2), scene(v, f)
    there = small.compute_distance(tensor(spread(v, f, SAMPLES, rng))).numpy()
    every = small.compute_distance(tensor(v)).numpy()
    back = large.compute_distance(tensor(spread(v2, f2, SAMPLES, rng))).numpy()
    return {"p95_mm": float(max(np.percentile(there, 95), np.percentile(back, 95))),
            "mean_mm": float(max(there.mean(), back.mean())),
            "max_mm": float(max(there.max(), every.max(), back.max()))}, large


def write_glb(path, v, f, credit, extras):
    """A plain glTF 2.0 binary: positions as 32-bit floats and an index. No normals: a program works them out."""
    if len(v) > 65_535:
        raise SystemExit(f"{path}: {len(v)} vertices; the index has 16 bits")
    # STL: millimetres, Z up. glTF: metres, Y up.
    p = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1).astype("<f4") / np.float32(1000)
    idx = f.astype("<u2").tobytes()
    idx += b"\0" * (-len(idx) % 4)
    pos = p.astype("<f4").tobytes()
    doc = {
        "asset": {"version": "2.0", "generator": "egypt.islam.museum tools/media/models.py", "copyright": credit, "extras": extras},
        "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": extras["accession"]}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 1}, "indices": 0, "material": 0, "mode": 4}]}],
        "materials": [{"name": "neutral (the scan holds no colour)", "doubleSided": True,
                       "pbrMetallicRoughness": {"baseColorFactor": [0.6, 0.57, 0.52, 1], "metallicFactor": 0, "roughnessFactor": 0.9}}],
        "accessors": [
            {"bufferView": 0, "componentType": 5123, "count": int(f.size), "type": "SCALAR"},
            {"bufferView": 1, "componentType": 5126, "count": len(p), "type": "VEC3",
             "min": [float(x) for x in p.min(0)], "max": [float(x) for x in p.max(0)]}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(idx), "target": 34963},
                        {"buffer": 0, "byteOffset": len(idx), "byteLength": len(pos), "target": 34962}],
        "buffers": [{"byteLength": len(idx) + len(pos)}],
    }
    text = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode()
    text += b" " * (-len(text) % 4)
    body = idx + pos
    data = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(body)) + struct.pack("<I4s", len(text), b"JSON") + text \
        + struct.pack("<I4s", len(body), b"BIN\0") + body
    with open(path + ".part", "wb") as out:
        out.write(data)
    os.replace(path + ".part", path)
    return data


def still(path, v, f, large):
    """The still picture, from the full scan: a neutral stone colour, two lights, and the shade of the hollows."""
    from PIL import Image
    n = np.zeros_like(v)
    t = v[f]
    fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    for k in range(3):
        for c in range(3):
            n[:, c] += np.bincount(f[:, k], fn[:, c], len(v))
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-20)
    low, high = v.min(0), v.max(0)
    centre, radius = (low + high) / 2, float(np.linalg.norm(high - low) / 2)
    e = np.radians(ELEVATION)
    ahead = np.array([0, np.cos(e), -np.sin(e)])
    right = np.array([1.0, 0, 0])
    up = np.cross(right, ahead)
    eye = centre - ahead * (radius * MARGIN / np.sin(np.radians(FOV / 2)))
    light = -ahead * 0.55 + up * 0.62 - right * 0.56
    light /= np.linalg.norm(light)
    fill = -ahead * 0.45 + up * 0.15 + right * 0.88
    fill /= np.linalg.norm(fill)
    w, h = SIZE
    half = np.tan(np.radians(FOV / 2))
    rng = np.random.default_rng(2)
    total = np.zeros((h, w, 3))
    passes = [(0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.75, 0.75)]
    for dx, dy in passes:
        xs = ((np.arange(w) + dx) / w * 2 - 1) * half * w / h
        ys = (1 - (np.arange(h) + dy) / h * 2) * half
        d = ahead + xs[None, :, None] * right + ys[:, None, None] * up
        d /= np.linalg.norm(d, axis=2, keepdims=True)
        rays = np.concatenate([np.broadcast_to(eye, d.shape), d], 2).reshape(-1, 6)
        hit = large.cast_rays(tensor(rays))
        dist = hit["t_hit"].numpy()
        on = np.isfinite(dist)
        tri = f[hit["primitive_ids"].numpy()[on]]
        uv = hit["primitive_uvs"].numpy()[on]
        nn = n[tri[:, 0]] * (1 - uv.sum(1, keepdims=True)) + n[tri[:, 1]] * uv[:, :1] + n[tri[:, 2]] * uv[:, 1:]
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-20)
        r = rays[on]
        point = r[:, :3] + r[:, 3:] * dist[on][:, None]
        behind = (nn * r[:, 3:]).sum(1) > 0
        nn[behind] *= -1
        # The shade of the hollows: eight rays from each point, over the half sphere around its normal.
        open_part = np.zeros(len(nn))
        near = radius * 0.6
        for _ in range(8):
            q = rng.normal(size=nn.shape)
            q /= np.linalg.norm(q, axis=1, keepdims=True)
            q += nn
            q /= np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
            back = large.cast_rays(tensor(np.concatenate([point + nn * radius * 0.002, q], 1)))["t_hit"].numpy()
            open_part += np.clip(back / near, 0, 1) / 8
        # A light with some width, so that the edge of a shadow is soft.
        lit = light + rng.normal(size=nn.shape) * 0.10
        lit /= np.linalg.norm(lit, axis=1, keepdims=True)
        shadow = np.isfinite(large.cast_rays(tensor(np.concatenate([point + nn * radius * 0.004, lit], 1)))["t_hit"].numpy())
        key = np.clip((nn * light).sum(1), 0, 1) * np.where(shadow, 0.12, 1)
        side = np.clip((nn * fill).sum(1), 0, 1)
        shade = 0.05 + 0.28 * open_part + 0.62 * key + 0.16 * side
        colour = np.where(behind[:, None], INSIDE, STONE) * shade[:, None]
        layer = np.broadcast_to(np.array(GROUND) ** 2.2, (w * h, 3)).copy()
        layer[on] = np.clip(colour, 0, 1) ** 1.9
        total += layer.reshape(h, w, 3)
    picture = np.clip(total / len(passes), 0, 1) ** (1 / 2.2)
    Image.fromarray((picture * 255 + 0.5).astype(np.uint8)).save(path)


def main(wanted):
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(NOTES, exist_ok=True)
    names = sorted(n for n in os.listdir(DEPOSIT) if n.startswith("petrie-0525-") and n.endswith(".zip"))
    for name in names:
        with zipfile.ZipFile(os.path.join(DEPOSIT, name)) as z:
            obj = json.loads(z.read("object.json"))
            acc = obj["accession"]
            if wanted and acc not in wanted:
                continue
            take = pick(obj)
            data = z.read(take["archive_member"])
        if hashlib.sha256(data).hexdigest() != take["sha256"]:
            raise SystemExit(f"{acc}: {take['archive_member']} does not have the SHA-256 of the deposit")
        v, f = read_stl(data)
        if len(f) != take["triangles"]:
            raise SystemExit(f"{acc}: {len(f)} triangles; the deposit says {take['triangles']}")
        v2, f2 = reduce(v, f)
        gap, large = distances(v, f, v2, f2)
        key = acc.lower()
        credit = f"ScanCivilization, scan of {acc} (Petrie Museum of Egyptian and Sudanese Archaeology, UCL), CC BY 4.0; made smaller by egypt.islam.museum"
        extras = {"accession": acc, "source": "https://doi.org/10.5281/zenodo.24487860", "licence": "https://creativecommons.org/licenses/by/4.0/",
                  "capture": take["capture"], "original_file": take["archive_member"], "original_sha256": take["sha256"], "original_triangles": len(f)}
        glb = write_glb(os.path.join(OUT, f"{key}.glb"), v2, f2, credit, extras)
        still(os.path.join(NOTES, f"{key}.png"), v, f, large)
        note = {"accession": acc, "capture": take["capture"], "member": take["archive_member"], "method": take["method"],
                "original_sha256": take["sha256"], "original_triangles": len(f), "triangles": len(f2), "vertices": len(v2),
                **{k: round(x, 4) for k, x in gap.items()},
                "size_mm": [round(float(x), 1) for x in (v.max(0) - v.min(0))],
                "bytes": len(glb), "sha256": hashlib.sha256(glb).hexdigest(), "catalogue": obj["catalogue"]}
        with open(os.path.join(NOTES, f"{key}.json"), "w", encoding="utf8") as out:
            json.dump(note, out, indent=1)
            out.write("\n")
        print(json.dumps({k: note[k] for k in ("accession", "capture", "original_triangles", "triangles", "vertices", "p95_mm", "max_mm", "bytes")}), flush=True)


if __name__ == "__main__":
    main(set(sys.argv[1:]))
