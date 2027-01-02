# Build journal of egypt.islam.museum

One dated entry for each completed set of work: what the set was, the decisions it took, what went wrong and how it
was fixed. Times are UTC. Figures are copied from command output of the session that wrote the entry.

## 24 December 2026 · Set 1: learn, design, and write it down

**What the set was.** No museum code yet. The set is the reading and the documents that the build will follow:

- the pitfalls of islam.museum's engineering and how this museum avoids each
  (`docs/engineering/01-lessons-from-islam-museum.md`);
- the concept, the visitors and their journeys (`02-concept-and-journeys.md`);
- the design system (`03-design-system.md`);
- the architecture (`04-architecture.md`);
- hieroglyphs as text (`05-hieroglyphs.md`);
- the decision record (`decisions.md`), the first lessons (`lessons/`), and an inventory of the harvested
  material (`research/data-inventory-2026-12-24.md`);
- the first three checks (`hygiene`, `encoding`, `doclinks`), six unit tests, and the validate workflow that runs
  them on every pull request.

**The decisions it took.** Thirty-three are in `decisions.md`. The ones that shape everything else:

- The museum has two axes, the River (where) and the Ribbon (when). Every record has an address on both, and so
  has four neighbours: earlier, later, upstream, downstream.
- Thirty chapters of equal visual weight. Twenty of them come after Cleopatra.
- Records are kept in git as JSON Lines, a generator written for this museum builds the pages, and one Worker
  serves them from the folder `egypt/` of islam.museum's R2 bucket. Only changed files are uploaded.
- Two themes, each with a reason from Egypt: gold on the black of the silt, and the scribe's black and red inks on
  papyrus.
- Hieroglyphs are laid out by the build and shipped as real text.

**What went wrong and how it was fixed.**

- The desktop app refused to write the live board at the path the prompt names
  (`/Volumes/LaCie/egypt-museum-raw/making-of/live/status.js`), because that path is outside this session's working
  folder. The board now lives in the session's own `making-of/live/` folder and is shown in the app's browser pane.
- A time typed by hand on the board was wrong by 45 minutes. The board is now written only by
  `tools/making-of/board.mjs`, which stamps the real time and reads the counts from git and GitHub.
- The LaCie is exFAT, which has no symbolic links. All repository work moved to a clone inside an APFS disk image
  on the LaCie (`/Volumes/egypt-build/egypt-museum`).
- The hieroglyphic font on the drive (Noto Sans Egyptian Hieroglyphs) cannot stack signs into groups and has no
  Extended-A signs; measured with fontTools. The plan changed to build-time layout with the NewGardiner font,
  to be confirmed by a three-browser test in the next set.
- The new `hygiene` check found that the harvest manifest is 21.7 MB, above the 9 MB limit set for one file. The
  manifest is the groundwork's one growing file, so it has a named exemption with its own ceiling of 90 MB.
- islam.museum's legacy R2 clean-up script protects only five named folders, and `egypt/` is not one of them. It
  is recorded as a lesson, and the fix is part of the pull request to islam.museum at the end.

## Set 2a · Shared development tools (24 December 2026)

**What the set was.** The development dependencies with pinned versions, the TypeScript configuration, the type
check in the validate workflow, and the list of paths that git admits for the site's code and content. It was
shipped apart from the rest so that three helper agents (the deploy tools, the map tiles, the hieroglyph engine)
could start from the same base without editing the same files.

**What CI said.** The validate workflow passed on the pull request (number 8).

## Set 3 · The first records (24 December 2026)

**What the set was.** The schema and the first 22,639 records of the museum's graph, in `data/` as JSON Lines:

- `schema/`: the thirty chapters with their dates and sources, the eleven reaches, the classes, the kinds, the
  predicates, the licence classes, the sources, the holders, the table that maps a Wikidata type to a class and a
  kind, and the museum's caution patterns;
- `tools/ingest/`: a small library (ids, slugs, shards, dates, licences) and the first four tools: `base` (the
  chapters, reaches, sources and holders), `wikidata-compact` and `wikidata`, and `islam-museum`;
- the records: 14,152 people, 2,293 works, 1,987 monuments and sites, 1,399 objects, 828 sources, 697 groups, 534
  events, 331 subjects, 210 museums and libraries, 85 deities, 82 states and dynasties, the 30 chapters and the 11
  reaches. 2,085 of them are read-only copies of islam.museum's records about Egypt, each with a link back;
- four new checks (`safety`, `ids`, `schema`, `sources`) and 15 more unit tests.

Places are not in this set. All records of the class `place` come from one tool, which needs the district
polygons and the river line that the map agent is making.

**The decisions it took** (D34 to D39 in `decisions.md`).

- The dates of the eleven ancient chapters follow the chronology of the UCLA Encyclopedia of Egyptology, read from
  PeriodO, so that every boundary has an identifier.
- islam.museum's records keep their own ids. Its rulings (680 works of the kind `fatwa`) are not copied: this
  museum describes and does not prescribe.
- Wikidata's 135,762 entities were reduced by stated rules, and the tool prints the count of each rule at every
  run. The largest: 62,023 entities have no English label (most are mosques and villages, which the places tool
  lists on their place); 11,253 mosques have a name and a point and nothing more.
- The hard block removed 56 entities at the first step and 10 more later. Beside it, the museum's own caution
  rule left out 55 people and 1 event whose short Wikidata description names violence, crime or detention.

**What went wrong and how it was fixed.**

- Three Wikidata identifiers in the first draft of the chapters were typed from memory and were wrong (a galaxy,
  a video game, an unrelated campaign). All identifiers were then verified against the harvested data and the
  Wikidata API, and three museum identifiers typed later were caught by the same verification before they were
  used. Lesson: `identifiers-from-tools`.
- The tools first ran in the wrong order, which would have given islam.museum's records second-choice ids. The
  data was not yet committed; it was deleted and made again in the right order. Lesson: `ingest-run-order`.
- The new checks failed on their first run: 3 lines with unbalanced direction marks and 13 labels with stray
  spaces, all from the source. One function now tidies every string where records are written. The checks were not
  changed. Lesson: `checks-find-source-defects`.
- A search of the people records for hard cases of the content-safety rule found records that named no listed
  organisation and still did not belong in the museum (for example a description that named a follower of a
  leader of one). That is why the caution rule exists.

## Set 4 · The page generator and the design system (24 December 2026)

**What the set was.** The museum's own static generator and its whole look: the page of a record, the seven
halls, the pages of the thirty chapters and the eleven reaches of the river, the pages where a reach and a chapter
cross, the calendar pages (century, year, day), the lists, the legal and about pages, both colour themes, the
layouts from a small phone to a 4K screen, and Room mode for a TV or a projector. With it came the checks of the
built site and a browser check. The deploy helper's work (the site Worker, the publisher, three workflows)
merged just before as pull request 12.

**What the tools measured** (all read from tool output on 24 December 2026):

- One build makes 26,681 pages from 22,639 records in 18 to 19 seconds. The largest page is 57,356 bytes (the
  limit is 200,000) and the median page is 13,769 bytes.
- The whole stylesheet is 36,149 bytes and the two scripts are 2,762 and 818 bytes, before compression. A page
  works with no script at all.
- The text typefaces are 14 subset files, 652,332 bytes together; a page downloads only the scripts it shows.
- All 14 checks pass (`npm run check`), 241 tests pass, and the browser check found no problem on 39 pages at 13
  screen sizes, in both themes, with and without JavaScript, with axe for WCAG 2.2 AA.
- A sample of 4,061 pages built twice gave the same bytes.

**Decisions it took** (`decisions.md`, D40 to D50). The River is drawn with the south at the top, so the water
flows down the page and "upstream" is up. Nothing sticks to the top of the window. Font files have hashed names
and are not preloaded, so no page carries a name that changes. The build's manifest is made by the deploy tool,
so the publisher and the check read one format. Reports go to GitHub issues and to islam.museum's public address.
The footer does not link to the graph page and the Places hall does not link to the atlas until those exist: a
link to a page that is not built would be a false statement.

**What went wrong and how it was fixed.**

- The first run of the new checks failed three of them. The heading colour of the light theme had 6.48:1 where
  the design promises 7:1; the colour was changed. 1,141 pages had a heading level out of order; the rule for
  headings in prose was redefined and the facts column always opens with its heading. One link led to the atlas,
  which is not built yet; the link was removed until it is. No check was changed.
- The browser check then found text smaller than 12 px in the two locator labels, and chapter segments that it
  measured as narrower than 24 px at one tablet size (1024 px wide). The label size and the layout were fixed.
- The design promised that every word in another script carries its language. That check was written last, and
  it failed on 1,151 pages: Arabic inside English labels and descriptions from the sources. The template helper
  now marks such words itself, wherever text enters a page, and 9 records with a stray Arabic vowel mark or a
  Greek letter in an English word were corrected. Lesson: `write-the-check-the-doc-promises`.
- A build emptied its output folder while a preview server was reading it. The build now keeps the folder and
  has a mode that rewrites only styles and scripts.
- Builds slowed from 51 seconds to more than six minutes while the helpers used the drive. The cause was the
  disk, not the generator. Build output now goes to a RAM disk. Lesson: `build-output-on-a-ram-disk`.
- The font tool gave different file names on each run, because the font library stamps the time into the file.
  The stamp is now kept from the source font, and two runs give the same names.
- The deploy helper measured the live zone and found that Cloudflare adds one script tag to every HTML page of
  islam.museum's zone and removes the page's ETag. The smoke test allows exactly that tag. Lesson:
  `the-zone-changes-pages-at-the-edge`.

**Not done in this set.** The pages have no pictures, no map, no search results and no hieroglyphs yet; those
arrive with the helpers' sets and the sets after. Records have no place on the river until the places are in.

## Sets 4a to 4e · Five sets built by helper agents (24 December 2026)

While the lead agent built the page generator, five helper agents each built one part on a branch of its own. Each
part came back as a pull request. The lead agent read each one against its files, CI ran, and each was merged.

| Pull request | What it holds | CI |
|---|---|---|
| 12 | The site Worker, the publisher that uploads only what changed, and the deploy workflows (production and UAT) | Checks, tests and build: passed |
| 13 | The graph query service: the projection of the records, the sync script, the read-only Worker with fixed queries, the weekly workflow | Checks, tests and build: passed |
| 15 | The library: 699 source records for the books, the citation checker, and the "In the library" matches | Both jobs passed |
| 16 | The hieroglyph engine: Unicode text laid out in quadrats at build time, the font in subsets | Both jobs passed |
| 17 | The basemap as PMTiles, the geometry files of Egypt and the Nile, and the functions that place a point on the river | Both jobs passed |

Nothing in these sets is deployed. The founder starts every deploy.

