Summary: after a change to a join, print every distinct pair (words of the source → record) with its count and read the list; a random sample of the links shows only the few large sites.

# Read every pair, not only a sample

**What happened (24 December 2026).** A review found 204 objects at a wrong place. After the repair, a random sample
of 150 links was read beside the source text: 149 were right. The sample held 30 links to Memphis, 11 to Dendera and
10 to Karanog, because three excavations gave most of the objects. The one wrong link stood for 107: the Met's
"Southern Asasif" is another valley than the Asasif.

The 56,341 links come from only 720 distinct pairs of a source string and a record. Reading that list took minutes
and found four more wrong rules that the sample had not shown: the town of Hibis was linked to its temple, "Amrah,
el- and Abydos" to one of two sites, a find from two tombs to one of them, and "Athribis" without a region to the
better-known of two cities.

How to apply:
- Count the distinct pairs of any join first. When they are a few hundred, read them all.
- Print the point of the record beside the words. A wrong valley shows in the second decimal.
- Then list the pairs where the source has a word of doubt or of choice ("or", "and", "near", "?") with their `cert`.
- Compare the list before and after a repair with `diff`: only the pairs that the repair is about may change.

**The same day: a check that passes says only what it tests.** The document said "no id lost without an alias", and
the check `ids` tested only the form of the ids. 189 addresses were lost while it passed. See also
`write-the-check-the-doc-promises.md` and `read-samples-of-ingest-output.md`.
