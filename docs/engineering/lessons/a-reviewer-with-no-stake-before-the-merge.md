Summary: before a large set is merged, a fresh agent with no part in it reviews it against the brief; check each finding against the data, turn the reviewer's own measure into a script, and count before and after each fix.

# A reviewer with no stake, before the merge

**What happened (24 December 2026).** The place records (17,801 at that time) passed all 16 checks, 427 tests and
the browser check, and the author had read samples after each of sixteen runs. A fresh agent that had not seen the
work then read the set against the founder's brief and said that it must not go live. It was right. Sohag and
about twenty other cities had no page: they were inside the record of their district. About 675 villages had two
pages. Former Israeli settlements in Sinai were shown as settlements of Egypt today. Sites in Israel and in Sudan
lay in Egyptian districts. A place page said "Attested 2600000 BCE to 2100". 11,666 relations cited a source that
did not hold the fact.

**Why the author did not see it.** The author's samples looked for the defects that the author already knew: wrong
joins of the kind that had been fixed before. The reviewer looked from the side of a visitor and of the brief: is
this neutral, is this the licence, would a person from this town find it. No check of the repository asks those
questions.

**What to do.**

- Ask for the review before the merge, not after. The pull request of this set was open and green; it was not
  merged until the findings were fixed.
- Give the reviewer the brief and the design documents, not the author's summary of the work.
- Treat the report as data. Check a sample of each finding against the records before any fix: every sampled
  finding of this review was real, but the cause was often not the one that the report guessed.
- Turn the reviewer's own measure into a script and keep it (here: pairs of records in one district within 3 km
  with the same name). Run it before the first fix and after each one. The count went from about 675 to 135, and
  the script showed which rule moved it.
- Add a `--trace` option to an ingest tool as soon as one join is not understood. One traced village ("candidates:
  none") showed the cause of 500 double pages.
- Write down what is still wrong when the fixing stops (`08-places.md`, section 11).
