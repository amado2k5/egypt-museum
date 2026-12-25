# 04 · Architecture

Written 24 December 2026, before the build. It follows `01-lessons-from-islam-museum.md` (the pitfalls) and
`02-concept-and-journeys.md` (what is being built). Each choice names the options set aside; the short form of every
decision is in `decisions.md`.

## 1. The shape in one paragraph

The museum is a **graph of records kept in git** and a **site built from it ahead of time**. Ingest tools on the Mac
read the harvested material on the LaCie and write records into `data/` as JSON Lines. A generator written for this
museum turns the records and the prose in `content/` into static pages. A deploy workflow, started by the founder,
uploads only the files that changed to the folder `egypt/` of islam.museum's R2 bucket. One Worker answers
`egypt.islam.museum` by reading that folder. A second Worker answers graph questions from a Neo4j AuraDB instance
that a sync script fills from git. Nothing a visitor does runs a model or per-visitor code.

## 2. Repository layout

```
scripts/  catalogue/  manifests/  sources-raw/     the groundwork (harvesters, source lists, manifest); unchanged
docs/kickoff/                                      the research and the kickoff prompt
docs/engineering/                                  design, architecture, decisions, lessons, research notes
docs/making-of/                                    the build journal and the live board
schema/                                            classes, kinds, predicates, licences, periods, reaches, sources (JSON)
data/<class>/<source>-<nn>.jsonl                   the graph: one record per line (terms by source: D52)
derived/<name>/…                                   data computed from the records and the harvest by a tool on the Mac
                                                   (library matches, media pack lists); never edited by hand
content/en/<class>/<slug>.md                       prose with citations (CC BY-SA 4.0)
content/en/pages/*.md                              the legal and method pages
site/                                              the generator: templates, components, styles, scripts, fonts
tools/ingest/                                      harvested material → records (run on the Mac, not in CI)
tools/media/                                       images → derivatives and packs (run on the Mac)
tools/maps/                                        elevation and land cover → map tiles (run on the Mac)
tools/cite/                                        citation checks against the book index (run on the Mac)
tools/check/                                       every check that CI runs
tools/deploy/                                      the publisher, the smoke test, IndexNow
tools/graph/                                       the Neo4j projection and sync
tools/safety/                                      the content-safety library, copied from islam.museum
workers/site/                                      the host of egypt.islam.museum
workers/graph/                                     the graph query service
tests/                                             unit tests (Node's test runner)
changelog.d/                                       one file per change
```

`.gitignore` admits only listed paths, as before. Harvested originals, OCR text, page images and scans never enter
git. Build output (`dist/`), `node_modules/` and caches live only in the APFS build image
(`/Volumes/LaCie/egypt-build.sparsebundle`, mounted at `/Volumes/egypt-build`), where the working clone is
`/Volumes/egypt-build/egypt-museum`.

**The country is a parameter.** Everything specific to Egypt is in `schema/` (periods, reaches, kinds),
`scripts/countries/egypt*.json` (what to harvest) and `site/config/site.json` (name, host, language, mark, themes).
The generator, the checks, the Workers and the deploy tools contain no Egyptian fact. A Morocco museum starts by
copying those three places and running the same tools.

## 3. Language and dependencies

- **TypeScript run directly by Node 24** (type stripping), for the generator, the ingest tools and the checks. No
  transpile step. `tsc --noEmit` checks types in CI.
- **Plain JavaScript modules for the two Workers**, with pure routing functions that are unit-tested without a
  Workers runtime, as islam.museum's school Worker is written.
- **Python (through `uv`) only where the groundwork already uses it:** the harvesters in `scripts/`, OCR with Apple
  Vision, font subsetting and the map tile renderer.
- **Runtime dependencies of the site: none.** The pages are HTML and CSS; scripts are small modules written for this
  museum. One library is loaded, only on the page that needs it: Leaflet with the PMTiles reader (the atlas).
- **No framework.** Astro, which islam.museum uses, was set aside: at this size its build time, memory use and
  per-page overhead were islam.museum's main engineering cost (`01`, C1 to C5). The generator here is a few
  thousand lines of string templates with indexed look-ups.

## 4. The data model

### 4a. A record

One JSON object per line. Short keys, because there are well over 100,000 records.

```json
{"id":"place/aswan","kind":"city","label":"Aswan",
 "names":[{"t":"أسوان","lang":"ar"},{"t":"Swenett","lang":"egy-Latn","type":"ancient"},{"t":"Syene","lang":"grc-Latn","type":"ancient"}],
 "desc":"City on the east bank of the Nile at the First Cataract.",
 "start":{"y":-2600,"p":"circa"},"geo":[24.0889,32.8998],
 "rel":[["located_in","place/aswan-governorate",{"s":0}],["on_reach","reach/first-cataract",{"s":1}]],
 "facts":[{"k":"population","v":"…","at":"2017","s":0}],
 "ext":{"wikidata":"Q29888","geonames":"359792","pleiades":"786123"},
 "img":["media/commons-12345"],
 "src":[{"id":"source/wikidata","loc":"Q29888","at":"2026-12-23"},{"id":"source/egypt-museum-atlas"}],
 "prov":{"by":"ingest/gazetteer","v":1},"imp":1}
```

