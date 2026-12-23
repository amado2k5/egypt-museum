# egypt-museum

Ground work for **egypt.islam.museum**, the Egypt museum of [islam.museum](https://islam.museum).

Claude Fable 5.2 will design and build the museum: its architecture, UX, design and flows. This repository holds what
that work starts from:

- the harvest scripts (`scripts/`), each taking the country as a setting so the same work can be repeated for
  Morocco and other countries;
- the source lists (`scripts/countries/`);
- a decision record for every source considered (`sources-*-decisions.md`);
- the catalogue of web sources and their licences (`catalogue/`);
- the manifest of every downloaded file, with its source, URL, licence and checksum (`manifests/`);
- the notes for the architect (`START-HERE.md`, `GROUNDWORK.md`).

The downloaded material itself is not in git: hundreds of gigabytes of books, images, maps and data. It lives on the
working drive and can be fetched again from the source lists. The museum covers all of Egypt's history, from
prehistory to today. Its first version is in English.

## Rules the harvest follows

- Only openly reusable material is downloaded: public domain, CC0, CC BY, CC BY-SA, government works, and official
  documents under Egyptian Law 82/2002 Art. 141. Anything non-commercial, no-derivatives or of unclear rights is
  listed in the catalogue and not downloaded.
- robots.txt, crawl delays and bot checks are respected, never bypassed.
- Nothing by, or sympathetic to, a designated terrorist organisation is collected.
- No Qur'an text is typed or edited.

## Licences

Code is MIT. The source lists, catalogue and manifests are CC0. The notes and decision records are CC BY-SA 4.0.
Third-party material keeps its own licence, as recorded for each item.
