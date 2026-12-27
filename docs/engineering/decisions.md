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

**D23 · Two search tiers: a names index for every record, Pagefind for prose.** (The second half is replaced by D176.) See `04`, 8. Set aside: Pagefind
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
second data file. Reverse: delete the shard and the 633 records leave; nothing else changes. (Corrected on 26 December 2026: the shard holds 443 records today, and
43 records of other sources have their Arabic name from OpenStreetMap. The data download has all 486 in its ODbL file. The licences page left the 43 out until this day.)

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

**D71 · One object record for each entry of a museum's catalogue that the museum places in Egypt.** The id is the
museum and the museum's own id. Each tool leaves out what is not an object of Egypt's history, and counts it by
reason: an entry whose culture or place is not Egypt, a modern replica, a cast, a forgery, and an entry with no
name or with nothing closer than the country and no date. The findspot becomes a `found_at` or `made_in` link only
when the words of the museum name one place record; else the words stay as a fact. Why: the museum brings the
objects home to their places, and a wrong link puts an object in the wrong village.

**D72 · A picture that the words of its record say shows a prophet or a Companion has a media record and no file.**
The page of the object shows a notice in the place of the picture, and a link to the holder. The flag comes from the
words of the record, so each run writes the flagged records and the words to a list for a person to read; a picture
whose record does not name what it shows is not found this way. Why: the rule of the brief, and a described object
is still part of the collection.

**D73 · The caption gives the exact licence where a licence has versions.** A picture under CC BY or CC BY-SA
carries the version as a fact ("CC BY 4.0") and the address of that version; the caption links to it. A picture
whose source does not give the version is not copied. Why: the licence asks for a link to itself, and the versions
differ.

**D74 · The pictures of a record that was a depiction of a prophet are never given to the page by another road.**
`figure()` tests the flag before it looks for a file, and a record with the flag never has `img`. The check
`licences` reports a flagged picture that has a file in a pack or that a record shows. Why: one test in one place
can be passed by; two cannot be passed by without a failing check.

**D75 · A name that more than 50 objects share is one entry of the search, and every object is found by its museum
number.** See `11-search.md`, section 3. Set aside: listing each of 4,162 amulets under "amulet" (the first run of
the check `search` showed that the 201st can never be found), and leaving the objects out of the search (a scholar
who has a number must find the object). The limit of 50 is for objects only: 77 hamlets named "Izbat al-Islah" are
77 different places, and each is listed with its district.

**D76 · A text that a model wrote says so on its page.** A prose file opens with a front part (`by:`, `written:`),
and the page ends the account with a line that names the model and the day and links to the method page. A file
without the front part stops the build. Why: the brief asks for the provenance of everything a model writes, and a
reader has the right to know who is speaking.

**D77 · A citation of prose links to the scanned page that the checker found.** The citation checker stores the
address of the page of the scan with each result; the page prints "volume 2, page 64 of the scan" and links there.
The page number is the leaf of the scan and the words say so. Why: "How do we know?" is answered best by the page
itself, and a printed page number that the index does not hold must not be claimed.

**D78 · Branches that stand on each other are joined by merges, not by rebases.** Several sets are in work at one
time, each on its own branch and worktree, and helpers commit to them. A rebase changes the ids of commits that
another worktree builds on. Why: one rebase of a stacked branch cost an hour of conflict work on 24 December 2026.

**D79 · An end date that cannot belong to its start is left out, and not repaired.** Wikidata gave "+0715" for
the end of the Twenty-second Dynasty, which began in 945 BCE, and "+1213" for the death of a vizier of the second
millennium BCE. The Wikidata tool tests each pair (`endCannotBe` in `tools/ingest/lib/chronology.ts`): a life
longer than 130 years or a dynasty longer than 1,000 years across the year 1 loses its end, and the run counts
it. The span is counted from the edges of a date that is not exact. Set aside: turning the sign (a guess, and a
museum that guesses a date invents it). A chapter writer found the first case while reading the record.

**D80 · A story is one text file, and the build makes its record.** `content/en/story/<slug>.md` holds the
title, the kind, the parts, the pictures and the places (`15-stories.md`). The record `story/<slug>` and its
`features` edges are made in memory at each build. Why: a story is prose with a few addresses in it; a writer
changes one file, and a second copy in `data/` could only fall out of step. The data files of the open data do
not hold stories. To reverse: write the records to a shard and take the hook out of `site/lib/store.ts`.

**D81 · The show is a page, not a mode of a script.** `/story/<slug>/show/` is plain HTML: one section for each
slide, as tall as the screen, and the page snaps from one to the next. A small script adds the keys, the count,
the timed advance and the theme switch. Why: every page is readable without JavaScript, a classroom computer
may block scripts, and a page has an address that a teacher can keep. Set aside: a slide library (weight, and
nothing without JavaScript), and a `?show=1` switch on the reading page (two layouts in one page, both worse).
The show is in the sitemap with an address of its own.

**D82 · A part has at most 120 words and a view at most 90; a longer one stops the build.** A slide is one
screen on a television across a room. A limit that is only in a guide is broken by the third story.

**D83 · Accounts that differ stand side by side under labels, and one account alone is refused.** `:: view
<label>` starts an account; the page prints the note that the museum gives no verdict. A part with a single
view stops the build. Why: the brief asks for labelled perspectives with their sources and no verdict, and a
form that makes the second account as easy to write as the first is the surest way to get both.

**D84 · A story never shows a picture that has a flag.** A picture of human remains has a veil on a record
page, where the visitor chooses to open it. A slide on a classroom screen gives no such choice, so the build
refuses the picture. A record flagged as a depiction of a prophet or of a Companion has no file at all (D72).

**D85 · The Qur'an is cited by the numbers of the sura and the verse, tested against a table, and linked to
islam.museum's reader.** `{cite:quran 12:21}` becomes the note "sura 12 (Yusuf), verse 21" with a link to
`https://islam.museum/en/words/quran/12/#v21`. The table of the 114 suras (`schema/quran-suras.json`) is read
from islam.museum's sura records by `tools/ingest/quran-suras.py`; the build and the citation checker refuse a
verse that does not exist. No text of a verse is in this repository. Why: the brief allows Qur'an text only from
a frozen source, never typed; islam.museum has that source and a reader, so this museum links and prints
nothing. Set aside: copying the frozen text here (a second copy to keep true), and a free locator without a
test (a wrong number would go live unseen).

## The calendar (added with Set 8)

The rules of the calendar pages and their numbers are in `14-calendar.md`.

### D86 · The addresses of the calendar stay as the first form made them

A year is at `/year/1952/` and `/year/664-bce/`, a century at `/century/15/` and `/century/15-bce/`, a day at
`/day/07-23/`. The whole list of one group is below its page: `/century/15/people/`, `/year/1952/people/2/`. New
addresses: `/time/rulers/`, `/time/today/`, `/surprise/`. Why: an address never changes, and the search script and
`llms.txt` already name the year and the day. The ending `-bce` is legal in an address and a person can read it. Set
aside: a minus sign (`/century/-15/`), which is easy to lose in a copy. Reverse: no; an address that changes
needs a redirect.

### D87 · A year page takes a date only to the year, the month or the day

A date with the precision "about", decade, century or millennium is never on a year page. A date that does not
say its precision is not taken as exact (no record has such a date today). Why: a year page says "in this year",
and "about 1250" does not say that. The century page lists the coarser dates, each in words with its precision.
A date to the millennium names no century and is on no calendar page. Reverse: the sets `EXACT` and `TO_CENTURY`
of `site/lib/calendar.ts`.

### D88 · The two dates of an object or a work are one statement, not two moments

"664 to 525 BCE" on an object means "made in some year of this span". Such an object is on no year page. It is on
a century page only when the span is 100 years or shorter; then every century that the span touches lists it. An
object with one year ("1868"), or with a first date only, is on the page of that year. Why: the first form of the
year pages listed 23,673 objects under the first year of their span, as if each was made in that year. Set aside:
every century that a long span touches (an object of "664 to 30 BCE" would stand in seven centuries and say
little in each; the chapter pages list it). Reverse: `SPAN_CLASSES` and `SPAN_MAX`.

### D89 · A person is listed in the century of birth and in the century of death

The centuries between them do not list the person. "Active" is not done: 53 people have a fact `active`, and the
fact gives a year with no precision, so the museum cannot say which century it names. A person who held an office
of rule with years is in the list of rulers of the century. Reverse: `centuriesOf`.

### D90 · A state, an event, a group and a monument are listed in every century from the first date to the second

Their two dates are a beginning and an end, so the record belongs to each century between them. A record with a
wrong date in the source is then visible on many pages (the Twenty-second Dynasty has an end in 715 CE in its
source). The museum shows what the record says and reports the record. Reverse: `centuriesOf`.

### D91 · A date after the year of the build gets no calendar page

The build prints each such record. Why: two objects have a first date of 2300 and of 2500, where the text of the
source means a year BCE. The first form made the pages "2300" and "2500" and the 23rd and 25th centuries for
them. The record pages still show the date; the cause is in the ingest of the object dates and is not repaired
here.
Reverse: the argument `lastYear` of `calendarOf`.

### D92 · Beside a record the calendar writes the dates of the record, in the words of its own page

The first form wrote "made", "built or founded", "began" and "ended". No record says these words: the start of
a monument record can be a foundation, a building or a first mention. The calendar now writes "born … , died …"
for a person and "… to …" or "until …" for all other records, with the precision of each date. Reverse:
`whenWords`.

### D93 · A Julian date stays under its own day, and the neighbours of a day are the nearest days with a record

The museum does not convert a date: the day page lists the record under the day and month that the record gives,
and the words "Julian calendar" stand beside that date. All 366 days have a page. The links "before" and "after"
lead to the nearest day that has a record; in a full build that is the next day, because every day has a record.

### D94 · The museum reads who ruled from three statements of a record, with the words in `schema/rulers.json`

(1) An office of rule: a relation `held_office` to one of three office records (Sultan, King, President of
Egypt), or an `office` fact with a label that names Egypt or a pharaoh. (2) A relation `ruler_of` to a listed
state. (3) A word of rule ("sovereign", "monarch", "caliph") beside the membership of a ruling house; such a row
has no years. A label that names no country ("king", "wali", "sultan") counts only for a member of a ruling house.
A row with no years is left out when the person's own description has a word of doubt ("consort", "prince",
"nomarch"). Two statements are on a list of exclusions with the reason. Why: no record has a kind "ruler", and
the family alone is not rule (the records of members of the Ayyubid family describe emirs of Hama and of
Damascus). Set aside: the
relation `successor_of` (sources use it also for offices that are not rule); a list of rulers typed by hand (that
is memory, and the rule is "never from memory"). The generator holds none of these words: the file belongs to the
country. Reverse: edit the file; a test compares each office id with the label of its record.

### D95 · A ruler stands under each chapter in which the rule has a year, and a gap is said in words

A row with years stands under every chapter in whose own years it has a year; a rule that goes on from one
chapter into the next is in both. A row with no years goes to the chapter of its numbered dynasty, or else to the
chapter of the person. A gap is a run of whole years, of the years that are the chapter's
own, that no row with years covers. The list begins with the first row that has years: the years before it are
no gap. A chapter with no row that has years shows no gap rows; it says that the records give no years, or that
the museum has no record of its rulers. Why: the brief asks that a gap is shown honestly and never filled from
memory. A gap means that a record is missing; the page says so. Set aside: a row only under the chapter of its
first year (the Khedivate then had no row, though a record gives its khedive from 1863 to 1879).

### D96 · "Today" and "Surprise me" go on by a script of a few lines, and are lists without it

`/time/today/` reads the date from the clock of the device and goes to that day; `/surprise/` goes to one link of
its own list, chosen by chance. Both use `location.replace`, so that the Back button leaves them. Nothing is
stored or sent. Without scripts the pages show the twelve months and the list. The list for "Surprise me" holds
the records of the first importance that have a picture that the museum may show; today these are objects only,
because no other class has pictures. Cost: with scripts a visitor cannot read the list at `/surprise/`.

### D97 · A page shows the first records of a group, and a long group has its own list

A century page shows 24 records of each group, a year page 48, a day page 300, chosen by importance. Where a
century or a year has more, the page says how many and links to the whole list, 100 on a page. A day page has
no such list: it says how many records it shows, and no day has more than 300 in one group today. Why: the page
limit is 200 KB, and the 20th century has thousands of people.

### D98 · A date on a record page links to the page of its year or of its century

An exact date links to the year page, a coarser date to the century page, each only where the page exists. An
object or a work with a span of years gets the link of a century only where that century lists it. The change in
`site/templates/record.ts` is one import and one call.

### D151 · A statement of an office of rule is a relation to a record of the office, with the years of the statement

The stored Wikidata gives rule as "position held" (P39) or "noble title" (P97) with a first and a last date. The
Wikidata tool wrote such a statement as a relation only where the office was a record, and as a fact only where the
label of the office was in the harvest of labels. "pharaoh" (Q37110) was neither: its entity is in the stored file
with a type that the table does not map. 833 statements of P39 (347 with a date) and 928 of P97 (363 with a date)
were lost on records of this tool. Now `schema/rulers.json` lists fourteen offices of rule with their Wikidata ids,
the tool makes a record of each (class `topic`, kind `office`) with the id that the file gives, and a statement of
one of them is a relation `held_office` with the qualifiers of `14-calendar.md`, section 3. Nine of the fourteen
entities are not in the stored file: their records hold the label and the description of the harvest of labels
and no more. Why a record and a relation: the calendar already reads `held_office`; the office gets a page that
lists its holders; the graph reads `from` and `to`. Set aside: a fact with the years in `at` (it has no place for
"about", for a date to the century, or for the jurisdiction); a general repair of the lost label (the same gap
loses 25,118 statements of all properties, 11,206 of them "languages spoken": that is a change of every person
record and needs its own review). Reverse: take an office off the list and run the two tools; the record of the
office goes, and the statements are facts or nothing again.

### D152 · A person that islam.museum keeps gets the statements of rule of Wikidata as relations with their own source

The Wikidata tool writes no record for an entity that islam.museum keeps, so ten of the fifteen well-known rulers
(Amr ibn al-As to Abdel Fattah el-Sisi) had no office at all: 197 statements of P39 on such people were unread. The
islam.museum tool now reads the stored entity that has the Wikidata id of its record, and appends the statements
of rule, and only those, as `held_office` and `successor_of`. Each points to a new entry of `src`
(`source/wikidata`, the id of the entity, the month of the harvest). The label, the description, the names, the
dates, the facts and the relations of islam.museum are the same bytes as before (compared for all 907 records).
The join is the Wikidata id on islam.museum's record, the rule by which the Wikidata tool leaves the entity out.
A join by name is not made. Where the years of life of the record and of the entity contradict (both give a
year of death or of birth, and no pair agrees within ten years), nothing is added and no relation points to that
record through that id; the run prints each case. Three records are such: `person/al-qaid-fadl-ibn-salih` (died
1009; the id is that of an Abbasid governor who died in 789), `person/al-qayati` (died 1446; the entity died in
1927) and `person/muhammad-subay-al-dhahabi` (1920 against 1942). Set aside: a relation from the office record
to the person (it needs a new predicate and a second reading in the calendar); a second record for the same
person. Cost: the islam.museum tool reads the stored Wikidata, and it finds a person of the Wikidata tool by the
records of the last run, so on an empty `data/` it must run once more after the Wikidata tool.

### D153 · The dates of a rule are never sharper than the source

A date to the year, the month or the day gives the year (`from`, `to`). A date to the decade, the century or the
millennium is kept as a date with its precision (`fromd`, `tod`) and gives no year: Merneith has "the 2960s BCE",
Iry-Hor "the 32nd century BCE", and both stand with the rows that have no years. A statement with the qualifier
P1480 is marked `circa`, and the page writes "about" before each year. A statement with one side gives one side
("from 2014", "until 1545 BCE"). A statement with no date gives a row with no years: Hussein Kamel and Fuad I are
"Sultan of Egypt" with no years, though the description of each record names the years. No year is taken from a
description, from a neighbour or from memory. Two statements that disagree are both kept (Saladin is Sultan of
Egypt from 1169 and from 1174). Before this change the tool wrote the year of a date of any precision, so three
relations of other offices had a year that the source does not give; they have `fromd` or `tod` now. Not
verified: the label of the value Q5727902 of P1480. Neither the property nor the value has a label in the
harvest. The file says "circa" and says that it is not checked; a test compares the label on the day the
harvest holds it. The qualifier marks 17 statements "pharaoh" with a date, 14 of them on records of this tool.

### D154 · Which offices are rule over Egypt, and three rules for the ones that are not always so

The list of `schema/rulers.json` holds the offices whose label or description names Egypt or its ruler, and
"Amir" and "Fatimid Caliph" with a rule each. "Amir" counts only where the statement names the Tulunid dynasty
or the Ikhshidid dynasty as its jurisdiction (9 of 39 statements; the others name Baalbek, Homs, Yemen and
other places). "Fatimid Caliph" counts for the years of the chapter of the Fatimids: al-Mu'izz has the office from
953 to 975 and the page counts 969 to 975; the three caliphs before him are not listed, by the office or by the
word "caliph" that listed them before. "pharaoh" with no date is not listed where the description of the record
has a word of doubt: the source gives it so to 41 people whose descriptions name a queen consort, a prince, a
nomarch, a high priest, an architect, a vizier, a treasurer, a regent or a king of Nubia. Ten words were added to
`doubt` for this. A caliph of the Abbasid or the Umayyad caliphate is not listed by the title: the brief asks for
it, and the source has 98 statements of a governor of Egypt for one of the three caliphates, which are listed. Set aside: "King of
Kings" and "king of Macedonia" (the Persian kings and Alexander have the statement "pharaoh" as well); "regent",
"viceroy" and "mitregent". Reverse: edit the file.

### D155 · "Replaces" and "replaced by" become `successor_of` only on a statement of rule

The qualifiers P1365 and P1366 stand on statements of every office. Only those of a statement of rule are carried
over, with the qualifier `office`. "Replaced by" on the record of the earlier person is written on the record of
the later one, which then names the earlier entity as a source of its own. The rulers page still does not read
`successor_of` (D94): the order of the page is the order of the years. The relation gives the links
"earlier" and "later" of a record page, and it gives a chapter to 13 people who had none.

### D156 · An office that lasted through more than one chapter gives its holder no chapter

The store passes a chapter along `held_office` to a record that has none. The record `topic/pharaoh` has the
dates 3150 BCE to 30 BCE and the chapter "Before writing"; with the new relations it moved 92 people there, 64 of
them out of the chapter of their dynasty. The store now skips an office whose first and last date lie in two
chapters. A comparison of the chapter of all 115,331 records before and after shows 13 changes, all from no
chapter to the chapter of a predecessor. A pharaoh with no date and no dynasty has no chapter and stands at the
end of the rulers page (27 rows).

