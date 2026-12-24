#!/usr/bin/env python3
"""Runs the OCR script over the PDFs of books of the library, one PDF after the other, so that the work can be
stopped and started again. It writes the text where the index builder and tools/ingest/library_export.py look for it.

    export EGYPT_RAW=/Volumes/LaCie/egypt-museum-raw EGYPT_WORK=/Volumes/egypt-build/out
    uv run --quiet --with pymupdf python -I tools/library/ocr-queue.py [options] <slug or identifier> ...

    uv run --quiet --with pymupdf python -I tools/library/ocr-queue.py --lang en-US --workers 2 \
        butler-the-arab-conquest-of-egypt-1902 cromer-modern-egypt-1908            # two books, two at a time
    uv run --quiet --with pymupdf python -I tools/library/ocr-queue.py --lang fr-FR,en-US @french.txt
    uv run --quiet --with pymupdf python -I tools/library/ocr-queue.py --lang ar-SA --force-ocr AAlexandrina-418878
    uv run --quiet --with pymupdf python -I tools/library/ocr-queue.py --lang ar-SA --force-ocr \
        --script tools/library/ocr-vision.py --script-args "--rows --lang2 en-US" census-of-egypt-1917-vol2
    uv run --quiet --with pymupdf python -I tools/library/ocr-queue.py --status @english.txt   # read only: what is done
    uv run --quiet --with pymupdf python -I tools/library/ocr-queue.py --sample cu31924028717324  # three middle pages

An argument is the slug of a source record (data/source/library-*.jsonl; its Internet Archive identifiers are
read from the field x.ia), or an identifier that is a folder of
$EGYPT_RAW/books-public-domain/archive-org/. `@file` reads arguments from a file, one on a line.

Options:
    --lang en-US       the languages of Apple Vision, the most likely first (fr-FR,en-US  de-DE,en-US  ar-SA)
    --force-ocr        do not trust the text layer of the PDF: read every page with Apple Vision
    --workers 1|2      how many PDFs are read at one time (default 1; the Mac is shared, so never more than 2)
    --status           run nothing; print one line for each PDF: pages, pages from a text layer, pages by Vision
    --sample           run nothing; print the start of three pages from the middle of each finished PDF, and the
                       share of their words that an English word list knows (a broken text layer scores low)
    --stage DIR        run no OCR; copy the finished volumes of the listed books to DIR, in the same layout, for the
                       index builder. The builder must not read the books folder while a runner works (a volume
                       that is half written stops it), so build the index from such a copy.
    --with-bw          also read `<name>_bw.pdf` when `<name>.pdf` is there (see below)
    --books DIR        the books folder (default $EGYPT_WORK/library/ocr/books)
    --log FILE         the log (default $EGYPT_WORK/library/ocr/ocr-queue.log)
    --script FILE      the OCR script (default: the copy of ocr_book.py that takes --lang). tools/library/ocr-vision.py
                       is the script for a scan with small pages, for a table, and for a page in two scripts.
    --script-args "…"  more options for the OCR script, as one argument (for example "--rows --lang2 en-US")

What it does for each PDF of a folder:
  - A file `…_text.pdf` is left out: the Internet Archive made it from the scan beside it.
  - A file `<name>_bw.pdf` is left out when `<name>.pdf` is in the same folder: it is the black-and-white copy
    of the same scan, and a second copy in the index would give every hit twice.
  - The output folder is <books>/egyptology/<identifier>/<name of the PDF without .pdf>/. The index builder reads
    the category and the book from this path (docs/engineering/10-library-and-citations.md, section 8).
  - A PDF whose output is complete is skipped: `meta.json` is there, no `pages.partial.json` is there, and the
    page count of `pages.json` equals the page count of the PDF. With --force-ocr the output is complete only
    when every page was read by Vision.
  - The OCR script keeps its state every 25 pages, so a stopped PDF goes on where it stopped. When the options
    of the stopped run were different (`queue.json` in the output folder), it starts from the first page.
  - A lock file with the process id keeps two runners from reading the same PDF at the same time.
  - One JSON line for each PDF goes to the log: time, identifier, PDF, state (done, complete, failed, busy,
    left-out), pages, pages from the layer, pages by Vision, characters, seconds, the options.

Stop it with Ctrl-C or `kill <pid of the runner>`: it stops its own OCR processes and nothing else.
The page number that the OCR script writes is the page of the PDF counted from 1 (the scan leaf).
"""
from __future__ import annotations

