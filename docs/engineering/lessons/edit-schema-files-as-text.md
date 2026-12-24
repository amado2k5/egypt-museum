Summary: change the hand-formatted JSON files of `schema/` with a text edit, never by loading and dumping them; a dump rewrites every line.

# Edit schema files as text

**What happened (23 December 2026).** A one-line addition to `schema/kinds.json`, `predicates.json` and
`reaches.json` was made by loading each file in Python and writing it back with `json.dump`. The files have a hand
layout (one entry on a line, aligned). The dump changed thousands of lines, and the diff no longer showed what had
changed. The files were restored with `git checkout` and edited as text.

**How to apply.** Add or change a line with an exact text replacement, then parse the file once to prove that it is
still JSON. The same holds for `site/strings/en.json`.
