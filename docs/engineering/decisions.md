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

**D67 · Two entries are one place only on evidence of the name and of the distance; in doubt both stay.** The
rules are in `08-places.md`, section 3. The like-name rules (the same consonants in a Latin spelling, the same
Arabic name but for the article, one letter of difference) hold only at short range: 300 m, 500 m, 1 km or 3 km by
rule. Two entities of Wikidata are never joined. 135 pairs with the same name in one district, 500 m to 3 km
apart, stay two records each. Why: a wrong join deletes a village from the museum, and a visitor cannot see that;
a double page is a smaller harm, and a later source (the census gazetteers) can settle it.

**D68 · Where the point and the statement of Wikidata name two governorates, the statement stands within 10 km and
the point beyond.** A rough point or a rough polygon edge explains a small gap; a wide gap is an error in the
point or in the statement, and the record then keeps its point with the flag `rough-position`. Why: the district
polygons put parts of Cairo in Qalyubia and the Valley of the Kings in the Qena desert.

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

**D140 · By the founder's decision, a nude studio photograph and erotic or bare-breasted prints of the modern
period are left out; the nudity of ancient art stays.** They are `drop` entries with the reason, so the decision can
be read and undone record by record. A figurine of a goddess, a tomb painting and an engraving of an ancient statue
stay. One entry was made in doubt by the second reader: "Nubian Females" (1848, `object/wellcome-c985v6rv`) is a print
of costumes and not of love, but it shows a bare-breasted girl, and the reason of the decision (the museum is for
children and classrooms too) holds for it. Left for the founder: four ancient objects of the Met whose titles name a
sexual subject (`object/met-547676`, `met-552336`, `met-553485`, `met-329899`) are shown, because the decision keeps
ancient art.

**D141 · A caption links to the object's page at its holder and, where the record has it, to the original
picture file.** Not for a hidden or a veiled picture (D134). A named list ("amulet") puts the objects with
a picture that can be shown as a thumbnail first, and says "Objects with a picture come first" only when one has.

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
