Summary: after every change to an ingest rule, read a random sample of the records and a list of well-known ones; counts and passing checks do not show a wrong join.

# Read samples of the ingest output

**What happened (24 December 2026).** The places tool passed every check on its first run: the schema, the ids, the
sources. Reading samples then found one defect after another. The city of Zagazig had no record, because the
gazetteer had given it the GeoNames row of its district. Spanish and Finnish spellings ("Alejandría") were tagged as
English. One record had 84 names. Five districts held names from OpenStreetMap, against the museum's own licence
rule. The islands of Tiran and Sanafir, and the towns of Halayeb and Shalateen, each had two records: the unit of
the administrative list and the Wikidata entity. No check could have found these: each record was well formed and
had a source.

**The approach that worked.**

- A small script with four modes: `known` (a fixed list of well-known places, with "MISSING" when one has no
  record), `sample <seed>` (random records), `find <words>` and `stats`.
- A flag on the tool that prints examples of what it leaves out, for each reason (`--dry --why`).
- A diff of the tool's counts between two runs. A count that moves when it should not is a defect.
- For a rule that changes text (the spacer), a sample of the changed records read one by one, before the rule is
  kept.

**How to apply.** Do this for every ingest tool before its first commit, and after every change of a rule. Put the
well-known cases into a test when the rule is a pure function.
