# Gemini's answer to `followup-prompt-gemini-3.md` (23 December 2026)

The founder saved Gemini's answer as a JSON file of 24 entries (`sources-raw/gemini-3-arabic-web.json`). The answer
was short, but several of its entries pointed to whole series on the Internet Archive. I searched the Archive for
those series and took all of them that are public domain.

## Downloaded (`scripts/countries/egypt-r4-books.json`, log `logs/books-gemini4.log`): 103 items

- ***Annales du Service des Antiquités de l'Égypte*, volumes 1–22 (1900–1922)** and an index volume. With round 3,
  the run is now complete to 1930.
- ***Journal of Egyptian Archaeology*, volumes 1–16 (1914–1930)**, from the Digital Library of India uploads. The copy
  catalogued as 1915 may be volume 1 or volume 2.
- ***Patrologia Orientalis*, 21 volumes (1903–1930).** They include the *History of the Patriarchs of the Coptic
  Church of Alexandria* (Evetts) and the Arabic Synaxarium (Basset). The two Beth Mardutho copies of the *History of
  the Patriarchs* (volumes I–IV) were also taken.
- **Abu Salih (Abu al-Makarim), *The Churches and Monasteries of Egypt* (Evetts, 1895):** the Toronto copy, and the
  Cornell copy, which includes the Arabic text.
- **Ibrahim-Hilmy, *The Literature of Egypt and the Soudan* (1886–87):** the classic bibliography of books on Egypt.
- ***Bulletin de l'Institut égyptien* / *d'Égypte*:**
  - **1901, 1905, and volumes 8–12 (1926–1930):** `pd`.
  - **Volumes 13–27 (1931–1945):** `egypt-pd`. The Institut d'Égypte is a legal person, so by the working rule these
    volumes are also public domain in the US.
  - **Volumes 28–40 (1946–1964):** `egypt-pd`.

## Not downloaded

- **Arabic Wikisource:** the al-Jabarti PDF was not taken, because al-Jabarti is already held and OCR'd. Single poems
  by Shawqi and Hafiz Ibrahim were not taken either. Instead, Arabic Wikisource as a whole goes into the catalogue as
  a source to harvest through its API, by author.
- **The two Arabic journals Gemini found in DOAJ:** the *Journal of the General Union of Arab Archaeologists* and the
  Fayoum University journal of Islamic coins. Both are CC BY-NC, so they are link-only.
- ***Adab al-Rafidayn* (Mosul):** CC BY, but it is about Iraq, not Egypt.
- **The 1959 reprint of the *History of the Patriarchs*:** lending-only. The 1904–1915 originals were taken instead.
- **Not answered by Gemini:** the pre-1931 Arabic periodicals, Arabic sites with open licences, 78 rpm recordings,
  films, Ottoman almanacs and court registers, the Firth Nubia reports, and Creswell's *Chronology*. These questions
  stay open.
