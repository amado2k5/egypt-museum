# egypt.islam.museum: start here (for the architect)

**Purpose (founder, 23 December 2026).** Everything here is ground work for Claude Fable 5.2. Once enough material
has been collected, harvested and prepared, Fable 5.2 is to take the complete scope of the museum from it and design
egypt.islam.museum: its architecture, UX, design, flows and everything else. Every harvest, catalogue entry and
decision record serves that hand-off.

**Where things live.** This folder (`/Volumes/LaCie/egypt-museum-raw`) is the working ground, and it is the working
tree of the public repository `amado2k5/egypt-museum`. Git holds the scripts, source lists, decision records, the
catalogue and these notes. The downloaded books, images, data and indexes stay out of git (`.gitignore`), as in
islam.museum.

State on 23 December 2026, evening. Several downloads were still running when this was written; their logs are in
`logs/`. Every downloaded file has a line in `manifests/harvest_manifest.jsonl` with its source, URL, licence and sha256.
The plan and scope are in `GROUNDWORK.md`. The scripts are in `scripts/`; the country settings are in
`scripts/countries/` (`egypt.json`, `egypt-files.json`, `egypt-books.json`, `egypt-commons.json`).

## Scope (founder, 23 December 2026)

All of Egypt's history, from prehistory to today, **modern history included**: the French expedition, Muhammad Ali and
the khedives, the British occupation, the 1919 revolution, the kingdom, 1952, the republic, the wars of 1956, 1967 and
1973, and Egypt since. Modern Egypt is the thinnest part of this collection so far, because most of its books, photographs
and films are still under copyright; the follow-up source prompts (`followup-prompt-*.md`) are aimed mainly at it.

## Language of the first version (founder, 23 December 2026)

The first version of egypt.islam.museum is **in English only**; other languages may be added later. islam.museum's
`AGENTS.md` asks for seven languages in every change, so the architect should record this as a founder exception for the
Egypt site when the work starts in the repository. Sources in Arabic, French, German, Coptic and Greek stay here as
sources: they are read and cited, and the site's prose is written in English.

## What is here

