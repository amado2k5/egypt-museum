# The calendar of the Time hall

This document says what the calendar pages are, which rules put a record on a page, and why. It gives the numbers
of the build of 24 December 2026, and it says what is not done.

Code: `site/lib/calendar.ts` (the rules, as pure functions), `site/templates/calendar.ts` (the pages),
`site/styles/calendar.css`, `site/scripts/today.js`, `site/scripts/surprise.js`, `schema/rulers.json` (the words
and offices of rule that belong to Egypt). Tests: `tests/calendar.test.ts`. Decisions: `decisions.md`,
D-calendar-1 to D-calendar-13.

## 1. The pages

| Address | What it shows |
|---|---|
| `/time/centuries/` | Every century that a dated record names, with the count of its records |
| `/century/<n>/`, `/century/<n>-bce/` | The years of the century; the chapters that it falls in; the rulers with years of rule; the records of the century in groups (events, people, states and dynasties, monuments and sites, works, objects, groups and institutions), each with its date in words; the years of the century that have a page; the century before and after that have a page |
| `/century/<n>/<group>/` | The whole list of one group, 100 on a page, where the century page shows only a part |
| `/year/<n>/`, `/year/<n>-bce/` | The same groups for one year; the Hijri years from 622 CE, marked as computed; the rule of the page in plain words |
| `/year/<n>/<group>/` | The whole list of one group of a year |
| `/day/` | The twelve months with their days as links |
| `/day/<mm-dd>/` | Events, births, deaths and other records that a source dates to this day, in the order of the years |
| `/time/today/` | With scripts: goes to the page of today's date. Without scripts: the twelve months |
| `/time/rulers/` | The rulers in the order of time, under the thirty chapters, with the gaps of the records |
| `/surprise/` | With scripts: goes to one well-illustrated page, chosen by chance. Without scripts: the list as cards |

The Time hall and the "Ways in" of the home page link to the rulers, to Today and to Surprise me. A date on a record
page links to the page of its year, or of its century where the date is less exact.

The addresses of the centuries, years and days existed before this work. The first form of these pages was in
`site/templates/axes.ts`. Section 6 lists what was wrong in it.

## 2. Which record is on which page

The calendar lists seven classes: event, person, state, monument, work, object, group. A place, a subject and a
deity are not listed, as before.

**A year page** lists a record when a source dates it to that year, to a month of it or to a day of it
(precision `year`, `month`, `day`). A date with the precision `circa`, `decade`, `century` or `millennium` is never
on a year page. The page says two things in plain words: "Two things in the same year are not thereby connected",
and that a coarser date is on the page of the century.

**The two dates of a record** mean one of two things, by its class:

- For a person they are birth and death. For an event, a state, a group and a monument they are a beginning and
  an end. Each date is a moment of its own: the person is on the year page of the birth and on the year page of
  the death.
- For an object and a work they are one statement: "made between the first year and the second". Such a record
  is on no year page, unless both dates are the same year. It is on a century page when the span is 100 years or
  shorter; then every century that the span touches lists it. An object or a work with a last date only (63
  records) is on no calendar page.

**A century page** lists a record when its date names the century: every precision but `millennium`. A person is
listed in the century of birth and in the century of death. A state, an event, a group and a monument are listed
in every century from the first date to the second.

**A day page** lists a record for each date that a source gives to the day. A date of the Julian calendar stays
under the day and month that the record gives, and the words "Julian calendar" stand beside it. The museum does
not convert it. A day with no record has a page that says so.

**A date after the year of the build** gets no page. The build prints the record.

**The words beside a record** are the dates of the record as its own page gives them: "born 1222, died
10 November 1290", "about 1550 BCE to about 1458 BCE", "the 15th century BCE", "until 1906". The calendar adds
no word of its own ("made", "founded", "ended").

**How many records a page shows.** A century page shows 24 records of each group, a year page 48, a day page 300,
chosen by importance. Where a century or a year has more, the page says how many there are and links to the whole
list.

## 3. The rulers in order

No record has the kind "ruler". A record says in three ways that a person ruled:

1. **An office of rule.** A relation `held_office` to one of three office records (`topic/sultan-of-egypt`,
   `topic/king-of-egypt`, `topic/president-of-egypt`), or a fact `office` with a label that names Egypt or a
   pharaoh ("Governor of Egypt for the Abbasid Caliphate", "Mamluk sultan", "Beylerbey of Egypt", "khedive",
   "praefectus Aegypti", "Pharaoh of the Nineteenth Dynasty of Egypt"). The years come from the qualifiers `from`
   and `to` or from the field `at`.
