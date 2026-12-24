# 08 · Places

This document describes how the museum makes its place records: every governorate, district, city, town, village
and quarter of Egypt, and the ancient places, with names in English and in Arabic. The tool is
`tools/ingest/places.ts`. The name rules are in `tools/ingest/lib/placenames.ts`, and their tests are in
`tests/placenames.test.ts`. The numbers in this document were read from the tool's run of 24 December 2026.

## 1. The promise and the limit

The founder's brief: a visitor from any village in Egypt finds it, with its name in English and in Arabic, where it
is, and what belongs to it.

What the museum has on 24 December 2026: 17,801 place records of its own. Of these, 14,383 have a name in Arabic
and 17,618 have a point. The backbone is the administrative list (27 governorates, 365 districts, 5,714 units).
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
| islam.museum | The link to its page of the same place | (a link only) | `$EGYPT_WORK/im/records.jsonl` |

`tools/ingest/places_export.py` reads the GeoNames and Pleiades files and writes two small JSON Lines files for the
tool. Run it with `python3 -I`.

GeoNames has a second file with a language for each name (`alternatenames/EG.zip`). The museum did not take it: the
`robots.txt` of `download.geonames.org` disallows every robot, and the brief says to respect `robots.txt`. So a
GeoNames spelling has no language here (see 5c). The founder can download the file by hand; the tool can then tag
each spelling.

## 3. What the tool does, in order

1. **Entries.** One entry for each row of the joined gazetteer and for each Wikidata place that the gazetteer does
   not have (28,708 entries). A Wikidata entity takes the GeoNames row that Wikidata itself names. A city does not
   take the row of its district, and a district does not take the row of a quarter.
2. **Units.** Each entry is compared with the administrative list. A governorate matches by name. A district
   matches when the Arabic name says `markaz` or `qism`. A village, city or quarter matches by the same Arabic name
   in the same district, or by the same name within 4 km. 4,580 units have an entry of another source.
3. **Far entries.** An entry whose point is far from the point of its unit is another place with the same name. It
   becomes a place of its own (41 entries). "Far" is 5 km in the valley. In a district of the desert, where one
   unit covers a wide land, it is a quarter of the diagonal of the district, at most 150 km. A city or town with
   the name of the unit, in the district of the unit, always is the unit.
4. **Records of units.** One record for each governorate, unit and district. A district gets its label from its
   city: "Markaz Zagazig", "Qism Zagazig 1".
5. **Other places.** Settlements that the list does not name, natural features and old cities, with the rules of
   section 6.
6. **One owner for each identifier.** When two entries name the same Pleiades or GeoNames identifier, the first
   keeps it.
7. **Pleiades.** A Pleiades place joins a record by the identifier that Wikidata records, or by the same name
   within 2 km. Else it becomes a record of its own (516 places, 259 monuments), with the fact `attested`, and a
   relation `near` to the nearest settled place within 10 km.
8. **islam.museum.** A place that islam.museum also has gets `ext.im` (103 places): by identifier, or by name within
   5 km. The link goes to a city or a village, never to the district or the governorate of the same name.
9. **Ids, relations, river position.** Section 7.

## 4. Kinds

| Where the kind comes from | Rule |
|---|---|
| Wikidata | The type of the entity, through `schema/wikidata-types.json` |
| The administrative list | A unit is a `city` when its Arabic name starts with "مدينة", a `village` in a markaz, a `quarter` in a qism or a new city |
| GeoNames | The feature code (`P.PPL` is a `settlement`, `P.PPLX` a `quarter`, and so on) |
| OpenStreetMap | The `place` tag (`village`, `hamlet`, `suburb`) |
| Pleiades | The feature type; the most exact one wins (`river` before `ancient-place`) |

An item of the Wikidata settlement list with a type that the map does not have is a `settlement`, or a `hamlet` when
its Arabic name starts with "عزبة" or "نجع".

## 5. Names

### 5a. Labels

- A unit takes the English label of Wikidata when the entity has an article in the English Wikipedia. Else it takes
  the English name of the administrative list, after `tidyOad` removes two kinds of slip (a word written twice, a
  capital letter inside a word).
- A place with only an Arabic name gets an English spelling from the **romaniser**. The romaniser never spells a
  word by rule. It uses the spelling that GeoNames gives the same Arabic word in other place names, and only when
  the word was seen at least twice. The record carries the flag `romanised` and the page says so (219 records). A
  name with a word that GeoNames does not spell is left out (409 entries): the museum does not guess vowels.
- The label of a district is the museum's: "Markaz" or "Qism", then the label of its city, then the number.

### 5b. Arabic names without spaces