## Set 5 · Every place in Egypt (24 December 2026)

**What was built.** The place records of the museum, and the pages that show them.

- 17,801 place records of the museum's own, in five files: 6,106 from the administrative list (27 governorates,
  365 districts, 5,714 units below the district: villages, quarters and cities), 10,517 more from Wikidata and GeoNames, 633 that only
  OpenStreetMap has, 516 ancient places from Pleiades, and 29 places outside Egypt that Egyptian history needs.
  259 ancient monuments from Pleiades came with them. 14,383 places have a name in Arabic; 17,618 have a point;
  14,250 have a position along the Nile.
- Each place page says where the place is (governorate, district), shows its names, its point, its place on the
  River with its neighbours upstream and downstream, and lists what belongs to it. A governorate lists its districts
  and a district its villages. The people, monuments and objects of the other records now link to their places.
- An index of the places by the Arabic alphabet, beside the English one.
- The site has 46,709 pages. The graph would hold 39,886 nodes and 88,347 relationships (a dry run; about a fifth
  of the free limit).

**Decisions (D51 to D58).** Places that only OpenStreetMap has are in a file of their own under the ODbL, and no
other record takes anything from OpenStreetMap. The statement "Data: CC0" was no longer true once records came from
sources that ask for credit, so the terms of each data file are now computed from the sources of its records, and
the footer, the data page and `llms.txt` read them. The licence of each of the four place sources was read on its
own site. For the islands of Tiran and Sanafir, where two sources name different countries, the page says what each
source says and gives no verdict. The museum repairs two things in the names of the administrative list and says so
on the page: an English spelling for a place that has only an Arabic name, and the spaces of an Arabic name that
the list writes as one word.

**What went wrong and how it was fixed.**

- The first runs passed every check and were wrong in ways that only reading samples showed: the city of Zagazig
  had no record; Spanish and Finnish spellings were tagged as English; one record had 84 names; Tiran, Sanafir,
  Halayeb and Shalateen each had two records. Sixteen runs of the tool, each followed by a sample, found and fixed
  these. Lesson: `read-samples-of-ingest-output`.
- GeoNames gives no language for its spellings. The file that does is on a host whose `robots.txt` disallows every
  robot, so the museum did not fetch it; the spellings carry the tag "language not known". Lesson:
  `robots-txt-on-a-dump-host`.
- The spacer for Arabic names made wrong cuts in its first versions ("البح رية"). It now needs the English name
  of the same list to agree word by word, and leaves the name alone when there is more than one way. A sample of 70
  changed names had two doubtful ones, both from a slip in the list itself.
- Five district records had taken a name from OpenStreetMap, against the museum's own licence rule. The last check
  before the commit found it; the tool now keeps OpenStreetMap out of every unit record.
- A one-line edit of three schema files was made by loading and writing them, which rewrote every line. They were
  restored and edited as text. Lesson: `edit-schema-files-as-text`.

**Checks.** All 16 checks of the repository pass. 427 tests: 426 pass, 1 is skipped (the live graph test, which
needs the database). The browser check passes on 47 pages at 13 screen sizes.

**Not done in this set.** Search does not exist yet, so a visitor cannot yet type the name of a village; the index
pages and the governorate lists are the way in. Hamlets that no source of the museum names are not in the museum.
What a place belonged to in each period is recorded only for the nomes and the Pleiades periods. No fresh agent has
reviewed this set yet.

## Set 5, reviewed · What an independent review found in the places, and the fixes (24 December 2026)

**What happened.** The pull request of the places was open and its checks were green. Before the merge, a fresh
agent with no part in the work read the set against the founder's brief. Its verdict: do not go live as it is. The
author checked a sample of every finding against the records; all were real. The pull request stayed open until
they were fixed.

**What was wrong, in the words of a visitor.**

- A person from Sohag would not have found the city: it was inside the page of its district. So were about twenty
  other cities.
- About 675 villages had two pages, because the administrative list and the other sources spell a name in
  different ways ("Bel-Masht", "Bilmisht").
- The towns of Esna and Armant were under Qena. The list is older than the Luxor Governorate.
- Settlements of the years of Israeli rule in Sinai were shown as settlements of Egypt today. Halayeb had no note.
  A site in Israel and a site in Sudan lay in Egyptian districts. Two places of the Bible were stated as fact.
- A page said "Attested 2600000 BCE to 2100". The town of Armant was labelled "Hermonthis", and a village in Qena
  "Continent".
- 11,666 relations and about 2,800 points cited a source that did not hold that fact. Pages with a description
  from Pleiades did not credit it.

**What was done.** The rules of the tool were changed, not the records by hand (`docs/engineering/08-places.md`,
sections 3 to 8 and 11; decisions D65 to D70). A city is a district only when its own name or type says so. A
village joins its unit also by the consonants of its Latin spelling, at short range. A place beyond a land border
is never moved into a district. Former Israeli settlements in Sinai are former settlements; places of the Bible
are "places named in scripture" with no verdict; Halayeb carries a note that names both sources. The label of a
living town is its name of today. Each computed relation names the district polygons as its source, and each point
names the source that gave it. The page of a place credits Pleiades and OpenStreetMap where their terms ask for it.

**The numbers, read from the tool and the records on 24 December 2026.** 17,015 place records of the museum's own
(14,121 with a name in Arabic, 16,838 with a point), and 251 monument records from Pleiades. By the reviewer's own
measure the double pages went from about 675 to 135 pairs; 6 pairs lie within 500 m, and each of the 6 is an
ancient site beside the town of today or a park beside its quarter. The other pairs are hamlets with a common name
500 m to 3 km apart: the sources do not say whether they are one hamlet or two, and both stay.

**Checks.** All 16 checks pass on a full build (45,896 pages). 435 tests: 434 pass, 1 is skipped (the live graph
test). A second run of the tool writes the same files.

**Not done, and known.** 2,894 place records have no name in Arabic and 177 have no point. 202 points are shared by
two or more records, because GeoNames gives several hamlets one rounded point. Two entities of Wikidata for one
quarter stay two pages. "What it belonged to in each period" is still recorded only for the nomes and the Pleiades
periods. Lesson: `a-reviewer-with-no-stake-before-the-merge`.

## Set 5, reviewed again · A second look at the places, and 169 lost addresses (24 December 2026)

**What happened.** The first review of the places had led to new rules. A second agent then read the places again,
with fresh eyes, and found mistakes that those rules had made or left: two hamlets of different names on one page,
a village left out by the content rule of the museum because of how its name was spelled, code names such as "73"
taken for villages, and names of one place standing on the page of another.

**What was done.** Again the rules changed, and not the records by hand. Two helpers worked on it, one after the
other. A join of two sources now needs Arabic names that agree. A statement of a source places a record before its
point does. Like-named neighbours that may be one place are linked and not joined. The list's own notes are no
longer part of a name. (`docs/engineering/08-places.md`, decisions D119 to D130.)

**A loss that no test had seen.** The better rules had removed doubles, and with them 169 addresses that the
published version of the records already had. All tests and all checks were green. The helper found it by comparing
the ids with the version on the main branch. Each of the 169 is now an alias that leads to the record of the same
place, or to the unit it lay in, and the tool stops when an id would get lost. The lead agent counted it again from
the files: 169 gone, 169 aliases, none held by two records.

**The numbers, read from the records on 24 December 2026.** 16,942 place records from the places tool (17,015
before): 6,108 units of the administrative list and its additions, 9,863 from gazetteers, 446 from OpenStreetMap,
509 ancient places from Pleiades, and 16 places outside Egypt. 14,206 have a name in Arabic, and 16,767 have a point.

**What is still wrong.** About 28 pairs of pages within 500 metres of each other are probably one village; their
Arabic names differ by a letter, and a person who knows the place must decide. 2,736 records have no Arabic name.
175 have no point.

## Set 6 · Search by name (24 December 2026)

**What was built.** The search page now finds a record by its name. A visitor can type the name of a village in
English or in Arabic, with or without spaces, with or without accents, with or without the article, or some words of
it. The index holds 103,259 names of 40,622 records in about 5,600 small files
(counted again after the review of the places, which removed the double pages); the page loads two of them for a
query, and a third when it looks for a similar spelling. The two script files are 17 KB together.

**How it works.** The build and the page run one file of code, so a name is cut into keys in one way only. "Kafr El
Sheikh", "Kafr el-Sheikh" and "Kafrelsheikh" give one key; so do "كفر الشيخ" and "كفرالشيخ". When no name is
written the way the visitor typed it, the page offers names that sound the same ("Mansoorah" finds Mansoura) under
their own heading. Without JavaScript the page shows the lists from A to Z, as before.

**What went wrong and how it was fixed.**

- The first index had files of 750 KB: 5,000 hamlets all have the word "izbat". A very common word now keeps its 500
  best-known names, and a hamlet is found by its whole name or by its other word.
- "ibn tulun" put the chapter "The Tulunids" before Ahmad ibn Tulun. Whole words now count more than the beginning
  of a word, and of equal answers the better-known record comes first.
- The check that looks up every name took 133 seconds. The lookup now rates only the names that hold the typed word,
  found by a binary search; the check takes 9 seconds, and the page is faster on a phone for the same reason.

**Checks.** A new check looks up every one of the 103,544 names with the code of the page and passes. 435 tests: 434
pass, 1 is skipped (it needs a local Neo4j). The browser check passes on 50 pages at 13 screen sizes, three of them
search pages with results in Latin and in Arabic letters. In one run of the tests the local Workers runtime took 175
seconds to start on the loaded Mac and its test timed out; run again it passed.

**Not done in this set.** Full-text search of the prose; museum numbers of objects as keys.

## Set 6 · The atlas (24 December 2026)

**What was built.** The page `/places/atlas/` is the map of every place and monument that has a point: 18,248
points on the museum's own basemap, in four groups that the visitor can switch (towns and villages; ancient
places; monuments and sites; natural places). The best-known places show first. Nearer, the towns come; close,
every village. A point opens a small card with the name, the Arabic name and a link to the record. Each place
page and each monument page now links to the atlas at its own point.

**How it works.** The points are in 577 small files in three steps of detail, so that no view needs a large
file: one file for the first view, one for each reach, and 563 for cells of a quarter of a degree. The largest
file (the Delta) has 186 KB before compression. The map software (Leaflet and PMTiles) is served from the
museum's own address; no visitor is sent to another company's server.

**For a keyboard and a screen reader.** The points are drawn on a canvas, which cannot take the focus. So a
list "In view" after the map names the same places as links. Without JavaScript the page shows the governorates
by reach with their districts.

**What went wrong and how it was fixed.**

- The first point file for the Delta was 860 KB, because the Delta alone has about 9,000 places. The cell files
  were added for that reason (decision D62).
