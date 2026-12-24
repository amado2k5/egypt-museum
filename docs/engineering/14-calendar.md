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

1. **An office of rule.** A relation `held_office` to one of the fourteen office records that `schema/rulers.json`
   lists, from `topic/pharaoh` to `topic/president-of-egypt`. The years come from the qualifiers of the relation
   (below). A fact `office` with one of seven labels of the source for a pharaoh of one dynasty or one king list
   ("Pharaoh of the Nineteenth Dynasty of Egypt", "pharaohs of old Kingdown of Egypt") also counts; these
   statements have no years.
2. **A relation `ruler_of`** to a listed state.
3. **A word of rule** in a fact `occupation` or `title` ("sovereign", "monarch", "caliph"), for a person who is a
   member of a ruling house. A ruling house is a numbered dynasty (a state record with `x.dynasty`) or one of ten
   listed houses. Such a row has no years of rule.

A label that names no country ("king", "queen regnant", "caliph", "sultan", "wali") counts only for a member of a
ruling house. A row with no years is left out when the person's own description has a word of doubt (the list is
in the file: "consort", "nomarch", "prince", "priest", "vizier", "regent" and others). Two statements are on a list
of exclusions with the reason. All these words and ids are in `schema/rulers.json`, not in the generator.

**Where the statements of rule come from.** The stored Wikidata gives an office as a statement "position held"
(P39) or "noble title" (P97) with the qualifiers "start time" (P580), "end time" (P582), "replaces" (P1365) and
"replaced by" (P1366). The ingest carries a statement of a listed office over as a relation `held_office` from the
person to the record of the office, with the source of the statement (`tools/ingest/lib/rule.ts`):

| Qualifier of the relation | What it holds |
|---|---|
| `from`, `to` | The year, where the source gives the date to the year, the month or the day |
| `fromd`, `tod` | The date with its precision, where the source gives it to the decade, the century or the millennium. No year is written |
| `atd`, `at` | One moment (P585), where the statement has no first and no last date |
| `circa` | `true` where the statement carries the mark of an approximate date (P1480 with the value that `about_dates` lists) |
| `of` | The record of the jurisdiction (P1001), where it is a record |
| `ordinal` | The number in the series (P1545) |

"Replaces" and "replaced by" on a statement of rule become a relation `successor_of` from the later person to the
earlier one, with the qualifier `office`. The statement of the earlier person is then the source of the relation
on the record of the later one, and that record lists the earlier entity among its sources.

Three rules decide whether a statement of a listed office is a rule over Egypt:

- **An office that names no country** ("Amir") counts only where the statement names a listed state as its
  jurisdiction: the Tulunid dynasty or the Ikhshidid dynasty. An "Amir" of Homs or of Yemen is not listed.
- **An office of a state that came to Egypt later** ("Fatimid Caliph") counts for the years of its chapter of the
  museum. The row shows the years of the office as the record gives them and says which years the page counts. A
  caliph whose rule ended before the chapter began is not listed, by the office or by the word "caliph".
- **An office that the source gives loosely** ("pharaoh"): the source has it with no date on the records of queens
  consort, princes, architects and high priests. A statement with no date is not listed where the description of
  the same record has a word of doubt. A statement with a date stays.

Not listed, on purpose: "Abbasid caliph" and "Umayyad Caliph" (a caliph in Damascus or Baghdad is not a ruler of
Egypt by the title alone; the source names the governors of Egypt for each caliphate, and those are listed),
"King of Kings", "king of Macedonia", "regent", "viceroy" and "mitregent".

**A person that islam.museum keeps** has no record of the Wikidata tool. The islam.museum tool reads the stored
entity with the Wikidata id of its record and adds the statements of rule, and nothing else, as relations with
Wikidata as their own source. No text of islam.museum changes (D-rulers-2).

