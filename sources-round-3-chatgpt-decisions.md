# ChatGPT's answer to `followup-prompt-chatgpt-2.md` (23 December 2026)

ChatGPT sent two files, kept as given in `sources-raw/`:

- `chatgpt-3-egypt-catalogue.jsonl`: 149 entries;
- `chatgpt-3-egypt-reuse-direct.jsonl`: 70 entries, all marked reusable and given with direct file URLs.

## Downloaded (`scripts/countries/egypt-r3-files.json`, log `logs/files-chatgpt3.log`): 67 files

- **`modern/cia/`:** 13 CIA documents (1947–1976), Internet Archive mirrors of the CIA Reading Room. They are US
  government works, and the CIA's site policy says its information "is in the public domain". The federal text only
  is reusable; attached press clippings and other third-party material are not.
- **`modern/crs/`:** 23 Congressional Research Service reports on Egypt (2005–2026), from EveryCRSReport. They are
  US government works (17 USC 105), and each report says it "may be reproduced and distributed in its entirety".
- **`modern/uk-command-papers/`:**
  - Cromer's 1895 report;
  - the annual reports for 1901, 1905 and 1909;
  - the High Commissioner's reports for 1914–1919;
  - the 1883 cholera correspondence;
  - the 1898 and 1901 "Egypt No. 3" papers.

  All were published before 1931.
- **`modern/un/`:** 21 Security Council and General Assembly resolutions on Suez (1956), the June war (1967) and the
  October war (1973), taken from the UN Digital Library, which asks for a 5-second crawl delay (now honoured by
  `files.py` for that host). The UN "will not seek copyright" on its official records (ST/AI/189/Add.9/Rev.2). Two
  further resolutions are only on documents.un.org, whose robots.txt disallows `/api`, so they were not fetched.
- **`modern/census/`:** the 1897 and 1907 censuses of Egypt, in Arabic.
- **`modern/country-studies/`:** *Egypt: A Country Study* (1991).
- **`modern/data/`:** ILOSTAT unemployment (CC BY 4.0) and WHO life expectancy (CC BY 4.0 with WHO's terms).

## Catalogued, not downloaded (73 entries added to `catalogue/web-sources.jsonl`, prefixed `chatgpt-`)

- **NARA and Universal Newsreel films of Egypt, 1943–1967:** Suez 1956, Nasser's nationalisation speech, the Aswan
  dam, the 1958 union with Syria, the June war. NARA's catalogue marks them "Use: Restricted – Possibly", because of
  possible third-party rights, even though Universal gave its copyright to the US government. They stay link-only
  until the founder decides; Internet Archive mirrors exist for most of them.
- **The Army area handbooks of 1964, 1976 and 1983:** US government works, but the Internet Archive copies are
  lending-only.
- **The State Department's *Background Notes* (1995–2012):** 2009-2017.state.gov refuses scripts (HTTP 403).
- **V-Dem v16:** CC BY-SA 4.0, but its download form is to be filled in by hand.
- **DVIDS:** needs a login for full-resolution files.
- **Not open or not verified:** the World Values Survey, Afrobarometer, Arab Barometer, UN Comtrade, UNHCR, IOM
  (NC-ND), Our World in Data and OpenStreetMap (mixed per item), the White House recordings of Nixon's 1974 visit,
  the Milner Mission report (only at the Qatar Digital Library, whose terms are unverified), and the UNESCO Nubia
  documents (UNESCO's terms forbid automated harvesting).
- **Historic Hansard:** ChatGPT showed that the Open Parliament Licence v3.0 covers it. The four saved debates may
  therefore be reused with the credit line "Contains Parliamentary information licensed under the Open Parliament
  Licence v3.0". The OPL is not yet on islam.museum's licence whitelist (`schema/enums/licenses.yaml`); adding it is a
  decision to record when the repository work starts.
- **PCL series 4085:** all 47 sheets were audited. The 1948–49 sheets marked "British Crown Copyright Reserved" need a
  US check before they are republished: the Crown term ended in the UK in 1998–99, after the 1996 restoration date.
  The 1941–43 sheets are clear.
- **EveryPolitician:** its data has no explicit licence, so it stays out.

## The rule for 20th-century Egyptian photographs and films

ChatGPT read the Arabic text of Law 354/1954 (Arts. 20–22) and Law 82/2002 (Arts. 160–166 and 177), together with
17 USC 104A and the Commons template PD-Egypt. Gemini's account of the 2002 law agrees with it: photographs now
have the ordinary life-plus-50 term, and there is no longer a special 15-year term. ChatGPT's reading is fuller, so
it is the working rule. This rule is a defensible reading of the law, not legal advice; take local advice before
relying on it in bulk.

1. **Old law (354/1954, Art. 20).** Only non-creative photographs and films, those that merely record a scene
   mechanically, had 15 years from first publication. Creative works had life plus 50; works owned by legal persons
   and anonymous works had 50 years from publication.
2. **New law (82/2002).** Life plus 50 (Art. 160); 50 years for collective works held by a legal person (Art. 162)
   and for anonymous works (Art. 163); 25 years for applied art (Art. 164). The Arabic text counts from the first
   publication or first making available, "whichever is later" (أيهما أبعد).
3. **No revival.** Commons and the transitional provisions treat terms that had already expired as staying expired.
   This is a reasonable reading, not a court ruling.
4. **In the US**, a work that was in the public domain in Egypt on 1 January 1996 was not restored by the URAA.

**Working screens, as of 2026:**

- **Published anywhere before 1931:** public domain in both countries.
- **Egyptian legal-person or anonymous works published by 1945:** expired in Egypt before 1996, so not restored in
  the US. Public domain in both countries.
- **Creative works whose last author died by 1945:** the same.
- **Documented non-creative, mechanical photographs first published in Egypt by 1980:** public domain in Egypt;
  their US status needs review.
- **Everything else up to 1975 (legal-person or anonymous) or author died by 1975:** `egypt-pd`, which means public
  domain in Egypt, US status unchecked, read and cite.

Two more points to check before using a work: portraits (Art. 178) and moral rights (Art. 143) still apply, and
Art. 183 bears on commercial use of public-domain works.

**How this affects what is held:**

- **`egypt-pd` items already downloaded** (Egyptian government and Automobile Club maps of the 1940s–60s, al-Rafi'i,
  Amin Sami) stay `egypt-pd`.
- **Egyptian government maps and publications of 1945 or earlier** can be treated as public domain in both
  countries.
