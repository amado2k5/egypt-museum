Summary: a rule that finds nothing today is not tested by the page; when new data comes in, list everything that the rule now does and look at it before the merge.

# A rule without data wakes up

**What happened (24 December 2026).** The section "Then and now" was built when no photograph of our time was in the
data. Its tests passed on made-up records, and the document said: "shows no pair today; the section appears by itself". Then
another branch brought 6,600 pictures of Cairo and 360 lead pictures. In the merge no test failed, and 41 pages had a new
section. Beside the plate of the tombs of Damietta stood a road of today; beside the pyramids of Memphis stood a map
that the page called "a photograph of 2013", because 2013 was the day of its scan. The look kept 14 of the 41.

How to apply:
- After a merge, ask of each rule that reads the new kind of data what it did before and what it does now. Count both.
- When a rule joins two pictures, print the pairs on a contact sheet and look at all of them. Dates and names cannot say
  whether two pictures show one thing.
- Keep the result of the look in a file, and write a test that fails for a pair that is not in the file. So the next data asks for the
  next look by itself.
- A list that names records by their id can also go to sleep. The next merge joined two records of the mosque of al-Hakim, and the
  refusals written for the one that went refused nothing: two refused pictures came back, and no test failed. A list of ids needs
  a check that every id in it is still a record.
- A list that takes "every record with a picture" grows with the pictures. The page "Surprise me" went from 123 to 586 cards and over
  the limit of a page, and only the check `weight` of a full build saw it. Give such a list a limit when you write it.
