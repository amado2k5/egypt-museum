# 01 · Lessons from islam.museum, and how this museum avoids each pitfall

Written 24 December 2026 (UTC), before any design or code, as the kickoff prompt asks (section 5a).

**How this was made.** A helper agent read islam.museum's `origin/main` (`d61cb85f13d`, 23 December 2026): `AGENTS.md`,
`docs/engineering/`, `docs/site/README.md`, the deploy workflows, the Workers and the check scripts. I then read the
files that this museum copies or depends on myself: `scripts/r2-cleanup.mjs`, `scripts/r2_inventory.py`,
`workers/school/` (Worker, routes, publisher, configuration), `.github/workflows/school-deploy-env.yml`,
`workers/graph-api/src/neo4j.js`, `scripts/graph/neo4j-http.ts` and `scripts/graph/schema.cypher`. Items marked
**(verified)** are ones I read in the file. The others come from islam.museum's own engineering documents, as the
helper reported them; the figures in them are islam.museum's, not measured again.

A read-only copy of those files is kept outside git at `/Volumes/egypt-build/ref/islam-museum-main/`.

## A. Deploy churn and R2 cost

| # | What happened at islam.museum | How this museum avoids it |
|---|---|---|
| A1 | The stylesheet was inlined in every page, and the footer printed the version. A deploy re-sent 174,000 to 206,000 files when about 2,000 sources had changed (`docs/engineering/16-deploy-churn-proposal.md`). | **Nothing that changes often is inside a page.** The stylesheet and the scripts are separate files at stable addresses (`/assets/site.css`), so a style change rewrites one object, not every page. Pages carry no version, no build date, no commit and no counts in their shared parts. |
| A2 | One number in the header rewrote 112,061 of 112,127 pages (`docs/site/README.md`). | Figures about the museum appear only on the pages whose subject they are (home, method, collection indexes). They are computed from the data at build, so they change only when the data changes. A check (`check:shell`) fails the build if the shared header or footer contains a digit run, a date or a hash that is not on an allow list. |
| A3 | Shell changes had to be flagged by hand and by a label. | The pull-request workflow builds the base commit and the head commit and reports how many pages differ. Above 20% it adds the label `rewrites-all-pages` and says so in the summary. Both builds are cheap because the generator is fast (see C1). |
| A4 | Linking the stylesheet cost 200 to 350 ms of first paint, so islam.museum kept it inlined and accepted the churn. | This museum links one small stylesheet (budget 60 KB raw) and preloads the two fonts used above the fold. Churn at 200,000 pages costs more than one cached request. The Lighthouse check (C7) guards the result. |
| A5 | Moving the version to a JSON file made every page view fetch it through a redirect to an uncached host; it became the most requested path. | No page fetches anything it does not need to render. The deploy record (`/_meta/deploy.json`) is same-origin and is read only by the method page and the smoke test. |
| A6 | Builds that read the clock or a random number changed hundreds of files per build. | **A build is a function of the commit.** No clock, no `Math.random()`, no file-system order. Lists are sorted with the record id as the last key. CI builds twice and compares the two manifests (`check:deterministic`). |
| A7 | R2 Class A operations (writes and lists) reached 6.84 million in one period: $27.00 of a $28.62 bill (`AGENTS.md`, `docs/engineering/45-build-deploy-review.md`). | The publisher compares the SHA-256 of every built file with the manifest of the last deploy and writes only the difference. It prints the number of writes **before** it uploads, and refuses to go on above the `max_writes` input (the first release states its own limit). It lists nothing: the manifest is the inventory. Deletes are free and come last. |
| A8 | `aws s3 sync` compares size and time, so from CI it re-sends everything. | Not used. The publisher is this museum's own script (`tools/deploy/publish.mjs`) with unit tests against an in-memory bucket. |
| A9 | **(verified)** The legacy clean-up script deletes every object older than the retention period that is not in the main site's manifest, except under `games/`, `dive/`, `university/`, `school/` and `_r2-sync/` (`scripts/r2-cleanup.mjs`, line 101). An `egypt/` folder is not on that list. The newer inventory path marks unknown folders as protected (`scripts/r2_inventory.py`, `classify`). | This is a risk to this museum that only islam.museum's repository can close. The linking pull request (kickoff section 10) adds `egypt` to that list. Until it is merged, the founder must not run the legacy clean-up with dry-run off. The final report says so. `ask/` is missing from the same list; that is reported to the founder and left to him. Repaired on 26 December 2026 (islam.museum pull request 11996): the script skips the sister folders and stops at unknown ones. |
| A10 | An empty build could have emptied the bucket. | The publisher refuses a build with fewer pages than `min_pages`, and refuses to delete more than 2% of the live objects (or more than 500) in one run without the `allow_large_delete` input. |
| A11 | Synchronous child processes made a parallel upload serial (about 2 hours); one transfer hung for 1 h 27 min. | Uploads run in a pool of asynchronous requests, each with a time limit and three retries. |
| A12 | A 162 MB file broke a deploy; incomplete multipart uploads are billed and hard to see. | Only the map tile archives are large. They are uploaded with multipart upload, and a failed upload is aborted in a `finally` block. |
| A13 | R2 allows one write per second per key. | No key is written twice in a run. The manifest is written once, last. |
| A14 | Pages and Workers assets are limited to 20,000 files (free) and 25 MiB a file. | The Worker has no assets at all. Every byte a visitor reads comes from R2, as at school.islam.museum. |
| A15 | Immutable release folders (school, ask) re-send every file on every release: about 66,000 writes per Ask release. | Not copied. At this museum's size a release folder per deploy would cost hundreds of thousands of writes each time. This museum updates keys in place and keeps one manifest (see `04-architecture.md`, hosting). The cost is that a release is not atomic; the upload order (assets, then data, then pages, then deletes, then the manifest) keeps a visitor from seeing a page before the files it needs. |

