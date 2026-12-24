# 08 · Places

This document describes how the museum makes its place records: every governorate, district, city, town, village
and quarter of Egypt, and the ancient places, with names in English and in Arabic. The tool is
`tools/ingest/places.ts`. The name rules are in `tools/ingest/lib/placenames.ts`, and their tests are in
`tests/placenames.test.ts`. The numbers in this document were read from the tool's run of 24 December 2026, after
the changes that a second independent review asked for (section 11).

## 1. The promise and the limit

The founder's brief: a visitor from any village in Egypt finds it, with its name in English and in Arabic, where it
is, and what belongs to it.

What the museum has on 24 December 2026: 16,942 place records of its own. Of these, 14,206 have a name in Arabic
and 16,767 have a point. The backbone is the administrative list (27 governorates, 365 districts, 5,716 units).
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
| OpenStreetMap | Settlements that no other source has (446 records), and the Arabic name of 43 records of other sources that had none | ODbL 1.0 | `index/gazetteer/egypt-places.jsonl` (rows with an `osm:` id only) |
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
   not have (28,618 entries). A Wikidata entity takes the GeoNames row that Wikidata itself names, when the two
   fit: they lie within 10 km of each other, or the entity has no point and the names are alike (155 rows joined by
   this tool; 25 stated identifiers are not used). A Wikidata entity and a GeoNames row are also one entry when
   they have the same name and lie within 3 km (33), or when their names are alike and they lie within 1 km (94). A
   city does not take the row of its district, and a district does not take the row of a quarter.
2. **What "alike" means.** When both entries have an Arabic name, the Arabic names decide, and nothing else does:
   "Izbat Umar" (عزبة عمر) is not "Izbat Amr" (عزبة عمرو). A number is a part of a name: "Abis 3" is not "Abis 4".
   Only when one of the two has no Arabic name, the consonants of the Latin spelling decide ("Bilmisht",
   "Bel-Masht"). One exception: an entry and a unit of one district within 1 km, with the same Latin spelling
   letter for letter, vowels too, are one place ("San Stefano"; 11). An Arabic name of GeoNames that does not spell
   the Latin name of its own row is a slip of the keyboard and does not count ("طفر دنوهيا" for Kafr Dunūhyā).
3. **Which entity is a district.** An entity is a district when its own label, the title of its article, or its
   type says so ("مركز سوهاج", "Sohag District (markaz)"). An alias does not count: the city of Sohag has the alias
   "مركز سوهاج", and it is the city. An entity that only its type calls a district, beside one that its name calls
   a district, is the town. Only a district entity joins a district of the list.
4. **Units.** A village, city or quarter matches a unit of the list in the same district by one of these, in order:
   the same Arabic name; the same Arabic name but for the article ("كفر الغرين", "كفر غرين"); the first of two
   joined names ("X and its dependencies"); and, only for an entry with no Arabic name, the same consonants in the
   Latin spelling within 3 km (613). Another name of a Wikidata entity (an alias) names a unit only within 2 km of
   it. A city or a town does not join a unit whose name says `markaz` or `qism`. 4,740 administrative units have an
   entry of another source.
5. **The city of the list.** The list names the city of a district "مدينة …" and can give it the middle of a wide
   district as its point: Dahab is 27 km off, Baris 168 km. The city or town of Wikidata with that name is that
   city when Wikidata states its district, or when the two points are within 50 km in one governorate. The record
   shows the point of Wikidata.
6. **Far entries.** An entry whose point is far from the point of its unit is another place with the same name. It
   becomes a place of its own (37 entries). "Far" is a quarter of the diagonal of the district of the unit, but at
   least 5 km and at most 150 km. So it is 5 km in a small district of the valley, and more in a wide one: the
   greatest distance between a unit and an entry that it has is 182 km (a city of the list, step 5).
7. **One entity of Wikidata for each record.** Two entities are two subjects. The second one becomes a record of
   its own (15), or is not used when it has no point (9). One case is an exception: Wikidata has the same village
   twice, and neither the names, nor the articles, nor the points (2 km) say otherwise. 18 unit records hold two
   entities for this reason.
8. **Neighbours.** Two entries with a like name within 300 m are one place, also across the border of a district,
   and two consonants are enough at that distance ("Abij", "Abbīj"). An entry within 1 km of an entry of a unit
   joins that unit, and two entries within 500 m of each other are one place, when their names are alike (21 joins
   in all). GeoNames has some places in two rows; the second row is not used (12). An ancient site stays apart from
   the town beside it.
9. **Records of units.** One record for each governorate, unit and district. A district gets its label from its
   city: "Markaz Zagazig", "Qism Zagazig 1".
10. **Other places.** Settlements that the list does not name, natural features and old cities, with the rules of
    sections 4, 6 and 8.
11. **Pleiades.** A Pleiades place joins a record by the identifier that Wikidata records, when the points are
    within 10 km; or by the same name within 2 km, or by the same consonants within 1 km. Else it becomes a record
    of its own (509 places, 251 monuments), with the fact `attested`, and a relation `near` to the nearest settled
    place within 10 km.
12. **OpenStreetMap last.** A place of OpenStreetMap is used only when no other source has it. A node with the name
    of another record within 2 km is not used, or within 10 km when the node is tagged as a city or a town (119). A
    node with the whole name of an oasis within 30 km is the oasis (2). A node whose name is a number, a code or
    "Unknown" is not used (49): it is a mark on a map of plots.
13. **One owner for each identifier.** When two entries name the same Pleiades or GeoNames identifier, the first
    keeps it, and the other record does not cite it.
14. **islam.museum.** A place that islam.museum also has gets `ext.im` (99 places): by identifier, or by name within
    5 km. The link goes to a city or a village, never to the district or the governorate of the same name.
15. **Ids and former ids, relations, the links between like names, river position.** Section 7.

## 4. Kinds