**The words of a row.** "1479 BCE to 1457 BCE"; "about 2570 BCE to about 2530 BCE" where the source marks the
dates as approximate; "from 2014" and "until 1545 BCE" where the source gives one side; "the 32nd century BCE",
with the rows that have no years, where the source gives no year. The page of a person shows the same words in
the row "Offices, with the years in the record", each with the mark of its source.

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

A rule with a first year and no last year ("from 2014") covers one year, as before. The gap after it has other
words: "The record of the rule above gives its first year and no last year. No other record gives the ruler of
these years." The museum does not write that the rule goes on today: the record does not say it.

A row with no years whose record names no dynasty and has no date of its own finds no chapter. Such rows stand at
the end of the page under "Rulers that the records do not place in a chapter". The record of the office "pharaoh"
has its first date in chapter 1 and its last date in chapter 11, so it gives its holder no chapter (`spansChapters`
in `site/lib/store.ts`).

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
| The rulers in order | 1 | `/time/rulers/` | 185,122 |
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
- The rulers page, before the statements of rule were carried over (decisions D-rulers-1 to D-rulers-8), in the
  words of `tools/dev/rulers.ts`: "rows 311; rows with years 162; rows with no years 149; places of a row with
  years 170; gap rows 40; rows that find no chapter 0; people 291". After: "rows 699; rows with years 298; rows
  with no years 401; places of a row with years 315; gap rows 53; rows that find no chapter 27; people 670". A
  rule in two chapters stands twice. There are more gap rows because chapters 2 to 7 had no row with years and
  so showed no gap at all; they have rows with years now, and the years between them are gaps.
- The line of the build after that work: "calendar: 89 centuries, 1810 years, 366 of 366 days with a record, 587
  list pages, 699 rulers and 53 gaps, 123 pages to surprise, 2 records with a date in the future left out". The
  page of the rulers is 185,122 bytes of 200,000. It was 207,774 bytes until the rows with no years stopped
  repeating the ruling house that stands in the heading above them.
- "Surprise me" has 123 pages. All are objects: no record of another class has a picture.
- The check `search` failed with 21,547 problems on the first build of the calendar and on the build of the
  commit before it. On the build after the work on the rulers it passes, with the six other checks of the built
  site.
- All 366 days have a record. 29 February has 9 records, the fewest; 1 January has 264, the most.

### The rulers and the gaps, chapter by chapter

"Rows with years" counts a rule under each chapter in which it has a year. The table is the output of
`node tools/dev/rulers.ts` after the statements of rule were carried over. Before that, chapters 2 to 7 had no
row with years, and chapters 12, 23 and 29 had no ruler at all.

