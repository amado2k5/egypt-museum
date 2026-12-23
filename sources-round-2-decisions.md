# Second round of sources (23 December 2026): what was done with each entry

The founder pasted the answers that Gemini and ChatGPT gave to the first follow-up prompts (`followup-prompt-gemini.md`
and `followup-prompt-chatgpt.md`). Every Internet Archive item was checked through its metadata API: date, files,
size, and whether it is restricted to lending. Every other licence was read on its own page. The rule was the same as
before: download what is public domain (in the US, or in Egypt by the author's death or as a work of a legal
person), official documents under Law 82/2002 Art. 141, CC0, CC BY and CC BY-SA, plus modern editions of pre-modern
texts as read-only. NC and ND items and fully copyrighted modern works are listed and not downloaded.

## Gemini (Arabic and Egyptian sources, 95 entries)

**Downloaded with `scripts/books.py egypt` (56 Internet Archive items, now in `scripts/countries/egypt-books.json`):**

- **Ottoman chronicles and biographical dictionaries:**
  - al-Ishaqi (1892 print);
  - al-Damurdashi, Ibn Zunbul and Ibn Abi al-Surur (modern editions: read-only);
  - al-Sha'rani (two editions);
  - al-Muhibbi (all four volumes, plus volume 4 of the 1868 print);
  - al-Muradi;
  - Ibn al-Imad (1986 edition: read-only).
- **The nineteenth century and the national movement:**
  - al-Tahtawi, *Takhlis al-ibriz* (two scans) and *Manahij al-albab*;
  - Zaydan, *Tarikh Misr al-hadith*, volumes 1 and 2, and *Tarikh al-tamaddun al-Islami*;
  - Muhammad Sabri (1926);
  - al-Ayyubi on Khedive Isma'il, volumes 1 and 2 (1923);
  - Muhammad Farid;
  - Mustafa Kamil;
  - al-Rafi'i: *al-Haraka al-qawmiyya*, volume 1 (1929) and volume 2, *Asr Muhammad Ali* (1930), *Asr Isma'il*,
    *al-Thawra al-Urabiyya*, *Mustafa Kamil*, *Thawrat 1919* and the ancient-Egypt volume;
  - Ahmad Shafiq's memoirs;
  - Amin Sami: *Taqwim al-Nil*, volume 1, part 3, and the *Mulhaq*.

  The al-Rafi'i books after 1930, Shafiq and Amin Sami are marked `egypt-pd`: public domain in Egypt; US status not
  checked; read and cite.
- **Periodicals:**
  - al-Hilal and al-Muqtataf, the volumes up to 1930 only (the downloader now filters files by name);
  - al-Manar, 1898–1935 (Rida died in 1935);
  - *al-Waqa'i' al-Misriyya*, January 1895;
  - *al-Ahram* issue 1 (1876);
  - *Ruz al-Yusuf* issue 1 (1925).
- **Monuments, land and water:**
  - six *Comité de conservation des monuments de l'art arabe* bulletins (1897–1914; two duplicate scans left out);
  - Lyons, *The Cadastral Survey of Egypt* (1908);
  - the 1917 census, volume 2;
  - Willcocks, *Egyptian Irrigation* (1889, and 1913 volumes 1 and 2);
  - Toussoun, *Mémoire sur l'histoire du Nil* (MIE 8, 1925).
- **Communities and regions:** Blackman, *The Fellahin of Upper Egypt* (1927); Butcher, *The Story of the Church of
  Egypt*, volume 1 (1897); Breccia, *Alexandrea ad Aegyptum* (1914); Burckhardt, *Travels in Nubia* (1819); Beadnell
  on Kharga (1909).
- **Music:** the 1932 Cairo Congress of Arab Music volume (a Ministry of Education publication: `egypt-pd`).

**Downloaded with `scripts/official_docs.py`, from Manshurat** (it asks for a 10-second crawl delay, which was kept):

- Law 82/2002;
- the constitutions of 1923, 1930, 1956, 1971 and 2014;
- the 2012 constitution in Arabic, from the Constitute Project;
- the 1979 treaty text, from Yale's Avalon Project;
- the Commons and Lords debates on the 1936 treaty.

**Not downloaded:**

- **Already held:** Tafsir al-Manar (in the islam.museum harvest register).
- **Not about Egypt:** Evliya Çelebi's 1834 and 1846 English volume 1 (the Egypt journey is in volume 10).
- **Off topic, or duplicates of what we hold:**
  - Rashid Rida's collected prints (9.9 GB, mostly religious);
  - *Kashf al-ghumma* (fiqh);
  - the second Ibn Zunbul and al-Muradi scans;
  - the remaining copies of al-Rafi'i.