| Key | Meaning |
|---|---|
| `id` | `<class>/<slug>`, permanent. `aliases` lists former ids |
| `kind` | A kind from `schema/kinds.json` for the class |
| `label` | The English name shown as the title |
| `names[]` | Other forms: `t` text, `lang` a BCP 47 tag (`ar`, `egy`, `egy-Latn` for transliteration, `cop`, `grc`, `la`, `fr`), `type` (official, ancient, old, throne, birth, Horus, variant, romanised), `mdc` Manuel de Codage for a hieroglyphic form, `s` source index; for an `old` name of a village also `w` and `inf` (`08-places.md`, section 12) |
| `desc` | One plain sentence saying what this is |
| `start`, `end` | Dates: `y` year (negative is BCE as historians count it: `-30` is 30 BCE; there is no year 0), optional `m`, `d`; `p` precision (`day`, `month`, `year`, `circa`, `decade`, `century`); optional `cal` (`julian`, `gregorian`, `hijri`) and `note` |
| `geo` | `[latitude, longitude]`, with optional `geop` (`exact`, `approx`, `centroid`) |
| `rel[]` | Edges: `[predicate, target id, qualifiers]`. Written once; inverses are computed at build |
| `facts[]` | Literal facts that are not edges: key, value, unit, date, source index |
| `ext` | Identifiers in other systems |
| `img[]` | Media record ids, first is the lead picture |
| `src[]` | The sources of this record. Every fact, name and edge points to one by index (`s`). At least one is required |
| `prov` | Provenance: which tool or model wrote the record, and its version. Records written or enriched by a model name the model |
| `own` | `"im"` when islam.museum owns the record; such records are never edited here |
| `imp` | Importance: 1 cornerstone, 2 major, 3 the rest. Drives search rank, indexes and the Neo4j projection |
| `flags[]` | Handling flags. The list is `schema/flags.json`, with the classes that may carry each flag: `human-remains`, `prophet-depiction`, `no-depiction` (a person who is never shown), `contested`, `needs-english-name`, `rough-position`, `snapped`, `romanised`, `ar-spaced`. The check `schema` refuses any other flag |

**Why JSON Lines in shards, not one YAML file per record as at islam.museum.** One file per record means more than
100,000 small files: slow checkouts, slow builds, an exFAT working tree that cannot hold them, and slugs that become
file names (`01`, C3 and D1). A shard is a text file of at most about 8 MB, sorted by id, so a change to one record
is a one-line diff. Shards are named by the source that owns them (`data/object/met-03.jsonl`), so two ingest tools
never write the same file, and a record's shard is fixed by a hash of its id, so adding records does not move others.

### 4b. Classes

`period`, `state`, `person`, `place`, `monument`, `object`, `event`, `work`, `topic`, `deity`, `group`, `sign`,
`holder`, `source`, `story`, and two that have no page of their own: `media` (one image, sound or model with its
licence, credit and source address) and `reach` (the eleven stretches of the River).

This reuses islam.museum's classes where they fit: `person`, `place`, `object`, `event`, `work`, `group`, `source`,
`period`, `media` keep their names and meaning; islam.museum's `building` is `monument` here, because Egypt's
record includes pyramids, tombs, quarries, dams and archaeological sites that are not buildings; `polity` is `state`;
`concept` is `topic`; `exhibit` is `story`. `deity`, `sign`, `holder` and `reach` are new. Kinds are in
`schema/kinds.json`: for objects they include stela, statue, relief, papyrus, ostracon, coffin, amulet, scarab,
vessel, jewellery, textile, coin, manuscript, print, photograph, plate and model.

### 4c. Predicates

`schema/predicates.json` lists each predicate with its inverse label, its domain and its range. It reuses
islam.museum's names where the meaning is the same (`located_in`, `part_of`, `ruler_of`, `successor_of`,
`capital_of`, `built`, `commissioned`, `held_by`, `made_in`, `depicts`, `occurred_at`, `author_of`, `member_of`,
`parent_of`, `spouse_of`, `teacher_of`, `born_in`, `died_in`, `buried_in`) and adds the ones Egypt needs:
`found_at`, `excavated_by`, `in_period`, `under_state`, `in_reign_of`, `on_reach`, `dedicated_to`, `written_in`,
`inscribed_with`, `about`, `plate_of`, `directed`, `performed_in`, `same_as`.

`example_of` and `made_of` lead from an object to the page that explains the thing: a shabti, a canopic jar, a senet board, a tiraz
textile, a piece of faience. `tools/ingest/lib/example-of.ts` makes them only from a sure word of the object's own museum: the word in
its title, or the material. On 24 December 2026 they were 15,846. The graph service leaves both out when it looks for a way between two
records (`HUB_TYPES`), because thousands of objects share one material.

`author_of` leads from a person to the books of the library that the person wrote: Petrie, al-Jabarti, Lane. The pairs stand in
`schema/book-authors.json`, `tools/ingest/lib/book-authors.ts` writes them on the person's record, and they are marked as made by the
library and not by Wikidata (decision D345).

### 4d. Time

- **Thirty chapters** (`schema/periods.json`), each a `period` record with start and end years and an accent colour:

