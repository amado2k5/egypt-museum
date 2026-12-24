Summary: the Met's API gives one place of an object and its dump gives both; compare the two before you trust one of them.

# A museum's API can hold less than its dump

**What happened (24 December 2026).** The ingest read the records of the Met from its collection API. A shield at the Met
has two places in the open-access dump (`MetObjects.csv`): "Made in Syria | Found Egypt". The API gives only
"Found, Egypt", without a sign that something is missing. 46 of the 6,474 records had two places. One of them has the
word "Egyptian" in the field "culture" of the dump and nothing in that field of the API. For 14 numbers of the dump the
API answers 404. And what the dump calls the county ("Kharga Oasis", for 889 things from one oasis) stands in the field
"state" of the API; the ingest read "county" there and lost the oasis of all 889, until a record that names Egypt only in
that field was left out and looked wrong.

**What it would have cost.** A shield of Syria would have been shown as Egyptian. A record says less than the museum said,
and nobody can see it from the record.

**How to apply.** When a source has a dump and an API, take the list of the fields that both have and compare them for all
records, not for a sample. Keep the fuller one in the work file. Here `met-select` writes the places and the culture of the
dump beside the numbers, and `met.ts` puts them over the fields of the API.
