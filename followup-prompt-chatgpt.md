I am building a free, non-commercial digital museum of the whole history of Egypt (egypt.islam.museum, part of
islam.museum). Its first version will be written in English. We have already gathered a lot of material on ancient Egypt.
What we lack is **modern Egypt, from 1798 to today**, and I need your help finding sources for it.

## The gap: modern Egypt, 1798 to today

Please find sources for every part of this period:
- the French expedition (1798–1801)
- Muhammad Ali and his successors; the khedivate, the Suez Canal and the 'Urabi revolt
- the British occupation (1882); the protectorate; the 1919 revolution
- the kingdom (1922–1952); the two world wars in Egypt
- the 1952 revolution; Nasser; the 1956 Suez war; the union with Syria; 1967; the War of Attrition
- Sadat; the 1973 war; Camp David and the peace treaty
- Mubarak; 2011 and after; Egypt today

Themes to cover:
- **Politics and law:** constitutions, laws, treaties
- **Society:** the economy (cotton, the canal, land reform, the High Dam), education, women's history, communities
  (Copts, Jews, Greeks, Armenians, Italians, Nubians, Bedouin), cities and their architecture, labour, migration
- **Culture:** cinema, music, theatre, literature, the press, sport
- **Science and medicine**
- **Foreign relations**

## What I need

Sources of five kinds.

**1. Documents that are public domain because of who made them.** Examples:
- US government works, such as the Foreign Relations of the United States (FRUS) volumes, National Archives photographs
  and newsreels, declassified CIA and State Department records, US Army Map Service maps, and the Smithsonian;
- UK material whose Crown copyright has expired;
- UN and World Bank material under open licences;
- Egyptian official documents. Egyptian copyright law (Law 82 of 2002, Article 141) excludes laws, decrees, court
  judgments and other official documents from protection. Confirm that, and find where Egypt's laws, constitutions, the
  official gazette (al-Waqa'i' al-Misriyya) and parliamentary records can be downloaded.

**2. Photographs, films and audio that are public domain or openly licensed.** Examples:
- 19th- and early 20th-century photographers of Egypt: Beato, Bonfils, Frith, Lekegian, Zangaki, Lehnert & Landrock,
  the American Colony / Matson collection;
- war photographs from the Australian War Memorial, Archives New Zealand, the Alexander Turnbull Library, the US National
  Archives and the US Department of Defense;
- newsreels in the Prelinger Archives or the National Archives;
- open-licensed collections in Europeana, Rijksmuseum, Getty, Nationaal Archief and the Dutch, German and Swiss national
  archives.

**3. Open-access scholarship on modern Egypt that may be downloaded legally:** open-access books (OAPEN, DOAB, university
presses), open journals (for example on OpenEdition, Égypte/Monde arabe, Arabian Humanities, CEDEJ), theses in open
repositories, and their licences.

**4. Structured data on modern Egypt:** elections, censuses, economic and social statistics, cabinet and parliament
membership, treaties, conflict datasets, historical maps and GIS layers.

**5. Books that are legally free to read but not openly licensed.** The museum may read any source and rewrite its facts
in its own words, with a citation. A book that is free and legal to download is therefore useful even when it cannot be
republished. List these separately, and mark them "read-and-cite".

## Rules

- Never guess a licence, a URL or an API endpoint. For every licence claim, give the URL of the terms page and a quotation
  from it (under 25 words). If you cannot verify a claim, set "verified": false and say what is uncertain.
- Explain the public-domain basis of each item: the author's death date, the publication date, a government-work rule,
  or an explicit licence. Say which country's rule it is: US, Egypt or UK.
- No pirated copies, no shadow libraries, and no sites whose terms forbid automated downloading. Exclude anything
  produced by, about or sympathetic to extremist or designated terrorist organisations.
- Do not list these again. We already have them, or have ruled them out:
  - **Museums:** The Met, Cleveland, the Art Institute of Chicago, the Walters, the Smithsonian open-access bulk data,
    Wellcome Collection, Penn Museum.
  - **Images:** Wikimedia Commons.
  - **Books and texts:** Internet Archive and Project Gutenberg Egyptology books; the Hindawi Arabic e-books; Coptic
    Scriptorium; papyri.info.
  - **Data and maps:** Wikidata, PeriodO, Pleiades, OpenStreetMap, Natural Earth, GeoNames, al-Thurayya, the Unicode
    hieroglyph tables.
  - **From your previous answer (already handled):** the Zenodo datasets (Middle Kingdom names, MiDRASH Geniza,
    Heliopolis, Berenike, Wadi Naqqat, the 1917 census, the Database of Religious History profiles), the Fitzwilliam raw
    data, the Universal Dependencies treebanks, the Jacotin 1828 map, Transport for Cairo, Open Admin Data, the World
    Bank's World Development Indicators, and the Commons categories on the 1919 revolution, Suez 1956, the 1973 war,
    Frith and Bonfils. DigCai, Princeton Geniza metadata and OpenITI are NC, so we only read them.
  - **The Library of Congress** blocks automated access, even in a browser (a Cloudflare bot check). For any Library of
    Congress item, give another public copy if one exists (Internet Archive, HathiTrust, a university library).
  - **Ruled out:** the British Museum, Brooklyn Museum, Petrie Museum, Ashmolean, Gallica images, OpenITI, the David
    Rumsey Map Collection, ToposText and Harvard Art Museums are NC or ND licensed. The Library of Congress,
    Heidelberg and the Art Institute's images block scripts. NYPL, Europeana, DPLA and the Biodiversity Heritage Library
    need a key; list them only if a key-free route exists.

## Output format

Return ONLY a single fenced code block in JSON Lines: one JSON object per line, with no prose before or after. Every
object has exactly these keys, with null where a value is not known:

{"id": "short-kebab-case-name", "name": "", "institution": "", "home_url": "https://...",
 "category": "documents | images | film | audio | books | journals | data | maps | archive | other",
 "periods": ["french-expedition","muhammad-ali-khedivate","british-occupation","kingdom","nasser","sadat","mubarak","since-2011","all-modern"],
 "themes": ["politics","law","wars","economy","society","communities","women","education","architecture","culture","cinema","music","literature","press","science","foreign-relations","maps","photography"],
 "content_types": ["metadata","images","pdf","text","iiif","geodata","linked-data","audio","video","tabular"],
 "languages": ["en","ar","fr","de","other"],
 "approx_volume": "", "access_method": "api | bulk-download | iiif | oai-pmh | sparql | github | static-files | web-pages-only",
 "endpoint": "", "egypt_filter": "exactly how to select the Egypt material", "example_request": "one complete working URL or command",
 "auth": "none | free-api-key | account | other", "rate_limit": "", "robots_or_terms_on_crawling": "",
 "reuse_class": "reuse | read-and-cite",
 "license": "CC0 | PD | CC-BY | CC-BY-SA | mixed-per-item | gov-work | NC-or-ND | copyright-free-to-read",
 "pd_basis": "why it is free: author death date, publication date, government-work rule, or explicit licence; and in which country",
 "license_detail": "", "license_per_item_field": "", "attribution_required": "", "terms_url": "https://...",
 "terms_quote": "under 25 words", "verified": true, "priority": 1,
 "notes": "anything a harvester must know"}

Set "priority" from 1 (most valuable for a museum of modern Egypt) to 5. Aim for at least 60 sources, the most valuable
first.