import argparse
import json
import os
import shlex
import shutil
import signal
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = Path(os.environ.get('EGYPT_RAW', '/Volumes/LaCie/egypt-museum-raw'))
WORK = Path(os.environ.get('EGYPT_WORK', '/Volumes/egypt-build/out'))
ARCHIVE = RAW / 'books-public-domain' / 'archive-org'
SCRIPT = '/Users/ahmedabdelaal/islam-museum-egyptology/scripts/harvest/library/ocr_book.py'
WORDS = '/usr/share/dict/words'

stop = threading.Event()
children: set[subprocess.Popen] = set()
lock = threading.Lock()


def identifiers(args: list[str]) -> list[tuple[str, str]]:
    """(argument, identifier) for each argument. A slug gives the identifiers of its record, in order."""
    by_slug: dict[str, list[str]] = {}
    for path in sorted((ROOT / 'data' / 'source').glob('library-*.jsonl')):
        for line in path.read_text(encoding='utf8').splitlines():
            if line.strip():
                rec = json.loads(line)
                by_slug[rec['id'].removeprefix('source/')] = (rec.get('x') or {}).get('ia') or []
    out: list[tuple[str, str]] = []
    todo = list(args)
    while todo:
        arg = todo.pop(0)
        if arg.startswith('@'):
            lines = [x.strip() for x in Path(arg[1:]).read_text(encoding='utf8').splitlines()]
            todo = [x for x in lines if x and not x.startswith('#')] + todo
        elif arg in by_slug:
            if not by_slug[arg]:
                print(f'{arg}: the record names no Internet Archive identifier', file=sys.stderr)
            out += [(arg, ia) for ia in by_slug[arg]]
        elif (ARCHIVE / arg).is_dir():
            out.append((arg, arg))
        else:
            print(f'{arg}: not the slug of a source record and not a folder of {ARCHIVE}', file=sys.stderr)
    seen: set[str] = set()
    return [(a, ia) for a, ia in out if not (ia in seen or seen.add(ia))]


def pdfs_of(ident: str, with_bw: bool) -> tuple[list[Path], list[Path]]:
    """The PDFs to read and the PDFs that are left out."""
    folder = ARCHIVE / ident
    if not folder.is_dir():
        return [], []
    files = sorted(p for p in folder.iterdir() if p.suffix.lower() == '.pdf' and not p.name.startswith('.'))
    names = {p.name for p in files}
    take, leave = [], []
    for p in files:
        stem = p.name[:-4]
        if stem.endswith('_text') or (stem.endswith('_bw') and not with_bw and f'{stem[:-3]}.pdf' in names):
            leave.append(p)
        else:
            take.append(p)
    return take, leave


def pdf_pages(pdf: Path) -> int | None:
    import pymupdf
    try:
        with pymupdf.open(pdf) as doc:
            return doc.page_count
    except Exception as e:  # a broken or locked file
        print(f'{pdf}: {e}', file=sys.stderr)
        return None