### D157 · The compact file keeps the jurisdiction and the mark of an approximate date, and a tool refuses an older file

`wikidata-compact.ts` keeps two more qualifiers: P1001 (on 190 statements of P39) and P1480 (all its values, as a
list where there are two). It writes `compact.meta.json` with the qualifiers that it kept, and the two tools that
read statements of rule stop with a message when a qualifier is missing. Why: without the check a run on the
old file would write every "Amir" as no ruler and every approximate year as exact, with no error. The new file
differs from the old one in 1,305 of 135,762 lines, and in nothing when the two qualifiers are taken out. The
harvested entities were read again from the disk; nothing was fetched.

### D158 · The page of a person shows the offices with their years, and a gap after an open rule says so

A relation showed on a record page as a card with no years, so the years of an office were visible only on the
rulers page. The fact rows now hold "Offices, with the years in the record": each office with a date, the words
of the date, and the mark of the source of that statement. On a record of islam.museum this is where the reader
sees that the years come from Wikidata. A rule with a first year and no last year covers one year, as before; the
gap after it now says that the record gives no last year (D95 stands for all other gaps). Set aside:
reading an open rule as a rule until today. The record does not say it.

### D159 · A reign can take its years from an object of a museum or from a book, in a table with the words of the source

Wikidata gives no years for most kings before the New Kingdom, nor for Fuad I or Hussein Kamel. The Metropolitan
Museum prints the reign on its objects, and the Encyclopaedia of Islam has the later rulers. `reigns` in
`schema/rulers.json` has one row for each, with the office, the years, the place in the source and its words. The
relation has that source and not Wikidata. A row stops the ingest when Wikidata gives years itself. `instead` is
for the two kings (Djedefre, Khafra) whom Wikidata puts before their father, because its years come from another
chronology. Userkaf stays without years: his years at the Metropolitan Museum put him after Sahure, whose years come
from Wikidata. Set aside: one chronology for all kings. The sources differ, and the museum shows what each one says.

### D160 · The emperors and the sultans who ruled Egypt from outside are rulers, for the years in which they held it

Before, the page said "no record" for most of four centuries of Roman rule and nearly three of Ottoman rule. The offices
"Roman emperor", "Byzantine emperor" and "sultan of the Ottoman Empire" count now for the years that `years` gives.
Set aside: all the prefects and the beylerbeys (75 and 126 are known and not in the museum); the page has a limit of
200,000 bytes. One change to D158: where the source gives no end of an office and no death, and the holder was
born less than a hundred years ago, the years up to this one are no gap. The row still prints only the first year.

### D161 · The page of a ruler leads to the ruler before and to the ruler after

"Earlier" and "later" were the people with the nearest dates of life. For the holders of an office of rule they are
the rulers before and after (`site/lib/succession.ts`), from the same table and the same reading as the page of the
rulers. The person that the source names as predecessor comes first, then the same office, then a rule whose years
touch.

### D162 · The chapter of a person who held an office is the chapter of the office

A person stood in the chapter of the date of death or of birth: a minister of the 1930s stood under the Republic. The
ingest now takes the chapter with the most years in office, for every office with years; a member of a numbered dynasty
takes the chapter of the dynasty. The rulers page puts the numbered dynasties under their chapters in the same way.

### D163 · Repairs of single records stand in one table with their evidence, and a row that finds nothing stops the run

`schema/record-fixes.json` holds the repairs that no rule can make: statements left out, labels, descriptions, dates
and relations from a page of a book, joins of two records, and the ids that a join took away. A fault that many records
share gets a rule in the ingest and no row. Each row has the label of the entity, which the tool compares. `texts`
changes words of islam.museum in this museum only ("Ubaydid" is "Fatimid" here); the list goes to the founder, who
decides whether islam.museum changes too.

### D164 · A living person of public life has the office and the dates, and a name in dispute gets the plain one

A record of a living politician shows the first sentence of its text and no summary, and a sentence that judges is left
out. `labels` gives an event a plain name where the name in the source takes a side; the name in the source stays among
the names, and the id does not change.

### D165 · An entity that the harvest lacks is fetched by a list, and the list says why

`schema/wikidata-more.json` names the entities that a record needs and that the harvest does not hold in full, with the
reason. `tools/ingest/wikidata-more.ts` reads them from the Wikidata API into the work folder and stops when a label is
not the one in the list. The ingest reads no network. Set aside: a wider harvest, which would bring thousands of
entities that nobody asked for.

### D166 · A text names the present id of a record

A join or a rename leaves an alias, and the site sends the old address on. A story that names the old id stopped the
build. `tools/ingest/content-ids.ts` puts the present id into `content/`, `schema/` and `site/config/`. It runs after an
ingest or a merge that joined records. The Wikidata tool stops when a
record that it would leave out is named in a text of `content/` or in `schema/search-guides.json`, so that a person
decides: the text or the record.

### D167 · A record is in the museum when one line says what it has to do with Egypt

The harvest held every event that names the Mediterranean Sea and every person who died on it: the Franco-Dutch War, the
Punic Wars, 165 politicians of Syria. An event, a person, a topic, a group or a work of the Wikidata tool now keeps its
record only when a word of its name or description, a statement, or a close link to such a record names Egypt, an
Egyptian place, state or office (`tools/ingest/lib/belong.ts`, `schema/belong.json`; `04-architecture.md`, section 5b).
A citizenship of the United Arab Republic alone, 1958 to 1961, is no tie for a Syrian, and a citizenship of the Kingdom or the
Republic of Egypt alone is none for a person of the Sudan (18 poets, singers and politicians of Omdurman and Khartoum left on
24 December 2026; who was born, died, studied or worked in Egypt stays). `keep` holds the 21 entities that
a person kept against the rule, each with a page of a book or with the text of the museum that needs it. The whole list
of what the rule drops was read before it was used, and each id that went stands in `schema/former.json`. The same
rule says what may be of the first importance: a thing that is itself in Egypt or of Egypt; an accident never is.

Our choice, and open to change: Lady Strangford, Operation Tiger, the Aterian, Latifi, Umayyad
architecture and the Dom people have a tie that a reader could argue for, and they are left out. So are Tony Fasson and
Colin Grazier, who died taking the code books out of the submarine U-559 off Port Said on 30 October 1942: they come
back when the museum has a record of that event.

Added on 24 December 2026, after a reader found bankers of Jakarta and 74 people without a word on Egypt:

- The records of islam.museum came by a search for the letters "مصر", which also stand in "مصرفي" (banker). Now the word must stand
  alone, or a record that names Egypt must be one close step away (`tools/ingest/lib/names-egypt.ts`, `out_im` in
  `schema/belong.json`). 82 records went, and 32 sources that only they cited.
- Family and teachers carry the tie over only from a person who is of Egypt by birth, death, home, state or office.
- A person who came from another country, or ruled Egypt from one, gets one line with its source, "In Egypt"
  (`schema/ties.json`, `tools/ingest/lib/ties.ts`): "He heard hadith in Alexandria from al-Silafi."

Code and tests: `tests/egypt-tie.test.ts`.

### D168 · The states are a list that a person wrote, and a new one stops the ingest

Wikidata types as a state what a book calls a period, a dynasty, a chapter or a policy; "Roman Egypt" had two records and
the Fatimids four. `schema/states.json` names each state of the museum: the line of the states that ruled Egypt, from
the first kings to the Arab Republic, the numbered dynasties, the names of eras, and the states abroad with what ties
each to Egypt. An entity that Wikidata types as a state and that is not on the list stops the run. Set aside: a rule
by type, which gave the two and the four.

### D169 · A subject that the harvest lacks can come from a book

The opening of the Suez Canal, the building of the High Dam and the Arab Republic of Egypt had no entity in the stored
harvest, or one without a date. `schema/book-records.json` holds such records with a page for every fact, and
`base` writes them into `data/<class>/books-00.jsonl`. It is for a few well-known subjects, not a second way to
write records.

### D170 · A statement about an entity without a record is told as a fact

Wikidata says of 341 people only that they were citizens of Egypt, and of others that they were born, died or worked at a place
that is no record here. The ingest dropped such a statement without a word, so 721 people had a page that did not say what they
have to do with Egypt. Now the statement stands on the page as a fact, in the words of the source. Set aside: a record for every
such entity. It would have been thousands of empty pages.

### D260 · An occupation, an office, a title and a genre are printed only when a reader has read the value

Wikidata links these statements to any item. King Menkaure held the office "onychomycosis", which is a nail disease.
`schema/values.json` lists the values that were read: `known`, `out` with a reason, and `as` for a value that gets another word. A
value on no list stops the ingest. The checks `values` and `rawtext` read the finished records. A genre that says what a film
shows, or judges it, is not printed (`isNoGenre`). Cost: each new harvest asks somebody to read its new values.
Code: `tools/ingest/lib/values.ts`, `tools/check/words.ts`; `tests/values.test.ts`.

### D261 · Two people who did not live at one time are not tied to each other

The check `lives` compares the years of a child and a parent, of a husband and a wife, of a pupil and a teacher, and of a person and
an event. One of the statements of the source is wrong in each case that it finds. The weaker one is left out by a row of
`schema/record-fixes.json`, with the reason. The check reads only dates that are known to the year.

### D262 · A bare Hijri year in a text of islam.museum gets "AH"

"Killed in 650" is a year of the Hijra in many texts of islam.museum. On a page of this museum a reader takes it for a year of the
common era. The ingest writes "AH" after a year in two cases: a Hijri month stands before it, or it fits the dates of the record
only as a Hijri year. A count, a page number, a citation and a year that fits both ways stay as they are. The words of
islam.museum do not change otherwise. A year that the rule cannot decide gets its sign by a row in `texts` of
`schema/record-fixes.json`, after somebody has read the sentence (46 rows on 24 December 2026).
Code: `tools/ingest/lib/hijri-text.ts`; `tests/hijri-text.test.ts`.

### D263 · The owner of a numbered tomb can come from the category of its pictures, or from a book

Wikidata calls most tombs of Thebes by their number alone. Its link to the category of the pictures often has the name: "Tomb of
Piay TT263". The ingest takes that name when the number is the same (`tools/ingest/lib/tomb-name.ts`). For KV10, KV1, KV18 and KV38
the burial is a relation with a page of a book. Tombs whose owner is disputed (KV55, KV42, KV39) stay a number.

### D264 · The page of the states shows the states that held Egypt

`/time/states/` once listed World War I, an article on the policies of Ali and the Kingdom of Sicily. The records that are no
states went to their own kind or out (D168). The neighbours, allies and opponents of Egypt keep their pages, and have a list of
their own under `/time/states/neighbours/`. `schema/state-neighbours.json` names them by hand. A state that held a part of Egypt, or
held it for a few years, is on the first page.

### D265 · The office "pharaoh" without a year needs a person whom the source calls a ruler

Wikidata gives the office "pharaoh" to queens, princes, viziers and an architect: Senenmut, Tiye, Rekhmire. The statement has no
year in these cases. The ingest leaves it out when the description of the same entity calls the person something else. An office
with a year stays, and so do the high priests of Amun who took the names of a king. Doubt: Arsinoe II loses the office by this
rule, and some scholars count her as a ruler.

### D266 · A subject that the museum asked for by name is not put out for being thin

The rules of the harvest leave out a person with no article and no office, and a building that is only a point on a map. They are
for the thousands that nobody chose. `schema/wikidata-more.json` holds subjects that somebody chose, with a reason, so these two
rules do not touch them. The hard block, the caution list and the question what the subject has to do with Egypt stay.

The fourth field of a row of `schema/wikidata-more.json` is the id that the record gets. An account is often written before its record is
made, and its file name is that id. The tool stops when another record has the id already. 33 of the 40 subjects of 24 December
2026 came in this way; `named` in `schema/wikidata-types.json` gives the class where the type of the source does not say it.

The museum lacked the Egyptian pound, the khopesh, the cataracts of the Nile and Seshat, and no one knew: the type of the entity
was in no table, and the tool left it out without a word. `schema/gaps.json` is now the list of such subjects, each with its
record or with the reason why it has none; the ingest and the check `gaps` read it (docs/engineering/04-architecture.md, section
5c). Set aside: a class for every type of the harvest.
A type can cover the subjects of every country, and a person decides better which of them belongs here.

### D267 · The name of a prophet belongs to the prophet

`/person/moses/` was a bishop of Awsim. A person who is no prophet does not have a page whose whole title is a prophet's name: a
word from the source goes beside it, "Moses, bishop of Awsim", and the old address leads to the new one. The pages of the prophets
Yusuf, Ya'qub and Harun are the records of islam.museum, and those of Wikidata joined them. The mark that forbids a picture is
read from every statement of the source, also from one that the museum does not print: when "occupation: prophet of Islam" was
taken off the page, the mark went with it. No picture was shown. `tests/one-word-names.test.ts`, `tests/no-depiction.test.ts`.

### D268 · The title of an object can correct a date that is the year of a gift

The Smithsonian gives "1966" for a tetradrachm of 305 to 283 BCE. When the date of the source is after 1800, and the title ends with a
time more than 200 years before it, the title counts, and the fact "date" says what the field of the source holds. Pictures are left
out of the rule, because a photograph of an old temple is as young as it says. In a label that a tool built, the era stands once and
after the years: "Scarab, 1479–1425 BCE", not "Scarab, 1479–1425" or "-1000 (BCE)".
Code: `titleAgainstDate` in `tools/ingest/lib/object-date.ts`, `labelDate` in `tools/ingest/objects/lib.ts`; `tests/object-title-date.test.ts`.

### D269 · A join keeps the better line, and two sources that differ stand side by side

When a record of Pleiades joins one of Wikidata, the description that says more stays: "Temple" gives way to "The larger of the two
temples at Abu Simbel". When a second source gives another year of birth or death, the record keeps its year and gets a note with
the other year and its source (`notes` in `schema/record-fixes.json`). A year is replaced only when a page shows that it is wrong.

## The Writing hall (added with Set 8)

The signs and the names of rulers are described in `05-hieroglyphs.md`, sections 10 to 12.

### D99 · A sign record for each sign of the first Unicode block, from Unikemet alone

`data/sign/unicode-00.jsonl` has 1,072 records, one for each sign of U+13000 to U+1342F. The code, the
description, the function and the phonetic value are the fields `kEH_UniK`, `kEH_Desc`, `kEH_Func` and `kEH_FVal`
of Unikemet. The JSesh sign descriptions are not used. Why: the harvest folder of JSesh has no licence file and
its XML states no licence, and the brief allows them only with one. The source record of Unikemet said "public
domain"; it now says "Unicode License V3" (class `open-attribution`), because that is the licence in the file.
`05-hieroglyphs.md`, section 10.

### D100 · The names of the sign categories are not copied (replaced by D232)

A sign record has the letter of its category; the pages say "Category A". Why: in the harvest only the Unicode
code chart has the names of the categories, and its terms of use forbid a copy in a product. The list of signs
links to a source record for the chart, of the class `link-only`. `NamesList.txt` of the Unicode Character
Database probably has the same headings under the Unicode License V3; it is not in the harvest and was not read.

### D101 · The names of rulers are a derived file; an article joins exactly one person record

`tools/ingest/royal-names.ts` writes `derived/names/royal-00.jsonl`, and the generator reads it. The person
shards are not changed. An article joins a record only when its title is the English Wikipedia title of one
entity and that entity is the `ext.wikidata` of exactly one person record. 334 of 373 articles join; 39 do not,
and `derived/names/royal-report.json` lists them. Why: another tool owns the person shards, and a join by a like
name would put the names of one ruler on the page of another.

### D102 · The museum draws the cartouche and the serekh that the infobox template draws

The parameters `prenomen_hiero`, `nomen_hiero` and `horus_hiero` hold a code with no frame, because the template
of the infobox draws it. The tool adds the cartouche or the serekh when the code has none, and records it as
`frame`. The code that the page shows stays as the source gives it, and the plate says that the museum draws the
frame. Why: the brief asks for a cartouche where the source has one, and a visitor of the source sees one. The
statement about the template rests on the note in `tests/fixtures/hiero/test-set.json`; the template pages were
not read for this set.

### D103 · Every code of a name parameter is a spelling, and the kind follows the parameter

An older article has several `<hiero>` strings in one parameter. Each is shown as a spelling of that kind; the
same code twice is shown once. A string of `horus` that is also the value of a `horus_prefix` is the sign before
a Horus name and is left out. The museum does not move a name to another kind: the cartouche of Khufu is a
"Throne name" because the source has it under `prenomen`. Why: the museum shows what the source says, and a
rule that sorts names by their signs would be a guess.

### D104 · The name plate gives the reading of the source, and says so where there is none

The infoboxes of the English Wikipedia also hold the names as text: in English letters, in transliteration and in
translation. `tools/hiero/fetch-royal-readings.py` takes that text at the same revisions as the signs, and
`tools/ingest/lib/royal-readings.ts` tells the three apart. The text is free text, so the rule is strict: a field
whose lines cannot be told apart gives nothing, a line on doubt ("uncertain", "unknown") ends the reading, and a
second name in the same field is not mixed in. A name without a reading says so on the page. The counts are in
`derived/names/royal-report.json`. The first form of the plate had no reading at all, which the brief does not
allow ("with a Manuel de Codage transliteration and an English reading"); a reading from memory stays forbidden.

### D105 · The name plate stands at the end of the page header, and a long name shrinks to its column

The plate comes after the names in other languages, the years and the description. A cartouche does not break;
a name gets a class for the width of its widest part, and the stylesheet makes it smaller only where the column
is narrower. Why: one ruler has 16 spellings, and a plate before the years pushed them far down the page; a
cartouche of 10 em at full size is wider than a phone.

### D106 · All signs on one page; the rulers of a sign are a connection group

`/writing/signs/` has all 1,072 signs in 28 sections: about 150,000 bytes of HTML, under the limit of 200,000. A
section off the screen is not laid out, so its font file waits. The page of a sign lists the first 24 rulers in
the order of time, and a list page has the rest (N5 has 239). The rings of a name do not count as signs of the
name. `/writing/royal-names/` lists the 332 rulers with a plate; the brief did not ask for it. Why: a visitor
scans the sign list by eye, and 28 small pages would break that; the list of rulers gives the plates a door.

### D107 · The page check reads a language element to its matching closing tag

`pageProblems` in `tools/check/built.ts` took an element with `lang` to end at the first closing tag of its
name. The hieroglyph engine puts a span for each group and each sign inside the span with `lang`, so the check
reported every name plate. It now counts the opening and closing tags. An element that is never closed covers
nothing. Why: the check was wrong about nested elements; it is as strict as before for text outside them.

### D108 · The wordmark has a page in the book index, but not a dictionary page (replaced by D184)

