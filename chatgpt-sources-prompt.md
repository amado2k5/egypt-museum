You are helping me build a free, open, non-commercial digital museum of the whole history of Egypt (egypt.islam.museum,
part of islam.museum). Before we design it, we are gathering raw material: books, texts, structured data, maps and images
that we are legally allowed to download, keep and reuse, with attribution where required.

The scope is Egypt's ENTIRE history, every period and every theme. Do not stop at Pharaonic Egypt:
- Prehistory and Predynastic Egypt (Badarian, Naqada); Early Dynastic; Old, Middle and New Kingdoms; the Intermediate
  Periods; the Late Period; the Persian dominations; Nubia and Kush where they meet Egypt
- Ptolemaic, Roman and Byzantine Egypt; Christian and Coptic Egypt; Jewish communities in Egypt (Elephantine, Alexandria,
  the Cairo Genizah)
- The Arab conquest; Rashidun, Umayyad and Abbasid Egypt; the Tulunids and Ikhshidids; the Fatimids; the Ayyubids; the Bahri
  and Burji Mamluks; Ottoman Egypt
- The French expedition, Muhammad Ali's dynasty, the khedivate, the British occupation, the kingdom, the republic and today
- Cross-cutting themes: religions, languages and scripts (hieroglyphic, hieratic, demotic, Coptic, Greek, Arabic), rulers,
  wars and battles, cities and monuments, Islamic architecture of Cairo, the Nile and agriculture, science and medicine,
  trade and pilgrimage, daily life, art and objects, papyri and manuscripts, maps, archaeology and the history of Egyptology

WHAT I NEED: a list of every source you can find where such material can be downloaded AND reused. For each one, say
exactly what the licence allows. I need sources in English, Arabic, French, German and any other language.

Kinds of sources to look for:
1. Museum open-access collections with Egyptian, Coptic or Islamic-Egypt objects (metadata and images)
2. Digital libraries of public-domain books and journals (scans and text, especially Arabic and French)
3. Structured data: linked open data, gazetteers, chronologies, prosopographies, papyrus and inscription databases,
   lexicons, sign lists
4. Image archives: historical photographs, drawings, lithographs and engravings (e.g. the Description de l'Égypte,
   Lepsius, Prisse d'Avennes, David Roberts), archaeological archives, aerial and satellite imagery
5. Maps: historical maps, GIS layers of sites, monuments and historic Cairo
6. Arabic primary sources on Egypt in openly licensed digital editions (e.g. Ibn Abd al-Hakam, al-Maqrizi, Ibn Taghribirdi,
   Ibn Iyas, al-Jabarti, Ali Mubarak)
7. Coptic, Greek, Demotic and Aramaic text corpora with open licences
8. Video or audio only if openly licensed

STRICT RULES:
- Only include a source if its own terms allow downloading AND reuse. Acceptable licences: CC0, Public Domain (including
  the Public Domain Mark and "no known copyright restrictions" statements), CC BY and CC BY-SA. List NC or ND licences in a
  separate section only, clearly marked "NC/ND: not for reuse", because we may only read them.
- Licences are often per item, not per site. Say so when that is the case, and say how to filter for the reusable items
  (an API parameter, a facet, a field value).
- Never guess a licence, an API endpoint or a URL. For every licence claim, give the URL of the terms page and a short
  quotation from it (under 25 words). If you cannot verify something, set "verified": false and say what is uncertain.
- Do not include pirated copies, shadow libraries, or sites whose terms forbid automated download.
- Exclude anything produced by, about or sympathetic to extremist or designated terrorist organisations.
- We already have these, so do not list them again unless you know of a better access route: The Met Open Access
  (Egyptian Art), Cleveland Museum of Art Open Access, Internet Archive and Project Gutenberg Egyptology books, Wikidata,
  PeriodO, Pleiades, OpenStreetMap, Natural Earth, and the Unicode Egyptian Hieroglyphs tables. We are deliberately not
  using the Thesaurus Linguae Aegyptiae, the St Andrews translations, or photographs from the Egyptian Museum in Cairo or
  the NMEC.

OUTPUT FORMAT: return ONLY a single fenced code block in JSON Lines: one JSON object per line, no comments, no prose
before or after. Every object must have exactly these keys, with null when not known:

{"id": "short-kebab-case-name",
 "name": "official name of the source",
 "institution": "who runs it",
 "home_url": "https://...",
 "category": "museum | library | data | images | maps | texts | papyri | inscriptions | language | archive | other",
 "periods": ["predynastic","early-dynastic","old-kingdom","middle-kingdom","new-kingdom","intermediate","late","persian","ptolemaic","roman","byzantine-coptic","early-islamic","tulunid-ikhshidid","fatimid","ayyubid","mamluk","ottoman","french-expedition","muhammad-ali-khedivate","british-kingdom","republic-modern","all"],
 "themes": ["objects","monuments","people","rulers","events","wars","places","religion","language","texts","art","architecture","daily-life","science","maps","photography","egyptology-history"],
 "content_types": ["metadata","images","pdf","text","tei-xml","iiif","geodata","linked-data","audio","video"],
 "languages": ["en","ar","fr","de","cop","grc","egy","other"],
 "approx_volume": "e.g. '12,000 objects, 9,000 with images' or null",
 "access_method": "api | bulk-download | iiif | oai-pmh | sparql | github | static-files | web-pages-only",
 "endpoint": "the exact API base URL, dump URL, OAI-PMH base URL, SPARQL endpoint or GitHub repository",
 "egypt_filter": "exactly how to select the Egypt material: query parameters, department ids, keywords or facets",
 "example_request": "one complete, working example URL or command that returns Egypt material",
 "auth": "none | free-api-key | account | other (explain)",
 "rate_limit": "the documented limit, or null",
 "robots_or_terms_on_crawling": "what the site says about automated access",
 "license": "CC0 | PD | CC-BY | CC-BY-SA | mixed-per-item | NC-or-ND | other",
 "license_detail": "the exact licence name and version, and whether it covers images, metadata or both",
 "license_per_item_field": "the field in the data that carries each item's licence, or null",
 "attribution_required": "the exact credit line the source asks for, or null",
 "terms_url": "https://... the page where the licence is stated",
 "terms_quote": "a quotation of under 25 words from that page",
 "verified": true,
 "priority": 1,
 "notes": "anything else a harvester must know: image sizes, IIIF manifest pattern, known gaps, file formats"}

Set "priority" from 1 (most valuable for an Egypt museum) to 5. Aim for at least 80 sources, and put the most valuable first.
After the JSON Lines block, add nothing else.