2. **A relation `ruler_of`** to a listed state.
3. **A word of rule** in a fact `occupation` or `title` ("sovereign", "monarch", "caliph"), for a person who is a
   member of a ruling house. A ruling house is a numbered dynasty (a state record with `x.dynasty`) or one of ten
   listed houses. Such a row has no years of rule.

A label that names no country ("king", "queen regnant", "caliph", "sultan", "wali") counts only for a member of a
ruling house. A row with no years is left out when the person's own description has a word of doubt: "consort",
"nomarch", "prince", "princess", "priestess", "mother of", "son of", "daughter of". Two statements are on a list
of exclusions with the reason. All these words and ids are in `schema/rulers.json`, not in the generator.

**Where a row stands.** A row with years stands under every chapter in whose own years it has a year. A rule
that goes on from one chapter into the next is in both. A row with no years stands under the chapter of its
numbered dynasty, or else under the chapter of the person. For a person with no years of
rule the page shows the years of life, marked as life, and the description of the record. The rows with no years
of one house stand in the order of the dates of the people, not in the order of rule: the records do not give the
order of rule.

**A gap** is a run of whole years, of the years that are the chapter's own, that no row with years covers. Where
two chapters overlap, a year belongs to the shorter one (`chapterForYear`). The list begins with the first row that
has years; the years before it are no gap. The page writes for a gap: "The museum has no record that gives the ruler
of these years yet." A chapter with no row that has years shows no gap: it says that the records give no years of
rule, or that the museum has no record of its rulers. The museum fills no gap from memory.

A century page and a year page show the rows with years that touch them, with the words "Only a ruler whose years
of rule a record gives is listed. The list can have gaps."

## 4. Today and Surprise me

`/time/today/` loads `today.js`: three statements that read the month and the day from the clock of the device
and go to `/day/<mm-dd>/`. `/surprise/` loads `surprise.js`: it takes the links of the list on the page and goes to one,
chosen by chance. Both use `location.replace`. No personal data is read, stored or sent. Each script is a
file of its own; the pages have no inline script.

The list for "Surprise me" is fixed at build time: the records of importance 1 for which the function `thumb` of
the site gives a picture (it gives none for a picture with the flag `prophet-depiction` or `human-remains`).

## 5. The numbers of the build of 24 December 2026

The numbers come from the output of the build and from the built files.

| Family | Pages | Largest page | Its size in bytes |
|---|---|---|---|
| Century pages | 89 | `/century/14/` | 54,970 |
| Lists of a group of a century | 395 | `/century/15-bce/objects/16/` | 63,121 |
| Year pages | 1,811 | `/year/2011/` | 36,189 |
| Lists of a group of a year | 192 | `/year/1849/objects/` | 36,293 |
| Day pages | 366 | `/day/01-01/` | 75,378 |
| The index of the days | 1 | `/day/` | 25,470 |
| The index of the centuries | 1 | `/time/centuries/` | 18,660 |
| The rulers in order | 1 | `/time/rulers/` | 120,130 |
| Today | 1 | `/time/today/` | 25,485 |
| Surprise me | 1 | `/surprise/` | 64,580 |

- The calendar is 2,858 pages. The build counts them as the family `page:calendar` (2,858) in
  `_meta/build.json`. The whole museum is 127,353 pages.
- The line of the build: "calendar: 89 centuries, 1811 years, 366 of 366 days with a record, 587 list pages, 311 rulers and 40 gaps, 123 pages to surprise, 2 records with a date in the future left out".
- Before this work the build had 69 century pages, 2,077 year pages and 367 day pages (366 days and the index),
  and 127,009 pages in all.
- Time: the stage "calendar" took 2,511 ms of a build of 164.2 s. The stage "chapters, reaches and
  crossings" took 2,556 ms; before this work it held the calendar and took 3,366 ms of a build of
  136.8 s. A build earlier on the same day, before the last change of the rulers list, took 107.3 s, with 2,327 ms
  for the calendar. The Mac ran
  other jobs, and the builds wrote to two RAM disks, so the totals do not compare exactly. The stages do: the
  two stages together took 3,366 ms before and take about 5,000 ms now.
- The limit of a page is 200,000 bytes. The stylesheet is 39,896 bytes of 60,000.
- The rulers page has 311 rows: 170 places of a row with years (a rule in two chapters stands twice), 149 rows with no
  years, and 40 gap rows.
- "Surprise me" has 123 pages. All are objects: no record of another class has a picture.
- The check `search` fails with 21,547 problems on this build and on the build of the commit before this work;
  the lines that it prints are the same. The calendar did not cause it and does not repair it.
- All 366 days have a record. 29 February has 9 records, the fewest; 1 January has 264, the most.

