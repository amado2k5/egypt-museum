# Gemini's answer to `followup-prompt-gemini-4.md` (23 December 2026)

Saved as `sources-raw/gemini-4-egypt.jsonl` (30 entries). As before, I followed each lead to the whole series on the
Internet Archive.

## Downloaded (`scripts/countries/egypt-r5-books.json`, log `logs/books-gemini5.log`): 67 items

- **Periodicals.** Gemini found the Internet Archive aggregations; only the files dated to 1930 are taken, chosen by
  a regex on the file names.
  - ***al-Hilal*, 1892–1930:** 39 annual files, about 3.4 GB.
  - ***al-Muqtataf*, 1876–1930:** 55 annual files, about 4.8 GB. It was published in Beirut until 1884 and in Cairo
    from 1885.
  - ***al-Manar*, volumes 1–35 (McGill):** volumes 1–30 (to 1930) are `pd`; volumes 31–35 are `egypt-pd`, since
    Rashid Rida died in 1935.
- **Places and villages:**
  - **Ali Mubarak, *al-Khitat al-Tawfiqiyya al-Jadida*:** six Bibliotheca Alexandrina scans of the Bulaq first
    edition (1887–1888), plus volume 4, already held. The GEBO reprint of volume 1 is also taken, as `read-only`.
  - **Muhammad Ramzi, *al-Qamus al-Jughrafi li-l-Bilad al-Misriyya*:** five parts, the GEBO 1994 reprint. Ramzi died
    in 1945, so it is `egypt-pd`. It covers every village of Egypt, with its history and its older names, and is the
    key source for the village layer of the gazetteer.
  - **The censuses of 1882, 1897, 1907 and 1917 (volume 2).**
    - Two Internet Archive uploads carry an uploader's CC BY-NC-ND tag (the 1907 census, and *al-Tuhfa* below). Both
      are public-domain works of 1898 and 1909, and the 1907 census is also an official publication. Scanning a
      public-domain page adds no new authorship, so the tag cannot restrict them. The decision is noted on the record.
  - **Ibn al-Ji'an, *al-Tuhfa al-Saniyya* (1898):** the Mamluk register of Egypt's villages.
  - **Ibn Duqmaq, *al-Intisar*, part 4 (Bulaq 1893).**
  - **al-Nabulusi, *Tarikh al-Fayyum wa-Biladih* (1898).**
  - **Na'um Shuqayr, *Tarikh Sina'*:** `egypt-pd`, since Shuqayr died in 1922.
- **Ottoman and Mamluk chronicles:** Ibn Iyas, *Bada'i' al-Zuhur*, volume 1 (`read-only`; the edition is not stated).
  Al-Damurdashi was already held.
- ***Bulletin de la Société khédiviale de géographie*, 1878–1907:** 10 items.
- ***Mémoires présentés à l'Institut égyptien*:** six items (1889–1916), including Jondet on the submerged ports of
  Pharos (1916).

## Wikimedia Commons sets added (`logs/commons3.log`)

- **Category: Egyptian Revolution of 2011,** with its first-level subcategories, at most 600 files.
- **Category: 1952 Egyptian revolution.**

Only CC0, public domain, CC BY and CC BY-SA files are kept, as for every Commons set. The file titles are screened
afterwards against the museum's block list.

## Catalogued, not downloaded

- **Hindawi:** marked `harvest`, title by title. Only titles whose text is in the public domain are taken; titles by
  modern authors are read and cited only.
- **AUC Knowledge Fountain:** metadata only, and a thesis only where its own record is CC BY or CC BY-SA.
- **Link-only:**
  - Marefa: its licence is unverified, and it is a tertiary source.
  - The AMAR Foundation: all rights reserved, but the best place to send visitors to hear early Egyptian music.
  - The late-1920s Cairo travel film: its date is unknown and PeriscopeFilm claims a licence.
  - al-Matabi' al-Amiriyya: the full archive needs a subscription.
- **Already decided:** OpenITI is NC (link-only), Arabic Wikisource is already catalogued, and *al-Lata'if* 1917
  part 2 is already held.
- **Gemini's correction:** *al-Risala* began in 1933, so no issue of it falls before 1931. It is right.

## Still open

- The 1927 census, Firth's Nubia reports for 1908–1911, Creswell's 1919 *Chronology*, and the Comité bulletins after
  1915.
- Open copies of the court registers (sijillat), the salnames and Shaw's 1962 book.
- Any early Egyptian 78 rpm record or film that is reliably in the public domain.
