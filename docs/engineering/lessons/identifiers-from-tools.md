Summary: never write an identifier (a Wikidata id, a PeriodO id, an accession number, a page number) from memory; look it up with a tool and check the label that comes back.

On 24 December 2026 the first draft of `schema/periods.json` held six Wikidata ids typed from memory. A check
against the dump and the Wikidata API showed that three were wrong: one was a galaxy, one a video game, one an
unrelated military campaign. A wrong identifier looks exactly like a right one.

How to apply:
- Find an identifier by searching the harvested data or the source's API, and read back its label and dates.
- Keep the expected label beside a hand-entered identifier where the file allows it, so a check can compare.
- The same rule holds for page numbers in citations: `tools/cite/verify.py` must confirm each one.