The four signs I6, G17, X1, O49 stand in Budge, *A History of Egypt*, volume 5, page 165 of the scan. The
vocabulary of Budge's *Egyptian Reading Book*, page 624 of the scan, spells the name without G17. The index has
no hieroglyphic dictionary. The rule of `05-hieroglyphs.md`, section 5, asks for a dictionary page, so the
wordmark stays unpublished and the lead decides. Both pages were read as images.

### D109 · A record that must show no figure gets the codes of its names and no drawn sign

`royalPlate` shows text only for a person with the flag `prophet-depiction`. Why: the brief says that a name
plate that would show a figure shows text only. No person with names has the flag today.

### D110 · A sample build can name records

`node site/build.ts --sample 300 --with person/hatshepsut,sign/i6` adds the named records to the sample. Why: a
sample of the first records of each class had no ruler with a cartouche to look at.

### D111 · The converter warns of a small form only for a code of the WikiHiero table

`mdcToUnicode` warned "the small form … is written as the sign itself" for every phonetic code that ends in `s`:
185 warnings in the royal names, none true. It now warns only when the code is in the WikiHiero table as a small
form of a sign. Why: the names file records the warnings, and a false warning in a data file is a fault. The
text that the converter writes did not change.

## The Connections explorer (added with Set 10)

**D112 · The explorer keeps its state in the address and nowhere else.** `/connections/?id=…&to=…` is the whole
question. Sending the form goes to a new address. Why: a link to an answer can be shared, the back button works,
and the script needs no storage. Set aside: a view that changes in place with the History API (more code, and a
half-written answer on a slow line). To reverse: change `viewOf` and the last lines of `site/scripts/connections.js`.

**D113 · The drawing is small, and the lists are the content.** The drawing shows the record and up to 16 linked
records, one of each group in turn. It is hidden from screen readers and on narrow screens, and the lists under
it say everything it says. Why: a graph drawing of 150 links cannot be read, cannot be used with a keyboard, and
would need a layout library. Set aside: a force-directed drawing with zoom (weight, and no gain for a reader).

**D114 · The shortest way does not run through a museum.** The path question leaves out the link from an object
to its holder, as it leaves out chapters and reaches, unless the question names a museum or a library; the
weak links are used only when nothing else connects the two records, and the answer then says `shared`. Why:
the first answer for Hatshepsut and Cleopatra was "two objects in the Metropolitan Museum", which is true and
says nothing. Set aside: leaving `held_by` out of the graph (the museum's own page of connections needs it).
To reverse: remove `KEPT_TYPES` in `workers/graph/src/statements.js`.

## Honorifics

**D115 · The builder adds the honorifics, with the rule of islam.museum's interface.** No record and no prose
file holds a typed honorific. On each page the builder puts the sign ﷺ after the first mention of the Prophet
Muhammad ("the Prophet Muhammad", "the Prophet", "the Messenger of God") and the formula "(may God be pleased
with him)" or "(… with her)" after the first mention of each Companion. Headings, tables and the numbers of
notes are left alone. A name inside a link takes the formula after the link. The sign belongs to Muhammad
alone: "the Prophet Daniel" and "the Prophet of Atum" (a priest's title in an old translation) take none, and
the other prophets take no formula, as on islam.museum. Why: the kickoff prompt says "Honorifics are not typed;
the interface renders them", and for the Islamic era islam.museum's frame applies. The names of the Companions
come from islam.museum's records (`roles: [companion]`): `tools/ingest/honorifics.ts` copies the id, the English
label and the gender of each into `derived/names/honorifics.json`, so a Companion with no record in this museum
takes the formula too. A name of one word ("Salim") is not looked for in running text, because it names many
other people; it takes the formula through a link to its record. The rule is applied to prose (chapters,
stories, pages) and to the summary of a record, and not to lists, to search results or to the description of a
page for search engines. Set aside: typing the formulas in the text (the rule forbids it, and a change of
policy would need every file changed). To reverse: remove the two calls of `honorify` in `site/lib/prose.ts`.

**D116 · A typed honorific in harvested text is taken away when the record is written.** A Wikidata alias can
be "… عليه السلام". The function that tidies every label, name and description (`tidyText`) now removes the
formulas of `tools/ingest/lib/formulas.ts`, and the check `honorifics` reports any that is left in a record or
a prose file. A file name on Wikimedia Commons and an address stay as the source has them: they are
identifiers. A praise of God ("عز وجل") is not in the list: it is not an honorific of a person, and the titles
of old books hold it. A name that the cleaning makes equal to another name of the record is written once.

**D117 · The roles of islam.museum's people are read from both of its lists.** An islam.museum person record
has `roles` (plain words) and sometimes `occupations` (links to its job records). The ingest read the second
list where it was present and found no words in it, so 349 of the 907 people lost their roles, the mark of a
Companion among them. Both lists are read now, and the gender is kept (`x.gender`) for the formula.

**D118 · The check for text of the Qur'an reads a filter, not the text.** The museum shows no verse, in Arabic
or in translation: a verse is cited by its numbers and read at islam.museum. To test that, a check must know
the text, and this repository must not hold it. `tools/ingest/quran-grams.ts` reads islam.museum's 6,236 frozen
verse records and writes a Bloom filter of word groups (`schema/quran-grams.json`): groups of three Arabic words
of the Tanzil text, and groups of six English words of the translation that the records hold. The check `quran`
reports four Arabic words in a row in prose (six in a record), seven English words in a row, and the signs that
frame a verse. Why six in a record: a harvested name can be a short formula that the Qur'an holds too (the
words of the profession of faith are an Arabic name of the topic "monotheism in Islam"). A record that
islam.museum owns is not tested: it is islam.museum's text, and the title of a printed book there holds the
words of a verse. What the check cannot see: another English translation, and a close paraphrase. The writers'
rule and the reading of each citation against the frozen verse cover those. On its first run the check found
one sentence of the exhibit on Joseph, Moses and Pharaoh that held seven words of the translation in a row; the
sentence was reworded. Set aside: a list of hashes of whole verses (it finds only a whole verse), and keeping
the text in the repository for the comparison (the rule is that the text has one frozen home).

The decisions D119 to D130 come from the second independent review of the place records (24 December 2026). Each rule is
in `tools/ingest/places.ts`, and the numbers are in `08-places.md`.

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
(Numbers D131 to D170 belong to sets that were made at the same time on other branches.)

**D171 · A list of what to see for each governorate, by rule and not by taste.** The concept promises a traveller
"a printable list for the governorate". `/place/<governorate>/to-see/` lists the monuments and ancient places of a
governorate under their chapters, and `/places/to-see/` lets the visitor choose. The rule: every monument that is a
sight (not an airport, a port, a stadium, a mine, a well or a building that is gone), and the ancient places and
streets that at least one other source of weight names (`imp` below 3); the page says how many more ancient places
the museum knows there. Without the limit, Minya listed 73 villages that only papyri name. The list gives no
opening times and no prices, and links to the visitor site of the Ministry of Tourism and Antiquities. The print
style has two columns and boxes to tick.

**D172 · "Teach a class" is a section of the Stories hall, not a page of its own.** The door on the home page leads
to it. It lists every story's slide show with the number of slides, so a teacher sees how long each one is.

**D173 · A name that goes on is another person.** The formula of respect is added only when the listed name is the
whole name in the text: "Usama ibn Zayd" gets it, "Usama ibn Zayd al-Tanukhi" (a tax official of the Umayyads) does
not. The rule looks for "al-", "ibn", "bin", "bint" or "b." after the name. A Companion who is written with a longer
name than islam.museum's list then gets no formula; that is the smaller fault of the two.

**D174 · The privacy page names what the network adds.** Cloudflare's edge puts one script of its own into every page
of the zone (`06-hosting-and-deploy.md`, section 4). The museum did not choose it and cannot take it out from this
repository, but a visitor gets it with the page, so the page says what it is and what it does. The same page says
that the words of a search are part of an address, and that questions to the graph service are counted for one
minute for each IP address. Each statement was checked against the code before it was written.

**D175 · The subjects of the Life hall are told as long views, and a long view is a kind of story.** Food, law, music and
faith each get one text that follows the subject from the time before writing to today, in parts that name their
period. Why: the chapters cut the history by time, and a visitor who comes for one subject would have to put it
together from thirty pages. As a story, a long view has a reading page, a show for a classroom, checked citations and
edges to every record that it names, with no new machinery. Half of its parts are later than 640 CE, and the build
checks it: other sites on Egypt stop at Cleopatra. Set aside: an account on each topic record (the topics are many
and small, and none of them is "food"), and a new class of pages (a second format for the same thing).

**D176 · The search in the texts is our own index, and not Pagefind.** The prose of the museum is small (about 120,000
words on 24 December 2026), and the build knows each text at the moment that it makes the page. An index of our own cuts
Arabic names inside an English text by the rules of the names index, leads to the heading and not only to the page,
shares its code with the check, and needs no package. The policy of the pages lost two permissions with it: no
WebAssembly and no worker may run. Limit: there is no search for an exact phrase. Set aside: Pagefind (D23), and a search
that opens only when the visitor asks for it (the files for one query are small, and a visitor who finds no record would not know that
a text has the answer).

**D177 · "In the library" stands on the page of each record and chapter that an open book names.** The list was made on
23 December and no page showed it. It names at most eight books, each with a link to one scanned page, and says that a machine
made the list and nobody checked it. It stands after the connections and before the sources, because it is not a source of
the page: nothing in the account rests on it.

**D178 · The mosques of a village stand on its page by name, and are not records.** A visitor from a village knows its mosques,
and Wikidata has a name and a point for 65,694 of them. As records they would be half of the museum, with one line each.
As a list under the village they answer "is this my village?" at once. Each name leads to its entry in Wikidata. Limit: the nearest
point is not always the right village; the section says so. Set aside: a page for each; only a number; the names in Latin letters
(machine translations).

**D179 · "Nearby" is measured by the build and is not an edge of the graph.** It follows from the points, so it needs no source of
its own, and it is right again after every correction of a point. On 24 December 2026, 17,177 pages have the section; as edges it would be about 158,000 pairs in the data.

**D180 · Former addresses stand in one file, `schema/former.json`, and a check compares every address with the published version.** The tools make the
shards again from their sources, so an alias that is written into a line by hand is lost at the next run. The file is kept outside the
shards; `tools/ingest/former.ts` fills it, the site redirects from it, and the check `addresses` fails when an address of `origin/main` leads
nowhere. On its first run it found 189 objects of Wikidata whose place the Met's own records had taken. The places tool keeps
its own aliases in the lines, because it writes them itself. Set aside: a comparison with the live site (it needs the network, and the site
is behind the main branch between two deploys).

**D181 · Every name and description passes a guard before it is written.** Aliases of Wikidata carried insults against living people. `recordLine()` now drops a name that holds a word of a hashed list, the alias of a modern person, group or holder that shares nothing with its
name and was not approved by a reader (`schema/names-guard.json`), notes such as a birthday, and descriptions in Arabic letters. The bad words stand in the file as hashes, not as words. Set aside: no aliases from Wikidata at all (the stage
name "الزعيم" is how many people look for Adel Emam); a list of words only (it misses "hates religious people").

**D182 · A measure is read together with its unit.** The compact work file of Wikidata kept the number of a quantity and dropped the unit, and the ingest wrote "m" or "km" after it: a footballer stood 183 m tall, and the tomb of Tutankhamun was 30.79 km
long. `tools/ingest/wikidata-measures.ts` reads amount and unit from the harvest, and `tools/ingest/lib/measures.ts` turns them into one form: people and small things in centimetres, buildings in metres, lands in square kilometres. A unit that
is not in the table and a size that the kind of thing cannot have give no fact. Run it again after every merge that brings older records. Set aside: leaving all measures out (they are worth having: the size of an amulet tells much).

**D183 · A part of a scan that is a work of its own is cited as that work.** Volumes 4 and 5 of the scan of al-Maqrizi are the English translation of Karl Stowasser (Liège, 2022), and the first volume of al-Jabarti opens with a study by David Ayalon
and an introduction by Shmuel Moreh. The notes named al-Maqrizi and al-Jabarti as the authors of those pages. `schema/source-parts.json` names the volume, the pages and the source record of the part; the notes of a text and the lists "In the library"
read it. The markers in the texts keep the address of the scan, so the citation checker still finds the page. The 44 cited pages of the translation were compared with the files of the University of Liège: all 44 hold the same text, so the link opens at
the page. Set aside: new slugs in the texts and in the index (every marker and every checked result would change for the same page).

**D184 · The wordmark is cited to a page that prints the four signs, though it is no dictionary.** Budge, *A History of Egypt*, volume 5, printed page 145, writes 𓆎𓅓𓏏𓐰𓊖 beside "The land of Qemt … (i.e., Egypt)". This replaces D108. The home page shows the
signs as text with their reading, their meaning and the link to the page; the header shows a drawing of 4 KB that the browser keeps, so no page loads the sign font for its header. Set aside: waiting for a dictionary (the four signs, the reading and the
meaning stand on one printed page), and the outlines inside every page (4 KB times 129,186 pages).

**D185 · Labels follow one house style; names and facts keep the source's words.** `tools/ingest/lib/house-style.ts` works on the label and the description of every record as it is written: a first capital ("Mosque of …", but "al-Azhar"), and the eras as "BCE"
and "CE" after the year. 1,163 records changed. The titles of books and works keep their eras as printed. Set aside: a change in each ingest tool (nine places for one rule).

**D231 · The sizes of the Penn Museum are centimetres, and its weights are left out.** The export says "Centimeters/Inches" on each of its 17,977 rows with a size. Twenty pages of the museum's own site, sixteen chosen by chance and the four largest objects,
print the same numbers with "cm", and none prints a weight. Set aside: the words of the export as they are (a reader cannot use "8 (Centimeters/Inches)").

**D232 · The groups of signs have their names.** This replaces D100. The names list of the Unicode Standard is a data file under the Unicode License V3, which allows a copy with the notice; only the printed code chart does not. `site/lib/hiero/categories.json`
holds the 28 names.

## The picture review of the set "objects and pictures" (24 December 2026)

An independent review of the set found pictures that broke two binding rules: prophets shown, and human remains
shown without the notice. These decisions repair it. (Their first names were `D-objsafe-1` to `D-objsafe-11`; the
numbers D79 to D130 belong to branches that were in work at the same time.)

**D131 · What the looking decides is kept in a list: `schema/media-review/<source>.json`.** Words cannot
see a picture: a print lettered "Exod. XII 30" shows Moses and no title says so, and a title with "Mohammed Ali" is
a page of calligraphy. So every picture set is also looked at, and the result is four small lists per source:
`looked` (which pictures, how, when), `flag` (a flag the words did not give), `clear` (a flag the words gave
wrongly) and `drop` (a record the museum leaves out). One loader (`tools/ingest/lib/media-review.ts`) reads the
folder, and every tool that writes object or media records applies it after its word rules. An entry for an object
holds for all its pictures; an entry for a picture holds for that picture and is read after the object's. An
object whose every picture is hidden carries `prophet-depiction` itself, as in D74, so its page gives the notice
and the link to the holder. Set aside: writing the flags into `data/` by hand (the next run would lose them) and a
list inside each tool (nobody could read it or check it).

**D132 · An entry that meets no record stops the run, and the check `reviewed` holds the list to the records.**
The ids of dropped records are not kept anywhere, so a misspelt `drop` could only be noticed while the tool runs:
`ObjectRun.finish()` fails when an entry of its source was never used. The check (`tools/check/media-review.ts`, part
of `npm run check`) says: every listed id exists or is named as dropped; no flagged or dropped picture has a file in
the pack index, in `derived/media/` or in the work folder of the derived pictures; every published picture belongs to
a set that `looked` names, and `looked` counts at least as many pictures as are published. Why so strict: a set that
nobody has thought of must not reach the site by being forgotten. What the check cannot do: it adds up the counts, and
it does not read the words that say whether a picture was looked at or was covered by the word rules alone
(D133). A person who reads the list sees that. An entry that no longer meets a record also stops the run when a
later word rule leaves the record out; then the entry is taken out of the list.

**D133 · `looked` says honestly how each picture was covered, and "by words alone" is a way that must be
named.** Every picture of Wellcome Collection and of the Walters was looked at (640 and 19). Of the Met and of
Cleveland the pictures looked at are those of every object that ends after 30 BCE, has no date, has a word of religion
in its text, has a word of remains, is of the kind mummy, or carries the Met's tag Mummies or Skulls; the rest
(objects of pharaonic Egypt with none of these words) is entered as "not looked at; covered by the word rules alone".
The word lists are written out in `met.json`. Why: a prophet of the Bible or the Qur'an is not shown in an object made
before the Roman period, and the Met's Egyptian department gives each object's date. Set aside: looking at all 13,588
pictures of the Met in this set (a later pass may do it; the list would then say so). So 12,303 pictures of the Met
and 810 of Cleveland are published that nobody has looked at. A second reader looked again at the 531 pictures of
Wellcome Collection that the site then showed and at 444 of the Met and of Cleveland (those with the strongest words,
with no date, or with figures of after 250 CE). That second look found no prophet and no remains that the first had
missed; it took out one more print (D140). The counts of `looked` are not raised by a second look: a picture
counts once.

**D134 · The museum does not hand out what it does not show.** The media record of a hidden picture has no
`file`, and its source address is the holder's page, not the picture file, so `/data/media.jsonl.gz` gives no
direct address of a picture of a prophet. A veiled picture keeps its address in the data (the picture is shown to
the visitor who opens it), but its caption gives no link to the original file.

**D135 · Worked hair is not human remains.** A wig, a hair piece, a bundle of extensions and a braid are
made things of cut hair, worn in life; they are shown without the notice. A record that says "human remains" in
plain words is still flagged. One test case was changed by this decision (`Wig`, medium `Human hair`: no flag).

**D136 · The notice stands where remains are in the picture, and the picture does not load before the visitor
asks.** A veil is right for a photograph of a body or of remains, and for a drawing made as a record of a real body (a
mummy unwrapped, men hanged, the dead of a battle). It is wrong for a coffin, case or canopic jar when no remains are
to be seen in it, for the mummy of an animal, for a living person before an execution, for an ancient wall painting of
a mummy and for imagined scenes; `veil.summary` says "This picture shows human remains", and that must be true. On the
page the veil is a closed `<details>` with the 64 px blurred preview and a link to the picture file; no `<img>` of the
sharp picture is in the page. With scripts, opening the notice puts the picture in place of the link; without scripts
the link opens the picture. Set aside: `loading="lazy"` on a hidden image (browsers may still fetch it).

