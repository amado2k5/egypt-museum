# Decisions

Each entry: what was decided, why, what was set aside, and how to reverse it. New decisions are added at the end
with the next number. A decision that changes is edited in place and its "Changed" line says when and why.

The founder's own decisions are in `docs/kickoff/fable-kickoff-draft.md`, section A, and are not repeated here.

## Concept and scope

**D1 · The museum is organised by two addresses: a place on the River and a moment on the Ribbon.**
Why: Egypt's history happened along one river, so "where" has an order (upstream to downstream), as "when" has.
Two ordered axes give every record four neighbours and give a visitor a way to walk that needs no menu. Set aside:
the six ChatGPT concepts as wholes (each was a good single hall; none carried every period at equal weight).
Reverse: the axes are derived data (`reach`, `period`); a different front door can be built on the same records.

**D2 · Thirty chapters of equal visual weight; twenty of them come after Cleopatra.**
Why: the founder's rule that this museum must not stop at Cleopatra. A true-scale timeline gives three thousand
pharaonic years most of the width, so the equal-weight Ribbon is the default and true scale is a switch. Reverse:
the chapters are a data file (`schema/periods.json`).

**D3 · Every place in the gazetteer with an English name gets a page, villages included.**
Why: "A visitor from any village in Egypt should find it." A village page with little recorded history still
gives its names, its district, its neighbours and the layers of its governorate. Set aside: pages only for places
with a Wikipedia article (would leave out most villages).

**D4 · Bulk Wikidata items of very common kinds (about 65,700 mosques and similar) do not get their own pages in
version 1. They are listed on the page of their place.**
Why: a page that is only a name and a coordinate adds weight and Class A writes and helps nobody. Those with an
English name, a picture, an article or a date do get a page. Reverse: lower the threshold in
`tools/ingest/wikidata.ts`.

**D5 · No Qur'anic text is printed in version 1.** A verse is cited by its number and linked to islam.museum's
page for it. Why: the rule is "only from a frozen source, never typed"; this museum has no frozen copy of its own,
and islam.museum already shows the verses correctly. `check:quran` enforces it. Reverse: copy islam.museum's
frozen file and its renderer.

**D6 · No AI illustrations in version 1.** Why: the open images on the drive are enough for every page family, and
a generated picture beside a real object lowers trust. The rule that allows them stays; the design has the
"imagined by a model" label ready. Reverse: add media records of kind `ai-illustration`.

**D7 · English only, with a language-ready structure.** Interface strings live in `site/strings/en.json`; prose is
under `content/en/`; addresses carry no language part. A second language would be added under its own path prefix,
leaving every English address as it is.

## Data

