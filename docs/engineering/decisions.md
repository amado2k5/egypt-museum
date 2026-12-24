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

## Places (added with Set 5)

**D51 · Places that only OpenStreetMap has are in a shard of their own, `data/place/osm-*.jsonl`, under the ODbL.
No other record takes anything from OpenStreetMap.** An OpenStreetMap entry that is the same place as an
administrative unit or as an entry of another source is used up and not joined. Why: the ODbL asks that a database
made from OpenStreetMap stays under the ODbL. One file with one licence is a rule that a tool can keep and a reader
can check; a name from OpenStreetMap inside a CC BY record cannot be taken out again. Cost: 633 places are in a
second data file. Reverse: delete the shard and the 633 records leave; nothing else changes.

**D52 · The terms of a data file follow from the data sources of its records; they are not written by hand.**
The museum's own work on a record is CC0. A record made from a dataset that asks for credit (Open Admin Data,
GeoNames, Pleiades) keeps that duty, and its file names the licences of those sources ("CC BY 3.0 and CC BY 4.0")
with a credit list. Records under the ODbL are in a second file of the class (`place-odbl.jsonl.gz`).
`site/lib/licence.ts` computes this; the footer line, `llms.txt`, the data table and `/data/index.json` (now
`"v": 2`) read it. The exact licence of a source is the field `terms` of `schema/sources.json`. It is written only
after the licence statement was read on the source's own site (Pleiades, GeoNames, Open Admin Data and OpenStreetMap
on 24 December 2026); a source without it shows the name of its licence class. A book or an article that a record
cites is not a data source, and the record that describes a source is the museum's own text. The graph service no longer says "CC0-1.0" in each answer: it gives the address of the licences page. Why:
"Data: CC0" on every page became false on the day the place records arrived, and the brief says that every statement
the site makes about itself is true on the day it is written. Option set aside: one licence for all data (CC BY),
which is simpler and hides the ODbL file.

**D53 · Where two sources disagree on the country of a place, the page says what each source says and gives no
verdict.** `schema/place-notes.json` holds the rule for each such place, with identifiers read from the sources.
Today: Tiran and Sanafir (`08-places.md` section 8). The record keeps `located_in` the district that the Egyptian
administrative list names, because that is what the list says, and a note with its own source says what Wikidata
says. Why: the editorial frame of the brief (labelled perspectives, sources, no verdict). This is a decision made
for the founder; he may want other wording or to leave the two islands out.

**D54 · The labels of districts are the museum's own: "Markaz" or "Qism", the label of the city, and the number.**
A city that gives its name to its governorate, or to more than one qism, is `located_in` the governorate, and each
such qism is `part_of` the city. Why: the administrative list names a district as its city ("Zagazig") or with slips
("Kesm Awal Assuit"); a visitor must see at once which record is the city and which is the district.

