# Catalogue of web sources about Egypt (23 December 2026)

`web-sources.jsonl` has one line for each website, journal, magazine, news site, blog, archive or photo collection
about Egypt, in any period. It has 163 entries: 22 to harvest and 141 link-only. Each entry gives the source's licence
with a quote from its terms page, what its robots.txt says, how to reach it in bulk, and an action:

- **harvest:** the terms allow reuse (public domain, CC0, CC BY, CC BY-SA, open government licence). The source is to
  be downloaded through its own API or dump, never by scraping against robots.txt.
- **link-only:** non-commercial, no-derivatives, all rights reserved, permission needed, or terms not readable. The
  source is listed so that Claude Fable 5.2 can link to and cite it. The museum may still read it and rewrite facts
  in its own words with a citation (`docs/sources-policy.md`), but nothing from it is stored here.

`verified: false` marks an entry whose terms page could not be read. Such an entry stays link-only until someone
checks it.

The four source files (`web-sources-journals.jsonl`, `-media.jsonl`, `-archives.jsonl` and
`link-only-from-triage.jsonl`) are kept as written. Three helper agents read the terms pages and robots.txt files of
these sources and downloaded no content. They did fetch one page each at ENiM and the JARCE publisher, and one
request at UNESCO's data API, before reading those sites' robots.txt files. Nothing was harvested from these sites.

## What the checks found

- **Open and large:**
  - Museo Egizio (CC0, about 3,000 excavation photographs);
  - Getty Open Content (CC0);
  - the Rijksmuseum;
  - the British Library on Flickr (Public Domain Mark; only through the Flickr API);
  - MDZ and e-rara (public-domain scans; only through their APIs);
  - ETH E-Pics;
  - the Nationaal Archief open set;
  - Europeana (needs a free key, the founder's to create);
  - Trismegistos (CC BY-SA, one request every 3 seconds);
  - Mamluk Studies Review (CC BY 4.0);
  - Wikipedia and Wikivoyage (CC BY-SA; for orientation and links, never as a source for prose).
- **Not open, against expectation:**
  - Annales islamologiques and BIFAO (NC-ND) and Égypte/Monde arabe (NC-SA);
  - JSTOR Early Journal Content (non-commercial terms on JSTOR itself);
  - AramcoWorld (reprints only unedited);
  - UNESCO (its terms forbid automated harvesting);
  - Gallica (commercial reuse is paid);
  - Persée (robots.txt forbids all crawlers).
- **No blog or magazine on Egyptian history was found with a verified open licence**, in Arabic or any other language.