| Folder | What | Licence | State |
|---|---|---|---|
| `existing-museum/egypt-records.jsonl` | islam.museum's own records that touch Egypt (origin/main): 11,608, of which 5,402 name Egypt in their label or summary | the museum's own | done |
| `wikidata/` | 135,818 Wikidata items tied to Egypt and its 25 historical states, as full entity JSON in `entities/part-*.jsonl.gz`; `queries/` keeps each SPARQL query with its ids | CC0 | running (about 8% at time of writing) |
| `periods/periodo/` | the PeriodO dataset, plus `egypt-periods.json` (827 period definitions about Egypt) | CC0 | done |
| `places/pleiades/` | Pleiades dumps, plus `egypt-bbox-places.csv` (1,821 ancient places in the Egypt box) | CC BY 3.0 | done |
| `places/geonames/`, `places/osm/`, `places/natural-earth/`, `places/awmc/`, `places/al-thurayya/` | modern gazetteer (GeoNames EG), OpenStreetMap Egypt, Natural Earth, Ancient World Mapping Center layers, al-Thurayya (early Islamic places and routes) | CC BY / ODbL / PD / ODbL / CC BY | done |
| `met-open-access/` | The Met, Egyptian Art, public-domain objects: metadata and full images | CC0 | running |
| `cleveland-open-access/` | Cleveland, Egyptian and Ancient Near Eastern Art: 1,069 records, 1,066 images (896 name Egypt) | CC0 | done |
| `museums/aic/` | Art Institute of Chicago, public-domain works from Egypt: metadata only (1,224) | CC0 | done; images refused by their server |
| `museums/walters/` | Walters Art Museum: 3,860 records; `egypt-selection.txt` lists the 1,352 that are Egyptian, Coptic or Islamic-Egyptian | CC0 | metadata done; images refused after 21 |
| `museums/smithsonian/` | Smithsonian Open Access, CC0 records mentioning Egypt, by unit: 11,383 records (Freer and Sackler 631, Natural History anthropology 2,121, Cooper Hewitt 445, American History 2,359, Libraries 5,827) and 1,328 images | CC0 | done |
| `museums/wellcome/` | Wellcome Collection: 1,309 images saved of the 1,327 openly licensed Egypt images found (PDM, CC0, CC BY, CC BY-SA) | per item | done |
| `museums/penn/` | Penn Museum collections data (all departments; filter Egyptian Section) | CC BY 4.0 | done |
| `books-public-domain/archive-org/` | Carter's *Tomb of Tut.ankh.Amen* vols 1 and 2; the *Description de l'Égypte* (Panckoucke, 1821–30); Lepsius *Denkmaeler* Bände 6–12; Prisse d'Avennes; Ibn Iyas, al-Suyuti's *Husn al-muhadara*, Ali Mubarak's *Khitat Tawfiqiyya*, al-Kindi, Ibn Duqmaq | PD; modern Arabic editions read-only | done and running; not OCR'd yet |
| `texts/archives/` | Coptic Scriptorium corpora; papyri.info (DDbDP, HGV, APD, DCLP) | CC BY | done |
| `texts/coptic-dictionary/` | KELLIA / BBAW Coptic Dictionary | CC BY-SA 4.0 | done |
| `texts/hindawi-arabic-ebooks/` | 1,745 Arabic books from the Hindawi Foundation (many Egyptian authors) | CC BY 4.0 | done |
| `hieroglyphs/` | Unicode charts (U+13000–U+1345F) and `Unikemet.txt`; Noto Sans Egyptian Hieroglyphs, Coptic and Meroitic fonts; JSesh `signs_description.xml` and the MdC name table | Unicode / OFL / CC BY / LGPL | done |
| `images/commons/` | Wikimedia Commons sets (*Description de l'Égypte* plates, David Roberts, Prisse d'Avennes, Lepsius); a JSON beside each image gives its licence, author and description | per file, open only (PD, CC0, CC BY, CC BY-SA) | running |
| `datasets/zenodo/` | 45 open research datasets and papers from Zenodo: Middle Kingdom persons and names, the Cairo Geniza (MiDRASH) transcriptions, Heliopolis, Berenike, Wadi Naqqat, the Nile Delta channels, the 1917 census, 3D models and panoramas, and short studies on Coptic, Fatimid and Mamluk subjects; each folder has `_record.json` with DOI and creators | CC BY / CC BY-SA | running |
| `museums/fitzwilliam/` | Fitzwilliam Museum collection data (filter Egyptian Antiquities) | CC0 metadata | done |
| `maps/jacotin-1828/` | the Jacotin map of Egypt (1828), digitised as GIS layers | CC BY-SA 4.0 | done |
| `texts/treebanks/` | Universal Dependencies treebanks for Egyptian and Coptic | CC BY-SA 4.0 / CC BY 4.0 | done |
| `modern/` | World Bank development indicators for Egypt; Transport for Cairo's transit data | CC BY 4.0 | done |
| `modern/law/` | Egyptian constitutions (1923, 1930, 1956, 1958 UAR, 1971, 2012, 2014, 2019), Law 82/2002, the 1952 agrarian reform, the 1956 Suez nationalisation, the 1979 treaty and its approval, the Supreme Constitutional Court law (Manshurat, Avalon, Constitute); Hansard debates of 1882, 1919, 1936 and 1956 | official documents (Art. 141); Hansard read and cite | done |
| `modern/frus/`, `modern/historyatstate/` | 19 FRUS volumes, 1882–1980, as TEI XML; the State Department's visits and travels data | CC0 | done |
| `modern/cia/`, `modern/crs/`, `modern/uk-command-papers/`, `modern/un/`, `modern/census/`, `modern/country-studies/`, `modern/data/` | 13 CIA documents (1947-76), 23 CRS reports (2005-26), British command papers and Cromer's reports (1883-1920), 21 UN resolutions (1956, 1967, 1973), the 1897 and 1907 censuses, *Egypt: A Country Study* (1991), ILO and WHO series | US government, UN official records, pre-1931, CC BY 4.0 | running |
| `modern/fao/`, `modern/sport/`, `modern/elections/`, `modern/books-open-access/`, `modern/articles/` | FAOSTAT crops and livestock; OpenFootball (Egypt under `africa/egypt`); the 2024 presidential results; *The Suez Canal* (Palgrave 2023); a PLOS article on fertility after 2011 | CC BY 4.0, public domain, official | done |
| `images/rijksmuseum/`, `images/awm/`, `images/usgs/` | five Rijksmuseum images (1798–1900); Australian War Memorial photographs and the El Alamein film; USGS satellite images of Cairo and the Nile | public domain | done |
| `maps/pcl/` | 72 maps from the University of Texas library: the series 4085 sheets at 1:100,000 (1940s), the Cairo (1958), Alexandria (1959) and Suez (1942) city plans, Suez Bay (1856), CIA country maps | US government work or before 1931 | done |
| `books-public-domain/archive-org/` (third round) | 106 more items: al-Rafi'i, Ali Mubarak, Shuqayr, Qasim Amin and other women's history, *Taqwim al-Nil* 1916-1936, *al-Lata'if al-musawwara*, *al-Dunya al-musawwara* 1929-30, Max Herz, the *Annales du Service* 1923-1930, and 52 maps (Survey of Egypt 1:25,000 sheets, Cairo and Alexandria plans) | per item (`scripts/countries/egypt-r3-books.json`) | running |
| `books-public-domain/archive-org/` (Arabic, second round) | 56 more items: Ottoman chronicles, al-Tahtawi, Zaydan, al-Ayyubi, al-Rafi'i, Ahmad Shafiq, Amin Sami, al-Hilal and al-Muqtataf up to 1930, al-Manar, the Comité bulletins, Lyons, the 1917 census, Willcocks and others; each item's status (`pd`, `egypt-pd`, `read-only`) is in `scripts/countries/egypt-books.json` | per item | running |
| `places/admin-divisions/` | Egypt's present administrative divisions | CC BY 4.0 | done |
| `books-public-domain/archive-org/` (English) | 29 English books on Egypt after the pharaohs: Lane-Poole, Butler, Mahaffy, Bevan, Muir, O'Leary, Cromer, Milner, Blunt, De Leon, Lane's *Modern Egyptians*, Ibn Khallikan (de Slane), Ibn Battuta (Gibb), Baedeker 1914, Murray, Evelyn-White | PD | done |
| `index/books.sqlite` | full-text index of every OCR'd book in the islam.museum harvest (the 2,175 Egyptology books and the Arabic chronicles of Egypt: al-Maqrizi, Ibn Abd al-Hakam, Ibn Taghribirdi, al-Jabarti and the rest), page by page | built here | built 23 Dec 2026: 1,096 books, 1,989 volumes, 1,184,330 pages (5.9 GB); re-run `scripts/build_index.py` to add newly OCR'd volumes (only changed ones are redone) |

