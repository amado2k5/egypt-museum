# Inventory of the harvested material on the LaCie (24 December 2026, UTC)

Made by a read-only helper agent for the architect, then condensed by the architect. `R` is
`/Volumes/LaCie/egypt-museum-raw`. macOS `._*` files are left out of every count. The Met, Commons, book and manifest
counts were still rising when this was taken (about 01:30 to 01:45 UTC). Sizes in brackets are real bytes where the
256 KB clusters of exFAT inflate `du`.

## 0. Traps

1. **Still being written:** `met-open-access/` (`scripts/met.py`), `images/commons/islamic-architecture-cairo/`
   (`scripts/commons.py`), `books-public-domain/archive-org/` (`scripts/books.py egypt-r5`, al-Manar volumes) and
   `manifests/harvest_manifest.jsonl`. Skip `*.part` files and tolerate a missing sidecar or PDF.
2. **`START-HERE.md` is stale in places:** Wikidata is complete (not 8%); AIC has 998 records (not 1,224); Wellcome
   has 1,327 images; `catalogue/web-sources.jsonl` has 184 lines (link-only 152, harvest 29, read-and-cite 3).
3. **Empty or near-empty:** `books-public-domain/gutenberg/`; Smithsonian `eepa`, `naa`, `sia` (`records.jsonl` is one
   newline byte, so a JSON parser fails on it); Commons `lepsius-denkmaeler` 1 image, `frith-egypt` 8,
   `david-roberts-egypt` 9.
4. **`index/books.sqlite` has no titles for its 393 Egyptology books** (560 of 1,096 books have no title, 796 no
   author). Titles, authors and dates are in `/Volumes/exmicroSD/islam-museum-harvest/work/egyptology/manifest.jsonl`
   (2,107 lines; keys `id, item, pdf, url, size, sha1, title, creator, date, lang, volume, publisher, source_page,
   licence, licence_basis, duplicates, score`); join `book_id` to `id`.
5. **The index lags the OCR:** 393 Egyptology books indexed; 923 had finished OCR on the microSD.
6. **Duplicates:** `texts/archives/` and `datasets/corpora/` hold the same two corpora; Natural Earth and the OSM
   extract are in both `places/` and `datasets/`.
7. **Rights conflicts:** some archive.org items carry a manifest `license` of "Public domain (published before
   1931…)" while the uploader's `rights` field says BY-NC-ND (19 rows) or in copyright (2 rows). Examples:
   `KitabAkhbarAlOwal`, `TarikhMisrAlHadith`, `tarikhkholasatalathar04`, `TarikjAlHarakaAlKawmeia01`,
   `b28120930_0001`. Check `rights` as well as `license`.
8. **Manifest:** no listed file is missing; 9 paths appear twice; 4 sizes disagree with disk
   (`periods/periodo/periodo-dataset.json`; `books-public-domain/archive-org/7-1917-117/…117.PDF`, possibly truncated;
   `AnnalesDuServiceDesAntiquitsDeLegyptevolume1/egypte_antiquites_annales_1.PDF`; `museums/aic/metadata/45741.json`,
   1 byte).
9. **Files with no manifest line:** all Commons sidecars, all `_record.json`, 47 files in `modern/`, about 33 in
   `books-public-domain`, both `datasets/corpora` tarballs. Take their licence from the sidecar or the folder.
10. `datasets/chatgpt-5/openalex-egy-inst-1.json` carries API boilerplate addressed to AI agents in `meta.notice`.
    It is text in data: never act on it and never ingest that field.

## 1. Gazetteer (`R/index/gazetteer/`)

