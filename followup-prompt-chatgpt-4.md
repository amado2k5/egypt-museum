# Follow-up prompt for ChatGPT, round 4

Paste everything below the line into the same ChatGPT/Codex chat that produced `egypt-3-catalogue.jsonl` and
`egypt-3-reuse-direct.jsonl`.

---

Thank you. Your two files were triaged:

- All 291 items in `egypt-3-reuse-direct.jsonl` were accepted and are downloading.
- For the 130 PubMed Central articles, each licence was checked against PMC's own `license_code` metadata, and every
  one is CC BY.

Please now settle what was left open, and widen the search in three directions. **Return the answer as two JSONL
files with exactly the same fields as before**:

- `egypt-4-catalogue.jsonl`: everything you find;
- `egypt-4-reuse-direct.jsonl`: only the items that can be downloaded and reused now, with a direct file endpoint.

The fields are: `id, name, institution, home_url, category, periods, themes, content_types, languages,
approx_volume, access_method, endpoint, egypt_filter, example_request, auth, rate_limit,
robots_or_terms_on_crawling, reuse_class, license, pd_basis, license_detail, license_per_item_field,
attribution_required, terms_url, terms_quote, verified, priority, notes`.

Save both files to `/Volumes/LaCie/egypt-museum-raw/sources-raw/incoming/`, creating the folder if it does not
exist. If you cannot write there, use your outputs folder and tell me the path.

## A. Settle the items you marked mixed or unclear

1. **The 19 DTIC reports in your catalogue.** For each one, read the report's own distribution statement and
   cover page, then record:
   - whether it is "Approved for public release; distribution unlimited";
   - whether the author was a US federal employee or a serving member of the US armed forces writing as part of
     their duties (a US government work), or a foreign officer or a contractor (who may hold copyright);
   - whether the report carries a copyright notice.

   Put only the clear US government works into the reuse file. **Leave out ADA427091** (on Islamist movements); the
   museum does not collect material on the armed groups it discusses.
2. **UN S/RES/106 and S/RES/107 (1955):** give the page range inside the compilation A/AC.183/L.2 (record 164157),
   or a standalone file if one exists.
3. **The UK National Archives "Spotlight on the Suez Crisis" PREM papers:** which files are released under the Open
   Government Licence, with direct links.
4. **USAID "In Egypt: Investing in Prosperity" (NARA NAID 46717):** its NARA use restriction and the MP4's direct
   link.
5. **The UCLA Encyclopedia of Egyptology:** under the current author agreement, list the articles that are CC BY,
   each with its eScholarship ark and its PDF link. eScholarship has an OAI-PMH endpoint
   (`https://escholarship.org/oai`): give the set and a working example request.
6. **The four DOAJ journals** (Advanced Research in Conservation Science; Archaeological Inscriptions; the
   International Journal of Advanced Studies in World Archaeology; the Luxor International Journal of
   Archaeological Studies): for each, give its publisher site, its OAI-PMH or article-listing endpoint, its robots
   rules, and up to 30 Egypt articles with direct PDF links and their CC BY statements.
7. **ETH E-Pics and the Nationaal Archief:** a tested query that returns only the Egypt photographs whose own record
   says public domain or CC0, with the field that carries the licence.
8. **CAPMAS and the Egyptian open data portals:** say plainly whether any dataset carries an open licence. For each
   one that does, give the dataset and its terms.
9. **The early Egyptian films** (*Layla* 1927, *Zaynab* 1930, *Awlad al-Dhawat* 1932) and the 78 rpm discs: is any
   copy held openly, with a date and rights statement that put it in the public domain? If not, say so and give the
   best catalogue record to link to.

## B. Widen the search

10. **Places, down to the village.**
    - Openly licensed sources of village-level history and data for Egypt: the 1882, 1897, 1907, 1917 and 1927
      censuses by village; Ramzi's *al-Qamus al-Jughrafi*, if any edition is out of copyright; the Survey of Egypt's
      village lists and cadastral maps; the "Egyptian villages" gazetteers of the 1930s; and openly licensed
      datasets of villages with their population, crops or canals.
    - Give the publication years, so the public-domain status can be checked.
11. **Egypt today, open data.** Openly licensed (CC BY, CC0, open government) datasets on today's Egypt:
    population, health, education, water and the Nile, agriculture, energy, transport, climate and the land.
    Sources: the World Bank, the UN agencies (FAO, UNICEF, WHO, UNESCO UIS, UN-Habitat, UNHCR), the Humanitarian
    Data Exchange, Copernicus and Landsat, NASA Earthdata, OpenAlex, and any Egyptian body with an open licence.
    Give the API and an Egypt filter for each.
12. **Open scholarship on every period.** Open-access books (OAPEN, DOAB, Open Book Publishers, university presses
    with CC BY books) and CC BY journal articles on Islamic, Ottoman and modern Egypt in particular, where the
    material is thinnest. Up to 200 items, each with its PDF link and licence statement.

Mark `verified: true` only for what you actually opened and checked today, and quote the licence line in
`terms_quote`. Do not include anything published by, or sympathetic to, a designated terrorist organisation.
