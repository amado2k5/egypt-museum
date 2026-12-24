Summary: when a document promises a check, write the check before you call the set done; a promised check that does not exist hides real defects.

The architecture document listed "`lang` on every foreign string" under the HTML check. The first version of the
check did not test it, and every other check and the browser check passed. When the test was added on
24 December 2026, it failed on 1,151 pages: Arabic inside English labels, descriptions and source titles, with no
language. axe does not find this, because it cannot know that a word is in another language.

How to apply:
- Before a set ships, read the table of checks in `04-architecture.md` against `tools/check/` and name in the
  document every check that does not exist yet.
- Fix what a new check finds at the lowest shared place (here the template helper `h`), not page by page.
- A passing accessibility tool is not proof of accessibility. It tests what a machine can know.