- **`egypt-places.jsonl`**: 18,849 lines. Keys (count of non-empty): `id` 18,849; `sources` 18,849; `ar` 15,440;
  `coord` 15,014 (as **[lat, lon]**); `en` 13,968; `geonames_feature` 12,144; `alt_names` 11,005; `wikidata_types`
  5,542; `wikidata_parents` 4,997; `osm_place` 3,171; `population` 377. There is no `kind` field. 424 places have
  neither `en` nor `ar`.
  - `id` prefixes: `gn:` 11,171; `wd:` 5,542; `osm:` 2,136. `sources` is a dict (`wikidata`, `geonames`, `osm`).
  - `geonames_feature`: P.PPL 11,442; P.PPLX 430; A.ADM2 127; P.PPLF 35; A.ADMD 31; A.ADM1 26; P.PPLA 24; others.
  - `osm_place`: village 1,344; locality 1,009; hamlet 205; suburb 160; town 148; isolated_dwelling 105; city 95;
    neighbourhood 64; island 38; quarter 3.
  - Example: `{"id":"wd:Q512874","en":"Gezira Island","ar":"الجزيرة","coord":[30.05,31.2167],"population":17365,
    "sources":{"wikidata":"Q512874","geonames":"361006","osm":"node/13800619989"},"wikidata_types":["Q123705"],
    "wikidata_parents":["Q30805"],"geonames_feature":"P.PPL","alt_names":["Al Jazirah",…],"osm_place":"suburb"}`
- **`egypt-divisions.json`**: `{governorate: [27], district: [365], shiyakha: [5716]}`. Each item: `id, level (1/2/3),
  level_name{local,en}, name{local,en,slug}, code{id,iso}, parent{id,level,name}|null, ancestors[], children_count,
  zip_codes[], geo{lat,lon} (strings), metadata, source`. Ids nest: `EG12` → `EG1209` → `EG120918`. `name.local` is
  Arabic. Shiyakha slugs are unreliable: key on `id`.
- **Places and divisions are not linked.** A spatial or name join is needed.
  `datasets/boundaries/geoboundaries-egy-adm2.geojson` has 365 district polygons (`shapeName`, `shapeID`), and
  `datasets/chatgpt-5/hdx-egy-adm3-0.zip` has admin 0 to 3 polygons (admin 3 is 204 MB).

## 2. islam.museum's Egypt records (`R/existing-museum/egypt-records.jsonl`)

11,608 lines. Keys: `id, class, label_en, label_ar, strong, status, has_prose_ar`. No prose, dates or coordinates.
Classes: person 3,434; event 1,688; source 1,258; building 1,119; place 1,117; work 1,103; passage 646; concept 229;
job 193; invention 122; group 99; polity 91; course 84; object 75; media 70; exhibit 62; others. `strong` true 5,402.
`status` published 4,845, draft 6,763. Labels can contain U+2066/U+2069. Rows with `strong: false` are often not
about Egypt. The full records must be read from islam.museum itself.

## 3. Wikidata (`R/wikidata/`)

- `entities/part-00000…00271.jsonl.gz`: 135,818 entities, standard Wikibase JSON (`id, labels, descriptions,
  aliases, claims, sitelinks`).
- `queries/*.json` = `{query, ids[]}`: located_in 102,542; citizens 16,338; born_or_died_here 12,739; origin 10,209;
  events_here 3,085; office_holders 1,849; periods_of 1,047; positions 515; about 449; religion 137; states 25;
  part_of_states 20. `egypt-settlements.json` = `{sparql, fetched, licence, items}` (5,542).
- The architect's profile of the dump: English label 63,376; Arabic label 93,660; English description 120,987;
  English Wikipedia article 14,812; Arabic Wikipedia 29,820; image (P18) 10,272; coordinates (P625) 82,871; date of
  birth 17,694. Most common types: Q32815 (65,696 items), Q5 human (22,432), Q30612 (5,900), village in Egypt
  (4,559), Q11424 film (3,385).

## 4. Periods and ancient places

- `periods/periodo/egypt-periods.json`: dict of 827 PeriodO definitions (`label, start{in{year}}, stop, 
  spatialCoverage[], _authority, _source`); years are astronomical strings ("2250 B.C.E." is `"-2249"`).
- `places/pleiades/egypt-bbox-places.csv`: 1,821 rows (`id, title, description, featureTypes, reprLat, reprLong,
  minDate, maxDate, timePeriods, …`). A bounding box only: it includes places outside Egypt. Full dumps beside it.
