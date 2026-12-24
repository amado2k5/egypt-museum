# Build journal of egypt.islam.museum

One dated entry for each completed set of work: what the set was, the decisions it took, what went wrong and how it
was fixed. Times are UTC. Figures are copied from command output of the session that wrote the entry.

## 24 December 2026 · Set 1: learn, design, and write it down

**What the set was.** No museum code yet. The set is the reading and the documents that the build will follow:

- the pitfalls of islam.museum's engineering and how this museum avoids each
  (`docs/engineering/01-lessons-from-islam-museum.md`);
- the concept, the visitors and their journeys (`02-concept-and-journeys.md`);
- the design system (`03-design-system.md`);
- the architecture (`04-architecture.md`);
- hieroglyphs as text (`05-hieroglyphs.md`);
- the decision record (`decisions.md`), the first lessons (`lessons/`), and an inventory of the harvested
  material (`research/data-inventory-2026-12-24.md`);
- the first three checks (`hygiene`, `encoding`, `doclinks`), six unit tests, and the validate workflow that runs
  them on every pull request.

**The decisions it took.** Thirty-three are in `decisions.md`. The ones that shape everything else:

- The museum has two axes, the River (where) and the Ribbon (when). Every record has an address on both, and so
  has four neighbours: earlier, later, upstream, downstream.
- Thirty chapters of equal visual weight. Twenty of them come after Cleopatra.
- Records are kept in git as JSON Lines, a generator written for this museum builds the pages, and one Worker
  serves them from the folder `egypt/` of islam.museum's R2 bucket. Only changed files are uploaded.
- Two themes, each with a reason from Egypt: gold on the black of the silt, and the scribe's black and red inks on
  papyrus.
- Hieroglyphs are laid out by the build and shipped as real text.

**What went wrong and how it was fixed.**

- The desktop app refused to write the live board at the path the prompt names
  (`/Volumes/LaCie/egypt-museum-raw/making-of/live/status.js`), because that path is outside this session's working
  folder. The board now lives in the session's own `making-of/live/` folder and is shown in the app's browser pane.
- A time typed by hand on the board was wrong by 45 minutes. The board is now written only by
  `tools/making-of/board.mjs`, which stamps the real time and reads the counts from git and GitHub.
- The LaCie is exFAT, which has no symbolic links. All repository work moved to a clone inside an APFS disk image
  on the LaCie (`/Volumes/egypt-build/egypt-museum`).
- The hieroglyphic font on the drive (Noto Sans Egyptian Hieroglyphs) cannot stack signs into groups and has no
  Extended-A signs; measured with fontTools. The plan changed to build-time layout with the NewGardiner font,
  to be confirmed by a three-browser test in the next set.
- The new `hygiene` check found that the harvest manifest is 21.7 MB, above the 9 MB limit set for one file. The
  manifest is the groundwork's one growing file, so it has a named exemption with its own ceiling of 90 MB.
- islam.museum's legacy R2 clean-up script protects only five named folders, and `egypt/` is not one of them. It
  is recorded as a lesson, and the fix is part of the pull request to islam.museum at the end.

## Set 2a · Shared development tools (24 December 2026)

**What the set was.** The development dependencies with pinned versions, the TypeScript configuration, the type
check in the validate workflow, and the list of paths that git admits for the site's code and content. It was
shipped apart from the rest so that three helper agents (the deploy tools, the map tiles, the hieroglyph engine)
could start from the same base without editing the same files.

**What CI said.** The validate workflow passed on the pull request (number 8).

## Set 3 · The first records (24 December 2026)

**What the set was.** The schema and the first 22,639 records of the museum's graph, in `data/` as JSON Lines:

- `schema/`: the thirty chapters with their dates and sources, the eleven reaches, the classes, the kinds, the
  predicates, the licence classes, the sources, the holders, the table that maps a Wikidata type to a class and a
  kind, and the museum's caution patterns;
- `tools/ingest/`: a small library (ids, slugs, shards, dates, licences) and the first four tools: `base` (the
  chapters, reaches, sources and holders), `wikidata-compact` and `wikidata`, and `islam-museum`;
- the records: 14,152 people, 2,293 works, 1,987 monuments and sites, 1,399 objects, 828 sources, 697 groups, 534
  events, 331 subjects, 210 museums and libraries, 85 deities, 82 states and dynasties, the 30 chapters and the 11
  reaches. 2,085 of them are read-only copies of islam.museum's records about Egypt, each with a link back;
- four new checks (`safety`, `ids`, `schema`, `sources`) and 15 more unit tests.

Places are not in this set. All records of the class `place` come from one tool, which needs the district
polygons and the river line that the map agent is making.

**The decisions it took** (D34 to D39 in `decisions.md`).

- The dates of the eleven ancient chapters follow the chronology of the UCLA Encyclopedia of Egyptology, read from
  PeriodO, so that every boundary has an identifier.
- islam.museum's records keep their own ids. Its rulings (680 works of the kind `fatwa`) are not copied: this
  museum describes and does not prescribe.
- Wikidata's 135,762 entities were reduced by stated rules, and the tool prints the count of each rule at every
  run. The largest: 62,023 entities have no English label (most are mosques and villages, which the places tool
  lists on their place); 11,253 mosques have a name and a point and nothing more.
- The hard block removed 56 entities at the first step and 10 more later. Beside it, the museum's own caution
  rule left out 55 people and 1 event whose short Wikidata description names violence, crime or detention.

**What went wrong and how it was fixed.**

- Three Wikidata identifiers in the first draft of the chapters were typed from memory and were wrong (a galaxy,
  a video game, an unrelated campaign). All identifiers were then verified against the harvested data and the
  Wikidata API, and three museum identifiers typed later were caught by the same verification before they were
  used. Lesson: `identifiers-from-tools`.
- The tools first ran in the wrong order, which would have given islam.museum's records second-choice ids. The
  data was not yet committed; it was deleted and made again in the right order. Lesson: `ingest-run-order`.
- The new checks failed on their first run: 3 lines with unbalanced direction marks and 13 labels with stray
  spaces, all from the source. One function now tidies every string where records are written. The checks were not
  changed. Lesson: `checks-find-source-defects`.
- A search of the people records for hard cases of the content-safety rule found records that named no listed
  organisation and still did not belong in the museum (for example a description that named a follower of a
  leader of one). That is why the caution rule exists.