## B. Worker, cache and addresses

| # | What happened | How this museum avoids it |
|---|---|---|
| B1 | `run_worker_first` patterns missed paths (`/ar/*` did not match `/ar`), and a new R2 folder had to be registered in four or five places. | One Worker answers the whole host and maps a path to one R2 key with pure, unit-tested functions. There is no list of folders to keep in step. |
| B2 | Workers caching is keyed by path, not host; cached redirects with a host leaked between hosts. `cross_version_cache` kept broken entries. | Redirects carry path-only locations. The cache key is the full URL. No cross-version cache. |
| B3 | Day-long caching hid updates to feeds. | Pages are served `no-cache` with an ETag (a cheap revalidation), plus a short edge cache. Sitemaps, `robots.txt`, `llms.txt` and the deploy record are never cached for long. Only media and fonts, whose names never mean other bytes, are cached for a year. |
| B4 | After a release, open pages asked for old hashed assets that were gone. | Asset names are stable, not hashed, so an open page always finds its stylesheet and scripts. Scripts are written to work with the page of the release before (additive changes only; documented in `05-design-system.md`). |
| B5 | Cloudflare's email obfuscation and other injections changed page bytes. | Contact addresses are wrapped in `<!--email_off-->` comments, and the live smoke test compares a normalised body, not raw bytes. Zone settings are the founder's. |
| B6 | Worker versions older than 30 days are deleted; R2 content has no versions. | Rollback is a deploy of an earlier commit: the publisher writes the difference back. The deploy record of each release is kept under `/_meta/deploys/`. |
| B7 | Merged or renamed records without an alias became 404s. `_redirects` silently dropped rules after the first 100 dynamic ones. | Ids are permanent. A renamed record lists its old ids in `aliases`; the build writes one redirect table that the Worker reads from R2. A check fails if an id present in the last release is missing and has no alias. |
| B8 | Links to `/graph/?from=…` made about 150,000 crawler page views in ten days. | No page links to an address with a query string. Explorers keep their state in the fragment (`#…`), which crawlers do not request. |
| B9 | A cached sitemap index listed 7 of 11 sitemaps after a deploy. | Sitemaps are uploaded before their index, the index is `no-cache`, and the smoke test counts the sitemaps the live index lists. |

## C. Build and CI

| # | What happened | How this museum avoids it |
|---|---|---|
| C1 | A build took 3 h 34 min; templates scanned every edge and re-parsed a 7.6 MB file for each page. It fell to 1 h 22 min. | The generator is this museum's own: plain functions that return strings, no framework and no hydration. All look-ups are through indexes built once. Target: the whole site in under 10 minutes on a GitHub runner; the build prints its time per page family. |
| C2 | Holding all HTML in memory exhausted a 4 GB heap; the heap cap was raised to 12 GB. | Pages are written as they are rendered and checked as streams. No step holds more than one page family's records. |
| C3 | Node cannot hold a string above about 512 MB; the compiled graph passed that and every `JSON.parse(readFileSync())` failed. | Records are stored as JSON Lines shards, at most about 8 MB each, and read line by line. No compiled single-file graph exists. |
| C4 | Runners were lost during Pagefind indexing (probably out of memory); about 2,700 index chunks were renamed on each build. | Search has two tiers. A small names index, built by this museum's own code, covers every record. Pagefind indexes only pages with real prose. Its output is checked for stability in `check:deterministic`. |
| C5 | An artifact of 456,579 loose files took 24 minutes to upload. | The deploy builds from the commit itself; no artifact of loose files is passed between jobs. When an artifact is needed, it is one zstd tar. |
| C6 | Listing pages grew to 8.3 MB. | Budgets fail the build: 200 KB of HTML per page, 100 rows per list page (then paging), 35 KB of script on first load. |
| C7 | The Lighthouse performance gate at 0.95 failed unrelated pull requests on busy runners. | Performance ≥ 0.90 and accessibility = 1.00, on a fixed sample of one page per template. |
| C8 | On 13 November 2026, none of the last 100 pull-request runs had passed: CI answered too late. | Fast checks run first (lint, schema, sources, licences, encoding, safety). A new push cancels the old run. The whole pipeline is designed to finish in about 15 minutes. |
| C9 | One U+FFFD character failed a build after three hours. | `check:encoding` runs in seconds, first: no U+FFFD, no C0/C1 control characters, no unpaired bidirectional controls, and NFC everywhere. |
| C10 | Slow tests starved the test runner. | Tests use Node's built-in runner with no global setup; no test reads the full data set. |
| C11 | 121 commits in a day collided in one release-notes file. | Each change adds its own file under `changelog.d/`; the changelog page is built from the folder. |