- The browser check read a page before its script had filled it. The check now waits for a page that a script
  fills, and it reports a script that does not finish.
- The atlas was built before the review of the places. After the review fixes it was put on top of them again;
  two files had changes from both sides (the position row of a record page, and the decisions log) and were
  joined by hand. The figures on this page are from the build after that.

**Checks.** All 17 checks pass. 448 tests: 447 pass, 1 is skipped (it needs a local Neo4j). The browser check
passes on 52 pages at 13 screen sizes, two of them atlas views (the first view, and a close view of the Delta).

**Not done in this set.** Names on the basemap itself; the borders of governorates and districts as lines;
layers by period (the nomes, the provinces of other times).

## Set 7 · The first twelve chapters, from before writing to 641 (24 December 2026)

**What a chapter is.** The Ribbon has thirty chapters. Each chapter page now starts with an account of 1,000 to
1,200 words: what happened, how the country was ruled, how people lived and worked, what they believed and
learned, what was built and can still be seen, and a last part "How we know". This set holds the first twelve,
from the time before writing to the end of Byzantine rule in 641.

**Who wrote them, and how.** AI agents wrote them: three helper agents, each with three or four chapters, and
the lead agent checked the work. Each page says so under the account ("Written by …", with the day). A writer
follows the guide `docs/engineering/12-chapters.md`: every sentence that states a fact ends with a citation
marker; the writer finds the page with the search tool of the library, reads it, and writes only what the page
says; a checker then looks for the words of the sentence on that page.

**In numbers** (counted from the files on the day):

| | |
|---|---|
| Chapters | 12 |
| Words | 13,344 (1,002 to 1,202 a chapter) |
| Citation markers | 872 |
| … found by the checker on the cited page | 806 |
| … that the index cannot check (a Wikidata statement, the chronology record) | 66 |
| Sources cited | 26 |
| Links from the accounts to records of the museum | 411 |

On the page, a citation is a small number. "How do we know?" lists each source with the page of the scan and a
link that opens that page at the Internet Archive.

**Old books, read with care.** Most of the library was printed before 1931. The writers took events, names and
buildings from these books. They took no date before 664 BCE from them (those come from the museum's own
chronology records), and they left out the judgements of the old writers. Where a book and a record of the
museum differ in a year, the account prints no year or names both.

**Contested matters.** The accounts give no verdict. Three examples from chapter 12: the death of Hypatia in 415
is told with what Milne writes about the part of the patriarch Cyril, and with Quibell, who calls the causes
obscure; the dispute after the Council of Chalcedon is told as what each church held; the old writers' names
for the Egyptian church are given as theirs.

**The lead agent's own reading.** For chapters 10 to 12, 17 sentences were chosen and read beside their cited
pages: all 17 agree. For chapters 1 to 9, two sentences of each were drawn by chance (18): 16 agree with the
page, and 2 cite a text that has no page numbers and were not judged.

**The library grew.** A helper read 29 more English history books into the index (the Arab conquest, the Middle
Ages, the Mamluks, Cairo, the nineteenth century). The index now holds 1,128 books, 2,021 volumes and
1,198,581 pages. Five writers started on chapters 13 to 26 with them. Chapters 27 to 30 wait for the documents
of the twentieth century.

**What went wrong and how it was fixed.**

- A story writer saw that a citation with a search hint printed the hint on the page, with `&quot;` around it,
  and lost its link to the scan. The cause was in the builder: Markdown had escaped the quotation marks before
  the markers were read. The builder is repaired and has a test.
- No check had seen it. The check `html` now reports text that is escaped twice. On its first run it found one
  more case: a web address that Wikidata gives with `&amp;` inside. The Wikidata tool now leaves such an
  address out.
- One chapter writer found many records that look wrong (a person who "lived" from 171 to 2026, twins of one
  monastery, a height in metres that should be centimetres) and well-known subjects with no record. They are on
  the repair list, and a helper is at work on the missing subjects.

**Checks.** All 17 checks pass on the full build (45,896 pages). 455 tests: 454 pass, 1 is skipped (it needs a
local Neo4j). The browser check passes on 52 pages at 13 screen sizes.

**An independent review, before the merge.** A second agent, which had not written the text, read 193 sentences of
the twelve chapters beside their cited pages. No sentence said something else than its page, and no citation led to
a wrong page. The reviewer still found 27 points. One is a wrong year in the data and waits for the repair of the records; the
others were worked through: words of an old author that
stood as plain fact now name that author; three objects that a book of 1902 "sees" in a museum are now said to have
been there when Budge wrote; hard words are explained where they first stand; two chapters that differ by a year on
one king now say so. After the repairs the twelve chapters hold 13,292 words (985 to 1,200 a chapter) and 900
citation markers; the checker finds 820 on the cited page, and 80 are of a kind that it cannot check.

The review also found that a page did not show who had changed a text after its first writer. The line under an
account now names the model that wrote it, the day, and any model that changed it later. Claude Fable 5.2 wrote
these chapters; Claude Opus 5.6, which took over the work on 24 December, made the repairs.

After the repairs everything was run again: the 17 checks pass on the full build (45,896 pages), 458 of 459 tests pass
(1 is skipped, because it needs a local Neo4j), and the browser check finds no problem on 52 pages at 13 sizes.

**Not done in this set.** Chapters 13 to 30. The accounts have no pictures of their own yet. A chapter page
does not yet list the stories that belong to it.

## Set 10 · The halls: stories, writing, calendar, connections (24 December 2026)

**What was built.**

- **Stories.** A format for feature exhibits (`docs/engineering/15-stories.md`): a page to read, and the same
  text as a slide show for a classroom screen. A story names its places, periods, pictures and records, and those
  pages link back to it. The first five: walk the river, the flood of the Nile, Aswan, the Rosetta Stone, and
  Joseph, Moses and Pharaoh with the two accounts side by side and no verdict.
- **Writing.** The royal names of the kings as Unicode text, with transliteration and an English reading; a page
  for each sign of the first Unicode block; the list of signs.
- **Time.** A calendar: a page for every century, year and day that has something to show, "today", the rulers in
  order, and a way to be surprised.
- **Connections.** Two records, and the path between them. The path does not run through a museum that holds
  both, because that says nothing about Egypt.
- **Life, Visit, Teach a class, the legal pages.** The legal pages were written from what the code does, line by line.

**Rules made in this set.** The builder adds honorifics; a typed one is cleaned at ingest and a check finds the
rest. A check looks for text of the Qur'an in records and prose; verses are cited by number and linked, and never
printed. The numbers and the reasons are in decisions D79 to D118.

## Set 14 · Eighteen more chapters, and the Life hall (24 December 2026)

**The chapters reach today.** Chapters 13 to 30 run from the Umayyads to Egypt today. With the first twelve the
thirty accounts hold about 37,000 words and 2,431 citation markers.

**Nineteen long views** follow one subject through all ages: fields and water, food, the house, work, science,
law, schools, languages, faiths, the dead, feasts, women, roads and trade, soldiers and war, the search for
ancient Egypt, art, music, books, and the stage and the screen. A test holds them to the rule of the museum: at
least half of the parts of each must be later than 641, so that no subject stops at Cleopatra.

**Eleven exhibits, two tours and one walk.** New in this set: Fustat, Shajar al-Durr, the Black Death in Cairo, a
walk along al-Mu'izz Street, the monasteries of Wadi Natrun, the press at Bulaq, the digging of the Suez Canal,
the lighthouse of Alexandria and the tomb of Tutankhamun. The 33 stories and long views hold about 44,000 words and
2,497 markers.

**How they were checked.** Helper agents wrote each text from pages that they had opened in the library index. A
tool looks for the words of each citation on the cited page. Then the lead agent read every new text in full, and
read the sentences on killing, slavery, faith and modern war beside the printed page. That found three
sentences to put right in about 300: a letter cited from the wrong book, a sentence on Nubia, and a law said more
broadly than its page says it. One of the lead's own additions had borrowed the citation of its neighbour; it was
moved.

**What went wrong and how it was fixed.**

- **Insults among the names.** A writer noticed that the Arabic description of one quarter of Cairo was an insult.
  Wikidata can be edited by anyone, and the harvest had taken malicious "also known as" names for living people.
  A guard now stands in the path of every record; 125 names were dropped and about 860 bracket notes cut.
- **The tomb of Tutankhamun was 30.79 kilometres long.** The first ingest kept the number of a measure and lost its
  unit. 1,628 records are right again, and a test reads every one.
- **A page that no test had built.** A correction made one part of a text one word longer than a slide can hold. The
  tests passed and the build stopped. The tests now read every real story.

**Checks.** 591 tests, all pass, and the 14 checks of the data pass.

## 2026-12-24 · Set 6, second part · Chapters 13 to 26: from the Arab conquest to 1922

**What was built.** Fourteen more accounts for the period pages: the Arab conquest, the Umayyads, the Abbasids, the
Tulunids, the Ikhshidids, the Fatimids, the Ayyubids, the Bahri and the Burji Mamluks, the Ottoman centuries, the French
expedition, Muhammad Ali, the Khedivate and the British occupation. They hold 17,905 words (1,139 to 1,387 a chapter) and
1,165 citation markers. Twenty-six of the thirty chapters now have their account.

**An independent review said: not yet.** An agent that had not written the text drew 182 sentences at random and read each
one beside its page. 180 agreed with the page. It still called the set not ready, for another reason: what the same page
also said and the chapter had left out. Four findings had to be repaired before a merge, and about twenty more were
worth a repair:

- One name would have received the honorific of a Companion of the Prophet, although the man was a tax official with the same
  first names.
- One link to Medina led to a quarter in South Sinai.
- The killings of 1321 were told by half: the attacks on the churches, but not all who died after the fires.
- The killing at Nikiou in 641, and the one at Alexandria a few years later, were missing.
- The Islamic chapters rested on English books of about 1900, although the library holds the Arabic histories.

**The repair.** Three helpers rewrote the chapters from the Arabic histories: Ibn Abd al-Hakam, al-Maqrizi, Ibn Taghribirdi,
al-Dhahabi, Ibn al-Athir, al-Jabarti. 523 of the 1,165 markers now lead to a page of an Arabic history. The Arabic page
changed some facts. An English history says that a chief judge was whipped because he refused a test of belief. The
Arabic histories say that he had forced the test on others. The chapter follows them and tells the difference.

Then the main agent read all fourteen chapters again, and compared 41 of the most sensitive sentences with their
pages. All of them agree. One phrase was taken out, because it joined two records and neither of them said it.

**What stays open.** The library has no account yet of the Denshawai affair of 1906 or of the revolution of 1919 from inside.
The chapter on the British occupation says so. Chapters 27 to 30 wait for the documents of the twentieth century.

