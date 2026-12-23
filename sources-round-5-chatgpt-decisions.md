# ChatGPT's answer to `followup-prompt-chatgpt-4.md` (23 December 2026)

Saved as `sources-raw/chatgpt-5-egypt-catalogue.jsonl` (330 entries) and
`sources-raw/chatgpt-5-egypt-reuse-direct.jsonl` (116 entries). Every direct-reuse entry is also in the catalogue.

## Downloaded: 110 of 111 items (the minbar.su article W3116436449 failed after six tries) (`scripts/countries/egypt-r5-files.json`, log `logs/files-chatgpt5.log`)

I checked every licence myself before downloading:

- **PubMed Central, 72 articles.** Each article's own licence file on the PMC Open Access bucket
  (`license_code`) says CC BY. The subjects range from heritage science (Mamluk minarets, Abydos wood, a 26th-dynasty
  coffin, Ptolemaic faience, ancient genomes, the Thera eruption and Ahmose) to Egypt today (the Nile Delta, Cairo's
  air, health, climate, farming).
- **Eleven open-journal articles.** OpenAlex reports CC BY for each. They cover the Kipchak language in Mamluk Egypt,
  bimaristans, the Jews of Fatimid Egypt, the Coptic church at Qubbet el-Hawa, and others.
- **Seven DTIC theses and studies:** US federal works (17 USC 105), by serving US officers.
- **UN Security Council resolutions 106 and 107 (1955).** Both are pages of one compilation, which is downloaded
  once.
- **Data:**
  - 16 World Bank indicators for Egypt (CC BY 4.0);
  - UNHCR refugee figures (CC BY 4.0);
  - the WorldPop 2020 population grid (CC BY 4.0);
  - OpenAlex lists of Egyptian institutions and works by year (CC0);
  - the HDX administrative boundaries in GeoJSON (CC BY 3.0 IGO). The shapefile and geodatabase copies are skipped
    as duplicates.
  - the geoBoundaries district boundaries (CC BY 3.0 IGO, from its API).
- **A Sentinel-2 scene of Cairo** (23 December 2026; Copernicus open data).
- **The Abnub district cadastral sheet of 1905** (Survey of Egypt, Library of Congress; public domain).
- ***The Unwound Yarn*** (Edizioni Ca' Foscari, CC BY 4.0).
- ***The Countless Egyptian Villages as Yet Unreached by Missionary Effort*** (1900; public domain).

## Not downloaded

- **Already held:** the WHO life-expectancy series and the 1917 census, volume 2.
- **Read and cite, 214 entries.** These stay in the catalogue file as leads:
  - 85 Egyptian Knowledge Bank articles and 22 UCLA Encyclopedia of Egyptology articles. Each is marked CC BY by
    journal, but not checked article by article. Round 5 asks ChatGPT to check them one by one.
  - 55 further OpenAlex articles that it did not verify.
  - 13 DTIC items, mostly marked "mixed".
  - six Egyptian 78 rpm discs from the Great 78 Project. They have no rights statement, so they are link-only.
  - three early Egyptian films on elCinema. These are only film pages, with no copies.
  - the Egyptian government portals (CAPMAS, Planning, Central Bank, Survey Authority).
  - ETH E-Pics and the Nationaal Archief, where rights are per item.
  - FAOSTAT, UNICEF, UN-Habitat and UNESCO UIS.
  - *Conflicted Antiquities*.
  - the 1920 and 1932 Survey of Egypt place-name lists.
- **The censuses of 1882 and 1907.** ChatGPT marked them NC-ND because of the uploader's tag. They were already
  downloaded as public domain, for the reason given in `sources-round-5-gemini-decisions.md`.
- **The 1927 census** is only a library record (CiNii). Round 5 asks for an open copy.

## Next prompts

`followup-prompt-gemini-5.md` and `followup-prompt-chatgpt-5.md` ask, both in JSONL, for:
- the 1927 census;
- Nubia before the dams;
- Creswell 1919;
- the Comité bulletins;
- the provincial histories still missing;
- salnames and sijillat;
- sound and film whose public domain is certain;
- per-article licence checks for EKB and the UCLA Encyclopedia;
- open 3D models, sound and film;
- elevation and land data;
- the historical map series.