**D55 · The museum repairs two things in the names of the administrative list, and says so on the page.** An English
spelling for a place that has only an Arabic name (the romaniser, flag `romanised`), and the spaces of an Arabic name
that the list writes without them (the spacer, flag `ar-spaced`, the list's spelling kept in `x.arList`). Both use
only words that other place names have, and both leave the name alone when the result is not certain
(`08-places.md` section 5). Why: 426 villages and quarters would show an Arabic name that no Egyptian writes that
way. Reverse: remove the call in `tools/ingest/places.ts`; the list's spelling comes back.

**D56 · A spelling in Latin letters from GeoNames has the language tag `und-Latn`.** The museum did not take the
GeoNames file that gives a language for each name, because the `robots.txt` of `download.geonames.org` disallows
every robot. Why not `en`: the table holds transliterations and names in many languages ("Alejandría"), and a wrong
language tag is a false statement to a screen reader. Reverse: the founder downloads `alternatenames/EG.zip` by hand
and the tool tags each spelling.

**D57 · River kilometres are counted for a place within 80 km of the channel; neighbours upstream and downstream
are given within 15 km.** The line of neighbours is made of the better-known places (importance 1 or 2) on the same
branch; the main stem goes on into the Rosetta branch. Why: a village 60 km from the Nile has no neighbour "upstream"
in any sense a visitor would use.

**D58 · The hieroglyph font has `font-display: block` and its own stylesheet.** The family "Museum Hieroglyphs" is
40 subsets; `/assets/hiero.css` is linked only on a page that has hieroglyphs (`class="hiero`). The other faces of
the museum keep `swap` (`03-design-system.md`). Why: the place of each sign in a group is computed for this font
only. With a system font the signs of some groups overlap and the signs of a right-to-left line are not turned, so
a moment with no signs is better than a moment with wrong ones (`05-hieroglyphs.md`, section 7.6). This records what
the hieroglyph set (pull request 16) built.

## Search (added with Set 6)

**D59 · The names index is the museum's own: small JSON files by the beginning of a key, read by two script files of
17 KB together.** No search service and no library. Why: the first question of a visitor is a name, in English or in Arabic,
and a ready-made index (Pagefind) does not know that "كفرأبوسعد" and "كفر أبو سعد" are one name, or that "Mansoura"
and "Mansurah" are. The build and the page run the same file (`site/scripts/search-keys.js`), so a name is cut into
keys in one way only, and the check looks every name up with the code of the page. Cost: 5,600 small files. Reverse:
delete `site/lib/search.ts` and the script; the A–Z lists stay.

**D60 · A word that more than 500 names have keeps only its 500 best-known names in the index.** "Izbat" alone
cannot list 5,000 hamlets on a phone. Each of them is still found by its whole name or by its other word. The page
says that there are more.

**D61 · A similar spelling is offered, never mixed in.** Records found by the skeleton of a word are under their own
heading, after the records with a name that the visitor typed. Why: a skeleton also joins names that are not the same
("Tantah" and "Tantawi"), and the visitor must see which is which.

**D62 · The atlas loads its points in three steps of detail.** The best-known points come at the start; a reach
file comes when the map is near; a cell file of 0.25 degrees comes when the map is close. Why: the Delta alone has
about 9,000 points, and one file of them was 860 KB. Cost: 563 small cell files (24 December 2026). Reverse: write one file for each
reach again in `site/lib/atlas.ts`.

**D63 · The map software is served from the museum's own address.** Leaflet and PMTiles are copied from their
packages to `/assets/vendor/` by the build, and only the atlas page loads them. Why: no visitor is sent to another
company's server, and the content security policy stays "own origin only". Cost: two files to update by hand when a
new version is wanted (the version is pinned in `package.json`).

**D64 · The points of the atlas are drawn on a canvas, and a list after the map names them.** Why: 1,200 points as
elements of the page make a phone slow, and a point on a map is a small target. The list has links of full size.
Cost: the map itself is not the way in for a keyboard; the list is.

**D65 · Three kinds of place are told neutrally by a rule, not by hand.** A settlement in Sinai that Wikidata
records as Israeli is a former settlement, with one fixed sentence. A place that is known from the Bible is a "place
named in scripture": the page says that the point is the position that the source gives, and states no
identification as a fact. A name that Pleiades writes with a question mark carries a note of that doubt. Where
Wikidata does not say what a settlement was (Ofira, Sadot), the museum leaves it out and does not guess. Why: the
editorial frame of the brief asks for labelled perspectives and no verdict, and the first version showed these
places as plain settlements of Egypt today (`08-places.md`, section 8). Reversible: the rules are a few lines of
`tools/ingest/places.ts` and the entries of `schema/place-notes.json`.

**D66 · Markaz Esna and Markaz Armant belong to the Luxor Governorate.** The administrative list that the museum
uses has both under Qena. Wikidata has both in the Luxor Governorate, which it dates from 2009. The museum follows
Wikidata here, by a hand rule with a note on each page. Why: the list is older than the governorate, and a visitor
from Esna looks under Luxor. The founder may know a newer official list; the rule is two entries of
`schema/place-notes.json`.

**D67 · Two entries are one place only on evidence of the name and of the distance; in doubt both stay.** The rules
are in `08-places.md`, section 3. The like-name rules (the same consonants in a Latin spelling, the same Arabic name
but for the article, one letter of difference) hold only at short range: 300 m, 500 m, 1 km or 3 km by rule. In doubt
two entries stay two records each. (Made stricter by D120, D121, D122 and D126; the count of pairs that stood here was
wrong, see `08-places.md`, section 11.) Why: a wrong join deletes a village from the museum, and a visitor cannot see
that; a double page is a smaller harm, and a later source (the census gazetteers) can settle it.

**D68 · (Replaced by D123.) Where the point and the statement of Wikidata name two governorates, the statement stands
within 10 km and the point beyond.** A rough point or a rough polygon edge explains a small gap; a wide gap is an
error in the point or in the statement, and the record then keeps its point with the flag `rough-position`. Why: the
district polygons put parts of Cairo in Qalyubia and the Valley of the Kings in the Qena desert.

**D69 · The source of a computed relation and of a point is named.** A `located_in` that the museum computed from a
point with the district polygons cites geoBoundaries, with `by: "position"`. The index of the source of a point is
`x.gs` where it is not the first source; the index of the source of a description that is the source's own text is
`x.ds`, and the page credits that source under its licence. Why: the brief asks that every fact cites its source,
and the first version cited the administrative list for a district that the museum had computed.

**D70 · The data files have a rule for one share-alike licence, the ODbL; another one stops the build.** The
descriptions and summaries of the records that islam.museum keeps are its text, under CC BY-SA 4.0; the data index
says so and counts those records in each file (`im_text`). Why: the first version would have filed a record from a
CC BY-SA dataset under "credit only", without a word.

The decisions D119 to D130 come from the second independent review of the place records (24 December 2026). Each rule is
in `tools/ingest/places.ts`, and the numbers are in `08-places.md`.

(Numbers D71 to D118 belong to sets that were made at the same time on other branches.)

**D119 · A point beyond a land border of Egypt gets no unit of Egypt from the museum.** Only a statement of the source
that names a unit of the list places such a record. Where Wikidata names two or more countries of today for an
entity, Egypt among them, a note on the page names them as Wikidata does. Why: the tool gave the nearest district to
wadis in Israel and to mountains in Sudan. A computed unit there is a claim about a border, and the museum makes
none.

**D120 · When two entries both have an Arabic name, the Arabic names decide whether they are one place.** The
consonants of the Latin spelling decide only when one of the two has no Arabic name. A number is a part of a name. An
Arabic name of GeoNames that does not spell the Latin name of its own row does not count. One exception: the same
Latin spelling letter for letter, in one district, within 1 km. Why: Latin consonants cannot tell "Umar" from "Amr".
Cost: a village whose two sources differ by one Arabic letter has two pages; D127 links them.

**D121 · An identifier or another name that Wikidata states joins two entries only at a short distance.** 10 km for a
GeoNames or a Pleiades identifier, 2 km for an alias that names a unit. Why: Wikidata gives the Hermopolis of the
Delta the GeoNames row of a village in Minya, 358 km away, and gives a quarter the name of its neighbour as an alias.

**D122 · A record holds one entity of Wikidata.** Two entities are two subjects with their own articles. The one
exception is a village that Wikidata has twice: the names, the articles and the points (2 km) must all allow it.

**D123 · Where the point and the statement of Wikidata do not agree, the statement places the record within 50 km, and
beyond that the point is not used.** For two districts of one governorate the limit is 10 km, and beyond it the record
names the governorate only. The page then says that the point is doubtful (`doubtful-position`). Replaces D68. Why: a
person wrote the statement about this place; the point is often rounded, copied from another place, or read against a
district polygon that is wrong at its edge.

**D124 · A wide land lies in no one unit.** The museum computes no unit for a desert, a region, a river or a canal, nor
for a lake, a depression, a plain or a peninsula of 100 km² or more. It names only the units that the source names.
The limit of 100 km² is the museum's choice.

**D125 · The city of the list is the city of Wikidata with its name in the same governorate, up to 50 km away.** Only
for a unit named "مدينة …", or when Wikidata states the district of the unit or "capital of" it. The record shows the
point of Wikidata. Why: the list gives a city in the desert the middle of its district (Dahab, 27 km).

**D126 · Within 300 m two entries with a like name are one place, also across the border of a district.** Two consonants
are enough there. D120 still holds, and an ancient site stays apart from its town. Why: the line of a district polygon
is not exact to 300 m, and it cut villages in two.

**D127 · Two places with a like name near each other are linked, not joined.** The relation `namesake_near` is computed
from the two points and says so. Why: the museum does not know whether they are one place or two, and the visitor of
one page should know of the other. Reversible: the relation is one block of the tool and one row of
`schema/predicates.json`.

**D128 · A node of OpenStreetMap whose name is a number, a code or "Unknown" is not a place of the museum.** Why: "73"
is a mark on a map of plots; nobody looks for it by that name.

**D129 · A note that the list writes into a name is not a part of the name.** The label and the Arabic name are the name
alone; the page shows the words of the list beside it. Why: a visitor looks for "نشا", not for "نشا_تشمل كفر البشابشة".

**D130 · No published id is lost: a former id is an alias of another record.** It leads to the record of the same place,
or, for an entry that is left out for good, to the unit that it lay in. Where that unit would be a claim (a wadi beyond
the border), a hand rule names a neutral record (`heir` in `schema/place-notes.json`). The tool stops when an id would
be lost. Why: the architecture promises that an id is permanent, and 169 published addresses had been about to lead
nowhere. Cost: the address of a node named "73" leads to a district page that does not speak of it.

## Chapters from 639 CE (Set 6, second part)

**D186 · From the Arab conquest on, a chapter starts from the Arabic histories, and it tells the dead of every side.**
Why: the founder's frame starts from Sunni sources, and the library holds them; the first text of chapters 13 to 26
rested mostly on English authors of 1890 to 1910. The review also found pages that told of a killing while the
chapter spoke of "unrest". Now each account names who did what, who suffered and who reports it, and "How we know"
says which books were read and from which side they were written. Cost: the Arabic text is scanned text and is read
more slowly; an Arabic chronicler has a side too, and the chapter must say so.

**D187 · What no source in the library tells stays open, and the chapter says so.** Why: the affair of Denshawai (1906)
and the revolution of 1919 are well known, but no page in the index told of them when chapter 26 was written. A
sentence from memory could not be checked. Cost: a visible gap until the documents of the twentieth century are read.

## The history of the villages (Set 7, second part)

**D188 · The history of a village is data in its record: `old` names with their witnesses, `x.units`, `x.origin`; a
template writes the sentences.** Why: the founder asks that a visitor finds what a village belonged to in each period.
As data, each fact carries its page, the search finds the village by its older name, and one correction of the
wording reaches all pages. Set aside: a written summary for each village (nobody can check 3,753 texts), and
relations between places (a province of 1477 is no place of the museum). Cost: the sentences are plain and alike.

**D189 · A fact of a machine-read book stands only when two readings of the page agree, and an older name needs a
second sign besides.** The second sign is the same name elsewhere in the book or in the list of places, or a
comparison with the picture of the page. Why: in the first sample 4 of about 52 older names were wrong, and in both
readings alike. Cost: real facts are left out (`08-places.md` 12d gives the numbers).

**D190 · An entry goes to a place only by name and district, and only when one place fits.** Two villages of one name
in one markaz are both left out. The seat of a district is the city of that name. Why: a history on the wrong
village is worse than none. Cost: 517 of 4,270 entries have no place.

**D191 · A date of the Hijra is shown with both years of the common era that it touches, by the calendar.** Ramzi
gives 883 AH, the date of al-Tuhfa al-Saniyya, as 1477; the calendar gives April 1478 to March 1479, and the page says
"883 AH, 1478-1479". A book without a year of its own has the year in which its author died, and the page says that.
Why: one rule for all witnesses, and no year that a visitor can prove wrong. Cost: the page differs from the title
that modern authors give the register ("of 1477").

**D192 · A fact stands under the chapter that holds its year; where two chapters meet, under the one that begins.**
Why: 923 AH and 1882 are both an end and a beginning, and a register of the new rulers belongs to them. Cost: a
witness of the first months of a year can stand under the later chapter.

**D193 · The page says that a machine read the book, and leads to the page of the scan.** Why: 3,753 entries cannot
be read by hand, and the visitor can check their own village in one step. The address names the file of the item
(`10-library-and-citations.md`, section 1). Cost: a line of doubt on every such page.

**D194 · The numbers of the register of 883 AH are "land" and "assessed for the tax", with the units of the register.**
The page gives feddans and army dinars and converts neither. Why: the register itself says that the assessed value is
not the yield, and the museum has no source for the size of its feddan. Cost: a visitor cannot compare the area with
the area of today.

**D195 · An entry that joins two villages keeps its own words.** The page shows the entry as the register writes it and
says that the numbers are for all of it. Why: the register gives no share for each. Cost: the same numbers stand on two
pages.

**D196 · A number of a census stands only when the printed sums prove it.** Men and women must make the sum of the row, and
the rows of a markaz its printed totals. Why: the scan of 1907 is poor, and single readings confuse 1 with 6 and 2 with 3;
two sums leave almost no room for a wrong figure. Cost: a row whose sum is wrong in the book itself is left out.

**D197 · The page gives the number of the line of the census, and says so where the line is not the village of today.** The
museum does not divide a number between two villages and does not estimate. Why: the census gives no share. Cost: the same
number can stand on two pages, and the numbers of 1897 and 1907 can be of different land.

**D198 · From Ali Mubarak's Khitat the museum takes the page, the province and the district, and no more.** The line of
the place leads to the page of the scan where the book tells of it. Why: an entry is a text of a few lines to twenty
pages about mosques, markets, families and crops, which a machine reading cannot give without mistakes; the page itself
is one click away. Cost: what the book tells stands in no record, so the search does not find it.