## 24 December 2026 · Set 15 · The museum gets its voices: accounts, rulers, pictures, plates and maps

This set joins the work of eight helpers and the main agent. The figures were read from the records and the test runs on
the day of the merge.

**What was built.**

- **Accounts.** 707 record pages now open with an account: a short text by the museum, each sentence with its page in a
  source. 213 are of places, 159 of people, 73 of monuments, 69 of events, 54 of subjects, 52 of states and dynasties, 31
  of gods, 23 of peoples and groups, 22 of works and 11 of museums. The main agent read every one, and set the sentences on
  faith, killing, slavery and politics beside their pages.
- **Rulers.** The page of the rulers names who came before and who came after, from the pharaohs to the presidents, with
  years from museum objects and books. The merge also brought well-known subjects that had no record: Horus, Seth, Thoth,
  Champollion, the revolution of 1952.
- **Plates and early pictures.** 898 plates of the *Description de l'Égypte* and other early books hang in a gallery.
- **Maps.** Every page with a position shows where it lies in Egypt.
- **English titles.** 288 pictures and objects came with a Dutch, French, German or Danish title. They have an English
  one now, and the title of the source stays beside it.
- **Where to begin.** A search for "mummies" or "Suez Canal" is answered first with a few pages that the main agent
  chose.
- **From here.** Each of the 27 governorates has a page that says who was born there, what was found there, and who keeps
  it now. It is made from the records. It shows at a glance how much left its place: of 10,787 finds from Luxor in the
  museum, the records place 34 with a keeper in Egypt. The page says that the museum's own collection leans towards
  museums abroad that publish their lists.
- **What nobody knows yet.** An exhibit of open questions in 16 parts: the land of Punt, the tomb of Alexander, the
  Meroitic language, the dead of the Suez Canal. For these the old books are not enough, so nine pages and papers of 2014
  to 2026 stand beside them. The last part tells what this museum itself does not know.

**What went wrong, and what it taught.**

- **Accounts without a record.** 137 accounts told of things that had no record on this branch yet. A link to nothing is a
  broken promise, so a small script held them back until the rulers were merged. Now a check, `accounts`, asks that every
  account has its record.
- **48 people, and all of them early.** The hall of the people was to show "five thousand years" and showed the first 48
  by date. Nobody had looked at the end of the row. The list is chosen by hand now.
- **A home page wider than its screen.** In Room mode the menu was 1,869 pixels wide on a screen of 1,280. A look at the
  page found it; no test had measured it.
- **The object harvest had stopped too early.** The museum has 14,000 objects of the New Kingdom and fewer than 200 of the
  Bahri Mamluks, because the harvest took one department of the Metropolitan Museum. A helper now reads the others.
- **The wrong Pachomius.** The list of people to start with led to a bishop born in 1935 and not to the saint of the 4th
  century. The id existed, so every check passed. Each person on the list now has a year, and the build compares it.
- **Hidden pictures left a trace.** 233 picture files of photographs that the review had taken out still lay in the work
  folder. A check found them before a pack could carry them to the site.

**What the writers could not tell.** The library has no fair source for some subjects, and the accounts say so or were not
written: Studio Misr, the first football clubs, the arbitration on Taba, the canal workers' deaths in numbers. The list
is kept for the next round, beside the errors that the writers found in the records.

## 24 December 2026 · Set 17 · Villages with their past, films, sounds, shapes, and pictures of places

- **Villages.** 3,753 villages and towns now say what Muhammad Ramzi's dictionary of Egyptian places tells of them: the
  district that they lay in, and older names. For 798 there is the land and the tax of 1478, and for 3,240 the number of
  people in the censuses of 1897 and 1907. A machine read these pages of print, and the site says so beside each number.
- **Films, sounds and shapes.** A new gallery holds 16 films, 6 sound recordings and 20 vessels in three dimensions. The
  films play from the museum's own files, with captions. The page says what is missing: no film has a spoken description
  for blind visitors.
- **Pictures.** The museum now has 8,709 pictures from Wikimedia Commons, 7,019 more than before this set. 354 pages of
  places, 333 of monuments and 184 of people show a picture.
- **Accounts.** 937 record pages open with an account, against 841 before. The new ones tell of the canals, lakes, deserts
  and gulfs, of old towns such as Canopus and Pithom, and of seven gods. The main agent read every one and set the
  sentences on war, faith and slavery beside their pages.
- **One tie less.** On 996 pages the line under the title was the beginning of the text below it, so the page said one
  thing twice. The line is left out there now.
- **The door to the public.** The plans of the deploy, of the pictures and of the graph ran in GitHub without writing
  anything: 142,227 files of the site, 49,569 picture files, and a graph of 116,275 nodes, 58.1 percent of what the free
  database holds. The founder starts the real runs.

**What went wrong, and what it taught.**

- **Every village twice.** One branch had cut the file of the villages in two, because it had grown past its limit. The
  merge kept the old whole file beside the two halves, and 3,087 places stood in the museum twice. The check on doubled ids
  found it within a minute.
- **Camp David was taken for a prophet.** The rule that hides pictures of prophets read the name of the American house in a
  film title and hid the film of Sadat's visit. A person's name in a place name is not a person; the review list now says so.
- **A page of a quarter of a megabyte.** "Surprise me" carried the address of every page with a picture, and the new
  pictures doubled it. It now takes a fair share from each chapter and each part of the country, and weighs half.
- **The check was slow and not the site.** The browser check stopped at a film page after 30 seconds. The page was sound:
  the test browser lay on a disk that was busy with the upload of the picture packs. From a disk in memory, the same page
  passed in under four seconds.

## 24 December 2026 · Set 26 · What two strangers found, and what we did about it

Two fresh agents with no part in the work read the whole museum as visitors would. One of them wrote: "Not ready today." This
set closes most of their points; the rest are in work.

- **What to see first.** A list for each of the 27 governorates, chosen by hand: 208 sights. A rule had put hamlets before the
  pyramids. Twelve famous names can no longer be seen anywhere, such as the tomb of Alexander, and the lists leave them out.
- **Egypt after the pharaohs.** The first harvest of objects had stopped at the ancient departments of the museums. 7,105
  objects came in from Christian, Islamic and modern Egypt, 6,305 of them with a picture.
- **Behind the name of a village.** 525 villages now tell in one sentence why they are called so, who founded them, or what
  stood there before. 388 villages that no longer exist stand on the pages of the villages that have their land.
- **Accounts.** 1,087 record pages now open with an account, 150 more than at the last entry. Among the new ones are 21 of
  monuments, 13 of events, 63 of people from Amr ibn al-As to Nasser, and 51 of places, dynasties and gods.
- **A better witness.** The thirteen volumes of the Encyclopaedia of Islam lay in the library, but nobody could cite them,
  because their scans have no title. Now they can be cited by page. They gave the number of the dead of the earthquake of 1992,
  and what the physician Ibn al-Nafis had written about the blood and the lungs.
- **Two records for one person.** 54 people, temples and objects stood in the museum twice, under two spellings. Each pair was
  read with its dates before it was joined. The old addresses still lead to the page.
- **The way to the live site.** A deploy that is killed in the middle now heals itself at the next start. There is one list of
  steps for the founder. Nothing in this repository writes to the live services before the founder starts it.

**What went wrong, and what it taught.**

- **`&#39;` on eight pages.** Eight names of makers carried a code instead of an apostrophe. The check of the built site found
  them in GitHub, not here. Now the repair is in the one place that every record passes, and a data check looks for such codes.
- **A check that ate the memory.** The new check for double titles kept a piece of every page, and each piece kept its whole
  page. After 100,000 pages the check ran out of memory. A copy of the title lets the page go.
- **A workflow that would have started by itself.** A helper wrote a daily job that keeps the free database awake. On the day
  of the merge it would have begun to write there, before the founder had started anything. It now starts by hand.
- **Numbers from memory.** This entry first said "185 more accounts" and gave a wrong quotation. The count from the history of
  the repository gave 150, and the report itself had other words. A number is now counted again on the day it is written.
- **Memory that was not memory.** The builds suddenly took eight minutes instead of two. The Mac had moved parts of our disks in
  memory to its swap file. The answer was to run one heavy job at a time.

## 24 December 2026 · Set 27 · The parts of the River, and seven events that were missing

- **The eleven parts of the River.** Each now opens with a picture chosen by hand and an account of its land, its past and what
  it lives from today. Before, a visitor met only lists.
- **Seven events that the reviewers missed.** The burning of Fustat, the attacks on Jews in 1945, the assassination of Sadat, Luxor
  in 1997, Maspero, the two camps of August 2013, and the churches burned on the same day. Each count of the dead says who
  counted. The state's reasons and the critics' words stand side by side, and no armed organisation is named.
- **Two witnesses for November 1945.** The page rested on one entry of an open wiki. We found the telegram that the American
  legation in Cairo sent on 3 November, and a news report of 4 November, and wrote the page again from them.
- **Names that our own texts cite.** Herodotus, Strabo, Euclid, Archimedes, Lane, Belzoni, Amelia Edwards and four more had no page
  of their own, although other pages quote them all the time.
- **Open points in one place.** `docs/engineering/18-open-points.md` says what is doubtful, what is missing, and what only the
  founder can decide.

**What went wrong, and what it taught.**

- **A check that read a moving page.** The accessibility check failed in GitHub and passed here. A slide show was still dividing
  its slides while the check read them. The page now says when it is at rest. The search for the cause found a fault for
  visitors too: on a phone, the show jumped back to the top of a slide when the address bar came or went.
- **"By 1982 all of it was returned."** So one text said of Sinai, and so says the book that it cites. Taba came back only after judges
  had decided, and another page of our own museum knew it. A page is now read against its neighbours, not only against its source.
- **A file that was not ours.** A helper's stray command emptied a file in the Mac's shared temporary folder. It could not be
  restored. The helper said so at once, and the founder was told. Helpers now write only inside their own work folder.

## 24 December 2026 · Sets 28 and 29 · The museum read against itself

- **The last large round of accounts.** 32 objects, 16 people, eight groups, the Egyptian Museum of Berlin and the congress of
  Arab music of 1932. The last ones close known gaps: Yusuf Idris, Latifa al-Zayyat, Nabawiyya Musa, Malak Hifni Nasif, the Reda Troupe.
- **Our pages against each other.** One helper cut all texts into 19,837 sentences, put together those that speak of one subject, and
  read the 1,322 groups that could disagree. Nine facts were wrong. In 20 more places two pages gave two answers and did not say so.
  The Great Sphinx was 57 metres long, by an old measure from a time when much of it lay under sand. It is 73.