| # | Chapter | Years | Source of the dates |
|---|---|---|---|
| 1 | Before writing | to about 2950 BCE | UEE chronology (PeriodO) |
| 2 | Early Dynastic Egypt | 2950–2670 BCE | UEE chronology (PeriodO) |
| 3 | The Old Kingdom | 2670–2168 BCE | UEE chronology (PeriodO) |
| 4 | The First Intermediate Period | 2168–2040 BCE | UEE chronology (PeriodO) |
| 5 | The Middle Kingdom | 2040–1640 BCE | UEE chronology (PeriodO) |
| 6 | The Second Intermediate Period | 1640–1548 BCE | UEE chronology (PeriodO) |
| 7 | The New Kingdom | 1548–1086 BCE | UEE chronology (PeriodO) |
| 8 | The Third Intermediate Period | 1086–664 BCE | UEE chronology (PeriodO) |
| 9 | The Late Period | 664–332 BCE | UEE chronology (PeriodO) |
| 10 | Ptolemaic Egypt | 332–30 BCE | UEE chronology (PeriodO) |
| 11 | Roman Egypt | 30 BCE–394 CE | UEE chronology (PeriodO) |
| 12 | Byzantine and Coptic Egypt | 394–641 | Wikidata Q202311 |
| 13 | The Arab conquest and the Rashidun | 639–661 | Wikidata Q12490507 |
| 14 | Umayyad Egypt | 661–750 | Wikidata Q8575586 |
| 15 | Abbasid Egypt | 750–935 | Wikidata Q12536 |
| 16 | The Tulunids | 868–905 | Wikidata Q4147013 |
| 17 | The Ikhshidids | 935–969 | Wikidata Q3973996 |
| 18 | The Fatimids | 969–1171 | Wikidata Q160307 |
| 19 | The Ayyubids | 1171–1250 | Wikidata Q63135869 |
| 20 | The Bahri Mamluks | 1250–1382 | Wikidata Q248786 |
| 21 | The Burji Mamluks | 1382–1517 | Wikidata Q249934 |
| 22 | Ottoman Egypt | 1517–1798 | Wikidata Q491507 |
| 23 | The French expedition | 1798–1801 | Wikidata Q253684 |
| 24 | Muhammad Ali and his successors | 1805–1867 | Wikidata Q142913 |
| 25 | The Khedivate | 1867–1882 | Wikidata Q127861 |
| 26 | The British occupation | 1882–1922 | Wikidata Q2474428 |
| 27 | The Kingdom of Egypt | 1922–1953 | Wikidata Q124943 |
| 28 | The Republic under Nasser | 1953–1970 | Wikidata Q3087763 |
| 29 | The Republic under Sadat and Mubarak | 1970–2011 | Wikidata Q79 |
| 30 | Egypt today | 2011 to the present | Wikidata Q29198 |

  The dates of chapters 1 to 11 are those of the chronology of the *UCLA Encyclopedia of Egyptology*, read from
  its PeriodO record (CC0); each period record carries the PeriodO identifier. Chapters 12 to 30 take their dates
  from the Wikidata entity named in the table. Other chronologies of ancient Egypt differ by decades, and each
  period page says so. Chapter boundaries overlap where history did (the conquest of 639–641 belongs to chapters
  12 and 13). This table is written from `schema/periods.json`, which is the truth.
- **Dates are stored as given by the source** with their precision. Conversions are computed and labelled as derived:
  a Hijri year is shown beside dates from 622 CE in chapters 13 to 22, by the tabular Islamic calendar.
- **States and dynasties** are `state` records linked to chapters by `in_period`. A ruler links to the record of
  the office by `held_office` with the years of rule as qualifiers, and to the one before by `successor_of`
  (`14-calendar.md`, section 3). islam.museum's own records use `ruler_of` to a state.

### 4e. Place

- **Eleven reaches** (`schema/reaches.json`) make the River. From south to north: Nubia and the First Cataract;
  Upper Egypt, the Theban region; Upper Egypt, Abydos to Asyut; Middle Egypt; the Faiyum; Memphis and Cairo; the
  Delta; Alexandria and the north-west coast; the Canal and Sinai; the Eastern Desert and the Red Sea; the Western
  Desert and the oases. Every governorate belongs to one or more reaches; every place gets its reach from its
  governorate or its coordinates.
- **The administrative tree** is governorate → district (markaz or qism) → shiyakha or village, from the open
  administrative divisions data (CC BY 4.0). Gazetteer places are attached to districts by a point-in-polygon join
  against the district polygons (geoBoundaries ADM2), which the gazetteer did not have.
- **River order.** Places in the valley are ordered by their distance along the Nile's centre line, measured from
  Egypt's southern border at 22° N (`riverKm` in `tools/ingest/lib/geo.ts`; the Low Dam at Aswan is at km 344.6). That gives every valley place an upstream and a downstream neighbour. Places off the river are
  ordered within their reach from south to north.
- **Ancient and medieval layers** come from Pleiades (CC BY), al-Thurayya (CC BY) and the AWMC data (ODbL). A modern
  place and an ancient place are linked by `same_as` only where Wikidata or Pleiades records the identity;
  otherwise the page says "near", with the distance.

### 4f. Sources and citations

- A `source` record describes a book, a journal volume, a dataset or a collection, with its licence class (`pd`,
  `egypt-pd`, `official`, `open`, `read-only`, `link-only`).
