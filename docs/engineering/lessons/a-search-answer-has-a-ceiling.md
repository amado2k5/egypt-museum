Summary: the API of the Art Institute of Chicago gives at most 1,000 results to one question and does not call it an error; ask in slices and compare the total.

# A search answer has a ceiling

**What happened (24 December 2026).** The first harvest of the Art Institute of Chicago asked once for the place Egypt
and kept 998 records. The ceiling of the search is 1,000 (`/artworks/search` gives no page beyond them). The answer
names the total (`pagination.total`), but nothing fails. 280 records were missing: the ones at the end of the order of
relevance, among them 28 of the 65 Fatimid pieces.

**How to apply.** Compare the number of the records that you kept with the total that the source names, and stop when
they differ. A number close to a round one is a warning. When a search has a ceiling, cut the question into slices (by
date, by department) that each stay below it.