### The rulers and the gaps, chapter by chapter

"Rows with years" counts a rule under each chapter in which it has a year.

| Chapter | Rows with years | Rows with no years | Years with no ruler on record |
|---|---|---|---|
| 1 Before writing | 1 | 9 | 3219 BCE to 2951 BCE |
| 2 Early Dynastic Egypt | 0 | 9 | no row has years |
| 3 The Old Kingdom | 0 | 20 | no row has years |
| 4 The First Intermediate Period | 0 | 7 | no row has years |
| 5 The Middle Kingdom | 0 | 25 | no row has years |
| 6 The Second Intermediate Period | 0 | 6 | no row has years |
| 7 The New Kingdom | 0 | 19 | no row has years |
| 8 The Third Intermediate Period | 1 | 9 | 1086 BCE to 673 BCE |
| 9 The Late Period | 1 | 2 | 663 BCE to 333 BCE |
| 10 Ptolemaic Egypt | 2 | 20 | 332 BCE to 82 BCE; 79 BCE to 59 BCE; 54 BCE to 31 BCE |
| 11 Roman Egypt | 2 | 0 | 30 BCE to 54 CE; 60 CE to 65 CE; 70 CE to 393 CE |
| 12 Byzantine and Coptic Egypt | 0 | 0 | no record of a ruler |
| 13 The Arab conquest and the Rashidun | 2 | 0 | 639 CE to 657 CE; 659 CE to 660 CE |
| 14 Umayyad Egypt | 5 | 0 | 661 CE to 663 CE; 683 CE to 726 CE; 736 CE to 749 CE |
| 15 Abbasid Egypt | 81 | 1 | 818 CE to 819 CE; 858 CE to 866 CE |
| 16 The Tulunids | 3 | 2 | 869 CE to 904 CE |
| 17 The Ikhshidids | 1 | 3 | 936 CE to 968 CE |
| 18 The Fatimids | 0 | 9 | no row has years |
| 19 The Ayyubids | 2 | 1 | 1171 to 1197; 1201 to 1248 |
| 20 The Bahri Mamluks | 28 | 1 | 1261 to 1276; 1300 to 1307; 1311 to 1340 |
| 21 The Burji Mamluks | 23 | 2 | 1439 to 1452; 1497 to 1500 |
| 22 Ottoman Egypt | 8 | 1 | 1525 to 1565; 1568 to 1586; 1591 to 1752; 1754 to 1767; 1770 to 1783; 1786 to 1797 |
| 23 The French expedition | 0 | 0 | no record of a ruler |
| 24 Muhammad Ali and his successors | 3 | 3 | 1855 to 1862 |
| 25 The Khedivate | 1 | 0 | 1880 to 1881 |
| 26 The British occupation | 1 | 0 | 1882 to 1891; 1915 to 1921 |
| 27 The Kingdom of Egypt | 1 | 0 | 1922 to 1951 |
| 28 The Republic under Nasser | 3 | 0 | 1955 to 1966; 1968 to 1969 |
| 29 The Republic under Sadat and Mubarak | 0 | 0 | no record of a ruler |
| 30 Egypt today | 1 | 0 | 2011 to 2012; 2015 to 2026 |

The records of these people give no office of rule, no relation `ruler_of` and no word of rule beside a ruling
house, so the list does not hold them: Hatshepsut, Thutmose III, Akhenaten, Psamtik I, Alexander the Great,
Amr ibn al-As, Ahmad ibn Tulun, Hussein Kamel of Egypt, Fuad I of Egypt, Farouk of Egypt, Gamal Abdel Nasser,
Anwar Sadat, Hosni Mubarak, Mohamed Morsi, Abdel Fattah el-Sisi. This is a list of examples that a tool
checked, not the whole list of missing rulers.

## 6. What was wrong in the first form of these pages

The first form was the function `calendarPages` in `site/templates/axes.ts`. It is gone; `axes.ts` keeps the
chapters, the reaches and the crossings.

1. **A span of making was read as a year.** An object of "664 to 525 BCE" was listed on the page of 664 BCE with
   the word "made". 23,673 objects were listed in this way.
2. **Pages of the future.** The pages `/year/2300/` and `/year/2500/` and the 23rd and the 25th century existed,
   each for one object. The record has the year 2300 or 2500 CE where the text of the source means a year BCE
   (`object/si-nmah-2397`, `object/penn-e2553b`).
3. **Records were hidden with no word.** A day page showed 100 records at most. 1 January has 264; the page did
   not say that 164 were missing.