- A record cites through `src[]`. Prose cites with `{cite:<source-slug> p.<n>}`; the generator turns the marker into
  a numbered note with a link to the scanned page where the source is on the Internet Archive.
- **A book citation is never typed from memory.** `tools/cite/verify.py` looks up each `{cite}` in the full-text
  index (`index/books.sqlite`) and confirms that the page exists and contains the words the sentence relies on. It
  writes the result to `content/en/…/<slug>.cites.json`, which is committed; CI checks that every marker has a
  verified entry. Wikipedia is used for orientation only and is never the source of prose.
- Automatic "In the library" lists (full-text matches of a record's name) are labelled as automatic matches and
  kept apart from the citations of the museum's own statements.

## 5. Ingest

Each tool in `tools/ingest/` reads one family of harvested material from the LaCie and writes shards under `data/`.
It is deterministic: the same input gives the same bytes. It asks the id registry (`tools/ingest/lib/registry.ts`)
for ids, so a re-run never changes an existing slug, and an entity that islam.museum already owns (matched by
Wikidata id) is never minted twice. An id that the run before gave and that no record carries now becomes an
`alias` of the record that took its place (section 5a).

| Order | Tool | Input | Output |
|---|---|---|---|
| 1 | `base` | `schema/periods.json`, `reaches.json`, `sources.json`, `holders.json`, `book-records.json` | the thirty chapters, the eleven reaches, the sources and the holders; the few records whose source is a book (D169) |
| 2 | `places` | administrative divisions, district polygons, the gazetteer, the place entities of Wikidata, Pleiades | every record of the class `place`: governorates, districts, cities, towns, villages, ancient places, natural features |
| 3 | `islam-museum` | `$EGYPT_WORK/im/records.jsonl`, exported by `im_export.py` from islam.museum's `origin/main`; `$EGYPT_WORK/wd/compact.jsonl` for the statements of rule | read-only records with `own: "im"` and a link back, and the sources they cite |
| 4 | `wikidata` | `$EGYPT_WORK/wd/compact.jsonl`, made by `wikidata-compact.ts` from the 135,818 harvested entities and the entities of `wikidata-more.ts` (the English name is the label "en", else the label "mul", one spelling for many languages), and `wd/measures.json`, made by `wikidata-measures.ts` | people, monuments, events, works, states, deities, groups, topics, holders, objects |
| 5 | `objects-*` | the Met, Cleveland, the Walters, AIC, the Smithsonian, Wellcome, Penn, the Fitzwilliam | objects and their media records |
| 6 | `commons` | the Commons sets | plates, photographs and media, linked to monuments and events through Commons categories |
| 7 | `signs` | Unikemet; the names of the groups from the names list of Unicode | hieroglyphic signs |
| 8 | `library` | the book index and the harvest lists | source records; "In the library" matches |

**The order matters once, at the first run.** The id registry is rebuilt from `data/`, and each tool leaves out its
own shards when it loads the registry. So the tool that runs first gets the plain slug. Places run before
islam.museum so that Cairo is this museum's own place and islam.museum's records point to it. islam.museum runs
before Wikidata so that its records keep islam.museum's ids, and the Wikidata tool leaves out any entity that
islam.museum already keeps (the same Wikidata id, or the same name and year of death). After the first run a re-run
in any order gives the same ids.

**Statements of rule.** `schema/rulers.json` lists the offices of rule over Egypt with their Wikidata ids. The
Wikidata tool makes a record of each office (class `topic`, kind `office`) with the id that the file gives,
whatever the type of the entity, and from the harvest of labels where the entity is not in the stored file. A
statement "position held" or "noble title" of such an office becomes a relation `held_office` with the years of
the statement, never sharper than the source, and "replaces" and "replaced by" on it become `successor_of`
(`tools/ingest/lib/rule.ts`; `14-calendar.md`, section 3; decisions D151 to D157). For this the
compact step keeps the qualifiers P1001 and P1480 and writes `compact.meta.json`; a tool that reads statements of
rule stops when the compact file was made without them. A statement of any other office whose target is not a
record is still a fact with the label of the harvest, or nothing where the harvest has no label: 25,118
statements of all properties are lost in this way (measured on 24 December 2026), and that is not repaired.

**A wrong id on a record of another source.** Where another source keeps a person under a Wikidata id and the
years of life of that record and of the entity contradict, the tool writes no relation to that record through
that id and prints the case. Three records of islam.museum are such (D152).

**The Wikidata tool and the tool of the objects read each other's records**, so after a change of a rule both run
twice: `objects/run.ts`, `wikidata.ts`, `objects/run.ts`, `wikidata.ts`. The second round must change no byte. A
change of the places or of `wikidata-compact.ts` needs the same two rounds, because a findspot becomes a link only
when a record of the place exists.

**What the Wikidata tool leaves out, and why** (the counts are printed at every run): an entity with no English
label; a type that `schema/wikidata-types.json` does not map or lists under `skip`; very common kinds with nothing
but a name and a point (decision D4); a person with no article in the English or Arabic Wikipedia and no office; an
entity that the hard block matches or that is linked to a listed organisation; a person or event whose short
description matches the museum's own caution patterns (`schema/caution.json`, decision D36); and an event, a person, a
topic, a group or a work that nothing ties to Egypt (section 5b).

The places tool has its own document, `08-places.md`.

### 5a. How the facts of an object are read

`tools/ingest/objects/` has one file for each museum and one common part (`lib.ts`). The museum's file turns a row
into one shape; the common part makes the record. The rules:

- **The findspot** (`tools/ingest/lib/resolve.ts`). The statements of the source are read from the widest to the
  closest, each in the light of those above it: "Middle Egypt, Hermopolis" is not the Hermopolis of the Delta, and
  "Sudan, Nuri" is no hamlet of the Delta. No link is made when the source names two places and does not say which,
  when it names a country other than Egypt and Sudan, when two known sites have the name and nothing tells them
  apart, or when only a hamlet of today's map answers and nothing confirms where it lies. The words of the source
  stay as the fact "place" in every case. Each tool writes the statements that gave no link to its statistics file
  in `$EGYPT_WORK/objects/`, by reason.
- **A doubt of the source stays** (`cert` on the link): "possibly", "probably", "said to be", "near", "uncertain". A parent can have "by adoption", or the word of doubt of the source: "disputed", "possibly", "presumably", "probably", "allegedly" (D355).
  "Ballas (uncertain), Naqada (uncertain)" gives two links, each with the doubt. The page of the object and the page
  of the place both show it beside the connection ("in the source: said to be"). A word that doubts something closer
  than the linked place ("near the Tomb of Dagi") is no doubt of the site and gives no `cert`.
- **The dates** (`object-date.ts`). The words of the source come before its numbers. A date whose end is before its
  start, a year after the present, and an end in the common era for an object whose every period ended before it
  are not believed: the record gets no such year, its label does not repeat it, the words stay as the fact "date",
  and the run counts it (`order`, `future`, `endAgainstPeriod`). A year that the source gives as a bound keeps its
  word ("after", "or later", "before", "or earlier") in the record and on the page.
- **The chapter** comes from the period and the dynasty that the source names (`chronology.ts`), and from the years
  only when the source names none that is known.
- **The kind** (`object-kind.ts`) comes from the words of the object's name, then of its title, then of its class.
  The word nearest to the start decides, and a compound is read as a whole: a "bell krater" is a vessel, and no bell.
- **The number.** "accession number" and "inventory number" name one object. The Smithsonian gives some objects the
  number of the lot they came in; that is the fact "accession lot", and the number of the object is "USNM number" or
  "ID number".
- **The objects of later Egypt** (`met-later.ts`, `cleveland-later.ts`; decisions D250 to D256, `13-media.md` section 15). Their dates have
  a reader of their own (`later-date.ts`), and a mapper hands the common part the years that it read (`span`). "Attributed to
  Egypt, Akhmim" is read as a place of making, and the words of the source stay. A ruler comes from a table with the years of
  the rule (`later-rulers.ts`), and the monument on a photograph from its title (`photograph-places.ts`).
- **The importance.** 1 for a highlight of the museum, 2 for a picture with a findspot, 3 for the rest and for fragments.
  `schema/object-importance.json` names the objects whose importance was chosen by hand, with the reason; it wins.
- **Twins.** An object that Wikidata describes too is one record: the one made from the museum's own data. They are
  joined by the Wikidata id that the museum gives, or by the same holder and the same inventory number. The id of
  the other record becomes an alias, and its names stay with Wikidata as their source. A monument that a museum
  keeps (the Temple of Dendur) stays a monument, and the record of the museum points to it with `same_as`.

**What the Wikidata tool takes from a statement.** A height, a length and an area have the unit that the statement
has; without a unit, or with a unit that cannot be one of the thing measured, the size is left out and counted. The
keeper of an object is the entity of "collection" or, without one, of "location", when its name or its type says that
it is a museum, a library, an archive or a collection; a person or a diocese is not made a holder. A newspaper or a
magazine has no keeper: the source names every library that has copies (43 for *Al-Hilal*), and the tool leaves them out.

Rules that every tool keeps: only records with an English name get a page; a place with only an Arabic name gets an
English name romanised from the spellings that GeoNames uses for the same Arabic words elsewhere, and is flagged as
romanised by the museum; a record needs at least one source; the manifest `license` strings are normalised through
`schema/licences.json`, and anything that does not map to an allowed licence is not copied.

### 5b. What ties a record to Egypt

`tools/ingest/lib/belong.ts` gives each entity of the classes event, person, topic, group and work the reason why it is in
the museum, or none; one with none gets no record (D167). A row of `out` in `schema/belong.json` leaves it out against the rule. Then the reasons, in
the order in which the tool looks:

1. A word of `words` in the name, another name or the description: "Egyptian", "Cairo", "Mamluk". A word of `names`
   is also a name of people, so it does not count in the name of a person.
2. A statement of a listed property whose value is of Egypt: the country itself, a place or a monument that has a
   record, an office of rule, or a value whose own label or description has such a word. Labels of `wide` (the
   Mediterranean Sea, North Africa) say nothing. A country counts only in a list of five or fewer. A citizenship of the
   United Arab Republic says nothing about a Syrian, and one of the Kingdom or the Republic of Egypt nothing about a person of the
   Sudan: the source calls the people of Omdurman before 1956 citizens of Egypt.
3. For a person: an office whose holders were sovereigns of Egypt in some years (the Abbasid caliphs), held in those years.
4. A close relative (parent, child, sibling, husband or wife, teacher; the whole of a part) with a reason of its own. This
   goes one step and no further. A person gives the reason on only when one of the statements of `root` (birth, death, home,
   state, office) or a word is of Egypt: a Syrian who studied in Cairo does not bring in his own pupils.
5. For an event: three people with a reason of their own who took part.
6. A row of `keep`, with the evidence. A row whose entity has a reason by the rule stops the run, so that the list stays short.

The label in each row is compared with the stored file, and a row that finds nothing stops the run. Records of objects do not
pass this rule.

A record of islam.museum has a rule of its own (`tools/ingest/lib/names-egypt.ts`). It stays when its text or a relation names
Egypt as a word that stands alone, when `schema/im-more.json` or `schema/ties.json` names it, or when it is one close step from
a record that names Egypt. `out_im` in `schema/belong.json` leaves out what the word finds by chance.

`schema/ties.json` gives a person one line, printed as "In Egypt", that says what the person has to do with Egypt: a row for
each person, and a row for each office of a foreign sovereign with the years in which its holders ruled Egypt.

A state has a record only when `schema/states.json` names it (D168). `schema/belong.json` also decides who may have
importance 1 (`central`, `lower`, `first`).

### 5c. The list of the gaps

`schema/gaps.json` holds the well-known subjects of Egypt. Each is a record of the museum (`subjects`) or has a written reason
(`left`). Two things read it:

- **The ingest** (`tools/ingest/lib/gaps.ts`) stops when the stored copy of Wikidata holds a subject of Egypt with articles in
  20 languages or more that has no class, no record and no reason. Give it a row of `named` in `schema/wikidata-types.json`, or
  a reason in `left`.
- **The check `gaps`** fails when a subject of the list has lost its record, when the record is that of another subject, or when
  a subject that is left out has a record after all.

A subject that must go moves from `subjects` to `left`, with the reason. A row of `named` also gives the kind of a place, and it
wins over the kinds of the types.

## 6. The generator

`site/build.ts` runs in stages, each timed in the build report:

1. **Load** every shard line by line into typed arrays and maps: by id, by class, by predicate, by reach, by
   period, by external id. Inverse edges are computed here once.
2. **Derive**: river order, time neighbours, crossings (reach × period), counts per index page, the four directions
   of every record.
3. **Render** each page family with a template function and write it at once. Pages go to
   `dist/<class>/<slug>/index.html`.
4. **Emit data**: the names index for search, the atlas point files, the redirect table, sitemaps, `robots.txt`,
   `llms.txt`, bulk downloads of the records, and `dist/_meta/build.json` (counts and timings).
5. **Index the texts**: each template hands in the prose of its page; the index is written at the end (`11-search.md`, 7).
6. **Manifest**: `dist/_meta/manifest.json`, the SHA-256 and size of every file, written by
   `tools/deploy/manifest.mjs` after the generator ends (D43).

A build is a function of the commit: no clock, no random numbers, sorted output. Target time: under 10 minutes on a
GitHub runner for the whole museum.

## 7. Hosting

### 7a. Layout in the bucket

The bucket is islam.museum's (`islam-museum-search` in production, `islam-museum-uat` in UAT). This museum reads and
writes only under `egypt/`.

```
egypt/site/…                    the built pages, styles, scripts, fonts and data (keys mirror dist/)
egypt/media/…                   image derivatives, sound and 3D models (immutable names)
egypt/tiles/…                   map tile archives (PMTiles)
egypt/_meta/manifest.json       what is live: key → SHA-256 (written last in a deploy)
egypt/_meta/media-manifest.json the same for media
egypt/_meta/deploys/<id>.json   the record of each deploy
```

### 7b. The site Worker (`workers/site/`)

One Worker, a Custom Domain (`egypt.islam.museum`; UAT `uat-egypt.islam.museum`), no assets, no logs, no cookies.
A request path becomes one R2 key by pure functions: `/x/y/` → `egypt/site/x/y/index.html`; a path with no dot and
no final slash is redirected to the slash form if that page exists; a former id is redirected by the redirect
table; `/media/…` and `/tiles/…` map to their folders and support range requests; `/api/graph/…` is passed to the
graph Worker through a service binding. Anything else is the 404 page with status 404.

Headers: pages `no-cache` with an ETag, and a five-minute edge cache; media, tiles and fonts immutable for a year;
`X-Robots-Tag: all` in production and `noindex` in UAT; a strict Content-Security-Policy with no inline script;
`/robots.txt`, the sitemaps and `/llms.txt` come from the build; the IndexNow key file is answered from a variable.

### 7c. Why keys are updated in place

islam.museum's subdomains write every release to a new folder and move a pointer. At about 150,000 pages that would
cost about 150,000 Class A operations per release. This museum writes only the files whose hash changed (`01`, A7
and A15). The publisher (`tools/deploy/publish.mjs`):

1. reads `egypt/_meta/manifest.json` (one read);
2. compares it with `dist/_meta/manifest.json`;
3. prints the plan: files to write, bytes, files to delete, and the number of Class A operations;
4. stops if the plan breaks a guard (`max_writes`, `min_pages`, the 2% delete limit) or if `plan_only` is set;
5. uploads in the order assets → data → pages, in a pool with time limits and retries, saving a progress manifest
   every 10,000 writes so a failed run resumes;
6. deletes removed keys, then writes the manifest and the deploy record.

Rollback is a deploy of an earlier commit.

### 7d. Media

Derivatives are made on the Mac from the harvested originals by `tools/media/derive.ts` (AVIF at widths 400, 960 and
1920, never enlarged, metadata stripped, colour profile converted to sRGB). Each derivative's name carries the
source and the source's own id, for example `/media/met/546454-960.avif`, and never changes.

Originals never enter git, and this Mac holds no R2 credentials. So derivatives travel as **packs**: tar files of at
most 1.9 GB attached to a GitHub release of this repository (`media-packs`), with an index in git
(`derived/media/packs.json` and `derived/media/files-<nn>.jsonl`: file → pack, SHA-256, bytes). The deploy workflow downloads only the packs that hold files
missing from `egypt/_meta/media-manifest.json`, one pack at a time, and uploads them. Every file in a pack carries an
open licence recorded in its media record, so the release is lawful to publish. Option set aside: asking the founder
for R2 keys on the Mac; it would put a production secret on a development machine.

### 7e. The graph service (`workers/graph/`, `tools/graph/`)

- `tools/graph/sync.ts` reads `data/` and writes nodes and relationships to the AuraDB instance
  `egypt-islam-museum` through the HTTP Query API, in batches, writing only differences, with a 2% delete guard and
  an environment stamp. It runs in the `neo4j-sync` workflow, by hand and every Monday.
- **Free-tier plan.** The limits are 200,000 nodes and 400,000 relationships. Nodes are loaded in this order until
  180,000: importance 1 and 2; then people, monuments, states, events, works, topics, deities; then objects that
  have a findspot or a named owner; then cities and districts; then the remaining objects; then villages. Signs and
  sources are not loaded. Relationships are loaded for loaded nodes only, in the order: rule and succession, family,
  found at and held by, built and commissioned, located in. The sync prints what it left out.
- The Worker answers fixed questions only: `health`, `search`, `neighbours`, `path` (how two records are
  connected), `lineage` (succession chains), `provenance` (from findspot to holder). Statement texts are constants;
  visitor input is passed as parameters after validation. Answers are cached with the synced revision in the key. A
  daily cron trigger writes a heartbeat so the instance stays active. A daily workflow writes the same one, for the
  time when no Worker is deployed.
- Every page is complete without the service. Only the "Connections" explorer calls it.
- [09-graph-service.md](09-graph-service.md) has the details as built: the properties of a node, the exact order of
  the cut, the guards of the sync, each endpoint with an example, the deploy steps, and what to do when the
  instance was paused or deleted.

### 7f. Sharing the graph with islam.museum

Records that islam.museum owns are copied by `tools/ingest/islam-museum.ts` from its repository at a recorded
commit. They keep islam.museum's id, carry `own: "im"`, link back with `same_as`, and show a "Kept by islam.museum"
notice. They are regenerated, never edited. Where both museums could describe the same entity, the Wikidata id
decides: islam.museum's record wins and this museum adds only its own edges (for example an object found at that
place). One kind of edge is added by the islam.museum tool itself: the statements of rule of the stored Wikidata
for a person that islam.museum keeps, as `held_office` and `successor_of` with Wikidata as their own source. The
tool joins by the Wikidata id on islam.museum's record and changes nothing else of the record (D152). The option of building both sites from one repository was set aside: it would add this museum's records to
a build that is already heavy.

