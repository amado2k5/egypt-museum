Summary: when an ingest change makes new records or new relations, compare a derived field of every record before and after (the chapter, the reach), and count what the tool drops for each property; a new record changes its neighbours, and a statement that is dropped prints nothing.

# A new record changes its neighbours

**What happened (24 December 2026).** The page of the rulers was thin because the Wikidata tool lost the statements
of rule without a word. A statement "position held: pharaoh, from 1479 BCE to 1457 BCE" became a relation only where
the office was a record, and a fact only where the label of the office was in the harvest of labels. The entity
"pharaoh" was in the stored file with an unmapped type, so it was neither: 833 statements of the property P39 and 928
of P97 were lost on records of this tool, and the run printed no line about them. The same gap loses about 25,000
statements of other properties (language, citizenship, period), which this work did not repair.

Three more defects showed only by comparing all records, not by reading the page that was being repaired:

1. The new record `topic/pharaoh` has the dates 3150 BCE to 30 BCE, so its chapter is "Before writing". The store
   passes a chapter along the relation `held_office` to a record that has none. 92 people moved to "Before
   writing", 64 of them out of their right chapter. A dump of `id, chapter` for all 115,331 records before and
   after showed it in one diff.
2. A record of islam.museum carried the Wikidata id of another man (a commander who died in 1009; the id is that of
   an Abbasid governor who died in 789). The join by id put the governor's years on the commander. Three relations
   of the old data already pointed to him and to a second such record.
3. The source gives "pharaoh" with no date to queens consort, princes, architects and high priests. The record of
   each has a description that says so.

**The approach that worked.**

- Measure the loss per property before the change: for each statement, is the target a record, is its label
  known, and what does the tool write. The table of counts named the cause in one run.
- Export the committed state to a scratch folder (`git archive HEAD data schema site tools | tar -x`) and run the
  same dump on both trees. Compare a field that the store derives (the chapter) for every record.
- Compare the years of life before a join by an id of another source (`samePerson` in
  `tools/ingest/lib/rule.ts`), and print each contradiction at every run.
- Read every row of the page after the change, with the description of the record beside it. A tool that prints
  the rows (`tools/dev/rulers.ts --rows`, `--doubt`) makes this possible for 700 rows.

**How to apply.** After a change that adds records or relations: diff the ids, diff the chapter of every record,
and read the list of what the tool left out. A count of zero lines printed is not a count of zero statements lost.