**D8 · Records are JSON Lines in shards, not one file per record.** See `04-architecture.md`, 4a. Set aside:
YAML files per record (islam.museum's form; 100,000 small files), SQLite in git (not diffable), a database outside
git (the graph must be in git).

**D9 · Ids are `<class>/<slug>`, ASCII, lower case, permanent.** A slug is made once by the id registry and never
recomputed. `check:ids` rejects Windows reserved names, trailing dots, and two slugs that differ only by case
(`01`, D1). An id that must change leaves an alias and a redirect.

**D10 · islam.museum's records are copied read-only and keep islam.museum's ids.** See `04`, 7f.

**D11 · Years are astronomical-free integers with an era rule: negative is BCE, there is no year 0.** `-30` is
30 BCE. Why: it is how sources state dates, and it avoids the off-by-one of astronomical years. The date code is
unit-tested across the year 1 boundary.

**D12 · A book citation is verified by a tool against the full-text index before it is committed.** See `04`, 4f.
Why: the rule "never invent a page number" needs a machine check, because a model can produce a plausible page
number.

**D13 · The harvest client identifies itself as `islam.museum research (https://islam.museum)`.** The groundwork
scripts used another string; the kickoff prompt names this one. Changed in `scripts/common.py`.

## Build and hosting

**D14 · A generator written for this museum, in TypeScript on Node, with no framework.** See `04`, 3. Set aside:
Astro (islam.museum's cost at this size), Eleventy and Hugo (templating limits for the graph look-ups, and a
second language to maintain).

**D15 · One Worker reads the site from R2; there is no Pages project.** Why: the founder's choice is "a new top
folder in islam.museum's existing bucket, served by its own Worker, as school.islam.museum is". A Pages project
has a 20,000-file limit; this museum has more pages than that. Set aside: Workers static assets (the same kind of
file limit).

**D16 · Files are updated in place by content hash; there are no release folders.** See `04`, 7c. Why: Class A
writes. The cost of this choice is that a deploy is not atomic: for a few minutes some pages are new and some are
old. The upload order (assets, then data, then pages) keeps every page working during that time, and file names
that other files depend on (fonts, media) are content-hashed or permanent.

**D17 · The stylesheet and scripts have stable names (`/assets/site.css`), not hashed names.** Why: a hashed name
in every page's `<head>` rewrites every page whenever the stylesheet changes (`01`, A1). They are served with
`no-cache` and an ETag, so a visitor's browser asks "changed?" and gets a short "no".

**D18 · Nothing volatile in the shared parts of a page.** No date, commit, version or count in the header, the
footer or the `<head>`. Counts live on the pages about the museum and in `_meta/build.json`. `check:shell`
enforces it.

**D19 · The build runs in the deploy workflow from the commit.** No artefact of loose files is passed between
jobs (`01`, C7).

**D20 · Media travel as release packs.** See `04`, 7d. Set aside: R2 keys on the Mac (a production secret on a
development machine), Git LFS (cost and quota), committing derivatives (repository size).

**D21 · The Worker's secrets are set by the deploy workflow through `wrangler secret bulk` on standard input.**
Nothing is typed and nothing is printed. The values come from the repository secrets that the founder already set.

**D22 · UAT host is `uat-egypt.islam.museum`, bucket `islam-museum-uat`, never indexed.** The UAT deploy is
optional and is also started by the founder.

## Search, maps, graph

**D23 · Two search tiers: a names index for every record, Pagefind for prose.** See `04`, 8. Set aside: Pagefind
over everything (index size and build time at 150,000 pages), a search service (runtime server code).

**D24 · The museum draws its own basemap and serves it as PMTiles from R2, shown with Leaflet.** See `04`, 9. To
be confirmed by a test of tile size and drawing time; if the test fails, the fallback is a static shaded-relief
image per reach with points drawn in SVG.

**D25 · The graph service uses the Neo4j HTTP Query API with fixed statements.** As islam.museum's does. The load
order for the Free tier is in `04`, 7e.

## Design

**D26 · Two themes with their own reasons: Black Land (gold on silt black) and Papyrus (black and red-ochre ink
on papyrus).** See `03`, 1.

**D27 · Type: Gentium Book Plus, Noto Sans, Amiri, NewGardiner, Noto Sans Coptic.** See `03`, 3. Set aside: a
display face of its own (weight, and the name plates are the display); Noto Sans Egyptian Hieroglyphs as the
first hieroglyphic font (no Extended-A signs).

**D28 · Hieroglyphs are laid out at build time and shipped as positioned text.** See `05`. Set aside until the
test says otherwise: fonts that shape by themselves (4 to 6 MB, engine-dependent), a JavaScript renderer in the
page (the page must read without JavaScript), pictures only (the rule is text).

**D29 · Room mode is a choice, not a guess.** See `03`, 5. A television cannot be told from a monitor by its size.

**D30 · Human remains are behind a `<details>` veil with a build-time blurred preview.** It works without
JavaScript, and the sharp picture is not downloaded until the visitor opens it.

## Working method

**D31 · Work happens in a clone inside an APFS disk image on the LaCie** (`/Volumes/egypt-build/egypt-museum`).
The exFAT folder keeps the harvested material and the groundwork checkout.

**D32 · The live board is written by a tool, not by hand.** `tools/making-of/board.mjs` stamps the real time and
reads the counts from git, GitHub and the build report. Why: a hand-typed time on the board was wrong once
(lesson `board-facts-from-tools`).

**D33 · The live board is served from the session's own working folder.** The desktop app blocks writes to
`/Volumes/LaCie/egypt-museum-raw/making-of/live/` from this session, so the board files are in the session
worktree's `making-of/live/` and shown in the app's browser pane on localhost. The founder's recording window may
need to point there.