## 8. Search

1. **Names index** (every record). The build writes small JSON shards keyed by the first two letters of each
   normalised name, in English and in Arabic (Arabic is normalised: no diacritics, unified alef, ya and ta marbuta).
   The search script loads only the shards for what the visitor typed and ranks by match quality, then importance.
   Total size grows with the museum; each request stays small.
2. **Texts** (pages with prose): an index of our own, one entry for each passage under a heading, shown below the names
   (decision D176; `11-search.md`, section 7).
3. **Without JavaScript**: A–Z indexes for every class and for the places of every governorate, and the sitemaps.

## 9. Maps

- **Locator** on every record with coordinates: an inline SVG of Egypt (outline, the Nile, the reach) with one
  point. No script and no network request beyond one shared outline file.
- **The atlas**: Leaflet with a raster basemap drawn for this museum in both themes and stored as PMTiles: hill
  shading from the Copernicus 30 m elevation model, the cultivated land and the lakes from ESA WorldCover (the
  Black Land against the Red Land), rivers, canals and the border from OpenStreetMap. Zoom levels 4 to 10
  everywhere, and 11 and 12 where the land is cultivated or built. Points are drawn from per-reach files so a
  phone never loads all 20,000 places at once. Street-level detail is a link to OpenStreetMap. How the basemap
  is made, its measured size and how to show it: `07-maps.md`.