- **Our sentences against the web pages they cite.** All 50 pages were read a second time. About one sentence in six said a
  little more than its page: a "probably" was lost, or a view stood under the wrong name. All are corrected.
- **"About" for the early years.** Wikidata gives the day of the battle of Megiddo, 16 April 1457 BCE, as if someone had
  kept a diary. No year before 664 BCE is certain. The museum now says "about", as its chapters always did.
- **A third fresh reviewer.** The verdict: "Not yet, but close". 163,792 links inside the site and none broken; 45 villages drawn
  at random and all found, in Arabic and in English. Six points had to be repaired first, among them a line in a copied text that
  read as an insult, and memberships of living people that a filter let through.

**What went wrong, and what it taught.**

- **A citation is not the end of the check.** Every wrong fact above had a citation, and the program that checks citations had passed it.
  Two books can differ, and one page can be right while its neighbour is wrong. The lesson is in `lessons/`.
- **A decision taken too fast.** The reviewer found that an American list has named the Egyptian Muslim Brotherhood since January 2026. The
  builder first told two helpers to take the name out of the museum, and then found the founder's answer to this question, given
  the day before the build: keep the rule as it stands. The order was withdrawn within minutes. The new fact now goes to the founder.
- **A correction that broke a rule.** One corrected paragraph grew to 127 words, and a part of a story has at most 120, so that a slide
  fits one screen. The build refused it and said why.

## 24 December 2026 · Sets 30 and 31 · Faces, names and the way people ask

- **A wall of people.** The hall of the people was a long list. It now opens with 49 people, from Narmer to Mohamed Salah: a picture where the
  museum has a free one, and the name in large Arabic letters where it has none. The chapters and the parts of the River have their pictures too.
- **43 more accounts.** Nine events of the modern country, from the tanks before the Abdeen Palace in 1942 to the funeral of Nasser; and 34
  more, from Khufu's ship to koshari. The museum has 1,427 texts.
- **A title before a name.** Egyptians ask for "الملك فاروق", King Farouk, and the record says only "Farouk". The search found nothing. It now
  drops the title, asks again, and says that it did.
- **The books read again.** Some old scans had a poor text behind them, and were read again with a better reader. Then all 15,494 citations were run against
  the new index: 12,921 stand on their page, the others point to web pages and to data that the index does not hold, and none fails.
- **Captions for people.** "121012-N-WO496-004 SUEZ CANAL" is the name of a file, not a caption. A rule made 2,328 of them plain, and 218 were
  written by hand.
- **A picture of the right age.** The First Intermediate Period opened with tombs that are mostly younger. It opens now with the painted stela
  of a man named Indi and his wife Mutmuti, of about 2100 BCE.

**What went wrong, and what it taught.**

- **A reviewer's good advice against the brief.** It was sensible to hide 2,315 thin pages from search engines. The brief says: allow everything. Two of our
  own checks stopped the change, and the search for their reason led back to the brief. The lesson is in `lessons/`.
- **A better reader makes new mistakes.** The new reading of Lane's title page says 1925 where the page says 1825. The check of citations found
  it, because one of our sentences rests on that year. We looked at both readings, and the text was right.
- **A job that would have run for hours.** The program that finds the books for each page lost its store of earlier searches after a merge and began again on
  the slow disk. It was stopped, and the finished lists of the helper were joined by hand in seconds.

## 24 December 2026 · Sets 32 and 33 · What a page also says, and forty famous subjects

- **Forty subjects that a visitor expects.** A reader with no part in the work asked for what every museum of Egypt has, and forty names led nowhere: the ankh, the
  canopic jar, the Septuagint, the Book of Optics, the Thousand and One Nights, the flag, the football team, the mashrabiya. Each has a record, an account and its sources
  now. 11,665 objects of faience and 3,797 shabtis lead to the page that explains them.
- **Towns as Egyptians write them.** "Meet Ghamr", "Shebeen El Kom" and "Sers El Lyan" found nothing, because one word of each name is short. They find their towns
  now, and "تلا المنوفية" gives the Tala of Monufia, not another one.
- **130 records left.** Most were here by a mistake of letters: the Arabic name of Egypt, مصر, also stands inside "banker" (مصرفي). The founding of Baghdad was among them.
- **Three engines.** The whole check of 87 pages at fourteen sizes had run in Chromium only. It runs in the engines of Safari and Firefox too.
- **Osiris has a face.** 41 gods had an account, and one had a picture, while the museum holds hundreds of statuettes of them. 34 gods, 46 subjects and
  10 groups now show a thing of the museum, chosen by hand from contact sheets: the page on faience opens with the blue hippopotamus.
- The museum has 1,457 texts.

**What went wrong, and what it taught.**

- **True to the page, and still not the truth of it.** Every citation of 43 new accounts had passed the checker. A fresh reader opened the pages beside them: 11 accounts were
  right, and 5 had to be repaired before the launch. What was missing was nearly always the hardest fact. Our account of the sack of Alexandria in 1365 named the ships and not the 4,000
  dead. The tale of the royal mummies said that the men of one family were beaten, and the page says that one of them died of it.
- **A tool for it.** `tools/cite/hard-facts.py` lists the texts that say nothing of killing while the passage they cite does. Its first list had 96
  names. Most were harmless, nine were not: Selim's killing of the Mamluks, the Persian sack of Alexandria, torture under an Umayyad governor, the dead of Port Said in 1956.
- **A number that nobody had counted.** The text of pull request 32 said that 453 people had a new line on their page. 453 was a position in a file. The count from the records is
  181, and the text was corrected minutes later.

## 24 December 2026 · Set 34 · The faces of Egypt

- **154 pictures more, each looked at.** Sneferu, Qutuz, Ibn Khaldun, Maimonides, Huda Shaarawi, Umm Kulthum, Taha Hussein, Naguib Mahfouz and Mohamed Salah have a picture
  now, or a coin or a page of their own hand. Of the 230 people of the first rank 212 have one, 15 have a written reason why not, and three are never shown.
- **The dynasties show themselves.** 40 dynasties and states open with a thing of their own time: the stela of King Raneb, the blue tiles from under the pyramid of Djoser, a
  mosque lamp, a coin of the republic.
- **What was left out.** Three battle pictures with dead or drowning men, a photograph whose licence cannot be true, and a painting of a siege that would have stood for the battle
  of Ain Jalut. That page has no picture, and the list says why.

**What went wrong, and what it taught.**

- **"Nothing found" and "I could not look".** The tool that keeps a picture from standing twice on a page compares fingerprints. In one run it did not have the files, found 18
  copies in place of 144 and said nothing. The fingerprints are in the repository now, and the tool stops when one is missing.

## 24 December 2026 · Set 35 · The hard half of the page

- **A fifth reader, and a search through every text.** A reader with no part in the work compared 40 accounts with their pages. Eleven had to be repaired, and most for one
  reason: the page tells of killing, slavery or plunder, and the account does not. So a program looked for that in all accounts, chapters and exhibits. It
  gave 325 places. All were read; most were another sense of a word, and 28 texts were truly silent.
- **What they say now.** The first kings had their servants most likely killed for the burial. Hatshepsut's obelisks were cut by forced labour. Saladin's brother
  killed about 3,000 people of Qift. The Black Death took about 40 percent of Egypt. At least 1,150 demonstrators were killed in August 2013. Thousands of pieces from the
  Serapeum went to Paris.
- **165 records more.** Some people, films and tombs have their English name in the source only under "all languages", and the museum had passed them over: the
  newspaper Al-Ahram and the seven royal tombs of Tanis among them. The helper read all 173 candidates before 165 came in.
- **18 people fewer.** The source calls people of Omdurman and Khartoum before 1956 citizens of Egypt. Without another tie they belong to the Sudan.
- **Thirteen better pictures.** The page of the 15th Dynasty opens with a scarab of the Hyksos king Khayan, and the page of the Hyksos with a gold headband of their time. Khepri,
  the god in the shape of a beetle, has a heart scarab.

**What went wrong, and what it taught.**

- **The tool was there, and it was too narrow.** `tools/cite/hard-facts.py` had been written the same morning for this very fault. It knew the words for killing and torture only. It
  now knows four kinds of hard fact, and its whole list is read before a launch.

## 24 December 2026 · Set 36 · Nobody asks in vain

- **A list of what must not be missing.** The museum asked the open database Wikidata which subjects of Egypt have an article in twenty languages or more, and compared the answer with
  its own records. 229 were missing. They are here now: 67 topics, 39 gods, 30 groups, 30 monuments, 26 objects and more. The sons of Horus, the diary of Merer, the Cairo Opera House
  and the dinosaur Spinosaurus are among them. From now on the build stops when such a subject has no record and no written reason.
- **291 new accounts.** 103 tell a monument: the pyramid of Unas, the sun temple of Abu Gorab, the synagogue in Adly Street, the Mogamma, the bridge over the canal. 52 tell an
  event, from the First Crusade to the parade of the royal mummies, 71 a god and 19 a person. The rest go from the curse of the pharaohs to the film "Destiny" and the club Ismaily.
- **What was in the jars.** Old books say which son of Horus guarded which organ. The new accounts also say what Grafton Elliot Smith found when he opened mummies, and it was often
  another organ.
- The museum has 1,761 texts with 17,974 citations. A tool found the words of 14,648 on the page that they name. The other 3,326 point to web pages and to Wikidata, which the tool
  cannot open; the writers read those themselves.

**What went wrong, and what it taught.**

- **We had read pages of sites that say no.** Five sources of the museum were pages of two news sites whose `robots.txt` asks programs like us to stay away. We had read that file for
  the big harvests and not for single pages. The five sources are gone, and other papers tell the same facts. A new check stops the build when a source lies on a closed site. The files of all the
  sites that we cite were read, comment lines included.
- **An identifier from memory.** Two of the new texts had a wrong number of Wikidata, written from memory. No tool sees that. Both were found by hand, and the numbers come from the records now.
- **A film with the wrong writer.** Wikidata says that the actress Faten Hamama wrote "I Want a Solution", and our page repeated it. A writer of ours found the
  true name in a Cairo newspaper. The dish shakshuka stood in the year 1500, before the first tomato came to Egypt.
- **A princess with brothers from another century.** Wikidata had made one sister of two princesses called Sitamun, and so Amenhotep I stood among the brothers of a girl
  who lived 150 years after him. A test compares the lives of all brothers and sisters now. It found one more: a king with a date two centuries too early.
- **The page said more than we did.** A fresh reader laid 45 of the new texts beside their sources. Nine had to change. The text on the war of 1948 was silent on the refugees, the one on
  the stadium of Port Said on the knives and the closed gates, and the one on the American ship gave only one side's words. Jerusalem seemed to stay Christian after 1229, and it did not.
