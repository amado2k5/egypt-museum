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

**D24 · The museum draws its own basemap and serves it as PMTiles from R2, shown with Leaflet.** See `04`, 9.
Confirmed by the test of 23 December 2026 (`07-maps.md`): 30.4 MB and 55.2 MB for zooms 4 to 12, no tile error in
Chromium, WebKit and Firefox, and a median of 0.24 to 0.30 s to draw a view from a local server. The fallback (a
static shaded-relief image per reach) was not needed.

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

## Records and ingest (added with Set 3)

**D34 · The chapter dates of ancient Egypt follow the chronology of the UCLA Encyclopedia of Egyptology, read from
PeriodO.** Why: it is a published scholarly chronology with a CC0 machine-readable record, so every boundary has
an identifier that a check can read. Set aside: the dates typed from general works in the first draft of `04`
(no identifier to verify). Reverse: edit `schema/periods.json`; the period records are regenerated.

**D35 · Every record of the class `place` is made by one tool, and islam.museum's places are not copied when this
museum has the same place.** Why: a visitor from Cairo must find one Cairo page, with its governorate, its river
position and its neighbours, which only this museum's place records have. islam.museum's records point to this
museum's place, and the place carries the link to islam.museum (`ext.im`). An islam.museum place that this museum
does not have (a city outside Egypt) is copied read-only like any other record.

**D36 · The museum's own caution rule for Wikidata's short descriptions** (`schema/caution.json`). Wikidata
describes a person in a few words and gives no account. Version 1 leaves out a person whose description or
occupation names violence, crime or detention, and an event described as terrorism or a massacre. Why: the hard
block catches the names of listed organisations, but a description such as "follower of …" names none; and a
bare claim of a crime against a living person, with no account and no source beyond Wikidata, is not something a
museum should publish. The rule is the museum's own and is separate from the hard block; the `keep` list relaxes
it one entity at a time, each with a reason. On 24 December 2026 it left out 55 people and 1 event. Reverse: edit
the patterns or the `keep` list and run the ingest again.

**D37 · islam.museum's rulings (works of the kind `fatwa`) are not copied.** Why: this museum describes and does
not prescribe; a ruling is guidance for a believer and belongs to islam.museum, where its frame is explained.
680 such records were left out. Lecture series and web sites are left out for the same reason of scope.

**D38 · Strings are tidied once, where records are written.** `recordLine` removes bidirectional control
characters, control characters and stray spaces, and normalises to NFC. Why: harvested labels carry invisible
direction marks that break the encoding check and, on a page, reorder brackets. The templates isolate
foreign-script text themselves (`<bdi>`), so the marks are not needed.

**D39 · The Wikidata type table is data** (`schema/wikidata-types.json`): each type id is stored with the label
read back from Wikidata, and was verified by a tool against the harvested labels (lesson
`identifiers-from-tools`). The first matching type in the table's order decides the class and the kind.


**D40 · Reports go to GitHub issues of this repository and to islam.museum's public address.** The report page
names `https://github.com/amado2k5/egypt-museum/issues/new` and `discover@islam.museum`. Why: islam.museum's own
footer uses GitHub for reports and publishes that address for contact; the founder named no other channel for
this museum. No private address is published. Reverse: edit `content/en/pages/report.md` and `cite.md`.

**D41 · The River is drawn with the south at the top.** The reaches are listed from the First Cataract to the sea,
so the list, the drawing and the direction of the water agree, and "upstream" is up on the screen and on a
remote control. Option set aside: north at the top, as on a map; then the first item of the list would be the
last reach of the river, or the keyboard order would run against the drawing. The atlas keeps north at the top.

**D42 · The header and the Ribbon do not stick; only the River rail does.** Why: a bar that sticks can cover the
focused element (WCAG 2.2, 2.4.11) and takes a third of a phone's screen. Reverse: one `position: sticky` rule.

**D43 · The manifest of a build is made by the deploy tool** (`tools/deploy/manifest.mjs`), as the last step of
`npm run build`, and not by the generator. Why: one writer and one format; the publisher and the check `manifest`
read the same file. The manifest lists every file except the build's own notes under `_meta/`.

**D44 · Font files have hashed names and are not preloaded.** See `03`, section 3. Why: a year of caching without a
stale font, and no hashed name inside a page.

**D45 · Build output goes to a RAM disk on this Mac** (`tools/dev/ramdisk.sh`; `dist/` is a link to it). Why:
measured on 24 December 2026, a full build took 94 to 375 seconds on the external drive while other jobs used it,
and 19 seconds on the RAM disk. The RAM disk holds only output that a build makes again. CI builds in its own
workspace and does not use it. Reverse: `sh tools/dev/ramdisk.sh off`.

**D46 · Prose files use `##` as their first level of heading.** The title of the page is the only `h1`; the
generator moves the headings of a record's account one level down, and a `#` in a prose file stops the build.

**D47 · A list of a record's connections shows twelve and links to the rest.** Each group of connections has its
own list pages at `/<class>/<slug>/<group>/`, at most 100 rows a page. Why: the page of Cairo or of the Met would
otherwise pass the page-weight limit.

**D48 · The licence file names the new folders.** `LICENSE.md` now says: code MIT (`scripts/`, `tools/`, `site/`
code, `workers/`, `tests/`); data CC0 (`data/`, `derived/`, `schema/`, catalogue, manifests); text CC BY-SA 4.0
(`content/`, documents); fonts under the SIL Open Font License; third-party media under their own licences. The
summaries copied from islam.museum are text under CC BY-SA 4.0 and are named as the one exception in the data.

**D49 · The template helper marks every word in another script with its language.** Wherever `h` puts a string
into the text of an element, a run of Arabic, Hebrew, Coptic, Greek or hieroglyphic characters gets
`<bdi lang="ar" dir="rtl">` or `<span lang="…">` (`site/lib/html.ts`, `markScripts`). A value inside a tag, inside
`<title>` and the like, or inside an element that already names a language is only escaped. Prose and the
summaries copied from islam.museum pass through the same function. Why: sources put Arabic into English labels
and descriptions; the first run of the check found 1,151 pages with such text and no language (WCAG 3.1.2). A rule
in the helper cannot be forgotten by a template. Limits: Arabic script is marked `ar` and Greek script `el`,
whatever the language is; a template that knows better uses `foreign(text, lang)`. Option set aside: marking at
each place a label is printed; there are too many, and the next template would forget.

**D50 · Two slips of typing are removed from labels, names and descriptions when records are written**
(`tidyText`): an Arabic vowel mark that follows no Arabic letter ("◌ِAbdul"), and a Greek capital in a Latin word
("Οfficer"). File names (`x.p18`) are kept exactly as the source has them, because a changed character names
another file. `tools/ingest/retidy.ts` applies a new rule to the records in git without a new ingest run; on
24 December 2026 it changed 9 records.
