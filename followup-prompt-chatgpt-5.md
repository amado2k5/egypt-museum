# Follow-up prompt for ChatGPT, round 5

Paste everything below the line into the same ChatGPT chat that produced `egypt-4-catalogue.jsonl` and
`egypt-4-reuse-direct.jsonl`. Save the answer as files in `/Users/ahmedabdelaal/Documents/Codex/2026-12-23/new-chat/outputs/`.

---

Thank you. From your last answer I have downloaded 110 items after checking each licence myself (one of the
eleven open-journal articles, on minbar.su, would not download): the PubMed Central
articles (their licence files all say CC BY), the eleven open-journal articles (OpenAlex confirms CC BY), the DTIC
theses, the 1955 UN resolutions, the World Bank, UNHCR, WorldPop and OpenAlex data, the HDX and geoBoundaries
boundaries, a Sentinel-2 scene of Cairo, the 1905 Abnub cadastral sheet, *The Unwound Yarn* and the 1900 pamphlet
on Egyptian villages.

Now I need four more things. **Return the answer as two JSONL files**, `egypt-5-catalogue.jsonl` (everything) and
`egypt-5-reuse-direct.jsonl` (only items I can download and reuse now), with the same fields as last time. Only give
items you checked today; mark `verified: true` only for what you opened.

## 1. Per-article licences, so "read and cite" can become "download"

Your catalogue marked about 170 articles as CC BY but `read-and-cite`, because the licence was per journal, not
checked per article. Please check each article itself:

- **The Egyptian Knowledge Bank journals on journals.ekb.eg** (for example *Advanced Research in Conservation
  Science*, *Archaeological Inscriptions*, *International Journal of Advanced Studies in World Archaeology*, *Luxor
  International Journal of Archaeological Studies*, and any other EKB journal on Egyptian archaeology, history,
  architecture, art or heritage). For each article, give the licence shown on its own page or in its PDF, quote it,
  and give the direct PDF link. Also say whether EKB offers an API or OAI-PMH endpoint that reports each article's
  licence, so I can do this in bulk.
- **The UCLA Encyclopedia of Egyptology** on escholarship.org. Give each article's own licence as eScholarship shows
  it (several older articles may be CC BY-NC-ND), and the direct PDF link of each CC BY or CC BY-SA article.
- **DOAJ article level.** For the DOAJ journals on Egypt's history and heritage, give the DOAJ article API query that
  returns each article's licence and full-text link.

## 2. Open 3D models, sound and moving images

- **3D models** of Egyptian objects, monuments and sites under CC0 or CC BY with a direct download: Smithsonian
  Open Access 3D, museum accounts on Sketchfab (note whether download needs a login), Museo Egizio, the British
  Museum, the Met, and university projects. Give the licence per model.
- **Sound:** recordings of Egyptian music, the call to prayer, street sound or speech under CC0, CC BY or CC BY-SA,
  or in the public domain, on Wikimedia Commons, Freesound, the Internet Archive or national libraries. Quote each
  rights statement. Leave out Qur'an recitation: the museum takes Qur'an material only from its own fixed source.
- **Moving images:** public-domain or CC BY film of Egypt (for example US government newsreels, NASA footage of the
  Nile and the Delta, Wikimedia Commons video), with direct links.

## 3. Maps and terrain for the Nile and the land

- Open elevation and land data for Egypt (Copernicus DEM, SRTM, ESA WorldCover, Natural Earth, OpenStreetMap
  extracts), with direct download endpoints and licences.
- Openly licensed historical map series: the Survey of Egypt 1:100,000 and 1:25,000 sheets, the *Description de
  l'Égypte* atlas, Napoleon-era and Mamluk-era city maps of Cairo and Alexandria, and old Nile maps, in libraries
  that give a public-domain or open statement (Library of Congress, David Rumsey (CC BY-NC is not enough), BnF
  Gallica, the British Library, McGill, the Perry-Castañeda Library). Give one endpoint per series.

## 4. Gaps the other sources could not fill

For each, the Internet Archive identifier or the HathiTrust full-view record and its rights code:
- the 1927 census of Egypt (all parts) and volume 1 of the 1917 census;
- Firth's *Archaeological Survey of Nubia* reports for 1908–1911;
- Creswell's 1919 *Brief Chronology of the Muhammadan Monuments of Egypt*;
- the *Comité de conservation des monuments de l'art arabe* bulletins from 1915 to 1930.
