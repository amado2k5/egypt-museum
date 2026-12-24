"""A small local web server for the map test page. It answers byte-range requests, which PMTiles needs
(`python3 -m http.server` does not).

    python3 tools/maps/serve.py --tiles /Volumes/egypt-build/out/tiles --port 8787

It serves the repository (so that tools/maps/preview.html, node_modules/leaflet and node_modules/pmtiles are
reachable) and the tile folder under /tiles/. It listens on 127.0.0.1 only. It is a development tool: the site
itself is served by the Worker.

Open http://127.0.0.1:8787/tools/maps/preview.html
"""
from __future__ import annotations

import argparse
import mimetypes
import os
import re
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

REPOSITORY = Path(__file__).resolve().parents[2]
RANGE = re.compile(r"bytes=(\d*)-(\d*)$")
TYPES = {".pmtiles": "application/octet-stream", ".js": "text/javascript", ".mjs": "text/javascript",
         ".json": "application/json", ".webp": "image/webp", ".html": "text/html; charset=utf-8",
         ".css": "text/css"}


def parse_range(header: str | None, size: int) -> tuple[int, int] | None:
    """The first and last byte that a Range header asks for, or None when the header is absent or not usable.
    Raises ValueError when the range lies outside the file."""
    if not header:
        return None
    match = RANGE.match(header.strip())
    if not match or (match.group(1) == "" and match.group(2) == ""):
        return None
    if match.group(1) == "":  # the last N bytes
        length = int(match.group(2))
        if length == 0:
            raise ValueError("empty suffix range")
        return max(0, size - length), size - 1
    first = int(match.group(1))
    last = int(match.group(2)) if match.group(2) else size - 1
    if first >= size or last < first:
        raise ValueError("range outside the file")
    return first, min(last, size - 1)


def resolve(roots: dict[str, Path], url_path: str) -> Path | None:
    """The file that a request path names, or None when it is outside the served folders."""
    path = unquote(urlsplit(url_path).path)
    for prefix, root in roots.items():
        if path.startswith(prefix):
            target = (root / path[len(prefix):]).resolve()
            if target == root.resolve() or root.resolve() in target.parents:
                return target
            return None
    return None


class Handler(BaseHTTPRequestHandler):
    roots: dict[str, Path] = {}
    protocol_version = "HTTP/1.1"

    def do_GET(self) -> None:  # noqa: N802 (the name is fixed by http.server)
        self.answer(body=True)

    def do_HEAD(self) -> None:  # noqa: N802
        self.answer(body=False)

    def answer(self, body: bool) -> None:
        target = resolve(self.roots, self.path)
        if target is not None and target.is_dir():
            target = target / "index.html"
        if target is None or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        size = target.stat().st_size
        try:
            wanted = parse_range(self.headers.get("Range"), size)
        except ValueError:
            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        first, last = wanted if wanted else (0, size - 1)
        length = last - first + 1 if size else 0
        self.send_response(HTTPStatus.PARTIAL_CONTENT if wanted else HTTPStatus.OK)
        kind = TYPES.get(target.suffix) or mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(length))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-store")
        if wanted:
            self.send_header("Content-Range", f"bytes {first}-{last}/{size}")
        self.end_headers()
        if not body or length == 0:
            return
        with open(target, "rb") as handle:
            handle.seek(first)
            left = length
            while left > 0:
                block = handle.read(min(left, 1 << 16))
                if not block:
                    break
                try:
                    self.wfile.write(block)
                except (BrokenPipeError, ConnectionResetError):
                    return
                left -= len(block)

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        if os.environ.get("MAP_SERVER_LOG"):
            super().log_message(format, *args)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--tiles", type=Path, required=True, help="the folder that holds the .pmtiles files")
    parser.add_argument("--root", type=Path, default=REPOSITORY, help="the repository folder")
    parser.add_argument("--port", type=int, default=8787)
    args = parser.parse_args()
    # node_modules can be a link to another folder (it is in a git worktree), so it is a root of its own.
    Handler.roots = {"/tiles/": args.tiles, "/node_modules/": (args.root / "node_modules").resolve(),
                     "/": args.root}
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"http://127.0.0.1:{args.port}/tools/maps/preview.html", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