- **Three links to nowhere.** Only the full build could see them. A new check reads the links straight from the texts, in less than a second.

## 24 December 2026 · Set 37 · The League that nobody had asked for

- **The Arab League has a page.** It was founded in Cairo and sits there, and the museum had no record of it. The harvest had asked Wikidata for everything that names the country
  Egypt, and the League names only the city. Its first secretary general, Abdul Rahman Hassan Azzam, has an account too.
- **252 new accounts.** Fifty-two tell an emperor of Rome or Byzantium by what happened in Egypt in his years: the people of Alexandria whom Caracalla let his soldiers kill, the certificate that
  Decius asked of everybody. Sixty-nine tell a subject: feteer, henna, the scarab, football, the stock market that began in a café. Others tell the queens of the pyramids, the kings next door to the
  Ptolemies, an object, a Sufi order, or a museum abroad and how its Egyptian things came there.
- **315 more pages have a picture.** 310 free pictures came in. 43 more were fetched and left out: dead or wounded people, human remains, pictures of Jesus in churches,
  faces without a name, and pictures whose rights are not clear.
- **Thirteen things that stood twice** are one now: three buildings, two libraries, two films, a goddess, a battle, a harbour, a valley and two people. A small tool looks for the same name within 250 metres,
  and for the same name in one class.
- The museum has 2,013 texts with 19,620 citations. The tool found the words of 15,489 on the page that they name. The other 4,131 point to web pages and to records, which it cannot
  open; the writers read those themselves.

**What went wrong, and what it taught.**

- **A door marked "not for robots".** One of our tools asked Wikidata through an address that its `robots.txt` closes to robots. The same file opens another address for single entries. The tool uses
  that one now, and gives the museum's name.
- **The League without its host.** The card of the League listed its founders without Egypt, because a rule leaves out "Egypt" where every record has it. And it listed Morocco, which joined in 1958. Both
  are right now. The same look found 25 odd rows on other cards, such as a wall with an occupation.
- **The birthday of a footballer.** A scholar of the same name as Mohamed Salah was "born in 1992" in the museum. That is the footballer's year. It is gone, and so is the year of one more namesake.
- **Half of a sentence.** The first text on the League said that only twelve members wanted its offices back in Cairo in 1990. The sentence of the book runs on to the next page, and there it says that
  only twelve sent their ministers. It was seen before the text went in, because the next page was read too.
- **The peaceful emperors.** A fresh reader laid 109 of 132 new texts beside all their pages. 80 were right, 26 needed a repair, and 9 had a serious fault. Most of the nine told of an emperor's baths and
  journeys and passed over the dead. Titus had brought thousands of captives from Jerusalem to the mines of Egypt; Galerius and Maximinus Daza had Christians executed, "certainly many"; Julian
  threatened a librarian with torture. The words stood on the very pages that we cite. They stand in the texts now. 47 texts changed.
- **Two sides, or none.** The text on women in ancient Egypt told what they could not do. It now also tells that a wife could choose her husband, leave him, and own a house. The text on
  a bishop of Alexandria's quarrel with an emperor told one side's violence, and now tells both.
- **Three more doors.** The Penn Museum's site shuts out programs like us: we use the data file that it gives to everybody, and do not read its pages. The pages of University College London and of
  Smithsonian Magazine answered in the afternoon and refused in the evening. We do not ask them again, and nobody has compared 26 of our texts with those pages a second time.


## 24 December 2026 · Set 38 · Nobody without a story

- **Somebody counted the kings.** Ptolemy XII had a story and Ramesses VII had none. A count showed it: 762 kings, queens, princes and governors had a page with facts and no word on what they did. Five writers looked
  up the 501 best known of them, from the king whose sign was two falcons to the last queen, who later painted portraits to earn her living. 248 have a story now. After the
  rulers came the scholars, saints, officers and artists whom most languages of the world know.
- **1,023 new accounts**, 702 of them on people. The rulers without one are names of which our books know a tomb, a year or a seal and nothing more. They keep their card with facts. We did not write "little is known" five hundred times.
- **Whom our own texts name.** Readers met the scholar Weigall, the writer Josephus, the city of Byblos and the Land of Punt in our texts and could not open them, because their entries name another country
  than Egypt. 201 such subjects have a page now.
- **The name of your village.** A list of places had given us "Abū al Maţāmīr al Baḩrī". Somebody who lives there would write "Abu al-Matamir al-Bahri". 9,293 names stand in plain letters now, and the search still
  knows the scholar's form.
- **471 more pages with an account have a picture**, 310 of them on people.
- The museum has 3,036 texts with 26,696 citations. The tool found the words of 20,429 on the page that they name. The other 6,267 point to web pages and to records, which it cannot open; the writers read those themselves.

**What went wrong, and what it taught.**

- **"501" was not all.** Our own notes said for half a day that 501 rulers had no story. That was the list that went to the writers, and the list had a limit. A second count found 261 more names below the limit, among them the king of
  "The Eloquent Peasant". The number in a public sentence comes from the whole now, not from a list.
- **The gap that no reader saw.** Reviewers had read hundreds of texts and found faults in them. Not one could find a text that was not there. Only a list of all rulers, laid beside the list of all texts, showed it.
- **A tool that said "0" and had read nothing.** Our tool for hard facts was given the names of files and expected something else. It found no file, and it reported no problem. It stops now and says so. Then all 345 texts were
  read by it again.
- **One side's dead.** Seven texts on the war of 1973 gave the Egyptian dead, about 8,000, and passed over the 2,523 Israelis. The number stood on the same page of the same book. It stands in the texts now.
- **Raw code on seven pages.** Seven citations had lost a word and would have been shown to visitors as code. No check looked for a marker that is almost right. One does now.
- **April is not September.** The school of Bahr el-Baqar was bombed in April 1970, and the museum put it into the years of Sadat, who came to power that autumn. In a year in which one chapter follows another, the day decides now.
- **Nobody spoke Arabic yet.** The museum said that the vizier Rekhmire spoke Arabic, two thousand years before the language came to Egypt. So did the pages of 16 more people. A rule takes such lines out.
- **An insult among the names.** Anyone can write an "also known as" at Wikidata. A writer saw that the description of a quarter of Cairo was a sentence that insults it. A search then found obscene words and an accusation of murder among
  the Arabic names of living actresses, footballers and journalists. No check had looked for malice. All of it is out, and no ingest tool can write such a name past the new guard.
- **A reason that nobody gave.** For a corrected date we had written a reason of our own, "the first farmers". No page says it. A test asked for the page, and the reason became the words of the page.
- **A citizenship without a source.** A film star had a page because one line at Wikidata, without any reference, called her a citizen of Egypt. She has none now, and 65 more people who rest on such a line are listed.
- **The name that we do not write.** Two new texts named a movement whose naming is a question for the founder. The names are out, and the question stands in the list of open points.
- **The harder half of the page.** A fresh reader laid 132 of the new texts beside their pages: 109 were right, and 11 left out something serious. Thieves confessed to robbing a king's tomb, and the text did not
  say that they had been beaten first, as the page does. A city's own page passed over the fire that destroyed it. All of it is repaired. Our tool for hard facts now also reads the next page and knows words in Arabic, and two more
  helpers read the other new texts with it, looking for this one fault only. They changed 81.
- **A tool that was blind for the web.** One of these helpers told us what the tool could not see: it read books, and 395 of the new texts cite web pages. So we wrote a second small tool. It asks a site for its rules first, waits three
  seconds between two pages, and goes away when a site says no. It read 510 pages and gave 143 hits. Most were menus and advertisements. Three texts needed one more sentence each, on torture under the emergency law, for example.
- **Two men called Huy.** The story of the governor who was painted with giraffes and Nubian princes was written on the page of another governor of the same name, a century later. Nobody had compared the two entries. The text is out, and the
  writer then compared every other name of that round with its namesakes.
- **Ramesses II was no "statesperson".** Wikidata puts this word, or "politician", on kings, queens and viziers of every age, and we had printed it. 462 people who lived before 641 have lost it. A queen who was the wife of a king is no longer called "king" either.
- **Two pages too heavy.** The table of sources had grown with every web page that we cite, until two pages were over our own limit for a slow phone. It lists collections and datasets again, and the single web pages have a list of their own.

## 24 December 2026 · Set 39 · The doors open

- **egypt.islam.museum is open.** At 21:37 in the evening (02:37 UTC on 25 December) the address answered for the first time. The founder started every step, by hand: the graph, the pictures, then the pages. The first deploy sent 150,610
  files in 19 minutes. Then a robot asked the live museum 106 questions, from the first page to the last bytes of a film, and every answer was right.
- **The builder went through the open door too.** The lights of the towns, the atlas with its land, the web of links around Hatshepsut, a search in Arabic for Aswan, a pot from before writing, the page that says who made all this. Nothing was broken.
- **What had been a guess is known now.** We had written a list of eleven things that only a real deploy can prove. Nine are proved. Two wait: the daily sign of life of the graph, and the limit that stops a visitor who asks too fast.
- **Set 38 is ready to follow.** The live museum shows the state of set 37. The 1,023 new accounts wait for the founder's next three clicks.
- **One more account**: al-Nasir Dawud, who locked up his cousin al-Salih Ayyub at Karak. Eighty of the prisoner's soldiers waited for him, and when he was sultan of Egypt he bought many more. They became the Bahri Mamluks.

**What went wrong, and what it taught.**

- **The first try stopped, and that was right.** The deploy was started before the pictures were up. It named the 88,128 files that were missing and wrote nothing, so no visitor ever met a page with holes. A second try was refused because the
  number of allowed files was too low. A guard that says no on the first evening has done its work.
- **"The release is still a draft."** We went on saying so after the founder had made it public, because we had looked earlier in the day and not again. A sentence about the state of something needs a look in the same minute.
- **Two to three days, or one night.** The last step is a link from islam.museum, and that repository wants a full build of its 761,000 pages first. We had said that this takes days on our disk, and had written a question to the founder about it. Then we measured:
  the disk writes 150 pages in a second. Only the copying of the 583,000 source files was slow, and in memory it takes 26 seconds. We should have measured before we wrote the question.

## 24 December 2026 · Set 40 · The page that jumped

- **The first look at the live museum with a slow eye.** Eleven pages were loaded over the real network in three browsers. The largest picture or line of each stood after 0.1 to 0.7 seconds. No page set a cookie or asked another host for anything.
- **But some pages moved.** Whoever opened the atlas on a phone saw a list, reached for it, and then the map pushed it away. The search, the graph and two halls did the same. Now the room for the map, the answer and the pictures is there from the first moment.
- **The words stand at once in their own typeface.** The two main typefaces are asked for together with the page.
- **A small old photograph is no longer blown up.** It is shown as large as it is, and it is sharper.

