# ChatGPT's answer to `followup-prompt-chatgpt-3.md` (23 December 2026)

ChatGPT sent two files, copied to `sources-raw/chatgpt-4-egypt-catalogue.jsonl` (345 entries) and
`sources-raw/chatgpt-4-egypt-reuse-direct.jsonl` (291 entries).

## Downloaded: all 291 items in the reuse file

Download lists: `scripts/countries/egypt-r4b-files.json`, with the UN papers in `egypt-r4un-files.json`, fetched by
`scripts/un_docs.sh`. The logs are `logs/files-chatgpt4.log` and `logs/un-docs-4.log`.

- **130 CC BY articles from PubMed Central.** These are mostly about Egypt today: health, heritage buildings and
  society. Before listing them, I checked each article's licence against PMC's own `license_code` metadata, and
  every one is CC BY. They are in `articles/pmc/`.
- **NASA (49):** astronaut and satellite photographs of the Nile and Egypt. US government works. In `images/nasa/`.
- **Getty Museum (20, CC0)** and **Museo Egizio, Turin (19, CC0):** object images. In `images/getty/` and
  `images/museo-egizio/`.
- **NOAA GHCN (23 stations, CC0):** Egypt's daily weather records. In `datasets/noaa-ghcn/`.
- **UN Security Council and General Assembly papers (28).** In `modern/un/`.
- **UK National Archives transcripts (9, OGL v3.0).** In `modern/uk-national-archives/`.
- **US government reports (5):** USAID, GAO and DTIC, in `modern/documents/`, plus 3 articles from CC BY journals.
- **5 CC BY books and theses** (Federico II University Press, Figshare). In `books-open/`.

Three Getty images broke off mid-download; a re-run of `files.py egypt-r4b` resumes them.

The titles were screened against the museum's block list. The two matches were false: the goddess Isis-Aphrodite,
and "isis" inside "crisis".

## Not downloaded (catalogue only), and asked again in `followup-prompt-chatgpt-4.md`

- **19 DTIC reports marked "mixed":** each one's distribution statement and author status are to be checked. One
  of them, ADA427091 on Islamist movements, is left out under the museum's hard block.
- **UN S/RES/106 and 107 (1955):** only inside a compilation.
- **The TNA PREM Suez papers.**
- **The USAID film (NARA NAID 46717).**
- **The UCLA Encyclopedia of Egyptology:** its current author agreement is CC BY, but no per-article list has been
  made yet.
- **Four CC BY journals in DOAJ:** no article endpoint has been verified yet.
- **ETH E-Pics and the Nationaal Archief:** no tested filter for open items yet.
- **CAPMAS:** no open licence found.
- **The early Egyptian films and the 78 rpm discs:** no copy has been found that is dated and in the public domain.
- **8 MDZ books:** non-commercial or no-derivatives, so they stay link-only.
- **Digital Giza, UCL Digital Egypt, the Theban Mapping Project and Claremont:** free to read, not to reuse.