**D137 · The rule that admits a work of Wellcome Collection was tightened and widened after every title
was read.** A subject heading "Mummies" or "Pyramids" no longer admits a work (it is also given to a museum of the
Congo and to a French herbal); a bare "pyramid" or "obelisk" does not (a garden ornament, a troupe of gymnasts);
the Egyptian Hall of London, the Egyptian Bazaar of Constantinople and Cairo in Illinois are named as things that
only sound Egyptian; a work that names Sudan, Abyssinia, Constantinople, the Congo, America, Turkey or Petra and
neither Egypt nor Cairo is of that country. Hathor, Hatshepsut, Deir el-Bahri and "miles from Alexandria" were
added, which admits works that the first rule left out. What words cannot settle is in the list as `drop`.

**D138 · A work of Wellcome Collection is a picture or a book unless the catalogue says that it is a museum
object.** The kind comes, in this order, from the technique in the title ("Coloured lithograph by …"), the genre of
the catalogue (a genre of prints before "Sketches" and "Photographs"), the form of a library title, the picture
number (N numbers are photographs), and only then from the words of the title. Before, the title decided, and a
photograph of a bazaar was a "vessel".

**D139 · A modern forgery and a work of another land are not objects of the history of Egypt.** Cleveland:
a record that the museum calls a "Modern forgery", a "Modern pastiche" or "essentially modern", without an "or",
is left out; "Roman Empire or modern forgery" stays, with the museum's doubt in its text. A note of a cataloguer is
not printed as a date. Walters: the "Egypt" selection of the harvest holds Persian folios, a French figurine and a
Russian icon; a record whose culture names another land (Persian, French, Russian and others) or whose date names
a court of another land (Safavid, Qajar, Timurid, Mughal) is left out.

**D140 · A nude studio photograph and erotic or bare-breasted prints of the modern period are left out; the
nudity of ancient art stays.** The builder decided this on the founder's behalf; the founder was not asked, and the
final report names it. They are `drop` entries with the reason, so the decision can
be read and undone record by record. A figurine of a goddess, a tomb painting and an engraving of an ancient statue
stay. One entry was made in doubt by the second reader: "Nubian Females" (1848, `object/wellcome-c985v6rv`) is a print
of costumes and not of love, but it shows a bare-breasted girl, and the reason of the decision (the museum is for
children and classrooms too) holds for it. Left for the founder: four ancient objects of the Met whose titles name a
sexual subject (`object/met-547676`, `met-552336`, `met-553485`, `met-329899`) are shown, because the decision keeps
ancient art.

**D141 · A caption links to the object's page at its holder and, where the record has it, to the original
picture file.** Not for a hidden or a veiled picture (D134). A named list ("amulet") puts the objects with
a picture that can be shown as a thumbnail first, and says "Objects with a picture come first" only when one has.

**D220 · A findspot that could be two places is linked to neither, and importance decides only between a
well-known site and an obscure one.** "El-Amrah and Abydos", "Tomb of Dagi (MMA 807) and Tomb TT 66" and "Athribis"
with no region give no closer link than the source is sure of. The words of the source stay on the page. Two sites
that the source marks as uncertain ("Ballas (uncertain), Naqada (uncertain)") each get a link with the doubt. Why:
the review of the objects found 204 of them at a wrong place, each because one record was taken where two could answer.

**D221 · `place/nubia` is the findspot only where the source names Nubia and no site that has a record.** On
24 December 2026 that is 1,048 objects; 620 of them are from Areika, which has no record yet. The page says "Nubia",
and the fact "place" gives the site. "Fayum" in a museum's record is the oasis (`place/faiyum-oasis`) and not the
city; "Medinet el-Fayum" is the city. Why: a wide link that is true brings the object to its country, and a record
for the site, when it comes, gives the closer link in the next run with no change to the code.

**D222 · A date that contradicts itself gives no year, and the label does not repeat it.** An end before
the start, a year after the present, and an end in the common era for an object whose every period ended before it.
The words of the museum stay as the fact "date", and each run writes the list. Set aside: turning the two years
round, or adding a missing "BCE". Why: such a repair is a guess, and the museum cannot know which half is wrong.

**D223 · An id that a run no longer gives becomes an alias, and the check `addresses` compares with the published version.** The
registry reads the shards that its tool wrote in the run before. When the record of another tool takes the place of
an entity, it carries the old id as an alias, and the site makes a redirect of it. The check reads the ids of the
base commit and fails when one is neither a record nor an alias. Why: the tools of the objects took over 189 records
of the Wikidata tool, and each address was lost while every check passed.

**D224 · A monument that a museum keeps stays a monument, and the museum's record points to it.** This is
for the Temple of Dendur and the Tomb of Perneb. The monument keeps its id, its point and its Wikidata id; the
record of the Met has `same_as` to it and no Wikidata id of its own. Set aside: an alias from the monument to the
object. Why: a temple belongs in the hall of the monuments and on the map of Nubia, and the record of the Met has
what the Met says about it. Two records of one thing are allowed here because each says that the other exists.

**D225 · Two records of one holder with one inventory number are one object.** The record made from the
museum's own data stays; the other id becomes its alias, and its names stay with their source. Why: Wikidata does not
always carry the id of the museum, and three objects had two pages.

**D226 · A size without a unit is left out.** Two helpers found the same fault on the same day: the first
version gave every height "m" and every length "km", so one man was 198 m tall. One solution stays, the one of D182:
`tools/ingest/lib/measures.ts` reads the amount and the unit together, and an area in metres or a height in square
metres gives nothing. The work file of the entities now keeps the unit as well.

**D227 · A holder is made only for a museum, a library, an archive or a collection that holds an object of
the museum.** The words of the label and the types of the entity say what it is. An object whose source names a
person, or nothing, has no holder, and the Collection hall counts it. Why: "held by" is a statement about where a
visitor can see the object.

**D228 · The size of the collection is counted from the records, in one function.** `site/lib/holdings.ts`
gives the home page, the Collection hall, the About page and `llms.txt` one sentence. Only a holder that keeps an
object of the collection is counted. Why: three pages said "210 museums and libraries", which was the number of
holder records and not of keepers.

**D229 · A museum number is found by the forms that people type.** The words of a name are cut between
letters and digits, and zeros at the start of a number are dropped: "9.182.7" finds "09.182.7a–c", "6043" finds
"E6043", "77" finds "E77A". Such a short form ranks right after the same name, so that numbers which only hold a 77
do not hide it. Only the number of the object is a name of it; the number of the lot is not. A title over 120 letters is
filed by its first words. Why: a visitor copies the number from a label or a book, and the forms differ.

**D230 · A doubt of the source is shown beside the connection, in both directions.** The words are "in the
source:" and the doubt that the record keeps ("said to be", "uncertain", "near"). A group with a second statement
of the same connection and no doubt shows none. Why: the records kept the doubt and no template read it, so 3,315
links from 2,530 objects to a place were shown as certain.

## Pictures on the pages of places, monuments and people (added with Set 9)

(Their first names were `D-pictures-1` to `D-pictures-6`.)

**D142 · A person who is never shown carries the flag `no-depiction`, and the marks that give the flag are
data.** A prophet, a Companion or a member of the household of the Prophet Muhammad, and a figure of the stories of
the prophets, never gets a picture: no tool links one, and no template shows one as the picture of that person.
The flag comes from islam.museum's own marks, from statements of Wikidata and from a short hand list, all in
`schema/no-depiction.json`; a doubt is decided for the flag. The flags of all records now have a list,
`schema/flags.json`, and the check `schema` refuses a flag that is not in it. Why: islam.museum's rule covers
historical art, so a portrait that Wikidata offers for such a person (a miniature, a calligraphic roundel beside
a figure, the mosque that bears the name) must never become "the picture of" the person; and a list that a
person can read and correct is better than a rule hidden in code.

**D143 · Every picture of Wikimedia Commons is looked at before the museum shows it, and the look is
written down.** `schema/media-review/commons.json` says which sets were looked at and holds what the look found:
flags that the words did not give, flags that the words gave wrongly, and pictures to leave out. The Commons
tool writes no record while a set of its list has a picture that nobody looked at, and the check `reviewed` reads
the committed records against the list. When in doubt whether a figure is a prophet, the picture is flagged. Why:
the review of the objects set found a mosaic of Christ under a title that names only a church, and ten place
photographs that the words had flagged for the name of a gate or a pool. Words read captions; the rule is about
what a picture shows.

**D144 · A picture that is not of Egypt is left out.** The words of the title and the categories decide
the clear cases (`schema/commons-places.json`: a place elsewhere and no place of Egypt); a person decides the
others by looking, with a `drop` entry. The list `elsewhere` holds only names that mean one place. Why: this is a
museum of Egypt, and 843 of the 1,081 pictures of the set `bonfils` show Jerusalem, Syria, Lebanon, Athens and
Istanbul; a short list of sure names cannot take a picture of Egypt away in a later set, and what it misses is
caught by the look that every picture gets anyway.

**D145 · The licence of a Commons file is stored as the source states it; Egyptian public domain alone
is not copied.** "No restrictions" (No known copyright restrictions, the statement of a holding institution on
Flickr) has its own class, `no-known-restrictions`, and is no longer stored as public domain. A file whose one
ground on Commons is "PD Egypt" has the class `egypt-pd` and gets no record, as `schema/licences.json` rules for
that class; so does a file whose only grounds are the law of one other country that is not the United States. A picture that an AI tool made or changed gets no record. Why: the founder's rule copies "only
material whose licence allows reuse", so the record must say truly what the source claims; and the museum had
already decided for its books that public domain in Egypt, with the status elsewhere unchecked, is read and
cited but not copied. **Open for the founder:** the rule names the public domain and the Creative Commons
licences; "no known copyright restrictions" is neither. The museum copies these pictures for now (33 in the
museum on 24 December 2026, from the New York Public Library and Cornell University Library), because the
holder states that it knows of no restriction and Commons accepts the statement; setting `copy` to `false` for
the class in `schema/licences.json` takes them all out at the next run.

**D146 · When Commons names no author and the licence asks for a credit, the credit line names whom the
file credits.** "Unknown artist; credit: Mbzt 2011, CC BY 3.0, via Wikimedia Commons". Why: third-party material
keeps its credit; for a photograph of an ancient work the "artist" is unknown and the photographer, who holds
the licence, stands in the other field.

**D147 · Picture links are derived data in `derived/pictures/`, made by two rules, and a person can refuse
one.** A picture of Commons belongs to a record when its file name is the record's image statement on Wikidata,
or when one of its categories is the record's Commons category (not for people). The links are written to
`derived/pictures/<class>.jsonl` and the site adds them to the record when it loads; they are not written into
the shards. A link that a person looked at and found wrong goes into `schema/picture-links.json`. Why: both
rules rest on statements that are already sourced, so a link needs no new judgement by a model; a shard belongs
to the one tool that writes it, and islam.museum's records are read-only copies, so a second tool must not write
into either; and a category on Commons is wide enough to hold the title page of a book beside the fortress it is
filed under, which only a look finds.

**D148 · What the look leaves out of a set, besides what the rules forbid.** A close picture of a living person
or a child whom no caption names; a picture whose subject is a modern work of art, a poster, a banknote or a board of
photographs, because the maker's rights may still stand although the photographer gave the photograph free; a news
picture of a visit or a conference with no monument in it; the back of a card, a cover, an empty page; a scan that
lies on its side, or that is dyed or blurred. What stays: a street or a crowd seen from a distance, performers on a
public stage, and every historical photograph of people, because there the person is part of the history and the
museum shows no name. Why: the licence of a photograph covers the photographer's right, not the right of the
person in it or of the sculptor whose work fills it; a page of the museum gains nothing from the visit of a minister;
and a picture that is left out can come back by deleting one line.

**D149 · (Replaced by D211.) All copies of one plate stay in the museum.** The Description de l'Égypte came in for a few
hours as a set of Commons with 3,177 pictures of about 900 plates. It left again when the plates got a tool of their
own (`17-plates.md`). The look at the 3,335 pictures of the set was not in vain: the two looks were made by two
helpers who did not know of each other, and they agree on 897 of the 898 plates (`17-plates.md`, section 7).

**D150 · A picture that nobody could open is not shown.** Eight files of the harvest cannot be read by the picture library
(a damaged JPEG, a TIFF with a broken field). They stand under `drop` with that reason, although they may be harmless.
Why: "looked at" must be true for every picture of a set; a file that a later library can read is looked at then.

## The plates of the Description de l'Égypte and the early pictures (added with Set 17)

**D210 · A plate is known by the number of its library.** The record is `media/description-<number>`, the number of
the New York Public Library that stands in the file name; for the twelve scans from Heidelberg it is `w` and the page
number of Commons. The address of the page ends in the same number. Set aside: an id made of volume and plate number.
Why: many records of the library do not say the volume or the plate, and a number that was guessed would sooner or
later be a wrong address. The number of the library never changes and finds the plate in the library too.

**D211 · Of several files of one plate the largest whole one is taken, and a hand-written list says which plates there
are.** `schema/early-pictures/description-plates.jsonl` has one row for each plate; the tool stops when the harvest has a
plate that is neither in this list nor in the review list. Why: 3,336 files hold about 900 plates; a rule by title alone
would have joined the plates that have one title and shown others twice.

**D212 · Volume, plate number, artist and engraver stand in a record only when the plate or the library gives
them.** The field `Artist` of some files on Commons says "Denon", who made another book; it is not copied. When a French title was
read from the plate because the library's title was poor, the record and the page say so. Why: the founder's rule is
never to invent; the engravers' names are on many plates and can be read from them later, one by one.

**D213 · The French names of 1809 are read through a table that a person can read, and a doubtful name makes no
link.** Each entry says which record a name is and how that is known; the chapter decides what "le palais" or "le
grand temple" means. A name that is doubtful has an entry without a record, so that it is counted and not forgotten.
Set aside: matching the names to the records by likeness. Why: "Memnonium" is the Ramesseum, "Koum Omboû" is Kom Ombo, and
"Girgéh" stands in the names of two towns; likeness gets such names wrong without a sign of it.

**D214 · A plate "shows" what its title names, and it is "related to" the place where a thing comes from.** A bronze from
Thebes is not a view of Thebes, and the "mormyre de Dendera" is a fish. Why: the page of a place shows what "shows"
it; with one predicate for both, the section "Early pictures" of Luxor would open with papyri and mummies of birds.

**D215 · The packs of the plates are a family of their own, `plates-0001.tar`.** `tools/media/lib/pack-family.ts` gives
each family its prefix, its folders and its files in the index. Why: a pack number is never used again (13-media.md,
section 5), and two helpers who pack at the same time on two branches would both write "pack-0006.tar". The publish
tool reads the names from the index, so it needs no change.

