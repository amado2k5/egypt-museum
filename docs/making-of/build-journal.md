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
