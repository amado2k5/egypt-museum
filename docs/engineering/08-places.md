# 08 · Places

This document describes how the museum makes its place records: every governorate, district, city, town, village
and quarter of Egypt, and the ancient places, with names in English and in Arabic. The tool is
`tools/ingest/places.ts`. The name rules are in `tools/ingest/lib/placenames.ts`, and their tests are in
`tests/placenames.test.ts`. The numbers in this document were read from the tool's run of 24 December 2026,
after the changes that an independent review of the first version asked for (section 11).

## 1. The promise and the limit

The founder's brief: a visitor from any village in Egypt finds it, with its name in English and in Arabic, where it
is, and what belongs to it.

What the museum has on 24 December 2026: 17,015 place records of its own. Of these, 14,121 have a name in Arabic
and 16,838 have a point. The backbone is the administrative list (27 governorates, 365 districts, 5,715 units).
The other records come from Wikidata, GeoNames, Pleiades and OpenStreetMap.

The limit: the administrative list names villages and quarters, not every hamlet. Hamlets (`ʿizba`, `nagʿ`) come
from Wikidata and GeoNames, which do not have all of them. A village that no source of the museum names is not in
the museum. The census gazetteers (1882 to 1907) and Ramzi's dictionary of Egyptian places are the next sources to
add; see section 9.

## 2. Sources

| Source | What it gives | Licence | File on the drive |
|---|---|---|---|
| Open Admin Data: Egypt (its own source: OCHA COD-AB, CC BY-IGO) | The list of governorates, districts and units, with a name in Arabic and in English and a point for each | CC BY 4.0 | `index/gazetteer/egypt-divisions.json` |
| Wikidata | Settlements and other places: names, kinds, parents, points, population, links to Wikipedia | CC0 | `wikidata/queries/egypt-settlements.json`; the compact entities |
| GeoNames | Populated places and administrative rows: names, points, feature codes | CC BY 4.0 | `places/geonames/EG.zip` |
| Pleiades | Ancient places: names in their languages, kinds, periods, points | CC BY 3.0 | `places/pleiades/` |
| OpenStreetMap | Settlements that no other source has | ODbL 1.0 | `index/gazetteer/egypt-places.jsonl` (rows with an `osm:` id only) |
| geoBoundaries (gbOpen, EGY, ADM2) | The district polygons: the museum finds the district of a point with them, and the record names this source for that relation | CC BY 3.0 IGO | `schema/geo/districts.json` |
| islam.museum | The link to its page of the same place | (a link only) | `$EGYPT_WORK/im/records.jsonl` |

`tools/ingest/places_export.py` reads the GeoNames and Pleiades files and writes two small JSON Lines files for the
tool. Run it with `python3 -I`.

GeoNames has a second file with a language for each name (`alternatenames/EG.zip`). The museum did not take it: the
`robots.txt` of `download.geonames.org` disallows every robot, and the brief says to respect `robots.txt`. So a
GeoNames spelling has no language here (see 5c). The founder can download the file by hand; the tool can then tag
each spelling.

## 3. What the tool does, in order

1. **Entries.** One entry for each row of the joined gazetteer and for each Wikidata place that the gazetteer does
   not have (28,595 entries). A Wikidata entity takes the GeoNames row that Wikidata itself names. A Wikidata
   entity and a GeoNames row that differ only in spelling ("Ezbet El Qunn", "‘Izbat al Qinn") are one entry when
   they lie within 1 km of each other (100 pairs). A city does not take the row of its district, and a district
   does not take the row of a quarter.
2. **Which entity is a district.** An entity is a district when its own label, the title of its article, or its
   type says so ("مركز سوهاج", "Sohag District (markaz)"). An alias does not count: the city of Sohag has the alias
   "مركز سوهاج", and it is the city. Only a district entity joins a district of the list.
3. **Units.** A village, city or quarter matches a unit of the list in the same district by one of these, in
   order: the same Arabic name; the same Arabic name but for the article ("كفر الغرين", "كفر غرين"); the first of
   two joined names ("X and its dependencies"); the same consonants in the Latin spelling ("Bilmisht",
   "Bel-Masht"), within 3 km when the entry has no Arabic name and within 1 km when it has one. A city or a town
   does not join a unit whose name says `markaz` or `qism`. 4,659 units have an entry of another source.
