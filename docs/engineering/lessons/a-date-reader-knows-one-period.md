Summary: a date reader made for "Dynasty 18" read "November 1850" as the year 850; give each kind of source its own words and tests.

# The words of a date belong to a period

**What happened (24 December 2026).** The reader of dates (`object-date.ts`) was written for the objects of ancient
Egypt and was right for them. On the later objects it went wrong in new ways: "November 1850" gave the year 850,
"December 1849–January 1850" gave 849 to 850, "1860s–70s" ended in 1869, and "first half 14th century" was the whole
century. Each record was well formed. A photograph of 1850 would have stood in the chapter of the Abbasids.

**The approach that worked.** A list of all distinct date texts of the source, read once with the eye, sorted by their
form. Then a second reader (`later-date.ts`) that knows months, parts of a century, Hijri years, decades and
"printed", and hands the rest to the old one. The years that the museum gives beside its words are used only for a
part of a century, and only when they lie inside the century that the words name.

**How to apply.** Do not widen a rule that works for one period until it fits another. List the distinct values of the
field before you write the rule, and put the odd ones into the test.
