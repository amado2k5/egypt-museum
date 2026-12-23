# Follow-up prompt for Gemini, round 4

Paste everything below the line into the same Gemini chat that produced `egypt-arabic-web-aggregated-results.json`.

---

Thank you. Your last answer led me to whole series, and I have now taken:

- the *Annales du Service des Antiquités* to 1930;
- the *Journal of Egyptian Archaeology* 1914–1930;
- *Patrologia Orientalis*, with the *History of the Patriarchs*;
- Abu Salih;
- Ibrahim-Hilmy's bibliography;
- the *Bulletin de l'Institut d'Égypte*.

Several questions were left unanswered, though, and the scope has grown. The museum (egypt.islam.museum) now covers
**the entire story of Egypt: every governorate, city and village, from the beginning of recorded history until
now.**

**Return the answer as a JSONL file**: one JSON object per line, in a code block, or as a downloadable file named
`egypt-gemini-4.jsonl`. Use these fields:

`id, name, institution, home_url, category, periods, themes, content_types, languages, approx_volume,
access_method, endpoint, egypt_filter, example_request, auth, rate_limit, robots_or_terms_on_crawling, reuse_class,
license, pd_basis, license_detail, attribution_required, terms_url, terms_quote, verified, priority, notes`

- `reuse_class` is one of `reuse` (downloadable and reusable now), `read-and-cite` (public domain in Egypt only, or a
  modern edition of an old text) or `link-only` (non-commercial, no-derivatives, all rights reserved, or unclear).
- For an Internet Archive item, put its identifier in `endpoint` and its `date` and `possible-copyright-status` in
  `notes`.
- Only give an item you actually found today. Mark `verified: true` only for what you opened.

## What I need

1. **Arabic periodicals before 1931 that are openly downloadable.** Give each title's volumes on the Internet
   Archive, Hathi or any library with a public-domain statement:
   - *al-Ahram*, *al-Muqattam*, *al-Mu'ayyad*, *al-Liwa'*;
   - *al-Hilal*, *al-Muqtataf*, *al-Manar*;
   - *al-Waqa'i' al-Misriyya*;
   - *Rawdat al-Madaris*, *al-Ustadh*;
   - *al-Fatat*, *Anis al-Jalis*;
   - *al-Siyasa al-Usbu'iyya*, *al-Risala* (before 1931 only);
   - *al-Lata'if al-Musawwara* and *al-Kashkul*;
   - *Majallat al-Azhar* (*Nur al-Islam*).
2. **Village and provincial history.** Open copies of:
   - Ali Mubarak's *al-Khitat al-Tawfiqiyya* (all 20 volumes);
   - Ramzi's *al-Qamus al-Jughrafi li-l-Bilad al-Misriyya*, with its edition and year;
   - the provincial histories of the 1890s–1930s (Fayyum, Sharqiyya, Daqahliyya, Asyut, Qena, Aswan, Nubia,
     Sinai, the oases);
   - the Egyptian censuses of 1882–1927 by village;
   - Ibn Duqmaq's and Ibn al-Ji'an's lists of the villages of Egypt (*al-Tuhfa al-Saniyya*).
3. **Arabic websites with open licences.** Any Arabic site, Egyptian or not, whose own terms put its texts or
   images under CC BY, CC BY-SA or CC0, or in the public domain, and that covers Egypt's history, places, heritage,
   music or cinema. Quote the licence line.
4. **Sound and film.**
   - Egyptian 78 rpm recordings issued before 1931: Sayyid Darwish, Abd al-Hamid al-Qaradi, Salama Hijazi, Munira
     al-Mahdiyya, Umm Kulthum's earliest. Look on the Internet Archive's Great 78 Project, the British Library, the
     Arab Music Archiving and Research foundation and the Library of Congress. For each, give its release date and
     its rights statement.
   - Egyptian films or newsreels made before 1931.
5. **Ottoman Egypt.**
   - Open scans of the salnames (Ottoman yearbooks) for Egypt.
   - Open scans or open-licensed editions of the court registers (sijillat) of Cairo, Alexandria and Rashid.
   - Hathi or IA copies of Shaw's *Financial and Administrative Organization* (1962) and of the 1517–1798
     chronicles: Ibn Iyas, al-Damurdashi, Ahmad Shalabi.
6. **What is still missing from the old reports:**
   - the *Archaeological Survey of Nubia* reports of Reisner and Firth (1907–1927);
   - Creswell's *Chronology of the Muslim Monuments of Egypt* (1919 article);
   - the *Comité de conservation des monuments de l'art arabe* bulletins after 1915;
   - the *Bulletin de la Société khédiviale de géographie*;
   - the *Mémoires de l'Institut égyptien*.

   For each, give the volumes on the Internet Archive or Hathi, with their identifiers.
7. **Modern Egypt, 1931–today, under an open licence.** Arabic or English sources whose own terms allow reuse:
   - government publications covered by Egyptian Law 82/2002 Art. 141 (laws, decrees, official gazettes, court
     rulings), with their portals;
   - openly licensed photographs of 1919, 1952, 1956, 1973 and 2011 on Wikimedia Commons or Flickr (CC BY or CC0
     only);
   - open-access Arabic theses from Egyptian universities that carry a CC licence.

Do not include anything published by, or sympathetic to, a designated terrorist organisation.