4. **No Julian note.** A day of the Julian calendar was listed with no word about the calendar.
5. **Words that no record says.** "made", "built or founded", "began", "ended".
6. **A century page showed little.** It listed only records of importance 1 and 2 with an exact date. It did not
   show its years, its chapters or its rulers. It had no link to the century before or after. A record with the
   precision "about" or "century" was on no calendar page at all.
7. **A year page did not say its rule.** It had no sentence about two things in one year, no Hijri year, no
   chapter. It showed 100 records and no way to the others.
8. **The chapter of a year** was the first chapter that holds the year, not the shortest one (880 CE was Abbasid
   and not Tulunid).

## 7. Defects of the records that the calendar makes visible

The calendar shows what the records say. These defects are in the sources or in the ingest. They are not repaired
here.

1. **Two objects with a first date in the future.** `object/si-nmah-2397` (the date text is "-2300 to -1780
   (B.C.)"; the record has 2300) and `object/penn-e2553b` (an object of the Fifth Dynasty; the record has 2500).
   The calendar leaves them out and the build prints them. 33 dates of 31 records are after 2026; the others
   are "about" dates that reach no calendar page (for example `object/met-552158`: 3500, from "ca. 90,000–35,000
   B.C.").
2. **A day number read as a year.** Three objects of the Smithsonian have the date text "January 4-9, 1868" or
   "January 6-10, 1868", and the records have the years 4 to 9 and 6 to 10 (`object/si-chndm-1917-4-37`,
   `object/si-chndm-1917-4-38`, `object/si-chndm-1917-4-893`). They are in the list of the objects of the 1st
   century.
3. **"After" read as a date.** 37 objects have an exact first date, no second date, and the word "after" or the
   words "or later" in the description (for example `object/met-552141`: "after 600 CE"). The record page says
   "Dated 600 CE" beside the text of the source, and the page of the year 600 lists the object.
4. **A dynasty that ends 1,400 years late.** `state/twenty-second-dynasty-of-egypt` has the first date 945 BCE and
   the second date 715 CE in its source (Wikidata). Every century page from the 10th century BCE to the 8th
   century CE lists it.
5. **A sultan of Zanzibar as Sultan of Egypt.** `person/hamoud-bin-mohammed-al-busaidi` has the office "Sultan of
   Egypt" from 1896 to 1902 in its source; its own description is "Omani sultan of Zanzibar". The list of
   exclusions of `schema/rulers.json` leaves the statement out. The second exclusion is `person/cleopatra-thea`
   ("Queen of Seleucid Empire").
6. **1 January.** 199 of the 7,743 births to the day are on 1 January, and 47 of the 4,577 deaths. An even
   spread gives about 21 and 13. A source may give 1 January where it knows only the year. This is not checked.
7. **Words of the sources on the rulers page.** Baibars II has two rows (1308 to 1309 and 1309 to 1310). Zakaria
   Mohieddin is "President of Egypt" in 1967. Tusun Pasha and Ibrahim Pasha have the office "Beylerbey of Egypt"
   with no years. Necho I is "king" from 672 to 664 BCE; his description is "Ancient Egyptian ruler of the city of
   Sais". The page shows these as the records give them.
8. **Ten people are left out by a word of doubt** (section 3): Ahhotep II, Alexander Helios, Amenirdis I,
   Ankhtifi, Arsinoe II, Intef the Elder, Nefertari, Nizar, Nofret II, Sesheshet. Their records have a word of rule
   and a description that names a consort, a prince, a princess, a nomarch or a mother.
9. **A first date of 9890 BCE.** Two objects of the Penn Museum of the Middle Kingdom have the date text "19890 -
   1630 BCE", and the records have 9890 BCE to 1630 BCE (`object/penn-e3920`, `object/penn-e4971`). The first form
   made the page `/year/9890-bce/` for them. A span is on no year page now, and this span is too long for a
   century page.
10. **A Julian day in a modern year.** 100 dates of death and 27 dates of birth have the Julian calendar, some in
   the 19th century (Ibrahim Pasha: "died 10 November 1848 (Julian calendar)"). The page shows the calendar as the
   record gives it. Whether the source is right is not checked.

## 8. What is not done

- "Active" for people. A person is listed by birth and by death only (D-calendar-4).
- The relation `successor_of` is not read for the rulers (D-calendar-9).
- A co-regent ("mitregent") and a regent are not listed as rulers.
- The rulers page has no pictures and no Arabic names.
- A visitor with scripts cannot read the list at `/surprise/` or the months at `/time/today/`. The months are also
  at `/day/`.
- The browser check measures `/time/today/` and `/surprise/` themselves only without scripts. With scripts it
  measures the page of arrival.
- The defects of section 7 are reported and not repaired.
