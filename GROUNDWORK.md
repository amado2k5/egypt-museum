# egypt.islam.museum: ground work

Started 23 December 2026. Material gathered here before Claude (Fable 5.2) architects the Egypt museum under islam.museum.
The downloaded material in this folder stays outside git; the scripts, source lists, decision records, catalogue and notes are in the public repository amado2k5/egypt-museum.
The harvesters take the country as a setting (`scripts/countries/<country>.json`), so the same work can be repeated for
Morocco and other Muslim-majority countries.

## What the museum must cover

**The entire story of Egypt (founder, 23 December 2026):** all of Egypt, all its cities and villages, and all its
history from the beginning of recorded history until now. Every governorate, district, city, town and village gets
a record (gazetteer: `scripts/gazetteer.py`, output in `index/gazetteer/`).

Every period, from prehistory to today, each with its places, objects, events, people, religions, languages, wars,
rulers and states:

- Prehistory and Predynastic Egypt (Badarian, Naqada), Early Dynastic, Old, Middle and New Kingdoms, the three
  Intermediate Periods, the Late Period, the Persian dominations
- Ptolemaic and Roman Egypt, Christian (Coptic) and Byzantine Egypt
- The Arab conquest and Egypt under the Rashidun, the Umayyads and the Abbasids; the Tulunids and the Ikhshidids
- The Fatimids, the Ayyubids, the Bahri and Burji Mamluks
- Ottoman Egypt, the French expedition, Muhammad Ali's dynasty, the khedivate, the British occupation, the kingdom
- The republic and today

Cross-cutting threads:
- Religions: ancient Egyptian religion, Judaism in Egypt, Coptic Christianity, Islam
- Languages and scripts: hieroglyphic, hieratic, demotic, Coptic, Greek, Arabic
- The Nile, agriculture and the calendar
- Cities: Memphis, Thebes, Alexandria, Fustat, al-Qahira
- Science, medicine and writing
- Trade and pilgrimage routes
- The history of Egyptology and the recovery of the past

## Sources: what is gathered, where, and on what licence

The islam.museum rules apply here too. Media enters the museum only under CC0, PD, CC BY or CC BY-SA
(`schema/enums/licenses.yaml`). Books may be read whatever their status, but only free and public-domain copies are
downloaded. The hard block on extremist organisations (AGENTS.md) applies: nothing by or about them is gathered.
The founder's spec excludes the TLA and St Andrews translations and the Cairo and NMEC photographs.

| Folder | Source | Licence | State |
|---|---|---|---|
| met-open-access/ | The Met, Egyptian Art (dept 10), isPublicDomain only | CC0 | running |
| cleveland-open-access/ | Cleveland Museum of Art, Egyptian and Ancient Near Eastern Art | CC0 | done: 1,069 records, 1,066 images |
| wikidata/ | Wikidata: the entity backbone (rulers, dynasties, sites, deities, events, people, buildings) | CC0 | see below |
| periods/ | PeriodO period definitions | CC0 | see below |
| places/ | Pleiades ancient places; Natural Earth; OpenStreetMap Egypt extract | CC BY / PD / ODbL | see below |
| museums/<name>/ | More open collections: Art Institute of Chicago, Walters, Smithsonian, Yale, Penn, Brooklyn, Europeana and Wikimedia Commons (open licences only) | CC0 / PD / CC BY(-SA) | see below |
| texts/ | Arabic chronicles and topographies of Egypt (Ibn Abd al-Hakam, al-Maqrizi, Ibn Taghribirdi, Ibn Iyas, al-Jabarti, Ali Mubarak, Ahmad Kamal); Coptic Scriptorium; papyri.info | PD / CC BY | see below |
| hieroglyphs/ | Unicode Egyptian Hieroglyphs; Noto Sans Egyptian Hieroglyphs; JSesh | Unicode / OFL / GPL | see below |
| index/ | Full-text search over every OCR'd book, with page numbers | built here | see below |
| tools/ | Local tools and models (kept on this drive) | various | see below |

The 2,175 Egyptology books (2,107 Internet Archive scans and 68 Project Gutenberg texts) are on the microSD under
`/Volumes/exmicroSD/islam-museum-harvest`, and they are still being OCR'd there with Apple Vision. They are registered
in islam.museum's `docs/library/harvest-register.yaml` (PR 11982).

## Provenance

Every downloaded file gets one line in `manifests/harvest_manifest.jsonl`: source, source id, local path, source URL,
licence, sha256, size and UTC time. Files already recorded are skipped, so every script can be run again safely.