## D. Content, names and safety

| # | What happened | How this museum avoids it |
|---|---|---|
| D1 | `data/place/nul.yaml` broke Windows checkouts; names differing only by case or Unicode form collided. | Records live in shard files, so a slug is never a file name in git. Slugs are still limited to `[a-z0-9-]`, at most 80 characters, never a reserved Windows name, and unique without regard to case, because every slug becomes a folder in the build output. `check:ids` enforces it. |
| D2 | Arabic inside parentheses was reordered by the bidirectional algorithm. | Arabic, Coptic, Greek and hieroglyphic strings are never bare text. Templates wrap each in `<bdi>` or a `lang`-tagged element with its direction. `check:html` fails on a strong right-to-left character outside such an element. |
| D3 | Link rot; no automated check of outbound links. | Internal links are checked on every build. Outbound links are to be checked weekly by a scheduled workflow that opens an issue (not built yet: `04`, section 11). Sources are cited by stable identifiers (Wikidata id, Internet Archive id and leaf, DOI, accession number). |
| D4 | Licence and source mistakes. | A closed licence list (`schema/licences.json`). Every media item needs a licence from the list, a credit and a source address, or the build fails. A source marked `link-only` can never be the source of a media file. Every record needs at least one source. Every prose paragraph that states a fact carries a citation marker, and book citations are checked against the full-text index (`tools/cite/verify.py`) before they are committed. |
| D5 | The terrorist-organisation block is enforced by a script whose patterns live in `scripts/lib/extremism.ts`. | The same file is copied, not retyped, into `tools/safety/` with its tests, and the check reads every record, every prose file and the built HTML. Only the founder may add an exception. |
| D6 | Qur'an text must come from a frozen source. | Version 1 prints no Qur'an text at all. Verses are cited by number and linked to islam.museum's reader. `check:quran` fails on Qur'anic Arabic in this repository's own records. |
| D7 | Seven languages multiplied every cost. | English only, by the founder's decision. The code keeps the language as a parameter (`content/en/`, `/en/`-free addresses with a `lang` field in the site configuration) so a second language can be added later. |

## E. Graph service

| # | What islam.museum does | What this museum does |
|---|---|---|
| E1 | **(verified)** The Worker talks to Neo4j through the HTTP Query API (`POST /db/<database>/query/v2`), with Basic authentication, fixed statement texts and parameters kept apart from them. No driver. | The same, in this museum's own Worker (`workers/graph/`). Visitors never send Cypher. |
| E2 | The Worker's four `NEO4J_*` secrets are set by the deploy workflow from the GitHub secrets with `wrangler secret bulk`, on standard input. | The same. No agent types a secret. |
| E3 | A Free instance pauses after 72 hours without a write (islam.museum's doc 93); a daily cron in the Worker writes a heartbeat. The kickoff prompt adds that Aura deletes a Free instance after 30 days without activity. | A daily heartbeat from the graph Worker's cron trigger, and a weekly scheduled sync workflow. |
| E4 | The sync writes only differences (stored hashes), in batches of 2,000, and refuses to delete more than 2% of the nodes. | The same guards. Above the Free limits (200,000 nodes, 400,000 relationships) it loads a priority subgraph; the order is in `04-architecture.md`. |
| E5 | An Aura database is named after its instance, not `neo4j`. | `NEO4J_DATABASE` is always read from the secret. |

## F. Rules for agents that carry over as engineering practice

- Deploys are started by the founder. The deploy workflows refuse any other actor, with the same step as
  `school-deploy-env.yml` **(verified)**, and they also check `github.triggering_actor`, because a re-run keeps the
  first actor.
- The production deploy runs only from `main`.
- A wrangler environment inherits no bindings and no variables: both are stated again under `[env.uat]`.
- Indexing is allowed only when the Worker's `ROBOTS` variable is exactly `allow`. UAT never allows it.
- The IndexNow key file is answered by the Worker from a variable, not stored as a file in the bucket.
- R2 does not accept the AWS command line's newer default checksums on every call. This museum's publisher signs its
  own requests and sends no optional checksum headers.
