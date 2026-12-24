# egypt-museum

The source of **egypt.islam.museum**: a free, open, all-digital museum of the whole history of Egypt, from the first
people in the Nile valley to today, and the first of a family of country museums of
[islam.museum](https://islam.museum).

AI agents designed and built it: Claude Fable 5.2 began the work, and Claude Opus 5.6 went on with it. The first
prompt is in `docs/kickoff/`, the diary of the work in `docs/making-of/build-journal.md`, and every decision, with its
reason, in `docs/engineering/decisions.md`. The site says the same on its page "How it was made".

## What is here

| Folder | What it holds |
|---|---|
| `data/`, `schema/` | the records (people, places, monuments, objects, events, works, sources), one JSON object on each line, and the rules they follow |
| `content/en/` | the chapters, the stories and the pages about the museum, each fact with its citation |
| `derived/` | what the tools work out from the records and the sources |
| `site/` | the generator that turns the records into pages: templates, styles, scripts, strings |
| `workers/` | the two Cloudflare Workers: one serves the files, one answers questions about the graph |
| `tools/` | the ingest of the sources, the citation tools, the checks, the deploy |
| `tests/` | the tests |
| `docs/engineering/` | how it works; start with `README.md` there |
| `scripts/`, `catalogue/`, `manifests/`, `sources-*-decisions.md` | the harvest: its scripts, its source lists, a decision for every source, and the manifest of every file with its source, licence and checksum |

The downloaded material itself is not in git: hundreds of gigabytes of books, images, maps and data. It lives on a
working drive and can be fetched again from the source lists.

## Build it

Node 24 or later is enough; the pages need no other service.

```sh
npm ci
npm run build     # writes dist/
npm test
npm run check     # the checks on the built pages
```

The country is a setting and not a constant: `site/config/` and `scripts/countries/` hold what is Egyptian about this
museum.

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