## The Arabic chronicles already OCR'd

These are in the islam.museum harvest (microSD, `islam-museum-harvest/books/`) and in the index; they were not
downloaded again: al-Maqrizi, *al-Khitat* (`geography/khitat-maqrizi`) and *al-Suluk* (`suluk-maqrizi`); Ibn Abd al-Hakam,
*Futuh Misr* (`futuh-misr`); Ibn Taghribirdi, *al-Nujum al-zahira* (`nujum-zahira`); al-Jabarti, *Aja'ib al-athar*
(`tareekh/ajaib-athar-jabarti`).

## Searching the books

```
sqlite3 index/books.sqlite "SELECT v.book_id, v.folder, p.page, snippet(pages_fts,0,'[',']','…',12)
  FROM pages_fts JOIN pages p ON p.rowid = pages_fts.rowid JOIN volumes v USING(vol_id)
  WHERE pages_fts MATCH 'Hatshepsut' LIMIT 20"
```

Book titles and authors are in the `books` table, from the islam.museum harvest register.
A local embedding model (`bge-m3`, Arabic and English) runs in Ollama on port 11435, with its models in
`/Volumes/LaCie/tools/ollama/models`, ready for meaning-based search once the OCR has finished.

## Sources checked but not downloaded

- **Blocked by the site's bot protection (not bypassed):** Art Institute of Chicago images, Walters images, Library of
  Congress (also in Chrome, where Cloudflare's check did not clear) (Matson photographs, maps), Heidelberg University Library (Lepsius online; Bände 1–12 came from the Internet
  Archive instead).
- **Wikimedia Commons** throttles clients that do not identify themselves; the founder approved naming islam.museum
  in the Wikimedia requests (23 December 2026), and only those requests carry the name.
