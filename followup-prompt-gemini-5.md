# Follow-up prompt for Gemini, round 5

Paste everything below the line into the same Gemini chat that produced `egypt-gemini-4.jsonl`.

---

Thank you. Your last answer was very useful. From it I have now taken:
- *al-Manar* volumes 1–35;
- the Bulaq first edition of Ali Mubarak's *al-Khitat al-Tawfiqiyya*;
- Ramzi's *al-Qamus al-Jughrafi*;
- the censuses of 1882, 1897, 1907 and 1917;
- *al-Tuhfa al-Saniyya* and part 4 of Ibn Duqmaq's *al-Intisar*;
- al-Nabulusi's *Tarikh al-Fayyum* and Shuqayr's *Tarikh Sina'*;
- the *Bulletin de la Société khédiviale de géographie* (1878–1907);
- the *Mémoires présentés à l'Institut égyptien*.

A few things are still missing. Please search for them, in Arabic and in European languages.

**Return the answer as a JSONL file**: one JSON object per line, in a code block, or as a downloadable file named
`egypt-gemini-5.jsonl`. Use the same fields as last time:

`id, name, institution, home_url, category, periods, themes, content_types, languages, approx_volume,
access_method, endpoint, egypt_filter, example_request, auth, rate_limit, robots_or_terms_on_crawling, reuse_class,
license, pd_basis, license_detail, attribution_required, terms_url, terms_quote, verified, priority, notes`

- `reuse_class` is `reuse`, `read-and-cite` or `link-only`, as before.
- For an Internet Archive item, put its identifier in `endpoint` and its `date` and `possible-copyright-status` in
  `notes`. For a HathiTrust item, give its full-view record URL and its rights code (for example `pd` or `pdus`).
- Only give an item you actually found today. Mark `verified: true` only for what you opened.

## What I still need

1. **The 1927 census of Egypt** (*Population Census of Egypt, 1927*, and its Arabic edition *Ta'dad sukkan al-qutr
   al-Misri*), every part, and the 1937 census if an open copy exists. Also volume 1 of the 1917 census.
2. **Nubia before the dams were raised:**
   - the *Archaeological Survey of Nubia*, Reports for 1907–1908 (Reisner) and 1908–1911 (Firth), and its
     *Bulletins*;
   - Weigall's *Report on the Antiquities of Lower Nubia* (1907);
   - any Arabic or English description of the Nubian villages before 1933 and 1964.
3. **Islamic monuments:**
   - Creswell, *A Brief Chronology of the Muhammadan Monuments of Egypt to A.D. 1517* (BIFAO 16, 1919);
   - the *Comité de conservation des monuments de l'art arabe*, *Procès-verbaux et rapports*, every fascicle after
     1915 (1915–1953), noting which are before 1931;
   - Max Herz's catalogue of the Arab Museum (1895, 1906) and van Berchem's *Corpus Inscriptionum Arabicarum,
     Égypte* (1894–1903).
4. **Provincial histories still missing** (published before 1931, or by an author who died before 1976): Sharqiyya,
   Daqahliyya, Gharbiyya, Minufiyya, Buhayra, Asyut, Qena, Aswan, Nubia, Damietta, Rosetta (Rashid), and the
   oases (Siwa, Kharga, Dakhla, Farafra, Bahariyya).
5. **Ottoman Egypt:**
   - open scans of the salnames (yearbooks) of the Khedivate of Egypt or the Ottoman salnames with an Egypt section;
   - open scans or openly licensed editions of the court registers (sijillat) of Cairo, Alexandria and Rashid;
   - an open copy of Ahmad Shalabi's *Awdah al-Isharat* and of al-Jabarti's *Muzhir al-Taqdis*.
6. **Sound and film whose public-domain status is certain.** Egyptian 78 rpm discs and films made before 1931.
   Only give an item whose own page states its rights (for example "public domain" or "no known copyright"), and
   quote that statement. I already know that the AMAR Foundation is all rights reserved and that the Great 78 Project
   gives no rights statement for most discs.
7. **Anything else essential that I have not asked for.** Name up to ten open sources that a complete museum of
   Egypt's whole history would need and that are missing from the list above, with your reason for each.