**D216 · A picture is an early picture only when its own record says so.** The date of the source counts, or words of the
source; the day of a scan does not. The page says which of the two it was, and how many pictures of the set are left
out. Why: the sets of Commons are named for a person or an event and hold modern photographs too (the set of
Prisse d'Avennes has photographs of the Louvre). It costs about twenty old photographs whose files carry only the
day of the scan; a wrong date on a page would cost more.

**D217 · What the other early pictures show is read from their titles when the site is built.** The table is
`schema/early-pictures/photograph-names.json`. Set aside: writing the links into the records. Why: those records belong
to `tools/ingest/commons-media.ts`, and a second tool must not write into its shards (D147). A person who is never
shown (D142) is never linked, and a story that uses a picture is not what the picture shows.

**D218 · "Then and now" needs a view and a date.** The plate must say "vue" in its title, and the photograph must be a picture of
the same record with a date of 1960 or later from its source. Without both there is no pair. Why: a plan beside a
photograph shows no change, and "now" without a year says nothing. Today no record has both, and the section appears
when one does. It is better to show no pair than to call an undated picture "now".

**D219 · In the gallery the river leads from place to place, and the subjects lead to the stories.** "Upstream" and
"downstream" on the page of a plate go to the first plate of the next place; "previous" and "next" go to the next
plate. The museum has no record for a water wheel, a lute or a palm, so the chapters of crafts, music and plants lead to
the story of their subject (`read` in `chapters.json`). Why: the River is the way through the whole museum, and a
page that ends in "the museum has no page for this" ends the visit. Set aside: making records for these subjects
only to have something to link to.

**D240 · The picture of the home page is made from the records: every place is one light.** `site/lib/night.ts`
draws the outline, the water, the Nile and one dot for each place with a position that the museum does not doubt,
at build time, into `/egypt-night.svg`. The doors on it are the reaches of the River; they repeat the list of the
River, so the Tab key and a screen reader skip them. Why: the founder asks for the whole country, "every place";
the picture shows that at a glance, it is true on the day of the build, it needs no licence but the credits of the
positions, and no visitor's browser has to run anything. The caption gives the number, read from the data.

**D241 · A show answers with a map where it has no picture, and its text always fits the screen.** Thirty stops
along the river need a picture each; a stop with no free picture would be a wall of text. The night map comes close
to the stop instead. A slide that is too tall for the screen gets smaller text by script, because a slide that
runs over the edge of a projector cannot be read by the class at the back.

**D242 · In Room mode the header says when and where, and nothing more.** The rows of the Ribbon and the River, the
search box and the row of halls (but on the home page) are not shown. Why: they are targets for a mouse or a
finger, and they took a third of a television's screen; the arrow keys go earlier, later, upstream and downstream.
The visitor leaves Room mode with the switch, which stays.

**D243 · Each hall opens with one large thing.** The seven pictures are named in `site/config/site.json`: a shadow
clock, a blue hippopotamus, the face of a boy, a king as a scribe, a granary with its scribes, a street in Cairo,
and the night map for the places. "Start here" on the home page is not a hand-made list: `acrossAges` takes the
best-known record with a picture from each part of the thirty chapters, of a kind that changes from one to the
next, with at most two of one keeper. Why: a list made by the rank alone showed the pyramid age only.

**D244 · A record page tells first, and lists after.** The order is: the names, the dates, one line, the account,
then the table of facts (beside the account on a wide screen, after it on a phone), the names of a king with their
readings, the pictures and the connections. On the page of a place the connections begin with the monuments, the
finds, the people and the events; what holds the place comes last, because the path at the top says it already.
Why: the page of Ramesses II opened with five names in hieroglyphs and their codes, and the page of Luxor with
twenty ancient names and a balloon crash; a visitor asks "who was he?" and "what is here?" first. The height of a
person who died before 1850 is not shown: the source took it from the mummy and does not say so.

**D245 · "In the library" offers no book that cannot know the subject, and no book of a theory that was given up.** A book
gets no line on the page of a person or a thing that is younger than its text. Sixteen books are left out by a list with
reasons (`schema/library-books.json`): the pages of Menes and of the first dynasties opened with a book that makes the kings
of Egypt Sumerians. They stay in the library, because their reading is part of the history of the subject. The section now
says that most of its books are old. Films, songs and objects without a name of their own are not searched. Why: the lists
are made by a machine; a wrong line in them looks like a recommendation of the museum. Set aside: a list of good books,
which would need a reader for each of them.
Since 24 December a list also needs a name that points to one record. Fourteen places called al-Rawda all showed the same pages
about the island in Cairo. A name of several places counts only when the page also names the district or the governorate, and a
common word never counts. 1,205 of 3,183 lists went: a village without a list is better than a village with the pages of another one.
Exception: when one carrier of a name alone is among the best known of the museum, the name stays with it.

**D246 · Every picture and every object has an English title.** 288 pictures and objects came with a Dutch, French, German,
Latin or other title, and a title is also the alternative text of its picture. `schema/english-titles.json` gives each one an
English title, written by Claude Opus 5.6 from the words of the source. The title of the source stays on the page with its
language, the search finds both, and the gallery of early pictures still reads its place names from the title of the source.
The table works in `recordLine`, the one place where every tool writes a record, so no import can undo it. A test fails when
a caption in another language comes in. Set aside: a translation by the browser or at build time, which nobody would have read.
No person has checked the translations.

**D257 · For the words that visitors search most, the first pages are chosen by hand, not by a rule.** The builder (an AI
agent) chose them; `schema/search-guides.json` holds 84 short lists. The search page shows the matching one above its results, and `/search/subjects/` shows all of them without a
script. The same file names the people whom the hall of the people shows first. Set aside: a ranking by importance
alone. It put kings of the first dynasties before Cleopatra, Umm Kulthum and Naguib Mahfouz, because it sorted by date.
See `11-search.md`, 9.

**D258 · Each governorate has a page "From here": who was born there, what was found there, and who keeps it now.** The
page of a site lists its own finds; this one adds up all the places of a governorate (`site/templates/origins.ts`), and
`/places/from-here/` sets the 27 side by side. An object whose record names two governorates counts in neither. The
pages say that they count the records of this museum and not all finds, and that the collections in Egypt are hardly in
them. Set aside: a map with lines from Egypt to the museums. It would look like the whole truth, and it is a part.

**D259 · An exhibit of open questions, "What nobody knows yet".** A museum that only answers hides how much is open. The
exhibit names the year of every source, because an answer may come: on 24 November 2026 the Ministry announced
foundations in Alexandria that may belong to the tomb of Alexander. For questions that are open today a book of 1909 is not
enough, so nine pages and papers of 2014 to 2026 are among the sources, linked and not copied. The last part names the gaps of the
museum itself in words, not in figures, because figures change with each build. Set aside: a page made from the data that
counts every missing date and findspot. It would be long, and it would not help a visitor.

## The maps and the hall of the places (added with Set 18)

These seven were decided on the founder's behalf on 24 December 2026.

**D233 · One drawing of Egypt serves the map on every page.** `/map-egypt.svg` is made once from sources that the museum
uses already, and a page refers to it with `<use>`. Why: 72,770 pages have a map, and the outline in each of them would
cost about 9 KB a page as sent; the reference costs 564 bytes on average. It needs no script and no other site, and it takes the colours
of the theme. The link to the museum's own atlas stands before the link to OpenStreetMap.

**D234 · The map says how sure the point is, and it draws no point that the museum doubts.** A dot is a point; a ring is
"about here"; a doubted position has only its governorate, with a sentence. An object shows its findspots, with the
doubt of the source, and not the museum that keeps it. Why: a dot looks exact, and a visitor believes it. The kind of mark never stands
alone: the words under the map say the same.

**D235 · A point outside Egypt is drawn when it is near, and has no map when it is far.** The frame goes down to 21.2 degrees
north, so the forts of the Second Cataract are on it, with the words "Outside the borders of Egypt today". Buhen alone is the
findspot of 1,442 objects. A place beyond the frame keeps its coordinates and the link to OpenStreetMap. Why: a wider frame would make Egypt small on
79,000 pages for the sake of a few. The border is the one of D53, with Halayeb in Egypt.

**D236 · The atlas names the seats of the governorates first, then the best known.** The seats come from GeoNames, the rest from
importance, people, and the number of records that point to a place. Why: a visitor looks for Cairo and Aswan, and the
review found small villages named at the first view (point 45). A rule follows the data; a list of towns by hand would not.

**D237 · A sight is a thing in Egypt that a visitor can go to see.** Airports, streets, squares, stadiums, offices, hotels and shopping
centres are not in the to-see lists and not in "to start with"; nor is what stands abroad or what the record calls
destroyed. They keep their pages. A monument with no stated district is placed by its point. Why: the review found an airport
and the Dome of the Rock among the sights. The rule by kind, date and words was enough, and there is no hand list. Its cost: the words can miss a
building whose record does not say what it is ("26 Mahmoud Bassiouny Street").

**D238 · "To start with" shows five ages, six sights each, and says when it does not know the age.** Pharaonic, Greek and Roman, Coptic,
Islamic, modern. An undated temple is not given an age by guess; the best known of these stand in "Also well known". Why: the choice must cover all ages,
and a guess would be a fact without a source.

**D239 · A common first word of an Arabic name has a list of its own, in the order of the next word.** More than 100 names make a
list, and more than 300 are cut by the letter of the next word; the letter of the next word leads there too. Why: 4,941 names begin
with "عزبة", and a reader who knows the hamlet by its second word had to open up to 55 pages. "أبو" and "بني" are parts of a name and
stay under their letter.

## The history of the villages (Set 7, second part)

**D188 · The history of a village is data in its record: `old` names with their witnesses, `x.units`, `x.origin`; a
template writes the sentences.** Why: the founder asks that a visitor finds what a village belonged to in each period.
As data, each fact carries its page, the search finds the village by its older name, and one correction of the
wording reaches all pages. Set aside: a written summary for each village (nobody can check 3,753 texts), and
relations between places (a province of 1477 is no place of the museum). Cost: the sentences are plain and alike.

**D189 · A fact of a machine-read book stands only when two readings of the page agree, and an older name needs a
second sign besides.** The second sign is the same name elsewhere in the book or in the list of places, or a
comparison with the picture of the page. Why: in the first sample 4 of about 52 older names were wrong, and in both
readings alike. Cost: real facts are left out (`08-places.md` 15d gives the numbers).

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

**D199 · A village that is gone stands on the page of the village that has its land.** Part 1 of Ramzi's dictionary tells of the places that
older books name and that were no villages any more in 1945. The museum shows 388 of them on 306 pages, with their books and provinces and with
what stood there in his time, and the search finds the page by the lost name (`x.gone`, `08-places.md` 15l). A place gets no record of its
own: the book gives the land on which it lay and no point. Why: a point in the middle of the other village would be an invention. Set aside:
an entry whose village of the land has no record, or whose two readings name different land (118 with the ones that nobody could decide).

**D200 · "Film, sound and shapes" is one page in the Collection hall, and each film and sound has a page of its own.** A visitor who
wants to hear or see Egypt finds everything in one place, by kind and by year. A film needs room for its words, its ground and its
sources, so it has its own page (`/collection/film-sound-shapes/<name>/`). A vessel is an object, so its page is its object page.
The page of a person, a place or an event names its films and sounds. Set aside: a hall of its own (42 pieces are too few); films
inside the pages of records only (nobody would find them).

**D201 · The museum has its own small viewer for 3D models, and it starts only when a visitor asks.** `site/scripts/model.js` is
11.1 kB. It draws only after an input, so nothing moves by itself. The wheel and a finger that moves up or down scroll the page, and
buttons, keys and a pinch change the size: a page must not catch a visitor who only wants to go on. Without JavaScript or
WebGL the picture and the link to the file stay. Set aside: three.js and `<model-viewer>` (a library for one kind of surface, and
the policy of the site allows no worker and no inline style). Reverse: the files are plain glTF; any viewer reads them.

**D202 · A model is a smaller copy of the measured scan, and its page says how much was lost.** A scan has up to 2.3 million
triangles; the copy has 40,000 and is about half a megabyte. The page gives both numbers and the measured distance. The museum takes the
capture that the makers call "Publish", never their "Aesthetic" reconstruction, and first the one that they did not repair. Gaps stay open and
the grey is said to be ours: a scan without colour must not look like a photograph of the stone.

**D203 · Two sets of vessel scans wait, because nobody can say what they show.** The 11 scans of December 2025 (Zenodo 24487867)
have no catalogue data. The eight "ME" vessels (Zenodo 24487877) have no find-place and no owner in the deposit. The licence would allow
them; the rule that every fact has a source does not. Reverse: when the makers add the data.

**D204 · A film or a sound is shown only when its page can say why the museum may show it.** The ground is one of four: the
maker gave a free licence; an agency of the United States Government made it; the owner gave the rights away in public (the Universal newsreels);
or it is old enough. The ground stands on the page and the check asks for it. A mark "public domain" that an uploader chose is not a
ground. Why: such marks are often wrong for films, and a visitor who copies a film trusts us. Cost: well-known recordings are missing,
such as the speeches on Egyptian radio. The list is in `13-media.md`, section 14.

**D205 · The museum plays no recitation of the Qur'an, no scene with dead or wounded people, and no film of private people from near.** The
museum holds the text of the Qur'an only as its frozen source gives it, and a recitation cannot be checked in that way. People who are
filmed close on a street did not agree to stand in a museum. A crowd, a public ceremony and a person who speaks in public may be shown.

**D206 · A part of a long film is one piece, with nothing taken out of it, and its page says which part it is.** Four reels have long
stretches about something else. A new film made of the best moments would be our film and not the source. Set aside: the whole
reels (up to 20 minutes, for one minute of the Suez Canal).

**D207 · Every film and sound has its words on the page.** Speech and sounds are captions; the same file is printed as the transcript, so
that the two cannot differ. What is seen, and what is heard in music or on a street, stands in sentences with times. The page works
for a visitor who cannot see, cannot hear, or has no sound now. The text of what is seen is also a track of the kind `descriptions`. Limit: there is no
spoken description, which WCAG 2.2 AA asks for (1.2.5) in a film with sound; the page says so. Reverse: record one and offer it as a second film.

**D208 · A machine wrote the captions and the descriptions, the page says so, and it says that no person has checked them.** Two speech
models had to agree, or the passage was heard again; `[unclear]` stands where the words stayed unclear. The descriptions hold only what frames of the
film or the source support: no name for a face that the source does not name, no feeling, no guess. Reverse: when a person has checked
a piece, change its line in `schema/film-sound-shapes.json`.

**D209 · The player is the browser's own, one file for each piece, and it loads nothing before the visitor starts it.** H.264 and AAC in MP4
play in the current versions of Chrome, Edge, Firefox and Safari without a script; at most 960 wide keeps the 22 pieces at 151 MB. The captions lie with the pages and not
with the media files, because media files are kept for a year and a corrected caption must be seen at once. Set aside: streaming in
pieces, a second format, our own buttons (each would need a script).

## The pictures of Commons, second part (added with Set 09)

**D247 · The rules on the looks of Commons live in one place, the shared loader and the check `reviewed`.** Two
branches had written them twice, once with a reader for Commons alone and a part of the check `licences`, once for
all sources. The merge kept the shared one and removed the other with its test; every rule of the removed reader is
in the shared one or in `commons-media.ts` (an entry stands in one list only; a flag or a clear needs a record; a
`drop` of Commons must meet a picture of the sets; the number of pictures must be the number looked at). Why: two
readers of one list drift apart, and the five entries that stood under `flag` and `drop` at once showed it.

**D248 · A picture's own category is not proof enough: every link is read beside its record.** The rule of the
category (D147) gave wrong links in 8 of 140 pictures of a random sample. So all links were read, and three rules were
added to the linker: a category that names a class of things links nothing; of a long series three pictures come first;
maps and plans come last. A category that belongs to another thing, or that Commons uses loosely, is refused as a whole
for that record, and pictures of it that do show the record are named one by one. Why: Commons files a picture by where
it was taken or by who took it, not by what a visitor sees; twelve photographs of one prayer hide the mosque; and a
refusal of single pictures comes back with every new upload of the same kind. The size of a file says nothing about
what it shows, so a person can also choose the lead picture of a record, out of the pictures that the rules give it.
A record that has no picture after that gets one plate of the Description de l'Égypte as its lead picture, on the word of the
plate's own record or of its category on Commons: a drawing of 1800 tells a visitor more than an empty place. The rule of
"Then and now" (D218) is a join of the same kind, and has the same answer: `schema/early-pictures/pairs.json` holds what a look at
every pair decided.

**D249 · A word of human remains or of a prophet in a title or a file name needs a flag or a decision.** The check
`reviewed` reads the title and the file name of every picture that is published ("Mummy of Katebet, British Museum.jpg",
"Yaqub embraces Yusuf square.jpg") and fails when neither the flag nor an entry under `clear` stands beside it. Why: a
later harvest brings new files, and the name is the one thing that is known before anybody has looked.

**D270 · The films, the sounds and the 3D scans have their own family of packs.** The packs of the pictures were ready and
uploaded when the 131 files of the gallery came in. A new file in the family `main` would change its last pack; a family
`av` leaves all others as they are (`tools/media/lib/pack-family.ts`). The same holds for a take-down: one small pack is made
again and not one of 780 MB.

**D271 · "Surprise me" takes a fair share from each chapter and each part of Egypt.** The first list held every page with a
picture. With the pictures of places it weighed 234,044 bytes, and most surprises were tombs of the New Kingdom, because that is
where most pictures are. `surpriseList()` in `site/lib/calendar.ts` takes all exhibits, then at most eight pages of each
chapter and eight places of each reach. A surprise from the time of the Tulunids is now as likely as one from the time
of Ramesses.

**D272 · The line under a title is left out when the account below opens with the same words.** The short lines of
islam.museum are often the beginning of their text, cut with "…". 996 pages said the same sentence twice
(`opensWith()` in `site/lib/prose.ts`). The line stays in the lists, in the search and in the data.

**D273 · A person who may be living is told by work and office only.** The line under the name of a person who may be living, when it comes from Wikidata, is printed only when every word in it stands in a list of words that were read and found plain (`schema/living.json`). Otherwise the line is made from the occupations. Occupations and genres have such a list too. Membership of a movement that can be a charge is not written. 13 records that told nothing but a charge or a private matter are left out.
Why: The last review found a football player called "Assassin", a "Terror suspect", and people whose faith or sexuality was their headline, on the word of one open wiki. Such a line can harm a person. A list of bad words misses the next bad word; a list of plain words does not.
Cost: A new plain word is not printed until somebody adds it. 5,984 records are under the rule; 64 of 1,847 lines were refused.
Code: `tools/ingest/lib/living.ts`, called by `recordLine()`; `tests/living.test.ts`.

**D274 · The first rank of people, events and monuments is chosen by hand.** `schema/first-rank.json` names 231 people, 42 events and 60 monuments. No other record of these three classes has the first rank.
Why: The rank was a count of Wikipedia languages. Rudolf Hess and a French singer stood before Gamal Abdel Nasser, and no person of islam.museum could reach the first rank at all.
Cost: The choice is ours, made by an AI model, and anybody may question it. The question that it answers is written in the file: would a teacher in Egypt miss this record at the head of its chapter?

**D275 · The search puts a chosen person before a hamlet of the same name.** A person, an event or a monument of the first rank whose name holds every word of the query as a whole word comes before a record with exactly this name. A record of the first rank with exactly this name stays before both.
Why: "nasser" gave four hamlets before the president, who was the 19th answer.

**D276 · The home page: sixteen records chosen by hand, and a day that belongs to Egypt.** The row "one from every age" is a list in `site/config/site.json` (`ages`). More than half of it comes after Cleopatra; a test holds that. The four entries of the day are events, and people of the first rank or whose own line names Egypt.
Why: A rule had chosen Hasan-i Sabbah for the Fatimids and Claude François for the twentieth century, and the day showed the birth of Galba.

**D277 · The museum's own texts are open data, and its sentences about itself are true.** `/data/texts.jsonl.gz` holds every account, chapter and exhibit with its author, day, citations and Markdown, under CC BY-SA 4.0. The pages about the museum no longer say that copied records are unchanged, that a record holds the day of its making, or that every sign has a description: they say what is so, with figures read from the data.
Why: The last review compared these sentences with the data and found them wrong.

**D279 · What a traveller should see first is chosen by hand.** The rule took the records of the first rank and the kinds of a sight. So Luxor began without the Valley of the Kings (its kind is "valley"), and Aswan with Faras, which lies under the lake. `schema/to-see.json` now names 2 to 16 sights for each of the 27 governorates, in the order in which a guide would name them. The full list below them keeps its rule. The choice is that of the AI builder; it says nothing on whether a place is open.

## The objects of later Egypt (added with Set 20)

These seven were decided on the founder's behalf on 24 December 2026. The founder was not asked.

**D250 · Egypt after the pharaohs is harvested by the place of the object, not by the department of the museum.** The first
harvests took the Egyptian departments, so the museum had 13 objects with a picture from the Umayyads to the Mamluks. The tools
now read every department of the Met but Egyptian Art (its open-access file, for a place, a culture or a title that names Egypt), what the
first harvest left out at Cleveland, and the 280 works that the search of the Art Institute of Chicago had cut off. What is only about
Egypt is left out: European paintings and prints, the "Flight into Egypt", the Alexandria of Virginia, Greek and Roman things
that end before 250 CE, a maker born in Egypt who worked elsewhere, and 97 leaves of an Indian copy "probably based on an Egyptian original".
Why: a museum of the 19th century put the Egypt of the Copts and of Islam into other departments, and the hole followed its
floor plan. The records stand in shards of their own (`met-later`, `cleveland-later`, `aic-later`), so the old lines did not move.

**D251 · The doubt of the source about the land stays in its own words.** "Attributed to Egypt", "Egypt or Syria" and "probably Egypt" are
on the page as the museum wrote them. "Attributed to Egypt, Akhmim" is a link to the place where the thing was made, with the word kept in the
fact "place"; two lands give no link. A museum that names two places has both of them: the interface of the Met gives only one, so
the open-access file wins. A thing that the museum says was made in another land and not found in Egypt is left out. A museum's "Egypt" for the
dirhams and dinars of Abydos on the Dardanelles is not believed. Why: a Mamluk bowl is often "Egypt or Syria", and a museum that
drops the second word invents an origin.

**D252 · The dates of later objects have a reader of their own.** `tools/ingest/lib/later-date.ts` reads parts of a century, decades, months, Hijri
years beside common ones, and "printed 1852". A part of a century ("early 14th century") takes its years from the museum's own numbers, and only when
they lie inside the century that the words name. A ruler is linked only from a table read by hand, and only when the
dates of the object meet the years of the rule (`later-rulers.ts`). Why: the old reader was made for dynasties and gave the year
850 for November 1850; and "al-Mustansir" is three men in this museum.

**D253 · A photograph of Egypt is an object, and it shows the monument that its title names.** The Met keeps 19th-century photographs of Egypt by
Du Camp, Teynard, Greene, Frith and others. Their titles name the temple, so the record has the edge `depicts` to the monument
or the place, from a table that reads the English title (`photograph-places.ts`). A name that nobody has placed gives no link, and
no person is linked from a title. The chapter is that of the day of the photograph, not of the temple. Why: the picture of the
Ramesseum in 1851 belongs on the page of the Ramesseum and in the chapter of Muhammad Ali. Set aside: a link by the
general search for names, which finds "Luxor" in the obelisk of Paris.

**D254 · The first objects of a hall are named by hand, with a reason.** The rule gave importance 1 to a museum's highlight and 2 to a
picture with a findspot. Most Islamic pieces have no findspot, so a Fatimid bowl stood behind a potsherd. `schema/object-importance.json`
names 92 objects with their importance and one line why, and wins over the rule; a run stops when an entry meets no object. A
fragment and the back of a sherd get 3 from the rule. Why: a choice that a reader can check is better than a formula that hides one.

**D255 · A figure with a halo that the museum does not name is not shown.** Every one of the 6,470 new pictures was looked at. Many Coptic
textiles show small figures in the scheme of the story of Joseph or of the childhood of Jesus, and the catalogue says only "Textile
fragment". Where a prophet, or Mary with the Child, cannot be ruled out, the picture stays away and the page gives the link to the
museum (40 objects). Angels, named saints, riders, the figures of Greek myth and unnamed people without a halo are shown. **A leaf of the
Quran may be shown as the picture of an object;** its text is not copied, completed or translated, and the record says so little about it as
the museum does. The earlier decisions did not speak of it. Why: the rule of the museum says "when unsure, do not show", and a page of the
Quran is among the finest things that Egypt made.

**D256 · The harvest of pictures stops where a server says no, and the new pictures have packs of their own.** The picture server of the Art
Institute of Chicago gave 65 pictures and then refused three times; the harvest ended there and is not to be started again without a word
from the museum. The works keep their records and links. One of the 65, a painted nude of 1891, is left out by the rule of D140, and so
are two photographs of the Met, of 1852 and about 1857, of children without clothes. The pictures of the three museums are the family `later` (`later-0001.tar` and on), so the packs of the first run keep their bytes. Why: a
refusal is an answer; and two helpers can pack at the same time (D215).

**D278 · The event behind the name of a village is told in one sentence, written by hand.** Ramzi's dictionary says of many villages
why they are called so, who founded them, or which older village fell to ruin before them. The page of 525 villages now says it in a plain
sentence with the page of the book (`x.event`, `derived/gazetteer/ramzi-events.jsonl`, `08-places.md` 15k). A script only finds the
869 entries that may tell something; each was read, and 344 give no clear event and stay without a sentence. Where the vowels of a name
are not known, the name stays in Arabic letters. Why: this is what a visitor from the village wants to know first, and no rule can read it.
Set aside: sentences made by a rule from the words "named after", which would give thousands, with founders and saints mixed up; and the
field name `x.told`, which the entries of Ali Mubarak have.

## The pictures of the first rank (added with Set 9, second part)

**D300 · Every person, event and monument of the first rank has a picture that a person chose, or a reason why it has
none.** The list `add` of `schema/picture-links.json` gives a record its picture and says why; the list `none` names the
records without one, each with its reason. The pictures come from Wikimedia Commons into a set of their own,
`hand-picked`. Commons stopped the harvest of 24 December 2026 (HTTP 429), so a third list,
`schema/pictures-waiting.json`, keeps the pictures that were chosen and not fetched, with caption and reason;
`13-media.md`, section 12, says how to go on. The check `licences` fails when a record of `schema/first-rank.json` has no
picture and stands in none of the three.
Why: The rules link only what Wikidata names. Nasser, Umm Kulthum, Saladin and the Suez war had no picture, and nobody
could see from the data whether we had looked.
Set aside: the search of Commons by name, taken by a rule. It gives posters, statues, drawings made up in our time and
pictures that an AI tool made.

**D301 · What stands for a person of whom no portrait was made.** A coin, an inscription, a building or a book that bears
the name; the caption says so ("Coin of Salah al-Din (Saladin), struck at Nisibin in AH 578"). For al-Sayyida Nafisa and
the great imams it is the shrine or a book. An invented portrait is not used,
also where Wikipedia uses one: the page of al-Shafi'i lost a miniature that was painted about 770 years after his death. A saint of the Church may have an icon, but not one with
the hand of God in it. No prophet and no Companion has a picture (`schema/no-depiction.json`).

**D302 · One picture leads one page only.** Two hundred pages shared their first picture with another page; thirteen tombs
in the Valley of the Kings opened with one view of the valley. Now a picture chosen by hand counts first, and then the more important page.
The other page takes its next picture. If it has none, it has no lead picture.
Why: A picture that stands for five tombs says something false about four of them.

**D303 · A view comes before a map.** A page opens with a map or a plan only when the museum has no other picture of its
subject. Thirty-one pages did so though a view was there or could be found. The linker holds it (`isMap` in
`tools/ingest/lib/pictures.ts`).

**D304 · A page shows one picture once.** On fifteen pages the photograph of "Now" was also the lead picture, and 37 pages
showed two copies of one plate. The pair now takes another photograph first. When it has only the one that leads the page,
a sentence points to it in place of a second copy; and the gallery leaves the pair's photograph out. A test builds every
page with two or more pictures and counts.

**D305 · Of two copies of one plate the clean one stays.** Commons holds the plates of Prisse d'Avennes twice, once with
the word "rawpixel" printed on the picture. That copy left the museum, and so did the weaker copy of 18 other pictures.
The reason stands beside each in `schema/media-review/commons.json`, with the number of the copy that stays.

**D306 · A picture that is free by the law of one country needs a word on the United States.** The word stands in
`schema/commons-us-grounds.json`, one entry a file, and on the page of the picture. The United States gave back a
copyright on 1 January 1996 only to a work that was still protected at home on that day; a photograph published in Egypt
before 1981 was not (law 354 of 1954: 15 years). Without an entry the file is not copied, as before.
Why: The faces of the Egyptian twentieth century are on Commons under this ground. The museum is read everywhere, so the
ground of one country alone was not enough. Without the pictures the page of a writer or a singer of that time had no
face.
Cost: The rule is our reading of the page of Commons on Egypt. A person who knows the law should read the list once.

**D307 · A caption may be written by hand when the name of a file says nothing.** "Hawass.jpg" or the letters of an
auction house do not tell a visitor what the picture shows. An entry of `schema/english-titles.json` with a reason (`why`,
D317) gives the caption, from the words of the file page, with the date and the maker where they are known. The title of
the source stays on the record.

**D308 · Two braids of human hair stand behind the notice (this narrows D135).** D135 says that worked hair is not human
remains. The braids met-567971 and met-567972 are not worked into a wig or a hair piece: they are hair of a person, cut
and laid in a grave. A visitor meets them now as he meets a mummy: behind the notice.

**D309 · No picture chosen by hand shows a building of our time alone, or a work of art whose maker's rights still run.**
Egypt has no freedom of panorama for the art of our time. So the choice for the Cairo Tower shows it far away across the
Nile. The pictures of new buildings that came with the image statements of Wikidata stay for now; whether they may is a
question for a person who knows the law.

## The river, the first objects and names (added with Set 27)

**D310 · The objects to start with are chosen by hand, by age.** A rule showed the first 24 objects of the first rank, and by the alphabet and the size of the collections they were almost all of the New Kingdom. `schema/start-objects.json` names 48 objects in five ages; three quarters come after the pharaohs. The page says that the AI builder chose them. The later objects of Set 20 (D250 to D256) made this possible: before them the museum had hardly a picture of a Coptic or Islamic object. A nude figure of ancient art keeps its page (D140) but does not stand in this list: it is the first row that a class sees.

**D311 · Villages that had to move say so, and say whose history the page tells.** The 45 places of Markaz Nasr carry names
of the old valley of Nubia. `schema/moved.json` puts one note at the head of each page: the lake covered the valley, the
people moved to new villages near Kom Ombo in 1963 and 1964, and the history on the page is that of the old village. Why:
without it a visitor reads a history of 1478 under a point where no village stood before 1963. The note rests on one page of
the American country study, which names no single village; that every place of the district is meant is this museum's reading.
Set aside: two records for each village, an old one and a new one, because no source gives the points of all the old ones.
Reversible: the file is the only place where the rule lives.

**D312 · The Encyclopaedia of Islam is cited by volume and page of its scan.** Its thirteen volumes were in the library, but their
scans carry no title, so the source record of islam.museum had no volumes and nobody could cite a page. `schema/im-volumes.json`
names the volumes by hand, and `tools/ingest/library.ts` adds them to `derived/library/im-sources.jsonl`. Volume 5 is bound in
three parts: 5-1, 5-2 and 5-3. Why: it is the best single witness for the people and places of the Islamic era; it gave the number
of the dead of the earthquake of 1992 and the teaching of Ibn al-Nafis on the blood. The work is in copyright: the museum cites
it, in its own words, and copies nothing. Reversible: take the entry out of the file.

**D280 · A deploy marks every path that it is about to change before its first upload.** The progress manifest was saved
after every 10,000 writes and when a run failed. A run that GitHub cancels or kills gets no chance to do that. An independent
review killed a run before its 10,000th write and deployed the earlier commit: the plan said "0 changed", and the pages of the
killed run stayed live. Now the first write of a run is the progress manifest with every path to write or delete marked "in
doubt" (no hash). The next run settles each of them. The tests kill a run at every one of its requests and compare every byte
after a roll back. Set aside: taking the paths out of the manifest. The kill tests fail with it, because a page that the
killed run added is then in no list, and no later run deletes it. Cost: one operation for each deploy.

**D281 · The land under the atlas is two files of the media release, with a list of their hashes in git, and a name never gets
other bytes.** `derived/tiles/tiles.json` holds name, size and SHA-256; `publish-tiles.mjs` brings a missing archive to
`egypt/tiles/` in the workflow "Media". It refuses changed bytes under a live name, because `/tiles/*` is kept for a year and
the map reads an archive in ranges: a visitor would get parts of two files. Set aside: a family of packs (a tar file around
one large file adds a step and nothing else); an upload from this Mac (nobody could repeat it from the repository).

**D282 · The graph Worker is deployed by the same two workflows, before the site Worker, and the state of the database never
stops a deploy.** The site Worker binds the graph Worker by name, so the order is given. The four connection values travel as
JSON on the standard input of `wrangler secret bulk` (as D21). The site is complete without the graph, so an empty or paused
database is a warning in the run summary, and the explorer tells its visitor that the service is resting. Missing or refused
credentials are red: they are a defect of the deploy and not a state of the database. Set aside: a deploy that waits for the
sync (a paused Free instance would then stop a correction of a text).

**D283 · The smoke test asks for every part that the museum promises.** The first version tested the home page, a sample of
pages and three media files. A deploy without the land and without the graph would have ended green. Now `--parts
atlas,media,texts,graph` asks for each part with the request that a visitor's browser makes, and a missing one is red with one
sentence. The deploy workflows ask for all four, with no condition around it, and a test holds that.

**D284 · The Free instance is kept awake by the Worker and, independent of it, by a workflow that the owner starts.** The instance pauses after
72 hours without activity, and the weekly sync is too rare to prevent it. It also skips an empty database, so before the first
sync it writes nothing at all. "Neo4j keep awake" writes the Worker's own heartbeat statement when the owner starts it. It has no timer: with one, a merge
would start writes to the database before the owner has started anything. The owner can switch a timer on. A red run
is the message that the instance is paused. Set aside: a sync on every day (it reads the whole database to write one mark); a
heartbeat that only reads (one source says that a read does not count).

**D285 · A workflow that holds a secret installs nothing beside it, gives it to no command line, and asks who started it.** The
check of Neo4j installed an unpinned package in the job that held the password. It uses the museum's own client now. The check
of Cloudflare gave the token to `curl` as an argument; it goes through standard input now, and the names of the account's other
buckets are not printed any more, because the log is public. All seven workflows with a secret have the same first step.
`tests/deploy/workflows.test.js` reads every file of `.github/workflows/`, so a new workflow meets the same rules.

**D286 · "Deploy UAT" fetches `main` before its checks.** The check `addresses` compares the records with the published
version. A checkout of a branch does not hold it, so the first plan of a branch failed (run 51633607985). A checkout of `main`
holds it, so the production workflow needs no fetch.

**D287 · The limit of 30 minutes in "Validate" stays.** In the ten last successful runs of 24 December 2026 the
longest job took 8 min 37 s.

**D313 · A page for the press and a page on how to help; money only by a link.** islam.museum has a press page and a support page
with seven ways to give. This museum has "For the press" (one sentence, figures read from the data, what may be reused) and
"Help the museum" (corrections, sources, photographs, use, code). It takes no money of its own: opening an account for gifts is
the founder's to decide, and a second set of buttons would split what goes to one budget. The page links to islam.museum's
support page and says so. Reversible: two files in `content/en/pages/` and two links in the footer.

**D290 · No two pages share a title.** Where a label stands on more than one page, the title of the page, its line for search engines and "How to cite" add what tells the records apart: the short name of the museum and the number there for an object, the years for a person, the district or the governorate for a place. The large heading stays short, and the number stands under it. The check `built` fails when two pages have one title.
Why: 68,739 pages shared a title with another page; 4,138 were called "Amulet". A list of search results, a row of browser tabs and a citation were useless.
Cost: A title is longer, and a new source of objects needs a short name of its keeper.
Code: `site/lib/titles.ts`; `tests/titles.test.ts`.

**D291 · The day of the edition is in one small file, not in the pages.** The line "How to cite" ends with the day of the state of the museum that was read. A script reads the day from `/about/cite/edition.json`. Without JavaScript the line says where the day stands.
Why: A citation needs an edition. A day in the HTML would change 132,000 pages with every build (decision D18).
Code: `site/lib/edition.ts`, `citeLine()` in `site/templates/parts.ts`.

**D292 · A caption is never the name of a file.** A label or a description that is a raw file name is replaced by the plain words in it, or by the label of the thing that the picture shows. The check `built` fails on a file name in a caption or in an alternative text.
Why: 180 captions read like "IMG_4312.JPG". A blind visitor heard them letter by letter.
Code: `site/lib/pictext.ts`; `tests/pictext.test.ts`.

**D293 · The owner stands beside the number of a tomb.** "KV11" is shown as "KV11, tomb of Ramesses III", where a record names the owner: the names and the line of the tomb, the findspot that a museum gives for an object out of it, or a person who was buried in it. Where the records name nobody, the number stays alone. The name of a file is no source: "KV39 Amenhotep I" is a theory.
Why: Only a specialist knows who lay in KV11.
Cost: 147 of 491 numbered tombs have an owner in the records. KV10 is not among them.
Code: `site/lib/tombs.ts`; `tests/tombs.test.ts`.

**D294 · "Later" and then "earlier" leads back.** The compass of a ruler follows the list of the rulers. Each ruler stands in it once, at the first rule, and a governor under a caliph, a sultan or an emperor stands in a line beside it.
Why: Later from Hatshepsut led to a person who was not the next ruler, and earlier from there led somewhere else. A visitor with a remote control has no other way.
Cost: People who did not rule still go to the nearest year, and that way is not always the same in both directions.
Code: `site/lib/succession.ts`; `tests/rulers.test.ts` walks the whole line both ways.

**D295 · Every record has a way on.** A record with no year and no place on the River gets the one before and the one after in its own list, and the list itself.
Why: 74,630 of 119,158 records had no direction at all. In Room mode they were the end of the road.
Code: `site/lib/ways.ts`, `compass()` in `site/templates/record.ts`.

**D296 · A remote control with four arrows and Enter is enough.** Room mode loads a small script that gives every key a meaning and names it in a quiet line at the foot of the screen. The browser check walks from the home page into a show, through a door of the night picture, and from Hatshepsut to Thutmose III and back, with these keys only.
Why: On the home page no arrow did anything, and nothing on the screen said so.
Cost: In Room mode the arrows move by 70% of a screen and not by a few lines.
Code: `site/scripts/room.js`.

**D297 · A low screen gives its height to the page, and a large one makes the letters grow.** Below 30 em of height the header has two low rows and no search field. In Room mode the type grows with the screen from 1920 × 1080 up.
Why: On a phone held sideways the search field was 25 px wide and the heading of the page stood under the fold; on a television of 3840 × 2160 the text was 19 px high.
Code: `site/styles/shell.css`, `site/styles/locator.css`, `site/styles/room.css`.

**D298 · The show divides a slide that does not fit.** After three steps of smaller type the end of a slide goes on to a slide of its own. The count in the bar counts these slides, and no slide carries a second count.
Why: One slide of the Rosetta Stone had 507 words and was 398 px taller than a full HD screen: the end of it could not be read in a class. "8 / 12" and "7 of 10" stood on one screen.
Cost: The number of slides depends on the screen. The writer still keeps a part to 120 words and a view to 90.
Code: `site/scripts/show.js`.

**D299 · Time opens with pictures and folds its lists.** Each chapter opens with one picture that was chosen by hand and looked at, with a caption that says only what a record or the holder says. The story stands before the facts. The page of the rulers is thirty folded chapters. Of the six pictures at the heads of the halls one is of the pharaohs; the others are Mamluk, Coptic and modern.
Why: The page of the Fatimids began with a table of two rows. The rulers were a page of 78,500 pixels. Five of six halls showed a pharaonic or Roman object, in a museum that says that all ages weigh the same.
Cost: The pictures of Beni Hasan, the High Dam and the year 1919 are small files (600 to 800 px). When a harvest brings a better picture for a chapter, somebody has to put it into the file.
Code: `site/config/openings.json`, `site/lib/openings.ts`, `site/styles/time.css`; `tests/openings.test.ts`.

**D314 · The parts of the River open like the chapters.** Each of the eleven has a picture chosen by hand, a jump list and an
account; before, a visitor met only lists. `site/config/openings.json` names the pictures.

**D315 · The first row of objects is chosen by a rule, not by the alphabet.** By name alone, five chapters opened with coins of one
value and one with six bracelets. `site/lib/front.ts` takes the highest rank, then objects with a picture, then one of each name.
The whole list keeps its order. Set aside: three objects for each chapter chosen by hand, because a list by hand grows old with
each harvest.

**D316 · "Before 1968" gives no chapter.** Fifteen objects carry only the year in which a museum had them. The museum had put
textiles of unknown age into the age of Nasser. Such an object has its page and its place in the lists, and no chapter.

**D317 · A title that degrades people is replaced, and the title of the source stays as a name.** One photograph of 1852 is the first
case. `schema/english-titles.json` takes an English title only with a reason. Titles that name a trade, a faith or slavery as such stay.

**D318 · The Pharaoh of Moses and his minister Haman have the museum's own accounts.** islam.museum's text gave one modern
preacher's view as the whole story of Haman. The new text tells the Qur'an's words, the Egyptian story of the winding canal, and
the two views on who he was, and gives no verdict.

**D319 · A year before 664 BCE from Wikidata is "about" that year.** Wikidata gives 2609 BCE for the death of Sneferu and 16 April for
the battle of Megiddo as if they were certain, while the chapters say "c.". `tools/ingest/lib/early-years.ts` makes them one: no
bare year, month or day of that age. The dates of objects stay as the museums give them, because the museum is their witness.

**D320 · A known day has one year of the Hijra.** For a year alone the page gives both ("563–564 AH"). With a day it gives the one that
holds it. A day near the new year keeps both, because the calendar is computed and old days are counted in two ways.

**D321 · The Egyptian Muslim Brotherhood is named, neutrally, until the founder rules otherwise.** A reviewer found that the US
Treasury listed the movement on 13 January 2026. The founder's rule is a block on listed organisations "exactly as in islam.museum's"
document, and that document says that the Brotherhood in general is not blocked. The founder had the question before the build and answered
"Keep the rule as it stands; no new ruling". To extend the block would be a new ruling, so the agent does not make it. Until the answer:
no link to the movement's own media, one page and not two, no membership of a living person (D273). The question stands in
`18-open-points.md` and is put to the founder before the first deploy.

**D322 · A title before a name is dropped when nothing has the name with it.** "الملك فاروق", "الرئيس السادات" and "President Sadat"
found nothing, because the records have the bare name. The search asks again without the first word and says so on the page.
Why: Egyptians write a title before a name. Set aside: titles as stop words of the index. "King Mariout" is a town, and "السيدة زينب" a quarter; their title is part of the name.
Cost: The list of titles is written by hand (`TITLES`, `KINDS`). The check of the index asks without this help, so that it cannot hide a gap.
Code: `untitled`, `lookup` in `site/scripts/search-keys.js`; `tests/search.test.ts`.

**D323 · Famous names have a short table by hand, and the guides know Arabic.** 15 rows say which records come first for "صلاح الدين",
"mary" or "christmas"; 600 Arabic words lead to the 112 guides, and every exhibit and hall can be asked for in Arabic.
Why: No rule of points can know that "الحسين" is the mosque in Cairo and not Umar Makram, whose full name holds the word. A table is honest: it can be read, and the build stops when a record is gone.
Cost: 71 KB for the file of the guides, once for each visit of the search page. New exhibits need a guide with Arabic words, or a test fails.
Code: `schema/search-guides.json` (`ar`, `lead`, `first`), `site/lib/guides.ts`, `answer` in `search-keys.js`; `tests/guides.test.ts`, `TYPED` in `tools/check/search.ts`.

**D324 · A crossing with no record is a name with a 0, and no link.** 83 of the 330 pages of one reach in one chapter are empty. The
tallies no longer lead there, a line says what the number counts, and the empty page leads to the two accounts.
Why: The page of the Eastern Desert in the Old Kingdom said that the museum has nothing, while the account of the reach tells of a king of that time in Wadi Hammamat. The records there have no date.
Cost: The pages stay, because the four directions pass through them.
Code: `crossingLine` in `site/templates/axes.ts`; `along.note` and `crossing.*` in `site/strings/en.json`; `tests/start.test.ts`.

**D325 · The exhibit stands at the head of the page of its subject.** 35 records are the subject of an exhibit, or of one part of it. The
card of the exhibit, with its picture, comes before everything else on the page of the record.
Why: "Islam in Egypt", "Christianity in Egypt" and "History of the Jews in Egypt" were a name and one line, with the exhibit behind a small link far down. Set aside: a rule from the links of the exhibits, because an exhibit names up to 99 records and has one subject.
Cost: A new exhibit needs a row by hand. Beside the name of a prophet the card has no picture.
Code: `site/config/exhibits.json`, `site/templates/exhibit.ts`; `tests/start.test.ts`.

**D326 · The hall of writing begins with nine chosen by hand.** Sinuhe, the Book of the Dead, Callimachus, the last hieroglyphs, Shenute, al-Maqrizi,
Cavafy, Naguib Mahfouz and Nawal El Saadawi, each with a line that repeats its own account. (It began with six; Greek and Coptic were missing.)
Why: After four boxes the hall went on with names of languages and single signs. Set aside: the first by rank, which are texts of the pharaohs and a book of French engravings.
Cost: Nine is a small number for five thousand years. The exhibit on books has more.
Code: `site/config/writing.json`, `firstWritings` in `site/templates/start.ts`.

**D327 · A line that says only "Building in Egypt" is not shown in a list.** The list names the kind already. The home page has a line by
hand for the house of al-Suhaymi (`age_lines` in `site/config/site.json`).
Code: `saysNothing` and `lines` in `site/templates/parts.ts`.

## Captions and old pictures (added with Set 09, second part)

**D328 · A caption is made plain by a rule, and by hand where the rule finds nothing.** A reviewer read "121012-N-WO496-004 SUEZ CANAL"
and "... at Luxor - panoramio" under pictures. A rule takes the marks of collections and cameras away from the names of files on Wikimedia
Commons (`tools/ingest/lib/plain-caption.ts`); it changed 2,328 captions. 218 more were written by hand, from the words of the file page
and after a look where the page says little. The name of the file stays on the record as its source.
Cost: a rule can cut a word that a person would keep. The name of the source stands on the page of the picture.

**D329 · An object may borrow a picture that the museum holds, by hand only.** The Narmer Palette, the bust of Nefertiti, the mask of
Tutankhamun and six more objects of Wikidata had no picture, although the museum held one for the page of a king. The linker gives them
one from the list `add`. For the palette it is a photograph of a copy in Toronto, and the caption says so.

**D330 · A thing that a person left stands for a person without a portrait.** Shoshenq I has a ring with his name, Senusret II a jewel,
Tawfiq his tomb, Tuman Bay the gate where he was hanged, al-Shafi'i the cemetery that bears his name. The caption says what the picture
shows, so nobody takes it for a face. When the chosen picture of `schema/pictures-waiting.json` comes, it goes first.

## Names as people write them (added with Set 32)

**D331 · A short word may differ, when a longer word carries the query.** "Meet Ghamr", "Shebeen El Kom" and "Sers El Lyan" are the
spellings on road signs and in letters, and all three found nothing: one word of the query had a skeleton of two letters, and the whole
query was given up. Now a short word is compared too, and a name of short words only is compared as one word. Set aside: a table of
spellings ("meet" for "mit"), which would grow for ever. Cost: "Menia El Qamh" also shows two women whose names sound like it; they
stand under the heading "written in a similar way".

**D332 · A governorate after a name says which place is meant.** "Tala, Monufia" keeps the Tala of Monufia. The page says what it did.
Set aside: the districts, because a list of 350 names with their Arabic forms would be loaded by every visitor.

**D333 · A part takes no chapter from a whole that lasted through many.** Seven hieroglyphic signs and the art of Amarna stood in
the chapter "Before writing", because the script and the art of Egypt began there. The rule for offices (a holder of "pharaoh" takes no
chapter from the office) now holds for "part of" too. Cost: these eight records have no chapter.

**D334 · Gods, subjects and groups show a thing of the museum, chosen by hand.** The page of Osiris had an account and no picture, while
the museum holds hundreds of statuettes of Osiris. The picture linker knew only the classes that a Commons category describes. Now a god,
a subject and a group can have a picture by hand, and 90 have one, chosen from contact sheets by the AI builder. Set aside: a rule that
takes the best object by itself (it chose a worn grain figure for Osiris). Cost: a new subject has no picture until someone chooses it.

**D335 · Four kinds of hard fact are looked for in every text.** Three reviews found the same fault: a page that we cite tells of killing,
slavery, plunder or persecution, and our text does not. `tools/cite/hard-facts.py` lists such places for all four kinds, and the list is read
before each launch. It is a list for a reader and not a check that stops a build, because nine lines in ten are another sense of a word. Cost:
about 270 lines to read each time, and the reader must know the museum's texts.

## Which web pages are read (added with Set 36)

**D336 · A web page is a source only when the site's `robots.txt` lets a program read it to cite it.** The brief says to respect
`robots.txt` and to stop when a site says no. Harvests did; single news pages were not looked at. The files of all 81 sites were read on
24 December 2026: five sources, four of Al Jazeera and one of Religion Unplugged, went out, and other sources took their place. What counts
is what the file says about a page that is read to be cited: UNESCO forbids training and allows reference, so its pages stay. The list
is `schema/closed-sites.json`, and the check `closed` keeps it. Sources inside islam.museum's own records are copied read-only and are not
judged here. Set aside: a check that asks every site on each run, which would make CI depend on 81 servers. Cost: a site can change its
file later, and nobody is told.

## Political bodies of our time (added with Set 36)

**D337 · The April 6 Youth Movement, the Supreme Council of the Armed Forces and the Giza church fire of 2022 stay.** The search for missing
subjects brought them in, and the helper left them to be judged. They are part of the history of the country, no list of terrorist
organisations names them, and their records hold dates and places and no judgement. The rule for a body like these: a neutral line, no praise and
no blame, and an account only when sources of more than one side can be cited. Set aside: leaving modern politics out, because the brief gives every
period its full weight. Cost: such pages must be read again when the country changes.
## Pictures for the well-known records (added with Set 36)

**D338 · A museum or a library shows the picture that Wikidata names, and nothing from its category.** The linker left out the class
`holder`, so the page of the Egyptian Museum had no picture. Now it takes the image statement, as it does for a person. The Commons category
of a museum holds everything that stands in the museum, so it would put a stela where the reader expects the building. Set aside: a picture
of each museum by hand, which is needed only where Wikidata names a building of our time (D309) or a small file.

**D339 · A new museum in Egypt is shown by a hall with old things, and not by its front.** The Grand Egyptian Museum, the Nubia Museum and
the Luxor Museum are buildings of our time, and Egypt has no freedom of panorama for them (D309). Their pages show the staircase with the
statues, a carved stone and a statue. For an airport, a stadium and a new mosque there is no such picture, and the page says nothing in its place.

**D340 · A plan by a free author stands for a tomb that nobody can photograph.** Most of the small tombs of the Valley of the Kings are
filled with sand or closed, and the pictures of the valley show no single tomb. The view, plan and section of R. F. Morgan (CC BY-SA 3.0)
show what is known of each. A drawing that rebuilds a lost building says so in its caption: "a reconstruction drawing", "a drawing from a
3D model". Set aside: one view of the valley on twenty pages.

**D341 · Single entities of Wikidata are read from `Special:EntityData`.** The harvest took what names the country Egypt. The Arab League names the
city of Cairo, so it was missing, although it was founded in Cairo and sits there. `schema/wikidata-more.json` is the list of such subjects, and
`tools/ingest/wikidata-more.ts` asked the API for them under `/w/`, which the `robots.txt` of Wikidata closes to robots. The same file allows
`/wiki/Special:EntityData/` by name, so the tool reads that address now, one entity at a time with a pause, with the client name of the brief.
The robot policy of Wikimedia (read on 24 December 2026) asks robots to honour `robots.txt` and, in the same text, gives rules for programs that
use the action API: one request at a time and fewer than five in a second without an account, a clear client name, many items in one request. So
the tools that still need the API (Commons files with their licences, labels, the test pictures of the hieroglyphs) keep to those rules. Where an
address that `robots.txt` allows gives the same thing, a tool uses that address.

**D342 · A fact card prints no statement that only a database needs.** `tools/ingest/lib/odd-facts.ts` leaves out facts that a class cannot have
(the occupation of a legend, the citizenship of a library), "part of: list of …", and words for a period that say less than the date beside them.
A list of founders names Egypt too, where the source does. The three statements that were simply wrong stand in `schema/record-fixes.json`.

**D343 · The Penn Museum's data file stays, and its pages are not read.** The `robots.txt` of www.penn.museum names ClaudeBot, Claude-Web and
anthropic-ai. A fresh reader found this on 24 December 2026. What the museum holds of Penn is one file, `Penn_Museum_Collections_Data.csv`, which
Penn gives to everybody under CC BY and which was fetched once, on 23 December. A licence to use a file is a clear yes from its owner, so
the 7 shards of records stay, and so do the 17 texts that cite them. `penn.museum` stands in `schema/closed-sites.json` now, and the check `closed` lets
through only a source of the kind `museum-collection` with an open licence. Twenty pages of the site had been opened to learn the unit of its
sizes (D231), before anybody read that `robots.txt`. That was a mistake by the rule of D336, and it is not repeated. Set aside: taking the 7 shards out, because
Penn wants its data to be used. Cost: a new export must be fetched by a person.

**D344 · A site that answers with a bot check is not asked again, and what was read before stays.** The pages of "Digital Egypt for Universities"
(University College London) and of Smithsonian Magazine were read on 24 December 2026, when their `robots.txt` allowed it and the servers
answered. Later on the same day both answered 403, UCL with a page that wants to know whether a person is there. The brief says never to
get around a bot check, so nobody asks them again. The sentences and the links stay: they were true to the page when they were written, and a visitor's
browser opens it. Cost: nobody but the writer has compared those sentences with their pages; `docs/engineering/18-open-points.md` lists them.

**D345 · A person's page lists the books of the library that the person wrote.** The museum cites more than 500 books, and many of their
authors have a page: Petrie, al-Jabarti, Lane, Budge. Nothing led from the one to the other. `schema/book-authors.json` names 117 people and 288
sources, and `tools/ingest/lib/book-authors.ts` puts the relation "Author of" on the person's record, marked as made by the library and not by
Wikidata. The list was made by matching names and then read row by row, because a match of names is not enough: catalogues name editors,
translators and writers of forewords as authors, and a professor of our time bears the name of the historian al-Dhahabi. A test demands that each
person and each book of the list is a record. Set aside: a relation computed from the author field in each build, which would bring those mistakes back.

**D346 · Whom our own texts name gets a page.** Readers met Weigall, Josephus, Rib-Hadda and the Land of Punt in the texts and could not open
them, because the harvest asked for what names the country Egypt, and these entities name another one. A list of the names in the texts without a
page gave 201 subjects. Each was looked up by its article title, its Wikidata label was read, and `schema/belong.json` says for each person without a tie in the source what ties that person to
Egypt. A subject gets in for its part in the history or the study of Egypt, not for fame. Names for which no page of Wikidata was found stay plain text
(James Baikie, J. G. Milne, Edith Butcher). Byblos, Ugarit and Tyre came in for the same reason, by `schema/place-notes.json`.

**D347 · The name of a page stands in plain English letters.** GeoNames wrote "Abū al Maţāmīr al Baḩrī", a library catalogue "ʻAbd al-ʻAzīz Qūṣī",
and Wikidata gave the poet Khalil Mutran as "Halil Mutran" and a finance minister as "Mustafa Fahmi Paşa". A visitor from that town, or of that
family, would not know the name. `tools/ingest/lib/plain-names.ts` now writes the label of every place, person, building, group and work without the marks of a
scholar's alphabet, drops the ayn at the start of a word, and keeps it inside a word ("Abu Za'bal"). The scholar's form stays among the names of the
record, so nothing is lost and the search finds both. Names in Turkish, French and other Latin alphabets keep their letters. 64 names that a source
wrote in Turkish, without vowels ("ʿzẗ lṭfī") or with a slip were put right by hand from the Arabic name in the same record
(`schema/record-fixes.json`, `labels`). Addresses did not change. Objects keep the title of their museum. 9,293 labels changed.

**D348 · In a year in which one chapter follows another, the day decides.** The chapters of the timeline meet in twelve years: 868, 969, 1171, 1250, 1382,
1517, 1798, 1882, 1922, 1953, 1970 and 2011. The ingest had put the whole of such a year into the later chapter. So the school of Bahr el-Baqar, bombed in April 1970, stood in the years of
Sadat, and the battle of Mansurah, fought by the last Ayyubids, in the years of the Mamluks. `FIRST_DAY` in `tools/ingest/lib/chronology.ts` now holds the first day of
each later chapter, and `chapterForDate` compares the date of the record with it. An event that goes on over that day belongs to the later chapter: the Fatimid conquest of 969 is
Fatimid. A record that knows only the year goes to the later chapter, as before. The years between the French
expedition and Muhammad Ali had no chapter: 1801 belongs to the expedition now, and 1802 to 1804 to Muhammad Ali. 37 records moved. A person still gets the chapter from the years in office or, without them, from ten years before death, because a life has no single day.
A row of `schema/record-fixes.json` (`rels`) with `"alone": true` names the only chapter of a record that the rule would put wrong, such as a foreign statesman.

**D349 · The rulers get their accounts first, and after them the people whom most languages know.** Counting showed a gap that nobody had seen while reading: 762 kings, queens, princes,
sultans and governors had a page with facts and no story, while many scholars had one. The writers took 501 of them: the kings with an article in 16 or more Wikipedias, the queens and princes with 12 or more, and the sultans, governors and viceroys. So the rulers came first, from the first dynasty to the last king. After them came the people of
Egypt with the most articles in the Wikipedias of the world. An account is written only when our sources tell something that the person did or that was done to the person. Where they have a name
and a year, the page stays a card with facts, and the open points say so. 513 of the 762 are of this kind after Set 38, most of them queens
and princes with a tomb or a title, and kings of the times between the kingdoms who left a name in a list. Set aside: a short text for everybody, because a text that says "little is known" a hundred times fills
pages and tells nothing.

**D350 · What counts as a "no" in a `robots.txt`.** A file that shuts out ClaudeBot, Claude-User, Claude-Web or anthropic-ai from a page is a no, also when it means only the training of
models, unless the same file says in words that a program may read a page to answer or to cite. Dawn and UNESCO say that, and their pages stay. Pleiades shuts its pages in the same way and gives its whole
data to everybody under CC BY: the museum uses the data file and reads no page, as with Penn (D343). A site that cannot be reached, or that answers 403 or 429, is not asked again.

**D351 · Nobody who died before the Arab conquest spoke Arabic.** Wikidata gave the vizier Rekhmire and the queen Tjuyu "language: Arabic", because someone had filled a table with the
language of the country today. `tools/ingest/lib/odd-facts.ts` leaves "Arabic" and "Egyptian Arabic" out when the last known year of a person is before 600. 32 lines went. "Old Arabic" stays: Plutarch
says that Cleopatra spoke the language of the Arabians.

**D352 · A god is shown by an old work, and not by a drawing of our time.** Wikidata names a vector drawing for Aker, Nun, Shai and other gods.
Such a drawing is neat, but it is somebody's idea of today. Their pages show a relief, a papyrus or a statue whose own file page names the god,
and a god without such a picture has none. For states and topics the same holds: 19 states show a thing of their time from the museum's own
collection. An animal that died out millions of years ago can only be shown by a bone or by a painter; then the caption says that an artist
imagines it. Set aside: a drawing for every god. Cost: Aker, Heka, Hu, Sah, Shai, Wadj-wer and some others still have no picture.

**D353 · Nothing jumps while a page loads.** On the first live evening Chromium measured how far the pages move over a real network: 0.51 on the atlas, 0.24 on the search, 0.17 on the connections and 0.15 on
the hall of Time, where web.dev calls 0.1 the limit. Every file on the building machine arrives at once, so no local check had seen it. Four causes, four repairs. A picture had `width: auto` and so no size before it came: it takes the
width of its attribute now, and `object-fit: contain` keeps its shape. What a script writes (the map, the answer to a search, the graph) has its room from the first paint, and a script that does not arrive gives the room back. The four
switches of the atlas are in the page and not made by the script. The two main typefaces are asked for in the head. `tools/check/browser.ts` now loads every sample page over a slow network, at two sizes, scrolls down, and fails above 0.1.
Set aside: `font-display: optional`, which never moves a word but shows a first visitor another typeface; and a preload header from the Worker, which the local checks would not see. Cost: the line with the typefaces is in every page, so the next
deploy writes all pages once.

**D354 · An office outside a life belongs to somebody else.** Wikidata made the prime minister Mustafa Fahmi, who died in 1914, Minister of Public Works in 1949: that was another Mustafa Fahmi. An
office or a team whose first year lies before the birth, or more than one year after the death, is left out with the whole statement, because nobody can say which half of it is right: it may be a namesake or a slip of the pen (a footballer born in 1995 "since 1920"). A marriage keeps the
partner and loses the impossible year, and so does a wedding before the age of twelve. A child can be a caliph or a sultan, so an office of a child stays. A last year after the death goes alone: Berthollet, who died in 1822, was no member of the Institut d'Égypte until 1901. Dates that the source knows only as a century or as "about" are not compared, and no date before our era is: there two chronologies give one king two sets of years. Two people were the other way round: the ministries of Nagib Iskander and Rashwan
Mahfouz have a source and their years of death have none, so the years of death went (`schema/record-fixes.json`). Ten records changed. Facts after a death stay: a grave can move and an honour can come late.

**D355 · A son by adoption is not shown as a son and no more.** The page of Severus Alexander said "Child of Elagabalus", his cousin, who was five years older. Rome's emperors adopted the men who were to follow them.
Wikidata says so in a qualifier that the ingest had dropped. It is read now (`tools/ingest/lib/kinship.ts`): 15 parents have the mark "by adoption". Where the natural father has the higher rank, as for Augustus and Justinian, the
adoptive father is named too. The words of doubt are read in the same way, from the statement of the child or, where only that has one, of the parent: 7 "disputed" (among them the mother of Cleopatra VII and both parents of Henutmire), 8 "presumably", 5 "possibly", 1 "probably" and 1 "allegedly". So the page of Tutankhamun has "in the source:
possibly" beside Akhenaten, and that of Caesarion "allegedly" beside Julius Caesar. The mark stands on the pages of both people, in the place where a doubtful findspot has its own. Set aside: leaving the adoptions out, because they explain who ruled after whom. Not covered: a
doubt that Wikidata does not mark.

**D356 · A link to the museum shows a picture everywhere.** The pages named an AVIF file as their preview. A test of December 2024 found that Facebook, WhatsApp, Threads and Pinterest show such a file, and that Bluesky, Discord,
iMessage, LinkedIn, Mastodon, Slack and X do not ([joost.blog](https://joost.blog/use-avif-webp-share-images/), read on 25 December 2026). So every picture that may be shown has a card now: a JPEG of 1200 × 630, with the whole picture on
the night ground of the museum, never cut, because a chat that cuts the middle out of a tall statue shows its belly. A page with no picture gets the card of the museum, Egypt at night (`site/static/share.jpg`). Human remains
and hidden pictures have no card. This breaks the rule "one format" of `13-media.md` for this one use, where the reader is no browser. Set aside: WebP, which all eleven places of the same test show; the documents of Facebook named only JPEG, PNG and GIF
([ctrl.blog](https://www.ctrl.blog/entry/webp-ogp.html), 2022), and a JPEG of 48 KB is small enough. Set aside too: a card with the title written on it, because the platforms print the title beside it. Cost: 31,670 files, about 1.5 GB in the bucket, for every picture that may be shown and not
only for the 24,000 that a page puts first today: the first picture of a page can change. We have not seen the cards in the real apps yet: that needs an account in each.

**D357 · Five pictures more behind the rules, found by a reader with fresh eyes.** The reviewer of Set 41 looked at 400 objects of late antiquity and at all pictures of people, because a card carries a picture into places where no notice
stands beside it. A loose braid of human hair (met-479781) was open, although two such braids stand behind the notice (D308): the word rule took every braid for a wig. The rule no longer does. Four pictures are hidden now by
"a doubt is decided for the flag": a hanging with three figures with raised arms under the sign of Christ (cleveland-151044), a figure with raised arms under Greek letters (cleveland-131998), and two bracelets from Maghagha
(met-446224, met-454699) of the same kind as two that were hidden before. A third bracelet (met-446225) has squares and circles and no figure, and stays. Their pages stay, with the link to the holder. The four are out of the packs and of the release; the
bucket still has their files until somebody deletes them there (`06`, section 10).

**D358 · The Worker judges the age of its edge copies, and the smoke test compares every stylesheet and script.** The deploy of sets 38 to 41 (run 51732654403) went red: the edge of the zone gave the old `site.css` for more than 50 minutes,
although the copy said five. Seven more stylesheets and scripts were old, and the test named none of them. With them the live atlas showed four filters named "undefined": a new list of places, read by an old script. Each copy now carries the time at
which it was made, and one that is too old, or has no time, is not used. The deploy form has a new field, `announce_all`, because a run that stops at the smoke test tells IndexNow nothing and the next one finds no change. The reasons and what was set aside: `06`, H26 and H27.

**D359 · The hard block is the engine's list, and it reads every file.** The eight museums after this one share an engine, and its builders compared it with our code and named 31 differences. The largest: our block list had 6 patterns and read some folders, line by
line. The engine's has 82 entries and finds names over two lines, in addresses, in other scripts and with look-alike letters. It now reads every tracked text file and every file name here, and prints the number of an entry, never its name. Eight harmless strings
that it finds were read one by one and stand word for word in `schema/blocked-reviewed.json`. Set aside: exceptions by file or by pattern, because the next text in that file would pass unread.

**D360 · While the graph database is being loaded, the explorer answers and keeps nothing.** A load writes in many steps, and an answer in between can mix old and new facts. The engine lets its graph service rest during a load. Here it goes on: a load that fails would
otherwise close the explorer until a person comes. The Worker sees the mark of the load, answers, and lets nobody store the answer. The sync also refuses to take away many relationships, and every part asks first whether the database carries this museum's stamp.

**D361 · The records decide what is uploaded, and a deploy checks more before it writes.** The upload of pictures asks each record: a hidden picture, or one without a licence to copy, is refused, and so are new bytes under an old name. All 120,930 files of today pass.
The deploy bundles both Workers before the first page goes out, refuses a build with fewer than 130,000 pages, never skips the look for the pictures, and asks whether islam.museum's cleanup spares our folder. After it, the smoke test compares the "not found" page
and looks one name up in the search.

**D362 · A statement on a record with two sources says which one.** 43 records had one that did not. The order of the chapters now names its source. The library's links from a person to a book need none: the edge leads to the book, and the book is the source. Three Arabic
names of events had been written by the museum itself; two are gone, and the third has the form that Wikidata gives.

**D363 · The lists have permanent addresses too.** The check `addresses` knew records and stories only. The 5,708 pages that are no record now stand in `site/addresses.lock`. Later pages of a list are left out: their number follows the records.

**D364 · The words of a search stay on the device.** The address of a search was `/search/?q=…`, so the network saw the words. It is `/search/#q=…` now; a browser sends that part to no server. Old addresses are still read. Without scripts the form sends the words as before,
because it has no other way, and the privacy page says so.

**D365 · Four of the 31 differences stay.** "No known copyright restrictions" is still copied (D145; the question is with the founder). The open data still lists the records of hidden pictures, because the brief says "described and linked", and they give only the page of
the source (D134). The preview card of a contested record is not blocked by a rule of its own, because none of the 29 has a picture. The files of hidden pictures in the bucket are listed by the Media workflow, and a person deletes them.

**D366 · The harvest tools refuse a closed host before the first request.** On 23 December 2026 the harvest had fetched 1,328 pictures of the Smithsonian from `ids.si.edu`, whose `robots.txt` closes it to all robots but named search engines, five from `iiif.micr.io` and two
articles from two journals that name Claude's agents. Nobody had read those files first; another session found it on 26 December. None of these files is on the site: the 4,392 objects of the Smithsonian show their text and a link to the holder. The hosts now stand in
`schema/closed-sites.json`, and `scripts/common.py` refuses every host of that list. The founder had the files deleted on the same day. Their lines stay in
`manifests/harvest_manifest.jsonl`, because that list says what was fetched and when; the files themselves are gone.

**D367 · The content-safety screen of the import reads more links, and a private list.** The screen reads names, descriptions and the links of an entity in Wikidata. It now reads the links "allegiance" and "affiliation" as well. The words of a source do not always
say what an entity is tied to, so the openings of the articles on modern people, groups and events were read by the same screen, and every hit by a reader. What is left out that way stands in a private file of the harvest folder (`private/read-out.json`), and the
import stops without it. The repository holds neither the list nor codes made from it: a Wikidata id is a short number, and whoever hashes all of them can read such codes back.

**D368 · The data of OpenStreetMap comes from the planet file in its public bucket.** The first extract came from `download.geofabrik.de`, whose `robots.txt` closes it to all robots but pyosmium. The founder said: rebuild it. The planet file of 21 December 2026 came
from the bucket `osm-planet-eu-central-1` on AWS, which OpenStreetMap's foundation manages for open access and which has no `robots.txt`; a rectangle around Egypt was cut from it. A rectangle holds parts of the neighbours, so the tools cut everything to the border
that OpenStreetMap itself draws for Egypt (`egypt_area` in `tools/maps/geodata.py`, and `scripts/gazetteer.py`). The two files were compared, element by element. Inside Egypt all 5,521 lines of the Nile, the canals and the border are the same, point for point; the river
kilometres, the dams and the line of the Suez Canal are the same; and 3,205 of 3,206 places are the same. One hamlet was mapped after 21 December: its address leads to its district until a later planet file has it. The map tiles were not drawn again, because their lines
are the same: they differ only by two short canals in Libya, 7 km beyond the border, that a new drawing would leave out. The two files of Geofabrik are out of use.

**D369 · Answers of ChatGPT and Gemini are leads, never sources.** The founder allowed the builder to ask both for sources where our texts are thin. Each lead was opened and read before a sentence was written on it; a lead that could not be opened was left out, and no
sentence rests on what a model said. The first nineteen of the 23 new records of `schema/sources.json` are the pages and papers that were read. Reverse: take out the sentences that cite them.

**D370 · Where a new study contradicts an old book, the page gives both and says when each was written.** The first cases are the Hyksos (Breasted 1909 and a study of teeth of 2020) and the first writing (Frankfort, and Tomb U-j, found in 1988). An old book is not
deleted, because many visitors know its story; the newer evidence stands beside it. Reverse: none needed.

**D371 · Ten more sites are closed.** They refused the first request, asked for a login or name the readers of AI companies in `robots.txt` (`schema/closed-sites.json`, 27 December 2026). An article of the UCLA Encyclopedia of Egyptology that we had cited since the first days
stands on such a site. Its sentences were written again from other sources, and what no open source says was taken out: the number of Meroitic texts, and the date of the last one. A browser is not a way round a refusal.

**D372 · A name in `robots.txt` is not yet a no.** The builder's script had only listed the names of Claude's agents in a file, and `smb.museum` went onto the list because of its name. Its rule closes to Claude what it closes to everybody: calendars, searches and bare lists. A colleague of
another museum saw it. The rules of all sites on the list were then read again by a program that joins each name with its lines: `smb.museum` and `bu.edu` (which closes only its calendar) are open, the others stay. The page of the Berlin museums is a source again.

**D373 · A closed site may be read by hand, in the founder's own browser.** On 27 December 2026 the builder asked "May I use the closed sites in your Chrome?", and the founder answered "Yes, use them". So a site whose `robots.txt` shuts out programs may be opened in
the founder's Chrome, page by page and slowly. Nothing else changes: scripts still keep to `robots.txt`, `scripts/common.py` still refuses every closed host, and a login, a payment page or a check against robots still ends the visit. This replaces, for this one way of
reading, the last sentence of D371. Each source read in this way stands by its own name in `readByHand` of `schema/closed-sites.json`, with the day. It is always `link-only`: cited in our own words and linked, never copied. The check `closed` lets pass what stands there and nothing else.

**D374 · The ancient chapters set the new study beside the old book.** Set 50 follows D370: where the UCLA Encyclopedia of Egyptology corrects Breasted, Budge or Petrie, the chapter keeps the old view with its author and its year, and says what scholars write now. A point that scholars still dispute is told as disputed.

**D375 · A source that contradicts itself is used only where it agrees with itself.** Set 51 rests on a paper by Willy Clarysse on the Great Revolt. Its page 4 puts the fifth year of the rebel king Haronnophris in 189/188 BC, and its own table on page 6 has him crowned in 205 and dead by 199.
The chapter takes the table and leaves that year out. In the same way the page of the Volksbund on El Alamein gives 30 and 31 for the unknown dead, and we give neither. The pages of University College London, the Commonwealth War Graves Commission and the Volksbund were read by hand (D373).
The host `www.ucl.ac.uk` has no row in `schema/closed-sites.json`, so its source cannot stand in `readByHand`; it refuses programs all the same (D344).

**D376 · AI may read, train on and quote the museum, and the site says so to machines.** Every crawler was let in from the first day (`Allow: /`, `X-Robots-Tag: all`), but nothing spoke of AI in words that a machine reads. On 27 December 2026 the founder said: "allow robots, crawlers, ai agents, open the door for anyone, like islam.museum, in the header also allow ai".
So `robots.txt` has the line `Content-Signal: ai-train=yes, search=yes, ai-input=yes`, word for word as on islam.museum, and every answer of the production host carries it as a header too. UAT stays closed and sends none. The answers of the graph service keep `noindex`: they are data for a page, not pages. Reverse: take out `CONTENT_SIGNAL` in `workers/site/src/route.js`.

**D377 · An emblem of its own, and three doors in the menu: Volunteer, Shop, Donate.** On 27 December 2026 the founder asked every museum for "a unique emblem icon for each museum unrelated to islam.museum emblem", drawn by ChatGPT with the full context, for an address for letters on the About page, and for links to volunteer, to `shop.islam.museum` and to a donate page.
The first drawing, a gold disc above a river that opens into the Delta, read as a person in a robe and was refused. The second is `site/static/emblem.svg`: the Nile with the south at the top cuts through three layers of earth and opens into the Delta. It stands on one dark tile in both themes, so there is one drawing and no second file to keep in step. The wordmark in hieroglyphs stays beside it.
The addresses for letters are the two that islam.museum publishes, `discover@islam.museum` (D40) and `volunteer@islam.museum`; this museum has no mailbox of its own. The seven ways to give are those of `https://islam.museum/en/support/`, read on the same day, and none was added. The page says that the money goes to the whole family of museums, because it does. It replaces the sentence "This museum takes none" on the page Help.
For programs, every page now links the sitemap and `llms.txt`, and the home page describes the museum in JSON-LD with its emblem and its address. Reverse: take the three items out of `give` in `site/templates/shell.ts` and delete the two pages.

**D378 · The museum has an address of its own: `egypt@islam.museum`.** On 27 December 2026 the founder decided for all museums: "the address of each museum is the name of the museum @islam.museum". It replaces `discover@islam.museum` (D40) and `volunteer@islam.museum` (D377) on every page here. Every address at `islam.museum` is received (the founder, the same day), so no mailbox has to be opened first. Reverse: `email` in `site/config/site.json` and the pages of `content/en/pages/`.

**D379 · An open API like that of islam.museum, and an MCP server, named wherever a machine looks.** On 27 December 2026 the founder asked for an open API for every museum, "like the islam museum api one", that AI can find, and then to
"mention the API and mcp on the landing page bottom navigation and in any headers for AI". The addresses are those of islam.museum. Its one file for each record was set aside: 159,039 more files would double every full deploy, so the records lie
in 4,096 packs and the Worker takes one out. The graph service, until now for the museum's own pages only, is open to every site; its rate limit stays. The MCP server is in the site Worker, because that one has both the records and the graph.
The footer and the head name the API on every page, which rewrites every page once. Pictures obey the same rules as on the pages. All of it is in `21-open-api.md`. Reverse: take `emitApi` out of `site/build.ts`, the two links out of `site/templates/shell.ts`, and put the list of origins back into `ALLOWED_ORIGINS`.

**D380 · All work is documented here, in the same change.** The founder, on 27 December 2026: "all work done should be documented in engineering for the museum". It was the custom; it is now the rule, for every museum.

**D381 · A second search for the rulers without a story, by the old spellings.** The first look (D349) searched our books for the names as we write them. The books of 1900 write Senezemib, Weshptah and Pheretima. Set 56 searched again for all 796 rulers, viziers and
princes who had no account, with the spellings of the old books, and read the articles of the UCLA Encyclopedia of Egyptology that the founder's browser had fetched by hand (D373). 72 of them have an account now. The rule of D349 stays: no account where the sources give only a name, a tomb or a title.
Where the record and the books contradict each other, the account names both. Set aside: writing about a person of whom we could not say which of two namesakes the book means; these are listed as left out, not guessed.

**D382 · Five people stood in the museum twice.** The mamluk governor Tankiz, the vizier Ibn Hanna, the sultan Jan Balat, the poets Ibn Qalaqis and Ibn Matruh had one record from islam.museum and one from Wikidata. The writers of the accounts found them, because they looked for a person and not for a string: the
names are spelled so differently that no rule of ours compared them. The record of islam.museum stays, takes the facts of the other, and the old addresses lead to it (`wikidataOf` and `former` in `schema/record-fixes.json`). Three dates of islam.museum gave way to the books, each with its page. Reverse: take the rows out and run
`node tools/ingest/islam-museum.ts`, then `node tools/ingest/wikidata.ts`.

**D383 · A picture that is free in one country only leaves the museum, also when it is there already.** The stricter reading of the licence line came on 26 December 2026, but the records of Commons were not made again until Set 56, so three pictures stood in the museum against our own rule for a day.
One has a ground that we can name (printed in London in 1923) and stays. Two have none and went, with their files. A change of a rule is finished only when the records were made again with it. Reverse: a row in `schema/commons-us-grounds.json` with the ground.

**D384 · The packs in the release are the master copy, and a work folder can be made from them.** On 27 December 2026 the shared disk with the pictures was so busy with the harvests of the other museums that a listing took minutes. The fourteen packs came back from GitHub in a few minutes, and the work of Set 56 was done on another disk. So the work folder may be thrown away at any time.
The steps are in `13-media.md`, section 9.