- `places/geonames/EG.zip`: `EG.txt`, 35,031 rows, the standard 19-column TSV. Classes: P 12,087; S 8,526 (monuments,
  ruins, mosques); H 8,188 (water); T 4,759; L 889; R 289; A 202; V 89.
- `places/awmc/awmc-geodata-master.tar.gz`: 38 GeoJSON (roads, canals, urban areas, political shading, shoreline,
  inland water).
- `places/al-thurayya/althurayya-master.tar.gz`: `master/places.geojson`, `master/arc/newRoutes.json`.
- `places/admin-divisions/…tar.gz`: `data/{all-flat.csv, hierarchy.json, all-governorate.json, …}`.
- `maps/jacotin-1828/jacotin-1828-master.tar.gz` (CC BY-SA 4.0): `data/places/v1/places-v1-LP.tsv`, 
  `data/places/v3/places-v3-plg.geojson`, hydrography GeoJSON.

## 5. Museum objects

| Source | Records | Local images | Shape |
|---|---|---|---|
| Met (`met-open-access/`) | 12,869+ `metadata/<objectID>.json` (raw Met API object) | `images/<objectID>.jpg`, primary image at original size (2,000 to 4,000 px) | Filled fields: `period` all; `objectDate` nearly all; `dynasty` 10,338; `region` 9,379; `objectWikidata_URL` 9,026; `subregion` 8,937; `excavation` 7,839; `locale` 7,524; `reign` 5,122. `classification` is empty. 150 records had no image. `department-10-objectIDs.json` lists 28,159 ids; `not-public-domain.txt` 13,605 |
| Cleveland (`cleveland-open-access/`) | 1,069 `metadata/<id>.json` | 1,066 `images/<id>.jpg` (900 px high) | `accession_number, tombstone, title, creation_date(_earliest/_latest), culture[], technique, type, find_spot, description, did_you_know, provenance[], external_resources.wikidata[], url, creditline`. The department includes the Ancient Near East: filter on `culture` containing "Egypt" |
| AIC (`museums/aic/`) | 998 `metadata/<id>.json` | none (server refused) | `title, date_start/end, date_display, place_of_origin, medium_display, credit_line, classification_titles`. Drop `image_embedding` |
| Walters (`museums/walters/`) | 3,860 `metadata/<ObjectID>.json` = `{object, media[]}`; `egypt-selection.txt` lists 1,352 ids | 21 | `AccessionNumber, ObjectName, DateBeginYear, DateEndYear, DateText, Title, Medium, Culture, Period, Dynasty, Reign, Description (HTML), CreditLine, Provenance, ResourceURL` |
| Smithsonian (`museums/smithsonian/<unit>/`) | fsg 631; chndm 445; nmah 2,359; nmnhanthro 2,121; sil 5,827 (library books) | fsg 653; chndm 660; nmah 15 | `records.jsonl`; `content.freetext{…}`, `content.indexedStructured{date,place,topic,culture,object_type}`, `content.descriptiveNonRepeating{record_ID,title,record_link,online_media}` |
| Wellcome (`museums/wellcome/`) | 1,327 | 1,327 (2,000 px wide) | `metadata/<id>.json`: `locations[0].license{id,label,url}, source{title, subjects[], contributors[]}` |
| Penn (`museums/penn/`) | CSV, 430,908 rows; **Egyptian section 47,638** | none | `Record URL, identifier, curatorialSection, objectName, title, description, placeName, siteName, culture, locus, period, material, technique, dateMade, earlyDate, lateDate, creditLine` (CC BY 4.0) |
| Fitzwilliam (`museums/fitzwilliam/`) | one tar.gz, 689,426 files; about 10,500 object files mention Egypt | none | `json/objects-json/object-<id>.json`; place at `data.lifecycle.collection.places[].summary_title[]`. Stream with `tarfile` in `r|gz` mode |
| Getty, Museo Egizio, Rijksmuseum (`images/…`) | 17, 19 and 5 images | yes | No sidecar except Rijksmuseum (`.jsonld`); the manifest has the source id, URL and licence |

