# Engineering notes of egypt.islam.museum

Read these before you change the museum. They are written so that the next agent, or the next country's museum,
can continue without asking.

| File | What it holds |
|---|---|
| `01-lessons-from-islam-museum.md` | The pitfalls found in islam.museum's engineering, and how this museum avoids each |
| `02-concept-and-journeys.md` | The concept, the visitors and their journeys, the halls, the page of a record |
| `03-design-system.md` | Colour, type, space, layouts by screen, Room mode, motion, components, key screens |
| `04-architecture.md` | Repository layout, data model, ingest, generator, hosting, media, graph, search, maps, checks, workflows |
| `05-hieroglyphs.md` | Hieroglyphs and the other scripts as text: what fonts and browsers do, the plan, the test |
| `06-hosting-and-deploy.md` | The site Worker, the bucket layout, the deploy tools and workflows, the guards, roll back, the founder's runbook |
| `07-maps.md` | The basemap in two styles as PMTiles: sources, method, measured sizes and times, colours, credit lines. The geometry files of `schema/geo/` and the place functions `locate` and `riverKm` |
| `08-places.md` | The place records: sources, how entries are matched to the administrative list, names (the romaniser, the spacer, language tags), what is left out, ids and the River, places where sources disagree |
| `09-graph-service.md` | The graph service: what Neo4j holds and what it leaves out, the sync and its guards, the Worker's endpoints, the first sync, the Free limits, a paused or deleted instance |
| `15-stories.md` | Stories: the format of a story file, the reading page and the slide show, the shape of a walk, a tour and an exhibit, the rules where the Qur'anic accounts and Egyptology meet, the checks before a commit |
| `13-media.md` | Pictures: the media record, the AVIF benchmark, derivatives, packs and their index, the check `licences` |
| `12-chapters.md` | The guide for the writer of an account: the file, the shape of a chapter, sources and the page reader, old books, the frame and the hard rules, the language, the checks before a commit |
| `11-search.md` | The names index: the keys of a name, the files, the lookup and its ranking, similar spellings, the check |
| `10-library-and-citations.md` | The library: source records for the books and for the documents on modern Egypt, the citation markers and their checker, the search helper, the check `cites`, the data for "In the library", the OCR of the books on the LaCie |
| `14-calendar.md` | The calendar of the Time hall: the pages of the centuries, years and days, the rules that put a record on a page, the rulers in order and their gaps, Today and Surprise me, the numbers, the defects that the calendar makes visible |
| `16-connections.md` | The Connections explorer: the two views, the address as the state, what the script asks, a way that means something, no script and no service, the local stand-in service |
| `17-plates.md` | The plates of the Description de l'Égypte and the gallery of early pictures: the hand-written tables, what a plate shows, what "early" means, the pages, the numbers, the limits |
| `18-open-points.md` | What is doubtful, missing or not yet proved, and the questions for the founder |
| `19-short-accounts.md` | How to write the short account of a record, and what went wrong with it |
| `20-next-country.md` | The handover to whoever builds the next country museum: the costly mistakes, what to change in a copy of this engine, what all the museums share, and the list of engine repairs for the other museums (add yours) |
| `21-open-api.md` | The open API and the MCP server for AI assistants: the addresses, the packs, what an answer holds, how AI learns of it |
| `decisions.md` | Every decision with its reasons, the options set aside, and how to reverse it |
| `lessons/` | Working memory: one lesson per file. Read the folder again after every compaction |
| `research/` | Dated notes: the data inventory and other measurements |

Related, outside this folder:

- `docs/kickoff/fable-kickoff-draft.md`: the founder's commission (the prompt) and his answers. It is the
  specification.
- `docs/making-of/build-journal.md`: one dated entry per completed set of work.
- `START-HERE.md` and `GROUNDWORK.md`: what the harvested material is and where it is on the drive.

The order of work: learn (01), design (02, 03, 05), architecture (04), then build in sets. A set ends with a
commit, a pull request, a CI run and a merge. When the build teaches something, the document that covers it
changes in the same pull request.
