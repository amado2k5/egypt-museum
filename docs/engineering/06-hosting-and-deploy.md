# 06 · Hosting and deploy

Written 24 December 2026, before the first deploy. No deploy has run yet. One plan-only run of "Deploy UAT" on
`main` passed on that day ([run 51569517417](https://github.com/amado2k5/egypt-museum/actions/runs/51569517417)):
it built the 45,897 pages of commit 8159b9e on GitHub, read the real bucket, found no manifest there (a first
deploy) and printed a plan of 52,195 Class A operations. It wrote nothing. Everything else here was built and tested
against stand-ins: a bucket held in memory, an S3 held in memory, the local server, and the real Workers runtime
(`workerd`) started on this machine. Section 11 lists what only a real deploy can prove. Section 4 is measured on
the live islam.museum zone.

The plan this document carries out is in `04-architecture.md`, section 7. The lessons it answers are in
`01-lessons-from-islam-museum.md` (A7, A9, A15).

## 1. The short version

The founder starts one workflow. The workflow builds the site into `dist/`, sends the files that changed to R2,
deploys the Worker, and tests the live site.

```
Deploy production (workflow, started by hand from main)
  check, test, build            dist/ and dist/_meta/manifest.json
  media check                   every media file of the index is in the bucket, or stop
  publish                       plan, guards, then: assets, data, pages, feeds, redirect table,
                                deletes, manifest (last), deploy record
  Worker secret, Worker deploy  the first deploy creates the Custom Domain
  smoke test                    the live site answers as the rules say, with this build
  IndexNow                      the changed page addresses (production only)
```

A visitor's request goes to one Worker. The Worker turns the path into one key under `egypt/` in the bucket and
answers with that object and the headers of its kind. There is no Pages project and there are no release folders.

Nothing in this repository deploys by itself. Every workflow here starts by hand only, and its first step lets
only the repository owner or an admin go on.

## 2. The bucket

The museum has no bucket of its own. It has one folder, `egypt/`, in each of islam.museum's two buckets:
`islam-museum-search` (production) and `islam-museum-uat` (UAT).

```
egypt/site/…                         the built site. The keys mirror dist/ one to one
egypt/media/…                        image derivatives, sound, 3D models. Served at /media/…
egypt/tiles/…                        map tile archives. Served at /tiles/…
egypt/_meta/manifest.json            what is live: path -> SHA-256 and size. Written last in a deploy
egypt/_meta/manifest.progress.json   what an unfinished deploy has written so far. Removed when a deploy completes
egypt/_meta/redirects.json           the table of former addresses. The Worker reads it
egypt/_meta/media-manifest.json      the media that the bucket holds: key -> SHA-256 and size
egypt/_meta/deploys/<id>.json        the record of each deploy
```

No tool and no Worker of this museum reads or writes a key outside `egypt/`. Section 7 says how that is enforced.

`dist/_meta/` is the build's own notes. Only `dist/_meta/redirects.json` is published (to
`egypt/_meta/redirects.json`). `dist/_meta/manifest.json` and `dist/_meta/build.json` stay on the runner.

**File names.** A path under `dist/`, and a media key, holds only letters, digits, dot, dash, underscore, tilde and
slash. It has no empty part, no `.` or `..` part and no hidden part (the one allowed dot folder is `.well-known/`
at the top). These are the characters that need no percent-encoding in an address. A build with any other file
name is refused by `tools/deploy/manifest.mjs` and by the publisher, so a bad name stops a build and not a
visitor. The build must not write files under `media/`, `tiles/`, `_meta/` (other than the three files above) or
`api/graph/`: those addresses never come from `egypt/site/`.

## 3. The site Worker (`workers/site/`)

Plain JavaScript, no dependency, three files:

- `src/route.js`: the rules as pure functions. Which key answers a path, the content type, the cache policy, the
  security headers, the redirect table, range requests. It reads no bucket, no clock and no network.
- `src/handler.js`: the fetch handler. It reads the bucket and the edge cache.
- `src/index.js`: the entry. It exports the handler and nothing else (decision H3).

### 3a. From a path to an answer

Only `GET` and `HEAD` are answered. Any other method gets `405` before the bucket is touched.

| Path | Answer |
|---|---|
| `/` , `/place/aswan/` | `egypt/site/index.html`, `egypt/site/place/aswan/index.html` |
| `/place/aswan` (no dot, no final slash) | one cheap check (`head`) for `…/place/aswan/index.html`. If it is there: `301` to `/place/aswan/`. If not: the redirect table, then `404` |
| `/place/aswan/index.html` | `301` to `/place/aswan/`: a page has one address |
| a former address in the redirect table | `301` to the address of today. `/old` and `/old/` are the same former address |
| `/assets/site.css`, `/data/x.json`, `/robots.txt`, `/sitemap.xml`, `/sitemaps/1.xml`, `/llms.txt` | the object of the same path under `egypt/site/` |
| `/media/<k>` | `egypt/media/<k>`, with `Range` support (`206`, `416`, `If-Range`) |
| `/tiles/<k>` | `egypt/tiles/<k>`, with `Range` support |
| `/api/graph/…` | passed to the graph Worker through the service binding `GRAPH`, with the path unchanged. With no binding: `503` and a small JSON body |
| `/_meta/…` | `404`. Never served |
| `/404.html` | `404` (the page for a missing address is not itself an address) |
| `/<key>.txt` where `<key>` is the IndexNow key | the key, as text. With no key set: `404` |
| a path with any other character, `..`, `//`, a hidden file, or longer than 900 characters | `404`. Such a path never becomes a key |
| anything else that is not there | the built `egypt/site/404.html` with status `404` |

The query string never chooses the object. A redirect keeps it.

The redirect table is read from `egypt/_meta/redirects.json` and kept in memory for 60 seconds. A table that cannot
be parsed never replaces a good one. An entry is used only when both sides are safe paths of this host, so a
damaged table cannot send a visitor to another site.

### 3b. Headers

Every answer, errors included, carries:

| Header | Value |
|---|---|
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | every feature off (26 names, each `=()`) |
| `X-Robots-Tag` | `all` when the variable `ROBOTS` is exactly `allow`; `noindex, nofollow` in every other case |
| `Content-Security-Policy` | the page policy for HTML, the file policy for everything else |

The page policy: `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:
blob:; font-src 'self'; connect-src 'self'; media-src 'self'; manifest-src 'self'; worker-src 'self' blob:;
base-uri 'none'; form-action 'self'; frame-ancestors 'none'`. No inline script and no inline style run. The three
additions to "this host only" are in decision H6.

The file policy: `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self';
frame-ancestors 'none'`. It matters for an SVG file opened as a document: no script runs in it.

The content type comes from the file name, never from what an upload said. An unknown ending is
`application/octet-stream`.

When `ROBOTS` is not `allow`, `/robots.txt` is the Worker's own `User-agent: *` / `Disallow: /`, whatever the
bucket holds, and answers passed on from the graph service get `X-Robots-Tag: noindex, nofollow` too.

The Worker sets no cookie and no `Access-Control-Allow-Origin` header.

### 3c. Caching

| Kind | To the browser | At the edge (Cache API) |
|---|---|---|
| pages; `assets/site.css` and `assets/*.js` (stable names, decision D17); data | `Cache-Control: no-cache`, `ETag`, `304` on `If-None-Match` | a copy for 5 minutes |
| `assets/fonts/*`, `/media/*`, `/tiles/*` | `public, max-age=31536000, immutable`, `ETag` | a copy for a year, for a whole file of at most 32 MiB |
| `robots.txt`, `llms.txt`, `sitemap.xml`, `sitemaps/*` | `no-cache`, `ETag` | none: always read from the bucket |
| `301` | `public, max-age=300` | none |
| `404`, `405`, `503` | `no-store` | none |

The edge copy is the Worker's own (`caches.default`), keyed by host and path without the query string. The
visitor's headers are made again for each answer, so a copy can never carry old security headers. A part of a file
(`Range`) is read straight from the bucket; the size and the ETag of the file are remembered for 60 seconds, so a
map view costs one read for each part and not two. A request that asks only "changed?" and finds no copy at the
edge still leaves a copy there.

Each copy carries a mark of the Worker (the header `x-museum-object` with the key of the object). A copy without
the mark is never used (decision H8).

After a deploy, a visitor can get the page of before for up to 5 minutes (the edge copy) and a former address can
miss its redirect for up to 60 seconds (the table in memory).

### 3d. When the bucket cannot be read

The answer is `503` with `Retry-After: 30` and a line of text. It is never a page that says "found".

### 3e. What the Worker does not do

`tests/workers/site-worker.test.js` reads the source and fails if one of these is broken:

1. It writes nothing to a log. The two configuration files also switch off logs (`[observability] enabled =
   false`, `logpush = false`).
2. It sets no cookie and reads none. Of a request it reads the method, the address and three headers
   (`If-None-Match`, `Range`, `If-Range`). It never reads an IP address, a browser name or a referring page.
3. It keeps nothing about a visitor. What it remembers between requests is about the museum only.
4. Its only bindings are the bucket (`SITE_BUCKET`) and, when connected, the graph service (`GRAPH`).

### 3f. Configuration

Two files, not two wrangler environments, so nothing is inherited by mistake:

| | `wrangler.production.toml` | `wrangler.uat.toml` |
|---|---|---|
| Worker | `egypt-museum-site` | `egypt-museum-site-uat` |
| Custom Domain | `egypt.islam.museum` | `uat-egypt.islam.museum` |
| Bucket (`SITE_BUCKET`) | `islam-museum-search` | `islam-museum-uat` |
| `ROBOTS` | `allow` | `noindex` |
| Secret `INDEXNOW_KEY` | set by the deploy workflow | never set |

Both have `workers_dev = false` and `preview_urls = false`: the museum is reached at its own name only.
`compatibility_date` is `2026-12-01`. `tools/deploy/lib/environments.mjs` names the same Workers, hosts and
buckets, and `tests/deploy/guard.test.js` fails if the files and the table ever differ.

The `GRAPH` binding is written in both files as a comment. A binding to a Worker that does not exist makes a
deploy fail, so remove the comment marks only after the graph Worker's first deploy.

## 4. What the zone does to a page (measured)

Read on 24 December 2026 (03:00 UTC) with plain `GET` requests. The museum's own hosts were not deployed, so the
facts about a Worker come from `school.islam.museum`, which is a Worker on a Custom Domain of the same zone.

1. **The zone has a wildcard DNS record.** `egypt.islam.museum`, `uat-egypt.islam.museum` and a name made up for
   the test all resolve to Cloudflare today and answer `404` with GitHub Pages' "Site not found" page. The answer
   comes from Cloudflare's cache (`cf-cache-status: HIT`, `cache-control: max-age=14400`).
2. **Cloudflare's edge adds one script tag to every HTML page of the zone.** The tag is
   `<script type="module" async fetchpriority="low" src="https://<host>/.webmcp/bridge.js"
   data-packs="mcp-server-client" data-mcp-url="/v1/graph/mcp"></script>`, placed in the `<head>`. It is on the
   school's pages and on the "Site not found" page. islam.museum's own notes call it the WebMCP bridge
   (`docs/engineering/quick-files.md` there). Nothing else changes: GitHub's own page, read from a host outside
   the zone, is 9,115 bytes, and the zone's copy is 9,283 bytes, which is that page plus the tag of 168 bytes, byte
   for byte.
3. **A page changed this way has no ETag.** The school's Worker sends an `ETag` with every page
   (`workers/school/src/index.js` there). The live page has none, for `GET` and for `HEAD`. The school's
   `robots.txt` and stylesheet, which the edge does not change, keep their ETag.
4. **The edge answers `/.webmcp/bridge.js` itself**, on every host of the zone, before the Worker (41,649 bytes of
   JavaScript, without the Worker's headers).
5. **The other headers of a Worker pass unchanged**: status codes (`308`, `404`), `Cache-Control`, the
   `Content-Security-Policy` (a policy that already allows scripts of the same host is not changed), and the rest.
   The zone adds `Strict-Transport-Security: max-age=2592000`.

What this means for this museum:

- Every page of `egypt.islam.museum` will carry that script. The Worker's page policy allows scripts of its own
  host, so the script runs. In a browser without WebMCP it stops at once (read in the script: it needs
  `navigator.modelContext`). With WebMCP it asks `/v1/graph/mcp` on the same host, which this museum does not have
  (`404`). Whether the museum wants the script is the founder's decision, made in the zone's settings; the Worker
  does not fight it.
- A browser gets no ETag for a page, so it cannot ask "changed?": it reads the page again on each view. The
  Worker's `304` still works for the stylesheet, the scripts and the data. The edge copy still saves the read of
  the bucket.
- The smoke test knows this (section 6). A live page is the page of the build when it is the built file plus
  exactly that one tag. A page may lack an ETag only when the tag is in it. The test prints a note when it sees
  the tag.
- Before the first deploy, Cloudflare's cache of the zone holds the "Site not found" page for the museum's own
  addresses. Decision H8 keeps the Worker from ever using such a copy.
- The Worker does not send `Strict-Transport-Security`; the zone does.

## 5. The local server (`tools/dev/serve.mjs`)

```
node tools/dev/serve.mjs --dist dist [--port 4321] [--media <folder>] [--tiles <folder>]
     [--robots allow|noindex] [--indexnow-key <key>] [--graph <origin>] [--quiet]
```

It runs the same Worker code against a stand-in for the bucket that reads the file system
(`tools/dev/bucket.mjs`): `egypt/site/x` is `dist/x`, `egypt/_meta/redirects.json` is `dist/_meta/redirects.json`,
and `egypt/media/` and `egypt/tiles/` are the two optional folders. So the preview and the browser tests see the
headers, the redirects and the `404` of production. It listens on `127.0.0.1` only. It has no edge cache, and it
forgets the redirect table before each request, so a new build shows at once. `--graph` passes `/api/graph/` to a
graph service on this machine, and to no other host.

## 6. The tools (`tools/deploy/`)

All are plain Node modules with no dependency but `aws4fetch` (request signing). Each exports its functions for
the tests and has a command line. None lists the bucket: a list is a Class A operation, and the manifest is the
inventory.

### `manifest.mjs`

`node tools/deploy/manifest.mjs <folder>` writes `<folder>/_meta/manifest.json`:
`{"v":1,"files":{"<path>":{"h":"<SHA-256>","n":<bytes>}}}`, every file except those under `_meta/`, keys sorted
by code unit. The build calls it as its last step. It refuses a file name that the Worker could not serve.

### `publish.mjs`

```
node tools/deploy/publish.mjs --environment <production|uat> [--dist dist] [--plan-only]
     [--max-writes 20000] [--min-pages 1] [--allow-deletes] [--concurrency 32]
     [--commit <sha>] [--time <ISO time>] [--run <id>] [--changed-out <file>]
```

Environment variables: `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. The bucket comes from
`--environment` only; there is no option for a bucket or an endpoint.

1. It reads `dist/_meta/manifest.json` and, from the bucket, `egypt/_meta/manifest.json` and
   `egypt/_meta/manifest.progress.json`. Two reads.
2. It compares the SHA-256 of every built file with the live manifest. A file with another hash is written. A file
   that is live and not in the build is deleted.
3. It prints the plan: files and bytes to write by group, files to delete, the number of Class A operations and
   their list price, and the number of page addresses that changed. With no live manifest it says
   `FIRST DEPLOY`.
4. It applies the guards (section 7). With `--plan-only` it stops here, writes nothing, says whether a real run
   would be refused, and exits 0.
5. It checks that every file to send is on disk with the size its manifest gives.
6. It uploads in six steps: assets (fonts, the stylesheet, the scripts), data, pages, the sitemaps, the files at
   the top (`sitemap.xml`, `robots.txt`, `llms.txt`), the redirect table. Each step ends before the next begins.
   So no page is live before the files it needs, no sitemap names a page that is not there, and the sitemap index
   names no sitemap that is not there. Inside a step 32 uploads run at a time. Each call has a time limit (60 s;
   10 minutes for a large body) and is tried up to 5 times with a pause that doubles. The bytes of each file are
   checked against the manifest's SHA-256 before they leave. A file above 64 MiB goes up in parts of 32 MiB.
   The content type comes from the file name. No cache metadata is stored with an object: the Worker decides the
   cache headers.
7. After every 10,000 writes it saves the progress manifest. When a run fails, it saves it once more. The next run
   reads it and sends only the rest.
8. It deletes the files that left the build. A delete is free on R2.
9. It writes `egypt/_meta/manifest.json`. This is the last write of the site: its presence says the deploy is
   complete. Then it removes the progress manifest and writes the deploy record `egypt/_meta/deploys/<id>.json`
   (id, commit, time, run, counts, the deploy before it).
10. It writes the changed page addresses to the `--changed-out` file, one on each line, for the smoke test and
    IndexNow. The list is every page whose bytes differ from the last complete deploy, and every page that is
    gone.

A deploy id is the time and the commit: `20261224T101500Z-04944d0`.

**Cost.** A file of at most 64 MiB is one Class A operation. A run adds one for each 10,000 writes (progress), one
for the manifest and one for the record. R2's list price is $4.50 for a million Class A operations, and the first
million of a month in the account is free (developers.cloudflare.com/r2/pricing, read 23 December 2026). As an
example of the arithmetic, 150,000 files are about 150,017 operations: about $0.68 at list price. The plan prints
the real number before anything is written.

### `publish-media.mjs`

```
node tools/deploy/publish-media.mjs --environment <production|uat> [--index derived/media] [--plan-only]
     [--require-complete] [--max-writes 20000] [--concurrency 32] [--commit <sha>] [--time <ISO time>]
```

The media are not in git. They travel as packs: plain tar files that are assets of the GitHub release
`media-packs` of this repository. The index is in git:

- `derived/media/packs.json`: `{"v":1,"packs":[{"name":"pack-0001.tar","sha256":"…","bytes":…,"files":…}]}`
- `derived/media/files-<nn>.jsonl`: one line for each file,
  `{"k":"met/546454-960.avif","h":"<SHA-256>","n":<bytes>,"p":"pack-0001.tar"}`, sorted by `k`.

A file is served at `/media/<k>` from the key `egypt/media/<k>`. Inside its pack, the member that holds the file
has the path `k` (the tool also accepts `media/<k>`).

The tool reads the index and `egypt/_meta/media-manifest.json`, finds the keys that are missing or whose bytes
changed, prints the plan and applies `--max-writes`. Then, one pack at a time, it downloads the pack to the
runner's temporary folder, checks the pack's SHA-256, uploads the members that are needed (each checked against
its own SHA-256), saves the media manifest, and removes the pack. A run that fails keeps what it uploaded: the
next run sends only the rest.

It never deletes. A file that left the index stays in the bucket, and the plan says how many such files there
are. A key whose bytes changed is uploaded again with a warning, because a media name must never mean other bytes.

`--require-complete` writes nothing. It exits 1 when the bucket lacks a file of the index. The deploy workflows
use it, so that no page goes live before its pictures.

The download uses the public address of a release asset and gives the museum's client name. It needs no token
while the repository is public.

### `smoke.mjs`

```
node tools/deploy/smoke.mjs --origin <origin> [--robots allow|noindex] [--dist dist] [--sample 20]
     [--changed <file>] [--media-index derived/media] [--marker <text>] [--wait-seconds 0]
```

Plain `GET` and `HEAD` requests (and one `POST`, which must be refused) to the live host. It writes nothing. It
asks only `https://egypt.islam.museum`, `https://uat-egypt.islam.museum` or a server on this machine.

It checks: the home page and every header of section 3b; no cookie; `304` on `If-None-Match`; `HEAD`; `405` for
`POST`; `robots.txt` (open in production and naming the sitemap; closed in UAT); the sitemap index and each
sitemap; `llms.txt`; a sample of pages spread over the build, plus a few of the changed pages; an unknown address
(`404`, with the built page); `/_meta/manifest.json` (`404`); the redirect of a page asked for without its slash;
one former address from the redirect table; the stylesheet (its bytes, its ETag, `304`); a font; three media files
and one range request; the IndexNow key file when the key is in the environment (the key is never printed).

With `--dist`, each page tested is compared with the built file. This is what proves that the new build is the
one being served. The comparison allows the one script tag of section 4 and nothing else.

`--wait-seconds` keeps asking every 15 seconds until every check passes or the time is over. The deploy workflows
give it 600 seconds: a new Custom Domain needs time for its certificate, and the edge may hold a page for 5
minutes.

### `indexnow.mjs`

`node tools/deploy/indexnow.mjs --paths <file> [--dry-run]`, with the key in the environment variable
`INDEXNOW_KEY`. It announces pages of `https://egypt.islam.museum` and of no other host, at most 10,000 in one
request. It never prints the key or the address of the key file. A failure is a warning and exits 0: the pages are
live either way.

### `lib/`

`environments.mjs` (the two environments by name), `guard.mjs` (section 7), `s3.mjs` (the S3 client: read, write,
delete, multipart; signed with `aws4fetch`; time limits and retries; an error message never holds the endpoint or
a credential), `store.mjs` (the five calls the publishers use, each behind the guard, and the count of Class A
operations), `pool.mjs` (a pool of workers, retries), `tar.mjs` (the index of a tar file), `args.mjs` (the command
line).

## 7. The guards

| Guard | What it stops | Where |
|---|---|---|
| The folder | Any read, write or delete of a key that is not `egypt/site/…`, `egypt/media/…`, `egypt/tiles/…` or `egypt/_meta/…` with a plain path. The check sits between the publishers and the S3 client, so no code above it can get past it | `lib/guard.mjs` `assertKey`, called by every method of `lib/store.mjs` |
| The bucket | Any bucket but `islam-museum-search` and `islam-museum-uat`, by exact name. The tools take an environment name, never a bucket name | `lib/guard.mjs` `assertBucket`, `lib/environments.mjs` |
| `max_writes` | A publish that needs more Class A operations than the limit (default 20,000). The message gives the number to allow | `publish.mjs`, `publish-media.mjs` |
| `min_pages` | A build with fewer pages than the limit (default 1): an empty or broken build | `publish.mjs` |
| The delete limit | A publish that deletes more than 2% of the live files, unless `allow_deletes` is set | `publish.mjs` |
| Media never deleted | A normal media run has no delete at all | `publish-media.mjs` |
| The manifest's shape | A manifest in the bucket that is not version 1 stops the run | `publish.mjs` |
| The Worker's paths | A path with `..`, `//`, a percent sign or any character outside the safe set never becomes a key | `workers/site/src/route.js` `safeSegments` |
| Who and where | Only the owner or an admin; production only from `main` | the first step of each workflow |

The first deploy needs more than 20,000 operations. The plan prints the number; the founder starts the workflow
again with that number in `max_writes`. This is on purpose: the first release states its own limit (`01`, A7).

## 8. The workflows (`.github/workflows/`)

| | `deploy.yml` | `deploy-uat.yml` | `media.yml` |
|---|---|---|---|
| Name in the Actions tab | Deploy production | Deploy UAT | Media |
| Starts | by hand | by hand | by hand |
| Who | the owner or an admin | the owner or an admin | the owner or an admin |
| From | `main` only | any branch | production: `main` only |
| Inputs | `plan_only`, `max_writes`, `allow_deletes` | the same | `environment`, `plan_only`, `max_writes` |
| Secrets used | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `EGYPT_INDEXNOW_KEY` | the first four | `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` |

The steps of a deploy: (1) the owner or admin check, and for production the `main` check; (2) check out; (3) Node
from `.nvmrc`; (4) `npm ci`; (5) `npm run check`; (6) `npm test`; (7) `npm run build`; (8) the media check
(`publish-media.mjs --require-complete`, skipped while `derived/media/packs.json` is not in the repository);
(9) the publisher; then, not in a plan-only run: (10) the Worker's secret, production only; (11) `wrangler
deploy`; (12) the smoke test; (13) the deploy record in the run summary; (14) IndexNow, production only.

Rules that `tests/deploy/workflows.test.js` holds:

- `workflow_dispatch` is the only trigger.
- The first step checks both who started the run and who started this attempt (a re-run by another person).
- Every action is pinned to a full commit hash, with its version in a comment (`actions/checkout` v7.0.1,
  `actions/setup-node` v7.2.0).
- `permissions: contents: read`, and the checkout keeps no credential.
- A secret is named only in an `env:` entry. No script holds an expression, and no script prints a variable that
  holds a secret.
- The IndexNow key reaches the Worker as JSON on the standard input of `wrangler secret bulk`: never on a command
  line, never in a file. UAT sets no secret and announces nothing.
- In a plan-only run no step after the publisher runs, and no step before it has the API token.
- One run for an environment at a time. A second run waits; a running deploy is never cancelled.

## 9. Roll back

Rollback is a deploy of an earlier commit. There are no release folders to switch between (decision D16).

1. Find the last good commit: the deploy record of each run is in the run summary and in
   `egypt/_meta/deploys/`.
2. On `main`, revert the bad commits (`git revert`), through a pull request as usual.
3. Start "Deploy production". The plan shows only the files that differ; that is the roll back.

If only the Worker is wrong (a header, a redirect), the same steps apply: the Worker is deployed from the commit.
Cloudflare's dashboard can also put back the Worker's version of before (Workers, the Worker, Deployments). Use
that only in an emergency, and then make `main` say the same.

A deploy is not atomic. While it runs, a visitor can get a new page with the stylesheet of the same deploy (assets
go first) or an old page with a new stylesheet for a short time. A run that fails in the middle leaves the site in
that state, and the manifest still names the deploy before. Start the workflow again: it resumes.

## 10. The founder's runbook

### Before the first deploy (once)

1. **Secrets.** Run the workflow "Cloudflare secrets check". It reads only, and shows that the five secrets are
   set and that the token and the R2 keys reach the account and the two buckets.
2. **What the credentials must be able to do.**
   - `CLOUDFLARE_API_TOKEN`: edit Workers scripts in the account (create the two Workers, deploy them, set a
     secret), and add a Custom Domain on the `islam.museum` zone. Cloudflare's guide for GitHub Actions names the
     permission policy "Edit Cloudflare Workers", limited to the account and the zone. Cloudflare's page on Custom
     Domains names no permission, so only the first deploy proves that the token is enough.
   - `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`: read, write and delete objects in `islam-museum-search` and
     `islam-museum-uat`. The publisher makes no other call (no list, no bucket setting).
   - `EGYPT_INDEXNOW_KEY`: 8 to 128 letters, digits or dashes.
3. **The clean-up risk.** islam.museum's legacy clean-up script deletes objects that are not in the main site's
   manifest, and `egypt/` is not on its list of protected folders (`01`, A9). Do not run that clean-up with dry-run
   off until islam.museum's repository protects `egypt/`.
4. **DNS.** Do not add a DNS record for `egypt.islam.museum` or `uat-egypt.islam.museum` by hand. The first
   `wrangler deploy` creates the record and the certificate. Cloudflare refuses a Custom Domain on a name that
   already has a CNAME record of its own. (The zone's wildcard record is not such a record; the school's two
   Custom Domains live beside it.)
5. **The zone's script.** Decide whether the WebMCP bridge of section 4 should be on this museum's pages. Nothing
   in a deploy depends on the answer.

### The first UAT deploy

1. Media first, if `derived/media/packs.json` is in the repository: start "Media" with `environment: uat`,
   `plan_only: true`. Read the plan. Start it again with `plan_only: false` and `max_writes` at least the number
   the plan printed.
2. Start "Deploy UAT" with `plan_only: true`. The plan says `FIRST DEPLOY` and prints the number of Class A
   operations.
3. Start "Deploy UAT" again with `plan_only: false` and `max_writes` at least that number.
4. The run ends with the smoke test against `https://uat-egypt.islam.museum`. On the first deploy the smoke test
   may wait some minutes for the certificate.

### The first production deploy

The same three steps with "Media" (`environment: production`) and "Deploy production", from `main`.

### A routine deploy

Start "Deploy production" with the defaults. A routine deploy writes only what changed, so 20,000 is enough unless
a change touched every page. If the run is refused, the message gives the number to put in `max_writes`, or says
to set `allow_deletes`. Read why before you allow it: a big number after a small change means the build changed
something in every page (`01`, A1).

### When a run fails

| Where | What to do |
|---|---|
| The first step | You are not the owner or an admin, or the branch is not `main` |
| Checks, tests, build | Nothing was published. Fix the commit |
| The media check | Start "Media" for that environment, then the deploy again |
| The publisher, refused | Nothing was written. Read the plan; change the input or the commit |
| The publisher, in the middle | Start the workflow again. It resumes from the progress manifest |
| `wrangler deploy` | The files are in the bucket; the Worker of before still serves them. Read the error (most likely the token's permissions on the first deploy). Start again: the publish is then a few operations |
| The smoke test | The site is live and something is wrong. The log names each failed check. A page that "differs from the built file" right after a deploy can be the edge copy of 5 minutes: the test already waited 10 minutes, so look further |
| IndexNow | A warning only. The pages are live |

## 11. What only a real deploy can prove

1. That `CLOUDFLARE_API_TOKEN` can create the two Workers, add the Custom Domains and set the secret.
2. That a Custom Domain can be made while the zone's wildcard record answers for the same name. (The school's
   Custom Domains suggest yes.)
3. That R2 accepts the publisher's requests as sent: the signature, the payload hash header, multipart uploads.
   The tests use an S3 held in memory that was written from the S3 documentation, not R2 itself.
4. That the Cache API behaves on Cloudflare's edge as it does in the local runtime, and whether it can see the
   zone's older copies at all (decision H8 covers both answers).
5. That the zone's edge treats this Worker's pages as it treats the school's (section 4): one tag, no ETag, and
   no other change. If it changes a page in another way, the smoke test fails and says which page.
6. That the zone's firewall lets a plain `POST /` through to the Worker (the smoke test expects `405`).
7. How long the first certificate takes. The smoke test waits 10 minutes.
8. The real number of Class A operations of the first deploy, and how long the upload takes. The plan prints the
   first before it starts.
9. That IndexNow accepts the key file. The smoke test checks that the Worker serves it.

## 12. The tests

All run with `npm test` (Node's own test runner; no registration).

| File | What it proves |
|---|---|
| `tests/workers/site-route.test.js` | every rule of `route.js`: paths, kinds, content types, cache policy, ranges, the redirect table, the headers |
| `tests/workers/site-worker.test.js` | the handler against a bucket in memory: every row of section 3a, the edge cache with a stand-in, failures of the bucket, and the promises of section 3e read from the source |
| `tests/workers/site-workerd.test.js` | the two Workers in the real Workers runtime, started by Wrangler from the two configuration files: the runtime accepts them, gives the same answers as Node for about 45 requests, and the edge cache keeps a page |
| `tests/deploy/manifest.test.js` | the manifest: hashes, order, refused names |
| `tests/deploy/guard.test.js` | the folder guard, the bucket guard, the environments, and that the wrangler files agree with them |
| `tests/deploy/s3-store.test.js` | the S3 client and the store against an S3 in memory: signing, retries, time limits, multipart, no secret in an error |
| `tests/deploy/publish.test.js` | the plan, each guard, the upload order, the first deploy, a failed run and its resume, deletes, the manifest last, the deploy record, the changed pages |
| `tests/deploy/publish-media.test.js` | the media plan, packs (real tar files made in the test), checks of each SHA-256, resume, no delete |
| `tests/deploy/indexnow.test.js` | batches, the host, retries, a failure that does not fail, the key never printed |
| `tests/deploy/serve-smoke.test.js` | a small `dist/` built in the test, served by the local server (pages, the 404 page, a redirect, a font, a media file with a range request), and the smoke test against it: passing, failing for each kind of defect, and behind a stand-in for the zone's edge of section 4 |
| `tests/deploy/workflows.test.js` | the rules of section 8, read from the three workflow files |

`npx wrangler deploy --dry-run --config workers/site/wrangler.production.toml` (and the same for UAT) bundles the
Worker and prints its bindings without contacting Cloudflare. It does not start the Worker; the test in the real
runtime does.

## 13. For another country's museum

The hosting of one museum is named in five places, and no tool holds a country's name: `PREFIX` in
`workers/site/src/route.js`; `tools/deploy/lib/environments.mjs`; the two `wrangler.*.toml` files; the three
workflows; the smoke test's list of hosts (it comes from `environments.mjs`).

## 14. Decisions

Decisions D15 to D22 in `decisions.md` set the frame (one Worker, files updated in place, stable asset names,
media packs, secrets through `wrangler secret bulk`, the UAT host). The decisions below were made while building.
Each gives the decision, the reason, and the option set aside.

**H1 · The rules are pure functions in one file, and the Worker, the local server, the publisher and the smoke
test all import them.** Why: the four can then never disagree about a key, a content type or a header, and every
rule is tested without a Workers runtime. Set aside: a copy of the rules in each tool (islam.museum's deploy tools
and Workers drifted apart this way).

**H2 · A path is made only of letters, digits, dot, dash, underscore, tilde and slash.** Why: these need no
percent-encoding, so a path and its key are the same string, and there is no decoding step to get wrong (`..`
hidden as `%2e%2e`). The build's ids already fit. Set aside: decoding percent signs and then checking the result.

**H3 · The Worker's entry file exports the handler and nothing else.** Why: the Workers runtime takes every export
of the entry file for a handler and refuses to start a Worker that exports a constant. `wrangler deploy
--dry-run` does not catch this; the test in the real runtime did. Set aside: constants exported from `index.js`.

**H4 · The Worker is tested in the real runtime with Wrangler's own test harness (`createTestHarness`).** Why: it
starts `workerd` from the same configuration files a deploy uses, so the test also covers the files. Set aside:
Miniflare's own API (its options changed shape in version 5, and it does not read the wrangler files); a test in
Node only (it could not have found H3).

**H5 · The edge copy is made with the Cache API, and the visitor's headers are made again for each answer.** Why:
a Worker's answer is not cached by Cloudflare unless the Worker does it. Making the headers again means a deploy
of the Worker changes every header at once, also for copies made before. The key leaves out the query string, so
`?room=1` is the same copy. Set aside: no edge copy (one read of the bucket for each view); the query string in
the key (a way to fill the cache with copies of one page).

**H6 · Three additions to "this host only" in the page policy.** `'wasm-unsafe-eval'` in `script-src`: Pagefind
compiles a WebAssembly module; this word allows that and no other kind of `eval`. `blob:` in `img-src`: the
PMTiles layer of Leaflet draws each tile from a blob address. `blob:` in `worker-src`: Pagefind may start a worker
from a blob. Checked in Chromium 161, Firefox 162 and WebKit 27.2 against the local server: a blob image loads, a
WebAssembly module compiles, a blob worker runs, `eval` is refused, an inline script and an inline style do
nothing, a request to another host is refused. Set aside: `'unsafe-eval'` (allows every `eval`); no additions
(the search and the atlas would not work).

**H7 · A second policy for files that are not pages.** Why: a picture or a data file needs nothing, so its policy
is `default-src 'none'`, with `style-src 'unsafe-inline'` because an SVG picture's own `<style>` is held to the
policy sent with the file (checked in the three browsers: with it the SVG keeps its colours, as an image and as a
document; no script runs in it). Set aside: the page policy on every file (an SVG's styles would be refused).

**H8 · A copy at the edge is used only when it carries the Worker's mark.** Why: the Cache API reads the cache of
the zone, and section 4 measured that this cache holds, for the museum's own addresses, the "Site not found" page
of the origin behind the zone's wildcard record. Whether a Worker can see that copy was not measured. With the
mark it does not matter: a copy the Worker did not make is never used and is replaced. Set aside: trusting any
copy at the key; a key under a made-up path (a purge of a page's address would then miss the copy).

**H9 · The `Permissions-Policy` lists only the 26 names that today's browsers know.** Why: Chromium 161 wrote a
console warning on every page for `ambient-light-sensor`, `attribution-reporting`, `browsing-topics` and
`interest-cohort`. With the 26 names, Chromium, Firefox 162 and WebKit 27.2 print no warning. Set aside: the
longer list.

**H10 · `/…/index.html` redirects to `/…/`, and `/404.html` answers `404`.** Why: one address for each page, and
the page for a missing address must never answer `200`. Set aside: serving both forms.

**H11 · Redirects are kept for 5 minutes (`public, max-age=300`), `404` answers are not kept (`no-store`).** Why: a
`301` is kept by browsers for a long time unless told otherwise, and a wrong entry in the table must be
correctable. A `404` that is kept would hide a page for a while after it is published. Set aside: no cache header
on a `301`.

**H12 · The live manifest is written last, and a second key holds the progress of an unfinished run.** Why: the
live manifest then always describes a complete deploy, and the changed-page list for IndexNow is always computed
against a complete deploy. The progress manifest names the deploy it started from; if the live manifest changed in
between, it is ignored. Set aside: writing progress into the live manifest (a failed run would then look
complete).

**H13 · `max_writes` counts Class A operations, not files, and defaults to 20,000.** Why: Class A operations are
what R2 bills (`01`, A7), and a large file costs several. 20,000 lets a routine deploy through and stops a build
that rewrote every page. Set aside: no default (every run would need a number); a limit in files.

**H14 · A plan-only run always exits 0 and says whether a real run would be refused.** Why: its purpose is to show
the number. A red run for a plan would hide the plan behind an error. Set aside: failing the plan-only run when a
guard is broken.

**H15 · The delete limit is 2% of the live files, and the first deploy has no delete limit to break.** Why: a
build that lost a class of records is the failure this guard is for; 2% is `04`'s number. Set aside: an absolute
number of files.

**H16 · The key guard names the four folders, not only `egypt/`.** Why: a key such as `egypt/../x` or `egypt/x`
is then refused too, and every key the tools can write is one the Worker can serve or the tools own. Set aside:
a check of the prefix only.

**H17 · The tools take an environment name, never a bucket or an endpoint.** Why: no option and no typing mistake
can point a tool at another bucket. Set aside: `--bucket` and `--endpoint` options (islam.museum's school
publisher has them, with a cross-check that this design does not need).

**H18 · The publisher signs requests with `aws4fetch` and has its own retries; it does not use the AWS command
line or an AWS SDK.** Why: one small dependency, no child process for each file, and the tests replace `fetch`
with an S3 held in memory. Set aside: `aws s3 sync` (it lists the bucket, which is the Class A cost this design
avoids); the AWS SDK (a large dependency for five calls).

**H19 · Media are published by a separate workflow, and a deploy stops if a media file of the index is missing.**
Why: media uploads are large and rare, and site deploys are small and frequent. A deploy that waited for
gigabytes of packs would make every deploy slow. The check keeps the order right: media first, then pages. Set
aside: uploading media inside the deploy; no check (pages could go live with missing pictures).

**H20 · A media run never deletes, and saves its manifest after each pack.** Why: a media address must keep
working for every page that was ever published, and a run of many packs must not lose its progress. Set aside:
deleting media that left the index (a roll back would then show broken pictures).

**H21 · The Worker's secret is set before `wrangler deploy`.** Why: `wrangler secret bulk` makes the Worker if it
does not exist yet, and `wrangler deploy` keeps the secrets of a Worker. So after the deploy the key file is
served at once, and the smoke test can check it. Set aside: the key as a plain variable on the command line of
`wrangler deploy` (the school's way; D21 chose standard input).

**H22 · The smoke test compares pages with the built files, and knows the zone's one script tag exactly.** Why:
"the site answers 200" does not prove that the new build is live. The comparison does. The tag is the only
difference allowed, it must name this host's own `/.webmcp/bridge.js`, and it may appear once. Set aside: checking
status codes only; comparing ETags only (the zone removes a page's ETag); skipping the comparison when the bytes
differ.

**H23 · The Worker does not block the zone's script and does not send `Strict-Transport-Security`.** Why: both are
settings of the islam.museum zone and belong to its owner. The document reports them (section 4). Set aside: a
page policy that names script paths so that the zone's script is refused (the zone changes a policy that blocks
its script, as it did on the "Site not found" page).

**H24 · The local server has no edge cache and forgets its memory before each request.** Why: a preview must show
the build of this second. Set aside: the same caching as production (a changed file would show after minutes).

**H25 · IndexNow runs last and cannot fail a deploy.** Why: it is a courtesy to search engines; the pages are
live either way. UAT is never announced. Set aside: failing the run when IndexNow answers with an error.
