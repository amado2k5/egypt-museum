# A name is not a person: check the age of the record that a link leads to

Summary: when a link leads to a person or a place, compare the years and the description of the record, not only its id; 14,000 people share names over 5,000 years.

**What happened.** The list of people to start with named `person/pachomius`. The record exists, so every check passed.
It is a bishop who was born in 1935; the saint of the 4th century is `person/pachomius-the-great`. In the account of
Minya the name Harun al-Rashid led to another caliph, `person/al-rashid`, and the guide's Heqanakht was a viceroy of Kush
and not the farmer whose letters survive.

**Why.** Ids are made from names, and 14,000 people share names over 5,000 years. "The id exists" says nothing about who
it is.

**What to do.** When you link a person or a place, read the description and the years of the record, not only its id. A
list of links to people now gives a year for each (`schema/search-guides.json`), and the build compares it. To look for
such links in the prose, list every linked record whose name another record also has, with the years of both.