| Chapter | Rows with years | Rows with no years | Years with no ruler on record |
|---|---|---|---|
| 1 Before writing | 2 | 21 | 3219 BCE to 3201 BCE; 3124 BCE to 2951 BCE |
| 2 Early Dynastic Egypt | 3 | 29 | 2950 BCE to 2931 BCE; 2919 BCE to 2751 BCE; 2747 BCE to 2725 BCE; 2718 BCE to 2671 BCE |
| 3 The Old Kingdom | 12 | 48 | 2670 BCE to 2581 BCE; 2529 BCE to 2491 BCE; 2459 BCE to 2455 BCE; 2349 BCE to 2296 BCE; 2179 BCE to 2169 BCE |
| 4 The First Intermediate Period | 0 | 22 | no row has years |
| 5 The Middle Kingdom | 7 | 125 | 2040 BCE to 2011 BCE; 2000 BCE to 1948 BCE; 1878 BCE to 1873 BCE; 1797 BCE to 1731 BCE; 1723 BCE to 1641 BCE |
| 6 The Second Intermediate Period | 1 | 45 | 1640 BCE to 1583 BCE; 1581 BCE to 1549 BCE |
| 7 The New Kingdom | 33 | 3 | 1548 BCE to 1546 BCE; 1519 BCE to 1500 BCE |
| 8 The Third Intermediate Period | 3 | 45 | 1072 BCE to 719 BCE; 711 BCE to 673 BCE |
| 9 The Late Period | 14 | 18 | 485 BCE to 405 BCE; 398 BCE to 392 BCE; 378 BCE to 362 BCE; 358 BCE to 337 BCE |
| 10 Ptolemaic Egypt | 25 | 8 | 331 BCE; 308 BCE to 306 BCE |
| 11 Roman Egypt | 4 | 0 | 29 BCE to 54 CE; 60 CE to 65 CE; 70 CE to 393 CE |
| 12 Byzantine and Coptic Egypt | 0 | 0 | no record of a ruler |
| 13 The Arab conquest and the Rashidun | 3 | 0 | 639 CE; 647 CE to 657 CE; 659 CE to 660 CE |
| 14 Umayyad Egypt | 7 | 0 | 683 CE to 684 CE; 706 CE to 726 CE; 736 CE to 749 CE |
| 15 Abbasid Egypt | 82 | 0 | 818 CE to 819 CE; 858 CE to 866 CE |
| 16 The Tulunids | 8 | 1 | none |
| 17 The Ikhshidids | 5 | 0 | none |
| 18 The Fatimids | 12 | 0 | 1131 |
| 19 The Ayyubids | 9 | 0 | none |
| 20 The Bahri Mamluks | 32 | 1 | none |
| 21 The Burji Mamluks | 23 | 2 | 1439 to 1452; 1497 to 1500 |
| 22 Ottoman Egypt | 9 | 1 | 1525 to 1565; 1568 to 1586; 1591 to 1752; 1754 to 1767; 1770 to 1783; 1786 to 1797 |
| 23 The French expedition | 0 | 0 | no record of a ruler |
| 24 Muhammad Ali and his successors | 3 | 3 | 1855 to 1862 |
| 25 The Khedivate | 2 | 0 | none |
| 26 The British occupation | 2 | 1 | 1915 to 1921 |
| 27 The Kingdom of Egypt | 2 | 1 | 1922 to 1935 |
| 28 The Republic under Nasser | 4 | 0 | 1955 |
| 29 The Republic under Sadat and Mubarak | 4 | 0 | none |
| 30 Egypt today | 4 | 0 | 2015 to 2026 |

27 rows with no years find no chapter and stand at the end of the page (section 3).

Chapters 12 and 23 still have no ruler: the stored Wikidata has no office of rule over Egypt for the Byzantine
governors (the entities of the emperors are not in the stored file) nor for the French expedition. The long gaps
of chapter 11 (the Roman prefects) and of chapter 22 (the Ottoman governors) are gaps of the source: it gives the
office "praefectus Aegypti" with years in two statements, and "Beylerbey of Egypt" with years in nine.

Fifteen well-known rulers had no row before. Their rows now, from `node tools/dev/rulers.ts --find`:

| Person | Office in the record | Years in the record |
|---|---|---|
| Hatshepsut | pharaoh | 1479 BCE to 1457 BCE |
| Thutmose III | pharaoh | 1479 BCE to 1425 BCE |
| Akhenaten | pharaoh | 1349 BCE to 1333 BCE |
| Psamtik I | pharaoh | 664 BCE to 610 BCE |
| Alexander the Great | pharaoh | 330 BCE to 323 BCE |
| Amr ibn al-As | Governor of Egypt for the Rashidun Caliphate; Governor of Egypt for the Umayyad Caliphate | 640 to 646; 661 to 664 |
| Ahmad ibn Tulun | Amir, of the Tulunid dynasty | 868 to 884 |
| Hussein Kamel of Egypt | Sultan of Egypt | none: the statement of the source has no date |
| Fuad I of Egypt | Sultan of Egypt | none: the statement of the source has no date, and the source has no statement "King of Egypt" for him |
| Farouk of Egypt | King of Egypt | 1936 to 1952 |
| Gamal Abdel Nasser | President of Egypt | 1956 to 1970 |
| Anwar Sadat | President of Egypt | 1970 to 1981 |
| Hosni Mubarak | President of Egypt | 1981 to 2011 |
| Mohamed Morsi | President of Egypt | 2012 to 2013 |
| Abdel Fattah el-Sisi | President of Egypt | from 2014: the statement has no last date |