4. **Far entries.** An entry whose point is far from the point of its unit is another place with the same name. It
   becomes a place of its own (40 entries). "Far" is 5 km in the valley. In a district of the desert, where one
   unit covers a wide land, it is a quarter of the diagonal of the district, at most 150 km. A city or town with
   the name of the unit, in the district of the unit, always is the unit.
5. **Neighbours.** The entries that are left are compared with their neighbours: an entry within 1 km of an entry
   of a unit, with a like name, joins that unit (20); two entries within 500 m of each other with a like name are
   one place (15). GeoNames has some places in two rows; the second row is not used (12). Two entities of Wikidata
   always stay two records.
6. **Records of units.** One record for each governorate, unit and district. A district gets its label from its
   city: "Markaz Zagazig", "Qism Zagazig 1".
7. **Other places.** Settlements that the list does not name, natural features and old cities, with the rules of
   sections 4, 6 and 8.
8. **One owner for each identifier.** When two entries name the same Pleiades or GeoNames identifier, the first
   keeps it.
9. **Pleiades.** A Pleiades place joins a record by the identifier that Wikidata records, or by the same name
   within 2 km, or by the same consonants within 1 km. Else it becomes a record of its own (505 places, 251
   monuments), with the fact `attested`, and a relation `near` to the nearest settled place within 10 km.
10. **OpenStreetMap last.** A place of OpenStreetMap is used only when no other source has it: an OpenStreetMap
   place with the name of another record within 2 km (10 km for a city or a town) is not used (92).
11. **islam.museum.** A place that islam.museum also has gets `ext.im` (100 places): by identifier, or by name within
   5 km. The link goes to a city or a village, never to the district or the governorate of the same name.
12. **Ids, relations, river position.** Section 7.

## 4. Kinds

| Where the kind comes from | Rule |
|---|---|
| Wikidata | The type of the entity, through `schema/wikidata-types.json` |
| The administrative list | A unit is a `city` when its Arabic name starts with "مدينة", a `village` in a markaz, a `quarter` in a qism or a new city. In a qism of the desert (a district more than 30 km across: Siwa, Saint Catherine) a unit is a `settlement`, not a quarter. A unit whose name starts with "بحيرة" is a `lake`; "خارج الزمام" is a `region` |
| GeoNames | The feature code (`P.PPL` is a `settlement`, `P.PPLX` a `quarter`, and so on) |
| OpenStreetMap | The `place` tag (`village`, `hamlet`, `suburb`). A place that OpenStreetMap alone calls a city or a town, with a name that says ezba or nag, is a `hamlet` |
| Pleiades | The feature type; the most exact one wins (`river` before `ancient-place`) |

An item of the Wikidata settlement list with a type that the map does not have is a `settlement`, or a `hamlet` when
its Arabic name starts with "عزبة" or "نجع".

**Old places.** An entity that Wikidata types both as an ancient city or an archaeological site and as a city or a
village is the old place when it has no population figure and no populated place of GeoNames, or when its own
description starts with "ancient" or "archaeological". A unit of the list that is joined to such an entity keeps
the name of the list as its label ("Kafr al-Meqdam"), and the ancient name ("Leontopolis") is one of its names.

**Wide lands.** A nome, a river, a region or a desert is not placed in the district of its point: the record names
the governorate of the point, no more. A nome with no point stays a record.

## 5. Names

### 5a. Labels

- The label of a unit is the name of the unit of today. It is the title of the English Wikipedia article when
  that title is a spelling of the name of the list ("Sohag" for "Suhag"), or when the place is well known in
  English under another name (at least 15 Wikimedia site links: "Rosetta" for "Rashid") and is not an old place.
  Else it is the English name of the administrative list, after `tidyOad` removes three kinds of slip (a word
  written twice, a capital letter inside a word, "MIt"). An ancient name never replaces the name of a living town:
  Armant is "Armant", with "Hermonthis" among its names (57 units keep the name of the list for this reason).
- The label of another place is the title of its English article without the words that tell two articles apart
  ("Armant, Egypt", "Abu Simbel (village)"), else the label of Wikidata, else the main spelling of GeoNames. A
  label loses a mark of doubt ("*", "?") and gets a capital first letter.
- Not a name: a text with a bracket, a question mark or an asterisk; a subject ("آثار الأقصر", the antiquities
  of Luxor); a name with a number at both ends. A name in Greek letters has the tag `grc`, whatever its source
  says.