**What went wrong, and what it taught.**

- **Fourteen sizes, three engines, no problem, and still wrong.** Every check had waited until the page was complete. On the building machine that is a blink, so nobody saw what happens during it. The browser check now slows the network, lets the pictures come late, scrolls, and measures.
- **The new check had to fail first.** We ran it on the build from before the repair. It found the atlas and the search, but it was silent on two halls that we knew to be wrong: its own empty pictures came too early. With half a second of delay it saw them too.
- **An error that only Firefox told.** The home page named the first station of the walk as its next page. Firefox wanted to fetch it early, our own security rule said no, and an error stood in the console. The line is somewhere else now.

## 24 December 2026 · Set 41 · A dead minister, adopted sons and an empty box

- **Years that lie outside a life.** Our source made a prime minister who died in 1914 a minister again in 1949. That was another man of the same name. We searched all people for such years: ten records were wrong and are repaired.
- **Sons by adoption.** The emperor Severus Alexander stood on his page as the child of a cousin five years older. Rome's emperors adopted the men who were to follow them, and 15 pages say so now. Julius Caesar is the father of Augustus again, by adoption.
- **Doubt where the source doubts.** Who was the mother of Cleopatra? The source calls the answer disputed, and now her page does too. Tutankhamun is "possibly" the son of Akhenaten, and Caesarion "allegedly" of Julius Caesar.
- **A link that shows something.** Who sends a page of the museum in a chat saw an empty box in many apps, because our pictures are AVIF files. Now each of 31,670 pictures has a card that those apps can read, with the whole object on it. Pages with no picture show Egypt at night.

**What went wrong, and what it taught.**

- **The first form of the rule took too much.** It looked at the kings as well, and eight pharaohs lost the last year of their reign: two chronologies date the same king a few years apart. We read the list of all changed records before we kept the rule. Now it compares no year before our era.
- **Every page was correct, and the link to it was empty.** We had checked how the pages look, and never how a link to them looks in somebody else's window. The first look at the live museum with the eyes of a chat program showed it.
- **A braid of somebody's hair.** A picture that goes into a chat leaves its notice behind. So a fresh reader looked at the pictures once more, before the cards went out, and found a loose braid of human hair with no notice and four worn figures that may be holy. Our word rule had taken the braid for a wig.
- **Green here, red in CI.** We ran all tests, then packed the cards, and did not run the tests again. One test knows the packs by name. Nothing that goes into a commit may change after its tests.
- **A guess about one marriage was wrong.** We thought that the husband's page had the same false years as the wife's. It had the right ones. The part of the rule that we had made for it was taken out again.

## 25 December 2026 · Set 42 · New pages in old clothes

- **Sets 38 to 41 are up.** The founder started the pictures, the graph and the pages by hand. 146,803 files went out in 37 minutes.
- **And the last check said no.** Of 112 questions to the live museum, one had a wrong answer: the stylesheet was the one of the first deploy. The robot asked again for ten minutes, and then the run was red.
- **The new file was there; nobody was given it.** Our Worker leaves a copy of each file at the edge of the network, close to the visitor, for five minutes. For stylesheets and scripts the edge kept it for more than 50.
- **A visitor could see it.** The atlas had four filters called "undefined": an old script was reading a new list of places. No error stood in the console.
- **Now every copy carries the time at which it was made**, and the Worker itself decides when it is too old. The copies from before have no time, so they count as too old at once.

**What went wrong, and what it taught.**

- **The robot looked at one file and spoke for eight.** Seven more stylesheets and scripts were old, and the smoke test did not say so. It compares every one of them now, and it says whether the bucket is old or only the copy.
- **We had written "five minutes" and never measured it.** The list of things that only a real deploy can prove had an open line about exactly this. The first deploy could not answer it, because on the first evening nothing was old.
- **Nobody told the search engines.** The run stopped before that step, and the next deploy would have found nothing new to tell. The deploy form has a new box for this case.

## 26 December 2026 · Set 43 · A walk with a telephone

- **Green again.** The founder started the deploy with the repair of Set 42. All 113 questions had the right answer, the atlas has its four filters with their names, and the search engines were told of 140,967 pages.
- **A walk with a telephone.** Until now three test browsers had looked at the museum, and never the Safari of an iPhone. With Apple's simulator the builder walked through the live museum: a search typed on the glass keys, the atlas, the web
  around Hatshepsut, a pot of basalt turned with one finger, the pyramids of 1897 as a film, the names of Ramesses II in their palace fronts and rings, by day and by night, upright and sideways. One thing was wrong: the button beside the search field
  covered one side of the ring that shows where you are. The ring lies on top now.
- **All 947 cards of places, monuments, gods and states, seen by eye.** They lay on nine sheets, buildings beside buildings. Three were enlarged: a bust with a halo, which the Metropolitan Museum calls the head of Spring; a dancer between two men; and a saint's
  flask from the Kharga oasis, whose figure no museum names. All three stay.
