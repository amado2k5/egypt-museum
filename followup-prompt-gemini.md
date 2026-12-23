I am building a free, non-commercial digital museum of the whole history of Egypt (egypt.islam.museum, part of
islam.museum). Its first version will be written in English, but it must stand on Arabic and Egyptian sources. We already
have a lot on ancient Egypt and the great medieval chronicles. Please search Arabic-language and Egypt-based sources,
including Google Books and Arabic library sites, for the periods and subjects where we are still thin.

## Where we are thin

1. **Ottoman Egypt, 1517–1798:** chronicles, court records (sijillat), waqf deeds, travellers, the beylicate.
2. **The 19th and 20th centuries in Arabic.** Examples:
   - al-Jabarti (we have the Arabic text);
   - Rifa'a al-Tahtawi and Ali Mubarak (we have the Khitat Tawfiqiyya);
   - Amin Sami, Taqwim al-Nil;
   - Jurji Zaydan;
   - Ilyas al-Ayyubi;
   - Ahmad Shafiq Pasha's memoirs;
   - Muhammad Farid;
   - Mustafa Kamil;
   - Abd al-Rahman al-Rafi'i's multi-volume history of the national movement;
   - Umar Tusun;
   - the memoirs of ministers and officers.

   Under Egyptian law (life plus 50 years) many of these authors' works are now in the public domain. For each author,
   give the death date and say whether the work is free in Egypt, in the US, or both.
3. **Official Egyptian documents.** Egyptian copyright law (Law 82 of 2002, Article 141) excludes official documents from
   protection. Find where these can be downloaded: the constitutions since 1923, laws and decrees, al-Waqa'i' al-Misriyya,
   treaties, parliamentary minutes, Court of Cassation and Constitutional Court judgments, census reports (CAPMAS) and the
   Survey of Egypt's publications and maps.
4. **Arabic periodicals before about 1960:** al-Hilal, al-Muqtataf, al-Manar, al-Risala, al-Ahram, al-Muqattam,
   al-Liwa', Ruz al-Yusuf and others. Which digitized runs are free to download, and on what terms? Examples: Arabic
   Collections Online, the Hathi public-domain volumes, the AUC digital library, Bibliotheca Alexandrina, the Archive of
   Arabic periodicals, al-Maktaba al-Shamela, Noor Book (legal status?), and Wikisource in Arabic.
5. **Communities and regions:**
   - communities: Copts in the modern era; Egyptian Jews and the Karaites of Cairo; Greeks, Armenians, Italians and the
     Levantine families of Alexandria;
   - regions: Nubia and the Nubian resettlement after the High Dam; the Bedouin of Sinai and the Western Desert; the oases
     (Siwa, Kharga, Dakhla, Farafra, Bahariya); the Delta and Upper Egypt.
6. **Islamic Cairo's monuments:** the Bulletins of the Comité de Conservation des Monuments de l'Art Arabe (1882–1953);
   the Index of Mohammedan Monuments; survey maps of historic Cairo; open photographic archives of the city's mosques,
   madrasas, sabils, houses and walls.
7. **Al-Azhar, scholars and sufi orders of Egypt:** biographical dictionaries, tabaqat, waqf documents.
8. **Daily life and material culture:** crafts, guilds, food, dress, music (the Cairo Congress of Arab Music, 1932),
   feasts, mawlids.
9. **Science, medicine and engineering:** Qasr al-Aini, the Bulaq press, the Nile barrages, the Aswan dams, Nilometer
   records (for example Toussoun's Mémoire sur l'histoire du Nil, 1925).
10. **Maps of every period:** Survey of Egypt sheets, the Description de l'Égypte atlas, Ottoman and French maps,
    1:100,000 and 1:50,000 sheets, US Army Map Service sheets (for example at the Perry-Castañeda Library), and declassified
    satellite imagery (USGS CORONA).

## What I need for each source