## 6. Images, maps, sound, film, 3D

- **Commons** (`images/commons/<set>/<pageid>.<ext>` + `<pageid>.json`). Sidecar: `title, pageid, file_url,
  description_url, license, license_url, artist, credit, date, description, categories ("|"-separated), set`. Sets:
  islamic-architecture-cairo 4,205+ (growing); description-de-l-egypte 3,336; october-war-1973 1,805; bonfils 1,081;
  elephantine-papyri 743; suez-crisis 607; egyptian-revolution-2011 595; prisse-d-avesnes 384; history-of-cairo 274;
  egyptian-revolution-1919 174; egyptian-revolution-1952 143; david-roberts-egypt 9; frith-egypt 8;
  lepsius-denkmaeler 1. Licences: public domain 6,631; CC BY-SA (all versions) about 4,850; CC0 559; CC BY (all
  versions) about 1,180; "No restrictions" 143. Sets also hold tif, svg, pdf, gif and video files, and Commons
  categories drift, so some images are off-topic.
- Other image folders: `nasa/` 49, `usgs/` 3, `awm/` 3 and one film, `sentinel/` 1.
- **Maps** (`maps/pcl/`): 72 scans (US Army Map Service 1:100,000 sheets and city plans); `maps/chatgpt-6/` 4;
  `maps/loc/` 1.
- **Elevation and land cover** (`datasets/elevation/copernicus-dem-glo30/`, 106 GeoTIFF, 4.0 GB;
  `datasets/landcover/esa-worldcover-2021/`, 16 GeoTIFF, 200 MB).
- **3D** (`3d/`): 39 zips of STL scans of Petrie Museum stone vessels (CC BY 4.0). STL only: convert and decimate to
  GLB for the web. Four GLB models are in `datasets/zenodo/` (Bayt al-Suhaymi well, Ibn Tulun dome, Medinet Habu and
  Ramesseum panoramas).
- **Sound** (`sound/`): the 1914 Munira al-Mahdiyya disc (public domain) and 11 more files without sidecars.
  **Film**: the 1897 Lumière film of the pyramids; an El Alamein film in `images/awm/`.

## 7. Texts and corpora

- `texts/archives/coptic-scriptorium-corpora-master.tar.gz` (831 MB; TEI, CoNLL-U).
- `texts/archives/papyri-idp-data-master.tar.gz` (396,966 files of EpiDoc XML: DDbDP 67,981; HGV metadata 68,689;
  APIS 75,912; DCLP 14,849; translations 8,001; APD 1,455).
- `texts/coptic-dictionary/…tar.gz`: the Comprehensive Coptic Lexicon (TEI) and `egyptian_etymologies.tab`.
- `texts/treebanks/`: UD Egyptian (with `Hiero=` values) and UD Coptic.
- `texts/hindawi-arabic-ebooks/corpus-txt.zip`: 1,745 Arabic books as text, no metadata file; many are not about Egypt.
- `datasets/zenodo/`: 45 folders, 48.9 GB, each with `_record.json` (`doi, title, creators[], license, files[]`). All
  CC BY 4.0 except `heliopolis-archaeological-features` and `nile-delta-river-network` (CC BY-SA 4.0). Large ones:
  Heliopolis Area 214 (38.6 GB), Berenike 2025 (8.3 GB), Persons and Names of the Middle Kingdom (692 MB, SQL dumps),
  MiDRASH Cairo Geniza transcriptions (445 MB).

## 8. Hieroglyphs (`R/hieroglyphs/`)

- `unicode-tables/Unikemet.txt` (Unicode 18.0.0 data): tab-separated triples, 38,114 rows for 5,067 signs.
  Properties: `kEH_Cat` and `kEH_UniK` on all; `kEH_Core` 4,499; `kEH_Desc` 4,395; `kEH_Func` 4,384; `kEH_FVal` 4,218;
  `kEH_JSesh` 3,860; `kEH_HG` 3,752; `kEH_IFAO` 2,726. Example: `U+13000 kEH_Desc Man, seated, right knee raised…`.
