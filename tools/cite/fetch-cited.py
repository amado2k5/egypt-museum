#!/usr/bin/env python3
"""Fetches the web pages that the texts cite, once and politely, so that a person or a tool can lay a text beside them.

    python3 -I tools/cite/fetch-cited.py --out <folder outside git> [--since origin/main] [--skip host,host] [--plan]

The library index holds books only, so tools/cite/hard-facts.py was blind for every web page. This tool saves the
words of each cited page as plain text in --out (never in git: the pages are other people's work), and
hard-facts.py --web <folder> reads them there.

It keeps the museum's rules for other people's sites (D336, D350):
- a site of schema/closed-sites.json is not asked at all;
- robots.txt comes first. A site is left alone when it shuts out everybody or Claude by name, when it forbids use by AI
  in words, when it answers 401 or 403, or when it does not answer;
- a path that robots.txt closes is not asked for;
- one request at a time to a site, at least three seconds apart, or as long as its Crawl-delay says;
- a page that says no (401, 403, 429) or says nothing ends the visit to that site. No page is asked for twice.

Python standard library only; a PDF needs pdftotext (poppler) and is left out without it.
"""
from __future__ import annotations

import argparse
import collections
import concurrent.futures as cf
import html
import json
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AGENT = 'islam.museum research (https://islam.museum)'
FORBIDS = re.compile(r'text and data mining|without (?:prior |express )?(?:written )?permission|ai[- ]?input\s*=\s*no|artificial intelligence|'
                     r'large language model|not permitted|prohibited', re.I)


def groups(text: str) -> list[tuple[list[str], list[tuple[str, str]]]]:
    """The groups of a robots.txt: their agents, and their rules in order."""
    out: list[tuple[list[str], list[tuple[str, str]]]] = []
    agents: list[str] = []
    rules: list[tuple[str, str]] = []
    for line in text.splitlines():
        line = line.split('#')[0].strip()
        if ':' not in line:
            continue
        key, value = (a.strip() for a in line.split(':', 1))
        key = key.lower()
        if key == 'user-agent':
            if rules:
                out.append((agents, rules))
                agents, rules = [], []
            agents.append(value.lower())
        elif key in ('allow', 'disallow', 'crawl-delay'):
            rules.append((key, value))
    if agents:
        out.append((agents, rules))
    return out


def shut(text: str) -> str:
    """Why the whole site is closed to us, or nothing."""
    for agents, rules in groups(text):
        for a in agents:
            if ('disallow', '/') in rules and ('allow', '/') not in rules and (a == '*' or 'claude' in a or 'anthropic' in a):
                return f'robots.txt shuts out {a}'
    for line in text.splitlines():
        if line.lstrip().startswith('#') and FORBIDS.search(line) or re.match(r'content-signal:.*ai-input\s*=\s*no', line.strip(), re.I):
            return 'robots.txt says in words: ' + line.strip()[:120]
    return ''


def allowed(text: str, path: str) -> bool:
    """Whether robots.txt opens this path, by the rules for everybody and by the rules for Claude, each by itself.

    The longest rule that fits decides, and Allow wins a tie."""
    for agents, rules in groups(text):
        if not any(a == '*' or 'claude' in a or 'anthropic' in a for a in agents):
            continue
        best, verdict = -1, True
        for key, value in rules:
            if key == 'crawl-delay' or not value:
                continue
            pattern = re.escape(value).replace(r'\*', '.*')
            pattern = pattern[:-2] + '$' if pattern.endswith(r'\$') else pattern
            if re.match(pattern, path) and (len(value) > best or (len(value) == best and key == 'allow')):
                best, verdict = len(value), key == 'allow'
        if not verdict:
            return False
    return True


def delay(text: str) -> float:
    for agents, rules in groups(text):
        if '*' in agents:
            for key, value in rules:
                if key == 'crawl-delay' and re.fullmatch(r'\d+(?:\.\d+)?', value):
                    return max(3.0, float(value))
    return 3.0


def words(page: str) -> str:
    """The words of an HTML page, without its scripts, menus and footers."""
    page = re.sub(r'(?is)<(script|style|nav|footer|header|aside|form|noscript|svg)\b.*?</\1>', ' ', page)
    page = re.sub(r'(?i)<(?:p|br|li|h\d|div|tr)\b[^>]*>', '\n', page)
    page = html.unescape(re.sub(r'<[^>]+>', ' ', page))
    return re.sub(r'\n\s*\n+', '\n', re.sub(r'[ \t\r\xa0]+', ' ', page)).strip()


def pdf_words(body: bytes) -> str:
    """The text layer of a PDF, read by pdftotext (poppler); nothing when the file is broken or has none."""
    return subprocess.run(['pdftotext', '-q', '-', '-'], input=body, capture_output=True).stdout.decode('utf-8', 'replace')


