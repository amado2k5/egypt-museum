# A check must refuse the form that is almost right

Summary: a check that looks for well-formed markers passes over a marker with one word missing; write a second pattern for everything that looks like a marker and is none.

On 24 December 2026 seven citations stood in braces without the word `cite:`. The check `cites` tested every marker that it found, and it did not find these, so it was green. The page would have shown them as code.
The same check had passed `{cite:wikidata}` without the number of an entity a few hours before.

What helped:

- `tools/check/cites.ts` now has the pattern `STRAY`: any single brace in the prose that does not begin with `cite:` is a problem.
- The empty case and the almost-right case get a test each, beside the test of the right case.
- When a check is written, ask what a tired writer would type, and feed it that.