- **Need a free account or API key (the founder's to create):** NYPL Digital Collections, Europeana, DPLA, Biodiversity
  Heritage Library.
- **Not for reuse (non-commercial or no-derivatives), so not downloaded:** British Museum, Brooklyn, Petrie, Ashmolean,
  Fitzwilliam website images, Harvard Art Museums, Gallica images, OpenITI, David Rumsey, ToposText, Duke papyri,
  Griffith Institute, Aga Khan Museum.
- **Open, queued for the next pass:** Getty Museum (SPARQL, CC0), Rijksmuseum (LDES), Museo Egizio photographic
  archive (CC0), Fitzwilliam raw data (CC0 metadata), Nomisma and Ptolemaic
  coins, Perseus and First1KGreek (Herodotus II, Diodorus I, Strabo XVII), Wikisource Arabic dump, OpenEdition (BIFAO),
  MDZ Munich (PD Mark), Qatar Digital Library, HathiTrust public-domain volumes, NASA and Copernicus imagery, ORBIS, DARE.

Gemini's source list of 23 December 2026 (the founder pasted it; at first wrongly credited here to ChatGPT), with each
source's licence claim, was the starting point for this list. ChatGPT's list followed; what was done with each of its entries is in
`sources-chatgpt-1-decisions.md`. The second round (both models' answers to the follow-up prompts) is in
`sources-round-2-decisions.md`, Gemini's third answer is in `sources-round-3-decisions.md`, and ChatGPT's third answer, with the working rule for
20th-century Egyptian photographs and films, is in `sources-round-3-chatgpt-decisions.md`.

**Web sources:** `catalogue/web-sources.jsonl` lists 163 websites, journals, magazines, news sites, blogs and archives
about Egypt, each with its licence (quoted), robots.txt and an action (`harvest` or `link-only`). See
`catalogue/README.md`.
Every source above was checked against its own terms before anything was downloaded.

## Still to do

1. OCR the new books on this drive (French, German and Arabic) with Apple Vision, after the Egyptology OCR on the
   microSD finishes; add them to the index.
2. The queued open sources above.
3. Re-run `scripts/wikidata.py egypt` (it resumes) for the period and subject queries that timed out.
4. Harvest the `harvest` entries of `catalogue/web-sources.jsonl` through their APIs (Museo Egizio, Getty, Trismegistos,
   Mamluk Studies Review, the British Library Flickr set, MDZ, e-rara, E-Pics).
5. The answers to the third follow-up prompts (`followup-prompt-chatgpt-3.md`, `followup-prompt-gemini-3.md`).

## Added late on 23 December 2026

- **Gazetteer** (`index/gazetteer/`, built by `scripts/gazetteer.py egypt`; the output is not in git, the script is):
  - 18,849 places, joined from Wikidata (5,542 settlements, CC0), GeoNames (12,144, CC BY 4.0) and OpenStreetMap
    (3,171, ODbL);
  - 15,440 of them have an Arabic name and 15,014 have coordinates;
  - plus the 27 governorates, 365 districts and 5,716 shiyakhas of openadmindata.org (CC BY 4.0).
  - Village coverage is still incomplete. The census village lists and Ramzi's *Qamus* are asked for in the
    round-4 prompts.
- **Kickoff material for Fable 5.2** (`docs/kickoff/`):
  - the draft prompt;
  - the islam.museum survey;
  - the survey of 35 digital Egypt projects;
  - the ChatGPT concepts prompt (images are to be saved in `docs/kickoff/concepts-chatgpt/`).
- **Recording plan** for the making-of film: `docs/making-of/recording-plan.md`.
- **Round 4:**
  - ChatGPT: 291 files, see `sources-round-4-chatgpt-decisions.md`;
  - Gemini: 103 books and journal volumes, see `sources-round-4-gemini-decisions.md`;
  - next prompts: `followup-prompt-chatgpt-4.md` and `followup-prompt-gemini-4.md`. Their answers go to
    `sources-raw/incoming/`.
- **Round 5 (Gemini):** 67 more items, with the decisions in `sources-round-5-gemini-decisions.md`:
  - *al-Manar* volumes 1–35 (*al-Hilal* and *al-Muqtataf* to 1930 were already held);
  - the Bulaq *Khitat* of Ali Mubarak;
  - Ramzi's *Qamus* of every village;
  - the censuses of 1882–1917;
  - the Mamluk village register, *al-Tuhfa*;
  - the *Société khédiviale de géographie* and the *Institut égyptien* series;
  - and the Commons sets for 1952 and 2011.

- **Round 6 (Gemini, 23 Dec 2026):** `sources-round-6-gemini-decisions.md`: 16 books (Nubia plates, Burckhardt, Herz's Arab Museum catalogues, van Berchem's and Wiet's CIA Égypte, the oases, the 1924 Egyptian Directory, Jabarti's *Muzhir*), a 1914 Munira al-Mahdiyya disc and the 1897 Lumière film from Commons, and the Papyri.info and Coptic SCRIPTORIUM corpora.
- **Round 6 (ChatGPT, 23 Dec 2026):** `sources-round-6-chatgpt-decisions.md`: elevation (Copernicus DEM, all Egypt at 30 m), ESA WorldCover land cover, Natural Earth, the OpenStreetMap extract, 39 CC BY 3D-scan archives of Egyptian stone vessels, 11 sound recordings and 4 maps.
