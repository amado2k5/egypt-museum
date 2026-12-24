# A number without its unit is a wrong fact

Summary: when a harvested value is a pair (amount and unit, date and calendar, point and globe), carry both parts to the end; a tool that keeps the number and adds the unit it expects will print footballers 183 m tall.

The first step of the Wikidata ingest wrote each quantity as a bare number. The second step added the unit that seemed natural: metres for a height, kilometres for a length, square kilometres for an area. 1,559 of the 1,852 heights in the
harvest are in centimetres. 1,628 records were wrong, and all checks passed, because "183 m" is a valid fact in form. A writer found it while reading the record of one tomb.

What helped:

- Count the units in the raw data first; the table of units then has twelve lines, not a guess.
- Give each kind of thing a range that it can have (a person from 1.2 to 2.3 m, an object under 60 m), and leave out what falls outside.
- Read the extremes by eye. Four areas were wrong in Wikidata itself: a valley of 1,759 m², and two quarters larger than a governorate.
- The test in `tests/measures.test.ts` reads every record, so an older record that comes back through a merge is found.