def state_of(out: Path, n_pdf: int | None, force: bool) -> dict:
    """What the output folder holds: {'complete': bool, 'pages', 'layer', 'ocr', 'chars', 'partial'}."""
    s: dict = {'complete': False}
    partial = out / 'pages.partial.json'
    if partial.exists():
        try:
            s['partial'] = len(json.loads(partial.read_text(encoding='utf8')))
        except ValueError:
            s['partial'] = 0
    pj = out / 'pages.json'
    if not pj.exists():
        return s
    try:
        pages = json.loads(pj.read_text(encoding='utf8'))
    except ValueError:
        return s
    s['pages'] = len(pages)
    s['layer'] = sum(1 for p in pages if p.get('source') == 'layer')
    s['ocr'] = sum(1 for p in pages if p.get('source') == 'ocr')
    s['chars'] = sum(len(p.get('text') or '') for p in pages)
    s['empty'] = sum(1 for p in pages if not (p.get('text') or '').strip())
    s['complete'] = ((out / 'meta.json').exists() and 'partial' not in s and n_pdf is not None and len(pages) == n_pdf
                     and (not force or s['ocr'] == len(pages)))
    return s


def alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def log_line(log: Path, entry: dict) -> None:
    entry = {'t': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), **entry}
    with lock:
        with log.open('a', encoding='utf8') as f:
            f.write(json.dumps(entry, ensure_ascii=False) + '\n')
        print(json.dumps(entry, ensure_ascii=False), flush=True)


def run_one(job: dict, args: argparse.Namespace) -> None:
    pdf, out, ident = job['pdf'], job['out'], job['ident']
    base = {'id': ident, 'pdf': pdf.name, 'out': str(out), 'lang': args.lang, 'force_ocr': args.force_ocr}
    if args.script != SCRIPT or args.script_args:
        base |= {'script': Path(args.script).name, 'script_args': args.script_args}
    if stop.is_set():
        return
    n_pdf = pdf_pages(pdf)
    s = state_of(out, n_pdf, args.force_ocr)
    if s['complete']:
        log_line(args.log, {**base, 'state': 'complete', 'pages': s['pages'], 'layer': s['layer'], 'ocr': s['ocr'], 'chars': s['chars'], 'seconds': 0})
        return
    if n_pdf is None:
        log_line(args.log, {**base, 'state': 'failed', 'why': 'the PDF cannot be opened'})
        return
    out.mkdir(parents=True, exist_ok=True)
    lockfile = out / 'queue.lock'
    with lock:  # one runner process may hold two threads; the lock file is for another runner process
        if lockfile.exists():
            try:
                pid = int(lockfile.read_text().strip() or 0)
            except ValueError:
                pid = 0
            if pid and pid != os.getpid() and alive(pid):
                busy = pid
            else:
                busy = 0
        else:
            busy = 0
        if not busy:
            lockfile.write_text(str(os.getpid()))
    if busy:
        log_line(args.log, {**base, 'state': 'busy', 'why': f'the runner with the process id {busy} reads this PDF'})
        return
    try:
        # A stopped run with other options must not be continued: its pages came from another reading.
        options = {'lang': args.lang, 'force_ocr': args.force_ocr}
        if args.script != SCRIPT or args.script_args:
            options |= {'script': Path(args.script).name, 'script_args': args.script_args}
        qj = out / 'queue.json'
        partial = out / 'pages.partial.json'
        if partial.exists():
            try:
                same = json.loads(qj.read_text(encoding='utf8')) == options
            except (OSError, ValueError):
                same = False
            if not same:
                partial.unlink()
        qj.write_text(json.dumps(options))
        cmd = ['uv', 'run', '--quiet', '--with', 'pymupdf', '--with', 'ocrmac', 'python', '-I', args.script, str(pdf),
               '--out', str(out), '--no-png', '--lang', args.lang] + (['--force-ocr'] if args.force_ocr else [])
        cmd += shlex.split(args.script_args)
        t0 = time.time()
        with (out / 'ocr.log').open('a', encoding='utf8') as errlog:
            errlog.write(f'--- {time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())} {" ".join(cmd)}\n')
            errlog.flush()
            proc = subprocess.Popen(cmd, stdout=errlog, stderr=subprocess.STDOUT, start_new_session=True, cwd=str(out))
            with lock:
                children.add(proc)
            code = proc.wait()
            with lock:
                children.discard(proc)
        seconds = round(time.time() - t0, 1)
        s = state_of(out, n_pdf, args.force_ocr)
        if code == 0 and s['complete']:
            log_line(args.log, {**base, 'state': 'done', 'pages': s['pages'], 'layer': s['layer'], 'ocr': s['ocr'],
                                'chars': s['chars'], 'empty': s['empty'], 'seconds': seconds})
        else:
            why = 'stopped' if stop.is_set() else f'the OCR script ended with the code {code}; see {out / "ocr.log"}'
            log_line(args.log, {**base, 'state': 'failed', 'why': why, 'pages_of_pdf': n_pdf,
                                'pages_done': s.get('pages', s.get('partial', 0)), 'seconds': seconds})
    finally:
        lockfile.unlink(missing_ok=True)