| Where the kind comes from | Rule |
|---|---|
| Wikidata | The type of the entity, through `schema/wikidata-types.json` |
| The administrative list | A unit is a `city` when its Arabic name starts with "مدينة", a `village` in a markaz, a `quarter` in a qism or a new city. In a qism of the desert (a district more than 30 km across: Siwa, Saint Catherine) a unit is a `settlement`, not a quarter. A unit "city of …" among the quarters of a great city is a `quarter` (4: "مدينة العمال", the Workers' City). A unit whose name starts with "بحيرة" is a `lake`, also when the list writes the name without a space ("بحيرةناصر", Lake Nasser); "خارج الزمام" is a `region` |
| GeoNames | The feature code (`P.PPL` is a `settlement`, `P.PPLX` a `quarter`, and so on) |
| OpenStreetMap | The `place` tag (`village`, `hamlet`, `suburb`). A place that OpenStreetMap alone calls a city or a town is a `settlement` (26), or a `hamlet` when its name says ezba or nag |
| Pleiades | The feature type; the most exact one wins (`river` before `ancient-place`) |

An item of the Wikidata settlement list with a type that the map does not have is a `settlement`, or a `hamlet` when
its Arabic name starts with "عزبة" or "نجع".

**Old places.** An entity that Wikidata types both as an ancient city or an archaeological site and as a city or a
village is the old place when it has no population figure and no populated place of GeoNames, or when its own
description starts with "ancient" or "archaeological". A unit of the list that is joined to such an entity keeps
the name of the list as its label ("Kafr al-Meqdam"), and the ancient name ("Leontopolis") is one of its names.

An ancient site is never a `city` or a `town` of today, and a settlement that Wikidata describes as medieval or
abandoned is a `former-settlement` (Aydhab).

**Wide lands.** A desert, a region, a river or a canal lies in no one unit; nor does a lake, a depression, a plain
or a peninsula of 100 km² or more. The museum computes no unit for them (52 records) and names only the units that
the source names (21 records). A nome with no point stays a record.

## 5. Names

### 5a. Labels

- The label of a unit is the name of the unit of today. It is the title of the English Wikipedia article when
  that title is a spelling of the name of the list ("Sohag" for "Suhag"), or when the place is well known in
  English under another name (at least 15 Wikimedia site links: "Rosetta" for "Rashid") and is not an old place.
  Else it is the English name of the administrative list, after `tidyOad` removes three kinds of slip (a word
  written twice, a capital letter inside a word, "MIt"). An ancient name never replaces the name of a living town:
  Armant is "Armant", with "Hermonthis" among its names (33 units keep the name of the list though their entity has
  an English article with another title).
- The word for the unit ("Madinet", "Qism", "Hayy") is not in the label where a name is left (58 units). It stays
  where it is a part of the name or tells a section from its city ("Qism El-Mansoura").
- A new city has its English name when a source gives it: "New Aswan" is the title of the article for "Aswan El
  Gedida" (13 units).
- The list writes notes into some names: "X, it includes Y", "X, formerly Y", "X and its suburbs", or "_" between
  two names. The label and the name are the name without the note; the record keeps the words of the list in
  `x.arList`, and the page shows them (36 units, `listName` in `placenames.ts`).
- The label of another place is the title of its English article without the words that tell two articles apart
  ("Armant, Egypt", "Abu Simbel (village)"), else the label of Wikidata, else the main spelling of GeoNames. A
  label loses a mark of doubt ("*", "?") and gets a capital first letter.
- A title of Pleiades is made readable by rule (`pleiadesText`). Letters in brackets inside a word are an optional
  reading; the longer form, which Pleiades lists among the names, is the label ("Ch(e)imo" is "Cheimo"). An
  abbreviation of the Barrington Atlas is written out only where the type of the place in Pleiades says the same
  ("Syna M.", a mountain, is "Syna Mons"; "Zephyrion Pr.", a cape, is "Zephyrion Promontorium").
- A name that calls the place a markaz, a qism or a governorate does not stay on the record of a village, a city
  or a quarter ("مركز بيلا" on Abshan): it is the name of the unit (57 names). The list's own name for its own unit
  stays ("قسم أول العريش").
- Not a name: a text with a bracket, a question mark or an asterisk; a subject ("آثار الأقصر", the antiquities
  of Luxor); a name with a number at both ends. A name in Greek letters has the tag `grc`, whatever its source
  says.
- A place with only an Arabic name gets an English spelling from the **romaniser**. The romaniser never spells a
  word by rule. It uses the spelling that GeoNames gives the same Arabic word in other place names, and only when
  the word was seen at least twice. The record carries the flag `romanised` and the page says so (208 records). A
  name with a word that GeoNames does not spell is left out (402 entries): the museum does not guess vowels.
- The label of a district is the museum's: "Markaz" or "Qism", then the label of its city, then the number.

### 5b. Arabic names without spaces

The administrative list writes many Arabic names without spaces ("كفرأبوسعد" for "كفر أبو سعد").

- When another source has the same name with its spaces, that spelling is the name, and the list's spelling is not
  repeated (4,485 units). This holds for the district records too: the names of the other sources are read first.
- Else the **spacer** puts the spaces back, when the result is certain (408 units). It learns the words of names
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
- A name in Arabic letters from Pleiades is the name of the place in the Arabic of today ("رشيد" at Bolbitine). It
  does not have the type "ancient".
- A transliterated name from Pleiades has the tag of its language with `-Latn` (`grc-Latn`, `egy-Latn`, `cop-Latn`,
  `ar-Latn`, `akk-Latn`). A name with no language in Pleiades is tagged by its letters: Greek letters are `grc`,
  the signs of Egyptology are `egy-Latn`, and any other spelling is `und-Latn` unless Pleiades says English.
- The Arabic name of a unit comes first on its record: a name of another source that is not a spelling of it goes
  after it (280 units).
- Limits: ten English names, six spellings in each other language, eight names of each other type.

## 6. What is left out, and why

The tool prints the count for each reason at every run. `node tools/ingest/places.ts --dry --why` prints twelve
examples for each reason.

| Reason | Entries |
|---|---|
| A natural feature or an old place with a name and a point only (decision D4) | 8,630 |
| An OpenStreetMap node that is not a settlement (a `locality`: a beach, a reef, a square) | 952 |
| No point and no unit that the administrative list has | 501 |
| An Arabic name only, with a word that GeoNames does not spell | 402 |
| No name | 385 |
| An OpenStreetMap entry that is an administrative unit (nothing of OpenStreetMap goes into a unit record) | 158 |
| An OpenStreetMap place that another source has | 121 |
| An administrative entry that the official list does not have (old districts of GeoNames) | 106 |
| An OpenStreetMap node named with a number, a code or "Unknown" | 49 |
| Outside Egypt, and no entity of another class names it as its place (13); or outside Egypt with no article (4) | 17 |
| Another tool keeps the Wikidata entity | 12 |
| A hand-written rule (`schema/place-notes.json`, section 8) | 10 |
| A second entity of Wikidata with the name of a unit, and no point of its own | 9 |
| The content-safety rule | 0 |
| Pleiades: outside Egypt | 510 |
| Pleiades: a label, a road, a people, a province, or no type; no name | 177 |

**The content-safety rule** (`tools/safety/blocked.ts`) reads every name and description. In the first version it
removed one village of the list without a word in this document: unit EG260720 in Sohag, a real village, because
the Latin spelling of the list meets the rule. The rule is right and is not changed. The village now has its record
under the spelling of another source, GeoNames row 445220 ("Al Hīmāş", `place/al-himas`), by a hand rule, and the
spelling of the list is not shown. So all 5,716 units of the list have a record.

**Outside Egypt.** A place beyond a land border is never moved into a district. The polygons end at latitude 22
north, at longitude 25 east, and at the line from Rafah to Taba; a point outside every polygon and beyond one of
these lines is abroad, also when it is within the 5 km in which a point on the coast is moved to the nearest
district (`beyondLandBorder` in `tools/ingest/lib/geo.ts`, with a test). A place that Wikidata puts in Sudan is
abroad, also when its point is north of latitude 22. For a point beyond the border the museum computes no
governorate, no district and no reach: only a unit that a statement of the source names places it (decision D119). A
place abroad is a record only when an entity of another class names it as the place where it is, was born, died,
was buried or was found, or when it is well known and lies inside the frame of the museum's map (16 records). It
carries no picture.

## 7. Ids, relations and the River

- **Ids.** A governorate is `<name>-governorate`. A district is the slug of its label. Another place takes the plain
  slug when it is well known (importance 1 or 2) or when its label is unique; else `<name>-<district>`, then
  `<name>-<governorate>`. The id of a record never changes after the first commit: the tool reads the ids of its own
  records before it writes. `--fresh` forgets them; it is for the time before the first commit only.
- **Former ids.** When two records turn out to be one place, or when an entry is left out, its id becomes an alias
  of another record, and the old address leads there (`_meta/redirects.json`). The record of the same place takes it;
  for an entry that is left out for good, the unit that it lay in takes it. 169 ids of the first published version
  are aliases now, on 114 records: 114 lead to the record of the same place, and 55 to the unit. The tool stops
  when an id would be lost (`tools/ingest/lib/formerids.ts`, with tests; decision D130).
- **Relations.** `located_in` the district (or the governorate, for a city that gives its name to the governorate or
  to a qism: the qism is a part of the city); `part_of` the city, for a qism named after a city, and the town that a
  statement of Wikidata names; `on_reach`; `near`; `namesake_near`.
- **A place with a like name near here.** Some pairs stay two records though their names are alike. The museum does
  not know that they are one place, and it does not know that they are two. Each page leads to the other
  (`namesake_near`, 251 pairs): two places within 1.5 km, or within 3 km in one district, or two cities of one
  governorate within 10 km. The relation names the source of both points and carries the distance.
- **The source of a relation and of a point.** Where the museum found the district from the point, `located_in`
  names the source geoBoundaries and carries `by: "position"` (10,468 place records). Where the governorate comes
  through the town or the district that Wikidata states, the relation names that entity and carries
  `by: "parent"` (39). Where the point of a unit comes from Wikidata or GeoNames, not from the list, `x.gs` is the
  index of that source, and the page puts the note of that source beside the position (3,360 records).
- **Which point.** Wikidata can give a river its source, its mouth and a point of the whole. The point of the whole
  comes first (`pointOf`; Wadi Watir).
- **The point and the statement.** Where the point of a Wikidata entity falls in one governorate and its statement
  "located in" names another, the statement stands when a district of the stated governorate is within 50 km of the
  point (53 places). Farther than that, the point is not used (203 entries). An entity that has a page of its own
  still shows the point, with the flag `doubtful-position` and a sentence on the page. Where the two name two
  districts of one governorate, the statement stands within 10 km (13), and beyond that the record names the
  governorate only and carries the same flag (12). 26 records have the flag (decision D123).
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
| Labels and names (13 entities of Wikidata) | A wrong or poor name, description or point of one entity: "Barnīs" for "Brnes", "Al Haram" for "Al Ahram", "Hermopolis Parva" without the Arabic name of the other Hermopolis, "Suez (quarter)" for the quarter that bears the name of its city, "Wadi al Jirafi" for "Nahal Paran", "Continent (qena)" not used for Al Qarah |
| Entries left out (11) | Two settlements of Sinai (below); a camp, two company names and a tribe, which are not places of the museum; Zoan, with a point in Brazil (the city is on the record of the village San el-Hagar el-Qebliya, which bears the name Tanis); a second entry for a place that has a record already (Heliopolis, Smouha, Soma Bay, Ibsheway) |
| Al Hīmāş | The spelling of another source for a village whose spelling in the list meets the content-safety rule (section 6) |

Four general rules treat matters that the museum must tell neutrally (decisions D65 and D119):

- **Former Israeli settlements in Sinai.** An entity in North or South Sinai that Wikidata records as an Israeli
  settlement (the types "Israeli settlement" or "Nahal settlement", the region Hevel Yamit, the country Israel or
  the occupied territories, or a description that says so) is a `former-settlement` with the description "Former
  Israeli settlement in Sinai." (13 records, two of them by a hand rule: Netiv HaAsara and Talmei Yosef). Two
  settlements that Wikidata records only as settlements of Egypt founded in 1969 and 1971 (Ofira, Sadot) are left
  out by a hand rule: no source record of the museum says that they are no more, and the museum does not show them
  as settlements of today.
- **Places named in scripture.** An entity with the type "biblical place", or a settlement that Wikidata describes
  only from the Bible, is a `scripture-place` (2 records: Elim, Hazeroth). The page says "A place named in the
  Bible. The point is the position that Wikidata gives for it.", and the position carries the mark of a rough
  position. The museum states no identification as a fact.
- **Two countries.** Where Wikidata names two or more countries of today for an entity, Egypt among them, a note on
  the page names them as Wikidata does, and a description that names one country only is not used (16 records).
- **Doubt in Pleiades.** A name that Pleiades writes with a question mark is shown without the mark, with a note
  that the identification is not certain.

Other matters of this kind are open for the founder: the basemap and the administrative list both put the Halayeb
triangle inside Egypt (`07-maps.md`).

## 9. What comes next

- The census gazetteers (1882, 1897, 1907), for hamlets and the number of inhabitants.
- "What it belonged to in each period" from Ibn Mammati (572 AH) on is done for the villages that Ramzi's dictionary
  tells of (section 15). Still open: the nomes, the Roman and Byzantine provinces and the kuras. The 36 nome records
  and the Pleiades periods are the start.
- Al-Thurayya and the AWMC layers for the early Islamic and the classical geography.
- The 501 entries with no point and no unit: a point from the unit that a later source gives.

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
(`--trace Q388108`, `--trace 358825`). `EGYPT_JOINS=<file>` writes every join that a name decides, one a line. The
run takes about 12 seconds on a loaded machine. Read a sample of the records after each change of a rule: the rules
of this tool were all found that way (lesson `read-samples-of-ingest-output.md`).

## 11. The two reviews, and what is still not right

Two fresh agents with no part in the work reviewed the place records on 24 December 2026, one after the other. Each
finding was checked against the data before it was fixed.

**The first review** said that the first version must not go live as it was: cities inside the record of their
district, pairs of pages for one village, no neutral rule for the borders and for scripture, "2600000 BCE to 2100",
ancient names on living towns, wrong sources for computed facts. The fixes are the rules of sections 3 to 8.

**The second review** found that some of those fixes were not complete, that some had made new errors, and that this
document said things that the data contradicted.

| Finding | Cause | Fix |
|---|---|---|
| Points beyond the land borders inside Egyptian units | The nearest district was computed for every point | Decision D119, section 6 |
| A village of the list had no record, and nobody said so | The content-safety rule met the list's spelling | Section 6 |
| False joins: "Izbat Umar" in "Izbat Amr", the hamlet number 3 in the hamlet number 4 | Latin consonants decided although the Arabic names differed; Arabic digits were not compared | Decision D120: section 3, step 2 |
| Records with the identifier of a place far away | An identifier of Wikidata joined at any distance | Decision D121 |
| 40 unit records with two entities of Wikidata; two GeoNames rows in two records each | No limit | Decision D122: 18 remain, each a village that Wikidata has twice; no row is in two records |
| Places in a governorate that their source does not name; deserts and rivers in one district | The point always won | Decisions D123 and D124 |
| Lake Nasser a village; ancient sites as cities | A name without a space; the first type won | Section 4 |
| Five more cities doubled or inside a district; one village on two pages | The list's point of a city can be the middle of a desert; a join stopped at a district border | Decisions D125 and D126 |
| Names: "73", "Ch(e)imo", "X wa Tashmal Y", "مركز …" on villages, "Isna Site 13" | No rule | Decisions D128 and D129, section 5 |
| Relations that cited a source which does not say so | One source index for a chain of two | Section 7 |

While these were fixed, one more defect came to light, which no review had named: 169 ids of the published version
had no record any more, and their old addresses would have led nowhere. They are aliases now (section 7).

**A measure of double pages.** The script of the second reviewer counts two records of one district within 3 km of
each other with the same first Arabic name or the same consonants in the label. It found 256 pairs before the fixes
(143 within 1.5 km, 32 within 500 m). The first edition of this section said 135, 60 and 6; that was wrong. It
finds 244 pairs now (142 within 1.5 km, 43 within 500 m). The number within 500 m went up, because false joins were
taken apart. Of the 43, ten are an ancient site beside the town of today, one is a park and its quarter, and about
four are places with different names. **The other 28 or so are, by a reading of their names, most likely one
village on two pages** ("Nashil" and "Nīshil", "Balqina" and "Bulqaynah"): their Arabic names differ by a letter in
the two sources, and rule D120 keeps them apart. The museum chose this side of the error: a double page with a link
is a smaller harm than a village that is deleted. A person who knows the places can settle them with one line each
in `schema/place-notes.json`.

Still not right, and known:

- 2,736 place records have no name in Arabic, and 175 have no point.
- 191 points are shared by two or more records (441 records): GeoNames gives several hamlets the same rounded point.
- The polygon of a district can be wrong at its edge: a part of Matariya and Ain Shams in Cairo falls in a polygon of
  Qalyubia, and the town of Baris in the wrong district. A Wikidata entity with a statement is put right (section 7);
  a GeoNames row is not.
- 26 records have a point that does not agree with the statement of their source (`doubtful-position`). The museum
  does not know which is wrong. For Tell el-Balamun it is the statement.
- Two entities of Wikidata for one quarter (El Zawya El Hamra) stay two records, with a link.
- 36 units keep a word such as "Madinet" or "Qism" in the label, because it is the name that the list gives them
  ("Qism Awwal"). Labels such as "… - Tahjir" (resettled villages) and "Qura El-Ganoub - Juz'" are the list's own.
- The label of a Wikidata entity with no English article can be poor. Four were put right by hand; nobody has read
  all of them.
- Some "villages" of OpenStreetMap are resorts or housing compounds. There is no rule for them.
- Two villages near a larger one have no page of their own. The hamlet Naj' al-Sarawira is inside the record of Beit
  Khallaf: the GeoNames row that Wikidata names for Beit Khallaf bears the name of the hamlet and lists both names.
  Abu Qirqas al-Balad (Q12178275) has a name in Arabic only, with a word that the romaniser does not know.
- "Entercoil" is left out because the second reviewer read it as the name of a company. No source says so.
- The rule that spells a Hebrew name of a wadi of two countries from its Arabic name acts on no record today: the
  romaniser does not know the words. One wadi has a hand rule.
- The check `ids` finds an alias that two records hold or that is a living id. It does not compare the records with
  the published version; only the places tool does that, for its own records. Another tool can still lose an id.

## 12. What the page of a village adds: nearby, and the mosques

Most villages have a name, a point and a district, and no more. Two sections give a visitor somewhere to go from there.

**Nearby** (`site/lib/nearby.ts`). The build measures the distance from the point of a place to the points of the others: up
to eight monuments and ancient places within 15 km, and up to eight towns and villages within 8 km, the nearest first, each with
its distance and one of eight directions. The page of a monument has the section too. A record that is connected to the
page already is not named a second time. Airports, ports, stadiums, mines, wells, streets, squares and parks are left out. A record
with a doubtful position takes no part. The distance is a straight line, and the page says so.

**Mosques** (`tools/ingest/mosques.ts`, decision D178). Wikidata has 65,694 mosques of Egypt, nearly all of them from one bulk
import: a name, a point, and nothing else. The tool puts each one under the nearest village, hamlet, town or quarter of its own
district, up to 3 km away, and writes `derived/local/mosques-00.jsonl`. Run of 24 December 2026:

| | Mosques |
|---|---|
| under 10,252 places | 48,196 |
| no Arabic name that says "mosque" (streets, cemeteries, families; names in Latin letters only) | 15,702 |
| more than 3 km from every place of the district | 1,519 |
| a record of the museum already | 174 |
| no point, entered twice, or in no district | 103 |

- The import gave a number to every repeated name ("مسجد الرحمة 604"). The number is no part of the name, so the tool takes it off.
- Names in Latin letters only are left out: they are machine translations ("Hubert Grand Mosque").
- Half of the mosques are less than about 450 metres from the point of their place. The section still says that one of them can belong to
  the next village, that a machine made the list, and that nobody checked it.
- Wikidata has no such list of the churches of Egypt: 79 in the harvest. A church, a monastery or a synagogue that the museum knows
  is a record of its own, and stands in "Nearby".
- The mosques are not on the atlas. Its map ends at a scale where a village is one point.

## 13. What to see, and where to start

**The to-see lists** (`site/templates/visit.ts`) hold what a visitor can go to: monuments, museums, and the ancient places
of importance 1 and 2. `isSight` decides by the kind of the record, and `governorateOf` by the country.

- Left out by kind: airports, ports, stadiums, railway stations, streets, squares, mines, wells and lost buildings.
- The kind `building` holds both a Fatimid gate and an office tower. A building is left out if it was begun in 1950 or
  later, or if its record calls it a hotel, a shopping centre, a bank, a ministry and so on.
- Left out because they are gone: a record that says "demolished", "destroyed", "now submerged" and the like, and a bridge or a
  museum with an end date. The end date of a temple or of a town is the end of its use, so it does not count.
- Left out because they stand abroad: a point outside the borders, or a holder in another country. The Dome of the Rock, the
  Luxor Obelisk in Paris and the temple of Dendur in New York have pages and are in no list.
- A monument that names no district is placed by its point. This put 374 monuments on the lists.
- **"Where to begin"** at the top of each list is made by hand (`schema/to-see.json`, D279): 2 to 16 sights in the order in
  which a guide would name them. A valley, an island or a national park can stand there. The build stops on a record that is
  not in the museum or that lies in another governorate. The same file names the well-known sights that nobody can see
  (`gone`): Faras and Aniba lie under Lake Nasser, and the tomb of Alexander was never found.

On 24 December 2026 the lists hold 2,015 sights in 27 governorates: Luxor 560, Cairo 340, Giza 186, Qena 130, and 4 in Monufia.

The lists have three doors: a link under the first lines of `/places/`, the first card of "More ways through the land", and
the cards of the governorates on the page of each reach.

**Monuments and sites to start with** (`site/templates/start.ts`) shows six sights for each of five ages: pharaonic, Greek and
Roman, Coptic, Islamic, modern. There is no list by hand.

- The age comes from the chapter of the record. A church or a monastery from before the modern age stands with the Coptic
  sights. An undated record gets an age only from a stated style or culture, or from a kind that belongs to one age (a
  mosque, a pyramid). The museum does not guess the age of a temple.
- The order: importance, then the number of records that point to it and of pages about it, then the name.
- "Also well known" holds sights of importance 1 that have no one age, such as Abydos.
- Two records with one kind, where all words of the shorter name are in the longer one, are taken for one building here.
  The mosque of Muhammad Ali in Cairo has two records (`monument/mosque-of-muhammad-ali-cairo` and
  `monument/muhammad-ali-mosque`), and so has the mosque of al-Hakim. The repair belongs in the data: one record and an alias.

## 14. The list by Arabic name

`/places/arabic/` holds the 14,221 places that have a name in Arabic (`site/templates/arabic.ts`). It works without a script.

- Order: the Arabic alphabet of 28 letters. The article "ال" does not count, all forms of alif are one letter, and Arabic and
  Latin digits are the same numbers.
- **Common first words.** 4,941 names begin with "عزبة" (hamlet). Under the letter ع they hid the other 468 names. A word of
  the list `FIRST_WORDS` gets a list of its own if more than 100 names begin with it (one page). Today these are 11 words:
  "عزبة", "كفر", "نجع", "منشأة", "قرية", "جبل", "قسم", "مركز", "ميت", "نزلة", "جزيرة".
- Such a list is in the order of the next word. If it has more than 300 names, it is cut by the letter of that word.
- The page of a letter leads to the common words that begin with it, and to the names with a common word whose **next** word
  begins with it. A reader who looks for "عزبة البحر" finds it under ع and under ب.
- "أبو", "بني" and "كوم" are not in the list of words. The first two belong to the name of a person or of a tribe, and "كوم أمبو"
  is the name of a town.
- No name is lost and none is there twice: a test counts them (`tests/arabic.test.ts`).

| Address | Holds |
|---|---|
| `/places/arabic/18/` | the letter ع (1 to 28) |
| `/places/arabic/izba/` | the word "عزبة" |
| `/places/arabic/izba/2/` | "عزبة" and then a word with ب |
| `/places/arabic/izba/other/` | "عزبة" and then a number, or nothing |

## 15. The history of the villages

A visitor from any village should find its older names and what it belonged to in each period. The source is the
geographical dictionary of Egypt of Muhammad Ramzi (died 1945), which states for each village of 1945 what the older
books and registers call it and in which province they put it. Its record is
`source/muhammad-ramzi-d-1945-al-qamus-al-jughrafi-li-l-bilad-al-misriyya-5`. The five volumes are scans: the text
comes from a machine reading, so the rules below are strict and prefer a gap to a wrong fact.

### 15a. What a record holds

| Field | Meaning |
|---|---|
| `names[]` with `type: "old"` | An older name. `w`: the ids of the witnesses, the books and registers that have the name, as Ramzi cites them. `inf: true`: Ramzi found that the name belongs to this village; the page says "(according to Ramzi)". |
| `x.event[]` | The event behind the name or the village: `t`, one sentence or two of the museum on what Ramzi says (15k). |
| `x.units[]` | What it belonged to. With `w`: `u`, a province of an older book. Without `w`: `m`, a district (markaz), with its province `u`, and one of `y` (the state of that year), `from`, `until`. |
| `x.origin` | How it became a village of its own: `of`, the name of the village it was separated from, `id`, its record when the museum has it, and one date: `ah`, `ce` or `era`. `by: "administration"` when the book speaks of the administration only. |
| `x.land[]` | The land in the register of 883 AH: `w`, the register; `feddan`, the area; `dinar`, the tax value (ʿibra) in dinars of the army; `was`, the value before it was changed; `t`, the entry as the register writes it, where it joins the place with other land (15h). |
| `x.pop[]` | The inhabitants in a census: `y`, the year, `n`, all, `m`, men, `f`, women; `t`, the words of the line, where it counts more or other land than the place of today (15i). |
| `x.told[]` | The entry on the place in Ali Mubarak's al-Khitat al-Tawfiqiyya: `part`, the part of the book, and what the entry names: `u`, the province, `m`, the district (15j). |
| `x.gone[]` | A place of the older books that is no village any more and lay on this land: `t`, its name; `units`, the provinces with their books; `w`, books that name it without a province; `now`, what stood there in Ramzi's time (15l). |

Each of them has `s`, the index of the source with the page: "v.2 p.100" is page 100 of the PDF of part 2. The
provinces and the districts are in `schema/units.json`, the witnesses with their dates in `schema/witnesses.json`,
each with the page of the book that the table rests on. `villageProblems` (`tools/ingest/lib/villages.ts`) is part of
the check `schema`.

### 15b. From the scan to the fact

| Step | Tool | What it does |
|---|---|---|
| Read | `tools/library/ocr-vision.py --boxes` | Two readings of each page: at the resolution of the scan and at 400 dpi. Each line keeps its place on the page. |
| Cut | `tools/library/ramzi.py` | Lines from the boxes; the names from the list of contents of each part; the heading of each entry, found in order. |
| Understand | `tools/library/ramzi_text.py` | The fixed words of the book: "it came in ... by the name ... of the province ...", "its original name", "it was of ..., then separated in ...". |
| Match | `tools/library/ramzi_match.py` | Entry to place, by name and district (15c). |
| Decide | `tools/library/ramzi_facts.py` | What both readings say, and what a second sign confirms (15d). Writes `derived/gazetteer/ramzi.jsonl`. |
| Record | `tools/ingest/lib/villages.ts` | Called at the end of `places.ts`: adds the facts to the records. It changes no id. |

The readings are in the work folder and not in the repository; `derived/gazetteer/ramzi.jsonl` is, so `places.ts`
needs neither the scans nor Python.

### 15c. The match

An entry goes to a place when the name (as a comparison key, `arKey`) is the same, the place lies in a district of
today that the markaz of 1945 covers, and one place only fits. The tool learns which districts of today a markaz
covers from the names that are the same in both. Three more ways, each with its own second sign: the same name close
to the villages of the markaz (`near`), the same letters without their dots, which a scan loses first (`shape`), and
the city that is the seat of the district (`seat`). Of 4,270 entries, 3,753 have a place: 3,604 by name and district,
66 near, 62 by shape, 21 as a seat. Left out: 451 whose name no place of the district has, 64 with more than one
place, 2 that claim a place with another entry.

### 15d. The facts

- **Two readings.** A name, a province, a year stands only when both readings of the page have it.
- **A second sign for a name.** A name that both readings have can still be a scan error. It stands when it is
  written elsewhere: in part 1 of the dictionary, in another entry, or in the list of places. If nothing else has it,
  a person or an agent compared it with the picture of the page; `derived/gazetteer/ramzi-read-by-eye.jsonl` keeps
  each of these readings with its page. A name that nobody compared is left out.
- **A form that the book calls distorted** is not a name.
- **A village that changed its name.** "Its original name is Qambasha, it came in the History of the Fayyum and in al-Tuhfa, then
  its name was altered to Qalamsha, and by it it came in the survey of 933." From the words of the change on, "it" is the later
  name. The first version gave the survey to the older name in five entries (among them `place/qalmashat` and
  `place/shaqlqil`).
- **The books that follow the original name at once have it.** "Its original name is X, it came in Ibn Mammati and in the Tuhfa of
  the province Y" says that X stands in these books, until one of them gets a form of its own or another sentence begins. The first version
  took only "it came by it" and left 581 names without a date; now 204 have none. Tested in two ways: of 70 new
  dates read beside the words of the entry one was wrong (repaired), and of 70 places that al-Tuhfa al-Saniyya itself has, two had
  another name there than Ramzi's words let one think (both taken out by hand, `"k": "not"` in the file of the readings by eye).
- **"ن م د"** is the copy of Tuhfat al-Irshad in the Institute of Damietta (part 2, page 56), the same book as `irshad`.
- **Another village.** From the words that begin the story of another village, the rest of the paragraph is not used.
- **A new village.** Where the book calls a village new, a witness of before its founding speaks of another place, and
  is left out.

| Fact | Places |
|---|---|
| District and province in 1945 | 3,753 |
| A province in an older book or register | 1,752 |
| An older name | 1,492 (2,048 names, 1,844 of them with a book or a register) |
| The year in which it became a village of its own | 1,251 |
| The village that it was separated from | 1,130 (841 with a record in the museum) |
| A move from one district to another, with its year | 153 |

Left out, among others: 265 witnesses in one reading only, 206 provinces given once for several books, 195 names and
84 provinces on which the readings differ, 71 names that nothing confirms, 72 entries that tell of an older village on
the same land.

### 15e. How good it is

Four random samples, each entry read beside the picture of its page; after each one the rules were repaired. The last
one (90 entries, seed 5150):

| Field | Wrong | Of about |
|---|---|---|
| Match | 0 | 90 |
| Older name | 1 | 80 |
| Witness of a name | 2 | 110 |
| Province | 1 | 135 |
| Mother village | 0 | 7 |
| Year | 0 | all years in the sample |
| Move between districts | 0 | 7 |

The samples had few cities, and the long entries of cities had more errors: about 11 of 127 older names of cities
belonged to another village. The rules were repaired, and then every older name in an entry of more than 600
characters, every name and province of the towns, and every province that is rare in its district were read in the
sentence of the book's text (not each one on the picture of the page).

### 15f. Dates and chapters

`schema/witnesses.json` gives a register its year and a book the year in which its author died, and the page says
which it is. A year of the Hijra is shown with the two years of the common era that it touches. Ramzi equates 883 AH,
the date of al-Tuhfa al-Saniyya, with 1477; by the calendar it is 1478-1479, and the page says so. A fact stands
under the chapter of the museum that holds its year; where two chapters meet, under the one that begins.

### 15g. The page

`site/templates/village.ts` writes "History of the village" before the connections: a list in the order of time, with
the chapter, the names and provinces, and the book that has them. The last line says that a machine read the book,
that the museum has not checked each entry by hand, and leads to each page of the scan. The older names are in the
search index.

### 15h. The land in al-Tuhfa al-Saniyya

The register of Ibn al-Jiʿan (883 AH, 1478-1479; the edition of Cairo, 1898) lists the villages of each province with
the area and the ʿibra, the value by which a village was assessed for the tax. The introduction (pages 11 and 12 of the
scan) says that the ʿibra is the value to the end of Shawwal 777 AH, and where it was changed since, also the value of
the time of writing; and that it no longer tells what a village really yields. The page therefore says "assessed for the
tax", never "paid" or "yielded".

`tools/library/tuhfa.py` reads the entries of three readings of the scan. An entry follows one pattern, so the numbers are
taken only between the fixed words. The rules:

- **A place comes by way of Ramzi.** Both readings of his entry say that the register has the village; the entry of the
  register must have the name that he quotes, in the province that he quotes, and be the only one. Of 1,649 villages, 860
  have an entry. Matches by similar letters or by one of two names (159) were each compared with Ramzi's sentence; two
  were wrong and are left out by name.
- **A number stands when two readings have it and none has another.** A zero is a dot in this print: a number beside a stray
  dot has lost a zero and is not used.
- **2 and 3 look alike in this print,** and all readings can make the same mistake. All 647 numbers with one of these digits
  were compared with the picture: two were wrong, three cannot be read. The numbers that are unusual for their area were
  compared as well. `derived/gazetteer/tuhfa-read-by-eye.jsonl` keeps what was read by eye.
- **Two villages in one entry** (71 places) keep the entry's own words, because the numbers are of both.

| Fact | Places |
|---|---|
| Any number | 798 |
| Area in feddans | 716 |
| Tax value | 574 |
| An earlier tax value | 103 |

Two random samples were read beside the pictures. The first (90 entries): match 0 wrong, area 0 of 73, value 1 of 60,
earlier value 1 of 16. The second, after the repairs (84 entries): match 0 wrong, area 1 of 70, value 0 of 51, earlier
value 0 of 9. The wrong ones are repaired, and the comparison of all numbers with a 2 or a 3 came after the second sample.

### 15i. The people in the censuses of 1897 and 1907

The printed tables give each village with the hamlets that belong to it: men, women and all. The scan of 1907 has all of
Egypt; of the census of 1897 only the volume of Upper Egypt has been found (from Giza to Nubia). The volume of the
census of 1917 that the museum has holds no table of villages, and of the census of 1882 there are two pictures only.

`tools/library/census.py` works in three steps.

1. `read`: Vision reads each page in bands, at ten sizes. On a whole page it misses half of the numbers of a thin column.
2. `rows`: a row stands when its men and women make its printed sum. The last line of a markaz is the second proof: the
   men of all rows, and the women, must make the two printed totals. A row that no reading proves gets the only numbers
   that fit both totals, or was read by eye.
3. `places`: the place of a row, by its name and its markaz.

| Census | Rows | With proven numbers | In a markaz whose printed totals prove all its rows |
|---|---|---|---|
| 1907 | 3,611 | 3,611 | 3,611 |
| 1897, Upper Egypt | 1,453 | 1,453 | 1,446 (the other two tables print no total) |

Four of these rows are left out because the book itself prints a sum that its men and women do not make.

**The place of a row.** The candidates are the villages of Ramzi's dictionary in the districts that the markaz of the
census became, also those that have no place in the museum, so that a row does not go to a neighbour. The name must be
the same letter for letter and fit no other village; or be like one name only and stand in the right place of the
alphabet, because the lists are sorted by it. A row that is still open is compared with the names of the places of the
museum in the same districts, the older names of 15d included. For 75 rows the text of Ramzi was read, which says that
a village had this name at the time, or that none can be told. The names of 1,087 rows were read by eye. Two rows for one place, two places for one
row, and a row of soldiers are left out.

**A line of two names** ("Mit Kinana and Kafr Shuman") gives its number to both places, and the page says what the line
counts. The same words stand where the village of the census was divided later or had a second name in its line: 177 lines.

| Result | Number |
|---|---|
| Places with a count | 3,240 |
| In 1907 | 3,174 |
| In 1897 | 1,271 |
| In both | 1,205 |

How good it is: a random sample of 100 lines and a second one of 84 lines of the weaker kinds of match were read beside the
pictures: no wrong number and no wrong place. The 941 names in which no reading has all letters of the place were compared
one by one with the picture: 5 were wrong places and are repaired. Where a village has both censuses, the change between them was
the last test; it led to one wrong number, and the totals of the markaz to two others, all repaired before the counts above.

### 15j. The page of Ali Mubarak's Khitat that tells of the place

Parts 8 to 17 of al-Khitat al-Tawfiqiyya (Bulaq, 1305 and 1306 AH) tell of the towns and villages in the order of the
alphabet. An entry begins with the name in brackets and mostly goes on "a village of the province of X, in the district of
Y". The museum takes three facts from it: the page, the province and the district. What else the entry tells is a text to be
read in the book, and the line of the page leads to it.

| Parts | Scan of the Bibliotheca Alexandrina |
|---|---|
| 8 | 164344 (the last pages of the part, printed 98 to about 105, are not in the scan) |
| 9, 10, 11, 12 | 058690 |
| 13, 14, 15 | 187873 |
| 16, 17 | 187872 |

With 187967 (parts 1 to 5) and 164344 (parts 5 to 8) these make one set of the twenty parts.

`tools/library/khitat.py` works in two steps. `entries` finds the names in brackets in three readings of the pages and in
the list of contents of each part, and what each reading gives as province and district. `places` looks for the village:
the candidates are those of 15i, and the name must be the same after the differences of spelling between the book and today
(منية and ميت, شبرى and شبرا, سفط and صفط). The province must agree, and a second sign as well: other villages of the same district
of the book belong to the same district of 1945, or the entry names two neighbours of the place. The rest was decided by
hand from the words of the entry, or left out (`derived/gazetteer/khitat-read-by-eye.jsonl`).

The districts of the book are not those of 1945. `districts1888` in `schema/units.json` has those that 1945 no longer had
under the same name; `id` is the district of today with that name.

| Result | Number |
|---|---|
| Entries found | 1,063 |
| Places with an entry | 700 |
| With the province | 597 |
| With the district | 476 |
| Entries left out | 363 |

Of those left out, 259 have a name that no village of the province has, 29 have no second sign, 32 were left out after
reading, 14 are villages without a place in the museum, 13 share their name with another village, 13 are the same entry
once more, and 3 compete with another entry.

How good it is: all matches that do not rest on the same name were compared with the picture of the page (the 146 by hand and
the 131 by a like or an older name; 14 of those by hand were compared with the text of the readings only). Of the matches
by the same name, 184 of 429 were drawn at random and compared: 2 were wrong places or pages, no province was wrong and 1
district was. One of the two was an entry that names no province, so the text of all entries of that kind was read, which
led to 4 more. All of them were repaired or left out before the counts above. A missing district is common, a wrong one is
not: the rule gives none where the readings do not agree.

### 15k. The event behind the name

Ramzi often says why a village is called so, who founded it, or which older village fell to ruin before it. These are
sentences and not fixed words, so no rule turns them into facts. A script finds the matched entries that have one of the
words for it ("named after", "founded", "fell to ruin", "was joined to", "disliked the name"): 869 entries of 3,753. The
machine text of each was read, and where the entry tells something clear, one or two English sentences were written by hand:
`derived/gazetteer/ramzi-events.jsonl`, with `id`, `v`, the part, `p`, the page, and `t`, the sentence. **525 places** have
one. The other 344 entries say only that a village is the northern one of two, or tell of a village that the match does not
settle, or are too damaged to be read.

Rules for a sentence:

- It says only what the page says. Where Ramzi quotes another book, doubts, or gives his own opinion, the sentence says so
  ("it is said", "according to Ramzi").
- A name whose vowels the book does not show, and that is not a common one, stays in Arabic letters. The page marks each such
  word with its language and direction.
- The meaning of an Arabic word stands in quotation marks. Ramzi writes for readers of Arabic and explains few of them, so
  most of these translations are the museum's.
- A year of the Hijra has the year of the common era beside it. A script counted them all again.
- No sentence of this kind tells of the lake over the old villages of Markaz Nasr: the note on those pages does.

What checks it: `villageProblems` wants a full stop, plain text and a page of parts 2 to 5 of Ramzi in the sources of the
record. `tests/villages.test.ts` wants each page to lie in the entry of its village, one line for a village, and the right
year beside each year of the Hijra. When the sentences were joined, a script also looked for each Arabic word of a sentence
and each year in the text of its entry.

How good it is: 84 sentences drawn at random (seed 1933) were compared with the picture of the page. No fact was wrong. Two
spellings of a name were too sure of a vowel and went back to Arabic letters or out, and one word was made more exact. The
other 441 were compared with the machine text only.

### 15l. The villages that are gone

Part 1 of the dictionary lists the names that the older books have and that no village of 1945 bears, in the order of the
alphabet. Many entries only lead to another name. In others Ramzi says that the village is gone and on whose land it lay:
"its place today is the hamlet of Shakir, on the land of Kafr Hijazi in the district of al-Mahalla al-Kubra". The museum
makes no record for such a place, because the book gives no point on the map for it. It stands on the page of the village
that has the land, under "Older places on this land", and the search finds the village by its name.

`tools/library/ramzi_lost.py` reads the entries in two readings of the page and takes one only when both name the same
village and district as the land. That village must be a record that an entry of the parts 2 to 5 was matched to (15c). Books
that stand after the words "I searched for its place" are no witnesses: there Ramzi speaks of what is left of the name. What
was read by eye is in `derived/gazetteer/lost-villages-read-by-eye.jsonl` (97 lines), the result in
`derived/gazetteer/lost-villages.jsonl`.

| Result | Number |
|---|---|
| Entries of part 1 | 2,789 |
| Of them: no village that is gone, or no land named | 2,277 |
| Places found | 394 |
| Shown (6 are already an older name of the village itself) | 388, on 306 pages |
| Left out: the village of the land was not found | 67 |
| Left out: that village has no record | 33 |
| Left out: the readings differ, several lands, or a decision by eye | 18 |

How good it is: three samples (48, 40 and 40 places) were compared with the picture of the page. In the first, 3 villages
of the land, 1 name, 2 places of his time and 2 witnesses were wrong; in the second 1 name was; in the third, drawn from the
95 that a repair of the rules had added, nothing was. All were repaired. The headings of 358 of them were compared
with the picture as well, and nearly all values of `now`. The names stand as the book prints them, so a final ه can stand for ة.
