Summary: compare the ids of the published version with the new ones after every change of an ingest rule; a rule that joins or drops records also takes addresses away.

The fixes after the second review of the places joined double pages and left out entries that are no places. Every
test and all 17 checks passed, and the second run was byte-identical. Still 169 ids that `origin/main` had published
were gone, and none had an alias, so 169 addresses would have led nowhere. Nobody saw it because each stage was
compared with the stage before it, and the message of a stage counted "gone" records as a success: a double page
less.

A second loss of the same kind was hidden in it. A rule that joined the city of the list with the city of Wikidata
gave the record the name of the list ("Aswan El Gedida"), and the page "New Aswan" of the published version was gone.
The list of lost ids showed that at once; the counts did not.

How to apply:
- Take the ids of the published version (`git show origin/main:data/…`) and list every one that no record holds. For
  each one ask where its address leads now.
- Read that list. It is short, and each line is either a duplicate, an entry that was left out on purpose, or a
  mistake of the new rule.
- Let the tool carry the rule: `tools/ingest/lib/formerids.ts` makes the aliases and stops the run when an id would
  be lost. A tool that joins or drops records needs the same step.
- Compare a rerun with the published records, not only with the last run.
