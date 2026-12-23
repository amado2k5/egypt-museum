# Third round of sources (23 December 2026): Gemini's answer to `followup-prompt-gemini-2.md`

Every Internet Archive item was checked through its metadata (date, files, sizes, restrictions, licence field). The
rules are the same as in rounds 1 and 2. I also searched the Archive myself for the gaps Gemini could not fill, and
those searches found more than Gemini did.

## Downloaded (`scripts/countries/egypt-r3-books.json`, also added to `egypt-books.json`; log `logs/books-gemini3.log`)

**From Gemini's list:**
- **al-Rafi'i:** *Muhammad Farid*; *Fi a'qab al-thawra al-Misriyya* (3 parts, 1947–51); *Muqaddimat thawrat 23
  Yuliyu*; *Misr wa-al-Sudan fi awa'il ahd al-ihtilal*. All `egypt-pd` (he died in 1966).
- **Ali Mubarak:** *Alam al-Din*, volumes 1–3 (Alexandria 1299/1882).
- **Na'um Shuqayr:** *Tarikh Sina* (Cairo 1916, George Washington University's copy); *Tarikh al-Sudan* in Abu Salim's
  modern edition (read-only).
- **Women's history:**
  - Qasim Amin, *Tahrir al-mar'a* and *al-Mar'a al-jadida*;
  - Malak Hifni Nasif, *al-Nisa'iyyat*;
  - Nabawiyya Musa, *Tarikhi bi-qalami* (`egypt-pd`; the edition is not stated);
  - Zaynab Fawwaz, *al-Durr al-manthur* (Bulaq 1895). The uploader tagged it CC BY-NC-ND, a tag that cannot bind an
    1895 work.
- **Illustrated weeklies:** *al-Lata'if al-musawwara* (1917, part 2, and issue 117); *al-Musawwar* no. 176 (1928);
  *al-Dunya al-musawwara* (only the 1929–1930 issues, filtered by file name).
- **Comité bulletins:** exercices 1889–90 and 1904–05. in.gov.ignca.14384 is the same exercice as dli.ministry.11316,
  so it was left out.
- **Max Herz:** *La mosquée du sultan Hassan* (1899).
- **The Nile and Nubia:** Lyons, *Physiography of the River Nile* (1906); Garstin, *Report upon the Basin of the Upper
  Nile* (1904); *The Archaeological Survey of Nubia*, report for 1907–08, vol. 2 plates (1910).
- **Muhammad Awad Muhammad:** *al-Sudan al-shamali* (`egypt-pd`; he died in 1972); *Nahr al-Nil* in a modern edition
  (read-only).

**Found by my own searches:**
- **Amin Sami, *Taqwim al-Nil*:** six scans of the 1916–1928 volumes and part 3 (1936), all Bibliotheca Alexandrina
  uploads of the original prints. These are `egypt-pd` (he died in 1941). I took the Bibliotheca Alexandrina copies
  because the work is in the public domain; for modern books, their uploads are still avoided.
- **Aisha al-Taymuriyya:** *Diwan hilyat al-tiraz* (1303/1886).
- **Max Herz:**
  - *Catalogue sommaire* (1895);
  - *Catalogue of the National Museum of Arab Art* (1896);
  - *Catalogue raisonné* (1906);
  - *A Descriptive Catalogue* (1907);
  - *La mosquée el-Rifaï* (1911);
  - *Die Baugruppe des Sultans Qalaun* (1919).
- **John Ball:** *West-Central Sinai* (1916) and *The First or Aswan Cataract* (1907).
- ***Annales du Service des Antiquités de l'Égypte*:** volumes 23–30 (1923–1930) and the index to volumes 21–30
  (1931, `egypt-pd`).
- **52 maps:**
  - 27 Survey of Egypt 1:25,000 sheets (1929–1959) from McGill;
  - 25 maps from the University of Alberta's map collection: Egypt in 1797, 1801 and 1811; Cairo in 1920, 1949 and
    1958–59; Alexandria in 1951; Luxor in 1958; Giza in 1940; road maps of 1954–1967; War Office sheets of 1927–1943;
    the US Army's 1942 Suez sheet; the CIA's 1971 map.
- **How the maps are classed:**
  - Egyptian government and Automobile Club maps up to 1975 are `egypt-pd` (legal-person works, 50 years);
  - British War Office sheets are Crown copyright, which has expired;
  - left out: the Soviet map of 1965, the German maps of 1942, an Israeli map of 1972, a Munich map of 1970, and
    undated or unclear maps.

## Not downloaded (the link-only ones are in `catalogue/link-only-from-triage.jsonl`)

- **Persée, the complete Comité run (41 fascicules, 1882–1946):** Persée's robots.txt disallows all automated
  access. It is listed so that a person can download it by hand.
- **Heidelberg, the Archaeological Survey of Nubia bulletins and reports:** the site has a bot check, which is never
  bypassed.
- **HathiTrust:** Weigall, *Lower Nubia* (1907), has no whole-book download for non-members, and the 1917 census,
  volume 1, is limited to US access.
- **The 1928 *Atlas of Egypt* (Gallica, through MERC Egypt):** the BnF charges for commercial reuse of its scans. It
  is listed, and the terms are to be settled.
- **The 1914 *Atlas of Egypt* sheets and the 1924 *Map of Cairo showing Mohammedan Monuments*:** the Internet Archive
  copies are David Rumsey's (CC BY-NC-SA). A non-NC copy is still needed.
- **OpenITI's text of al-Rafi'i's *Mudhakkirati*:** CC BY-NC-SA. A print scan is still to be found.
- **Modern copyrighted studies and translations:** the 1986 Arabic translation of the *Qanunname-i Misr*, Salwa Milad's
  *al-Watha'iq al-Uthmaniyya* (2001), and Barkan's *Kanunlar* (1943; Barkan died in 1979).
- **Duplicates:** the second copy of Nabawiyya Musa; the other two Shuqayr editions; the Nawabigh copy of
  *Muhammad Farid*; and `old-books-01`, which has no PDFs.

## Points Gemini settled or left open

- **Ahmed Fakhry died on 7 June 1973** (DAI Cairo exhibition). His works are therefore `egypt-pd`. They are
  lending-only on the Internet Archive.
- **The death year of Abu al-Futuh Radwan is still unknown**, so his history of the Bulaq press stays out.
- **The al-Damurdashi scan `0841p.d.f777`:** its edition has to be read from the title page in the PDF.
- **Gemini's account of Egyptian law on photographs** (Law 82/2002 gives photographs life plus 50 years, and
  anonymous works 50 years from publication) is not yet checked. ChatGPT was asked the same question, and the two
  answers will be compared before any 20th-century Egyptian photograph is used.
- **Still missing:** the *Majmu'at al-qawanin* run, open scans of Ottoman court registers, the 1951 *Index to
  Mohammedan Monuments*, the Firth reports for 1908–1911, and Creswell's *Brief Chronology* (BIFAO 16, 1919).