- **In copyright and fully modern:**
  - Abd al-Wadud Yusuf on the *sijillat* (1972);
  - Abu al-Futuh Radwan on the Bulaq press (1953);
  - Victor Sahhab;
  - al-Risala 1947;
  - al-Siyasa al-usbu'iyya 1931, tagged Lebanon;
  - al-Ahram 1979;
  - al-Hilal and al-Muqtataf after 1930;
  - Fargeon (date and author's death not established).
- **Lending only:** Landau, Kamil, Forster (1974 edition) and Fakhry.
- **NC or permission needed:**
  - the David Rumsey copy of the 1924 *Cairo showing Mohammedan Monuments* map (CC BY-NC-SA);
  - Manar al-Athar;
  - Archnet;
  - the AUC collections (Creswell, the Nubia survey, the 1950 *al-Ahram* issue): AUC asks for a permission request;
  - Creswell's negatives at the Ashmolean;
  - Harvard's Fine Arts Library photographs.
- **Not a source to download:** Noor Book and al-Maktaba al-Shamela, the alsharekh archive (it relies on Berne
  Art. 10), catalogue records (NLI, WIPO Lex, data.bnf), and the Court of Cassation portal (no bulk access).
- **Needs an account (the founder's to create):** USGS EarthExplorer for CORONA frames. SpaceFromSpace is only a
  mirror.
- **Gaps that Gemini itself reported:** the 1951 *Index to Mohammedan Monuments*, the parliamentary minutes, and the
  CAPMAS census PDFs.

## ChatGPT (modern Egypt, 80 entries)

**Downloaded with `scripts/files.py egypt`** (114 files, now in `scripts/countries/egypt-files.json`). Licences were
checked on 23 December 2026:

- **FRUS (`modern/frus/`):** 19 volumes as TEI XML, CC0 (LICENSE.md read): 1882, 1914 Supplement, 1919 II, 1922 II,
  1936 III, the Cairo and Tehran conferences of 1943, 1945 VIII, 1952–54 IX part 2, 1955–57 XV, XVI and XVII, 1958–60
  XIII, 1961–63 XVII, 1964–68 XIX, 1969–76 XXIII, XXV and XXVI, 1977–80 VIII and IX (2nd edition).
- **HistoryAtState (`modern/historyatstate/`):** the visits and travels repositories, CC0.
- **`modern/fao/`:** FAOSTAT crops and livestock, the whole normalised file, CC BY 4.0.
- **`modern/books-open-access/`:** *The Suez Canal: Past Lessons and Future Challenges* (Palgrave, 2023), CC BY 4.0.
- **`modern/articles/`:** the PLOS ONE article on fertility before and after 2011, CC BY 4.0. The obesity, hepatitis and
  Karama articles were not taken: they are of little use to a museum.
- **`modern/sport/`:** OpenFootball's world repository (public domain; Egypt is under `africa/egypt`).
- **`images/rijksmuseum/`:** five images, Public Domain Mark (the JSON-LD was read for each): the Battle of the
  Pyramids, the Suez Canal opening in 1869, the Pharos fort in 1882, Lekegian and Zangaki.
- **`images/awm/`:** three photographs (Mena camp, Gezira hospital, nursing sisters) and the El Alamein film, each
  marked "Copyright expired – public domain" on its item page.
- **`images/usgs/`:** Cairo in 1987 and 2014 and *Life along the Nile*, all public domain.
- **`maps/pcl/`:** 72 maps from the University of Texas Perry-Castañeda Library:
  - every Egypt sheet of series 4085 at 1:100,000;
  - the Cairo (1958), Alexandria (1959) and Suez (1942) city plans;
  - Suez Bay in 1856;
  - the Cambridge atlas map of 1912;
  - the CIA country maps of 1972–1997;
  - Sinai and the Strait of Tiran.

  The library's FAQ says no permission is needed, and the site has no robots.txt.

**Downloaded with `scripts/official_docs.py`:**

- **Manshurat:** the 1952 agrarian reform law, the 1956 Suez Canal Company nationalisation, the 1958 UAR provisional
  constitution and the 1979 treaty approval.
- **Saved as Manshurat pages that carry the text in HTML, not as PDFs:** the 2019 amended constitution and the 1979
  Supreme Constitutional Court law.
- **Historic Hansard:** the 1882 trial of Arabi Pasha, the 1919 Lords debate and the 1956 debate on the Aswan High
  Dam. These are read and cite: the reuse status of the transcriptions is not settled.
- **The National Election Authority:** the two result pages of the 2024 presidential election (Art. 141).

**Not downloaded:**

- **Read and cite (publisher-permitted reading, copyrighted):** the UC Press books (Mitchell, Kuhnke, Beinin, Booth,
  Vitalis, Hoodfar, Ghannam, Armbrust, Taher).
- **NC or ND:** *Togo Mizrahi* (CC BY-NC-SA), Volait (CC BY-NC-ND) and the Open Book Publishers chapter (CC BY-NC).
- **Account or unverified:** DVIDS and EveryPolitician (licence not established).
- **Not taken:** the samples of the Official Gazette and *al-Waqa'i'* of 2023–2024 (single modern administrative
  issues), the 2013 Committee of Fifty minutes (status uncertain), the World Bank databases 40, 12, 14 and 16 (to be
  taken with the WDI method in a later pass), and the NASA image search (a per-item check is needed).

## Next

The second follow-up prompts, `followup-prompt-chatgpt-2.md` and `followup-prompt-gemini-2.md`, were sent to the
founder on 23 December 2026.