- **The door from the older sister is open.** islam.museum has a banner for this museum below "Ask islam.museum", with the Nile on it, and a link in its header and its footer, in seven languages. The founder had it merged on 25 December
  ([pull request 11990](https://github.com/amado2k5/islam-museum/pull/11990)). It is live: the first page of all seven languages leads here. The other way holds too: 2,300 addresses of islam.museum stand on our pages, and all of them are pages of its new build.
- **A letter to the next museum.** Morocco is being built already, and other countries will follow. What this build learned the hard way stands on a few pages now (`docs/engineering/20-next-country.md`), and what Morocco learned when it copied our engine stands there too.

**What went wrong, and what it taught.**

- **The Mac stopped, and with it an hour of small things.** At 01:23 on 25 December the whole machine restarted while several heavy jobs ran. Every memory disk was empty afterwards, and this set had not been committed. The record of the session still held each
  edit, so nothing is lost, but that was luck. Small sets go to GitHub at once now.
- **A disk that was no longer only ours.** The builder ejected its own memory disk, and another session was using it. The list of its folders was on the screen, in the same command that ejected it.
- **A rule that we had changed only in words.** We had decided long ago that a loose braid of hair is the hair of a person. We repaired the two braids that we knew, by hand, and left the rule as it was. The third braid came in with 6,000 later objects.

## 26 December 2026 · Set 48 · Thirty-one notes from the younger sisters

- **The copy teaches the original.** Eight museums are being built on an engine that began as a copy of this one. Its builders repaired what they found, then read our code again and sent a list of 31 faults that we still had. Twenty-seven are repaired here; four stay as they are, with
  the reasons in the decisions.
- **What a visitor may notice.** The words of a search no longer leave the device. And a reader who uses a screen reader hears a name for the sign of honour after a name.
- **What nobody will notice, we hope.** The upload asks the records before a picture goes out. The deploy puts its programs together before the first page changes, and refuses a museum that has lost its pages. The graph database says when it is being loaded, so no half-new answer is kept.
- **5,708 addresses more under lock.** Every list, year, day and page about the museum is now on a file that a check compares with each build.

**What went wrong, and what it taught.**

- **A guard that was copied once and never again.** Our list of blocked names had 6 patterns, because we took it over on the first day. The list of the sisters had grown to 82. A safeguard that came from somewhere else needs a look back at where it came from.
- **Three names that we had made up.** Three Arabic names of events had no source, because we had translated them ourselves. A museum may translate a title, but it must not show its own words as a name that others use.

## 27 December 2026 · Set 49 · Asking two other machines where to look

- **Questions, not answers.** The founder let the builder ask ChatGPT and Gemini where better sources could be found. Their answers were treated as a list of addresses. The builder opened the pages, read them, and wrote only from those.
- **What a visitor finds now.** Nineteen pages say more, or say it better. The Cairo Tower has its builder and the war that stopped the work. Musharrafa has a childhood. The pope Cyril VI was chosen by lot. The Hyksos page tells what the teeth of 75 people show: they did
  not come as an army. The chapter before writing has the tomb with the small ivory labels, found long after our old book was printed.
- **A date that a table settled a little.** The dish hawawshi was said to be of the 1930s or of the 1970s. A study of street food lists it as sold in 1950.

**What went wrong, and what it taught.**

- **The best library said no.** The UCLA Encyclopedia of Egyptology and the Arabic library of Hindawi refuse programs that read. The builder did not look for a way round, and both are written down as closed. Then a test of our own found an article of that encyclopedia among our
  sources. It is out, and two passages were written again.
- **A site that we shut out by mistake.** The museums of Berlin name Claude in their rules, and the builder read only the name. The lines below it close no more than they close to everybody. A colleague of another museum noticed it within minutes.

## 27 December 2026 · Set 50 · The best library opens, by hand

- **The founder opened the door.** The UCLA Encyclopedia of Egyptology shuts out programs, and the builder had written it down as closed. The founder allowed the builder to read such sites in the founder's own browser, page by page. Thirteen articles by thirteen scholars are now among our sources.
- **What a visitor finds now.** Eight chapters of ancient Egypt say where scholars have moved on since the old books. The Hyksos did not invade, most scholars say. Avaris, which Breasted could not find, has been dug since 1966. The Old Kingdom had no single cause of death. A king of Kush has
  changed places with the next one. The workers of the pyramids slept in long halls, with bakeries beside them.
- **Facts that came home.** The numbers on the unread Meroitic language, taken out in Set 49 with their source, are back.

**What went wrong, and what it taught.**

- **Old books said "nobody knows", and we had repeated it.** The chapter on the Hyksos opened its last part with Breasted's sentence that nobody could say where Avaris stood, and left it there. A sentence on what is not known ages faster than any other, so it needs the year in which it was true.

## 27 December 2026 · Set 51 · Two forgotten pharaohs

- **What a visitor finds now.** For twenty years the south of Egypt fought the Ptolemies under two pharaohs of its own, Haronnophris and Chaonnophris. No page of the museum had named them. The chapter on the Ptolemies tells their story now, with its causes and with what the government did to the losers.
- **A statue with a history.** The page on Mahmoud Mokhtar says where he learned, who saw the small model in Paris in 1920, and that private gifts and then the state paid for the large one.
- **The dead of El Alamein.** The page gives the numbers of the bodies that keep the graves, for the Commonwealth and for Germany. The Italian memorial waits for a source.

**What went wrong, and what it taught.**

- **An overview hides what it does not know.** Our chapter gave the revolt one sentence, because Budge gave it little room in 1902. Nobody noticed, since the sentence was right. A chapter that rests on one old book needs the question "what is missing here?", and the book itself cannot answer it.
- **The machine had the year wrong.** Gemini dated the paper to 2014; the last page is signed 2004. The rule to open every lead paid for itself again.

## 27 December 2026 · Set 52 · The door says that it is open

- **An open door without a sign.** Every robot could always read the museum. A robot that asks "may I learn from this?" found no answer. Now the answer is yes, in `robots.txt` and in a header of every page, in the same words as on islam.museum.

## 27 December 2026 · Set 53 · The museum gets a face

- **An emblem.** The Nile cuts through three layers of earth and opens into the Delta: a place and a time in one sign. ChatGPT drew it after a letter that told it everything about the museum. It stands in the menu, in the tab of the browser, on the home screen of a phone, on the About page, in the footer and on the card of a shared link.
- **Three new doors on every page.** Volunteer says what only people can bring: the memory of a street, a script, a camera in the right place. Donate lists every way to give, and what a gift does not buy. Shop leads to the shop of the family.
- **A letter box.** The About page says where to write.
- **For robots.** Every page names the sitemap and the guide for AI, and the home page says in the language of machines what this museum is.

**What went wrong, and what it taught.**

- **A sun became a head.** The first emblem had a gold disc over the river. At the size of a browser tab it was a person in a wide robe. Whoever draws a sign knows what it means; look at it as somebody who does not, and at 16 pixels.
- **A longer menu broke the widest screens.** Three more links fitted on a laptop and not on a desktop, where the header is one row. The one row now begins at a wider window.

## 27 December 2026 · Set 54 · A letter box with its own name

- **One address.** Whoever writes to this museum writes to `egypt@islam.museum`, about a wrong date, a gift, a lesson or an hour of their time. Before, two addresses of the parent museum stood here, and a letter needed the word "Egypt" in its subject.

## 27 December 2026 · Set 55 · The museum answers machines

- **Every record has a second address.** Put `/api/v1` before the address of a page and `.json` after it, and a program reads what a visitor reads: the names, the dates, the article, the pictures with their licences, and the sources of all of it.
- **An AI assistant can ask the museum.** It gets six tools: find a name, open a record, see what is around it, find the way from one record to another, follow the rulers, and follow an object from the ground to its museum. No AI runs in the museum; it looks things up.
- **The way is signposted.** The bottom of every page, its invisible head, the guide for AI and the file for robots all name the API.

**What went wrong, and what it taught.**

- **Copying the model would have doubled the museum.** islam.museum keeps one file for each record. For us that is 159,000 more files in every full deploy. The visitor cannot see the difference between a file and a line in a larger file, so we took the larger file.
- **The river ran over the footer.** On a wide screen the list of reaches stays in view, and at the end of a long page it lay on top of Volunteer and Donate. It had been so on the live museum. Nobody had scrolled to the very end and looked.

## 27 December 2026 · Set 56 · The last things that waited

- **72 more rulers have a story.** Ankhtifi feeds his people in a famine, or says so. Prince Nikaure makes his will while he still stands on his two feet. Queen Pheretime comes to Egypt and leaves with an army. Louis IX sits in chains at Mansura, and a poet tells the French not to come back.
- **123 more pictures**, most of them of towns, oases, lakes and governorates that had only a map: palms by a lake in Siwa, the mouth of the Nile, hot-air balloons at Luxor, Philae before the dams.
- **The thin pages are thicker.** Slavery in ancient Egypt, the famine of the First Intermediate Period, the taxes of the Ptolemies, the life of the reciter Abd al-Basit and the Italian memorial at El Alamein have newer sources.
- **Five people were in the museum twice.** Now each has one page, and the old address leads to it.
- **The keyboard is easier to follow.** In the bar of the halls the outline around the chosen link was cut off on one side.

**What went wrong, and what it taught.**

- **Nobody had searched for Weshptah.** The books of 1900 spell an Egyptian name in their own way. The first search used our spelling, found nothing, and we wrote that the books know nothing. Zero results say something about the search first, and about the books second.
- **The writers found what the rules had missed.** Two records of one poet lay side by side for weeks: one had him drown in 1168, the other had him die in 1172. No program compared them, because their names are spelled differently. A writer who asked "who was this man" saw it in a minute.
- **A tidy list hid a missing step.** Joining two records changed the names of the records around them, and two pages of years disappeared. The check of the addresses stopped the build and named both.
- **The print knew better than its page.** Commons calls an engraving "the Roman baths at Alexandria, Egypt". On the paper itself stands "Alexandria Troas", which is a town in Turkey. We read what is on the picture before we believe what is under it.
- **A new rule had not reached the old pictures.** The rule on licences became stricter one day, and the pictures already in the museum were not asked again. Two photographs from a Slovenian collection had to go. A rule is only finished when everything has been through it.
- **The slow disk.** Six museums worked on one disk, and a list of file names took ten minutes. The finished pictures were safe on GitHub, so we fetched them back to another disk in four minutes and went on there.

## 1 January 2027 · Set 58 · Ten rulers, and the worst parts of their pages

- **Ten more rulers have a story.** Abu'l-Fawaris Ahmad is chosen while still a child. Jaysh and Harun inherit the breaking Tulunid state. Al-Aziz Uthman fights his brother for the Ayyubid inheritance. Salamish, Muhammad Tatar, Timurbugha and Tuman Bay I rise and fall in the Mamluk order. Al-Musta'in is caliph and briefly sultan, and Sufi Abu Taleb keeps the presidency for eight days.
- **The hard parts are not passed over.** Harun's page tells of the sack of al-Qatai, the assaulted women and the seventeen Tulunids sent in chains to Baghdad. Jaysh's page tells of the uncles he killed, the unrest and the plunder and fire. Tuman Bay's page tells of the judge paraded half naked, Jan Balat's widow Assilbai robbed and ill-treated, 300 captives hanged and women sold into slavery.
- **A truer count.** The rulers page holds 796 people. After this set 369 of them still have no account, counted by the tool of the page itself against the files of `content/en/person/`; the number in the open points now comes from that count.

**What went wrong, and what it taught.**

- **A footnote named the victim.** Tuman Bay's violence against Assilbai stood in a footnote of the cited page, not in its main lines. A review that asks only "is this sentence on the page?" passes the omission; one that asks "whom does the page name?" does not.
- **A citation behind a paragraph is not a citation behind each sentence.** The first draft sometimes put one marker after two or three factual sentences. The sentences were joined or given their own markers, and the checker wrote the proofs again.

## 1 January 2027 · Set 59 · The Ottoman chapter has no empty chair

- **Twelve more rulers have a story.** Mahmud Pasha is assassinated in Cairo. Üveys Pasha raises the remittance to Istanbul. Mehmed III, Mustafa I, Osman II, Suleiman II, Ahmed II, Mustafa II and Osman III pass through wars, mutinies and depositions. Divitdar Mehmed Emin Pasha dies on the day he reaches Egypt. Köprülü Hafız Ahmed Pasha governs Egypt near the end of a long provincial career, and Ismail Bey survives the wars of the Mamluk households until plague decides the contest.
- **The hard parts are not passed over.** Mehmed III's page begins with the execution of his nineteen half-brothers. Osman II's page ends with his killing at Yedi Kule. Mustafa I's page says plainly that he was unable to rule. Ahmed II's page tells of the murdered grain tribune and Cairo's famine. Ismail Bey's page tells of extortion, oppression and anarchy in the countryside.
- **A truer count.** After this set 357 of the 796 people of the rulers page still have no account, counted by the tool of the page itself against the files of `content/en/person/`.
- **A new book joins the verifiable library.** The six volumes of the `Sicill-i Osmani` are linked for citation checking, so the Ottoman register can be cited and mechanically verified like the encyclopaedia.

**What went wrong, and what it taught.**

- **Two pashas shared one name.** Köprülü Hafız Ahmed Pasha of Egypt is Köprülüzade Hafız Ahmed Pasha, son of Nu'man Pasha, not the earlier grand vizier of the same name. A person is not ready to write until the question "which one is this?" has an answer.
- **The scan page is not always the printed page.** In the `Sicill`, the text of a printed page can stand on the scan leaf before or after it. The citation checker caught what the page numbers alone did not.
- **Ottoman OCR speaks in broken words.** Mısır appears as `Msir`, başdefterdar as `basclefterdar` and Receb as `Receh`. A citation hint quotes the scan as it is, not as the writer wishes it were.

## 1 January 2027 · Set 60 · The first Abbasid governors

- **Ten more rulers have a story.** Al-Sari ibn al-Hakam wins power in a divided Egypt and loses his son, his brother and his enemies to the war. His son Abu Nasr inherits a country split between Fustat and the Hawf. Isa ibn Yazid, Abdawayh, Muzaffar and Malik ibn Kaydar, Musa ibn Abi al-Abbas, Ali ibn Yahya, Harthamah and Hatim pass through revolts, appointments and short reckonings of office.
- **The hard parts are not passed over.** Al-Sari's page tells of the plundered house, the killing and crucifying of his enemies, and the officers drowned in the bored-through boat. Abu Nasr's page tells of seven thousand said to be dead and of Fustat begging not to be burned. Isa's page tells of the defeated son, the night flight, the army left to the spears, the rebel leaders beheaded and crucified, and the captives led away in misery. Musa's page says that the inquisition pressed Egypt's jurists until most gave the demanded answer.
- **A truer count.** After this set 348 of the 796 people of the rulers page still have no account. The drop is nine, not ten, because the rulers page does not yet list al-Sari ibn al-Hakam: the copied record from islam.museum has no office of rule. The account is written, and the missing office is now an open point.
- **The book joins the library.** The modern Arabic edition of al-Kindi's governors and judges is indexed and citable, and Guest's 1912 edition joins the source records and the "In the library" pass.
- **A file-name fault is repaired.** Folder and PDF names are identifiers, not prose. The JSON writer keeps their exact Unicode bytes in memory and, where those bytes are not NFC, writes them as JSON escapes: the file in git is NFC, and `JSON.parse` gives the exact scan path back. A duplicate scan that an uploader had called “Ancient Egypt Book Collection” is not made into a source record again; its old id stays among the gone ids.

**What went wrong, and what it taught.**

- **A ruler can have a page and no chair.** Al-Sari's sons point back to him as their predecessor, yet his own record had no `held_office` relation because islam.museum does not give its Wikidata id. A page written is not necessarily a page reached.
- **Generated data can hide an obsolete link.** Rebuilding the library records removed three islam.museum links whose target records no longer exist in the copied data. A diff of additions is not enough; removals need a reason too.
- **Unicode equality is not byte equality, and a text file can be NFC while its decoded strings are not.** The Arabic scan folders that looked unchanged in a diff changed normalization when they were written again. JSON string escapes keep the repository’s encoding rule and the index’s exact folder names at the same time.
- **The hard-facts pass found what the first draft had jumped over.** The executions and the captives of the Hawf war stood just after the cited sentences, in the same story. The first draft stopped at the governor's own escape; the review put the victims back.
