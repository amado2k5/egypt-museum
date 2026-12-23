# ChatGPT's source list (23 December 2026): what was done with each entry

The founder pasted ChatGPT's answer: 110 JSON Lines entries. The licence of every entry used was checked at the source:
the Zenodo API's `metadata.license.id`, the GitHub repository's licence file or README, or the API response. Gemini's
earlier list is handled in `START-HERE.md`.

## Downloaded (new)

- **Zenodo records:** 45 records, all CC BY 4.0 or CC BY-SA 4.0 (checked with the Zenodo API on 23 December 2026).
  They are in `datasets/zenodo/<name>/`; each has a `_record.json` with title, creators, DOI and licence, and the list
  is `scripts/countries/egypt-zenodo.txt`:
  - **people and texts:** Persons and Names of the Middle Kingdom; the MiDRASH Cairo Geniza transcriptions;
  - **maps and places:** Heliopolis features and Area 214; the Nile Delta river network; the First Cataract;
  - **Wadi Naqqat (Eastern Desert):** the Coptic monastic photographs and the EAMENA heritage places;
  - **excavations:** Berenike (the 2025 season);
  - **modern Egypt:** the 1917 census occupations table, Nasser and Arab socialism, nighttime temperature in Greater
    Cairo;
  - **Database of Religious History profiles (9):** the Early Dynastic period, Predynastic Lower Egypt, the Unas
    Pyramid Texts, Beni Hassan, Avaris, the Judean colony at Elephantine, the Serapeum, TT 157, the Desert Fathers;
  - **Coptic studies (6):** ostraca mentioning money, the Brooklyn letters, the El-Salam stelae, Fayoum textile
    inscriptions, Fayoum Demotic, light verbs;
  - **the Cairo Geniza (2):** the al-Ghazali adaptation, the Ecclesiastes leaf;
  - **Islamic Egypt (7):** the Arab conquest (in Serbian); the Fatimid mihrabs, Fatimid education and Fatimid social
    life; Mamluk textile blazons, Barquq's maẓālim court and waqf in Mamluk Cairo;
  - **3D models and panoramas:** the Ibn Tulun dome, the Bayt al-Suhaymi well, Medinet Habu and the Ramesseum;
  - **ancient themes:** fire, sleep, Shepseskaf;
  - **Egyptian Arabic:** Mahmoud Diab's *The Stranger*;
  - **the BORDERSCAPE WebGIS paper.**
- **GitHub repositories** (licences checked in each repository):
  - the Fitzwilliam collection raw data (CC0 metadata; images not included);
  - the UD Egyptian-PC treebank (CC BY-SA 4.0);
  - the UD Coptic-Scriptorium treebank (CC BY 4.0);
  - the Jacotin 1828 map of Egypt digitised by LAD Sapienza (CC BY-SA 4.0);
  - Transport for Cairo's transit data (CC BY 4.0);
  - Open Admin Data's administrative divisions of Egypt (CC BY 4.0).
- **World Bank:** World Development Indicators for Egypt, every indicator as one CSV zip (CC BY 4.0).
- **Wikimedia Commons categories** (only openly licensed files are kept): the 1919 revolution, the Elephantine papyri,
  Islamic architecture in Cairo, the history of Cairo, Francis Frith's photographs of Egypt, Félix Bonfils, the Suez
  Crisis, and the October 1973 war.

## Already on the drive

The Walters, the Art Institute of Chicago (metadata), the Smithsonian open-access data, papyri.info (DDbDP, DCLP, HGV,
APIS, APD), Coptic Scriptorium, the Coptic dictionary (KELLIA), GeoNames, and the Commons sets for the *Description de
l'Égypte*, Lepsius, Prisse d'Avennes and David Roberts.

## Not downloaded

- **Library of Congress** (13 items: books and photographs marked public domain or "no known restrictions"): its server
  refuses scripts, and in Chrome it showed a Cloudflare bot check that did not clear. It was not bypassed.
- **Doubtful licence or provenance:**
  - Barber's al-Maqrizi data, which is built on OpenITI texts (NC);
  - the reserve head of Nefer (its description says "study purpose");
  - Hassaan's Egypt Geodatabase (its sources are not stated).
- **Not useful for a museum:**
  - the MAET GC-MS data and the 21 GB of CT scans of mummified heads (human remains; they need a display policy
    first);
  - the Nile infrastructure economic model.
- **Uses Thesaurus Linguae Aegyptiae identifiers, which the founder excluded:** the ORAEC Coptic etymologies.
- **NC or ND, read-only, not downloaded:**
  - OpenITI and the Princeton Geniza Project metadata (CC BY-NC: correcting the earlier note that called it CC BY);
  - DigCai (Cairo articles from al-Waqa'i' al-Misriyya, 1828–1914, CC BY-NC);
  - Khan's Arabic documents from medieval Nubia;
  - the Deir el-Medina hieratic dataset;
  - the JSesh font catalogue;
  - the Luxor sediment cores;
  - the Scan the World models (the Rosetta Stone, Arsinoe II, a hieroglyph fragment).
