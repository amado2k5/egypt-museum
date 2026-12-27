# ChatGPT's answer to `followup-prompt-chatgpt-5.md` (23 December 2026)

Saved as `sources-raw/chatgpt-6-egypt-catalogue.jsonl` (1,057 entries) and
`sources-raw/chatgpt-6-egypt-reuse-direct.jsonl` (318 entries). Every direct-reuse entry is also in the catalogue.

## Downloaded

All of these stay on the LaCie, out of git. The downloads were still running when this note was committed; the
manifest records each file as it lands, and a failed file shows as `ERROR` in its log.

**Land and terrain** (`scripts/countries/egypt-r6c-files.json`, log `logs/files-chatgpt6.log`):
- 106 Copernicus DEM GLO-30 elevation tiles, covering all of Egypt at 30 m. Free with attribution: "produced using
  Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2017-2018 provided under COPERNICUS
  by the European Union and ESA".
- 16 ESA WorldCover 2021 land-cover tiles at 10 m (CC BY 4.0).
- 5 Natural Earth layers (public domain).
- The OpenStreetMap extract for Egypt from Geofabrik (ODbL 1.0). Taken out of use on 27 December 2026: the site's `robots.txt`
  closes it (D368).

**Maps:** four more public-domain sheets from Wikimedia Commons and the Perry-Castañeda Library. Nine of the maps
ChatGPT listed were already held.

**Sound:** eleven CC BY-SA recordings from Wikimedia Commons and radio aporee, among them the riq and a soundwalk in
Sayyida Zaynab.

**3D scans** (`scripts/countries/egypt-r6-big.json`, log `logs/big-chatgpt6.log`, fetched by `scripts/big_files.py`):
- 39 archives from three Zenodo records, about 22.75 GB, all CC BY 4.0;
- they are scans of ancient Egyptian stone vessels in the Petrie Museum.

The scans were made by projects that argue the vessels needed lost advanced machining. Use them only as 3D models of
real objects, and take any claim about how the vessels were made from Egyptology, not from these projects.

## Skipped

- **The 106 SRTM tiles (Mapzen Skadi):** these duplicate the Copernicus DEM, which is newer and better.

## Not downloaded

- **The 22 UCLA Encyclopedia of Egyptology articles ChatGPT confirmed as CC BY.** eScholarship refuses scripted
  requests (CloudFront 403); that is a bot block, which is never bypassed. Read them in a browser.
- **The Egyptian Knowledge Bank articles: 420 in all, 335 new.** No article page answered from this Mac. ChatGPT
  could not confirm the licence article by article either, and found no EKB API or OAI-PMH feed that reports
  licences. They stay read-and-cite (`ekb-journals-articles`).
- **About 70 Sketchfab models, most of them CC BY.** Sketchfab's download API needs an account token, which only the
  founder can create (`sketchfab-egypt-cc`).
- **On HathiTrust:** Firth's Nubia reports for 1908–1910 and volume 1 of the 1917 census. Full view was not confirmed,
  and whole-book download needs a member login (`hathitrust-firth-nubia`).
- **35 sites that ChatGPT retried and could not open or confirm.** Among them are Egypt's data portal, CAPMAS, OAPEN,
  DOAB, the Arab Image Foundation and USAID.

## Still missing

Both rounds came back empty on the same items:
- the 1927 census and volume 1 of the 1917 census, in an open copy;
- Creswell's 1919 chronology;
- the *Comité* bulletins in a public-domain copy. Persée's copy is NC; ChatGPT found five on an alternate host with no
  rights statement.