- A place with only an Arabic name gets an English spelling from the **romaniser**. The romaniser never spells a
  word by rule. It uses the spelling that GeoNames gives the same Arabic word in other place names, and only when
  the word was seen at least twice. The record carries the flag `romanised` and the page says so (206 records). A
  name with a word that GeoNames does not spell is left out (385 entries): the museum does not guess vowels.
- The label of a district is the museum's: "Markaz" or "Qism", then the label of its city, then the number.

### 5b. Arabic names without spaces

The administrative list writes many Arabic names without spaces ("كفرأبوسعد" for "كفر أبو سعد").

- When another source has the same name with its spaces, that spelling is the name, and the list's spelling is not
  repeated (4,423 units). This holds for the district records too: the names of the other sources are read first.
- Else the **spacer** puts the spaces back, when the result is certain (420 units). It learns the words of names
  that have their spaces (GeoNames, Wikidata). It changes a name only when: the name has as many words as the
  English name of the same list; each word begins as the English word at the same place begins; the words are
  words of other place names (one word may be new, with four letters or more); and there is one way only to cut
  the name. It never changes a letter. The record carries the flag `ar-spaced` and keeps the list's own spelling in
  `x.arList`; the page shows both.
- Else the name stays as the list writes it. Search must find a name with or without its spaces.

A sample of 70 changed names was read on 24 December 2026. Two were doubtful; both came from a name that the list
itself writes wrongly. A rule for words of two letters was added after that. This is why the page shows the
spelling of the list beside the museum's.

### 5c. Languages of names

- A name from Wikidata has the language of its label or alias (`en`, `ar`).
- A spelling in Latin letters from GeoNames has the tag `und-Latn`: the language is not known. It can be a
  transliteration of the Arabic name, or the name in any language. A place with more than twelve such spellings has
  names in many languages; only the main spelling is kept then.
- An Arabic-script name from GeoNames is kept only when it is a spelling of a name that another source has, because
  GeoNames also holds Persian and Urdu names in the same script.
- A transliterated name from Pleiades has the tag of its language with `-Latn` (`grc-Latn`, `egy-Latn`, `cop-Latn`,
  `ar-Latn`, `akk-Latn`). A name with no language in Pleiades is tagged by its letters: Greek letters are `grc`,
  the signs of Egyptology are `egy-Latn`, and any other spelling is `und-Latn` unless Pleiades says English.
- The Arabic name of a unit comes first on its record: a name of another source that is not a spelling of it goes
  after it (300 units).
- Limits: ten English names, six spellings in each other language, eight names of each other type.

## 6. What is left out, and why

The tool prints the count for each reason at every run. `node tools/ingest/places.ts --dry --why` prints twelve
examples for each reason.

| Reason | Entries |
|---|---|
| A natural feature or an old place with a name and a point only (decision D4) | 8,625 |
| An OpenStreetMap node that is not a settlement (a `locality`: a beach, a reef, a square) | 951 |
| No point and no unit that the administrative list has | 602 |
| An Arabic name only, with a word that GeoNames does not spell | 385 |
| No name | 385 |
| An OpenStreetMap entry that is an administrative unit (nothing of OpenStreetMap goes into a unit record) | 180 |
| An administrative entry that the official list does not have (old districts of GeoNames) | 114 |
| An OpenStreetMap place that another source has | 92 |
| Outside Egypt, and no entity of another class names it as its place; or outside Egypt with no article | 14 |
| A hand-written rule (`schema/place-notes.json`, section 8) | 3 |
| The content-safety rule | 1 |
| Pleiades: outside Egypt | 510 |
| Pleiades: a label, a road, a people, a province, or no type; no name | 177 |

**Outside Egypt.** A place beyond a land border is never moved into a district. The polygons end at latitude 22
north, at longitude 25 east, and at the line from Rafah to Taba; a point outside every polygon and beyond one of
these lines is abroad, also when it is within the 5 km in which a point on the coast is moved to the nearest
district (`beyondLandBorder` in `tools/ingest/lib/geo.ts`, with a test). A place that Wikidata puts in Sudan is
abroad, also when its point is north of latitude 22. A place abroad is a record only when an entity of another
class names it as the place where it is, was born, died, was buried or was found, or when it is well known and
lies inside the frame of the museum's map (14 records).

## 7. Ids, relations and the River

- **Ids.** A governorate is `<name>-governorate`. A district is the slug of its label. Another place takes the plain
  slug when it is well known (importance 1 or 2) or when its label is unique; else `<name>-<district>`, then
  `<name>-<governorate>`. The id of a record never changes after the first commit: the tool reads the ids of its own
  records before it writes. `--fresh` forgets them; it is for the time before the first commit only.