Two kinds of source are both useful:
- **"reuse":** openly licensed (CC0, public domain, CC BY, CC BY-SA, or an Egyptian official document);
- **"read-and-cite":** legally free to download and read, but not openly licensed. The museum may read any source and
  rewrite its facts in its own words with a citation, so a book that is free and legal to download is useful even when
  it cannot be republished.

Mark each source as one or the other. For books and periodicals, give the exact download link of each title, volume or
run (for example the Internet Archive identifier, the Hathi id or the library's record), not just the library's home
page.

## Rules

- Never guess a licence, a URL, a death date or an identifier. For every licence or public-domain claim, give the terms
  page URL and a quotation from it (under 25 words), or the source of the death date. If you cannot verify a claim, set
  "verified": false and say what is uncertain.
- No pirated copies, no shadow libraries, and no sites whose terms forbid downloading. Exclude anything produced by,
  about or sympathetic to extremist or designated terrorist organisations.
- **Do not list these again.** We already have them:
  - **Arabic chronicles:** al-Maqrizi's Khitat and Suluk, Ibn Abd al-Hakam's Futuh Misr, Ibn Taghribirdi's al-Nujum
    al-Zahira, al-Jabarti's Aja'ib al-Athar, Ibn Iyas, al-Suyuti's Husn al-Muhadara, Ali Mubarak's Khitat, al-Kindi and
    Ibn Duqmaq.
  - **European works on Egypt:** the Description de l'Égypte, Lepsius's Denkmäler, Prisse d'Avennes, Lane-Poole, Butler,
    Cromer, Milner and Lane's Manners and Customs.
  - **From earlier answers:** the Zenodo datasets on Egypt, the Jacotin 1828 map (as GIS layers), Open Admin Data,
    the World Bank indicators, the 1917 census occupations table, and the Commons categories on Islamic architecture
    in Cairo, the history of Cairo, 1919, Suez 1956 and 1973. DigCai (the Cairo articles of al-Waqa'i' al-Misriyya,
    1828–1914) is CC BY-NC, so we only read it: find other routes to the gazette itself. The Library of Congress blocks
    automated access, so for any of its items give another public copy if one exists.
  - **Other collections:** the Hindawi e-books, Wikidata, Wikimedia Commons, OpenStreetMap, Pleiades, PeriodO, and the
    open-access collections of the Met, Cleveland, Chicago, the Walters, the Smithsonian and Wellcome.

## Output format

Return ONLY a single fenced code block in JSON Lines: one JSON object per line, with no prose before or after. Every
object has exactly these keys, with null where a value is not known:

{"id": "short-kebab-case-name", "title_or_name": "", "title_ar": "the Arabic title, if any", "author": "", "author_death_year": null,
 "institution_or_host": "", "item_url": "the exact page or file of this title or collection", "download_url": "",
 "identifier": "Internet Archive id, Hathi id, record number, or null",
 "category": "chronicle | memoir | history | periodical | official-document | law | census | map | photographs | biography | waqf | court-records | data | other",
 "periods": ["ottoman","french-expedition","muhammad-ali-khedivate","british-occupation","kingdom","nasser","sadat","mubarak","since-2011","multi"],
 "themes": ["politics","law","religion","azhar","sufism","communities","copts","jews","nubia","sinai","oases","architecture","islamic-cairo","daily-life","crafts","music","science","medicine","engineering","nile","economy","press","maps","photography"],
 "languages": ["ar","en","fr","tr","other"], "volumes_or_extent": "",
 "access_method": "direct-pdf | api | iiif | oai-pmh | web-pages-only", "auth": "none | account | other",
 "reuse_class": "reuse | read-and-cite",
 "license": "PD-egypt | PD-us | PD-both | CC0 | CC-BY | CC-BY-SA | official-document | copyright-free-to-read",
 "pd_basis": "the author's death date, the publication date, or the official-document rule, with the country",
 "terms_url": "", "terms_quote": "under 25 words", "verified": true, "priority": 1,
 "notes": "OCR quality, scan quality, missing volumes, better copies elsewhere"}

Set "priority" from 1 (most valuable) to 5. Aim for at least 80 entries, the most valuable first.