- Options set aside: MapLibre with vector tiles (heavier script, needs WebGL, and islam.museum planned it and did
  not ship it); third-party tile servers (a runtime dependency and a privacy leak).
- Without JavaScript the atlas page is a list of reaches and governorates with their static maps.

## 10. Checks

All run by `npm run check` and in CI. None is ever weakened to pass.

| Check | Asserts |
|---|---|
| `check:encoding` | UTF-8, NFC, no U+FFFD, no control characters, balanced bidirectional controls |
| `check:schema` | every record matches the schema; kinds, predicates and licences come from the lists |
| `check:ids` | slugs legal on every file system, unique without regard to case; an alias is no living id and has one record. |
| `check:addresses` | every id and former id of the published version (`origin/main`) is a record, a former id of one, or stands in `schema/former.json`; after a merge that drops records, `node tools/ingest/former.ts` finds the heirs by their numbers in other lists |
| `check:sources` | every record has a source; every fact points to one; every `{cite}` is verified |
| `check:values` | every occupation, office and title of a person is one that a reader has read (`schema/values.json`), and an office that is a link leads to an office |
| `check:rawtext` | no mark of a wiki, no word that a program writes for "nothing" and no "BC" in a label, a description or a fact |
| `check:lives` | people who are tied to each other, or to an event, lived at one time |
| `check:licences` | every media record has an allowed licence, a credit and a source address; no `link-only` media |
| `check:safety` | the content-safety patterns find nothing in records, prose or built pages |
| `check:honorifics` | no typed honorific in a record or a prose file; the builder adds them on the page |
| `check:quran` | no Qur'anic text in this museum's own records and prose: Arabic words in a row that stand so in the Qur'an, seven English words in a row of the frozen translation, the signs that frame a verse |
| `check:images` | on the built pages: no media flagged as a prophet depiction is shown in any form; human remains stand inside their notice, and outside it only as the blurred preview |
| `check:html` | one `h1`, heading order, `lang` on every foreign string, alt text on every image, labelled controls |
| `check:accounts` | every account `content/en/<class>/<slug>.md` has its record; a former id says which record has it now |
| `check:links` | every internal link resolves to a built page or an alias |
| `check:weight` | HTML ≤ 200 KB per page; first-load script ≤ 35 KB; stylesheet ≤ 60 KB; list pages ≤ 100 rows |
| `check:shell` | nothing volatile in the shared parts of a page |
| `check:deterministic` | two builds of one commit are byte-identical |
| `check:contrast` | every colour pair in the tokens meets WCAG 2.2 AA in both themes |
| `check:hiero` | every hieroglyphic string parses, every sign has a glyph, every group lays out |
| `check:a11y` | axe finds nothing on one page per template, in both themes |
| `check:screens` | no horizontal overflow and no clipped control at 13 viewport sizes, phone to 4K |
| `check:sitemaps` | every indexable page is in exactly one sitemap; no file above 45,000 addresses |
| `npm test` | unit tests of the Workers, the publisher, the date and name code, the layout engine |