The record of islam.museum for Amr ibn al-As gives his death in 663; the statement of Wikidata ends his second
office in 664. The page shows both as the sources give them.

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
   Mohieddin is "President of Egypt" in 1967: the source gives 9 to 11 June 1967. Tusun Pasha and Ibrahim Pasha
   have the office "Beylerbey of Egypt" with no years. Necho I is "king" from 672 to 664 BCE; his description is
   "Ancient Egyptian ruler of the city of Sais". Ali Bey al-Kabir and Murad Bey are "Beylerbey of Egypt" in the
   source, and Köprülü Hafız Ahmed Pasha has the same years as Ali Bey. Bardiya is "pharaoh" in 522 BCE, and
   Persian kings are "pharaoh" with no date. Queens have the statement "pharaoh" (Khentkaus I, Nitocris,
   Merneith, Arsinoe IV, Cleopatra V, Berenice II). Saladin is "Sultan of Egypt" from 1169 and from 1174: the
   source has two statements. The page shows these as the records give them.
8. **People that a word of doubt leaves out** (section 3). Ten had a word of rule and a description that names a
   consort, a prince, a princess, a nomarch or a mother: Ahhotep II, Alexander Helios, Amenirdis I, Ankhtifi,
   Arsinoe II, Intef the Elder, Nefertari, Nizar, Nofret II, Sesheshet. 41 more have the statement "pharaoh" with
   no date and a description that names a consort, a prince, a nomarch, a high priest, an architect, a vizier, a
   treasurer, a regent or a king of Nubia. The rule also leaves out Thamphthis ("prince or king"), Herihor and
   Pinedjem I (high priests of Amun who took royal titles): a word in a description decides, and it can be wrong.
   `node tools/dev/rulers.ts --doubt` prints the rows with a date that have such a word and stay.
9. **A first date of 9890 BCE.** Two objects of the Penn Museum of the Middle Kingdom have the date text "19890 -
   1630 BCE", and the records have 9890 BCE to 1630 BCE (`object/penn-e3920`, `object/penn-e4971`). The first form
   made the page `/year/9890-bce/` for them. A span is on no year page now, and this span is too long for a
   century page.
10. **A Julian day in a modern year.** 100 dates of death and 27 dates of birth have the Julian calendar, some in
   the 19th century (Ibrahim Pasha: "died 10 November 1848 (Julian calendar)"). The page shows the calendar as the
   record gives it. Whether the source is right is not checked.

## 8. What is not done

- "Active" for people. A person is listed by birth and by death only (D-calendar-4).
- The relation `successor_of` is written for the statements of rule (D-rulers-5) and is still not read for the
  order of the rulers page (D-calendar-9).
- A co-regent ("mitregent") and a regent are not listed as rulers.
- A ruler whose statement in the source has no date has no years: Hussein Kamel, Fuad I, Tusun Pasha, and about
  400 pharaohs of the king lists. The museum writes no year that a record does not give.
- A person that islam.museum keeps under a Wikidata id that the stored file does not hold gets no statement of
  rule: Jaqmaq (the gap 1439 to 1452) and Abd Allah ibn Sa'd. The harvest has their labels and not their
  entities.
- The page of the rulers is one page of 185,122 bytes. With some hundred more rows it passes the limit and needs
  a page for each group of chapters.
- The rulers page has no pictures and no Arabic names.
- A visitor with scripts cannot read the list at `/surprise/` or the months at `/time/today/`. The months are also
  at `/day/`.
- The browser check measures `/time/today/` and `/surprise/` themselves only without scripts. With scripts it
  measures the page of arrival.
- The defects of section 7 are reported and not repaired.