- **Relations.** `located_in` the district (or the governorate, for a city that gives its name to the governorate or
  to a qism: the qism is a part of the city); `part_of` the city, for a qism named after a city; `on_reach`; `near`.
- **The source of a relation and of a point.** Where the museum found the district from the point, `located_in`
  names the source geoBoundaries and carries `by: "position"` (10,630 place records). Where the point of a unit comes
  from Wikidata or GeoNames, not from the list, `x.gs` is the index of that source, and the page puts the note of
  that source beside the position (3,280 records).
- **The point and the statement.** Where the point of a Wikidata entity falls in one governorate and its statement
  "located in" names another, the statement stands when a district of the stated governorate is within 10 km of
  the point (23 places: the point is rough, or the polygon is). Else the point stands and the record carries the
  flag `rough-position` (36 places): the point or the statement is wrong, and the museum cannot tell which.
- **Reach.** The reach of the governorate, with two exceptions in `schema/reaches.json`: the districts of Bahariya
  (Giza) and Siwa (Matrouh) belong to the reach of the oases.
- **River position.** A place within 80 km of the channel, in a reach of the River, carries `x.km` (kilometres along
  the Nile from the southern border at 22° N), `x.off` (kilometres from the channel) and `x.branch` in the Delta.
  The generator gives a place or a monument within 15 km of the channel its neighbours upstream and downstream: the
  next better-known place on the same branch.
- **Importance.** 1: a governorate, or a place with an article in the English Wikipedia and at least 15 Wikimedia site
  links. 2: a district, or a place with an article in the English or the Arabic Wikipedia. 3: the others.

## 8. Hand-written rules, and places where the museum gives no verdict

`schema/place-notes.json` holds the rules that no general rule can give. Each identifier in the file was read from
the source with a tool. A note of this file is shown on the page with its source.