def status(jobs: list[dict], left: list[tuple[str, Path]], force: bool) -> None:
    tot = {'pdfs': 0, 'done': 0, 'pages': 0, 'layer': 0, 'ocr': 0}
    for job in jobs:
        n_pdf = pdf_pages(job['pdf'])
        s = state_of(job['out'], n_pdf, force)
        state = 'complete' if s['complete'] else f'partial {s["partial"]}' if 'partial' in s else 'old output' if 'pages' in s else 'no output'
        print(f'{job["arg"]}\t{job["ident"]}\t{job["pdf"].name}\tpdf pages {n_pdf}\t{state}\tlayer {s.get("layer", 0)}\tvision {s.get("ocr", 0)}'
              f'\tempty {s.get("empty", 0)}\tchars {s.get("chars", 0)}')
        tot['pdfs'] += 1
        if s['complete']:
            tot['done'] += 1
            tot['pages'] += s['pages']
            tot['layer'] += s['layer']
            tot['ocr'] += s['ocr']
    for ident, p in left:
        print(f'-\t{ident}\t{p.name}\tpdf pages {pdf_pages(p)}\tleft out')
    print(f'total: {tot["pdfs"]} PDFs, {tot["done"]} complete with {tot["pages"]} pages '
          f'({tot["layer"]} from a text layer, {tot["ocr"]} by Vision); {len(left)} PDFs left out')


def stage(jobs: list[dict], books_dir: Path, target: Path, force: bool) -> int:
    """Copies the finished volumes to `target` with their times, so that the index builder sees the same stamp
    there as in the books folder. Returns the number of volumes that the target holds for these jobs."""
    n = 0
    for job in jobs:
        out = job['out']
        if (out / 'queue.lock').exists() or not state_of(out, pdf_pages(job['pdf']), force)['complete']:
            print(f'not finished, not copied: {job["ident"]} / {job["pdf"].name}')
            continue
        dest = target / out.relative_to(books_dir)
        dest.mkdir(parents=True, exist_ok=True)
        for name in ('pages.json', 'book.txt', 'meta.json'):
            src = out / name
            if src.exists():
                old = dest / name
                if not (old.exists() and old.stat().st_size == src.stat().st_size and int(old.stat().st_mtime) == int(src.stat().st_mtime)):
                    shutil.copy2(src, old)
        n += 1
    print(f'{n} of {len(jobs)} volumes are in {target}')
    return n