**State on 24 December 2026.** `npm run check` runs 31 checks: `hygiene`, `encoding`, `safety`, `honorifics`, `quran`, `ids`,
`addresses`, `gaps`, `schema`, `sources`, `closed`, `values`, `rawtext`, `lives`, `licences`, `reviewed`, `cites`, `accounts`, `textlinks`, `hiero`, `doclinks` and
`contrast` on the repository (`npm run check:data`), then `html`, `links`, `images`, `weight`, `shell`, `sitemaps`, `manifest`, `search` and `texts` on the built
site (`npm run check:built`; one scan of `dist/` feeds the first six).
`check:a11y` and `check:screens` are one tool, `npm run check:browser` (`tools/check/browser.ts`): Playwright and
axe on one page of every family, 13 sizes from 320×568 to 3840×2160, both themes, Room mode, with and without
JavaScript. `check:deterministic` is a step of the validate workflow: it builds a sample twice and compares the
two folders. `images` arrives with the set that brings the pictures of objects.

The generator has four flags for work on this Mac: `--out <folder>`, `--only <class,…>`, `--sample <n>` (every page
family with the n most important records of each class) and `--assets` (only styles, scripts and static files, on
top of the last build). `npm run build` is the generator followed by `tools/deploy/manifest.mjs`.

## 11. Workflows

| Workflow | Starts | Does |
|---|---|---|
| `validate.yml` | every pull request and push to main | type check, checks of the records, tests, the full build, checks of the built site, two builds compared; a second job runs the browser check |
| `deploy.yml` | by hand, owner or admin only, from main | build, publish the difference to R2, deploy the Workers, smoke test, deploy record, IndexNow |
| `deploy-uat.yml` | by hand, owner or admin only | the same against the UAT bucket and host, never indexed, never announced |
| `media.yml` | by hand, owner or admin only | upload missing media packs and the tile archives of the atlas to R2 |
| `neo4j-sync.yml` | by hand (owner or admin only) and every Monday | load the graph from git into AuraDB |
| `neo4j-awake.yml` | by hand (owner or admin only) | write the heartbeat, so the Free instance does not pause |
| `neo4j-check.yml`, `cloudflare-check.yml` | by hand, owner or admin only | the two read-only checks of the secrets |

**Planned and not built:** `links.yml`, a check of the outbound links every Sunday that opens an issue with what broke.

Actions are pinned to full commit hashes, each workflow asks only for the permissions it uses, and no step prints a
secret.