| Rule | What it does |
|---|---|
| Tiran and Sanafir | The administrative list names each island as a unit of Sharm El Sheikh. Wikidata names two countries for Tiran and records it as a disputed territory until 24 June 2017; it describes Sanafir as an island in Saudi Arabia. The page says what each source says and gives no verdict (decision D53) |
| Halayeb | The list names it as a city of the Red Sea Governorate. Wikidata names Egypt as its country and records that Sudan claims the territory (read live on 24 December 2026). The page says both and gives no verdict. Wikidata has no such statement for Shalateen, so that page has no note |
| Markaz Armant and Markaz Esna | The list is older than the Luxor Governorate and has both under Qena. Wikidata has both in the Luxor Governorate, which it dates from 2009. The museum follows the newer record, and the page of each district says so (decision D66) |
| Abu Simbel | The unit of the list is the town at the temples. The point of the list is about 150 km away; the point of Wikidata is used |
| The Nile | No point: the first point of Wikidata is at Khartoum. The record has no district |
| Six entities of Wikidata | A wrong label, a wrong description or a wrong point of one entity: the names or the description are not used ("Continent (qena)" for Al Qarah; "Alexandria" for the quarter of Wardeyan; an observatory's description on the district of Helwan), or the entity is left out (Zoan, with a point in Brazil; the city has its own record, Tanis) |

Three general rules treat matters that the museum must tell neutrally (decision D65):

- **Former Israeli settlements in Sinai.** An entity in North or South Sinai that Wikidata records as an Israeli
  settlement (the types "Israeli settlement" or "Nahal settlement", the region Hevel Yamit, the country Israel or
  the occupied territories, or a description that says so) is a `former-settlement` with the description "Former
  Israeli settlement in Sinai." (11 records). Two settlements that Wikidata records only as settlements of Egypt
  founded in 1969 and 1971 (Ofira, Sadot) are left out by a hand rule: no source record of the museum says that
  they are no more, and the museum does not show them as settlements of today.
- **Places named in scripture.** An entity with the type "biblical place", or a settlement that Wikidata describes
  only from the Bible, is a `scripture-place` (2 records: Elim, Hazeroth). The page says "A place named in the
  Bible. The point is the position that Wikidata gives for it.", and the position carries the mark of a rough
  position. The museum states no identification as a fact.
- **Doubt in Pleiades.** A name that Pleiades writes with a question mark is shown without the mark, with a note
  that the identification is not certain.

Other matters of this kind are open for the founder: the basemap and the administrative list both put the Halayeb
triangle inside Egypt (`07-maps.md`).

## 9. What comes next

- The names index for search: Arabic names with and without spaces, and every spelling in Latin letters.
- The census gazetteers (1882, 1897, 1907) and Ramzi's *al-Qamus al-jughrafi*, for hamlets, old names and the
  history of each village's district. They need OCR first (`10-library-and-citations.md`).
- "What it belonged to in each period": the nomes, the Roman and Byzantine provinces, the kuras and the Ottoman
  wilayas, as relations with dates. The 35 nome records and the Pleiades periods are the start.
- Al-Thurayya and the AWMC layers for the early Islamic and the classical geography.
- The 602 entries with no point: a point from the unit that a later source gives.

## 10. How to run

```
python3 -I tools/ingest/places_export.py /Volumes/LaCie/egypt-museum-raw /Volumes/egypt-build/out/places
node tools/ingest/places.ts --dry          # counts only, nothing written
node tools/ingest/places.ts --dry --why    # with examples of what is left out
node tools/ingest/places.ts                # writes data/place/ and data/monument/pleiades-*
node tools/ingest/islam-museum.ts          # then the tools that point to places
node tools/ingest/wikidata.ts
```

`--trace <text>` prints what the tool decides for each entry whose key, identifier or name has the text
(`--trace Q388108`, `--trace 358825`). The run takes about 7 seconds. Read a sample of the records after each change of a rule: the rules of this tool were
all found that way (lesson `read-samples-of-ingest-output.md`).

## 11. The review of the first version, and what is still not right

A fresh agent with no part in the work reviewed the first version against the founder's brief on 24 December 2026
and said that it must not go live as it was. Each of its findings was checked against the data before it was
fixed. The main ones:

| Finding | Cause | Fix |
|---|---|---|
| Cities had no page of their own: Sohag and about 20 others were inside the record of their district | Any Arabic alias with "مركز" or "قسم" joined an entity to a district | Section 3, step 2 |
| About 675 pairs of pages for one village | The list and the other sources spell a name in different ways; the point of the list can be kilometres off | Section 3, steps 1, 3, 5, 9 and 10 |
| Halayeb with no note; former Israeli settlements shown as settlements of today; sites in Israel and Sudan inside Egyptian districts; places of the Bible stated as fact | No rule | Section 6 (outside Egypt) and section 8 |
| "Attested 2600000 BCE to 2100" | The bounds of Pleiades' periods were printed as dates | "from prehistoric times", "to modern times" |
| Living towns under ancient names (Armant as "Hermonthis"); "Continent (qena)" | The label of Wikidata was used as it is | Section 5a |
| Esna and Armant under Qena; the Luxor Governorate named "the city of Luxor" | The list is older than the governorate | Section 8 |
| 11,666 relations cited the wrong source for a district that the museum computed; about 2,800 points cited the list for a point of Wikidata or GeoNames | One source index for all | Section 7 |
| A description of Pleiades under the site's own text licence; no credit line on OpenStreetMap pages | No rule | The page names the source and its licence under the description (`x.ds`), and prints the OpenStreetMap credit |
| 231 units of the desert called "quarter"; Lake Nasser a "village" | The kind came from the type of the district only | Section 4 |

What a measure of the result shows (the script counts two records of one district within 3 km of each other with
the same first Arabic name or the same consonants in the label): 135 pairs, 60 of them within 1.5 km and 6 within
500 m. The 6 are an ancient site beside the town of today (Bolbitine and Rosetta, Coptos and Qift) or a park beside
the quarter that bears its name. The other pairs are hamlets with a common name ("Izbat al-Islah") that GeoNames
has twice, 500 m to 3 km apart. The museum cannot tell from its sources whether they are one hamlet or two, and
keeps both.

Still not right, and known:

- 2,894 place records have no name in Arabic, and 177 have no point.
- 202 points are shared by two or more records: GeoNames gives several hamlets the same rounded point.
- The polygon of a district can be wrong at its edge: the points of Matariya and Ain Shams in Cairo fall in a
  polygon of Qalyubia. A Wikidata entity with a statement is put right (section 7); a GeoNames row is not.
- The Valley of the Kings lies in the polygon "Qena desert" of the old list. Its record follows the statement of
  Wikidata and names Markaz Luxor (section 7). A place there with no such statement would name the Qena desert.
- Two entities of Wikidata for one quarter (El Zawya El Hamra) stay two records.
- The label of a Wikidata entity with no English article can be poor ("Brnes" for Barnis).