def reader(kind: str):
    """What turns the bytes of this content type into words, or nothing."""
    if 'html' in kind:
        return lambda body: words(body.decode('utf-8', 'replace'))
    if kind.startswith('text/plain'):
        return lambda body: body.decode('utf-8', 'replace')
    if kind.startswith('application/pdf') and shutil.which('pdftotext'):
        return pdf_words
    return None


def ask(url: str) -> tuple[int, str, bytes]:
    try:
        url = urllib.parse.quote(url, safe=":/?#[]@!$&'()*+,;=%~")  # an address with Arabic letters
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': AGENT}), timeout=25) as r:
            return r.status, r.headers.get('content-type', ''), r.read(40_000_000)
    except urllib.error.HTTPError as e:
        return e.code, '', b''
    except Exception as e:  # a name that does not resolve, a certificate, a timeout
        return 0, str(e)[:80], b''


def cited(since: str | None) -> dict[str, dict]:
    """The cited web pages: address, and the texts that cite them."""
    if since:
        run = subprocess.run(['git', '-C', str(ROOT), 'diff', '--name-only', '--diff-filter=AM', since, '--', 'content/en'], capture_output=True, text=True, check=True)
        files = [ROOT / f for f in run.stdout.split() if f.endswith('.md') and (ROOT / f).is_file()]
    else:
        files = sorted((ROOT / 'content' / 'en').rglob('*.md'))
    rows = {x['id'][7:]: x for x in json.loads((ROOT / 'schema' / 'sources.json').read_text(encoding='utf-8'))['sources']}
    out: dict[str, dict] = {}
    for file in files:
        for slug in set(re.findall(r'\{cite:([a-z0-9-]+)', file.read_text(encoding='utf-8'))):
            row = rows.get(slug, {})
            if row.get('kind') in ('web-page', 'article') and row.get('url'):
                out.setdefault(slug, {'url': row['url'], 'texts': []})['texts'].append(str(file.relative_to(ROOT / 'content' / 'en'))[:-3])
    return out


def visit(host: str, pages: list[tuple[str, str]], out: Path) -> tuple[str, str, int]:
    status, _, body = ask(f'https://{host}/robots.txt')
    robots = body.decode('utf-8', 'replace') if status == 200 else ''
    if '<html' in robots[:600].lower():
        robots = ''
    if status in (0, 401, 403, 429) or status >= 500:
        return host, f'left alone: robots.txt answered {status or "nothing"}', 0
    if why := shut(robots):
        return host, 'left alone: ' + why, 0
    saved, notes, wait = 0, [], delay(robots)
    for slug, url in pages:
        parts = urllib.parse.urlsplit(url)
        if not allowed(robots, parts.path + ('?' + parts.query if parts.query else '')):
            notes.append(f'closed path {parts.path}')
            continue
        time.sleep(wait)
        status, kind, body = ask(url)
        if status in (0, 401, 403, 429):
            notes.append(f'answered {status or "nothing"}, visit ended')
            break
        text_of = reader(kind) if status == 200 else None
        if not text_of:
            notes.append(f'{slug}: {status} {kind[:40]}')
            continue
        if not (page := text_of(body)).strip():
            notes.append(f'{slug}: no words in it')
            continue
        (out / f'{slug}.txt').write_text(page, encoding='utf-8')
        saved += 1
    return host, '; '.join(notes), saved


def main() -> int:
    ap = argparse.ArgumentParser(description='Fetch the cited web pages once, politely, to a folder outside git.')
    ap.add_argument('--out', type=Path, required=True)
    ap.add_argument('--since', help='only texts that are new or changed since this commit')
    ap.add_argument('--skip', default='', help='sites that are known to refuse, with commas')
    ap.add_argument('--plan', action='store_true', help='ask nobody; print what would be asked')
    args = ap.parse_args()
    if ROOT in args.out.resolve().parents:
        ap.error('--out must lie outside the repository: the pages are the work of others')
    args.out.mkdir(parents=True, exist_ok=True)
    closed = [row[0] for row in json.loads((ROOT / 'schema' / 'closed-sites.json').read_text(encoding='utf-8'))['sites']] + [h for h in args.skip.split(',') if h]
    by_host: dict[str, list[tuple[str, str]]] = collections.defaultdict(list)
    left = 0
    for slug, page in sorted(cited(args.since).items()):
        host = urllib.parse.urlsplit(page['url']).netloc
        if any(host == c or host.endswith('.' + c) for c in closed) or (args.out / f'{slug}.txt').exists():
            left += 1
            continue
        by_host[host].append((slug, page['url']))
    print(f'{sum(map(len, by_host.values()))} pages of {len(by_host)} sites to ask; {left} closed, refused before, or already here')
    if args.plan:
        return 0
    total = 0
    with cf.ThreadPoolExecutor(12) as pool:
        for host, note, saved in pool.map(lambda h: visit(h, by_host[h], args.out), by_host):
            total += saved
            if note:
                print(f'{host}: {note}')
    print(f'{total} pages saved in {args.out}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