def sample(jobs: list[dict]) -> None:
    import re
    words = set()
    if os.path.exists(WORDS):
        words = {w.strip().lower() for w in Path(WORDS).read_text(encoding='utf8', errors='replace').splitlines()}
    token = re.compile(r"[A-Za-z]{3,}")

    def known(text: str) -> tuple[int, int]:
        toks = [t.lower() for t in token.findall(text)]
        hit = sum(1 for t in toks if t in words or (t.endswith('s') and t[:-1] in words) or (t.endswith('ed') and (t[:-2] in words or t[:-1] in words))
                  or (t.endswith('ing') and (t[:-3] in words or t[:-3] + 'e' in words)))
        return hit, len(toks)

    for job in jobs:
        pj = job['out'] / 'pages.json'
        if not pj.exists():
            print(f'== {job["ident"]} / {job["pdf"].name}: no pages.json')
            continue
        pages = json.loads(pj.read_text(encoding='utf8'))
        hit = tot = 0
        for p in pages:
            h, t = known(p.get('text') or '')
            hit += h
            tot += t
        n = len(pages)
        print(f'== {job["ident"]} / {job["pdf"].name}: {n} pages; {sum(1 for p in pages if p.get("source") == "layer")} layer, '
              f'{sum(1 for p in pages if p.get("source") == "ocr")} vision; words of three letters or more that the word list knows: '
              f'{hit} of {tot} ({100 * hit / max(tot, 1):.0f}%)')
        for i in (n // 2 - 1, n // 2, n // 2 + 1):
            if 0 <= i < n:
                p = pages[i]
                h, t = known(p.get('text') or '')
                text = ' '.join((p.get('text') or '').split())
                print(f'-- p.{p["page"]} ({p.get("source")}; {len(p.get("text") or "")} characters; known words {h} of {t})')
                print(text[:700])
        print()


def main() -> int:
    ap = argparse.ArgumentParser(description='Run the OCR script over the PDFs of library books.')
    ap.add_argument('books', nargs='+', help='source slugs, Internet Archive identifiers, or @file')
    ap.add_argument('--lang', default='en-US')
    ap.add_argument('--force-ocr', action='store_true')
    ap.add_argument('--workers', type=int, choices=(1, 2), default=1)
    ap.add_argument('--status', action='store_true')
    ap.add_argument('--sample', action='store_true')
    ap.add_argument('--with-bw', action='store_true')
    ap.add_argument('--stage', type=Path)
    ap.add_argument('--books-dir', '--books', dest='books_dir', type=Path, default=WORK / 'library' / 'ocr' / 'books')
    ap.add_argument('--log', type=Path, default=WORK / 'library' / 'ocr' / 'ocr-queue.log')
    ap.add_argument('--script', default=os.environ.get('OCR_BOOK', SCRIPT))
    ap.add_argument('--script-args', default='')
    args = ap.parse_args()
    if not Path(args.script).is_file():
        print(f'{args.script}: the OCR script is not there', file=sys.stderr)
        return 2
    args.script = str(Path(args.script).resolve())  # the OCR script runs in the output folder

    jobs: list[dict] = []
    left: list[tuple[str, Path]] = []
    for arg, ident in identifiers(args.books):
        take, leave = pdfs_of(ident, args.with_bw)
        if not take:
            print(f'{arg}: no PDF in {ARCHIVE / ident}', file=sys.stderr)
        jobs += [{'arg': arg, 'ident': ident, 'pdf': p, 'out': args.books_dir / 'egyptology' / ident / p.name[:-4]} for p in take]
        left += [(ident, p) for p in leave]
    if args.status:
        status(jobs, left, args.force_ocr)
        return 0
    if args.sample:
        sample(jobs)
        return 0
    if args.stage:
        stage(jobs, args.books_dir, args.stage, args.force_ocr)
        return 0

    args.log.parent.mkdir(parents=True, exist_ok=True)
    for ident, p in left:
        log_line(args.log, {'id': ident, 'pdf': p.name, 'state': 'left-out',
                            'why': 'a _text.pdf, or the _bw.pdf of a scan that is read'})

    def on_signal(signum, frame):  # stop our own OCR processes and nothing else
        stop.set()
        with lock:
            for proc in children:
                try:
                    os.killpg(proc.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass

    signal.signal(signal.SIGINT, on_signal)
    signal.signal(signal.SIGTERM, on_signal)
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        for f in [pool.submit(run_one, job, args) for job in jobs]:
            f.result()
    print(f'{len(jobs)} PDFs in {time.time() - t0:.0f} s; the log is {args.log}', flush=True)
    return 1 if stop.is_set() else 0


if __name__ == '__main__':
    sys.exit(main())