The administrative list writes many Arabic names without spaces ("كفرأبوسعد" for "كفر أبو سعد").

- When another source has the same name with its spaces, that spelling is the name, and the list's spelling is not
  repeated (4,246 units).
- Else the **spacer** puts the spaces back, when the result is certain (426 units). It learns the words of names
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
  `ar-Latn`). A modern name with no language in Pleiades is the name that scholars use in English (`en`).
- Limits: ten English names, six spellings in each other language, eight names of each other type.

## 6. What is left out, and why

The tool prints the count for each reason at every run. `node tools/ingest/places.ts --dry --why` prints twelve
examples for each reason.

| Reason | Entries |
|---|---|
| A natural feature or an old place with a name and a point only (decision D4) | 8,633 |
| An OpenStreetMap node that is not a settlement (a `locality`: a beach, a reef, a square) | 952 |
| No point and no unit that the administrative list has | 596 |
| An Arabic name only, with a word that GeoNames does not spell | 409 |
| No name | 388 |
| An administrative entry that the official list does not have (old districts of GeoNames) | 121 |
| An OpenStreetMap entry that is an administrative unit (nothing of OpenStreetMap goes into a unit record) | 142 |
| Pleiades: outside Egypt | 508 |
| Pleiades: a label, a road, a people, a province, or no type; no name | 176 |

## 7. Ids, relations and the River

- **Ids.** A governorate is `<name>-governorate`. A district is the slug of its label. Another place takes the plain
  slug when it is well known (importance 1 or 2) or when its label is unique; else `<name>-<district>`, then
  `<name>-<governorate>`. The id of a record never changes after the first commit: the tool reads the ids of its own
  records before it writes. `--fresh` forgets them; it is for the time before the first commit only.
- **Relations.** `located_in` the district (or the governorate, for a city that gives its name to the governorate or
  to more than one qism); `part_of` the city, for a qism named after a city; `on_reach`; `near`.
- **Reach.** The reach of the governorate, with two exceptions in `schema/reaches.json`: the districts of Bahariya
  (Giza) and Siwa (Matrouh) belong to the reach of the oases.
- **River position.** A place within 80 km of the channel, in a reach of the River, carries `x.km` (kilometres along
  the Nile from the southern border at 22° N), `x.off` (kilometres from the channel) and `x.branch` in the Delta.
  The generator gives a place or a monument within 15 km of the channel its neighbours upstream and downstream: the
  next better-known place on the same branch.
- **Importance.** 1: a governorate, or a place with an article in the English Wikipedia and at least 15 Wikimedia site
  links. 2: a district, or a place with an article in the English or the Arabic Wikipedia. 3: the others.

## 8. Places where two sources disagree

`schema/place-notes.json` holds hand-written rules for places where two sources of the museum disagree on a matter
that the museum must not decide. On 24 December 2026 it has two entries, the islands of Tiran and Sanafir. The
administrative list names each island as a unit of Sharm El Sheikh. Wikidata names two countries for Tiran and
records it as a disputed territory until 24 June 2017; it describes Sanafir as an island in Saudi Arabia. The page of
each island says what each source says, with the source, and gives no verdict (decision D53). Each identifier in
the file was read from the source with a tool.

Other matters of this kind are open for the founder: the basemap and the administrative list both put the Halayeb
triangle inside Egypt (`07-maps.md`).

## 9. What comes next

- The names index for search: Arabic names with and without spaces, and every spelling in Latin letters.
- The census gazetteers (1882, 1897, 1907) and Ramzi's *al-Qamus al-jughrafi*, for hamlets, old names and the
  history of each village's district. They need OCR first (`10-library-and-citations.md`).
- "What it belonged to in each period": the nomes, the Roman and Byzantine provinces, the kuras and the Ottoman
  wilayas, as relations with dates. The 35 nome records and the Pleiades periods are the start.
- Al-Thurayya and the AWMC layers for the early Islamic and the classical geography.
- The 596 entries with no point: a point from the unit that a later source gives.

## 10. How to run

```
python3 -I tools/ingest/places_export.py /Volumes/LaCie/egypt-museum-raw /Volumes/egypt-build/out/places
node tools/ingest/places.ts --dry          # counts only, nothing written
node tools/ingest/places.ts --dry --why    # with examples of what is left out
node tools/ingest/places.ts                # writes data/place/ and data/monument/pleiades-*
node tools/ingest/islam-museum.ts          # then the tools that point to places
node tools/ingest/wikidata.ts
```

The run takes about 7 seconds. Read a sample of the records after each change of a rule: the rules of this tool were
all found that way (lesson `read-samples-of-ingest-output.md`).