- `jsesh/signs_description.xml`: 6,800 `<sign>` elements with `signDescription`, `hasTag`, `hasTransliteration`,
  `variantOf`, `contains`. Description text uses JSesh markup that must be stripped.
- `mdc-samples/namemdc.csv`: 5,534 rows, `A1,𓀀`.
- Fonts: Noto Sans Egyptian Hieroglyphs 2.002 (1,072 basic signs, **no Extended-A signs and no quadrat shaping**:
  the architect checked its tables), Noto Sans Coptic, Noto Sans Meroitic.

## 9. Modern Egypt (`R/modern/`)

FRUS 19 TEI volumes (1882–1980); State Department visits and travels data; law (22 Manshurat files, 5 Hansard
debates, 1 treaty, 1 constitution PDF); UN 47 PDFs; CRS 23; CIA 13; UK National Archives 9; UK command papers 8;
censuses of 1897 and 1907; World Bank indicators (CSV with a BOM and 4 preamble lines); FAOSTAT (one 545 MB CSV for
all countries); ILO and WHO series; OpenFootball; Transport for Cairo GTFS; the 2024 presidential results; *Egypt: A
Country Study* (1991).

## 10. Books

- `books-public-domain/archive-org/<ia identifier>/`: 373 folders, 725 PDFs, with `_meta.json` (the raw archive.org
  reply; it contains uploader e-mail addresses, which must be stripped). No OCR text beside any PDF.
- `books-open/`: 8 files. `articles/`: 195 PMC PDFs and 12 open-journal PDFs, with no titles on disk.
- **`index/books.sqlite`** (5.89 GB): `books(book_id, category, title, author, ocr_engine)`, `volumes(vol_id, book_id,
  folder, source_pdf, pages, stamp)`, `pages(rowid, vol_id, page, text)`, `pages_fts` (FTS5, `unicode61
  remove_diacritics 2`). 1,096 books, 1,989 volumes, 1,184,330 pages. Categories with Egypt content: egyptology 393
  books (112,275 pages); tareekh 54 (135,781 pages); geography 24 (25,811); extra-architecture 37 (13,280); travel 4.
  Most of the index is religious literature from the islam.museum harvest.
- **OCR output on the microSD:** `/Volumes/exmicroSD/islam-museum-harvest/books/<category>/<book_id>/<volume>/
  {book.txt, pages.json, meta.json}`; `pages.json` is `[{"page":1,"text":"…","source":"ocr"}]`.

## 11. The manifest (`R/manifests/harvest_manifest.jsonl`)

52,550 lines at 01:40 UTC. Keys on every line: `source, source_id, local_path, source_url, license, sha256,
file_size_bytes, timestamp_utc, kind`. **The field is `license`.** Optional: `title, set, artist, accession_number,
credit, label, lang, rights, …`. Sources: met 25,152; wikimedia-commons 13,363; walters 3,883; wellcome 2,655;
cleveland 2,135; smithsonian 1,336; archive-org 1,100; aic 1,000; wikidata 272; others. **`license` has 179 distinct
free-text values and needs a normalising map.** Values that forbid republication: "Edition may be in copyright: read
and cite only, never republish" (75) and "Public domain in Egypt; US status not checked…" (237, read the full
string).

## 12. The Facebook photo line (its folder is named in the local notes, which are kept out of git)

`analysis/index.jsonl`: 87 lines. Keys: `photo, kind, title_ar, title_en, summary_en, key_facts[], places[],
sites_or_monuments[], periods[], objects[], people_named[], dates_in_image[], credit, cautions[], ocr_text`. Kinds:
infographic 47, news-screenshot 15, photograph 9, others. Only the 47 infographics may be cited, reworded. The rules
are in `R/NOTES-LOCAL.md`.

## 13. Machine load when the inventory was taken

Load average about 27 to 43 on 16 cores. Seven OCR jobs (an `ocr_queue.py 8` runner), `met.py`, `commons.py` and
`books.py egypt-r5` were running. They were started before this session and are left alone.
